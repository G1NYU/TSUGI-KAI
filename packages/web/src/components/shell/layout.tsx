import React from 'react';
import { kaiEdition } from '@/lib/edition';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import {
  Outlet,
  useChildMatches,
  useRouterState,
  type AnyRouter,
} from '@tanstack/react-router';
import {
  BiCalendar,
  BiTv,
  BiGroup,
  BiDownload,
  BiCompass,
  BiHeart,
  BiHistory,
  BiHomeAlt2,
  BiListUl,
  BiCog,
  BiSearch,
  BiTransferAlt,
} from 'react-icons/bi';
import {
  AppLayout,
  AppLayoutContent,
  AppLayoutSidebar,
  AppSidebarProvider,
} from '@aiostreams/ui/app-layout';
import { Sidebar, type SidebarItem } from '@aiostreams/ui/shared/sidebar';
import { cn } from '@aiostreams/ui/core/styling';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { useSession } from '@/lib/jellyfin/session';
import { useServerInfo } from '@/lib/jellyfin/server-info';
import { useDesktopArea } from '@/lib/desktop-area';
import { TsugiMusicIcon, TsugiReadIcon, TsugiVaultIcon } from '@/components/tsugi-brand';
import { mediaDestinations } from './media-navigation';
import { useLiveTvShown } from '@/features/live-tv/live-tv';
import { useCanSwitch } from '@/lib/profiles';
import { navigate, to } from '@/lib/paths';
import { currentHost } from '@/lib/hosts';
import { shellHost } from '@/lib/hosts/shell';
import { useDiscordBrowsing } from '@/lib/discord';
import { useServerEvents } from '@/features/remote/server-events';
import { downloadsHost, useDownloadRunner } from '@/lib/downloads';
import { usePendingStops } from '@/lib/playback/reporter';
import {
  closePlayback,
  leftPlayback,
  playbackNow,
  usePlayback,
} from '@/lib/playback/session';
import { playsWithWebGpu } from '@/lib/playback/player-choice';
import { warmWebGpu } from '@/lib/playback/webgpu';
import { settings, useSetting } from '@/lib/settings';
import { useAction } from '@/lib/input';
import { VersionPickerProvider } from '@/features/versions/version-picker';
import { RemoteTarget } from '@/features/remote/remote-target';
import { RemoteSheet } from '@/features/remote/remote-sheet';
import { WatchNextSync } from './watch-next';
import { ReminderHost } from '@/features/live-tv/live-reminders';
import { RandomPick } from '@/components/media/random-pick';
import { ItemMenuHost } from '@/components/media/item-menu';
import { PlayerPage } from '@/app/player/page';
import { GlideLayers } from './glide-layers';
import { UpdatePrompt } from './update-prompt';
import { UsageStats } from './usage-stats';
import { usageStatsOffered } from '@/lib/usage-stats';
import { PartyHost } from '@/features/party/party-host';
import { openPartySheet } from '@/features/party/sheet-state';
import { openPlaylists, PlaylistsHost } from '@/features/playlists/playlists';
import { useParty } from '@/lib/party/party';
import { useTrailerCovers } from '@/features/trailers/preview';
import { PageStack } from './page-stack';
import { ArtWash } from './art-wash';
import {
  artPageOf,
  hasEditorialBackdrop,
  setWashPaused,
  setWashVisible,
} from '@/lib/artwork/background';
import { HistoryButtons } from './history-buttons';
import { ConnectionNote } from './unreachable';
import { Logo, onBar } from './nav/common';
import { SidebarAccount, YouIcon } from './nav/account';
import { TsugiRail } from './tsugi-rail';
import { MovieIcons } from '@/components/movie-icons';
import { WatchIcon, TasteKeyIcon, referenceGlyphs } from './watch-icons';
import { TsugiWorkspaceSettingsIcon } from '@/components/tsugi-icons';
import { MobileNav } from './nav/mobile-nav';
import { TouchRail } from './nav/touch-rail';
import { TvRail } from './nav/tv-rail';
import { CornerMenu } from './nav/corner-menu';
import { TOP_BAR_HEIGHT, TopTabs } from './nav/top-tabs';

