import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installStremioFixture } from './stremio-addons-browser.mjs';

/** Exercise shared Embla motion through the real Movies Home shelf. */
export async function verifyCarouselMotionBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({
    viewport: { width: 900, height: 700 },
    locale: 'en-GB',
    reducedMotion: 'no-preference',
  });
  const art = await readFile(new URL('../public/design/shared/hero-neon.webp', import.meta.url));
  try {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.hostname === 'image.tmdb.org' || url.hostname === 'images.metahub.space') {
        return route.fulfill({ contentType: 'image/webp', body: art });
      }
      return route.abort();
    });
    await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' +
      installStremioFixture.toString() + ')();(' + function () {
        localStorage.setItem('tsugi-watch-appearance-v1:1', JSON.stringify({ addons: false }));
        localStorage.setItem('tsugi.landscape.local-only', 'true');
        const fixture = window.__stremioFixture;
        fixture.boardFixture = true;
        fixture.profiles[0].watchSetup = { tmdbConnected: true, accountProvider: 'nuvio' };
      }.toString() + ')();' });
    await page.goto(origin);
    await page.getByRole('button', { name: 'Movies & TV', exact: true }).first().click();
    const watch = page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button', { name: /Default/ }).click();
    const picker = watch.locator('[data-ui="watch-hub-picker"]');
    await picker.locator('[data-watch-destination="standalone"]').click();
    await picker.getByRole('button', { name: 'Continue', exact: true }).click();

    // Landscape cards overrun the shelf at this viewport reliably.
    await watch.locator('.watch-tools').getByRole('button', { name: 'Appearance', exact: true }).click();
    const appearance = watch.locator('.watch-panel');
    await appearance.getByRole('group', { name: 'Row card style' }).getByRole('button', { name: 'TV', exact: true }).click();
    await appearance.getByRole('button', { name: 'Close settings' }).click();
    const shelf = watch.locator('[data-home-spotlight="movie"]');
    const cards = shelf.locator('[data-ui="poster-card"]');
    await cards.last().waitFor();
    await shelf.scrollIntoViewIfNeeded();
    const track = shelf.locator('.UI-Carousel__innerContent');
    const nav = shelf.locator('[data-ui="media-row-nav"]');
    const next = nav.getByRole('button', { name: 'Next', exact: true });
    const previous = nav.getByRole('button', { name: 'Previous', exact: true });
    const position = () => track.evaluate(node => node.getBoundingClientRect().left);
    const waitForPrevious = enabled => page.waitForFunction(
      enabled => document.querySelector('[data-home-spotlight="movie"] [data-ui="media-row-nav"] button')?.disabled === !enabled,
      enabled
    );
    const activate = button => button.evaluate(element => {
      const node = element.closest('[aria-roledescription="carousel"]').querySelector('.UI-Carousel__innerContent');
      const from = node.getBoundingClientRect().left;
      element.click();
      // Same task: no requestAnimationFrame can run between these reads.
      return { from, to: node.getBoundingClientRect().left };
    });
    // Sample until the position has settled across several rendered frames.
    const settled = () => track.evaluate(node => new Promise(resolve => {
      let x = node.getBoundingClientRect().left;
      let stable = 0;
      const sample = () => {
        const after = node.getBoundingClientRect().left;
        stable = Math.abs(after - x) < .02 ? stable + 1 : 0;
        x = after;
        if (stable >= 5) resolve(x);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }));

    await next.waitFor();
    await waitForPrevious(false);
    const regular = await activate(next);
    assert.ok(Math.abs(regular.from - regular.to) < 1, 'normal carousel does not jump immediately');
    await waitForPrevious(true);
    const destination = await settled();
    assert.ok(regular.from - destination > 24, 'normal carousel reaches the next snap');
    // Sidebar resize must preserve the offset of a scrolled shelf, and the
    // normal navigation remains usable after both transitions.
    const relativePosition = () => track.evaluate(node =>
      node.getBoundingClientRect().left - node.parentElement.getBoundingClientRect().left);
    const offset = await relativePosition();
    const rail = watch.locator('[data-ui="tsugi-desktop-rail"]');
    const toggle = rail.locator('[data-ui="tsugi-rail-toggle"]');
    for (const expanded of ['true', 'false']) {
      await toggle.click();
      await page.waitForFunction(({ expanded }) => {
        const rail = document.querySelector('[data-page="direct-watch"] [data-ui="tsugi-desktop-rail"]');
        const toggle = rail?.querySelector('[data-ui="tsugi-rail-toggle"]');
        return toggle?.getAttribute('aria-expanded') === expanded &&
          !rail.getAnimations().some(animation => animation.playState === 'running' || animation.pending);
      }, { expanded });
      await settled();
      assert.ok(Math.abs((await relativePosition()) - offset) < 2,
        'sidebar slide preserves the scrolled shelf offset');
      await waitForPrevious(true);
    }
    await previous.press('Enter');
    await waitForPrevious(false);
    assert.ok(Math.abs((await settled()) - regular.from) < 2, 'normal keyboard Previous restores the same snap');
    assert.match(await cards.last().evaluate(card => {
      card.focus({ preventScroll: true });
      return card.closest('.UI-Carousel__innerContent').style.transition;
    }), /transform/, 'normal keyboard focus reveals an offscreen card with a glide');

    // Changing the preference without reopening the app must also take effect.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await cards.first().evaluate(card => card.focus({ preventScroll: true }));
    await waitForPrevious(false);
    assert.ok(Math.abs((await settled()) - regular.from) < 2, 'changing the motion preference preserves the starting snap');
    const reduced = await activate(next);
    assert.ok(reduced.from - reduced.to > 24,
      `reduced-motion carousel scrolls in the activation task: ${reduced.from} → ${reduced.to}`);
    await waitForPrevious(true);
    assert.ok(Math.abs((await settled()) - reduced.to) < 2, 'reduced-motion carousel does not continue gliding after activation');
    await previous.press('Enter');
    await waitForPrevious(false);
    assert.ok(Math.abs((await position()) - reduced.from) < 2, 'reduced-motion keyboard Previous returns immediately');
    const focus = await cards.last().evaluate(card => {
      card.focus({ preventScroll: true });
      const node = card.closest('.UI-Carousel__innerContent');
      const view = node.parentElement.getBoundingClientRect();
      const bounds = card.getBoundingClientRect();
      return { transition: node.style.transition, focused: document.activeElement === card, visible: bounds.left >= view.left && bounds.right <= view.right + 2 };
    });
    assert.deepEqual(focus, { transition: '', focused: true, visible: true }, 'reduced motion brings an offscreen focused card into view without gliding');
    console.log('PASS: shared Movies Home carousel glides only in normal motion and preserves keyboard navigation in both modes.');
  } finally {
    await page.close();
  }
}
