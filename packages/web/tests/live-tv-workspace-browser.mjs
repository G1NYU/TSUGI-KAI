import { assertNestedSelectionRail } from './nested-selection-rail-browser.mjs';
// Exercise the actual connected-server page with original, local fixture data.
// This covers UI/dock geometry, not a real provider or a Windows compositor.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyLiveTvWorkspaceBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 2048, height: 1124 }, locale: 'en-GB', timezoneId: 'UTC', reducedMotion: 'reduce' });
  page.setDefaultTimeout(9_000);
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  const pathPrefix = '/__tsugi_live_workspace';
  const base = origin + pathPrefix;
  const userId = 'c0ffee00112233445566778899001122';
  const anchor = Date.parse('2026-07-14T12:00:00Z');
  const iso = minutes => new Date(anchor + minutes * 60_000).toISOString();
  const art = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><rect width="1600" height="900" fill="#334a59"/><circle cx="1160" cy="214" r="95" fill="#f3bf97"/><path d="M0 640L265 362 560 598 755 448 1220 625 1600 468V900H0Z" fill="#3e5b6b"/><path d="M0 694L400 591 634 704 940 583 1600 721V900H0Z" fill="#24705f"/><path d="M0 776L398 705 680 813 1126 700 1600 805V900H0Z" fill="#204b45"/></svg>';
  const stationArt = '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="44" viewBox="0 0 88 44"><rect width="88" height="44" rx="8" fill="#303f71"/><path d="M13 29l13-14 13 14h-6l-7-8-7 8Z" fill="#ede9e0"/><text x="44" y="27" fill="#ede9e0" font-family="sans-serif" font-size="12">TV 2</text></svg>';
  const user = { Id: userId, Name: 'Live workspace viewer', Configuration: {}, Policy: { EnableUserPreferenceAccess: true } };
  const views = [{ Id: 'original-live', Name: 'Live TV', CollectionType: 'livetv', aiostreams: { groups: true, guide: true } }];
  const programmes = [
    { Name: 'Coastline in Focus', Id: 'programme-current', StartDate: iso(-35), EndDate: iso(55), ImageTags: { Thumb: 'real-landscape' }, Overview: 'The coastal team looks at life across tidal flats and fishing towns.', aiostreams: { catchup: true } },
    { Name: 'Evening Bulletin', Id: 'programme-next', StartDate: iso(55), EndDate: iso(85) },
  ].map(item => ({ ...item, Type: 'Program', MediaType: 'Video', ChannelId: 'original-station-1', ChannelName: 'Harbour Television' }));
  const items = Array.from({ length: 155 }, (_, i) => ({
    Id: 'original-station-' + (i + 1),
    Name: ['Harbour Television', 'City Public Radio Television with an exceptionally long programme service name', 'Trail Channel', 'Broken Image Station'][i] ?? 'Channel ' + (i + 1),
    Type: 'TvChannel',
    MediaType: 'Video',
    ChannelNumber: String(i + 1),
    ...(i === 0 && { CurrentProgram: programmes[0] }),
    ...((i < 2 || i === 3) && { ImageTags: { Primary: 'fixture-station-logo' } }),
    UserData: { IsFavorite: i === 1 },
  }));
  const groups = [{ Id: 'local-live', Name: 'Local' }, { Id: 'public-live', Name: 'Public service' }, { Id: 'empty-live', Name: 'Unavailable' }, { Id: 'error-live', Name: 'Offline source' }];
  const list = (items, start = 0, limit = items.length) => ({ Items: items.slice(start, start + limit), StartIndex: start, TotalRecordCount: items.length });
  const capture = async name => {
    if (!screenshotDir) return;
    await mkdir(screenshotDir, { recursive: true });
    await page.mouse.move(8, 8);
    await page.screenshot({ path: join(screenshotDir, name + '.png'), animations: 'disabled', timeout: 10_000 });
  };
  const workspace = () => page.locator('[data-ui="live-tv"]:visible:not([inert] *)');
  const boxIs = async (label, fn) => assert.ok(await workspace().evaluate(fn), label);
  const activeNumber = number => workspace().locator(`[data-ui="channel-row"][aria-selected="true"] [data-name="number"]`).getByText(String(number), { exact: true });
  const getDirectory = () => workspace().getByRole('listbox', { name: 'Channels' });
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);if(window.top===window)window.aiostreamsApp.miniPlayer=true;` });
    await page.addInitScript(({ base, userId }) => {
      const put = (key, value) => localStorage.setItem(key, JSON.stringify(value));
      put('aiostreams-web-servers', [{ base, name: 'Live fixture', logo: null, lastUsed: 1 }]);
      put('aiostreams-web-server', base);
      put('jellyfin_credentials', { Servers: [{ Id: 'original-live-fixture', ManualAddress: base, AccessToken: 'original-test-only', UserId: userId, DateLastAccessed: 1, LastConnectionMode: 2 }] });
      put(`aiostreams-web-picked-user:${base}`, userId);
      put('tsugi-onboarding-complete-v1', true);
      put('tsugi-startup-area-v1', 'video');
      put('tsugi-streaming-destination-v1', 'server');
      put('aiostreams-web-interface-desktop-navigation', 'sidebar');
      put('aiostreams-web-live-view', 'list');
      put('aiostreams-web-recent-channels', { [userId]: ['original-station-2'] });
    }, { base, userId });
    await page.routeWebSocket(u => u.pathname.startsWith(pathPrefix + '/'), () => {});
    await page.clock.setFixedTime(anchor);
    let releaseChannels;
    const channelGate = new Promise(resolve => { releaseChannels = resolve; });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (!url.href.startsWith(base + '/')) {
        return url.origin === origin ? route.continue() : route.abort();
      }
      const path = url.pathname.slice(pathPrefix.length);
      const query = url.searchParams;
      requests.push({ path, index: Number(query.get('StartIndex') ?? 0), method: route.request().method() });
      if (/^\/Items\/programme-current\/Images\//.test(path))
        return route.fulfill({ contentType: 'image/svg+xml', body: art });
      if (/^\/Items\/original-station-[12]\/Images\//.test(path))
        return route.fulfill({ contentType: 'image/svg+xml', body: stationArt });
      if (path.includes('/Images/')) return route.fulfill({ status: 404 });
      let json;
      if (path === '/Users/Me') json = user;
      else if (path === '/System/Info/Public') json = { Id: 'original-live-fixture', ServerName: 'Live fixture', aiostreams: { features: {} } };
      else if (path === '/UserViews') json = list(views);
      else if (path === '/Genres') json = list(groups);
      else if (path === '/LiveTv/Channels') {
        const id = query.get('GenreIds');
        if (id === 'error-live') return route.fulfill({ status: 500, json: { Error: 'Original fixture unavailable' } });
        const source = query.get('IsFavorite') === 'true'
          ? items.filter(channel => channel.UserData.IsFavorite)
          : id === 'empty-live' ? [] : id ? items.slice(0, 4) : items;
        if (!id && source === items) await channelGate;
        json = list(source, Number(query.get('StartIndex') ?? 0), Number(query.get('Limit') ?? 100));
      } else if (path === '/LiveTv/GuideInfo') json = { StartDate: iso(-1440), EndDate: iso(4320) };
      else if (path === '/LiveTv/Programs') {
        const body = route.request().postDataJSON();
        json = list(body.ChannelIds?.includes('original-station-1') ? programmes : []);
      } else if (path === '/Items') {
        const ids = query.get('Ids')?.split(',') ?? [];
        json = list(items.filter(channel => ids.includes(channel.Id)));
      } else if (/^\/Items\/[^/]+$/.test(path)) {
        const id = path.split('/').at(-1);
        json = [...items, ...programmes].find(item => item.Id === id) ?? {};
      } else if (path.match(/^\/Items\/[^/]+\/PlaybackInfo$/)) {
        json = { MediaSources: [{ Id: 'fixture-native', Path: base + '/fixture.mp4', Protocol: 'Http', SupportsDirectPlay: true, MediaStreams: [] }], PlaySessionId: 'fixture-live-play' };
      } else if (path.startsWith('/UserFavoriteItems/')) {
        const item = items.find(row => path.endsWith('/' + row.Id));
        if (item) item.UserData.IsFavorite = route.request().method() === 'POST';
        return route.fulfill({ status: 204 });
      } else if (path.startsWith('/DisplayPreferences/')) json = { CustomPrefs: {} };
      else if (path === '/Sessions') json = [];
      else if (path.startsWith('/Sessions/') || path === '/Users/Configuration') return route.fulfill({ status: 204 });
      else json = list([]);
      return route.fulfill({ json, headers: { 'cache-control': 'no-store' } });
    });
    await page.goto(origin + '/#/live', { waitUntil: 'domcontentloaded' });
    await workspace().getByText('Loading channels', { exact: true }).waitFor();
    releaseChannels();
    await workspace().getByRole('heading', { name: 'Coastline in Focus' }).waitFor();
    await workspace().locator('[data-ui="live-preview"] [data-artwork="true"]').waitFor();
    await workspace().getByText('155 channels', { exact: true }).waitFor();
    await workspace().getByRole('heading', { name: 'Coming up' }).waitFor();
    await boxIs('Wide preview is the dominant region, with no trailing dead column', root => {
      const board = root.querySelector('[data-ui="live-workspace"]').getBoundingClientRect();
      const stage = root.querySelector('[data-ui="live-preview"]').getBoundingClientRect();
      const directory = root.querySelector('[data-ui="channel-list"]').getBoundingClientRect();
      return stage.width > board.width * .65 && stage.right >= board.right - 12 && stage.width > directory.width * 2 && stage.height >= 440;
    });
    assert.ok(await getDirectory().getByRole('option').count() < 36, 'Virtualization still renders only near the viewport');
    assert.ok(requests.some(r => r.path === '/LiveTv/Programs'));
    await boxIs('Selected channels use a shared tonal fill without an accent stripe; numbers align with the heading', root => {
      const first = root.querySelector('[data-ui="channel-row"][aria-selected="true"]');
      const body = first.querySelector('.tsugi-live-station-body');
      const inactive = root.querySelector('[data-ui="channel-row"][aria-selected="false"] .tsugi-live-station-body');
      const text = node => { const r = new Range(); r.selectNodeContents(node); return r.getBoundingClientRect().right; };
      const offset = Math.abs(text(first.querySelector('[data-name="number"]')) - text(root.querySelector('.tsugi-live-column-labels > :first-child')));
      const selected = getComputedStyle(body), rest = getComputedStyle(inactive);
      return selected.borderInlineStartWidth === '0px' && selected.backgroundColor !== rest.backgroundColor && offset <= 2;
    });
    for(const rail of await workspace().locator('[data-ui=pill-tabs]:visible').all())await assertNestedSelectionRail(rail);
    await capture('86-live-tv-wide-programme');

    await getDirectory().focus();
    await page.keyboard.press('ArrowDown');
    await activeNumber(2).waitFor();
    await workspace().getByRole('heading', { name: items[1].Name }).waitFor();
    const logo = workspace().locator('.tsugi-live-preview-logo img[data-loaded]');
    await logo.waitFor();
    assert.ok(await logo.evaluate(img => img.naturalWidth <= 120 && getComputedStyle(img).objectFit === 'scale-down'));
    assert.equal(await workspace().locator('[data-ui="channel-details"]').getByText(items[1].Name, { exact: true }).count(), 1);
    await workspace().getByText('No current programme information.', { exact: true }).waitFor();
    await capture('87-live-tv-channel-only');
    await page.keyboard.press('ArrowDown');
    await activeNumber(3).waitFor();
    await workspace().getByRole('heading', { name: items[2].Name }).waitFor();
    await workspace().locator('.tsugi-live-preview-logo svg').waitFor();
    await page.keyboard.press('ArrowDown');
    await activeNumber(4).waitFor();
    await workspace().getByRole('heading', { name: items[3].Name }).waitFor();
    await workspace().locator('.tsugi-live-preview-logo svg').waitFor();
    assert.equal(await workspace().locator('.tsugi-live-preview-logo img[data-loaded]').count(), 0);

    // Check an actual provider group, empty/error states, and return to the full group.
    await workspace().getByRole('tab', { name: 'Local', exact: true }).click();
    await workspace().getByText('4 channels', { exact: true }).waitFor();
    await workspace().getByRole('tab', { name: 'Unavailable', exact: true }).click();
    await workspace().getByText('No channels in this group.', { exact: true }).waitFor();
    await workspace().getByRole('tab', { name: 'Offline source', exact: true }).click();
    await workspace().getByRole('alert').getByText('Could not load channels', { exact: true }).waitFor();
    await workspace().getByRole('button', { name: 'Try again', exact: true }).waitFor();
    await workspace().getByRole('tab', { name: 'Recent', exact: true }).click();
    await workspace().getByText('1 channel', { exact: true }).waitFor();
    await workspace().getByRole('heading', { name: items[1].Name }).waitFor();
    await workspace().getByRole('tab', { name: 'Favourites', exact: true }).click();
    await workspace().getByText('1 channel', { exact: true }).waitFor();
    await workspace().getByRole('heading', { name: items[1].Name }).waitFor();
    await workspace().getByRole('tab', { name: 'All channels', exact: true }).click();
    await workspace().getByText('155 channels', { exact: true }).waitFor();
    await getDirectory().focus();
    await page.keyboard.type('115');
    await activeNumber(115).waitFor();
    assert.ok(requests.some(r => r.path === '/LiveTv/Channels' && r.index === 100), 'Channel number entry requested beyond the first page');
    await page.keyboard.press('Home');
    await activeNumber(1).waitFor();

    await workspace().getByRole('tab', { name: 'Guide', exact: true }).click();
    await workspace().getByRole('grid').waitFor();
    await workspace().locator('[data-ui="live-day-picker"]').waitFor();
    await workspace().getByRole('heading', { name: 'Coastline in Focus' }).waitFor();
    await workspace().getByRole('button', { name: 'From the start', exact: true }).waitFor();
    await capture('88-live-tv-guide');
    await workspace().getByRole('grid').focus();
    await page.keyboard.press('ArrowRight');
    await workspace().getByRole('heading', { name: 'Evening Bulletin' }).waitFor();
    await workspace().getByRole('button', { name: 'Remind me', exact: true }).click();
    await workspace().getByRole('button', { name: 'Reminder set', exact: true }).waitFor();
    await workspace().getByRole('tab', { name: 'Channels', exact: true }).click();
    await workspace().getByRole('heading', { name: 'Coastline in Focus' }).waitFor();

    await page.setViewportSize({ width: 390, height: 780 });
    await boxIs('Narrow view stacks the stage and list without document overflow', root => {
      const preview = root.querySelector('[data-ui="live-preview"]').getBoundingClientRect();
      const directory = root.querySelector('.tsugi-live-directory').getBoundingClientRect();
      return preview.width > 270 && preview.right <= innerWidth && directory.y > preview.bottom && document.documentElement.scrollWidth <= innerWidth + 1;
    });
    await workspace().locator('.tsugi-live-programme-more summary').click();
    await workspace().getByRole('heading', { name: 'Coming up' }).waitFor();
    await workspace().locator('.tsugi-live-programme-more summary').click();
    await page.getByText("You'll be reminded at 12:55", { exact: true }).waitFor({ state: 'hidden', timeout: 8_000 });
    for(const rail of await workspace().locator('[data-ui=pill-tabs]:visible').all())await assertNestedSelectionRail(rail);
    await capture('89-live-tv-narrow');
    await page.setViewportSize({ width: 1180, height: 620 });
    await boxIs('Short desktop keeps full-width artwork and visible watch action', root => {
      const button = root.querySelector('[data-ui="live-watch"]').getBoundingClientRect();
      const stage = root.querySelector('[data-ui="live-side"]').getBoundingClientRect();
      return button.bottom <= stage.bottom && stage.right <= innerWidth;
    });
    await workspace().locator('[data-ui="live-watch"]').click();
    const preview = workspace().locator('[data-ui="live-preview"][data-playing="true"]');
    await preview.waitFor();
    const dock = page.locator('[data-ui="docked-player"]');
    await dock.waitFor();
    const stage = await preview.boundingBox();
    const frame = await dock.boundingBox();
    for (const k of ['x', 'y', 'width', 'height']) {
      assert.ok(Math.abs(frame[k] - stage[k]) < 2, `Mini player tracks preview ${k}`);
    }
    await workspace().locator('[data-ui="live-watch"]').click();
    await page.waitForURL(/#\/play\/original-station-1/);
    assert.deepEqual(errors, [], 'No uncaught Live TV browser errors');
    console.log('PASS: Live TV connected workspace, programme/guide groups, fallback artwork, virtualized pagination, reminders, narrow layout and playback dock/expand.');
  } catch (error) {
    console.error('Live TV fixture diagnostics:', page.url(), await page.locator('body').innerText().then(body => body.slice(0, 1000)), requests.slice(-16), errors);
    await capture('live-tv-debug-failed');
    throw error;
  } finally {
    await page.close();
  }
}