/**
 * The backdrop as one element that never fades with the screens, so a
 * transparent page shows nothing beneath it; the player hides it.
 */
export function PageBackground({ router, serverActive = true }: { router: AnyRouter; serverActive?: boolean }) {
  const [pages] = useSetting(settings.theme.artBackground);
  const [glass] = useSetting(settings.theme.artGlass);
  const [surface] = useSetting(settings.theme.glassSurface);
  const pathname = useRouterState({
    router,
    select: (s) => s.location.pathname,
  });
  // The server router keeps its last route while another desktop workspace
  // is open. It must not continue to paint the shared page background there.
  const editorialBackdrop = serverActive && hasEditorialBackdrop(pathname);
  const shown = serverActive && !editorialBackdrop && pages.includes(artPageOf(pathname));
  const playing = !!usePlayback();
  React.useLayoutEffect(() => {
    setWashVisible(shown);
    setWashPaused(playing || !serverActive || editorialBackdrop);
  }, [shown, playing, serverActive, editorialBackdrop]);
  React.useLayoutEffect(() => {
    const root = document.documentElement;
    if (serverActive && glass && surface !== 'solid') root.dataset.artGlass = surface;
    else delete root.dataset.artGlass;
  }, [serverActive, glass, surface]);
  React.useLayoutEffect(() => () => {
    setWashVisible(false);
    setWashPaused(true);
    delete document.documentElement.dataset.artGlass;
  }, []);
  return (
    <div
      aria-hidden
      data-ui="page-background"
      style={editorialBackdrop ? { backgroundColor: 'var(--tsugi-canvas, var(--background))' } : undefined}
      // The tallest the viewport gets: a browser's bars slide away mid-scroll before it grows to match.
      className="page-background pointer-events-none fixed inset-x-0 top-0 -z-10 h-screen bg-[--background]"
    >
      {pages.length > 0 && <ArtWash className={cn(!shown && 'hidden')} />}
    </div>
  );
}

/** Phones and TVs leave it to their first video. */
function useWebGpuWarmUp() {
  React.useEffect(() => {
    if (
      !playsWithWebGpu() ||
      currentHost().tv ||
      !matchMedia('(pointer: fine)').matches
    )
      return;
    const timer = setTimeout(
      () => void warmWebGpu(() => !!playbackNow()),
      WARM_UP_AFTER_MS
    );
    return () => clearTimeout(timer);
  }, []);
}

/** After the app's first pages have loaded what they need. */
const WARM_UP_AFTER_MS = 10_000;

export function WebLayout() {
  const { switchUser, user } = useSession();
  const desktopArea = useDesktopArea();
  const { stock } = useServerInfo();
  const several = useCanSwitch();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // From the match the outlet shows, which can trail the location for a render.
  const playing = useChildMatches({
    select: (matches) => !!matches[0]?.pathname.startsWith('/play/'),
  });
  useServerEvents(playing);
  const playback = usePlayback();
  const trailerCovers = useTrailerCovers();
  usePlayerLeaving();
  // Another user, or signing out, takes what played with the pages.
  React.useEffect(() => closePlayback, [user.Id]);
  const activity: SidebarItem = {
    id: 'activity',
    name: t`Activity`,
    iconType: desktopArea ? MovieIcons.history : BiHistory,
    isCurrent: pathname.startsWith('/history'),
    onClick: () => navigate(to.history),
  };
  const downloads: SidebarItem | null = downloadsHost()
    ? {
        id: 'downloads',
        name: t`Downloads`,
        iconType: desktopArea ? MovieIcons.download : BiDownload,
        isCurrent: pathname.startsWith('/downloads'),
        onClick: () => navigate(to.downloads),
      }
    : null;
  const touch = useMediaQuery('(pointer: coarse)');
  const [touchNavigation] = useSetting(settings.interface.touchNavigation);
  const [tvNavigation] = useSetting(settings.interface.tvNavigation);
  const [desktopNavigation] = useSetting(settings.interface.desktopNavigation);
  const [topBar] = useSetting(settings.interface.topBar);
  const [tabNames] = useSetting(settings.interface.tabNames);
  const [railShape] = useSetting(settings.interface.railShape);
  const [railNames] = useSetting(settings.interface.railNames);
  // What wide screens show; narrow ones always have the bar.
  const nav = currentHost().tv
    ? (`tv-${tvNavigation}` as const)
    : touch
      ? touchNavigation
      : desktopNavigation;
  const top = nav === 'tv-top' || nav === 'top';
  const shape = nav === 'rail' || nav === 'tv-rail' ? railShape : undefined;
  const side = nav === 'sidebar' || shape === 'docked';
  const named =
    nav === 'tv-rail' ? railNames === 'always' : railNames !== 'never';
  React.useEffect(() => {
    document.documentElement.dataset.nav = nav;
  }, [nav]);
  const live: SidebarItem | null = useLiveTvShown()
    ? {
        id: 'live',
        name: t`Live TV`,
        iconType: desktopArea ? MovieIcons.tv : BiTv,
        isCurrent: pathname.startsWith('/live'),
        onClick: () => navigate(to.live()),
      }
    : null;
  const calendar: SidebarItem = {
    id: 'calendar',
    name: kaiEdition ? t`Release calendar` : t`Calendar`,
    iconType: desktopArea ? MovieIcons.calendar : BiCalendar,
    isCurrent: pathname.startsWith('/calendar'),
    onClick: () => navigate(to.calendar()),
  };
  const inParty = !!useParty();
  const together: SidebarItem = {
    id: 'party',
    name: inParty ? t`Watch party` : t`Watch together`,
    iconType: desktopArea ? MovieIcons.people : BiGroup,
    onClick: () => openPartySheet(),
  };
  const playlists: SidebarItem = {
    id: 'playlists',
    name: t`Playlists`,
    iconType: desktopArea ? MovieIcons.list : BiListUl,
    onClick: () => openPlaylists(),
  };
  // Switching streaming workspaces is deliberate, not a local content route.
  const hubItems: SidebarItem[] = desktopArea?.openWatchPane ? [
    { id: 'streaming-hubs', name: t`Streaming hubs`, iconType: MovieIcons.grid, onClick: () => desktopArea.openWatchPane?.('hubs') },
  ] : [];
  // The desktop AIOStreams hub uses its configured Home/Search catalogues.
  // Keep the genuine Discover route for stock Jellyfin and other clients.
  const showDiscover = !kaiEdition && (!desktopArea?.openWatchPane || stock);
  const items: SidebarItem[] = [
    {
      id: 'home',
      name: t`Home`,
      iconType: desktopArea ? MovieIcons.home : BiHomeAlt2,
      isCurrent: pathname === '/',
      onClick: () => navigate(to.home),
    },
    ...(desktopArea ? [{ id: 'all-media', name: t({ id: 'All media', message: 'All media' }), iconType: MovieIcons.grid, isCurrent: false, onClick: desktopArea.openWelcome }] : []),
    ...(desktopArea ? mediaDestinations(desktopArea).filter(({ id }) => id !== 'video').map(({ id, label, open }) => ({
      id, name: label, iconType: id === 'music' ? TsugiMusicIcon : id === 'vault' ? TsugiVaultIcon : TsugiReadIcon, isCurrent: false, onClick: open,
    })) : []),
    ...(kaiEdition ? [
      {id:'anime',name:t`Anime`,iconType:MovieIcons.anime,isCurrent:pathname==='/kai/anime',onClick:()=>navigate('/kai/anime')},
      {id:'discover',name:t`Discover`,iconType:MovieIcons.discover,isCurrent:pathname==='/kai/discover',onClick:()=>navigate('/kai/discover')},
      {id:'asian-drama',name:t`Asian Drama`,iconType:MovieIcons.tv,isCurrent:pathname==='/kai/drama',onClick:()=>navigate('/kai/drama')},
    ] : []),
    ...(showDiscover ? [{
      id: 'discover',
      name: t`Discover`,
      iconType: desktopArea ? MovieIcons.discover : BiCompass,
      isCurrent:
        pathname.startsWith('/discover') || pathname.startsWith('/library'),
      onClick: () => navigate(to.discover()),
    }] : []),
    {
      id: 'search',
      name: t`Search`,
      iconType: desktopArea ? MovieIcons.search : BiSearch,
      isCurrent: pathname.startsWith('/search'),
      onClick: () => navigate(to.search(), { keepScroll: currentHost().name === 'desktop' }),
    },
    {
      id: 'favourites',
      name: t`Favourites`,
      iconType: desktopArea ? MovieIcons.heart : BiHeart,
      isCurrent: pathname.startsWith('/favourites'),
      onClick: () => navigate(to.favourites()),
    },
    ...(live ? [live] : []),
    calendar,
    activity,
    playlists,
    ...(kaiEdition ? [{id:'taste',name:t`Your Taste`,iconType:TasteKeyIcon,isCurrent:pathname==='/kai/taste',onClick:()=>navigate('/kai/taste')}] : []),
    ...hubItems,
    together,
    ...(downloads ? [downloads] : []),
  ];
  const mediaItems = items.filter((item) =>
    ['all-media', 'music', 'read', 'vault'].includes(item.id ?? '')
  );
  const movieItems = items.filter((item) => !mediaItems.includes(item));

  const settingsItem: SidebarItem = {
    id: 'settings',
    name: t`Settings`,
    iconType: desktopArea ? TsugiWorkspaceSettingsIcon : BiCog,
    isCurrent: pathname.startsWith('/settings'),
    onClick: () => navigate(to.settings()),
  };

  const switchItem: SidebarItem = {
    id: 'switch-user',
    name: t`Switch profile`,
    iconType: desktopArea ? MovieIcons.switch : BiTransferAlt,
    onClick: switchUser,
  };
  const exploreIds = new Set(['home','anime','discover','asian-drama','live','calendar']);
  const workspaceToolIds = new Set(['streaming-hubs','party']);
  const renderRailItem = (item: SidebarItem) => {
    const Icon = item.iconType;
    const search = item.id === 'search';
    const glyph=item.id?referenceGlyphs[item.id]:undefined;
    return <button type="button" key={item.id??item.name} data-name={item.id}
      data-rail-primary={search?'search':undefined} aria-keyshortcuts={search?'Control+k Meta+k':undefined}
      aria-current={item.isCurrent?'page':undefined} title={item.name} aria-label={item.name} onClick={item.onClick}>
      {item.id==='settings'?<WatchIcon name="SlidersHorizontal" rail="settings" data-settings-scope="workspace"/>:glyph?<WatchIcon name={glyph} rail={item.id}/>:Icon&&<Icon/>}<span className="min-w-0 truncate">{item.name}</span>{search&&<kbd aria-hidden="true"><Trans>Ctrl K</Trans></kbd>}
    </button>;
  };
  const you: SidebarItem = several
    ? switchItem
    : {
        id: 'account',
        name: t`Account`,
        onClick: () => navigate(to.settings('account')),
      };

  const page = cn(
    'relative pb-[calc(var(--nav-bar)+var(--mini-bar,0px))] ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)] pt-[var(--top-bar,0px)]',
    // In place of the sidebar's gutter, which pages leave to it.
    (nav === 'bar' || top || shape === 'corner') &&
      'lg:ps-[calc(2.5rem+env(safe-area-inset-left))]',
    shape === 'floating' &&
      'lg:ps-[calc(var(--side-bar)+env(safe-area-inset-left))]'
  );

  return (
    <>
      {!playing && <PagesWork pathname={pathname} playing={!!playback} />}
      <div
        data-ui="shell"
        data-navigation={nav}
        inert={playing || trailerCovers}
        className={cn(
          desktopArea && 'tsugi-video-shell',
          playing
            ? 'invisible [content-visibility:hidden]'
            : // Faded away from a trailer playing behind it, which goes on.
              trailerCovers
              ? 'invisible opacity-0 [transition:opacity_300ms,visibility_0s_300ms]'
              : 'transition-opacity duration-300'
        )}
      >
        <AppSidebarProvider>
          <AppLayout
            withSidebar={side}
            sidebarSize={nav === 'tv-rail' && named ? 'sm' : 'slim'}
          >
            {side && (
              <AppLayoutSidebar data-ui="sidebar">
                {nav === 'rail' ? (
                  <TouchRail
                    items={items}
                    footerItems={[settingsItem]}
                    you={you}
                    named={named}
                  />
                ) : nav === 'tv-rail' ? (
                  <TvRail
                    items={items}
                    footerItems={[settingsItem]}
                    you={you}
                    open={named}
                  />
                ) : desktopArea && nav === 'sidebar' ? (
                  <TsugiRail area="video" workspaceSettings={{ label: t`Open workspace settings`, open: () => navigate(to.settings()) }} className="tsugi-server-rail" utilities={<><nav className="tsugi-rail-local" aria-label={t`Movie tools`}>{movieItems.filter(item=>workspaceToolIds.has(item.id??'')).map(renderRailItem)}{renderRailItem(settingsItem)}</nav><HistoryButtons/></>} footer={
                    <button type="button" data-name="account" aria-label={you.name} title={you.name} onClick={you.onClick}>
                      <YouIcon /><span className="min-w-0 truncate">{user.Name ?? you.name}</span>
                    </button>
                  }>
                    <nav className="tsugi-rail-local" aria-label={t`Movies navigation`}>
                      {movieItems.filter(item=>item.id==='search').map(renderRailItem)}
                      <span className="tsugi-rail-label"><Trans>Explore</Trans></span>
                      {movieItems.filter(item=>exploreIds.has(item.id??'')).map(renderRailItem)}
                      <span className="tsugi-rail-label"><Trans>Your library</Trans></span>
                      {movieItems.filter(item=>item.id!=='search'&&!workspaceToolIds.has(item.id??'')&&!exploreIds.has(item.id??'')).map(renderRailItem)}
                    </nav>
                  </TsugiRail>
                ) : (
                  <Sidebar
                    header={<Logo />}
                    items={movieItems}
                    belowItems={<HistoryButtons />}
                    footerItems={[settingsItem]}
                    footer={
                      <>
                        <SidebarAccount you={you} />
                      </>
                    }
                  />
                )}
              </AppLayoutSidebar>
            )}
            {shape === 'floating' &&
              (nav === 'rail' ? (
                <TouchRail
                  items={items}
                  footerItems={[settingsItem]}
                  you={you}
                  named={named}
                  floating
                />
              ) : (
                <TvRail
                  items={items}
                  footerItems={[settingsItem]}
                  you={you}
                  open={named}
                  floating
                />
              ))}
            <AppLayout>
              <AppLayoutContent
                style={
                  top
                    ? ({
                        // Narrow windows have the bottom bar instead, but a TV's web view may be narrower still.
                        [nav === 'top' ? '--top-bar-wide' : '--top-bar']:
                          TOP_BAR_HEIGHT[topBar],
                      } as React.CSSProperties)
                    : shape === 'floating'
                      ? ({
                          '--side-bar':
                            FLOAT_GUTTER[nav === 'rail' ? 'touch' : 'tv'][
                              named ? 'named' : 'icons'
                            ],
                        } as React.CSSProperties)
                      : undefined
                }
                className={cn(
                  // A page swiped past the edge mustn't widen the document.
                  touch && !currentHost().tv && 'overflow-x-clip',
                  shape === 'corner' &&
                    (nav === 'rail'
                      ? 'lg:[--top-bar:calc(1rem+3.875rem)]'
                      : '[--top-bar:calc(1.5rem+3.875rem)]'),
                  nav === 'top' && 'lg:[--top-bar:var(--top-bar-wide)]'
                )}
              >
                {shape === 'corner' && (
                  <CornerMenu
                    items={items}
                    footerItems={[settingsItem]}
                    you={you}
                    tv={nav === 'tv-rail'}
                  />
                )}
                {top && (
                  <TopTabs
                    style={topBar}
                    names={tabNames === 'shown'}
                    tv={nav === 'tv-top'}
                    // A row of named tabs fills up; these sit with the icons at its end.
                    items={items.filter(
                      (i) => i !== together && i !== playlists
                    )}
                    footerItems={[playlists, together, settingsItem]}
                    you={you}
                  />
                )}
                <VersionPickerProvider>
                  <RemoteTarget />
                  <ReminderHost />
                  <RandomPick />
                  <PlaylistsHost />
                  {currentHost().watchNext && <WatchNextSync />}
                  <ItemMenuHost>
                    <GlideLayers name="page">
                      <PageStack className={page} covered={playing} />
                    </GlideLayers>
                  </ItemMenuHost>
                </VersionPickerProvider>
              </AppLayoutContent>
            </AppLayout>
          </AppLayout>
          {!currentHost().tv && (
            <MobileNav
              items={items}
              places={[
                ...hubItems,
                ...(kaiEdition ? items.filter(item => item.id === 'anime' || item.id === 'asian-drama') : []),
                ...(live ? [live] : []),
                ...(downloads ? [downloads] : []),
                activity,
                calendar,
                playlists,
                ...(kaiEdition ? items.filter(item => item.id === 'taste') : []),
                together,
                ...mediaItems,
                ...items.filter(onBar),
              ]}
              menuItems={several ? [settingsItem, switchItem] : [settingsItem]}
              wide={nav === 'bar'}
              named={tabNames === 'shown'}
            />
          )}
          <ConnectionNote />
        </AppSidebarProvider>
      </div>
      {playing && <Outlet />}
      {playback && (
        <PlayerPage
          key={`${playback.itemId}|${playback.sourceId}|${playback.playlist ?? ''}`}
          itemId={playback.itemId}
          sourceId={playback.sourceId}
          startMs={playback.startMs}
          playlist={playback.playlist}
          mini={playback.mini}
          viewingId={playback.viewingId}
        />
      )}
      <PartyHost />
      <RemoteSheet />
    </>
  );
}

/**
 * Tells the playback which way its page closed, by the history entry it left
 * for: an earlier one is Back.
 */
function usePlayerLeaving() {
  const onPlayer = useChildMatches({
    select: (matches) =>
      /^\/play\/(?!trailer\/)/.test(matches[0]?.pathname ?? ''),
  });
  const index = useRouterState({
    select: (s) => s.location.state.__TSR_index ?? 0,
  });
  const was = React.useRef({ onPlayer, index });
  React.useLayoutEffect(() => {
    const before = was.current;
    was.current = { onPlayer, index };
    if (!before.onPlayer || onPlayer) return;
    leftPlayback(
      index < before.index
        ? 'back'
        : index > before.index
          ? 'forward'
          : 'replace'
    );
  }, [onPlayer, index]);
}

/** What runs while pages are open, and stops while the player is; downloads start nothing new while the mini player plays. */
function PagesWork({
  pathname,
  playing,
}: {
  pathname: string;
  playing: boolean;
}) {
  useDiscordBrowsing(pathname);
  usePendingStops();
  useWebGpuWarmUp();
  useAction('search', () => navigate(to.search(), { keepScroll: currentHost().name === 'desktop' }));
  useAction('home', () => navigate(to.home));
  return (
    <>
      <DownloadRunner paused={playing} />
      {shellHost() && <UpdatePrompt />}
      {usageStatsOffered() && <UsageStats />}
    </>
  );
}

function DownloadRunner({ paused }: { paused: boolean }) {
  useDownloadRunner(paused);
  return null;
}

/** How much of the page's left a floating rail keeps clear. */
const FLOAT_GUTTER = {
  touch: {
    named: 'calc(1rem + 4.75rem + 2px + 1rem)',
    icons: 'calc(1rem + 3.75rem + 2px + 1rem)',
  },
  tv: {
    named: 'calc(1.5rem + 14rem + 1.5rem)',
    icons: 'calc(1.5rem + 4rem + 2px + 1.5rem)',
  },
};
