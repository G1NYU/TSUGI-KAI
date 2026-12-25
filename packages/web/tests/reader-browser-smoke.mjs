import { verifyKaiProfileGlassDock } from './kai-profile-glass-dock-browser.mjs';
import { verifyKaiDetailReadability } from './kai-detail-readability-browser.mjs';
import { verifyKaiPageFiltersBrowser } from './aio-page-filters-browser.mjs';
import { verifyKaiPlaylistDrawerBrowser } from './kai-playlists-drawer-browser.mjs';
import { verifyExpressiveSettingsSlidersBrowser } from './expressive-settings-slider-browser.mjs';
import { verifyKaiItemActionsMenu } from './kai-item-actions-menu-browser.mjs';
import { verifyKaiEpisodeBadgesBrowser } from './kai-episode-badges-browser.mjs';
import { verifyKaiAioWorkspaceHandoff } from './kai-aio-workspace-handoff-browser.mjs';
import { verifyKaiDockedScroll } from './kai-docked-scroll-browser.mjs';
import { verifyReaderSetupBrowser } from './reader-setup-browser.mjs';
import { verifyKaiRetainedHubs } from './kai-retained-hubs-browser.mjs';
import { verifyKaiEdition, verifyKaiImportedWatchRows, verifyKaiEditorialCalendar } from './kai-edition-browser.mjs';
import { verifyBakedArtworkFallbackBrowser } from './baked-artwork-fallback-browser.mjs';
import { verifyFilePickerDesignBrowser, verifyMusicFileActionsBrowser } from './file-picker-design-browser.mjs';
import { verifySilkControlsBrowser } from './silk-controls-browser.mjs';
import { verifyTypographyBrowser } from './typography-browser.mjs';
import { verifyWatchDetailControlsBrowser } from './watch-detail-controls-browser.mjs';
import { verifyAnimeEpisodePerformanceBrowser } from './anime-episode-performance-browser.mjs';
import { verifyAiringTastePolish } from './watch-airing-taste-polish-browser.mjs';
import { verifyWatchAutoplayBrowser } from './watch-autoplay-browser.mjs';
import { verifyWatchPauseSynopsisBrowser } from './watch-pause-synopsis-browser.mjs';
import { verifyWatchOpeningBrowser, verifyWatchAutoplayNextBrowser } from "./watch-opening-browser.mjs";
import { verifyTsugiAppLanguagesBrowser } from './tsugi-app-languages-browser.mjs';
import { verifyLiquidGlassBrowser } from './liquid-glass-browser.mjs';
import { verifyDiscoverToolbar } from './watch-discover-toolbar-browser.mjs';
import { verifyWatchHeroHandoffBrowser } from './watch-hero-handoff-browser.mjs';
import { verifyWatchPreparedReentryBrowser } from './watch-prepared-reentry-browser.mjs';
import { verifyWatchHomeLauncherOrderBrowser } from './watch-home-launcher-order-browser.mjs';
import { verifyCarouselMotionBrowser } from './carousel-motion-browser.mjs';
import { verifyReleaseCalendarBrowser } from './release-calendar-browser.mjs';
import { verifyWatchCollectionResultArrowsBrowser } from './watch-collection-result-arrows-browser.mjs';
import { verifyWatchAioHomeLifecycleBrowser } from './watch-aio-home-lifecycle-browser.mjs';
import { verifyVideoTextBrowser } from './video-text-browser.mjs';
import { verifyWatchTasteInstrument } from './watch-taste-instrument-browser.mjs';
import { verifyWatchProviderCataloguesBrowser } from './watch-provider-catalogues-browser.mjs';
import { verifySharedSearchControlsBrowser } from './shared-search-controls-browser.mjs';
import { verifyMusicPortableResumeBrowser } from './music-portable-resume-browser.mjs';
import { verifyMusicNetworkBrowser, verifyMusicSettingsDrawerDensityBrowser, verifyMusicWebDavBrowser } from './music-network-browser.mjs';
import { verifyWindowsMusicSettingsBrowser } from './windows-music-settings-browser.mjs';
import { verifyNativeMusicOutputBrowser } from './music-native-output-browser.mjs';
import { verifyDlnaMusicSettingsBrowser } from './dlna-music-settings-browser.mjs';
import { verifyClassicTransportGlassBrowser } from './classic-transport-glass-browser.mjs';
import { verifyFrostedPlayerBrowser, verifyFrostedRolloutBrowser } from './frosted-player-browser.mjs';
import { verifyPlayerSettingsDrawer } from './player-settings-browser.mjs';
import { verifySettingsBlueprintBrowser } from './settings-blueprint-browser.mjs';
import { verifyHubSettingsBlueprintBrowser } from './hub-settings-blueprint-browser.mjs';
import { verifyWatchSettingsOverlaysBrowser } from './watch-settings-overlays-browser.mjs';
import { verifySettingsInteractionMotionBrowser } from './settings-interaction-motion-browser.mjs';
import { choosePlayerSetting, playerChoiceValue } from './player-setting-choice-browser.mjs';
// Browser-level test using the real standalone Tsugi web application and
// an original, deterministic fake native bridge. No external manga source,
// desktop EXE, Java download, user credentials or package artifact is used.
import assert from 'node:assert/strict';
import { runRemainingIndependentVerifiers, selectIndependentVerifiers, withFreshVerifierBrowser } from './independent-browser-verifiers.mjs';
import { pdfFixture, epubFixture } from './ebook-fixtures.mjs';
import { assertReadingCatFits } from './reader-cat-geometry-browser.mjs';
import { verifyAppSeparatorsBrowser } from './app-separators-browser.mjs';
import { verifyMoviesLayoutBrowser } from './movies-layout-browser.mjs';
import { verifyAioRefractBrowser } from './aio-refract-browser.mjs';
import { verifyWatchCataloguesOffBrowser } from './watch-catalogues-off-browser.mjs';
import { verifyLiveTvWorkspaceBrowser } from './live-tv-workspace-browser.mjs';
import { verifyInkRadioBrowser, verifyMusicAudioBrowser, verifyWatchMusicContinuityBrowser, verifyProviderBadgeLayoutsBrowser } from './music-audio-browser.mjs';
import { verifyEclipseContinuousBrowser } from './eclipse-continuous-browser.mjs';
import { verifyEclipseHlsBrowser } from './eclipse-hls-browser.mjs';
import { verifyAccentOptionsBrowser } from './accent-options-browser.mjs';
import { verifyMediaControlGlideBrowser } from './media-control-glide-browser.mjs';
import { verifyHomeDeskBrowser } from './home-desk-browser.mjs';
import { verifyAppearancePickerBrowser } from './appearance-picker-browser.mjs';
import { verifyHomePointerGlowBrowser } from './home-pointer-glow-browser.mjs';
import { verifyHomeHubDockBrowser } from './home-hub-dock-browser.mjs';
import { verifyHomeBackgroundBrowser } from './home-background-browser.mjs';
import { verifyAnimatedListBrowser } from './animated-list-browser.mjs';
import { verifyUpNextBrowser } from './up-next-browser.mjs';
import { verifyExactUpNextBrowser } from './exact-up-next-browser.mjs';
import { verifyEpubNotebookBrowser } from './epub-notebook-browser.mjs';
import { verifyReadingNotebookBrowser } from './reading-notebook-browser.mjs';
import { verifySmartPlaylistsBrowser } from './smart-playlists-browser.mjs';
import { verifyVaultQueueControlBrowser } from './vault-queue-control-browser.mjs';
import { verifyKaiDownloadFoldersBrowser } from './kai-download-folders-browser.mjs';
import { verifyVaultVisibleControlsBrowser, verifyVaultFolderBrowser } from './vault-visible-controls-browser.mjs';
import { verifyVaultVideoBrowser } from './vault-offline-video-browser.mjs';
import { verifyReaderCategoryCardBrowser } from './reader-category-card-browser.mjs';
import { verifyVaultYouTubePlaylistBrowser } from './vault-youtube-playlist-browser.mjs';
import { verifyVaultYouTubeSessionBrowser } from './vault-youtube-session-browser.mjs';
import { verifyMusicReactivityBrowser } from './music-reactivity-browser.mjs';
import { verifyMusicArtworkBrowser } from './music-artwork-browser.mjs';
import { verifyMusicPlayerLayoutBrowser } from './music-player-layout-browser.mjs';
import { verifyMusicVolumeFaderBrowser } from './music-volume-fader-browser.mjs';
import { verifyMusicReferenceBrowser } from './music-reference-browser.mjs';
import { verifyMusicLyricsBrowser } from './music-lyrics-browser.mjs';
import { verifyBrushHeadingsBrowser } from './brush-headings-browser.mjs';
import { verifyRestoreSessionBrowser } from './restore-session-browser.mjs';
import { verifyExtensionUpdatesBrowser } from './extension-updates-browser.mjs';
import { verifyMihonImportBrowser } from './mihon-import-browser.mjs';
import { verifyMalMangaBrowser, verifyMalMangaCoverBatchBrowser } from './mal-manga-browser.mjs';
import { verifyMusicMiniMascotBrowser } from './music-mini-mascot-browser.mjs';
import { verifyMusicDiscoverEntryBrowser } from './music-discover-entry-browser.mjs';
import { verifyMusicDiscoverLowerBrowser } from './music-discover-lower-browser.mjs';
import { verifyAnimeMusicBrowser, verifyAnimeMusicShowcaseBrowser } from './anime-music-browser.mjs';
import { verifyMihonReconstructionBrowser } from './mihon-reconstruction-browser.mjs';
import { verifyDiscordPresenceBrowser } from './discord-presence-browser.mjs';
import { verifyDiscordAccountBrowser } from './discord-account-browser.mjs';
import { verifyDiscordWebhooksBrowser } from './discord-webhooks-browser.mjs';
import { verifyYouTubeSessionBrowser } from './youtube-session-browser.mjs';
import { verifyInkVideoSearchBrowser } from './ink-video-search-browser.mjs';
import { verifySoundCloudBrowser } from './soundcloud-browser.mjs';
import { verifyDownloadCleanupBrowser, verifyReaderReleaseBrowser } from './download-cleanup-browser.mjs';
import { verifyTsugiUpdaterBrowser } from './tsugi-updater-browser.mjs';
import { verifyReaderCacheCleanupBrowser } from './reader-cache-cleanup-browser.mjs';
import { verifySourceFeedBrowser } from './source-feed-browser.mjs';
import { verifyMusicMixBuilderBrowser } from './music-mix-builder-browser.mjs';
import { verifyWatchDoubleFeatureBrowser } from './watch-double-feature-browser.mjs';
import { verifyWatchTasteBrowser } from './watch-taste-browser.mjs';
import { verifyWatchTasteAnswerBreakBrowser } from './watch-taste-answer-break-browser.mjs';
import { verifyPreinstallHealthBrowser, verifySourceLanguageGroupsBrowser, verifySourceMetadataBrowser } from './source-metadata-browser.mjs';
import { verifySourceSettingsBrowser } from './source-settings-browser.mjs';
import { verifyReaderGlobalSearchBrowser } from './reader-global-search-browser.mjs';
import { verifySourceIconsBrowser } from './source-icons-browser.mjs';
import { verifyReaderSettingsSearchBrowser } from './reader-settings-search-browser.mjs';
import { verifyWorkspaceSettingsSearchBrowser } from './workspace-settings-search-browser.mjs';
import { verifyReaderProgressRaceBrowser } from './reader-progress-race-browser.mjs';
import { verifyReaderPagedProgressBrowser } from './reader-paged-progress-browser.mjs';
import { verifyReaderRepositoriesBrowser } from './reader-repositories-browser.mjs';
import { verifySupportSummaryBrowser } from './support-summary-browser.mjs';
import { verifyMangaChapterBandsBrowser, verifyReaderDownloadsBrowser } from './reader-downloads-browser.mjs';
import { verifyLocalComicImportBrowser } from './local-comic-import-browser.mjs';
import { verifyAddonConfigurationBrowser, verifyMoviesHomePerformanceBrowser, verifyMoviesRestoreBridgeBrowser, verifyStremioAddonsBrowser, verifyWatchSettingsEntryBrowser, verifyWatchSpotlightArtworkBrowser, verifyWatchDirectNextBrowser } from './stremio-addons-browser.mjs';
import { verifySourceHealthBrowser } from './source-health-browser.mjs';
import { verifyAnimeSeriesLinksBrowser } from './anime-series-links-browser.mjs';
import { verifyLocalLibrarySearchBrowser } from './local-library-search-browser.mjs';
import { verifyWatchSearchPalette } from './watch-search-palette-browser.mjs';
import { verifyWatchControllerBrowser } from './watch-controller-browser.mjs';
import { verifySharedPalette } from './shared-search-palette-browser.mjs';
import { verifyAnimeThemeCommand } from './anime-theme-command-browser.mjs';
import { verifyMyAiringBrowser } from './my-airing-browser.mjs';
import { verifyAnimeFeaturedBrowser } from './anime-featured-browser.mjs';
import { verifyAnimeTvVersionBrowser, verifyAnimeThemeDiscoveryBrowser } from './anime-tv-version-browser.mjs';
import { verifyWatchWindowChromeBrowser } from './watch-window-chrome-browser.mjs';
import { verifyAccountAvatarsBrowser } from './account-avatars-browser.mjs';
import { verifyWatchCustomPosterBrowser } from './watch-custom-poster-browser.mjs';
import { verifyMusicPlaybackFallbackBrowser } from './music-playback-fallback-browser.mjs';
import { verifyPortableCataloguesBrowser } from './portable-catalogues-browser.mjs';
import { verifyAsianDramaBrowser } from './watch-asian-drama-browser.mjs';
import { verifyWatchAmvArchiveBrowser } from './watch-amv-archive-browser.mjs';
import { verifyExplorerAudioBrowser, verifyVaultAudioImportsBrowser } from './vault-audio-import-browser.mjs';
import { verifyVaultBookImportsBrowser } from './vault-book-import-browser.mjs';
import { verifyNovelReadingBrowser } from './novel-reading-browser.mjs';
import { verifyNovelReadingWorkspaceBrowser } from './novel-reading-workspace-browser.mjs';
import { verifyBooksReaderDeskBrowser } from './books-reader-desk-browser.mjs';
import { verifyBooksHeroBrowser } from './books-hero-browser.mjs';
import { verifyBooksCarouselBrowser } from './books-carousel-browser.mjs';
import { verifyNarrationFollowBrowser } from './reader-pocket-browser.mjs';
import { verifyStartupSplashBrowser } from './startup-splash-browser.mjs';
import { verifyLightNovelShelfBrowser } from './light-novel-browser.mjs';
import { verifyLightNovelExtensionsBrowser } from './light-novel-extensions-browser.mjs';
import { verifyEpubReadingWidthBrowser } from './epub-reading-width-browser.mjs';
import { verifyNovelDownloadsBrowser } from './novel-downloads-browser.mjs';
import { verifyLightNovelShelfTransferBrowser } from './light-novel-transfer-browser.mjs';
import { verifyLandscapeDecorationBrowser } from './landscape-decoration-browser.mjs';
import { verifyMusicBrainzBrowser, verifyMusicBrainzArtworkBrowser, verifyMusicBrainzCatalogueBrowser, verifyMusicBrainzEditionsBrowser } from './musicbrainz-browser.mjs';
import { verifyMusicArtistRadioBrowser } from './music-artist-radio-browser.mjs';
import { verifyMusicMoodBrowser } from './music-mood-browser.mjs';
import { verifyMusicAlbumDiscsBrowser } from './music-album-discs-browser.mjs';
import { verifyMusicTrackInformationBrowser } from './music-track-information-browser.mjs';
import { verifyReaderHeroBrowser, verifyReaderResumeBrowser, verifyReaderReturnScrollBrowser } from './reader-resume-browser.mjs';
import { verifyQueuePlaylistBrowser } from './music-queue-playlist-browser.mjs';
import { verifyMusicLibraryHistoryBrowser } from './music-library-history-browser.mjs';
import { verifyMusicLibraryLayoutBrowser } from './music-library-layout-browser.mjs';
import { verifyMusicLibraryDetailToolsBrowser } from './music-library-detail-tools-browser.mjs';
import { verifyMusicSavedOwnerBrowser } from './music-saved-owner-browser.mjs';
import { verifyDiscoverSuggestionFallbackBrowser, verifyEclipseCatalogueBrowser, verifyMusicPlaylistNavigationBrowser } from './music-eclipse-catalogue-browser.mjs';
import { verifyMusicSearchHistoryBrowser } from './music-search-history-browser.mjs';
import { verifyMusicSearchSourceBrowser } from './music-search-source-browser.mjs';
import { verifyMusicReleaseFeedbackBrowser } from './music-release-feedback-browser.mjs';
import { verifyMusicFollowingBrowser } from './music-followed-artists-browser.mjs';
import { verifyMusicCollectionHistoryBrowser } from './music-collection-history-browser.mjs';
import { verifyReaderContinuousBrowser } from './reader-continuous-browser.mjs';
import { verifyReaderDirectionBrowser } from './reader-direction-browser.mjs';
import { verifyReaderDisplayBrowser } from './reader-display-browser.mjs';
import { verifyMusicArtistCollaboratorsBrowser } from './music-artist-collaborators-browser.mjs';
import { verifyMusicPagedPlaylistHistoryBrowser } from './music-paged-playlist-history-browser.mjs';
import { verifyStoriesBrowser, verifyStoriesFloatingGlassBrowser, verifyStoryResumeLayoutBrowser } from './stories-browser.mjs';
import { verifyWatchCollectionsBrowser } from './watch-collections-browser.mjs';
import { verifyWorkspacePolishBrowser } from './workspace-polish-browser.mjs';
import { verifyDesktopDesignCraftBrowser } from './desktop-design-craft-browser.mjs';
import { verifyWorkspaceCraftBrowser } from './workspace-craft-browser.mjs';
import { verifySharedSidebarCorrectionsBrowser } from './shared-sidebar-corrections-browser.mjs';
import { verifyWorkspaceAtmosphereBrowser } from './workspace-atmosphere-browser.mjs';
import { verifyReaderExtensionRecoveryBrowser } from './reader-extension-recovery-browser.mjs';
import { verifyRedoReaderBrowser } from './redo-reader-browser.mjs';
import { pathToFileURL } from 'node:url';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
const { chromium } = await import(pathToFileURL(process.env.TSUGI_READER_PLAYWRIGHT).href);
const origin = process.env.TSUGI_READER_ORIGIN || 'http://127.0.0.1:4179';
const verifierSpecification = process.env.TSUGI_BROWSER_VERIFIERS;
async function waitForOrigin() {
  const deadline = Date.now() + 180_000;
  while (true) {
    try {
      const r = await fetch(origin, { signal: AbortSignal.timeout(4000) });
      if (r.ok) break;
    } catch { /* dev server is still compiling */ }
    if (Date.now() > deadline) throw new Error('Tsugi reader dev server did not start');
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
const launchBrowser = () => chromium.launch({
  headless: true, executablePath: process.env.TSUGI_READER_CHROMIUM || undefined,
});
const useFreshBrowser = verify => withFreshVerifierBrowser(launchBrowser, verify);
let browser;
async function closeMainBrowser() {
  const active = browser;
  browser = undefined;
  await active?.close();
}
readerSmoke: try {
  if (verifierSpecification === undefined) {
    await waitForOrigin();
    browser = await launchBrowser();
  }
  const page = await browser?.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page?.setDefaultTimeout(30_000);
  // These previews use deliberately synthetic media artwork and mocked provider metadata.
  // They verify layout and interaction, not live-server artwork quality or native Windows rendering.
  const screenshotDir = process.env.TSUGI_DESIGN_SCREENSHOTS;
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  const capture = async (name) => { if (screenshotDir) await page.screenshot({ path: join(screenshotDir, name + '.png'), animations: 'disabled' }); };
  const errors = [];
  page?.on('pageerror', (error) => errors.push(error.message));
  function installDesktopFixture(enableFloating = false, musicTrackTitle = 'Native fixture track', fullDiscoverCarousel = false, seedLegacyVisuals = true) {
    if (window.top !== window) return;
    // Existing visual regressions exercise an explicitly established Standard
    // profile, not first launch. The rollout verifier clears these seeds.
    if(seedLegacyVisuals){
      if (localStorage.getItem('tsugi-player-visuals-v1')===null) localStorage.setItem('tsugi-player-visuals-v1','{}');
      localStorage.setItem('tsugi-frosted-player-rollout-v1','true');
      localStorage.setItem('tsugi-frosted-player-notice-v1','true');
    }
    const listeners = new Set();
    const manga = { id: '1', title: 'Tsugi Original Fixture', author: 'Tsugi', thumbnailUrl: '/api/v1/manga/1/thumbnail', inLibrary: true, unreadCount: 2, description: '**Original fixture** for reader tests.', genre: ['Adventure'] };
    const chapters = [{ id: 11, name: 'Chapter 1', chapterNumber: 1, scanlator: 'Original', isRead: false, lastPageRead: 0, pageCount: 4 }, { id: 12, name: 'Chapter 2', chapterNumber: 2, scanlator: 'Original', isRead: false, lastPageRead: 0, pageCount: 4 }];
    manga.categories = { nodes: [] };
    manga.sourceId = '12345';
    manga.readerIdentity = '1'.padStart(64,'0');
    const replacement = { id: '3', sourceId: '67890', readerIdentity: '3'.padStart(64,'0'), title: 'Tsugi Original Fixture', author: 'Tsugi', inLibrary: false, categories: { nodes: [] } };
    const replacementChapters = [{ id: 31, name: 'Chapter 1', chapterNumber: 1, isRead: false, isBookmarked: false, lastPageRead: 0, pageCount: 4 }];
    const batchTitle = { id: '4', sourceId: '67890', title: 'Batch Fixture', author: 'Tsugi', inLibrary: false, categories: { nodes: [] } };
    const state = window.__readerFixture = { requests: [], lastPath: '', serial: 0, installed: false, stores: [], progress: [], nativeMessages: [], nativeRequest: null, musicMetadataRequests: [], vaultJobs: [], vaultRequests: [], categories: [], categorySequence: 0, updateChecks: 0 };
    state.enableMangaRefreshFixture = () => { manga.sourceId = '12345'; state.mangaRefreshFailure = true; };
    state.enableScrollReturnFixture = () => {
      for (let at = 3; at <= 64; at++)
        chapters.push({ ...chapters[0], id: 100 + at, chapterNumber: at, name: 'Chapter ' + at });
    };
    state.enableExactResumeFixture = () => {
      chapters[0].lastPageRead = 1;
      const alternate = { ...chapters[0], id: 13, scanlator: 'Alternate', lastPageRead: 2 };
      chapters.push(alternate);
      manga.lastReadChapter = alternate;
    };
    state.enableImportedCoverFixture=()=>{replacement.thumbnailUrl='/api/v1/manga/3/thumbnail';};
    state.enableMigrationPages = () => {
      state.migrationPages = true;
      Object.assign(chapters[0], { isRead: false, lastPageRead: 2, pageCount: 4 });
      Object.assign(replacementChapters[0], { scanlator: 'Original', isRead: false, lastPageRead: 0, pageCount: 4 });
    };
    const nodes = (items) => ({ nodes: items, totalCount: items.length });
    state.autoAccounts = [];
    state.autoLinks = [];
    const automaticStatus = mangaId => ({
      accounts: state.autoAccounts.map(row => ({...row,
        pending: state.autoLinks.filter(link => link.id === row.id && link.pendingChapter != null).length,
        blocked: state.autoLinks.filter(link => link.id === row.id && link.blocked).length,
      })),
      links: state.autoLinks.filter(link => link.mangaId === mangaId),
      pending: state.autoLinks.filter(link => link.pendingChapter != null).length,
      storageError: false, busy: false,
    });
    state.enableChapterDiscussionFixture = () => {
      chapters[0].sourceCommentId = 'ca'.repeat(32);
      chapters[1].mangaDexChapterId = '12345678-1234-4234-8234-123456789012';
      window.aiostreamsApp.communityMediaThreads = true;
      state.chapterDiscussions = [];
    };
    const emit = (message) => queueMicrotask(() => { for (const listener of listeners) listener(message); });
    state.emitLink = url => emit({ type: 'link', url });
    state.emitOpenedAudio = file => emit({ type: 'music-opened-file', ...file });
    state.emitNativeMusicPosition = position => emit({ type: 'music-audio-state', request:state.nativeRequest, status: 'playing', position, duration:180, error:null });
    state.emitNativeMusicEnd = request => emit({ type: 'music-audio-state', request, status: 'ended', position: 180, duration: 180, error: null });
    state.emitMusicControl = (epoch, action) => emit({ type: 'music-floating-command', epoch, command: { action } });
    state.emitBrowserAudioMeter = (request, level) => emit({ type: 'music-browser-meter', request, level });
    window.aiostreamsApp = {
      protocol: 2, version: 'fixture', platform: 'windows', reading: !new URLSearchParams(location.search).has('readerSetup'), readingSetup: true, readingWebview: new URLSearchParams(location.search).has('sourceWebview'), backupStore: true, tsugiReleaseCheck: true, youtubeMusic: true, youtubeMusicDiscography: true, musicFloating: enableFloating === true, musicFloatingCatalogue: enableFloating === true, nativeMusicAudio: true, torbox: true, device: 'Fixture',
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
      send(message) {
        if (message.type === 'open-community' && state.chapterDiscussions) {
          state.chapterDiscussions.push({key:message.key,context:message.context});
          emit({type:'open-community-result',request:message.request,opened:state.chapterDiscussions.length>1});
          return;
        }
        if(message.type==='tsugi-release-check'){
          const data={latestTag:'v0.1.0',latestCommit:'a'.repeat(40),currentCommit:'c'.repeat(40),status:'different-build',packageBytes:173235714,sha256:'b'.repeat(64),notes:'Fixture release notes'};
          emit({type:'tsugi-release-result',request:message.request,data,error:null});return;
        }
        if(message.type==='backup-request'){
          const a=message.action;
          const backups=state.managedBackups??=([]);
          let data,error=null;
          if(a.kind==='save'||a.kind==='save-scheduled'){
            const createdMs=1760000000000+backups.length;
            const name=(a.kind==='save-scheduled'?'tsugi-auto-backup-':'tsugi-backup-')+createdMs+'-'+(backups.length+1).toString(16).padStart(32,'0')+'.json';
            const row={name,createdMs,bytes:new TextEncoder().encode(a.archive).length,readable:true};
            backups.push({row,archive:a.archive});data=a.kind==='save-scheduled'?{backup:row,removed:0,retentionIncomplete:false}:row;
          }else if(a.kind==='storage')data={rows:['backups','reader','webview','logs','downloads','other',...(a.detailed?['readerChapters','readerCache','webCache']:[])].map((kind,i)=>({kind,bytes:1024*(i+1),files:1,skipped:i===2?1:0,complete:i!==2}))};
          else if(a.kind==='list')data={folder:'C:/Fixture/data/backups',backups:backups.map(item=>item.row)};
          else if(a.kind==='open'){
            const item=backups.find(item=>item.row.name===a.name);
            if(item)data={archive:item.archive};else error='missing';
          }else error='unsupported';
          emit({type:'backup-result',request:message.request,data,error});return;
        }
        if(message.type==='torbox-request'){
          (state.torboxOperations??=[]).push(message.operation);
          if(message.operation==='connect')state.torboxConnected=message.value==='fixture-key';
          if(message.operation==='disconnect')state.torboxConnected=false;
          if(message.operation==='submit')state.torboxLink=message.value;
          const authenticated=!!state.torboxConnected;
          emit({type:'torbox-result',request:message.request,data:{connected:authenticated,items:authenticated?[{id:1,name:'Fixture cloud archive.zip',state:'completed',finished:true},{id:2,name:'Fixture pending audio.m4a',state:'downloading',finished:false}]:[]},error:message.operation==='connect'&&!authenticated?'auth':null});
          return;
        }
        if (message.type === 'download-folder') {
          state.vaultFolderRequests=(state.vaultFolderRequests??0)+1;
          if (!state.vaultNextFolder) return;
          state.vaultFolder=state.vaultNextFolder;
          state.vaultNextFolder=undefined;
          emit({type:'download-state',folder:state.vaultFolder,jobs:state.vaultJobs,vault_rate_mib:state.vaultRate??0,aria2_available:true,persistence_error:state.vaultPersistenceError});
          return;
        }
        if (message.type === 'download-config') {state.vaultConcurrent=message.concurrent;return;}
        if (message.type === 'vault-rate') {state.vaultRate=message.mib;emit({type:'download-state',folder:state.vaultFolder??'Fixture downloads',jobs:state.vaultJobs,vault_rate_mib:state.vaultRate,aria2_available:true});return;}
        if (message.type === 'download-list') {
          emit({type:'download-state',folder:state.vaultFolder??'Fixture downloads',jobs:state.vaultPersistenceError==='read'?[]:state.vaultJobs,vault_rate_mib:state.vaultRate??0,aria2_available:true,persistence_error:state.vaultPersistenceError});return;
        }
        if (message.type === 'download-add') {
          state.vaultRequests.push(message);
          for(const job of message.jobs)state.vaultJobs.push({id:job.id,state:'queued',bytes:0,total:null,error:null,vault_title:job.title});
          emit({type:'download-state',folder:state.vaultFolder??'Fixture downloads',jobs:state.vaultJobs,vault_rate_mib:state.vaultRate??0,aria2_available:true,persistence_error:state.vaultPersistenceError});return;
        }
        if (message.type === 'download-remove') {(state.vaultRemoveRequests??=[]).push(message);return;}
        if (message.type === 'youtube-music-request') {
          state.musicMetadataRequests.push({operation:message.operation,value:message.value});
          if(['page-open','page-next','page-stop'].includes(message.operation)){
            const scopes=state.discographyScopes??=(new Map());
            const item=(id,title,kind,year)=>({musicTwoRowItemRenderer:{title:{runs:[{text:title}]},
              navigationEndpoint:{browseEndpoint:{browseId:id}},subtitle:{runs:[{text:kind+' • '+year}]}}});
            let data,error=null;
            if(message.operation==='page-open'){
              const [scope,kind,artist,...extra]=message.value.split('\n');
              if(!/^[a-f0-9-]{36}$/.test(scope)||!['discography-albums','discography-singles'].includes(kind)||artist!=='UCfixtureNav'||extra.length)error='Invalid discography fixture scope';
              else {
                scopes.set(scope,kind);
                data=kind==='discography-albums'?{rows:[item('MPREfixtureNav','Navigation fixture album','Album','2022'),item('MPREfixtureNav2','Additional fixture album','Album','2023')],more:true,limited:false}
                  :{rows:[item('MPREfixtureSingle','Navigation fixture single','Single','2024'),item('MPREfixtureEP','Additional fixture EP','EP','2025')],more:false,limited:false};
              }
            }else if(message.operation==='page-next'){
              const kind=scopes.get(message.value);
              if(kind!=='discography-albums')error='Unknown discography fixture scope';
              else {scopes.delete(message.value);data={rows:[item('MPREfixtureNav2','Additional fixture album','Album','2023'),item('MPREfixtureNav3','Final fixture album','Album','2024')],more:false,limited:false};}
            }else{scopes.delete(message.value);data={closed:true};}
            emit({type:'youtube-music-result',request:message.request,data:data??null,error});return;
          }
          if (message.operation === 'cache') {
            if (message.value === 'enable') state.recentAudioEnabled = true;
            if (message.value === 'disable') state.recentAudioEnabled = false;
            emit({type:'youtube-music-result',request:message.request,data:{enabled:!!state.recentAudioEnabled},error:null});
            return;
          }
          if (state.eclipseRadioChain && ['search','radio'].includes(message.operation)) {
            const rows=state.eclipseRadioChain;
            const key=at=>'chain'+String(at).padStart(6,'0');
            const index=rows.findIndex((row,at)=>message.operation==='search'
              ? row.artist+' '+row.title===message.value : key(at)===message.value);
            if(index>=0){
              const {title,artist}=rows[index];
              const data=message.operation==='search'
                ? [{musicResponsiveListItemRenderer:{playlistItemData:{videoId:key(index)},flexColumns:[title,artist].map(text=>({musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text}]}}}))}}]
                : (() => {
                  const panel=rows.slice(index+1,index+6).map(({title,artist},i)=>({playlistPanelVideoRenderer:{
                    videoId:key(index+i+1),title:{runs:[{text:title}]},longBylineText:{runs:[{text:artist}]},lengthText:{runs:[{text:'0:12'}]},
                  }}));
                  return {contents:{singleColumnMusicWatchNextResultsRenderer:{tabbedRenderer:{watchNextTabbedResultsRenderer:{tabs:[
                    {tabRenderer:{content:{musicQueueRenderer:{content:{playlistPanelRenderer:{contents:panel}}}}}},
                  ]}}}}};
                })();
              emit({type:'youtube-music-result',request:message.request,data});return;
            }
          }
          if (state.eclipseRadioFixture && message.operation === 'search' && message.value === 'Tsugi CORS audio fixture') {
            const track={musicResponsiveListItemRenderer:{playlistItemData:{videoId:'eclSeed1234'},flexColumns:[
              {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'CORS audio fixture'}]}}},
              {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Tsugi'}]}}},
            ]}};
            emit({type:'youtube-music-result',request:message.request,data:[track],error:null});return;
          }
          if (state.eclipseRadioFixture && message.operation === 'radio' && message.value === 'eclSeed1234') {
            const row=(id,title,artist)=>({playlistPanelVideoRenderer:{videoId:id,title:{runs:[{text:title}]},longBylineText:{runs:[{text:artist}]},lengthText:{runs:[{text:'2:00'}]}}});
            const contents=[row('eclSeed1234','CORS audio fixture','Tsugi'),row('eclNext1234','New radio fixture','Another artist')];
            if(state.eclipseSlowTailFixture)contents.push(row('eclTail1234','Slow unrelated match','Tail artist'));
            const panel={musicQueueRenderer:{content:{playlistPanelRenderer:{contents}}}};
            const data={contents:{singleColumnMusicWatchNextResultsRenderer:{tabbedRenderer:{watchNextTabbedResultsRenderer:{tabs:[{tabRenderer:{content:panel}}]}}}}};
            emit({type:'youtube-music-result',request:message.request,data,error:null});return;
          }
          if (state.eclipseDiscoveryFixture && (message.operation === 'home' || (message.operation === 'browse' && message.value === 'MPREfixturemetadata'))) {
            const track = { musicResponsiveListItemRenderer: {
              playlistItemData: { videoId: 'metadata123' },
              flexColumns: [
                { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'CORS audio fixture' }] } } },
                { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Tsugi' }] } } },
              ],
              fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: '2:00' }] } } }],
            } };
            const second = { musicResponsiveListItemRenderer: {
              ...track.musicResponsiveListItemRenderer,
              playlistItemData: { videoId: 'metadata124' },
              flexColumns: [
                { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Direct audio fixture' }] } } },
                { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Tsugi' }] } } },
              ],
            } };
            const missing = { musicResponsiveListItemRenderer: {
              ...track.musicResponsiveListItemRenderer,
              playlistItemData: { videoId: 'metadata125' },
              flexColumns: [
                { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Unmatched audio fixture' }] } } },
                { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Tsugi' }] } } },
              ],
            } };
            const album = { musicTwoRowItemRenderer: {
              title: { runs: [{ text: 'Metadata fixture album' }] },
              navigationEndpoint: { browseEndpoint: { browseId: 'MPREfixturemetadata' } },
              subtitle: { runs: [{ text: 'Tsugi' }] },
            } };
            const data = message.operation === 'home'
              ? { musicCarouselShelfRenderer: { header: { musicCarouselShelfBasicHeaderRenderer: { title: { runs: [{ text: 'Metadata discovery fixture' }] } } }, contents: [track, album] } }
              : [track, second, missing];
            emit({ type: 'youtube-music-result', request: message.request, data, error: null });
            return;
          }
          const fixturePlaylist = { musicTwoRowItemRenderer: {
            title: { runs: [{ text: 'Fixture playlist' }] },
            navigationEndpoint: { browseEndpoint: { browseId: 'VLfixtureplaylist' } },
            thumbnailRenderer: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://lh3.googleusercontent.com/tsugi-fixture=w120-h120', width: 120, height: 120 }] } } },
          } };
          const fixtureTrack = { musicResponsiveListItemRenderer: {
            playlistItemData: { videoId: 'abcdefghijk' },
            flexColumns: [
              { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: musicTrackTitle }] } } },
              { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [
                { text: 'Navigation fixture artist', navigationEndpoint: { browseEndpoint: { browseId: 'UCfixtureNav' } } },
                { text: ' • ' },
                { text: 'Navigation fixture album', navigationEndpoint: { browseEndpoint: { browseId: 'MPREfixtureNav' } } },
              ] } } },
            ],
            thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://lh3.googleusercontent.com/tsugi-fixture=w120-h120', width: 120, height: 120 }] } } },
          } };
          if (message.operation === 'search-by') {
            const [filter] = message.value.split('\n');
            const track = {musicResponsiveListItemRenderer:{...fixtureTrack.musicResponsiveListItemRenderer,
              playlistItemData:{videoId:filter==='videos'?'abcdefghijl':'abcdefghijk'},
              flexColumns:[
                {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:filter==='videos'?'Native fixture video':'Native fixture track'}]}}},
                {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:filter==='videos'?'Video':'Song'}]}}},
              ]}};
            const item=(id,title)=>({musicTwoRowItemRenderer:{title:{runs:[{text:title}]},navigationEndpoint:{browseEndpoint:{browseId:id}}}});
            const data = filter==='songs'||filter==='videos'?[track]:filter==='playlists'?[fixturePlaylist]:
              filter==='albums'?[item('MPREfixture','Fixture album')]:filter==='artists'?[item('UCfixture','Fixture artist')]:[];
            emit({type:'youtube-music-result',request:message.request,data,error:null});
            return;
          }
          if (message.operation === 'search' && message.value === 'Top fixture') {
            const card={musicCardShelfRenderer:{title:{runs:[{text:'Native fixture track'}]},subtitle:{runs:[{text:'Song'}]},
              onTap:{watchEndpoint:{videoId:'abcdefghijk'}}}};
            const data={contents:{sectionListRenderer:{contents:[card,{musicShelfRenderer:{contents:[fixtureTrack,fixturePlaylist]}}]}}};
            emit({type:'youtube-music-result',request:message.request,data,error:null});
            return;
          }
          if (message.operation === 'browse' && ['UCfixtureNav','MPREfixtureNav'].includes(message.value)) {
            const text=(...values)=>({runs:values.map(text=>({text}))});
            const link=(text,browseId)=>({text,navigationEndpoint:{browseEndpoint:{browseId}}});
            const row={musicResponsiveListItemRenderer:{...fixtureTrack.musicResponsiveListItemRenderer,
              flexColumns:[{musicResponsiveListItemFlexColumnRenderer:{text:text('Navigation track 1')}},
                fixtureTrack.musicResponsiveListItemRenderer.flexColumns[1]]}};
            const item=(id,title,subtitle=text())=>({musicTwoRowItemRenderer:{title:{runs:[link(title,id)]},subtitle}});
            const album=item('MPREfixtureNav','Navigation fixture album',text('2022'));
            const single=item('MPREfixtureSingle','Navigation fixture single',text('Single',' • ','2024'));
            const carousel=(title,contents,preview=false)=>({musicCarouselShelfRenderer:{header:{musicCarouselShelfBasicHeaderRenderer:{title:text(title),...(preview?{moreContentButton:{buttonRenderer:{navigationEndpoint:{browseEndpoint:{browseId:'MPADUCfixtureNav',params:title==='Albums'?'albums%3D':'singles%3D'}}}}}:{})}},contents}});
            const list=contents=>({sectionListRenderer:{contents}});
            const tabs=contents=>[{tabRenderer:{content:list(contents)}}];
            const artist={header:{musicImmersiveHeaderRenderer:{title:text('Navigation fixture artist'),monthlyListenerCount:text('1M monthly audience')}},contents:{singleColumnBrowseResultsRenderer:{tabs:tabs([
              {musicShelfRenderer:{title:{runs:[link('Top songs','VLfixtureArtistSongs')]},contents:[row]}},
              carousel('Albums',[album],true),carousel('Singles & EPs',[single],true),
              carousel('Featured on',[item('VLfixtureFeatured','Navigation featured playlist')]),
              carousel('Fans might also like',[item('UCfixtureRelated','Navigation related artist')]),
              {musicDescriptionShelfRenderer:{description:text('Navigation fixture biography')}},
            ])}}};
            const release={contents:{twoColumnBrowseResultsRenderer:{tabs:tabs([
              {musicResponsiveHeaderRenderer:{title:text('Navigation fixture album'),subtitle:text('Album',' • ','2022'),
                straplineTextOne:{runs:[link('Navigation fixture artist','UCfixtureNav')]}}},
            ]),secondaryContents:list([
              {musicShelfRenderer:{contents:[row]}},carousel('Other versions',[item('MPREfixtureEdition','Navigation alternative edition')]),
              carousel('Releases for you',[item('MPREfixtureRelated','Navigation related release')]),
            ])}}};
            emit({type:'youtube-music-result',request:message.request,data:message.value==='UCfixtureNav'?artist:release,error:null});
            return;
          }
          const data = message.operation === 'search' ? [fixtureTrack, fixturePlaylist] : message.operation === 'browse' ? Array.from({length:12},(_,i)=>({musicResponsiveListItemRenderer:{...fixtureTrack.musicResponsiveListItemRenderer,playlistItemData:{videoId:'abcdefghij'+i.toString(36)},flexColumns:[{musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Collection track '+(i+1)}]}}}]}})) : message.operation === 'home' ? { musicCarouselShelfRenderer: {
            header: { musicCarouselShelfBasicHeaderRenderer: { title: { runs: [{ text: 'Fixture recommendations' }] } } },
            contents: [fixtureTrack, fixturePlaylist, ...(fullDiscoverCarousel ? Array.from({length:4},(_,i)=>({musicTwoRowItemRenderer:{
              ...fixturePlaylist.musicTwoRowItemRenderer,
              title:{runs:[{text:i===0?'Mix':'Extra feature '+(i+1)}]},
              navigationEndpoint:{browseEndpoint:{browseId:'VLfixtureextra'+i}},
            }})) : [])],
          } } : message.operation === 'audio' ? { url: 'https://www.youtube.com/watch?v=abcdefghijk', format: 'fixture' } : {};
          emit({ type: 'youtube-music-result', request: message.request, data, error: null });
          return;
        }
        if (message.type === 'music-floating') {
          state.detachedOpen = message.value;
          emit({type:'music-floating',value:message.value});
          return;
        }
        if (message.type === 'music-floating-state') {
          state.detachedState = message.snapshot;
          return;
        }
        if (message.type === 'music-audio-load' || message.type === 'music-audio-control') {
          state.nativeMessages.push(message);
          if (message.type === 'music-audio-load') {
            state.nativeRequest = message.request;
            emit({ type: 'music-audio-state', request: message.request, status: 'playing', position: 0, duration: 180, error: null });
          } else if (message.request === state.nativeRequest && message.action === 'pause') {
            emit({ type: 'music-audio-state', request: message.request, status: message.value ? 'paused' : 'playing', position: 1, duration: 180, error: null });
          } else if (message.request === state.nativeRequest && message.action === 'dsp') {
            emit({ type: 'music-audio-dsp', request: message.request, error: null });
            if ((message.value & 8) !== 0) emit({type:'music-audio-meter',request:message.request,level:.72});
          } else if (message.action === 'stop') state.nativeRequest = null;
          return;
        }
        if (message.type !== 'read-request') return;
        const a = message.action;
        state.requests.push(a.kind === 'auto-tracker-connect' ? { kind: a.kind, id: a.id } : a);
        let data;
        let error = null;
        switch (a.kind) {
          case 'prepare':
            if (state.deferReadingSetup) {
              state.finishReadingSetup = (success) => {
                state.finishReadingSetup = null;
                emit({ type: 'read-result', request: message.request, data: success ? {ready:true} : null, error: success ? null : 'Fixture setup failed' });
              };
              return;
            }
            data = {ready:true}; break;
          case 'engine-read': {
            const q = a.request, f = state.redoFixture;
            const engine = 'kotatsu-redo';
            const identity = (kind,id) => ({ kind, engine, id });
            const capability = (engine, reviewedSources) => ({ engine, implemented:true, inventory:true, browse:true, read:true, library:true, reviewedSources });
            if (q.kind === 'capabilities') {
              data = [capability('suwayomi'), ...(f ? [capability(engine, f.sourceId ? undefined : ['MANGADEX'])] : [])];
              break;
            }
            if (!f) { error = 'Engine not enabled'; break; }
            const sourceId = f.sourceId || 'MANGADEX', sourceName = f.sourceId ? 'Original HTML source' : 'MangaDex';
            const mangaId = sourceId + ':-9223372036854775808', chapterId = mangaId + ':71';
            const title = { identity:identity('manga',mangaId), title:'Original Redo title', authors:['Fixture artist'], contentRating:null, state:null };
            const same = (v,kind,id) => v?.kind === kind && v.engine === engine && v.id === id;
            const session = () => same(q.chapter,'chapter',chapterId) && f.active === q.session && !!f.active;
            const image = () => { state.lastPath = '/__tsugi_read/page/' + ++state.serial; return state.lastPath; };
            const repoUrls = ['https://directory.example.org/kotatsu.json','https://replacement.example.org/redo.json'];
            const repoEntries = [
              {name:sourceName,lang:'all',contentType:'MANGA',upstreamBroken:false,parserId:sourceId,matchStatus:'matched'},
              {name:'Original French',lang:'fr',contentType:'COMICS',upstreamBroken:false,parserId:null},
              {name:'Original Portuguese',lang:'pt-BR',contentType:'MANGA',upstreamBroken:true,parserId:null}
            ];
            const activeRepos = f.repoUrls ??= [];
            const repositories = selected => {
              const summary = url => ({url,siteCount:repoEntries.length,languageCount:3,matchedCount:1});
              return {repositories:activeRepos.map(summary),selected:selected?{summary:summary(selected),entries:repoEntries}:null};
            };
            if (q.engine===engine && q.kind==='repositories') {
              data=repositories(null);
            } else if (q.engine===engine && q.kind==='add-repository' && repoUrls.includes(q.url)) {
              if(!activeRepos.includes(q.url)) activeRepos.push(q.url);
              data=repositories(q.url);
            } else if (q.engine===engine && q.kind==='repository-sources' && activeRepos.includes(q.url)) {
              data=repositories(q.url);
            } else if (q.engine===engine && q.kind==='refresh-repository' && activeRepos.includes(q.url)) {
              if(f.failRepoRefresh)error='Original repository refresh failure';else data=repositories(q.url);
            } else if (q.engine===engine && q.kind==='remove-repository' && activeRepos.includes(q.url)) {
              activeRepos.splice(activeRepos.indexOf(q.url),1);
              data=repositories(null);
            } else if (q.kind === 'source-inventory' && q.engine === engine) {
              const nodes = [[sourceId,sourceName,'en'],['FRENCH','Fixture French','fr'],['PORTUGUESE','Fixture Portuguese','pt-BR'],['UNKNOWN','Fixture unknown',''],['MULTILINGUAL','Fixture multilingual','all']]
                .map(([id,name,lang]) => ({ identity:identity('source',id), name,lang,displayName:null,supportsLatest:null,isConfigurable:null,contentWarning:null,contentType:'MANGA',upstreamBroken:false, ...(f.sourceId ? {desktopReadable:id===sourceId,supportsSearch:id===sourceId} : {}) }));
              data = { engine,nodes,totalCount:nodes.length,complete:true };
            } else if (q.kind === 'catalogue' && same(q.source,'source',sourceId) && [1,2].includes(q.page)) {
              data = { engine,source:q.source,items:q.page===1?[title]:[],nextPage:q.page===1?2:null };
            } else if (q.kind === 'manga' && same(q.manga,'manga',mangaId)) {
              data = { title,description:'Original deterministic fixture.',saved:f.saved,chapters:[{identity:identity('chapter',chapterId),title:'Original Redo chapter',number:1,volume:1,branch:'English',scanlator:'Fixture'}, {identity:identity('chapter',mangaId+':72'),title:'Original next chapter',number:2,volume:1,branch:'English',scanlator:'Fixture'}] };
            } else if (q.kind === 'set-library' && same(q.manga,'manga',mangaId)) {
              f.saved=q.inLibrary; data={identity:q.manga,inLibrary:f.saved};
            } else if (['library','history'].includes(q.kind) && q.engine===engine) {
              data={engine,items:(q.kind==='library'?f.saved:f.progress!==null)?[{identity:title.identity,title:title.title,inLibrary:f.saved,lastChapter:f.progress?identity('chapter',chapterId):null,progress:f.progress}]:[]};
            } else if (q.kind === 'cover' && same(q.manga,'manga',mangaId)) {
              data={path:image(),mangaId};
            } else if (q.kind === 'chapter' && same(q.chapter,'chapter',chapterId)) {
              f.active='redo-'+(++state.serial).toString(16).padStart(32,'0');
              data={identity:q.chapter,session:f.active,pageCount:2,resume:f.progress??{index:0,pageCount:2,finished:false}};
            } else if (q.kind === 'session-page' && session() && [0,1].includes(q.index)) {
              data={path:image(),index:q.index,session:q.session};
            } else if (q.kind === 'progress' && session() && [0,1].includes(q.index)) {
              f.progress={index:q.index,pageCount:2,finished:q.finished||!!f.progress?.finished};data=f.progress;
            } else if (q.kind === 'close-chapter') {
              const closed=session(); if(closed)f.active=null;data={closed};
            } else { error='Unexpected engine fixture request: '+q.kind; }
            break;
          }
          case 'library': data = nodes([state.heroFeatured ? {...manga,lastReadChapter:{...chapters[0],lastReadAt:200}} : manga, { id: '2', title: 'ZZ Missing Fixture', author: 'Tsugi', inLibrary: true, unreadCount: 0, ...(state.heroFeatured?{lastReadChapter:{...chapters[0],id:21,lastReadAt:100}}:{}) }, ...(state.titleSettingsFixture ? [{...replacement,title:'Second reader fixture',inLibrary:true}] : [replacement, batchTitle].filter(item => item.inLibrary)), ...(state.performanceRows ?? [])]); break;
          case 'set-library': {
            const target = [manga, replacement, batchTitle].find(item => Number(item.id) === a.id);
            if (!target) throw new Error('Unknown saved title');
            target.inLibrary = a.inLibrary; data = { manga: target }; break;
          }
          case 'categories': data = nodes(state.categories); break;
          case 'save-category': {
            let category = state.categories.find(item => item.id === a.id);
            if (category) category.name = a.name;
            else { category = { id: ++state.categorySequence, name: a.name, order: state.categorySequence }; state.categories.push(category); }
            data = { category }; break;
          }
          case 'assign-category': {
            const target=[manga,replacement,batchTitle].find(item=>Number(item.id)===a.mangaId);
            if(!target||!state.categories.some(item=>item.id===a.categoryId))throw Error('Unexpected category assignment');
            target.categories.nodes=target.categories.nodes.filter(item=>item.id!==a.categoryId);
            if(a.assigned)target.categories.nodes.push({id:a.categoryId});
            data={manga:target};break;
          }
          case 'delete-category':
            state.categories = state.categories.filter(item => item.id !== a.id);
            for(const target of [manga,replacement,batchTitle])target.categories.nodes=target.categories.nodes.filter(item=>item.id!==a.id);
            data = { category: { id: a.id } }; break;
          case 'history': data = nodes(state.emptyHomeHistory ? [] : [{ ...chapters[0], ...(state.titleSettingsFixture?{lastPageRead:2,isRead:false}:{}), lastReadAt: 1760000000000, manga }]); break;
          case 'updates': data = nodes(state.emptyUpdateBaseline ? [] : [{ ...chapters[1], fetchedAt: 1760000000000, manga }]); break;
          case 'backup-manga': {
            const item=[manga,{id:2,sourceId:'12345',title:'ZZ Missing Fixture'},replacement,batchTitle].find(m=>Number(m.id)===a.id);
            if(!item)throw Error('Missing backup fixture');
            const hash=n=>n.toString(16).padStart(64,'0');
            if (state.migrationPages && [1,3].includes(a.id)) {
              const rows = a.id === 1 ? chapters : replacementChapters;
              data = { id: a.id, identity: hash(a.id), sourceId: item.sourceId, title: item.title,
                categories: state.categories.filter(category=>item.categories?.nodes.some(node=>node.id===category.id)).map(category=>category.name),
                chapters: rows.map(row=>({ id: row.id, identity: hash(row.id), name: row.name, isRead: row.isRead,
                  isBookmarked: !!row.isBookmarked, lastPageRead: row.lastPageRead, pageCount: row.pageCount, lastReadAt: '0' })) };
              break;
            }
            data={id:a.id,identity:hash(a.id),sourceId:item.sourceId,title:item.title,categories:state.categories.filter(category=>item.categories?.nodes.some(node=>node.id===category.id)).map(category=>category.name),chapters:a.id===1?[{id:11,identity:hash(11),name:'Chapter one',isRead:false,isBookmarked:!!state.backupBookmarked,lastPageRead:state.backupPage||0,pageCount:4,lastReadAt:'0'}]:[]};
            break;
          }
          case 'restore-manga-progress': {
            if (state.migrationPages && a.id === 3) {
              const change = a.changes[0], row = replacementChapters[0];
              if (a.identity !== '3'.padStart(64,'0') || a.changes.length !== 1 ||
                  change.identity !== '1f'.padStart(64,'0') || change.page !== 2 ||
                  change.expectedLastPage !== 0 || change.expectedPageCount !== 4 ||
                  change.expectedRead !== false || change.expectedLastReadAt !== '0' ||
                  change.markRead !== false || change.bookmark !== false || row.lastPageRead !== 0)
                throw Error('Unexpected migration page patch');
              row.lastPageRead = change.page;
              data = { confirmed: 1, total: 1, complete: true };
              break;
            }
            if(a.id!==1||a.changes.length!==1||a.changes[0].identity!=='b'.padStart(64,'0'))throw Error('Unexpected restore fixture');
            const change=a.changes[0];
            if(change.bookmark)state.backupBookmarked=true;
            if(change.page!==undefined)state.backupPage=change.page;
            data={confirmed:1,total:1,complete:true};break;
          }
          case 'cached-manga': data = a.id === 3 ? { manga: state.titleSettingsFixture?{...replacement,title:'Second reader fixture',inLibrary:true}:replacement, chapters: replacementChapters } : a.id === 4 ? { manga: batchTitle, chapters: [] } : { manga, chapters: state.titleSettingsFixture ? [{...chapters[0],lastPageRead:2,isRead:false},chapters[1]] : chapters }; break;
          case 'start-library-update': state.updateChecks++; data = { jobsInfo: { isRunning: true, totalJobs: 1, finishedJobs: 0, skippedCategoriesCount: 0, skippedMangasCount: 0 } }; break;
          case 'library-update-status': data = { jobsInfo: { isRunning: false, totalJobs: state.updateChecks ? 1 : 0, finishedJobs: state.updateChecks ? 1 : 0, skippedCategoriesCount: 0, skippedMangasCount: 0 } }; break;
          case 'trackers': data = nodes([{ id: 1, name: 'MyAnimeList', isLoggedIn: !!state.trackerConnected, supportsReadingDates: true, supportsPrivateTracking: false }]); break;
          case 'tracker-login': state.trackerConnected = true; data = { isLoggedIn: true }; break;
          case 'tracker-logout': state.trackerConnected = false; data = { isLoggedIn: false }; break;
          case 'auto-tracker-status': data = automaticStatus(a.mangaId); break;
          case 'auto-tracker-connect':
            if (a.id !== 1 || !['synthetic-only-browser-token','synthetic-only-renewed-browser-token'].includes(a.token)) throw Error('Unexpected automatic account fixture');
            if (a.token === 'synthetic-only-renewed-browser-token') {
              if (!state.autoAccounts.some(row => row.id === a.id)) throw Error('Renewal without a verified account');
            } else state.autoAccounts = [{ id: 1, accountId: 71, enabled: false }];
            data = automaticStatus(); break;
          case 'auto-tracker-enable':
            if (!state.autoAccounts.some(row => row.id === a.id)) throw Error('Automatic account not connected');
            state.autoAccounts.find(row => row.id === a.id).enabled = a.enabled;
            data = automaticStatus(); break;
          case 'auto-tracker-disconnect':
            state.autoAccounts = state.autoAccounts.filter(row => row.id !== a.id);
            state.autoLinks = state.autoLinks.filter(row => row.id !== a.id);
            data = automaticStatus(); break;
          case 'auto-tracker-bind':
            if (a.id !== 1 || a.mangaId !== 1 || a.recordId !== state.trackRecord?.id || !state.autoAccounts.some(row => row.id === a.id)) throw Error('Unexpected automatic binding');
            state.autoLinks = [{ mangaId: 1, recordId: 91, id: 1, remoteId: 44, accountId: 71, pendingChapter: null, blocked: false, error: null }];
            data = automaticStatus(a.mangaId); break;
          case 'auto-tracker-unbind':
            state.autoLinks = state.autoLinks.filter(row => row.mangaId !== a.mangaId || row.recordId !== a.recordId);
            data = automaticStatus(a.mangaId); break;
          case 'auto-tracker-retry':
            for (const row of state.autoLinks.filter(row => row.id === a.id)) { row.blocked = false; row.error = null; }
            data = automaticStatus(); break;
          case 'track-records': data = nodes(state.migrationPages
            ? (a.mangaId===1 ? [{id:91,trackerId:1,remoteId:'44',title:'Original tracker match'}] : [])
            : (state.trackRecord ? [state.trackRecord] : [])); break;
          case 'copy-tracker-binding':
            if(a.originalId!==1||a.replacementId!==3||a.trackerId!==1||a.remoteId!=='44'||a.recordId!==91||
              !a.originalIdentity||!a.replacementIdentity||a.originalIdentity===a.replacementIdentity)throw Error('Unexpected binding migration');
            data={verified:true};break;
          case 'tracker-search': data = { trackSearches: state.trackerSearchResults ?? [{ remoteId: '44', title: 'Original tracker match', totalChapters: 2, publishingType: 'Manga', publishingStatus: 'Finished', startDate: '2025' }] }; break;
          case 'tracker-bind': if (a.remoteId !== '44') throw new Error('Expected lossless tracker ID'); state.trackRecord = { id: 91, trackerId: 1, title: 'Original tracker match', lastChapterRead: 0, totalChapters: 2 }; data = { trackRecord: state.trackRecord }; break;
          case 'tracker-sync': state.trackRecord.lastChapterRead = 1; data = { trackRecords: [state.trackRecord] }; break;
          case 'tracker-unbind': state.trackRecord = null; data = { clientMutationId: null }; break;
          case 'chapter-flags': data = { chapters: [...chapters, ...replacementChapters].filter((chapter) => a.ids.includes(chapter.id)).map((chapter) => { if (typeof a.read === 'boolean') { chapter.isRead = a.read; if (!a.read) chapter.lastPageRead = 0; } if (typeof a.bookmarked === 'boolean') chapter.isBookmarked = a.bookmarked; return { id: chapter.id, isRead: chapter.isRead, isBookmarked: !!chapter.isBookmarked, lastPageRead: chapter.lastPageRead }; }) }; break;
          case 'stores': data = nodes(state.stores); break;
          case 'add-store': state.stores.push({ name: 'Original fixture store', indexUrl: a.index }); data = { ok: true }; break;
          case 'refresh-extensions':
            if (state.recoverExtensionFixture) {
              state.finishExtensionRefresh = () => {
                state.recoverExtensionFixture.refreshed = true;
                emit({ type: 'read-result', request: message.request, data: { ok: true }, error: null });
              };
              return;
            }
            data = { ok: true }; break;
          case 'extensions':
            if (state.redoFixture?.testOrigins) {
              const entries=state.stores.map((store,index)=>({
                pkgName:'org.tsugi.originfixture'+index,name:'Comic source '+(index+1),lang:'en',versionName:'1.6',
                storeIndexUrl:store.indexUrl,isInstalled:false,isObsolete:false
              }));
              data=nodes(entries.filter(row=>!a.store || a.store===row.storeIndexUrl));
              break;
            }
            if (state.recoverExtensionFixture) {
              const recover = state.recoverExtensionFixture;
              const entries = [{ pkgName: 'org.tsugi.alreadyinstalled', name: 'Existing fixture', lang: 'en', versionName: '1.6.1', storeIndexUrl: state.stores[0].indexUrl, isInstalled: true, isObsolete: false },
                { pkgName: 'org.tsugi.freshfixture', name: 'Recoverable fixture', lang: 'en', versionName: recover.refreshed ? '1.6.2' : '1.6.1', storeIndexUrl: state.stores[0].indexUrl, isInstalled: recover.installed, isObsolete: false }];
              data = nodes(entries.filter(extension => (!a.query || extension.name.toLowerCase().includes(a.query.toLowerCase())) && (a.installed === undefined || a.installed === extension.isInstalled)));
              break;
            }
            data = nodes(state.stores.length && (a.installed === undefined || a.installed === state.installed) && (!a.language || a.language === 'en') && (!a.updatesOnly || (state.installed && state.fixtureHasUpdate)) ? [{ pkgName: 'org.tsugi.fixture', name: 'Original extension', lang: 'en', versionName: '1.6', storeIndexUrl: state.stores[0].indexUrl, isInstalled: state.installed, isObsolete: false, hasUpdate: !!state.fixtureHasUpdate && state.installed }] : []); break;
          case 'install-extension':
            if (state.recoverExtensionFixture) {
              const recover = state.recoverExtensionFixture;
              if (a.package !== 'org.tsugi.freshfixture') throw Error('Unexpected attempt to change the existing fixture');
              if (!recover.refreshed) { error = 'This extension’s download link was not found. Use Check extension updates, then try Install again.'; break; }
              recover.installed = true;
            }
            state.installed = true; data = { ok: true }; break;
          case 'sources':
          case 'source-inventory':
            if (a.kind === 'source-inventory' && state.failManagementInventory) { error = 'Fixture management metadata unavailable'; break; }
            if (a.kind === 'sources' && state.failSearchInventory) { error = 'Fixture search inventory unavailable'; break; }
            data = { ...nodes(state.installed ? [{ id: '12345', name: 'Original source', lang: 'en', supportsLatest: true }, ...(state.transferEnabled ? [{ id: '67890', name: 'Replacement source', lang: 'en', supportsLatest: true }] : []), ...(state.searchLayout ? [{ id: '23456', name: 'Additional source', lang: 'fr', supportsLatest: true }, { id: '34567', name: 'Empty source', lang: 'en', supportsLatest: true }, { id: '45678', name: 'Unavailable source', lang: 'en', supportsLatest: true }] : [])] : []), complete: true }; break;
          case 'open-source-webview':
            if (state.holdSourceWebview) {
              state.finishSourceWebview = () => emit({ type: 'read-result', request: message.request, data: {opened: a.source === '12345'}, error: null });
              return;
            }
            if (state.webviewFailure) error = 'Source WebView is not ready.';
            else data = { opened: a.source === '12345' };
            break;
          case 'global-catalogue':
            if (state.deferSearchSource === a.source) {
              state.completeSearchSource = () => emit({ type: 'read-result', request: message.request, data: {
                mangas: a.query === 'Stalled search' ? [{...manga, title: 'Stale-only fixture'}] : [manga], hasNextPage: false
              }, error: null });
              return;
            }
            if (a.source === '23456' && a.query === 'Current search') {
              data = { mangas: [manga], hasNextPage: true };
              break;
            }
            // Fall through to the same catalogue data as an ordinary source search.
          case 'catalogue':
            if (a.source === '45678') error = 'Fixture source unavailable';
            else data = { mangas: a.source === '34567' ? [] : a.source === '67890' ? a.query === 'Batch Fixture' ? [batchTitle] : [replacement] : [manga], hasNextPage: false };
            break;
          case 'manga': data = a.id === 3 ? { manga: state.titleSettingsFixture?{...replacement,title:'Second reader fixture',inLibrary:true}:replacement, chapters: replacementChapters } : { manga, chapters, ...(state.mangaRefreshFailure ? {refreshWarning: 'Source extension reported missing issue data.'} : {}) }; break;
          case 'chapter':
            state.activeChapter = { id: a.id, session: 'chapter-' + ++state.serial };
            data = { ...state.activeChapter, pageCount: state.invalidChapterPages ? 0 : 4 };
            if (state.deferChapterReply) {
              const opened = data;
              state.completeChapterOpen = () => emit({ type: 'read-result', request: message.request, data: opened, error: null });
              return;
            }
            break;
          case 'close-chapter':
            if (state.failCloseOnce) { state.failCloseOnce = false; error = 'Fixture close busy'; break; }
            data = { closed: state.activeChapter?.id === a.chapterId && state.activeChapter?.session === a.session };
            if (data.closed) state.activeChapter = null;
            break;
          case 'cover':
          case 'page':
            if (a.kind === 'page' && state.activeChapter?.id !== a.chapterId) { error = 'Open the reading chapter first.'; break; }
            state.lastPath = '/__tsugi_read/page/' + ++state.serial;
            data = { path: state.lastPath, ...(a.kind === 'page' ? { index: a.index } : {}) };
            if (state.spreadProgressFixture && a.kind === 'page') (state.pagePaths ??= {})[state.lastPath] = a.index;
            break;
          case 'progress':
            if (state.activeChapter?.id !== a.chapterId || state.activeChapter?.session !== a.session) { error = 'Reading session changed. Open the chapter again.'; break; }
            data = { chapter: { id: a.chapterId, lastPageRead: a.index, isRead: a.finished } };
            if (state.failProgressAckOnce && a.finished) {
              state.failProgressAckOnce = false;
              data.chapter.isRead = false;
              break;
            }
            if (state.deferProgressIndex === a.index && !a.finished) {
              state.deferProgressIndex = undefined;
              const result = data;
              state.completeProgress = () => {
                state.completeProgress = null;
                state.progress.push(a);
                emit({ type: 'read-result', request: message.request, data: result, error: null });
              };
              return;
            }
            state.progress.push(a);
            if (state.spreadProgressFixture) {
              const chapter = chapters.find(chapter => chapter.id === a.chapterId);
              if (chapter) Object.assign(chapter, { lastPageRead: a.index, isRead: a.finished });
            }
            break;
          default: error = 'Unexpected fixture request: ' + a.kind;
        }
        queueMicrotask(() => { for (const listener of listeners) listener({ type: 'read-result', request: message.request, data, error }); });
      },
    };
  }
  // Each verifier owns an independent browser page. In the Music research
  // workflow, execute the four current acceptance flows before the lengthy
  // shared smoke. Do not retry or skip an attempted verifier: any failure
  // remains in the same final aggregate, and main-smoke failures still fail.
  const independentFailures = [];
  const attemptedVerifiers = new Set();
  const independentVerifiers = [
    ['verifyExpressiveSettingsSlidersBrowser', browser => verifyExpressiveSettingsSlidersBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiEditorialCalendar', browser => verifyKaiEditorialCalendar({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiEdition', browser => verifyKaiEdition({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiImportedWatchRows', browser => verifyKaiImportedWatchRows({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiEpisodeBadgesBrowser', browser => verifyKaiEpisodeBadgesBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiAioWorkspaceHandoff', browser => verifyKaiAioWorkspaceHandoff({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiItemActionsMenu', browser => verifyKaiItemActionsMenu({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiDockedScroll', browser => verifyKaiDockedScroll({browser})],
    ['verifyKaiRetainedHubs', browser => verifyKaiRetainedHubs({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifySilkControlsBrowser', browser => verifySilkControlsBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyTypographyBrowser', browser => verifyTypographyBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyWatchDetailControlsBrowser', browser => verifyWatchDetailControlsBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyAnimeEpisodePerformanceBrowser', browser => verifyAnimeEpisodePerformanceBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ...(verifierSpecification?.split(',').includes('verifyWatchDirectNextBrowser')?[['verifyWatchDirectNextBrowser',browser=>verifyWatchDirectNextBrowser({browser,origin,installDesktopFixture,screenshotDir})]]:[]),
    ['verifyAiringTastePolish', browser => verifyAiringTastePolish({browser,origin,installDesktopFixture,screenshotDir,baseline:process.env.TSUGI_AIRING_TASTE_BASELINE==='1'})],
    ["verifyDiscoverToolbar", browser => verifyDiscoverToolbar({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyWatchAutoplayBrowser', browser => verifyWatchAutoplayBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyWatchPauseSynopsisBrowser', browser => verifyWatchPauseSynopsisBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyWatchOpeningBrowser', browser => verifyWatchOpeningBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyWatchAutoplayNextBrowser', browser => verifyWatchAutoplayNextBrowser({ browser,origin,installDesktopFixture })],
    ['verifyTsugiAppLanguagesBrowser', browser => verifyTsugiAppLanguagesBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyHomeDeskBrowser', browser => verifyHomeDeskBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyAppearancePickerBrowser', browser => verifyAppearancePickerBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyHomePointerGlowBrowser', browser => verifyHomePointerGlowBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyHomeHubDockBrowser', browser => verifyHomeHubDockBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyStartupSplashBrowser', browser => verifyStartupSplashBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyMusicFileActionsBrowser', browser => verifyMusicFileActionsBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyFilePickerDesignBrowser', browser => verifyFilePickerDesignBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyHomeBackgroundBrowser', browser => verifyHomeBackgroundBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyAnimatedListBrowser', browser => verifyAnimatedListBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyVideoTextBrowser', browser => verifyVideoTextBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyTasteDitherRelease', browser => verifyWatchTasteInstrument({ browser,origin,installDesktopFixture,screenshotDir,deliver:route=>route.fallback(),variant:'dither-release' })],

    ['verifyAsianDramaBrowser', browser => verifyAsianDramaBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWatchCollectionsBrowser', browser => verifyWatchCollectionsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMyAiringBrowser', browser => verifyMyAiringBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyLandscapeDecorationBrowser', browser => verifyLandscapeDecorationBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicBrainzBrowser', browser => verifyMusicBrainzBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicBrainzArtworkBrowser', browser => verifyMusicBrainzArtworkBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicBrainzCatalogueBrowser', browser => verifyMusicBrainzCatalogueBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicBrainzEditionsBrowser', browser => verifyMusicBrainzEditionsBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicArtistRadioBrowser', browser => verifyMusicArtistRadioBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicMoodBrowser', browser => verifyMusicMoodBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicAlbumDiscsBrowser', browser => verifyMusicAlbumDiscsBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicTrackInformationBrowser', browser => verifyMusicTrackInformationBrowser({ browser, origin, installDesktopFixture })],
    ['verifyReaderSourceWebviewBrowser', browser => verifyReaderSourceWebviewBrowser({ browser, origin, installDesktopFixture })],
    ['verifyReaderSetupBrowser', browser => verifyReaderSetupBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyReaderHeroBrowser', browser => verifyReaderHeroBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderResumeBrowser', browser => verifyReaderResumeBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderReturnScrollBrowser', browser => verifyReaderReturnScrollBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyQueuePlaylistBrowser', browser => verifyQueuePlaylistBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicLibraryHistoryBrowser', browser => verifyMusicLibraryHistoryBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicLibraryLayoutBrowser', browser => verifyMusicLibraryLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicLibraryDetailToolsBrowser', browser => verifyMusicLibraryDetailToolsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicSavedOwnerBrowser', browser => verifyMusicSavedOwnerBrowser({ browser, origin, installDesktopFixture })],
    ['verifyEclipseCatalogueBrowser', browser => verifyEclipseCatalogueBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicPlaylistNavigationBrowser', browser => verifyMusicPlaylistNavigationBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyDiscoverSuggestionFallbackBrowser', browser => verifyDiscoverSuggestionFallbackBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicSearchHistoryBrowser', browser => verifyMusicSearchHistoryBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicSearchSourceBrowser', browser => verifyMusicSearchSourceBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicFollowingBrowser', browser => verifyMusicFollowingBrowser({ browser, origin, installDesktopFixture })],
    ['verifyAnimeFeaturedBrowser', browser => verifyAnimeFeaturedBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyAnimeMusicBrowser', browser => verifyAnimeMusicBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyAnimeMusicShowcaseBrowser', browser => verifyAnimeMusicShowcaseBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicMiniMascotBrowser', browser => verifyMusicMiniMascotBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicDiscoverEntryBrowser', browser => verifyMusicDiscoverEntryBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicDiscoverLowerBrowser', browser => verifyMusicDiscoverLowerBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicCollectionHistoryBrowser', browser => verifyMusicCollectionHistoryBrowser({ browser, origin, installDesktopFixture })],
    ['verifyReaderContinuousBrowser', browser => verifyReaderContinuousBrowser({ browser, origin, installDesktopFixture })],
    ['verifyReaderDirectionBrowser', browser => verifyReaderDirectionBrowser({ browser, origin, installDesktopFixture })],
    ['verifyReaderDisplayBrowser', browser => verifyReaderDisplayBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicArtistCollaboratorsBrowser', browser => verifyMusicArtistCollaboratorsBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicPagedPlaylistHistoryBrowser', browser => verifyMusicPagedPlaylistHistoryBrowser({ browser, origin, installDesktopFixture })],
    ['verifyStoriesBrowser', browser => verifyStoriesBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyStoriesFloatingGlassBrowser', browser => verifyStoriesFloatingGlassBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyStoryResumeLayoutBrowser', browser => verifyStoryResumeLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyBakedArtworkFallbackBrowser', browser => verifyBakedArtworkFallbackBrowser({browser,origin,installDesktopFixture})],
    ['verifySharedSidebarCorrectionsBrowser', browser => verifySharedSidebarCorrectionsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWorkspaceAtmosphereBrowser', browser => verifyWorkspaceAtmosphereBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyAppSeparatorsBrowser', browser => verifyAppSeparatorsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyKaiHeroBackdropBrowser', browser => verifyMoviesLayoutBrowser({browser,origin,installDesktopFixture,screenshotDir,kaiAioCohesion:true,kaiHeroBackdrop:true})],
    ['verifyKaiHeroVisualBrowser', browser => verifyMoviesLayoutBrowser({browser,origin,installDesktopFixture,screenshotDir,kaiAioCohesion:true,kaiHeroBackdrop:'visual'})],
    ['verifyKaiVersionSelectorAio', browser => verifyMoviesLayoutBrowser({browser,origin,installDesktopFixture,screenshotDir,kaiVersionSelector:'aio'})],
    ['verifyKaiVersionSelectorStock', browser => verifyMoviesLayoutBrowser({browser,origin,installDesktopFixture,screenshotDir,kaiVersionSelector:'stock'})],
    ['verifyKaiDetailReadability', browser => verifyKaiDetailReadability({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiPageFiltersBrowser', browser => verifyKaiPageFiltersBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiProfileGlassDock', browser => verifyKaiProfileGlassDock({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiPlaylistDrawerBrowser', browser => verifyKaiPlaylistDrawerBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiAioCohesionBrowser', browser => verifyMoviesLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir, aioSearchSpotlight:true, kaiAioCohesion:true })],
    ['verifyAioSearchSpotlightBrowser', browser => verifyMoviesLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir, aioSearchSpotlight:true })],
    ['verifyAioSharedSidebarBrowser', browser => verifyMoviesLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir, sidebarOnly:true })],
    ['verifyMoviesLayoutBrowser', browser => verifyMoviesLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyCarouselMotionBrowser', browser => verifyCarouselMotionBrowser({ browser, origin, installDesktopFixture })],
    ['verifyWatchWindowChromeBrowser', browser => verifyWatchWindowChromeBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyAccountAvatarsBrowser', browser => verifyAccountAvatarsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWatchHeroHandoffBrowser', browser => verifyWatchHeroHandoffBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyWatchHomeLauncherOrderBrowser', browser => verifyWatchHomeLauncherOrderBrowser({ browser, origin, installDesktopFixture })],
    ['verifyWatchCustomPosterBrowser', browser => verifyWatchCustomPosterBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyWatchSpotlightArtworkBrowser', browser => verifyWatchSpotlightArtworkBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyReleaseCalendarBrowser', browser => verifyReleaseCalendarBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyWatchCollectionResultArrowsBrowser', browser => verifyWatchCollectionResultArrowsBrowser({ browser,origin,installDesktopFixture,screenshotDir })],
    ['verifyWatchAioHomeLifecycleBrowser', browser => verifyWatchAioHomeLifecycleBrowser({ browser, origin, installDesktopFixture })],
    ['verifyWatchProviderCataloguesBrowser', browser => verifyWatchProviderCataloguesBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWatchCataloguesOffBrowser', browser => verifyWatchCataloguesOffBrowser({ browser, origin, installDesktopFixture })],
    ['verifyLiveTvWorkspaceBrowser', browser => verifyLiveTvWorkspaceBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyInkRadioBrowser', browser => verifyInkRadioBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicAudioBrowser', browser => verifyMusicAudioBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWatchMusicContinuityBrowser', browser => verifyWatchMusicContinuityBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyProviderBadgeLayoutsBrowser', browser => verifyProviderBadgeLayoutsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifySettingsBlueprintBrowser', browser => verifySettingsBlueprintBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyLiquidGlassBrowser', browser => verifyLiquidGlassBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyHubSettingsBlueprintBrowser', browser => verifyHubSettingsBlueprintBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWatchSettingsOverlaysBrowser', browser => verifyWatchSettingsOverlaysBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifySettingsInteractionMotionBrowser', browser => verifySettingsInteractionMotionBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyAioVisualCorrectionsBrowser', browser => verifyMoviesLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir, aioVisualCorrections:true })],
    ['verifyAioRefractBrowser', browser => verifyAioRefractBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyConnectedSettingsBlueprintBrowser', browser => verifyMoviesLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir, settingsGallery:true })],
    ['verifyMusicPortableResumeBrowser', browser => verifyMusicPortableResumeBrowser({browser,origin,installDesktopFixture})],
    ['verifyMusicNetworkBrowser', browser => verifyMusicNetworkBrowser({browser,origin,installDesktopFixture})],
    ['verifyMusicSettingsDrawerDensityBrowser', browser => verifyMusicSettingsDrawerDensityBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyMusicWebDavBrowser', browser => verifyMusicWebDavBrowser({browser,origin,installDesktopFixture})],
    ['verifyWindowsMusicSettingsBrowser', browser => verifyWindowsMusicSettingsBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyNativeMusicOutputBrowser', browser => verifyNativeMusicOutputBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyDlnaMusicSettingsBrowser', browser => verifyDlnaMusicSettingsBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyClassicTransportGlassBrowser', browser => verifyClassicTransportGlassBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyFrostedPlayerBrowser', browser => verifyFrostedPlayerBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyFrostedRolloutBrowser', browser => verifyFrostedRolloutBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyPlayerSettingsDrawer', browser => verifyPlayerSettingsDrawer({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyEclipseContinuousBrowser', browser => verifyEclipseContinuousBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyEclipseHlsBrowser', browser => verifyEclipseHlsBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMusicReactivityBrowser', browser => verifyMusicReactivityBrowser({ browser, origin, installDesktopFixture })],
    ['verifyUpNextBrowser', browser => verifyUpNextBrowser({ browser, origin, installDesktopFixture })],
    ['verifyWatchPreparedReentryBrowser', browser => verifyWatchPreparedReentryBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMediaControlGlideBrowser', browser => verifyMediaControlGlideBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifySharedSearchControlsBrowser', browser => verifySharedSearchControlsBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyAccentOptionsBrowser', browser => verifyAccentOptionsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyExactUpNextBrowser', browser => verifyExactUpNextBrowser({ browser, origin, installDesktopFixture })],
    ['verifyEpubNotebookBrowser', browser => verifyEpubNotebookBrowser({ browser, origin, installDesktopFixture })],
    ['verifyReadingNotebookBrowser', browser => verifyReadingNotebookBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifySmartPlaylistsBrowser', browser => verifySmartPlaylistsBrowser({ browser, origin, installDesktopFixture })],
    ['verifyVaultQueueControlBrowser', browser => verifyVaultQueueControlBrowser({ browser, origin, installDesktopFixture })],
    ['verifyVaultVisibleControlsBrowser', browser => verifyVaultVisibleControlsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyKaiDownloadFoldersBrowser',browser=>verifyKaiDownloadFoldersBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiVaultFolderBrowser',browser=>verifyVaultFolderBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyKaiVaultGlassSearch', browser => verifyVaultVisibleControlsBrowser({browser,origin,installDesktopFixture,screenshotDir,kaiSearchOnly:true})],
    ['verifyWatchSearchPalette', browser => verifyWatchSearchPalette({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifySharedPalette', browser => verifySharedPalette({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyLocalLibrarySearchBrowser', browser => verifyLocalLibrarySearchBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifyVaultVideoBrowser', browser => verifyVaultVideoBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderCategoryCardBrowser', browser => verifyReaderCategoryCardBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyVaultYouTubePlaylistBrowser', browser => verifyVaultYouTubePlaylistBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyVaultYouTubeSessionBrowser', browser => verifyVaultYouTubeSessionBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicArtworkBrowser', browser => verifyMusicArtworkBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicPlayerLayoutBrowser', browser => verifyMusicPlayerLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicVolumeFaderBrowser', browser => verifyMusicVolumeFaderBrowser({ browser, origin, screenshotDir })],
    ['verifyMusicReferenceBrowser', browser => verifyMusicReferenceBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicLyricsBrowser', browser => verifyMusicLyricsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyBrushHeadingsBrowser', browser => verifyBrushHeadingsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyYouTubeSessionBrowser', browser => verifyYouTubeSessionBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyInkVideoSearchBrowser', browser => verifyInkVideoSearchBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifySoundCloudBrowser', browser => verifySoundCloudBrowser({ browser, origin, installDesktopFixture })],
    ['verifyRestoreSessionBrowser', browser => verifyRestoreSessionBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyExtensionUpdatesBrowser', browser => verifyExtensionUpdatesBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMihonImportBrowser', browser => verifyMihonImportBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMalMangaBrowser', browser => verifyMalMangaBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMalMangaCoverBatchBrowser', browser => verifyMalMangaCoverBatchBrowser({ browser, origin, installDesktopFixture })],
    ['verifyMihonReconstructionBrowser', browser => verifyMihonReconstructionBrowser({ browser, origin, installDesktopFixture })],
    ['verifyDiscordPresenceBrowser', browser => verifyDiscordPresenceBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyDiscordAccountBrowser', browser => verifyDiscordAccountBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyDiscordWebhooksBrowser', browser => verifyDiscordWebhooksBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyDownloadCleanupBrowser', browser => verifyDownloadCleanupBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderCacheCleanupBrowser', browser => verifyReaderCacheCleanupBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderReleaseBrowser', browser => verifyReaderReleaseBrowser({ browser, origin, installDesktopFixture })],
    ['verifyTsugiUpdaterBrowser', browser => verifyTsugiUpdaterBrowser({browser,origin,installDesktopFixture,screenshotDir})],
    ['verifySourceFeedBrowser', browser => verifySourceFeedBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMusicMixBuilderBrowser', browser => verifyMusicMixBuilderBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWatchDoubleFeatureBrowser', browser => verifyWatchDoubleFeatureBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyAddonConfigurationBrowser', browser => verifyAddonConfigurationBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWatchTasteBrowser', browser => verifyWatchTasteBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWatchTasteAnswerBreakBrowser', browser => verifyWatchTasteAnswerBreakBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifySourceLanguageGroupsBrowser', browser => verifySourceLanguageGroupsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifySourceMetadataBrowser', browser => verifySourceMetadataBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyPreinstallHealthBrowser', browser => verifyPreinstallHealthBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifySourceSettingsBrowser', browser => verifySourceSettingsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderGlobalSearchBrowser', browser => verifyReaderGlobalSearchBrowser({ browser, origin, installDesktopFixture })],
    ['verifySourceIconsBrowser', browser => verifySourceIconsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyWorkspaceSettingsSearchBrowser', browser => verifyWorkspaceSettingsSearchBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderSettingsSearchBrowser', browser => verifyReaderSettingsSearchBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderProgressRaceBrowser', browser => verifyReaderProgressRaceBrowser({ browser, origin, installDesktopFixture })],
    ['verifyReaderPagedProgressBrowser', browser => verifyReaderPagedProgressBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderRepositoriesBrowser', browser => verifyReaderRepositoriesBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyVaultBookImportsBrowser', browser => verifyVaultBookImportsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyNovelReadingBrowser', browser => verifyNovelReadingBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyBooksReaderDeskBrowser', browser => verifyBooksReaderDeskBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyBooksHeroBrowser', browser => verifyBooksHeroBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyBooksCarouselBrowser', browser => verifyBooksCarouselBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyNarrationFollowBrowser', browser => verifyNarrationFollowBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyLightNovelShelfBrowser', browser => verifyLightNovelShelfBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyLightNovelExtensionsBrowser', browser => verifyLightNovelExtensionsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyEpubReadingWidthBrowser', browser => verifyEpubReadingWidthBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyNovelDownloadsBrowser', browser => verifyNovelDownloadsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyLightNovelShelfTransferBrowser', browser => verifyLightNovelShelfTransferBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyVaultAudioImportsBrowser', browser => verifyVaultAudioImportsBrowser({ browser, origin, installDesktopFixture })],
    ['verifyExplorerAudioBrowser', browser => verifyExplorerAudioBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifySupportSummaryBrowser', browser => verifySupportSummaryBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyMangaChapterBandsBrowser', browser => verifyMangaChapterBandsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyReaderDownloadsBrowser', browser => verifyReaderDownloadsBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
    ['verifyLocalComicImportBrowser', browser => verifyLocalComicImportBrowser({ browser, origin, installDesktopFixture, screenshotDir })],
  ];
  const verifyIndependent = async (name, verify, useBrowser = operation => operation(browser)) => {
    attemptedVerifiers.add(name);
    try { await useBrowser(verify); }
    catch (error) {
      console.error(`FAIL: ${name}`, error);
      independentFailures.push(new Error(name, { cause: error }));
    }
  };
  const finishIndependentVerifiers = () => {
    if (independentFailures.length) throw new AggregateError(
      independentFailures, independentFailures.length + ' independent browser regression(s) failed',
    );
  };
  // Explicit local diagnosis, never an implicit substitute for canonical coverage.
  if (verifierSpecification !== undefined) {
    const selected = selectIndependentVerifiers(verifierSpecification, independentVerifiers);
    console.log('Selected independent browser verifiers (not full smoke): ' + selected.map(([name]) => name).join(', '));
    await waitForOrigin();
    await runRemainingIndependentVerifiers(selected, attemptedVerifiers, verifyIndependent, useFreshBrowser);
    finishIndependentVerifiers();
    break readerSmoke;
  }
  // Targeted QA must execute the real Source Health verifier and propagate
  // any failure; ordinary release smoke still executes the complete suite.
  if (process.env.TSUGI_MOVIES_HOME_ONLY === '1') {
    const baseline = process.env.TSUGI_MOVIES_HOME_BASELINE === '1';
    if (!baseline) await verifyMoviesRestoreBridgeBrowser({ browser });
    await verifyMoviesHomePerformanceBrowser({ browser, origin, installDesktopFixture, screenshotDir, baseline });
    if (!baseline && process.env.TSUGI_HOME_PUBLIC_PIXEL_PROBE!=='1') {
      await verifyWatchAioHomeLifecycleBrowser({ browser, origin, installDesktopFixture });
      await verifyWatchCollectionResultArrowsBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    }
    break readerSmoke;
  }
  if (process.env.TSUGI_WORKSPACE_SETTINGS_SEARCH_ONLY === '1') {
    await verifyWorkspaceSettingsSearchBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_READER_PREINSTALL_HEALTH_ONLY === '1') {
    await verifyPreinstallHealthBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_READER_SOURCE_LANGUAGES_ONLY === '1') {
    await verifySourceLanguageGroupsBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    await verifySourceMetadataBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    await verifySourceSettingsBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_AUTOMIX_REGRESSION === '1') {
    await verifyYouTubeSessionBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    await verifyMusicAudioBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_PREFERENCES_BACKUP_ACTIONS_ONLY === '1') {
    await page.addInitScript({content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');`});
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'App settings',exact:true}).click();
    const settings=page.getByRole('dialog',{name:'App settings',exact:true});
    const prefs=settings.getByRole('region',{name:'Preferences backup',exact:true});
    const action=prefs.getByRole('button',{name:'Export preferences',exact:true});
    const input=prefs.getByLabel('Preview preferences restore',{exact:true});
    for(const [width,height] of [[2048,1124],[440,850],[340,760]]){
      await page.setViewportSize({width,height});
      await prefs.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
      const b=await prefs.evaluate(node=>{
        const row=node.querySelector('.tsugi-preferences-backup-actions');
        const {left,right}=row.getBoundingClientRect();
        const button=row.querySelector('button').getBoundingClientRect();
        const field=row.querySelector('input').getBoundingClientRect();
        const label=row.querySelector('label').getBoundingClientRect();
        return {height:button.height,fieldHeight:field.height,delta:Math.abs(button.bottom-field.bottom),
          gap:field.left-button.right,stackGap:label.top-button.bottom,buttonWidth:button.width,rowWidth:right-left,
          fits:button.left>=left-1&&field.right<=right+1&&right<=innerWidth+1};
      });
      assert.ok(b.height>=44&&b.height<=48&&b.buttonWidth<b.rowWidth&&b.fits,JSON.stringify({width,b}));
      if(width===2048)assert.ok(b.delta<=1&&b.gap>=11,JSON.stringify(b));
      else assert.ok(b.stackGap>=11,JSON.stringify(b));
      if(width!==340)await capture('app-settings-export-preferences-'+width);
    }
    await page.keyboard.press('Tab');
    await action.focus();
    assert.equal(await action.evaluate(node=>node.matches(':focus-visible')),true);
    const download=page.waitForEvent('download');
    await page.keyboard.press('Enter');
    const file=await download;
    assert.equal(file.suggestedFilename(),'tsugi-preferences.json');
    const exported=await readFile(await file.path());
    assert.equal(JSON.parse(exported).format,'tsugi-preferences');
    await input.setInputFiles({name:'preferences.json',mimeType:'application/json',buffer:exported});
    await prefs.getByRole('heading',{name:'Restore preview',exact:true}).waitFor();
    await prefs.getByRole('button',{name:'Cancel restore',exact:true}).click();
    await prefs.getByRole('heading',{name:'Restore preview',exact:true}).waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log('PASS: App Settings preferences export stays compact and aligned; keyboard export and restore preview still work.');
    break readerSmoke;
  }
  if (process.env.TSUGI_LISTEN_ONLY === '1') {
    await verifyMusicAudioBrowser({ browser, origin, installDesktopFixture, screenshotDir, listenOnly: true });
    break readerSmoke;
  }
  if (process.env.TSUGI_RADIO_AND_SETS_ONLY === '1') {
    await verifyInkVideoSearchBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    await verifyInkRadioBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_MINI_CAT_ONLY) {
    await page.close();
    await verifyMusicMiniMascotBrowser({ browser, origin, installDesktopFixture, screenshotDir, baseline: process.env.TSUGI_MINI_CAT_ONLY==='baseline' });
    break readerSmoke;
  }
  if (process.env.TSUGI_DISCOVER_INK_ONLY === '1') {
    await verifyMusicDiscoverEntryBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    await verifyEclipseContinuousBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    await verifyInkVideoSearchBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    await verifyInkRadioBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_ECLIPSE_CONTINUOUS_ONLY === '1') {
    await verifyEclipseContinuousBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    await verifyMusicPlaybackFallbackBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_SETTINGS_BLUEPRINT_ONLY === '1') {
    await verifySettingsBlueprintBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifyHubSettingsBlueprintBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifyWatchSettingsOverlaysBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifySettingsInteractionMotionBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifyMoviesLayoutBrowser({browser,origin,installDesktopFixture,screenshotDir,settingsGallery:true});
    await verifyPlayerSettingsDrawer({browser,origin,installDesktopFixture,screenshotDir});
    await verifySourceLanguageGroupsBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifySourceSettingsBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifyReaderDisplayBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifyBooksReaderDeskBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifyNovelReadingWorkspaceBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifyMusicAudioBrowser({browser,origin,installDesktopFixture,screenshotDir,interactionMotionOnly:true});
    break readerSmoke;
  }
  if (process.env.TSUGI_APP_PERF_ONLY === '1') {
    const viewports = [[2048, 1124], [1100, 620]];
    if (process.env.TSUGI_APP_PERF_ORDER === 'narrow-first') viewports.reverse();
    for (const [width, height] of viewports) {
      await verifyMoviesLayoutBrowser({ browser, origin, installDesktopFixture, performanceViewport: { width, height } });
    }
    console.log('PASS: cross-hub browser performance samples collected; no timing thresholds or native Windows claims.');
    break readerSmoke;
  }
  if (process.env.TSUGI_AIO_SIDEBAR_ONLY === '1') {
    await verifyMoviesLayoutBrowser({browser,origin,installDesktopFixture,screenshotDir,sidebarOnly:true});
    await verifySharedSidebarCorrectionsBrowser({browser,origin,installDesktopFixture,screenshotDir});
    break readerSmoke;
  }
  if (process.env.TSUGI_WATCH_PREPARED_REENTRY_ONLY === '1') {
    await verifyWatchPreparedReentryBrowser({browser,origin,installDesktopFixture,screenshotDir});
    break readerSmoke;
  }
  if (process.env.TSUGI_WATCH_HERO_ONLY === '1') {
    await verifyWatchHeroHandoffBrowser({browser,origin,installDesktopFixture,screenshotDir});
    break readerSmoke;
  }
  if (process.env.TSUGI_WATCH_PROVIDER_CATALOGUES_ONLY === '1') {
    await verifyWatchProviderCataloguesBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifyWatchHomeLauncherOrderBrowser({browser,origin,installDesktopFixture});
    await verifyWatchCataloguesOffBrowser({browser,origin,installDesktopFixture});
    await verifyCarouselMotionBrowser({browser,origin,installDesktopFixture});
    await verifyMediaControlGlideBrowser({browser,origin,installDesktopFixture});
    break readerSmoke;
  }
  if (process.env.TSUGI_VAULT_VIDEO_ONLY === '1') {
    await page.close();
    await verifyVaultVideoBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_REDO_READER_ONLY === '1') {
    await verifyRedoReaderBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_READER_SOURCE_HEALTH_ONLY === '1') {
    await verifySourceHealthBrowser({ browser, origin, installDesktopFixture, screenshotDir });
    break readerSmoke;
  }
  if (process.env.TSUGI_WATCH_CONTROLLER_ONLY === '1') {
    await verifyWatchControllerBrowser({browser,origin,installDesktopFixture,screenshotDir});
    await verifyWatchSearchPalette({browser,origin,installDesktopFixture,screenshotDir});
    break readerSmoke;
  }
  if (process.env.TSUGI_MUSIC_FIRST === '1') {
    for (const name of ['verifyMusicLyricsBrowser','verifyMusicPlayerLayoutBrowser','verifyMusicReferenceBrowser','verifyMusicAudioBrowser']) {
      const verifier = independentVerifiers.find(([candidate]) => candidate === name);
      assert.ok(verifier, 'Required Music verifier is registered: ' + name);
      await verifyIndependent(...verifier);
    }
  }
  await verifyReaderExtensionRecoveryBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyRedoReaderBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyIndependent('verifyAsianDramaBrowser', browser => verifyAsianDramaBrowser({ browser, origin, installDesktopFixture, screenshotDir }));
  await verifyWatchAmvArchiveBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyWatchSettingsEntryBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyStremioAddonsBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyMusicPlaybackFallbackBrowser({ browser, origin, installDesktopFixture });
  await verifyIndependent('verifyWatchWindowChromeBrowser', browser => verifyWatchWindowChromeBrowser({ browser, origin, installDesktopFixture, screenshotDir }));
  await verifyMoviesRestoreBridgeBrowser({ browser });
  await verifyMoviesHomePerformanceBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyWatchCustomPosterBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyAnimeTvVersionBrowser({ browser, origin, installDesktopFixture });
  await verifyAnimeThemeDiscoveryBrowser({ browser, origin, installDesktopFixture });
  if(!attemptedVerifiers.has("verifyWatchCollectionsBrowser"))await verifyWatchCollectionsBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyMusicReleaseFeedbackBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyWorkspacePolishBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyHomeDeskBrowser({browser,origin,installDesktopFixture,screenshotDir});
  await verifyHomeHubDockBrowser({browser,origin,installDesktopFixture});
  await verifyAnimatedListBrowser({browser,origin,installDesktopFixture});
  await verifyWorkspaceCraftBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyIndependent('verifyWatchPreparedReentryBrowser', browser => verifyWatchPreparedReentryBrowser({ browser, origin, installDesktopFixture, screenshotDir }));
  await verifyBakedArtworkFallbackBrowser({ browser, origin, installDesktopFixture });
  await verifySharedSidebarCorrectionsBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyDesktopDesignCraftBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifySourceHealthBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyAnimeSeriesLinksBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyLocalLibrarySearchBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyWatchSearchPalette({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyWatchControllerBrowser({browser,origin,installDesktopFixture,screenshotDir});
  await verifySharedPalette({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyAnimeThemeCommand({ browser, origin, installDesktopFixture, screenshotDir });
  if(!attemptedVerifiers.has("verifyMyAiringBrowser"))await verifyMyAiringBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  if(!attemptedVerifiers.has('verifyAnimeFeaturedBrowser'))await verifyAnimeFeaturedBrowser({ browser, origin, installDesktopFixture, screenshotDir });
  await verifyPortableCataloguesBrowser({ browser, origin, installDesktopFixture });
  // A genuinely empty profile still has a useful Home-to-Watch path.
  const emptyHome = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  try {
    await emptyHome.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await emptyHome.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' + function () {
      if (window.top !== window) return;
      window.__readerFixture.emptyHomeHistory = true;
      localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
      localStorage.setItem('tsugi-startup-area-v1', '"welcome"');
    }.toString() + ')();' });
    await emptyHome.goto(origin, { waitUntil: 'domcontentloaded' });
    const desk = emptyHome.locator('[data-ui="home-media-desk"]');
    await desk.getByText('No recent media yet.', { exact: true }).waitFor();
    await desk.getByRole('heading', { name: 'Pick up where you left off.', exact: true }).waitFor();
    await desk.getByRole('button', { name: 'Open Movies & TV', exact: true }).click();
    await emptyHome.locator('.tsugi-video-entry').getByRole('textbox', { name: /Server address/ }).waitFor();
  } finally { await emptyHome.close(); }
  console.log('PASS: an empty Home still opens Movies & TV.');
  await page.addInitScript(installDesktopFixture,true);
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
  await page.route('**/__tsugi_read/page/*', async (route) => {
    const current = await page.evaluate(() => window.__readerFixture.lastPath);
    await route.fulfill(new URL(route.request().url()).pathname === current
      ? { status: 200, contentType: 'image/png', body: image, headers: { 'cache-control': 'no-store' } }
      : { status: 404, body: 'expired image capability' });
  });
  // Deny unrelated external requests; the test uses only original fixtures.
  await page.route('**/*', (route) => (route.request().url().startsWith(origin + '/') || route.request().url().startsWith('http://localhost:4179/tsugi-books/')) ? route.fallback() : route.abort());
  const heroRequests = [];
  const wideArt = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="600"><rect width="1600" height="600" fill="#37495b"/></svg>';
  await page.route('https://kitsu.io/api/edge/manga?*', async route => {
    if(new URL(route.request().url()).searchParams.has('filter[text]')){await route.fulfill({json:{data:[]},headers:{'access-control-allow-origin':'*'}});return;}
    heroRequests.push('kitsu');
    await route.fulfill({ json: { data: [1,2].map(id=>({ attributes: { adult: false, ageRating: 'PG', coverImage: { large: 'https://media.kitsu.io/manga/cover_images/'+id+'/large.jpg' } } })) }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('https://media.kitsu.io/manga/cover_images/1/large.jpg', async route => {
    heroRequests.push('kitsu-image');
    await route.fulfill({ status: 404 });
  });
  await page.route('https://media.kitsu.io/manga/cover_images/2/large.jpg', async route => {
    heroRequests.push('kitsu-image-2');
    await route.fulfill({ contentType: 'image/svg+xml', body: wideArt.replace('#37495b','#7a4563') });
  });
  await page.route('https://api.nekosapi.com/v4/images/random/file?*', async route => {
    heroRequests.push('nekos');
    await route.fulfill({ contentType: 'image/svg+xml', body: wideArt });
  });
  await page.route('https://graphql.anilist.co/',async route=>{
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'};
    if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    const body=route.request().postDataJSON();seriesQueries.push(body.variables.search);
    assert.ok(body.query.includes('type:MANGA'));
    const title=body.variables.search;
    const exact={id:8001,type:'MANGA',format:'MANGA',isAdult:false,title:{english:'Original fixture official title'},synonyms:['Tsugi Original Fixture'],staff:{nodes:[{name:{full:'Tsugi'}}]},bannerImage:'https://s4.anilist.co/file/anilistcdn/media/manga/banner/8001.jpg',coverImage:{large:'https://s4.anilist.co/file/anilistcdn/media/manga/cover/8001.jpg'}};
    const unrelated={...exact,id:8002,title:{english:'Unrelated original fixture sequel'},synonyms:[],bannerImage:'https://s4.anilist.co/file/anilistcdn/media/manga/banner/8002.jpg'};
    await route.fulfill({json:{data:{Page:{media:title==='Tsugi Original Fixture'?[unrelated,exact]:title==='ZZ Missing Fixture'?[{...exact,id:8003,title:{english:title},synonyms:[],staff:{nodes:[]},coverImage:{},bannerImage:'https://s4.anilist.co/file/anilistcdn/media/manga/banner/8003.jpg'}]:[]}}},headers});
  });
  await page.route('https://s4.anilist.co/file/anilistcdn/media/manga/**',route=>route.fulfill({contentType:'image/svg+xml',body:wideArt}));
  const artworkRequests = [];
  await page.route('https://lh3.googleusercontent.com/tsugi-fixture=*', async route => {
    artworkRequests.push(route.request().url());
    // Simulate a CDN refusing the larger variant. The original must still display.
    if (route.request().url().endsWith('=w1024-h1024')) await route.fulfill({ status:404 });
    else {
      const size = Number(/=w(\d+)-h\d+$/.exec(route.request().url())?.[1] || 120);
      await route.fulfill({ status:200, contentType:'image/svg+xml', body:`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="#40516d"/></svg>` });
    }
  });
  const seriesQueries=[];
  await page.route('https://api.mangabaka.org/v1/series/search?*',route=>route.fulfill({json:{data:[]}}));
  const coverQueries = [];
  await page.route('https://api.tenrai.org/v1/manga?*', async route => {
    coverQueries.push(new URL(route.request().url()).searchParams.get('q'));
    await route.fulfill({ json: { data: [{ mal_id: 42, type:'Manga', title: 'ZZ Missing Fixture', authors: [{ name: 'Tsugi' }], images: { jpg: { large_image_url: 'https://cdn.myanimelist.net/images/manga/1/2.jpg' } } }] }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('https://cdn.myanimelist.net/images/manga/1/2.jpg', route => route.fulfill({ contentType: 'image/png', body: image }));
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  const landing = page.locator('[data-page="desktop-landing"]');
  await landing.locator('.tsugi-world-card[data-world="video"]').waitFor();
  const onboarding = page.locator('[data-ui="tsugi-onboarding"]');
  assert.equal(await landing.getAttribute('data-view'), 'welcome');
  assert.equal(await onboarding.isVisible(), false, 'first launch does not force setup');
  const welcomeHero=landing.locator('[data-ui="tsugi-world-hero"] img');
  await welcomeHero.evaluate(image => image.decode());
  assert.equal(await welcomeHero.getAttribute('src'),'/design/launch/home-ocean.jpg','the welcome-only moon still matches the approved Home prototype');
  await page.locator('#splash').waitFor({state:'detached'});
  await page.locator('#root:not([data-arriving])').waitFor({state:'attached'});
  assert.ok(await welcomeHero.evaluate(image=>image.naturalWidth===2048&&image.naturalHeight===1152),'the original welcome art decodes at its full resolution');
  assert.equal(await landing.locator('.tsugi-world-card').count(),4);
  assert.equal(await landing.locator('.tsugi-world-card img').count(),0,'the four hubs share a glass dock rather than four blurred image tiles');
  await landing.getByRole('heading',{name:'Make yourself at home.',exact:true}).waitFor();
  await capture('00-illustrated-welcome');
  await landing.getByRole('button', { name: 'Make it yours', exact: true }).click();
  await onboarding.waitFor({ state: 'visible' });
  await onboarding.getByLabel('What should we call you?').fill('Fixture');
  assert.ok(await onboarding.locator('.tsugi-intro-masthead').evaluate(node=>{
    const h=node.getBoundingClientRect(),mark=node.querySelector('.tsugi-brand-wordmark').getBoundingClientRect();
    return mark.left-h.left>=44&&mark.top-h.top>=18&&h.bottom-mark.bottom>=8;
  }),'personalization masthead wordmark has breathing room on all sides');
  const favoriteMusic = onboarding.getByRole('button', { name: 'Music', exact: true });
  await favoriteMusic.click();
  assert.equal(await favoriteMusic.getAttribute('aria-pressed'), 'false');
  await favoriteMusic.click();
  assert.equal(await favoriteMusic.getAttribute('aria-pressed'), 'true');
  await onboarding.locator('.tsugi-intro-art img').evaluate(image=>image.decode());
  assert.equal(await onboarding.locator('.tsugi-intro-art img').getAttribute('src'),'/design/launch/personalization-autumn.webp');
  assert.equal(await onboarding.locator('.tsugi-intro-art img').evaluate(image=>getComputedStyle(image).filter),'blur(2px)');
  assert.equal(await onboarding.locator('.tsugi-world-choices img').count(),4,'all four personalization choices have real bundled artwork');
  await onboarding.locator('.tsugi-world-choices img').evaluateAll(images=>Promise.all(images.map(image=>image.decode())));
  assert.ok(await onboarding.locator('.tsugi-world-choices').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length===4),'four equal illustrated personalization choices at desktop width');
  assert.ok(await onboarding.locator('.tsugi-intro-art img').evaluate(image=>image.naturalWidth>0));
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await onboarding.locator('.tsugi-intro-art img').evaluate(image=>getComputedStyle(image).animationName),'none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await onboarding.evaluate(node => getComputedStyle(node).borderRadius), '16px');
  assert.equal(await onboarding.locator('.tsugi-global-swatch i').first().evaluate(node => getComputedStyle(node).borderRadius), '4px');
  const appearanceSignature=node=>{
    const selectors=['.tsugi-global-appearance h3','.tsugi-global-palettes button','.tsugi-global-swatch i','.tsugi-accent-options button'];
    return selectors.map(selector=>{const style=getComputedStyle(node.querySelector(selector));return [style.fontFamily,style.fontSize,style.fontWeight,style.borderRadius,style.minHeight,style.display];});
  };
  const introductionAppearance=await onboarding.evaluate(appearanceSignature);
  await onboarding.getByRole('button', { name: 'Mocha', exact: true }).click();
  await onboarding.getByRole('button', { name: 'Royal blue', exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.tsugiTheme === 'mocha' && document.documentElement.dataset.tsugiAccent === 'blue');
  await capture('00-first-boot-appearance');
  await onboarding.getByRole('button', { name: 'Enter Tsugi' }).click();
  await onboarding.waitFor({ state: 'hidden' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await landing.locator('.tsugi-world-card[data-world="video"]').waitFor();
  await page.waitForFunction(() => document.documentElement.dataset.tsugiTheme === 'mocha' && document.documentElement.dataset.tsugiAccent === 'blue');
  assert.equal(await onboarding.isVisible(), false, 'onboarding does not reopen after completion');
  assert.equal(await landing.getAttribute('data-view'), 'home');
  await landing.locator('.tsugi-world-grid').getByRole('button',{name:'Movies & TV',exact:true}).waitFor();
  assert.equal(await landing.locator('.tsugi-world-hero').count(),0,'welcome art is not reused as the returning Home hero');
  assert.ok(await landing.getByText('Welcome back, Fixture.',{exact:true}).isVisible());
  await landing.getByRole('button', { name: 'Introduction', exact: true }).click();
  await onboarding.waitFor({ state: 'visible' });
  const revisitedArtwork=onboarding.locator('.tsugi-intro-art img');
  await revisitedArtwork.evaluate(image=>image.decode());
  assert.equal(await revisitedArtwork.getAttribute('src'),'/design/launch/personalization-autumn.webp','manual Introduction reuses the new portrait artwork');
  assert.ok(await revisitedArtwork.evaluate(image=>image.naturalWidth>0&&image.naturalHeight>0),'portrait personalization artwork loaded');
  await capture('00-revisited-introduction');
  await page.setViewportSize({ width:440, height:500 });
  assert.ok(await onboarding.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'compact introduction does not overflow horizontally');
  await onboarding.getByRole('button',{name:'Skip for now',exact:true}).click();
  await onboarding.waitFor({state:'hidden'});
  await page.setViewportSize({ width:1440,height:900 });
  await landing.locator('.tsugi-world-toolbar').getByRole('button', { name: 'App settings', exact: true }).click();
  const bootSettings = page.getByRole('dialog',{name:'App settings',exact:true});
  assert.deepEqual(await bootSettings.evaluate(appearanceSignature),introductionAppearance,'Introduction and App settings use identical appearance controls');
  assert.ok(await bootSettings.evaluate(node=>{
    const body=node.querySelector('[data-ui="app-settings-content"]'),bar=node.querySelector('.tsugi-intro-masthead'),heading=body.querySelector('header'),general=body.querySelector('.tsugi-app-general');
    const a=bar.getBoundingClientRect(),b=heading.getBoundingClientRect(),c=general.getBoundingClientRect();
    return b.top>=a.bottom-1&&c.top>=b.bottom-1&&getComputedStyle(body).overflowY==='auto'&&body.scrollWidth<=body.clientWidth+1;
  }),'shared illustrated settings body starts below masthead and never overlaps General');
  await bootSettings.locator('[data-ui="app-settings-content"]').evaluate(node=>{node.scrollTop=node.scrollHeight;});
  assert.ok(await bootSettings.getByRole('button',{name:'Close',exact:true}).isVisible(),'close stays available when settings scroll');
  await bootSettings.locator('[data-ui="app-settings-content"]').evaluate(node=>{node.scrollTop=0;});
  await capture('00-illustrated-app-settings');
  const defaultLayout=bootSettings.getByLabel('Default player layout');
  const defaultVisualizer=bootSettings.getByLabel('Default visualizer');
  assert.equal(await defaultLayout.inputValue(),'default','fresh settings default to Gallery');
  assert.equal(await defaultVisualizer.inputValue(),'ribbon','fresh settings default to Ribbon');
  assert.deepEqual(await defaultLayout.locator('option').evaluateAll(options=>options.map(option=>option.value)),['default','junction','nocturne','offcut']);
  assert.deepEqual(await defaultVisualizer.locator('option').evaluateAll(options=>options.map(option=>option.value)),[
    'spectrum-smooth','spectrum-steps','spectrum-angular','wave-steps','wave-smooth','wave-staircase','wave-pixels','spectrum-pixels',
    'radial-bars','radial-steps','radial-pixels','radial-fluid','ribbon','spectrum-blocks','flow','pulse-field',
    'wave','columns','rings','terrain','frequency','halo','immersive','minimal','off',
  ]);
  assert.deepEqual(await defaultVisualizer.locator('optgroup').evaluateAll(groups=>groups.map(group=>group.label)),
    ['Waveforms and spectra','Radial','Classic','Ambient']);
  await defaultVisualizer.selectOption('radial-fluid');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-matrix-mode-v1'))),'radial-fluid','new shapes are selectable and persist');
  await defaultVisualizer.selectOption('off');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-matrix-mode-v1'))),'off','explicit Off remains available and persists');
  await defaultVisualizer.selectOption('frequency');
  await defaultLayout.selectOption('default');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-desktop-player-stage-v1')).id),'default');
  await defaultLayout.selectOption('offcut');
  const startup = bootSettings.getByLabel('Open on startup');
  await startup.selectOption('music');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-startup-area-v1'))), 'music');
  await startup.selectOption('auto');
  const prefs=bootSettings.getByRole('region',{name:'Preferences backup',exact:true});
  const downloadEvent=page.waitForEvent('download');
  await prefs.getByRole('button',{name:'Export preferences',exact:true}).click();
  const exported=await downloadEvent;
  assert.equal(exported.suggestedFilename(),'tsugi-preferences.json');
  const exportedPrefs=JSON.parse(await readFile(await exported.path(),'utf8'));
  assert.equal(exportedPrefs.format,'tsugi-preferences');
  assert.equal(exportedPrefs.settings.theme,'mocha');
  assert.equal(exportedPrefs.settings.layout,'offcut');
  assert.equal(exportedPrefs.settings.matrix,'frequency');
  const file={format:'tsugi-preferences',version:1,settings:{theme:'carbon',accent:'amber',startup:'auto',matrix:'wave',layout:'default',audioProfile:'flat',reader:{mode:'scroll',width:55,gap:false,rtl:false,fit:'width',background:'black',focus:false,autoNext:false,wheelZoom:true,resume:true}}};
  await prefs.locator('input[type=file]').setInputFiles({name:'preferences.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))});
  await prefs.getByRole('heading',{name:'Restore preview',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.tsugiTheme),'mocha');
  await prefs.getByRole('button',{name:'Apply preferences',exact:true}).click();
  await page.waitForFunction(()=>document.documentElement.dataset.tsugiTheme==='carbon'&&document.documentElement.dataset.tsugiAccent==='amber');
  await prefs.getByRole('status').waitFor();
  assert.equal(await defaultLayout.inputValue(),'default','legacy Gallery selection restores');
  assert.equal(await defaultVisualizer.inputValue(),'wave','legacy visualizer selection restores');
  const musicBackup=bootSettings.getByRole('region',{name:'Music library backup',exact:true});
  const musicExportEvent=page.waitForEvent('download');
  await musicBackup.getByRole('button',{name:'Export music library',exact:true}).click();
  const musicExported=await musicExportEvent;
  assert.equal(musicExported.suggestedFilename(),'tsugi-music-library.json');
  const musicData=JSON.parse(await readFile(await musicExported.path(),'utf8'));
  assert.equal(musicData.format,'tsugi-music-library');
  await musicBackup.locator('input[type=file]').setInputFiles({name:'music.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(musicData))});
  await musicBackup.getByRole('heading',{name:'Music restore preview',exact:true}).waitFor();
  await musicBackup.getByRole('button',{name:'Cancel music restore',exact:true}).click();
  const mangaBackup=bootSettings.getByRole('region',{name:'Manga progress backup',exact:true});
  const mangaExportEvent=page.waitForEvent('download');
  await mangaBackup.getByRole('button',{name:'Export manga progress',exact:true}).click();
  const mangaExported=await mangaExportEvent;
  assert.equal(mangaExported.suggestedFilename(),'tsugi-manga-progress.json');
  const mangaData=JSON.parse(await readFile(await mangaExported.path(),'utf8'));
  assert.equal(mangaData.format,'tsugi-manga-progress');
  assert.equal(mangaData.version,2);
  assert.deepEqual(mangaData.categories,[]);
  const savedManga=mangaData.manga.find(row=>row.title==='Tsugi Original Fixture');
  assert.ok(savedManga.identity);
  assert.equal(savedManga.id,undefined);
  const absentSource={...mangaData,manga:[{...savedManga,identity:'f'.repeat(64),sourceId:'9007199254740993'}]};
  await mangaBackup.locator('input[type=file]').setInputFiles({name:'missing-source.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(absentSource))});
  await mangaBackup.getByText('Sources for missing titles',{exact:true}).click();
  await mangaBackup.getByText('Source 9007199254740993 · Titles: 1',{exact:true}).waitFor();
  await mangaBackup.getByText('Reconnect the original trusted source.',{exact:true}).waitFor();
  assert.equal(await mangaBackup.getByRole('button',{name:'Restore matched manga progress'}).isEnabled(),false);
  savedManga.chapters=[{identity:'b'.padStart(64,'0'),name:'Chapter one',isRead:false,isBookmarked:true,lastPageRead:2,pageCount:4,lastReadAt:'100'}];
  await mangaBackup.locator('input[type=file]').setInputFiles({name:'manga.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(mangaData))});
  await mangaBackup.getByRole('heading',{name:'Manga restore preview',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.backupPage),undefined,'preview performs no writes');
  await mangaBackup.getByRole('button',{name:'Restore matched manga progress',exact:true}).click();
  await mangaBackup.getByText('Restored progress or bookmarks for 1 chapters. Refresh your manga library to see the changes.',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>[window.__readerFixture.backupPage,window.__readerFixture.backupBookmarked]),[2,true]);
  const portable=bootSettings.getByRole('region',{name:'Portable backup',exact:true});
  const includeManga=portable.getByRole('checkbox',{name:'Include manga progress',exact:true});
  await portable.getByRole('heading',{name:'Portable backup',exact:true}).waitFor();
  for(const width of [390,768,1024,1440]){
    await page.setViewportSize({width,height:900});
    await includeManga.scrollIntoViewIfNeeded();
    const placement=await includeManga.evaluate(input=>{
      const label=input.labels?.[0],range=document.createRange(),text=label?.lastChild;
      if(!label||!text) return null;
      range.selectNodeContents(text);
      const ink=range.getBoundingClientRect(),box=input.getBoundingClientRect();
      return {boxRight:box.right,textLeft:ink.left,verticalDelta:Math.abs(ink.top-box.top),layout:getComputedStyle(label).display};
    });
    assert.ok(placement?.layout==='flex'&&placement.textLeft>=placement.boxRight+5&&placement.verticalDelta<=5,'App settings keeps the actual native checkbox beside its label at '+width+'px: '+JSON.stringify(placement));
  }
  assert.equal(await includeManga.isChecked(),true);
  await includeManga.focus();
  await page.keyboard.press('Space');
  assert.equal(await includeManga.isChecked(),false,'shared checkbox still responds to keyboard');
  await page.keyboard.press('Space');
  assert.equal(await includeManga.isChecked(),true);
  const archiveDownload=page.waitForEvent('download');
  await portable.getByRole('button',{name:'Export portable backup',exact:true}).click();
  const archiveFile=await archiveDownload;
  assert.match(archiveFile.suggestedFilename(),/^tsugi-portable-.*\.json$/);
  const archiveData=JSON.parse(await readFile(await archiveFile.path(),'utf8'));
  assert.equal(archiveData.format,'tsugi-portable');
  assert.deepEqual(archiveData.entries.map(entry=>entry.kind),['preferences','music','books','manga']);
  // A separate browser context gives the destination fresh origin storage and bridge state.
  const destination=await browser.newPage({locale:'en-GB',viewport:{width:1440,height:900}});
  try {
    await destination.addInitScript(installDesktopFixture);
    await destination.route('**/*', route => route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
    await destination.goto(origin,{waitUntil:'domcontentloaded'});
    await destination.getByRole('button',{name:'Explore first',exact:true}).click();
    assert.equal(await destination.locator('[data-page="desktop-landing"]').getAttribute('data-view'),'home');
    assert.equal(await destination.locator('[data-ui="tsugi-onboarding"]').isVisible(),false);
    await destination.locator('[data-page="desktop-landing"] .tsugi-world-toolbar').getByRole('button',{name:'App settings',exact:true}).click();
    const settings=destination.getByRole('dialog');
    const restore=settings.getByRole('region',{name:'Portable backup',exact:true});
    const before=await destination.evaluate(()=>document.documentElement.dataset.tsugiTheme);
    assert.notEqual(before,'carbon');
    await restore.locator('input[type=file]').setInputFiles(await archiveFile.path());
    await restore.getByRole('heading',{name:'Portable backup preview',exact:true}).waitFor();
    await restore.getByText(/Reader sources represented:/).waitFor();
    assert.equal(await destination.evaluate(()=>document.documentElement.dataset.tsugiTheme),before);
    await restore.getByRole('button',{name:'Prepare restore checkpoint',exact:true}).click();
    await restore.getByRole('status').filter({hasText:'Restore checkpoint prepared.'}).waitFor();
    const pref=settings.getByRole('region',{name:'Preferences backup',exact:true});
    await pref.getByRole('button',{name:'Review archived preferences'}).click();
    await pref.getByRole('button',{name:'Apply preferences'}).click();
    await destination.waitForFunction(()=>document.documentElement.dataset.tsugiTheme==='carbon');
    const mangaRestore=settings.getByRole('region',{name:'Manga progress backup',exact:true});
    await mangaRestore.getByRole('button',{name:'Review archived manga'}).click();
    await mangaRestore.getByRole('button',{name:'Restore matched manga progress'}).click();
    await mangaRestore.getByRole('status').filter({hasText:'Restored progress or bookmarks for 1 chapters'}).waitFor();
    assert.deepEqual(await destination.evaluate(()=>[window.__readerFixture.backupPage,window.__readerFixture.backupBookmarked]),[2,true]);
    await destination.reload({waitUntil:'domcontentloaded'});
    await destination.waitForFunction(()=>document.documentElement.dataset.tsugiTheme==='carbon');
    console.log('PASS: exported archive restores into independent origin storage with synthetic Reader state.');
  } finally { await destination.close(); }
  const corrupt={...archiveData,entries:archiveData.entries.map((entry,i)=>i===0?{...entry,sha256:'0'.repeat(64)}:entry)};
  await portable.locator('input[type=file]').setInputFiles({name:'damaged.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(corrupt))});
  await portable.getByRole('alert').filter({hasText:'Invalid, damaged or unsupported portable backup. Nothing was restored.'}).waitFor();
  await portable.locator('input[type=file]').setInputFiles({name:'portable.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(archiveData))});
  await portable.getByRole('heading',{name:'Portable backup preview',exact:true}).waitFor();
  await portable.getByRole('button',{name:'Prepare restore checkpoint',exact:true}).click();
  await portable.getByRole('status').filter({hasText:'Restore checkpoint prepared.'}).waitFor();
  await bootSettings.getByRole('button',{name:'Default',exact:true}).click();
  await page.waitForFunction(()=>document.documentElement.dataset.tsugiTheme==='sumi');
  await prefs.getByRole('button',{name:'Review archived preferences',exact:true}).click();
  await prefs.getByRole('heading',{name:'Restore preview',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.tsugiTheme),'sumi','archive review does not change preferences');
  await startup.selectOption('music');
  await prefs.getByRole('button',{name:'Apply preferences',exact:true}).click();
  await prefs.getByRole('alert').filter({hasText:'Preferences changed after review'}).waitFor();
  assert.equal(await startup.inputValue(),'music','stale restore preserves the newer startup preference');
  await prefs.getByRole('button',{name:'Review archived preferences',exact:true}).click();
  await prefs.getByRole('button',{name:'Apply preferences',exact:true}).click();
  await page.waitForFunction(()=>document.documentElement.dataset.tsugiTheme==='carbon');
  await musicBackup.getByRole('button',{name:'Review archived music',exact:true}).click();
  await musicBackup.getByRole('heading',{name:'Music restore preview',exact:true}).waitFor();
  await portable.getByRole('button',{name:'Close portable backup',exact:true}).click();
  assert.equal(await musicBackup.getByRole('button',{name:'Merge music library',exact:true}).count(),0,'closing an archive invalidates outstanding section reviews');
  await portable.getByRole('checkbox',{name:'I have reviewed the current state and want to finish this restore record.'}).check();
  await portable.getByRole('button',{name:'Finish restore record',exact:true}).click();
  await portable.getByRole('status').filter({hasText:'Restore record finished.'}).waitFor();
  console.log('PASS: validated portable archive, checkpoint, explicit per-domain review and finish.');
  const shelfData={...mangaData,categories:['Recovered shelf','Empty shelf'],manga:mangaData.manga.map(row=>({...row,categories:row.identity===savedManga.identity?['Recovered shelf']:[],chapters:[]}))};
  await mangaBackup.locator('input[type=file]').setInputFiles({name:'shelves.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(shelfData))});
  await mangaBackup.getByRole('heading',{name:'Category restore preview',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.categories.length),0,'category preview must not write');
  await mangaBackup.getByRole('button',{name:'Restore matched categories',exact:true}).click();
  await mangaBackup.getByRole('status').filter({hasText:'Created 2 categories, added 1 assignments'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__readerFixture.categories.map(row=>row.name)),['Recovered shelf','Empty shelf']);
  await mangaBackup.locator('input[type=file]').setInputFiles({name:'shelves.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(shelfData))});
  await mangaBackup.getByRole('heading',{name:'Category restore preview',exact:true}).waitFor();
  assert.equal(await mangaBackup.getByRole('button',{name:'Restore matched categories',exact:true}).isEnabled(),false,'reimport is idempotent');
  await mangaBackup.getByRole('button',{name:'Cancel manga restore',exact:true}).click();
  console.log('PASS: reviewed shelf recovery preserves empty shelves and is idempotent.');
  const checkpointCopies=await page.evaluate(()=>window.__readerFixture.managedBackups.length);
  assert.equal(checkpointCopies,2,'incoming and pre-restore metadata copies remain available');
  await portable.getByRole('button',{name:'Save managed backup',exact:true}).click();
  await portable.getByRole('status').filter({hasText:'Managed backup written and verified:'}).waitFor();
  const savedManagedName=await page.evaluate(()=>window.__readerFixture.managedBackups.at(-1).row.name);
  const savedManagedRow=portable.locator('.tsugi-read-row').filter({hasText:savedManagedName});
  await savedManagedRow.getByRole('button',{name:'Open and verify',exact:true}).click();
  await portable.getByRole('heading',{name:'Portable backup preview',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.managedBackups.length),checkpointCopies+1);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.tsugiTheme),'carbon','opening a managed copy does not apply preferences');
  await portable.getByRole('button',{name:'Close portable backup',exact:true}).click();
  await page.evaluate(()=>{window.__readerFixture.managedBackups.at(-1).archive='damaged';});
  await savedManagedRow.getByRole('button',{name:'Open and verify',exact:true}).click();
  await portable.getByRole('alert').filter({hasText:'Could not verify this managed backup.'}).waitFor();
  assert.equal(await portable.getByRole('heading',{name:'Portable backup preview',exact:true}).count(),0);
  console.log('PASS: managed backup bridge save, list, reopen and damaged copy rejection.');
  const storage=bootSettings.getByRole('region',{name:'Storage management',exact:true});
  await storage.getByRole('button',{name:'Scan app storage',exact:true}).click();
  await storage.getByText('App data measured',{exact:true}).waitFor();
  await storage.getByText('Partial scan',{exact:false}).waitFor();
  assert.equal(await storage.locator('progress').count(),9);
  await storage.getByRole('progressbar',{name:'Downloaded manga chapters',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.managedBackups.length),checkpointCopies+1,'storage scan does not modify backups');
  // Populate only this browser fixture's artwork cache. A non-artwork row must survive.
  await page.evaluate(async()=>{
    const db=await new Promise((ok,fail)=>{
      const q=indexedDB.open('aiostreams-web-cache',1);
      q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error);
    });
    window.__readerFixture.cacheRows=async(action)=>{
      const tx=db.transaction(['entries','bodies'],'readwrite');
      const entries=tx.objectStore('entries'), bodies=tx.objectStore('bodies');
      if(action==='seed'||action==='replace'){
        for(const [id,category] of [['fixture-image','artwork'],['fixture-query','titles']]){
          entries.put({id,category,scope:'',size:4,usedAt:1,revision:action});
          bodies.put({id,blob:new Blob(['data'])});
        }
      }
      const keys=bodies.getAllKeys();
      await new Promise((ok,fail)=>{tx.oncomplete=ok;tx.onabort=tx.onerror=()=>fail(tx.error);});
      return keys.result;
    };
    await window.__readerFixture.cacheRows('seed');
  });
  const reviewArt=storage.getByRole('button',{name:'Review cached artwork',exact:true});
  const removeArt=storage.getByRole('button',{name:'Remove reviewed artwork',exact:true});
  await reviewArt.click();
  await storage.getByText('Cached images selected: 1 (4 B).',{exact:true}).waitFor();
  await storage.getByRole('button',{name:'Close artwork review',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>window.__readerFixture.cacheRows('inspect')),['fixture-image','fixture-query']);
  await reviewArt.click();
  await removeArt.waitFor();
  await page.evaluate(()=>window.__readerFixture.cacheRows('replace'));
  await removeArt.click();
  await storage.getByRole('alert').filter({hasText:'Review the current cache again'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__readerFixture.cacheRows('inspect')),['fixture-image','fixture-query']);
  await reviewArt.click();
  await removeArt.click();
  await storage.getByText('Reviewed artwork removed from the device cache.',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__readerFixture.cacheRows('inspect')),['fixture-query']);
  await reviewArt.click();
  await storage.getByText('Cached images selected: 0 (0 B).',{exact:true}).waitFor();
  assert.equal(await removeArt.count(),0);
  console.log('PASS: read-only storage inventory exposes partial results.');
  const releaseSettings=bootSettings.getByRole('region',{name:'Tsugi updates',exact:true});
  await releaseSettings.getByRole('button',{name:'Check for updates',exact:true}).click();
  await releaseSettings.getByText(/Latest stable: v0.1.0/).waitFor();
  await releaseSettings.getByText('Check this build on GitHub',{exact:true}).waitFor();
  assert.equal(await releaseSettings.getByRole('link',{name:'View release on GitHub'}).getAttribute('href'),'https://github.com/G1NYU/'+(process.env.TSUGI_EDITION==='kai'?'TSUGI-KAI':'TSUGI')+'/releases/tag/v0.1.0');
  await releaseSettings.getByText('Release notes',{exact:true}).focus();
  await page.keyboard.press('Space');
  await releaseSettings.getByText('Fixture release notes',{exact:true}).waitFor();
  await releaseSettings.scrollIntoViewIfNeeded();
  if(screenshotDir)await page.screenshot({path:join(screenshotDir,'tsugi-updater-legacy-fallback.png'),animations:'disabled'});
  console.log('PASS: update settings link to the official release without advertising an unproven upgrade.');
  await portable.getByRole('combobox',{name:'Backup frequency'}).selectOption('daily');
  await portable.getByRole('combobox',{name:'Scheduled copy retention'}).selectOption('7');
  await page.evaluate(()=>{const key='tsugi-backup-schedule-v1';const state=JSON.parse(localStorage.getItem(key));localStorage.setItem(key,JSON.stringify({...state,dueMs:Date.now()-1}));window.dispatchEvent(new Event('focus'));});
  assert.equal(await page.evaluate(()=>window.__readerFixture.managedBackups.length),checkpointCopies+1,'settings dialog defers due backup');

  await bootSettings.getByRole('button', { name: 'Default', exact: true }).click();
  await bootSettings.getByRole('button', { name: 'Soft red', exact: true }).click();
  await bootSettings.getByRole('button', { name: 'Close', exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.tsugiTheme === 'sumi' && document.documentElement.dataset.tsugiAccent === 'soft-red');
  await bootSettings.waitFor({state:'hidden'});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(count=>window.__readerFixture.managedBackups.length===count+2&&JSON.parse(localStorage.getItem('tsugi-backup-schedule-v1')).result==='saved',checkpointCopies);
  assert.ok(await page.evaluate(()=>window.__readerFixture.managedBackups.at(-1).row.name.startsWith('tsugi-auto-backup-')));
  await page.evaluate(()=>{const key='tsugi-backup-schedule-v1';const state=JSON.parse(localStorage.getItem(key));localStorage.setItem(key,JSON.stringify({...state,cadence:'off',dueMs:0}));window.dispatchEvent(new Event('tsugi-backup-schedule-change'));});
  console.log('PASS: opt-in schedule defers during settings, then saves verified automatic copy.');
  assert.deepEqual(await landing.locator('.tsugi-world-card').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label'))), ['Movies & TV', 'Music', 'Read', 'Vault']);
  assert.equal(await landing.locator('.tsugi-world-card .tsugi-world-card-top .tsugi-media-icon').count(), 4);
  assert.equal(await landing.locator('[data-ui="tsugi-desktop-rail"]').count(),0,'Home uses the full-width reference, not a media rail');
  assert.equal(await landing.locator('.tsugi-world-topbar [data-ui="tsugi-brand"]').count(),1);
  for(const label of ['Introduction','Up next','App settings'])assert.ok(await landing.locator('.tsugi-world-toolbar').getByRole('button',{name:label,exact:true}).isVisible());
  assert.ok(await landing.locator('[data-ui="home-continue-watching"]').isVisible(),'Home has a real resume destination even without saved history');
  assert.equal(await landing.locator('.tsugi-world-card img').count(),0,'only real content in the resume area has art');
  const homeResume = landing.locator('[data-ui="home-continue-watching"]');
  await homeResume.getByRole('heading', { name: 'Tsugi Original Fixture', exact: true }).waitFor();
  assert.ok(await homeResume.getByRole('button', { name: 'Resume reading', exact: true }).isVisible(),
    'Home shows the saved manga history seeded by this fixture');
  assert.ok(await landing.locator('.tsugi-world-grid').getByRole('button', { name: 'Movies & TV', exact: true }).isVisible(),
    'the Watch dock entry remains available with a reading item featured');
  assert.equal(await page.locator('html').getAttribute('class').then(value => value.includes('tsugi-desktop-boot')),true);
  const assertLauncherGeometry=async()=>{
    const scene=await landing.locator('[data-ui="home-media-desk"]').boundingBox();
    const dock=await landing.locator('.tsugi-world-grid').boundingBox();
    assert.ok(scene&&dock&&dock.y>=scene.y+scene.height,'one shared dock directly below the resume and queue');
    assert.ok(await landing.locator('.tsugi-world-card').evaluateAll(cards=>cards.every((card,i)=>{
      const rect=card.getBoundingClientRect(),first=cards[0].getBoundingClientRect(),parent=card.parentElement.getBoundingClientRect(),copy=card.querySelector('.tsugi-world-card-copy').getBoundingClientRect();
      const previous=i>0?cards[i-1].getBoundingClientRect():null;
      const font=getComputedStyle(card.querySelector('strong')).fontFamily;
      return Math.abs(rect.y-first.y)<2&&Math.abs(rect.width-first.width)<2&&rect.left>=parent.left&&rect.right<=parent.right&&(!previous||rect.left>=previous.right-1)&&copy.right<=rect.right&&font.includes('Outfit');
    })),'all four equally sized destinations fit one baseline and use Outfit');
    assert.ok(await landing.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'launcher has no horizontal overflow');
  };
  const assertReferenceWordmark = async rail => {
    const signature = rail.locator('.tsugi-rail-signature');
    await signature.waitFor({ state: 'visible' });
    assert.equal(await signature.locator('svg').count(), 0, 'sidebar has no brush seal');
    const wordmark = signature.locator('.tsugi-brand-wordmark');
    assert.equal(await wordmark.evaluate(node => getComputedStyle(node,'::before').maskImage),launcherWordmarkMask,'media rail and Home use the same wordmark mask');
    await wordmark.waitFor({ state: 'visible' });
    const [a, b] = await Promise.all([rail.boundingBox(), wordmark.boundingBox()]);
    const viewport=await page.evaluate(()=>innerWidth);
    assert.ok(a&&b&&b.width>0,'bundled rail brand has visible geometry');
    assert.equal(await rail.locator('[data-ui="tsugi-pictorial-mark"]').isVisible(),false,'labelled rails do not show the pictorial mark');
    const collapsed=await rail.getAttribute('data-expanded')==='false';
    assert.ok(Math.abs(b.width-(collapsed?40:66))<=1,'shared wordmark retains its reference size in both modes');
    const stripHeight=await rail.evaluate(node=>parseFloat(getComputedStyle(node).getPropertyValue('--tsugi-window-strip')));
    assert.ok(b.y-a.y-stripHeight>=(collapsed?16:20),'shared wordmark clears the window title strip');
    if(viewport>760) {
      assert.ok(await rail.evaluate(node=>getComputedStyle(node).borderRadius==='0px'&&getComputedStyle(node,'::before').content==='none'),'expanded sidebar has a flush square surface without an inset frame');
    }
  };
  await assertLauncherGeometry();
  const launcherWordmarkMask = await landing.locator('.identity .tsugi-brand-wordmark').evaluate(node => getComputedStyle(node,'::before').maskImage);
  assert.notEqual(launcherWordmarkMask,'none','Home renders the bundled wordmark');
  await capture('01-launcher');
  await page.setViewportSize({ width: 2560, height: 1440 });
  await assertLauncherGeometry();
  await capture('01-launcher-wide');
  await page.setViewportSize({ width: 440, height: 700 });
  assert.ok(await landing.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'compact illustrated home has no horizontal overflow');
  assert.equal(await landing.locator('[data-ui="tsugi-desktop-rail"]').count(),0,'compact Home also keeps the reference layout');
  await capture('01-launcher-compact');
  await page.setViewportSize({width:390,height:700});
  const compactMusicEntry=landing.locator('.tsugi-world-card[data-world="music"]');
  await compactMusicEntry.scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(()=>window.scrollY>100),'narrow Home requires real scrolling to reach the Music card');
  await compactMusicEntry.click();
  const compactMusic=page.locator('[data-page="music"]');
  // The editorial hero is Discover's visible heading; the old page header is intentionally hidden.
  const compactDiscoverTitle=compactMusic.getByRole('region',{name:'Featured music',exact:true}).getByRole('heading',{level:2});
  await compactDiscoverTitle.waitFor();
  await landing.waitFor({state:'detached'});
  await page.waitForFunction(()=>window.scrollY===0);
  assert.ok(await compactDiscoverTitle.evaluate(node=>node.getBoundingClientRect().top>=40),'the visible Discover headline is not hidden under the title strip after compact Home entry');
  await capture('01-music-compact-entry');
  await compactMusic.getByRole('button',{name:'All media',exact:true}).click();
  await landing.waitFor();
  const vaultEntry=landing.locator('.tsugi-world-card[data-world="vault"]');
  await vaultEntry.scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(()=>window.scrollY>100),'narrow Home requires real scrolling to reach the Vault card');
  await vaultEntry.click();
  const vault=page.locator('[data-page="vault"]');
  await vault.waitFor();
  await page.waitForFunction(()=>window.scrollY===0);
  assert.ok(await vault.getByRole('heading',{name:'Vault',exact:true}).evaluate(node=>node.getBoundingClientRect().top>=40),'Vault heading starts below the title strip rather than at the outgoing Home scroll offset');
  await capture('01-vault-compact-entry');
  await page.setViewportSize({width:1440,height:900});
  await assertReferenceWordmark(vault.locator('[data-ui="tsugi-desktop-rail"]'));
  const wordmarkAsset = await vault.locator('[data-ui="tsugi-desktop-rail"] .tsugi-rail-signature .tsugi-brand-wordmark').evaluate(async node => {
    const mask = getComputedStyle(node, '::before').maskImage;
    const url = mask.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
    if (!url) return null;
    const img = new Image();
    img.src = url;
    await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight };
  });
  assert.deepEqual(wordmarkAsset, { width: 66, height: 26 }, 'the exact sidebar reference mask loads independently of local fonts');
  assert.equal(await vault.locator('[data-ui="tsugi-desktop-rail"] [aria-current="page"]').getAttribute('aria-label'), 'Vault');
  assert.equal(await vault.locator('.tsugi-landscape-fallback').count(), 0);
  const glyphs=await vault.locator('[data-ui="tsugi-desktop-rail"] button[aria-label]').evaluateAll(nodes=>nodes.flatMap(node=>{
    if(!['Movies & TV','Music','Read','Vault','App settings'].includes(node.getAttribute('aria-label')))return [];
    const svg=node.querySelector('svg');if(!svg)return [];
    const b=svg.getBBox(),rect=svg.getBoundingClientRect();
    return [{label:node.getAttribute('aria-label'),icon:svg.dataset.tsugiIcon,width:b.width,height:b.height,
      rendered:[rect.width,rect.height],stroke:svg.getAttribute('stroke-width'),paintedStroke:parseFloat(getComputedStyle(svg).strokeWidth),fill:svg.getAttribute('fill')}];
  }));
  assert.equal(glyphs.length,5);
  for(const [label,icon] of [['Vault','Vault'],['App settings','Settings']]){
    const glyph=glyphs.find(g=>g.label===label);
    assert.equal(glyph.icon,icon);
    assert.equal(glyph.stroke,'1.75');
    assert.equal(glyph.paintedStroke,1.75);
    assert.equal(glyph.fill,'none');
    assert.ok(glyph.width<=20.1&&glyph.height<=20.1&&glyph.width>=17.5&&glyph.height>=17.5&&
      glyph.rendered.every(size=>Math.abs(size-20)<=.5),label+' keeps the shared 20px outline geometry: '+JSON.stringify(glyph));
  }
  await vault.getByRole('region',{name:'Getting started with Vault'}).waitFor();
  assert.equal(await vault.locator('.tsugi-vault-intake').count(),1);
  const vaultShell=vault.locator('.tsugi-vault-workspace');
  assert.equal(await vaultShell.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length),2);
  assert.equal(await vaultShell.locator('.tsugi-dashboard-metrics > div').count(),4);
  assert.ok(await vaultShell.locator('.tsugi-dashboard-metrics > div').evaluateAll(nodes=>nodes.every(node=>{
    const s=getComputedStyle(node); const value=node.querySelector('strong');
    return s.backgroundColor==='rgba(0, 0, 0, 0)' && s.borderRadius==='0px' && parseFloat(s.borderBottomWidth)>=1 && value && getComputedStyle(value).fontVariantNumeric.includes('tabular-nums');
  })),'Vault statistics use flat surfaces, thin rules and aligned numerals');
  assert.equal(await vaultShell.locator('.tsugi-dashboard-right').getByRole('heading',{name:'Save to',exact:true}).count(),1);
  // Compare rendered colors, not raw CSS variable text: the column must
  // match the media rail across theme changes while selected rows retain contrast.
  const assertWorkspaceSurfaces = async (container, selector, token='--tsugi-canvas', minimum=2) => {
    const colors = await container.evaluate((node, {selector,token}) => {
      const probe = document.createElement('span');
      probe.style.cssText = `position:absolute;visibility:hidden;background:var(${token})`;
      node.appendChild(probe);
      const canvas = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const columns = [...node.querySelectorAll(selector)].map(column => {
        let surface = column;
        while (surface) {
          const color = getComputedStyle(surface).backgroundColor;
          if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') return color;
          surface = surface.parentElement;
        }
        return 'transparent';
      });
      return { canvas, columns };
    }, {selector,token});
    assert.ok(colors.columns.length >= minimum, 'workspace management surfaces are present');
    assert.ok(colors.columns.every(color => color === colors.canvas), 'workspace backing matches its shared palette role: ' + JSON.stringify(colors));
  };
  await assertWorkspaceSurfaces(vaultShell, '.tsugi-dashboard-center,.tsugi-dashboard-right');
  const vaultSelection = await vault.locator('[data-ui="kura-download-navigation"] .tsugi-dashboard-nav[aria-pressed="true"]').first().evaluate(node => ({
    row: getComputedStyle(node).backgroundColor, column: getComputedStyle(node.closest('.tsugi-desktop-rail')).backgroundColor
  }));
  assert.notEqual(vaultSelection.row, vaultSelection.column, 'selected Vault row remains distinguishable');
  const decodedDecoration = async (container, previous = '') => {
    await page.waitForFunction(({ node, previous }) => {
      const image = node.querySelector('img[data-artwork-provider]');
      return image && image.getAttribute('src') !== previous && image.complete && image.naturalWidth >= 800 && getComputedStyle(image).opacity === '1';
    }, { node: await container.elementHandle(), previous }, { timeout: 20_000 });
    return container.locator('img[data-artwork-provider]').getAttribute('src');
  };
  await decodedDecoration(vault.locator('[data-ui="kura-hero"]'));
  assert.equal(heroRequests.filter(value=>value==='kitsu').length,1,'hidden media workspaces do not fetch decorative catalogues');
  await vault.locator('[data-ui="kura-hero"]').getByRole('button',{name:'Use local artwork',exact:true}).click();
  const localArtworkRequestCount = heroRequests.length;
  await capture('01-vault-onboarding');
  await vault.getByRole('button',{name:'Got it',exact:true}).click();
  assert.equal(await vault.getByRole('region',{name:'Getting started with Vault'}).count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi.vault.intro')),'seen');
  await vault.getByRole('button',{name:'How it works',exact:true}).click();
  await vault.getByRole('region',{name:'Getting started with Vault'}).waitFor();
  await vault.getByRole('button',{name:'Got it',exact:true}).click();
  await capture('01-vault');
  await vault.getByRole('button', { name: 'All media', exact: true }).click();
  await landing.waitFor();
  await landing.locator('.tsugi-world-card[data-world="video"]').click();
  const entry = page.locator('.tsugi-video-entry');
  const field = entry.getByRole('textbox', { name: /Server address/ });
  await field.waitFor();
  await page.locator('.tsugi-index-pattern').waitFor({ state: 'detached' });
  const assertServerFieldFocus = async () => {
    await field.click();
    assert.deepEqual(await field.evaluate(node => {
      const css = getComputedStyle(node);
      return [node === document.activeElement, css.outlineStyle, css.boxShadow];
    }), [true, 'none', 'none'], 'mouse input does not add a focus rim');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    const ring = await field.evaluate(node => {
      const probe = document.createElement('span');
      probe.style.outlineColor = 'var(--tsugi-field-focus)';
      probe.hidden = true;
      node.parentElement.append(probe);
      const tokenColor = getComputedStyle(probe).outlineColor;
      probe.remove();
      const css = getComputedStyle(node);
      return { active: node === document.activeElement, style: css.outlineStyle,
        width: css.outlineWidth, offset: css.outlineOffset, color: css.outlineColor,
        tokenColor, shadow: css.boxShadow };
    });
    const { color, tokenColor, ...geometry } = ring;
    assert.deepEqual(geometry, { active: true, style: 'solid', width: '2px',
      offset: '-2px', shadow: 'none' }, 'keyboard has one inset ring');
    assert.equal(color, tokenColor, 'keyboard ring follows the active palette');
  };
  await assertServerFieldFocus();
  assert.equal(await field.evaluate((node) => getComputedStyle(node).borderRadius), '8px');
  assert.equal(await entry.locator('[data-ui="auth-card"]').evaluate((node) => getComputedStyle(node).borderRadius), '0px');
  assert.equal(await entry.locator('[data-ui="auth-card"]').evaluate((node) => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.equal(await entry.locator('[data-ui="auth-card"]').evaluate(node=>getComputedStyle(node).boxShadow),'none');
  assert.equal(await entry.locator('.tsugi-atmosphere').count(), 0, 'server setup keeps one identity in its navigation');
  const connectionForm = await entry.locator('[data-ui="auth-card"]').boundingBox();
  const entryBounds = await entry.boundingBox();
  assert.ok(connectionForm.width <= 440, 'server setup remains readable on a wide window');
  assert.ok(Math.abs(connectionForm.x + connectionForm.width / 2 - entryBounds.x - entryBounds.width / 2) <= 2, 'server setup is centered inside the usable window without a sideways offset: ' + JSON.stringify({ connectionForm, entryBounds }));
  assert.equal(await entry.getByRole('button', { name: 'Connect', exact: true }).evaluate((node) => getComputedStyle(node).borderRadius), '11px', 'desktop Silk Segment action radius');
  assert.equal(await entry.evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(12, 13, 16)');
  assert.equal(await entry.locator('.tsugi-auth-brand').count(), 0, 'desktop setup has no redundant foreground wordmark');
  const mediaNav = entry.locator('.tsugi-profile-mast');
  const entryDestinations = entry.getByRole('navigation', { name: 'Media sections', exact: true });
  const originalViewport = page.viewportSize();
  for (const [width, height] of [[1440,900],[480,800],[360,720]]) {
    await page.setViewportSize({width,height});
    await mediaNav.waitFor();
    assert.equal(await entry.getAttribute('data-desk-wallpaper'),'ocean');
    assert.equal(await page.locator('.tsugi-entry-media-nav:visible').count(),0);
    assert.ok(await mediaNav.locator('.tsugi-brand-wordmark').isVisible());
    assert.match(await mediaNav.getByRole('navigation',{name:'Watch',exact:true}).innerText(),/Watch.*AIOStreams/s);
    const paint = await entry.evaluate(node=>{
      const mast=node.querySelector('.tsugi-profile-mast'),panel=node.querySelector('.tsugi-desk-glass');
      const form=node.querySelector('[data-ui="auth-card"]'),button=form.querySelector('button[type="submit"]');
      const box=el=>el.getBoundingClientRect();
      return {art:getComputedStyle(node,'::before').backgroundImage,glass:getComputedStyle(panel).backdropFilter,
        headerBottom:box(mast).bottom,panelTop:box(panel).top,buttonBottom:box(button).bottom,
        formLeft:box(form).left,formRight:box(form).right,
        utilities:[...mast.querySelectorAll('button')].map(btn=>({top:box(btn).top,left:box(btn).left,right:box(btn).right,height:box(btn).height,fill:getComputedStyle(btn).backgroundColor}))};
    });
    assert.match(paint.art,/home-ocean\.jpg/);
    assert.match(paint.glass,/blur\(20px\)/);
    assert.ok(paint.panelTop >= paint.headerBottom + 10 && paint.buttonBottom < height && paint.formLeft >= 12 && paint.formRight <= width-12,JSON.stringify(paint));
    assert.ok(paint.utilities.every(({top,left,right,height,fill})=>top>=36&&left>=0&&right<=width+1&&height>=43&&fill==='rgba(0, 0, 0, 0)'),JSON.stringify(paint));
    await assertServerFieldFocus();
    await page.mouse.move(1,Math.floor(height/2));
    await capture('02-movie-setup-'+width);
  }
  await page.setViewportSize(originalViewport);
  await capture('02-movie-setup');
  await mediaNav.getByRole('button', { name: 'App settings', exact: true }).click();
  const globalDialog = page.getByRole('dialog');
  assert.equal(await globalDialog.evaluate(node => getComputedStyle(node).borderRadius), '16px', 'server entry uses the same illustrated frame as Introduction');
  assert.deepEqual(await globalDialog.evaluate(appearanceSignature),introductionAppearance,'server entry App settings uses identical Introduction appearance controls');
  const appSearch=globalDialog.getByRole('searchbox',{name:'Search app settings',exact:true});
  await appSearch.fill('visualizer');
  await globalDialog.getByRole('button',{name:'Music playback preferences',exact:true}).click();
  assert.ok(await globalDialog.getByRole('heading',{name:'Music playback',exact:true}).evaluate(node=>document.activeElement===node));
  await appSearch.fill('');
  await appSearch.waitFor();
  const dialogFont = await globalDialog.evaluate(node => getComputedStyle(node).fontFamily);
  assert.equal(await entry.evaluate(node => getComputedStyle(node).fontFamily), dialogFont);
  const paletteButton = globalDialog.getByRole('button', { name: 'Mocha', exact: true });
  assert.equal(await paletteButton.evaluate(node => getComputedStyle(node).borderRadius), '12px', 'shared illustrated palette tile radius');
  await paletteButton.click();
  await globalDialog.getByRole('button', { name: 'Amber', exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.tsugiAccent === 'amber' && document.documentElement.style.getPropertyValue('--tsugi-accent') === '#E4BA87');
  await globalDialog.getByRole('button', { name: 'Close', exact: true }).click();
  await assertServerFieldFocus();
  await mediaNav.getByRole('button', { name: 'All media', exact: true }).click();
  await landing.waitFor();
  console.log('PASS: AIO server entry uses the shared moon background, one glass panel, unboxed masthead and keyboard-only field focus.');
  await landing.locator('.tsugi-world-toolbar').getByRole('button', { name: 'App settings', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Carbon', exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.tsugiTheme === 'carbon' && document.documentElement.style.getPropertyValue('--background') === document.documentElement.style.getPropertyValue('--tsugi-canvas'));
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await landing.locator('.tsugi-world-card[data-world="read"]').click();
  const rail = page.locator('.tsugi-reading-rail');
  const readMedia = page.locator('.tsugi-read-media-header');
  const railGeometry = async (locator) => locator.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const media = node.querySelector('.tsugi-rail-media');
    const controls = [...media.querySelectorAll('button')].map(button => {
      const r = button.getBoundingClientRect();
      return [Math.round(r.x - rect.x), Math.round(r.width), Math.round(r.height)];
    });
    const rules = [...node.querySelectorAll('.tsugi-pixel-rule')];
    return { width: Math.round(rect.width), top: Math.round(rect.y), controls, font: getComputedStyle(node).fontFamily, border: getComputedStyle(node).borderInlineEndWidth, separatorsHidden: rules.every(rule=>getComputedStyle(rule).display==='none') };
  });
  await rail.waitFor({ state: 'visible' });
  assert.equal((await railGeometry(rail)).width,72,'Reader first launch uses the compact desktop rail');
  await rail.getByRole('button',{name:'Expand sidebar',exact:true}).click();
  await assertReferenceWordmark(rail);
  const readRailGeometry = await railGeometry(rail);
  assert.equal(readRailGeometry.width, 270,'expanded Reader keeps the approved labelled rail width');
  assert.equal(readRailGeometry.border, '0px','Reader uses colour instead of a sidebar hairline');
  assert.ok(readRailGeometry.font.startsWith('Onest'));
  assert.equal(readRailGeometry.separatorsHidden, true, 'navigation groups use spacing without separator lines');
  assert.equal(await rail.locator('.tsugi-rail-context').textContent(),'Read');
  assert.equal(await rail.locator('.tsugi-rail-signature .tsugi-brand-wordmark').count(),1,'sidebar keeps the established TSUGI signature');
  assert.ok(await rail.locator('.tsugi-rail-local button').first().evaluate(node=>parseFloat(getComputedStyle(node).fontSize)>=11),'desktop sidebar labels are visible');
  assert.equal(await page.locator('html').getAttribute('data-tsugi-accent'), 'amber');
  await rail.getByRole('button', { name: 'App settings', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Carbon', exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog').getByRole('button', { name: 'Carbon', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('dialog').getByRole('button', { name: 'Mocha', exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.tsugiTheme === 'mocha');
  await page.getByRole('dialog').getByRole('button', { name: 'Default', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  assert.equal(await page.locator('[data-page="read"]').evaluate(node => getComputedStyle(node).fontFamily), dialogFont);
  await page.locator('.tsugi-library-grid-heading').waitFor();
  assert.equal(await page.locator('.tsugi-library-grid-heading > span').textContent(), '2');
  const hero = page.locator('[data-ui="landscape-spotlight"]');
  await hero.locator('img[src="/design/yomi/hero-torii.webp"]').waitFor();
  assert.equal(heroRequests.length,localArtworkRequestCount,'the shared local-only choice prevents external decoration in Read');
  await hero.getByRole('button',{name:'Enable external illustration',exact:true}).click();
  await hero.getByRole('button',{name:'Next illustration',exact:true}).waitFor();
  const initialIllustration = await decodedDecoration(hero);
  assert.equal(heroRequests.filter(value=>value==='kitsu').length,1,'Read reuses the shared catalogue instead of restarting the popular-first request');
  await page.bringToFront();
  await hero.getByRole('button',{name:'Next illustration',exact:true}).click();
  const manualIllustration = await decodedDecoration(hero, initialIllustration);
  await decodedDecoration(hero, manualIllustration); // automatic visible rotation without a fixed provider order
  assert.equal(heroRequests.filter(value=>value==='kitsu').length,1,'manual and automatic illustration changes reuse the catalogue');
  await page.locator('.tsugi-library-controls').waitFor();
  await capture('03-reading-library');
  await page.evaluate(()=>window.__readerFixture.heroFeatured=true);
  await page.getByRole('button',{name:'Refresh library',exact:true}).click();
  await hero.getByRole('heading',{name:'Tsugi Original Fixture',exact:true}).waitFor();
  await hero.locator('.tsugi-spotlight-source-cover img[data-cover-origin="source"]').waitFor();
  assert.equal(await hero.getAttribute('data-artwork-mode'),'featured');
  await hero.locator('[data-ui="series-backdrop"][data-artwork-provider="source"][data-artwork-kind="cover"]').waitFor();
  const assertFeaturedBackdrop = async (kind, label) => {
    const artwork = await hero.evaluate(el => {
      const backdrop=el.querySelector('.tsugi-spotlight-backdrop');
      const bounds=backdrop.getBoundingClientRect();
      return {
        scrim:getComputedStyle(backdrop,'::after').backgroundImage,
        parentFilter:getComputedStyle(backdrop).filter,
        images:[...backdrop.querySelectorAll(':scope > :is(img,svg)')].map(node=>{
          const style=getComputedStyle(node),r=node.getBoundingClientRect();
          return {kind:node.getAttribute('data-artwork-kind'),filter:style.filter,transform:style.transform,scale:style.scale,fit:style.objectFit,
            matchesBackdrop:[r.left-bounds.left,r.top-bounds.top,r.width-bounds.width,r.height-bounds.height].every(delta=>Math.abs(delta)<=1),
            coversBackdrop:r.left<=bounds.left+1&&r.top<=bounds.top+1&&r.right>=bounds.right-1&&r.bottom>=bounds.bottom-1};
        }),
      };
    });
    assert.equal(artwork.parentFilter,'none',`no backdrop-container blur: ${label}`);
    assert.ok(artwork.scrim.includes('linear-gradient'),`legibility scrim retained: ${label}`);
    assert.equal(artwork.images.length,1,`exactly one featured image: ${label}`);
    const [image]=artwork.images;
    assert.equal(image.kind,kind,`expected artwork kind: ${label}`);
    assert.equal(image.transform,'none',`no unrelated rotation or transform: ${label}`);
    assert.equal(image.fit,'cover',`the hero keeps its cover fit: ${label}`);
    assert.ok(image.coversBackdrop,`artwork covers the backdrop without gaps: ${label}`);
    if(kind==='cover'){
      assert.equal(image.filter,'brightness(0.75) blur(4px)',`only the enlarged jacket gets the subtle blur: ${label}`);
      assert.equal(image.scale,'1.04',`cover overscan keeps the blurred edges outside the hero: ${label}`);
    }else{
      assert.equal(image.filter,'brightness(0.75)',`genuine landscape artwork stays sharp: ${label}`);
      assert.equal(image.scale,'none',`the wide banner does not overscan: ${label}`);
      assert.ok(image.matchesBackdrop,`wide artwork fits the backdrop exactly: ${label}`);
    }
  };
  // Real featured covers and both artwork actions must occupy distinct layout regions.
  for (const width of [2560, 1440, 1024, 760, 440]) {
    await page.setViewportSize({ width, height: 900 });
    const regions = await hero.evaluate(el => {
      const rect = node => { const {left, right, top, bottom, width, height} = node.getBoundingClientRect(); return {left, right, top, bottom, width, height}; };
      return { hero: rect(el), regions: ['.tsugi-spotlight-source-cover', '.tsugi-spotlight-copy', '.tsugi-landscape-credit', '.tsugi-spotlight-featured-next'].map(selector => ({selector, ...rect(el.querySelector(selector))})) };
    });
    const [cover] = regions.regions;
    assert.ok(cover.width >= (width >= 1440 ? 190 : 100), `featured cover is visible at ${width}px`);
    assert.ok(Math.abs(cover.width / cover.height - 2 / 3) < .02, `portrait ratio at ${width}px`);
    for (const region of regions.regions) {
      assert.ok(region.left >= regions.hero.left - 1 && region.right <= regions.hero.right + 1 && region.top >= regions.hero.top - 1 && region.bottom <= regions.hero.bottom + 1, `${region.selector} stays in hero at ${width}px`);
    }
    for (let i = 0; i < regions.regions.length; i++) {
      for (const b of regions.regions.slice(i + 1)) {
        const a = regions.regions[i];
        assert.ok(Math.min(a.right, b.right) - Math.max(a.left, b.left) <= 1 || Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) <= 1, `${a.selector} does not overlap ${b.selector} at ${width}px`);
      }
    }
    const filters = await hero.evaluate(el => ({
      foreground: ['.tsugi-spotlight-source-cover img', '.tsugi-spotlight-copy', '.tsugi-landscape-credit', '.tsugi-spotlight-featured-next'].map(selector => getComputedStyle(el.querySelector(selector)).filter),
      coverFit: getComputedStyle(el.querySelector('.tsugi-spotlight-source-cover img')).objectFit,
    }));
    await assertFeaturedBackdrop('cover',`${width}px`);
    assert.ok(filters.foreground.every(filter => filter === 'none'), `foreground remains sharp at ${width}px`);
    assert.equal(filters.coverFit, 'contain');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await capture('03b-reading-featured-library');
  await hero.getByRole('button',{name:'Use source or local artwork',exact:true}).click();
  await hero.locator('[data-ui="series-backdrop"][data-artwork-provider="source"][data-artwork-kind="cover"]').waitFor();
  await assertFeaturedBackdrop('cover','source cover');
  await capture('03c-reading-featured-source-cover');
  await hero.getByRole('button',{name:'Find title artwork',exact:true}).click();
  await hero.locator('[data-ui="series-backdrop"][data-artwork-provider="source"][data-artwork-kind="cover"]').waitFor();
  await assertFeaturedBackdrop('cover','the title keeps its source art after reenabling lookup');
  await hero.getByRole('button',{name:'Next featured title',exact:true}).click();
  await hero.getByRole('heading',{name:'ZZ Missing Fixture',exact:true}).waitFor();
  assert.equal(await hero.locator('.tsugi-spotlight-source-cover img').count(),0,'missing featured cover never invents a title cover');
  assert.equal(await hero.locator('.tsugi-design-illustration').count(),0,'a selected title never displays an unrelated illustration');
  assert.equal(await hero.locator('[data-ui="series-backdrop"]').count(),1,'featured titles use a series-specific backdrop');
  await hero.locator('[data-ui="series-backdrop"][data-artwork-provider="anilist"][data-artwork-kind="banner"]').waitFor();
  assert.equal(await hero.locator('.yomi-series-matched-art').getAttribute('src'),'https://s4.anilist.co/file/anilistcdn/media/manga/banner/8003.jpg','a title without a source cover resolves its own exact API artwork');
  await assertFeaturedBackdrop('banner','the selected title’s wide API banner');
  await hero.getByRole('button',{name:'Use source or local artwork',exact:true}).click();
  await hero.locator('[data-ui="series-backdrop"][data-artwork-provider="local"][data-artwork-kind="fallback"]').waitFor();
  assert.equal(await hero.locator('[data-ui="series-backdrop"] img').count(),0,'missing title artwork uses a neutral backdrop');
  await capture('03d-reading-featured-local-fallback');
  await hero.getByRole('button',{name:'Find title artwork',exact:true}).click();
  await page.evaluate(()=>window.__readerFixture.heroFeatured=false);
  await page.getByRole('button',{name:'Refresh library',exact:true}).click();
  await hero.getByRole('heading',{name:'A world between pages.',exact:true}).waitFor();
  assert.deepEqual(coverQueries, []);
  await rail.getByRole('button', { name: 'Categories', exact: true }).click();
  await page.getByRole('textbox', { name: 'New category', exact: true }).fill('Seinen');
  await page.getByRole('button', { name: 'Create category', exact: true }).click();
  await page.getByRole('heading', { name: 'Seinen', exact: true }).waitFor();
  await page.getByRole('checkbox', { name: 'Tsugi Original Fixture', exact: true }).check();
  await page.getByRole('button', { name: 'Open shelf', exact: true }).click();
  await page.locator('.tsugi-library-grid-heading').waitFor();
  assert.equal(await page.locator('.tsugi-manga-card').count(), 1);
  await page.getByRole('button', { name: 'All shelves', exact: true }).click();
  assert.equal(await page.locator('.tsugi-manga-card').count(), 2);
  await rail.getByRole('button', { name: 'Categories', exact: true }).click();
  await page.getByRole('textbox', { name: 'Category name', exact: true }).fill('Manga shelf');
  await page.getByRole('button', { name: 'Rename category', exact: true }).click();
  await page.getByRole('heading', { name: 'Manga shelf', exact: true }).waitFor();
  await capture('03-reader-categories');
  await page.getByRole('button', { name: 'Delete category', exact: true }).click();
  const holdCategory=page.getByRole('button', { name: 'Confirm category deletion', exact: true });
  await holdCategory.click({delay:140});
  assert.equal(await holdCategory.isVisible(),true,'early release retains the category');
  await holdCategory.press('Enter');
  await page.getByRole('heading', { name: 'Organize your collection', exact: true }).waitFor();
  await rail.getByRole('button', { name: 'History', exact: true }).click();
  await page.locator('.tsugi-reader-activity-row').first().waitFor();
  await capture('03-reader-history');
  await page.evaluate(()=>{window.__readerFixture.emptyUpdateBaseline=true;});
  await rail.getByRole('button', { name: 'Chapter updates', exact: true }).click();
  await page.getByText('No unread updates',{exact:true}).waitFor();
  assert.equal(await page.locator('.tsugi-reader-activity-row').count(),0);
  await page.evaluate(()=>{window.__readerFixture.emptyUpdateBaseline=false;});
  await page.getByRole('button',{name:'Refresh feed',exact:true}).click();
  await page.locator('.tsugi-reader-activity-row').first().waitFor();
  await page.getByRole('button', { name: 'Check for chapters', exact: true }).click();
  await page.getByText('Checking library', { exact: true }).waitFor();
  await page.getByText('Library update idle', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__readerFixture.updateChecks), 1);
  await capture('03-reader-updates');
  await rail.getByRole('button', { name: 'Library', exact: true }).click();
  await page.locator('.tsugi-manga-card').first().waitFor();
  await rail.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /Reader Set the default reading layout/ }).click();
  await page.getByRole('checkbox', { name: /Find missing library covers/ }).check();
  await rail.getByRole('button', { name: 'Library', exact: true }).click();
  const missingCoverCard=page.locator('.tsugi-manga-card').filter({hasText:'ZZ Missing Fixture'});
  // Saved-title cover lookup is intentionally viewport-gated; waiting for
  // its image does not bring the card below the featured area into view.
  await missingCoverCard.scrollIntoViewIfNeeded();
  const recoveredCover=missingCoverCard.locator('img[data-cover-origin="metadata"]');
  await recoveredCover.waitFor();
  assert.equal(await recoveredCover.getAttribute('src'),'https://cdn.myanimelist.net/images/manga/1/2.jpg');
  assert.deepEqual(await recoveredCover.evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];}),[16,24],'the exact recovered catalogue jacket decodes');
  await page.locator('.tsugi-manga-card').filter({ hasText: 'Tsugi Original Fixture' }).locator('img[data-cover-origin="source"]').waitFor();
  assert.deepEqual(coverQueries, ['ZZ Missing Fixture']);
  await page.evaluate(()=>window.__readerFixture.heroFeatured=true);
  await page.getByRole('button',{name:'Refresh library',exact:true}).click();
  // This is the same history anchor as the earlier spotlight rotation. The
  // selected missing-cover title is intentionally retained across settings.
  await hero.getByRole('heading',{name:'ZZ Missing Fixture',exact:true}).waitFor();
  await hero.locator('.tsugi-spotlight-source-cover').scrollIntoViewIfNeeded();
  await hero.locator('.tsugi-spotlight-source-cover img[data-cover-origin="metadata"]').waitFor();
  await hero.getByRole('button',{name:'Next featured title',exact:true}).click();
  await hero.getByRole('heading',{name:'Tsugi Original Fixture',exact:true}).waitFor();
  await hero.locator('.tsugi-spotlight-source-cover img[data-cover-origin="source"]').waitFor();
  await hero.getByRole('button',{name:'Next featured title',exact:true}).click();
  await hero.getByRole('heading',{name:'ZZ Missing Fixture',exact:true}).waitFor();
  await hero.locator('.tsugi-spotlight-source-cover img[data-cover-origin="metadata"]').waitFor();
  assert.deepEqual(coverQueries,['ZZ Missing Fixture'],'featured cover reuses the exact saved-title metadata cache');
  await page.evaluate(()=>window.__readerFixture.heroFeatured=false);
  await page.getByRole('button',{name:'Refresh library',exact:true}).click();
  await hero.getByRole('heading',{name:'A world between pages.',exact:true}).waitFor();
  await rail.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /Trackers See tracking services/ }).click();
  await page.getByText('MyAnimeList', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByRole('button', { name: 'Disconnect', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__readerFixture.requests.some(a => a.kind.startsWith('auto-tracker-'))), false, 'manual tracking never activates automatic delivery');
  const automaticAccounts = page.locator('[data-ui="automatic-tracker-accounts"]');
  await automaticAccounts.getByRole('button', { name: 'Manage automatic tracking', exact: true }).click();
  await automaticAccounts.getByLabel('Tracker OAuth access token').fill('synthetic-only-browser-token');
  await automaticAccounts.getByRole('button', { name: 'Verify automatic tracker', exact: true }).click();
  await automaticAccounts.getByText(/Automatic updates off/).waitFor();
  assert.equal(await automaticAccounts.getByLabel('Tracker OAuth access token').inputValue(), '');
  await automaticAccounts.getByRole('button', { name: 'Enable automatic updates', exact: true }).click();
  await automaticAccounts.getByText(/Automatic updates on/).waitFor();
  await automaticAccounts.getByRole('button', { name: 'Pause automatic updates', exact: true }).click();
  await automaticAccounts.getByText(/Automatic updates off/).waitFor();
  await automaticAccounts.getByRole('button', { name: 'Enable automatic updates', exact: true }).click();
  await automaticAccounts.getByText(/Automatic updates on/).waitFor();
  await automaticAccounts.getByLabel('Tracker OAuth access token').fill('synthetic-only-renewed-browser-token');
  await automaticAccounts.getByRole('button', { name: 'Renew automatic tracker', exact: true }).click();
  await page.waitForFunction(() => window.__readerFixture.requests.filter(a => a.kind === 'auto-tracker-connect').length === 2);
  await automaticAccounts.getByText(/Automatic updates on/).waitFor();
  assert.equal(await automaticAccounts.getByLabel('Tracker OAuth access token').inputValue(), '');
  await capture('03-reader-automatic-accounts');
  await rail.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /Extension repositories Add or remove/ }).click();
  await page.getByText("Paste the HTTPS extension repository index URL you use with Mihon, Komikku or another compatible Tachiyomi fork. Adding a repository lists its extensions; install the ones you want from Extensions.",{exact:true}).waitFor();
  await page.getByRole('textbox', { name: 'Repository index URL' }).fill('https://example.test/index.pb');
  await page.getByRole('button', { name: 'Add repository', exact: true }).click();
  await page.getByText('Original fixture store', { exact: true }).waitFor();
  await rail.getByRole('button', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Install', exact: true }).click();
  await page.getByRole('button', { name: 'Uninstall', exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Extension language' }).selectOption('en');
  await page.getByRole('combobox', { name: 'Extension status' }).selectOption('installed');
  await page.getByRole('button', { name: 'Uninstall', exact: true }).waitFor();
  await page.evaluate(()=>{window.__readerFixture.fixtureHasUpdate=true;});
  await page.getByRole('combobox', { name: 'Extension status' }).selectOption('updates');
  await page.getByText('Update available',{exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>window.__readerFixture.requests.some(a=>a.kind==='extensions'&&a.updatesOnly===true&&a.installed===true)));
  await page.evaluate(()=>{window.__readerFixture.fixtureHasUpdate=false;});
  await page.getByRole('button',{name:'Check extension updates',exact:true}).click();
  await page.getByText('No matching extensions.',{exact:true}).waitFor();
  await page.getByRole('combobox', { name: 'Extension status' }).selectOption('installed');
  await page.getByRole('button', { name: 'Uninstall', exact: true }).waitFor();
  await page.evaluate(() => {
    const state = window.__readerFixture;
    state.searchLayout = true;
    state.failManagementInventory = true;
    state.failSearchInventory = true;
    state.searchRequestStart = state.requests.length;
  });
  await rail.getByRole('button', { name: 'Global search', exact: true }).click();
  const search=page.locator('.tsugi-global-search-workspace');
  await search.waitFor();
  assert.equal(await page.getByRole('textbox',{name:'Global manga search',exact:true}).count(),1,'one global search input');
  const assertSearchFieldVisibility = async (field, surfaceSelector, minHeight=48) => {
    const geometry = await field.evaluate((node, surfaceSelector) => {
      const input = node.querySelector('input'), style = getComputedStyle(node), rect = node.getBoundingClientRect();
      const surface = node.closest(surfaceSelector);
      const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
      const luminance = color => {
        ctx.fillStyle = '#000'; ctx.fillStyle = color; ctx.fillRect(0,0,1,1);
        return Array.from(ctx.getImageData(0,0,1,1).data).slice(0,3).map(n=>n/255).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4).reduce((s,n,i)=>s+n*[0.2126,0.7152,0.0722][i],0);
      };
      const contrast = (a,b) => {const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x); return (hi+0.05)/(lo+0.05);};
      let backing=surface;
      while(backing && ['transparent','rgba(0, 0, 0, 0)'].includes(getComputedStyle(backing).backgroundColor))backing=backing.parentElement;
      const surrounding=getComputedStyle(backing||document.documentElement).backgroundColor;
      return {width:rect.width,height:rect.height,border:parseFloat(style.borderTopWidth),borderContrast:contrast(style.borderTopColor,surrounding),placeholderContrast:contrast(getComputedStyle(input,'::placeholder').color,style.backgroundColor),font:parseFloat(getComputedStyle(input).fontSize),overflow:node.scrollWidth-node.clientWidth,icon:!!node.querySelector('svg')};
    }, surfaceSelector);
    assert.ok(geometry.border>=1&&geometry.borderContrast>=3&&geometry.placeholderContrast>=4.5&&geometry.font>=14&&geometry.height>=minHeight&&geometry.width>0&&geometry.overflow<=1&&geometry.icon,'search has a visible contrasting input boundary, readable placeholder and icon: '+JSON.stringify(geometry));
  };
  const searchField=search.locator('.tsugi-global-search-field');
  const searchInput=search.getByRole('textbox',{name:'Global manga search',exact:true});
  const submitSearch=search.getByRole('button',{name:'Search',exact:true});
  await assertSearchFieldVisibility(searchField,'.tsugi-search-console');
  assert.equal(await submitSearch.isEnabled(),false,'empty query still disables submit');
  await capture('03-reader-search-empty');
  await searchInput.click();
  assert.equal(await searchField.evaluate(node=>getComputedStyle(node).outlineStyle),'none','mouse focus does not add a bright outline');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.equal(await searchInput.evaluate(node=>node===document.activeElement),true,'Tab returns to the manga search');
  assert.deepEqual(await searchField.evaluate(node=>{
    const css=getComputedStyle(node);
    return [css.outlineWidth,css.outlineOffset];
  }),['2px','-2px'],'keyboard focus has one inset ring on the field');
  await searchInput.fill('Tsugi');
  assert.ok(await submitSearch.isEnabled());
  await capture('03-reader-search-focused');
  await searchInput.press('Enter');
  await page.getByRole('alert').filter({hasText:'Fixture search inventory unavailable'}).waitFor();
  assert.equal(await search.getByRole('button',{name:'Search',exact:true}).isEnabled(),true,'discovery failure leaves search retry available');
  assert.equal(await search.getByRole('button',{name:'Install a source extension',exact:true}).count(),0,'discovery failure is not an empty inventory');
  await page.evaluate(() => { window.__readerFixture.failSearchInventory = false; });
  await search.getByRole('button',{name:'Search',exact:true}).click();
  await search.getByRole('heading',{name:'Original source',exact:true}).waitFor();
  await search.getByText('Fixture source unavailable',{exact:true}).waitFor();
  await search.locator('progress[value="4"]').waitFor();
  const matchingSources = search.locator('[data-result-state="matches"]');
  assert.equal(await matchingSources.count(), 2);
  assert.deepEqual(await matchingSources.locator('.tsugi-search-result-count').allTextContents(), ['Results 1','Results 1']);
  assert.deepEqual(await matchingSources.locator('[data-count-badge="compact"]').allTextContents(), ['1','1']);
  assert.equal(await search.locator('.tsugi-manga-card').count(),2);
  assert.equal(await search.locator('progress').getAttribute('value'),'4');
  const discoveryRequests = await page.evaluate(() => {
    const state = window.__readerFixture;
    return state.requests.slice(state.searchRequestStart).filter(a => ['sources','source-inventory','stores','global-catalogue','catalogue'].includes(a.kind));
  });
  assert.deepEqual(discoveryRequests.map(a=>a.kind),['sources','sources','global-catalogue','global-catalogue','global-catalogue','global-catalogue'],'global search retries fresh catalogue identities without management or store requests');
  assert.deepEqual(discoveryRequests.filter(a=>a.kind==='global-catalogue').map(a=>a.source),['12345','23456','34567','45678']);
  console.log('PASS: global search survives unavailable management metadata, retries failed discovery and queries each installed source.');
  for (const width of [1440, 800, 440]) {
    await page.setViewportSize({ width, height: 900 });
    await assertSearchFieldVisibility(searchField,'.tsugi-search-console');
    assert.ok(await search.locator('.tsugi-search-form').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'search form fits the viewport');
    if(width===440){await capture('03-reader-search-compact');continue;}
    const sourceGeometry = await search.locator('.tsugi-search-source').evaluateAll(groups => groups.map(group => {
      const box = group.getBoundingClientRect();
      const header = group.querySelector('header');
      const heading = header.querySelector('h3');
      const card = group.querySelector('.tsugi-manga-card');
      const style = getComputedStyle(group);
      return {
        top: box.top, bottom: box.bottom,
        headerTop: header.getBoundingClientRect().top,
        headingGap: card ? card.getBoundingClientRect().top - heading.getBoundingClientRect().bottom : null,
        headerBorder: parseFloat(getComputedStyle(header).borderBottomWidth) + parseFloat(getComputedStyle(heading).borderBottomWidth),
        groupBorder: parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth),
        background: style.backgroundColor,
      };
    }));
    for (const [index, group] of sourceGeometry.entries()) {
      assert.equal(group.headerBorder + group.groupBorder, 0, 'source groups and headings have no separator lines');
      assert.equal(group.background, 'rgba(0, 0, 0, 0)', 'source artwork groups have no broad grey background');
      assert.ok(Math.abs(group.headerTop - group.top) <= 1, 'source title aligns with its unframed content');
      if (group.headingGap !== null) assert.ok(group.headingGap >= 11, 'source heading has breathing room above artwork');
      if (index) {
        assert.ok(group.top - sourceGeometry[index - 1].bottom >= 20, 'populated, empty and failed source groups remain distinct through spacing');
      }
    }
    await capture(width === 1440 ? '03-reader-global-search' : '03-reader-global-search-narrow');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // The header and dedicated search use the same discovery path.
  await rail.getByRole('button', { name: 'Library', exact: true }).click();
  const headerSearch = page.locator('[data-page="read"] [data-read-hero="library"] form.tsugi-reading-global');
  await headerSearch.waitFor();
  for (const width of [1440, 440]) {
    await page.setViewportSize({ width, height: 900 });
    const field=headerSearch.getByRole('textbox',{name:'Global manga search',exact:true});
    const geometry=await headerSearch.evaluate(node=>{const r=node.getBoundingClientRect(),input=node.querySelector('input');return {height:r.height,overflow:node.scrollWidth-node.clientWidth,font:parseFloat(getComputedStyle(input).fontSize)};});
    assert.ok(geometry.height>=48&&geometry.overflow<=1&&geometry.font>=14,'shared compact header search remains readable and bounded');
    await field.focus();
    assert.ok(await headerSearch.evaluate(node=>getComputedStyle(node).outlineStyle!=='none'&&parseFloat(getComputedStyle(node).outlineWidth)>=2),'visible focus outline');
    await capture(width === 1440 ? '03-reader-header-search' : '03-reader-header-search-compact');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log('PASS: Reader header search keeps a contrasting boundary at desktop and compact widths.');
  await headerSearch.getByRole('textbox',{name:'Global manga search',exact:true}).fill('Tsugi');
  await headerSearch.getByRole('button',{name:'Search',exact:true}).click();
  await search.getByText('Fixture source unavailable',{exact:true}).waitFor();
  assert.equal(await search.locator('progress').getAttribute('value'),'4');
  await page.evaluate(()=>{window.__readerFixture.deferSearchSource='23456';});
  await search.getByRole('button',{name:'Search',exact:true}).click();
  await page.waitForFunction(()=>typeof window.__readerFixture.completeSearchSource==='function');
  await search.locator('.tsugi-manga-card').first().click();
  await page.getByRole('heading',{name:'Tsugi Original Fixture',exact:true}).waitFor();
  assert.ok(await readMedia.getByRole('button',{name:'Music',exact:true}).isEnabled(),'a slow source does not lock navigation');
  await page.getByRole('button',{name:'Back',exact:true}).click();
  await search.getByText('Search stopped. Results already received are kept.',{exact:true}).waitFor();
  await page.evaluate(()=>{const s=window.__readerFixture;delete s.deferSearchSource;s.completeSearchSource();delete s.completeSearchSource;});
  await rail.getByRole('button',{name:'Library',exact:true}).click();
  await page.locator('.tsugi-manga-card').first().waitFor();
  assert.equal(await search.isVisible(),false,'late search responses must not replace the current page');
  await rail.getByRole('button',{name:'Global search',exact:true}).click();
  await page.evaluate(()=>{window.__readerFixture.deferSearchSource='23456';});
  await search.getByRole('button',{name:'Search',exact:true}).click();
  await page.waitForFunction(()=>typeof window.__readerFixture.completeSearchSource==='function');
  await readMedia.getByRole('button',{name:'Music',exact:true}).click();
  await page.locator('[data-page="music"]').waitFor({state:'visible'});
  const sentBeforeLeaving=await page.evaluate(()=>window.__readerFixture.requests.filter(a=>a.kind==='global-catalogue').length);
  await page.evaluate(()=>{const s=window.__readerFixture;delete s.deferSearchSource;s.completeSearchSource();delete s.completeSearchSource;});
  await page.locator('[data-page="music"]').getByRole('button',{name:'Read',exact:true}).click();
  await search.getByText('Search stopped. Results already received are kept.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.requests.filter(a=>a.kind==='global-catalogue').length),sentBeforeLeaving,'leaving Reader cannot enqueue the remaining sources');
  await rail.getByRole('button',{name:'Library',exact:true}).click();
  await page.locator('.tsugi-manga-card').first().waitFor();
  await page.evaluate(() => { window.__readerFixture.searchLayout = false; window.__readerFixture.failManagementInventory = false; });
  await rail.getByRole('button', { name: 'Browse', exact: true }).click();
  await page.getByRole('button', { name: /Original source/ }).click();
  await page.locator('.tsugi-manga-card').first().click();
  await page.getByRole('heading', { name: 'Tsugi Original Fixture' }).waitFor();
  assert.equal(await page.locator('.tsugi-series-layout').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length), 1);
  assert.equal(await page.locator('.yomi-series-body').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length), 2);
  const seriesHero = await page.locator('.tsugi-series-layout .tsugi-manga-detail').boundingBox();
  const chapterColumn = await page.locator('.tsugi-series-chapters').boundingBox();
  const summaryColumn = await page.locator('.yomi-series-summary').boundingBox();
  assert.ok(seriesHero.y + seriesHero.height < chapterColumn.y, 'full-width series hero sits above the chapter workspace');
  assert.ok(chapterColumn.x + chapterColumn.width < summaryColumn.x, 'chapters and synopsis occupy distinct columns');
  assert.ok(Math.abs(seriesHero.width - (summaryColumn.x + summaryColumn.width - chapterColumn.x)) <= 1, 'series hero spans the chapter and synopsis workspace');
  const readPrimary = await page.getByRole('button', { name: /Start or resume reading/ }).boundingBox();
  const trackingAction = await page.getByRole('button', { name: 'Tracking', exact: true }).boundingBox();
  assert.ok(readPrimary.y + readPrimary.height < 900 && trackingAction.y + trackingAction.height < 900, 'primary reading and tracking controls fit above the fold');
  const seriesBackdrop=page.locator('[data-ui="series-backdrop"]');
  await seriesBackdrop.locator('img[src^="blob:"]').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-ui="series-backdrop"]')?.getAttribute('data-artwork-provider')==='source');
  assert.equal(await seriesBackdrop.getAttribute('data-artwork-kind'),'cover');
  assert.ok(!seriesQueries.includes('Tsugi Original Fixture'),'a working source cover needs no title lookup');
  assert.equal(await page.locator('.yomi-series-hero [data-ui="landscape-artwork-controls"]').count(),0,'series does not rotate unrelated illustrations');
  assert.ok(seriesHero.height>=460,'the existing edition hero has the approved cinematic height');
  assert.ok(await page.getByRole('button',{name:'Download chapter Chapter 1',exact:true}).isVisible(),'the chapter download action is next to its existing bookmark');
  await capture('04-reading-details');
  await page.getByRole('button', { name: 'Bookmark chapter', exact: true }).first().click();
  await page.getByRole('button', { name: 'Remove bookmark', exact: true }).first().waitFor();
  await page.getByRole('checkbox', { name: 'Select chapter Chapter 1', exact: true }).check();
  await page.getByRole('button', { name: 'Mark read', exact: true }).click();
  await page.waitForFunction(() => window.__readerFixture.requests.some((a) => a.kind === 'chapter-flags' && a.read === true && a.ids.includes(11)));
  await page.getByRole('checkbox', { name: 'Select chapter Chapter 1', exact: true }).check();
  await page.getByRole('button', { name: 'Mark unread', exact: true }).click();
  await page.waitForFunction(() => window.__readerFixture.requests.some((a) => a.kind === 'chapter-flags' && a.read === false && a.ids.includes(11)));
  await page.getByRole('button', { name: 'Tracking', exact: true }).click();
  await page.getByRole('button', { name: 'Load tracking', exact: true }).click();
  await page.getByRole('button', { name: 'Search tracker', exact: true }).click();
  await page.getByRole('button', { name: /Original tracker match/ }).click();
  await page.getByRole('button', { name: 'Link selected series', exact: true }).click();
  await page.getByRole('button', { name: 'Sync completed chapters', exact: true }).click();
  await page.getByText(/Sync requested/).waitFor();
  const automaticLinks = page.locator('[data-ui="automatic-manga-tracking"]');
  assert.equal(await page.evaluate(() => window.__readerFixture.requests.some(a => a.kind === 'auto-tracker-bind')), false);
  await automaticLinks.getByRole('button', { name: 'Load automatic tracking', exact: true }).click();
  await automaticLinks.getByRole('button', { name: 'Link for automatic updates', exact: true }).click();
  await automaticLinks.getByText(/Remote manga ID 44/).waitFor();
  assert.ok(await page.evaluate(() => window.__readerFixture.requests.some(a => a.kind === 'auto-tracker-bind' && a.id === 1 && a.recordId === 91 && a.mangaId === 1)));
  await page.evaluate(() => Object.assign(window.__readerFixture.autoLinks[0], { pendingChapter: 2, blocked: true, error: 'tracker-auth' }));
  await automaticLinks.getByRole('button', { name: 'Refresh automatic links', exact: true }).click();
  await automaticLinks.getByText(/Pending chapter 2/).waitFor();
  await automaticLinks.getByText('Authorization expired or was refused.', { exact: true }).waitFor();
  await capture('04-reader-automatic-link');
  await automaticLinks.getByRole('button', { name: 'Remove automatic link', exact: true }).click();
  await automaticLinks.getByRole('button', { name: 'Link for automatic updates', exact: true }).waitFor();
  assert.ok(await page.evaluate(() => window.__readerFixture.trackRecord?.id === 91), 'automatic unlink preserves manual match');
  await page.getByRole('button', { name: 'Unlink', exact: true }).click();
  await page.getByRole('button', { name: 'Search tracker', exact: true }).waitFor();
  await page.getByRole('button', { name: /Start or resume reading/ }).click();
  const reader = page.locator('.tsugi-chapter-reader');
  await reader.waitFor();
  assert.equal(await reader.getAttribute('data-mode'), 'scroll');
  await page.waitForFunction(() => [...document.querySelectorAll('.tsugi-chapter-page img')].filter((img) => img.complete && img.naturalWidth > 0).length >= 2);
  await capture('05-reader');
  await page.locator('.tsugi-chapter-viewport').evaluate((root) => {
    const target = root.querySelector('[data-reader-page="1"]');
    root.scrollTop += target.getBoundingClientRect().top - root.getBoundingClientRect().top;
  });
  await page.waitForFunction(() => window.__readerFixture.progress.some((p) => p.chapterId === 11 && p.index === 1 && !p.finished));
  await reader.getByRole('button', { name: 'Reader settings', exact: true }).click();
  await reader.getByRole('button', { name: /Spread Two pages/ }).click();
  assert.equal(await reader.getAttribute('data-mode'), 'spread');
  await reader.getByRole('button', { name: 'Appearance', exact: true }).click();
  await reader.getByRole('button', { name: 'Graphite', exact: true }).click();
  assert.equal(await reader.getAttribute('data-background'), 'graphite');
  await reader.getByRole('checkbox', { name: 'Reading cat', exact: true }).check();
  await reader.getByRole('button',{name:'Controls',exact:true}).click();
  const chapterBinding=reader.getByRole('combobox',{name:'Next chapter',exact:true});
  assert.equal(await chapterBinding.inputValue(),'Shift+ArrowRight');
  assert.equal(await chapterBinding.locator('option[value="ArrowLeft"]').count(),0,'occupied page binding is not selectable');
  assert.equal(await chapterBinding.locator('option[value="N"]').count(),1,'unused chapter binding is selectable');
  await chapterBinding.selectOption('N');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-reader-shortcuts-v1')).nextChapter),'N');
  await reader.getByRole('button', { name: 'Close settings', exact: true }).click();
  const readingCat=reader.locator('[data-ui="reading-mascot"] svg');
  await readingCat.waitFor();
  assert.equal(await readingCat.getAttribute('data-cat'),'reader');
  assert.equal(await readingCat.locator('.book').count(),1);
  assert.equal(await readingCat.locator('.music-notes').getAttribute('opacity'),'0');
  await capture('05a-reading-cat');
  await assertReadingCatFits(readingCat);
  const readingViewport=page.viewportSize();
  await page.setViewportSize({width:1150,height:260});
  await assertReadingCatFits(readingCat);
  await capture('05b-short-reading-cat');
  await page.setViewportSize({width:440,height:800});
  await readingCat.waitFor({state:'hidden'});
  await page.setViewportSize(readingViewport);
  await readingCat.waitFor();
  const firstReaderSession = await page.evaluate(() => window.__readerFixture.activeChapter.session);
  assert.equal(await reader.getByRole('button', {name:'Next chapter',exact:true}).getAttribute('aria-keyshortcuts'),'N');
  await page.keyboard.press('Home');
  await page.waitForFunction(()=>document.querySelector('.tsugi-chapter-page')?.getAttribute('data-reader-page')==='0');
  await page.keyboard.press('c');
  const chapterSearch=reader.getByRole('textbox',{name:'Find a chapter',exact:true});
  await chapterSearch.waitFor();
  const picker=reader.getByRole('complementary',{name:'Chapter list',exact:true});
  await picker.locator('[aria-current="page"]').waitFor();
  assert.match(await picker.locator('[aria-current="page"]').innerText(),/Chapter 1/);
  await chapterSearch.focus();
  await page.keyboard.press('n');
  assert.equal(await page.evaluate(()=>window.__readerFixture.activeChapter.session),firstReaderSession,'chapter search owns keyboard input');
  await page.keyboard.press('Escape');
  await chapterSearch.waitFor({state:'hidden'});
  await reader.getByRole('button',{name:'Next chapter',exact:true}).focus();
  // RN5: jumping to a final spread offers an explicit skip, not completion.
  await page.keyboard.press('End');
  await page.waitForFunction(()=>document.querySelector('.tsugi-chapter-page')?.getAttribute('data-reader-page')==='2');
  await reader.getByRole('button',{name:'Next page',exact:true}).click();
  const boundary=reader.getByRole('complementary',{name:'Chapter boundary',exact:true});
  await boundary.waitFor();
  assert.match(await boundary.innerText(),/Chapter 2/);
  assert.equal(await page.evaluate(()=>window.__readerFixture.activeChapter.session),firstReaderSession);
  assert.equal(await page.evaluate(()=>window.__readerFixture.progress.some(a=>a.chapterId===11&&a.finished)),false,'end jump never marks the chapter read');
  await boundary.getByRole('button',{name:'Cancel',exact:true}).click();
  await boundary.waitFor({state:'hidden'});
  await reader.getByRole('button',{name:'Next chapter',exact:true}).focus();
  // RN3: a remapped chronological chapter shortcut uses the same native transition.
  await page.keyboard.press('n');
  await page.waitForFunction(() => window.__readerFixture.requests.some((a) => a.kind === 'chapter' && a.id === 12));
  await page.waitForFunction(() => document.querySelector('.tsugi-chapter-toolbar h2')?.textContent === 'Tsugi Original Fixture' && document.querySelector('.tsugi-chapter-toolbar p')?.textContent?.includes('Chapter 2'));
  assert.equal(await page.locator('.tsugi-chapter-reader').getAttribute('data-mode'), 'spread');
  const secondReaderSession = await page.evaluate(() => window.__readerFixture.activeChapter.session);
  assert.notEqual(firstReaderSession, secondReaderSession);
  await reader.getByRole('button',{name:'Reader settings',exact:true}).click();
  await reader.getByRole('button',{name:'Controls',exact:true}).click();
  assert.equal(await reader.getByRole('combobox',{name:'Next chapter',exact:true}).inputValue(),'N');
  await reader.getByRole('button',{name:'Reset keyboard shortcuts',exact:true}).click();
  await reader.getByRole('button',{name:'Close settings',exact:true}).click();
  assert.equal(await reader.getByRole('button',{name:'Next chapter',exact:true}).getAttribute('aria-keyshortcuts'),'Shift+ArrowRight');
  assert.ok(await page.evaluate(session => {
    const rows = window.__readerFixture.requests;
    const release = rows.findIndex(a => a.kind === 'close-chapter' && a.session === session);
    const next = rows.findIndex(a => a.kind === 'chapter' && a.id === 12);
    return release >= 0 && release < next;
  }, firstReaderSession), 'chapter switching releases the previous native capability before opening the next');
  await page.evaluate(session => window.aiostreamsApp.send({ type: 'read-request', request: 'stale-close-probe', action: { kind: 'close-chapter', chapterId: 11, session } }), firstReaderSession);
  assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.session), secondReaderSession, 'a delayed old release retains the current chapter');
  // A confirmed backward boundary must survive a failed native release,
  // then open the exact adjacent chapter once the user retries.
  await reader.getByRole('button',{name:'Previous page',exact:true}).focus();
  await page.keyboard.press('Home');
  await page.waitForFunction(()=>document.querySelector('.tsugi-chapter-page')?.getAttribute('data-reader-page')==='0');
  await reader.getByRole('button',{name:'Previous page',exact:true}).click();
  await boundary.waitFor();
  assert.match(await boundary.innerText(),/Chapter 1/);
  const beforeBoundary=await page.evaluate(()=>window.__readerFixture.requests.filter(a=>a.kind==='chapter').length);
  await page.evaluate(()=>{window.__readerFixture.failCloseOnce=true;});
  await boundary.getByRole('button',{name:'Open chapter',exact:true}).click();
  await reader.getByRole('alert').filter({hasText:'Fixture close busy'}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.activeChapter.session),secondReaderSession);
  assert.equal(await page.evaluate(()=>window.__readerFixture.requests.filter(a=>a.kind==='chapter').length),beforeBoundary,'failed release does not open the adjacent chapter');
  await boundary.getByRole('button',{name:'Open chapter',exact:true}).click();
  await page.waitForFunction(()=>window.__readerFixture.activeChapter?.id===11 && document.querySelector('.tsugi-chapter-toolbar p')?.textContent?.includes('Chapter 1'));
  const returnSession=await page.evaluate(()=>window.__readerFixture.activeChapter.session);
  assert.notEqual(returnSession,firstReaderSession);
  assert.notEqual(returnSession,secondReaderSession);
  assert.equal(await page.evaluate(()=>window.__readerFixture.requests.filter(a=>a.kind==='chapter').length),beforeBoundary+1);
  assert.equal(await page.evaluate(session=>window.__readerFixture.progress.some(a=>a.session===session&&a.finished),secondReaderSession),false,'backward boundary is not completion');
  await reader.getByRole('button',{name:'Next chapter',exact:true}).click();
  await page.waitForFunction(()=>window.__readerFixture.activeChapter?.id===12 && document.querySelector('.tsugi-chapter-toolbar p')?.textContent?.includes('Chapter 2'));
  const finalReaderSession=await page.evaluate(()=>window.__readerFixture.activeChapter.session);
  assert.notEqual(finalReaderSession,secondReaderSession);
  console.log('PASS: confirmed chapter boundary retries native release without completing or opening early.');
  // A real local WAV exercises the HTML audio element, not just a policy
  // function or synthetic native status. Keep it playing through the Read
  // transition, then verify the video environment stops competing audio.
  await page.evaluate(() => { window.__readerFixture.failCloseOnce = true; });
  await reader.getByRole('button', { name: 'Chapters', exact: true }).click();
  await reader.getByRole('alert').filter({ hasText: 'Fixture close busy' }).waitFor();
  assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.session), finalReaderSession, 'failed release keeps the reader open for retry');
  await reader.getByRole('button', { name: 'Chapters', exact: true }).click();
  await reader.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter), null);
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-reader-chapter-id')==='12');
  console.log('PASS: Reader close and chapter switch release the exact native session; failed and stale releases preserve active chapters.');
  await readMedia.getByRole('button', { name: 'Music', exact: true }).click();
  const music = page.locator('[data-page="music"]');
  await music.waitFor({ state: 'visible' });
  await page.setViewportSize({ width: 2560, height: 1440 });
  const musicSidebar = music.locator('[data-ui="tsugi-desktop-rail"]');
  assert.equal((await railGeometry(musicSidebar)).width,readRailGeometry.width,'Music inherits the expanded rail after Reader changes the shared preference');
  await assertReferenceWordmark(musicSidebar);
  const musicRailGeometry = await railGeometry(music.locator('[data-ui="tsugi-desktop-rail"]'));
  assert.equal(musicRailGeometry.width,readRailGeometry.width,'Music and Reader share the labelled desktop rail width');
  assert.equal(musicRailGeometry.top,readRailGeometry.top,'Music retains the shared top edge');
  assert.equal(musicRailGeometry.font,readRailGeometry.font,'Music retains shared Onest typography');
  assert.equal(musicRailGeometry.border,'0px','Music uses colour instead of a sidebar hairline');
  assert.ok(musicRailGeometry.controls.length===4&&musicRailGeometry.controls.every(([x,width,height],i,controls)=>x>=0&&x+width<=musicRailGeometry.width&&width>0&&Math.abs(width-controls[0][1])<=1&&Math.abs(height-34)<=1&&(i===0||x>=controls[i-1][0]+controls[i-1][1])),'Music uses four equal, non-overlapping shared media controls: '+JSON.stringify(musicRailGeometry.controls));
  assert.deepEqual(musicRailGeometry.controls,readRailGeometry.controls,'Music and Reader share the same desktop media-switcher geometry');
  const musicSettings = music.getByRole('dialog', { name: 'Music sources' });
  if (!(await musicSettings.isVisible())) await music.getByRole('button', { name: 'Music sources', exact: true }).click();
  await musicSettings.waitFor();
  const drawer = await musicSettings.boundingBox();
  const backdrop = await music.locator('.tsugi-source-backdrop').boundingBox();
  // Measure the fixed-position containing block independently of the drawer.
  // Chromium can report the nominal clientWidth despite a reserved scrollbar.
  const fixedViewport = await page.evaluate(() => {
    const probe = document.createElement('div');
    Object.assign(probe.style, { position: 'fixed', inset: '0', visibility: 'hidden', pointerEvents: 'none' });
    document.body.appendChild(probe);
    const { x, y, width, height, right } = probe.getBoundingClientRect();
    probe.remove();
    return { x, y, width, height, right, nominal: window.innerWidth };
  });
  const geometry = JSON.stringify({ drawer, backdrop, fixedViewport });
  assert.ok(fixedViewport.nominal - fixedViewport.right >= -1 && fixedViewport.nominal - fixedViewport.right <= 9, 'fixed viewport excludes at most the 8px scrollbar: ' + geometry);
  assert.ok(Math.abs(drawer.x + drawer.width - fixedViewport.right) < 2, 'music sources drawer is flush to the fixed viewport edge: ' + geometry);
  assert.ok(['x', 'y', 'width', 'height'].every(key => Math.abs(backdrop[key] - fixedViewport[key]) < 2), 'music sources backdrop covers the fixed viewport: ' + geometry);
  assert.ok((await music.locator('.tsugi-music-workspace').boundingBox()).width > 2200, 'wide desktop music workspace uses the canvas beside the labelled sidebar');
  await musicSettings.getByRole('button', { name: 'Addon store', exact: true }).click();
  await musicSettings.getByRole('heading', { name: 'Eclipse community addon store', exact: true }).waitFor();
  const sourceTabs = await musicSettings.locator('.tsugi-source-tabs > button').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor));
  assert.ok(sourceTabs.length === 4 && sourceTabs.every(color => ['transparent', 'rgba(0, 0, 0, 0)'].includes(color)), 'Music source categories are unboxed');
  const storeSurfaces = await musicSettings.locator('.tsugi-source-addon').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor));
  assert.ok(storeSurfaces.length > 0 && storeSurfaces.every(color => ['transparent', 'rgba(0, 0, 0, 0)'].includes(color)), 'addon store metadata has no decorative cards');
  await capture('10-addon-store');
  await musicSettings.getByRole('button', { name: /Installed sources/ }).click();
  await musicSettings.getByRole('heading', { name: 'Connect a music source', exact: true }).waitFor();
  const connectButton = musicSettings.getByRole('button', { name: 'Connect', exact: true });
  const connectPadding = await connectButton.evaluate(node => ({left:parseFloat(getComputedStyle(node).paddingLeft),right:parseFloat(getComputedStyle(node).paddingRight)}));
  assert.ok(connectPadding.left >= 16 && connectPadding.right >= 16, 'source Connect button leaves space around label');
  await capture('10-wide-music-sources');
  await page.setViewportSize({ width: 1440, height: 900 });
  if (await musicSettings.isVisible()) await musicSettings.getByRole('button', { name: 'Close', exact: true }).click();
  await music.getByRole('button', { name: 'Library', exact: true }).click();
  await music.getByRole('heading',{name:'Collection overview',exact:true}).waitFor();
  const libraryShell = music.locator('.tsugi-library-shell');
  await music.locator('.tsugi-hub-inspector').getByRole('heading',{name:'Your music sources',exact:true}).waitFor();
  const libraryLayout = await libraryShell.evaluate(node => {
    const main = node.querySelector('.tsugi-library-main');
    const management = node.querySelector('.tsugi-library-sidebar');
    const inspector = node.querySelector('.tsugi-hub-inspector');
    return { columns:getComputedStyle(node).gridTemplateColumns.split(' ').length,
      mainBottom:main.getBoundingClientRect().bottom, managementTop:management.getBoundingClientRect().top,
      managementBottom:management.getBoundingClientRect().bottom, inspectorTop:inspector.getBoundingClientRect().top,
      managementBackground:getComputedStyle(management).backgroundColor };
  });
  assert.equal(libraryLayout.columns,1,'approved Music library uses one content column');
  assert.ok(libraryLayout.mainBottom <= libraryLayout.managementTop + 1 && libraryLayout.managementBottom <= libraryLayout.inspectorTop + 1,'collection content precedes playlist/folder management and source metadata: '+JSON.stringify(libraryLayout));
  assert.ok(['transparent','rgba(0, 0, 0, 0)'].includes(libraryLayout.managementBackground),'playlist management is unframed');
  assert.ok(await libraryShell.locator('.tsugi-hub-inspector').evaluate(node=>{const s=getComputedStyle(node);return s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.borderRadius==='0px'&&s.boxShadow==='none';}),'Library source information is unframed');
  assert.equal(await music.locator('.tsugi-atmosphere[data-placement="library"]').count(),0);
  const libraryNavFits = await music.locator('.tsugi-library-sidebar').evaluate(sidebar => {
    const edge = sidebar.getBoundingClientRect();
    return Array.from(sidebar.querySelectorAll('.tsugi-library-nav')).every(button => {
      const rect = button.getBoundingClientRect();
      return rect.left >= edge.left - 1 && rect.right <= edge.right + 1;
    });
  });
  assert.ok(libraryNavFits, 'collection navigation stays inside its sidebar');
  await capture('06-music-library-overview');
  const libraryRail = music.getByRole('navigation',{name:'Music sections'});
  for (const [label,view] of [['Songs','songs'],['Albums','albums'],['Artists','artists']]) {
    const link = libraryRail.getByRole('button',{name:label,exact:true});
    await link.click();
    await libraryShell.locator(`.tsugi-library-main[data-library-view="${view}"]`).waitFor();
    assert.equal(await link.getAttribute('aria-current'),'page','rail collection navigation reflects the active view');
  }
  await libraryRail.getByRole('button',{name:'Library',exact:true}).click();
  await libraryShell.locator('.tsugi-library-main[data-library-view="overview"]').waitFor();
  const librarySourceFilter=music.getByRole('combobox',{name:'Filter music source',exact:true});
  assert.equal(await librarySourceFilter.count(),0,'Library Overview has no duplicate track filter');
  await libraryRail.getByRole('button',{name:'Songs',exact:true}).click();
  await libraryShell.locator('.tsugi-library-main[data-library-view="songs"]').waitFor();
  await librarySourceFilter.click();
  await page.getByRole('listbox').getByRole('option',{name:'Local',exact:true}).click();
  assert.equal(await librarySourceFilter.textContent(),'Local','Songs keeps the selected source');
  assert.equal(await libraryRail.getByRole('button',{name:'Songs',exact:true}).getAttribute('aria-current'),'page','applying a source filter keeps Songs selected in the rail');
  await libraryRail.getByRole('button',{name:'Library',exact:true}).click();
  await libraryShell.locator('.tsugi-library-main[data-library-view="overview"]').waitFor();
  await music.getByRole('navigation',{name:'Music collection'}).getByRole('button',{name:/Local music/}).click();
  await music.getByRole('heading',{name:'Add your music',exact:true}).waitFor();
  assert.equal(await music.getByRole('textbox',{name:'Find tracks',exact:true}).count(),0,'empty local library only shows actions that can be used');
  await music.getByRole('button',{name:'Open files',exact:true}).waitFor();
  const musicLibraryGlyph = await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Library', exact: true }).locator('svg path').first().getAttribute('d');
  const readerGlyph = await music.getByRole('button', { name: 'Read', exact: true }).locator('svg path').first().getAttribute('d');
  assert.notEqual(musicLibraryGlyph, readerGlyph, 'music library and reading category use distinct glyphs');
  await capture('06-music-library-empty');
  const sampleRate = 8000, samples = sampleRate * 45;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(1000 * Math.sin(2 * Math.PI * 220 * i / sampleRate)), 44 + i * 2);
  await music.locator('input[aria-label="Open local audio"]').setInputFiles({ name: 'Tsugi audio fixture.wav', mimeType: 'audio/wav', buffer: wav });
  await music.getByRole('textbox', { name: 'Find tracks', exact: true }).fill('not a match');
  await music.getByText('No matching tracks', { exact: true }).waitFor();
  await music.getByRole('textbox', { name: 'Find tracks', exact: true }).fill('Tsugi audio fixture');
  await music.getByRole('button', { name: /Tsugi audio fixture/ }).click();
  await page.waitForFunction(() => { const audio = document.querySelector('[data-ui="tsugi-audio-engine"]'); return audio && !audio.paused && audio.currentTime > 0.1; });
  assert.equal(await music.getByRole('heading', { name: 'Library', exact: true }).count(), 1);
  assert.equal(await music.getByRole('navigation', { name: 'Music sections', exact: true }).count(), 1);
  const trackColumnOffsets = await music.locator('.tsugi-music-hub').evaluate(hub => {
    const header = hub.querySelector('.tsugi-hub-columns');
    const row = hub.querySelector('.tsugi-collection-play');
    const columns = ['.tsugi-hub-track-number', '.tsugi-collection-title', '.tsugi-collection-album',
      '.tsugi-hub-source', '.tsugi-track-duration'];
    return columns.map((selector, index) => {
      // The full-row play button overlays the grid and is not one of its columns.
      const cell = row.querySelector(':scope > ' + selector);
      const heading = header.children[index];
      if (!cell || !heading) throw new Error('Missing Library track column: ' + selector);
      return Math.abs(heading.getBoundingClientRect().left - cell.getBoundingClientRect().left);
    });
  });
  assert.ok(trackColumnOffsets.every(offset => offset < 3), 'track headers align with their cells: ' + trackColumnOffsets.join(','));
  await capture('06-music-library');
  const timeBefore = await page.locator('[data-ui="tsugi-audio-engine"]').evaluate((audio) => audio.currentTime);
  await music.getByRole('button', { name: 'Read', exact: true }).click();
  await rail.waitFor();
  await page.waitForFunction((before) => { const audio = document.querySelector('[data-ui="tsugi-audio-engine"]'); return audio && !audio.paused && audio.currentTime > before + 0.2; }, timeBefore);
  const dock = page.locator('[data-ui="reading-music-controls"]');
  await dock.getByRole('button',{name:'Minimize music controls',exact:true}).click();
  assert.equal(await dock.getAttribute('data-mode'),'minimized');
  assert.equal(await dock.getByRole('button',{name:'Next track',exact:true}).count(),0);
  assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').evaluate(audio=>audio.paused),false);
  await dock.getByRole('button',{name:'Restore music controls',exact:true}).click();
  assert.equal(await dock.getAttribute('data-mode'),'full');
  await dock.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused === true);
  await dock.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused === false);
  await page.getByRole('button', { name: /Start or resume reading/ }).click();
  await reader.waitFor({ state: 'visible' });
  await page.waitForFunction(() => [...document.querySelectorAll('.tsugi-chapter-page img')].some((img) => img.complete && img.naturalWidth > 0));
  const inside = await page.locator('[data-ui="tsugi-audio-engine"]').evaluate((audio) => audio.currentTime);
  await page.waitForFunction((before) => { const audio = document.querySelector('[data-ui="tsugi-audio-engine"]'); return audio && !audio.paused && audio.currentTime > before + 0.2; }, inside);
  await page.waitForFunction(()=>document.querySelector('[data-ui="reading-mascot"] svg')?.dataset.cat==='both');
  assert.equal(await readingCat.locator('.music-notes').getAttribute('opacity'),'1');
  await reader.getByRole('button', { name: 'Focus mode', exact: true }).click();
  await readingCat.waitFor({state:'hidden'});
  await page.mouse.move(700, 400);
  await dock.waitFor({ state: 'hidden' });
  await page.keyboard.press('f');
  await dock.waitFor({ state: 'visible' });
  await dock.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused === true);
  await readingCat.waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-ui="reading-mascot"] svg')?.dataset.cat==='reader');
  assert.equal(await readingCat.locator('.music-notes').getAttribute('opacity'),'0');
  await dock.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForFunction(()=>document.querySelector('[data-ui="reading-mascot"] svg')?.dataset.cat==='both');
  // The earlier boundary test intentionally saves a final-spread position.
  // Resume may therefore start at the edge; establish a real page-turn precondition
  // rather than expecting the mascot to turn a page on a chapter-boundary request.
  await reader.getByRole('button',{name:'Previous page',exact:true}).focus();
  await page.keyboard.press('Home');
  await page.waitForFunction(()=>{
    const pages=[...document.querySelectorAll('.tsugi-chapter-page')];
    return pages.length===2 && pages[0].getAttribute('data-reader-page')==='0' &&
      pages.every(page=>{const img=page.querySelector('img');return img?.complete&&img.naturalWidth>0;});
  });
  await page.waitForFunction(()=>!document.querySelector('[data-ui="reading-mascot"] svg')?.classList.contains('turn'));
  const actualPageTurn=page.waitForFunction(()=>document.querySelector('[data-ui="reading-mascot"] svg')?.classList.contains('turn') &&
    document.querySelector('.tsugi-chapter-page')?.getAttribute('data-reader-page')==='2');
  await reader.getByRole('button', { name: 'Next page', exact: true }).click();
  await actualPageTurn;
  const chapterBefore = await reader.locator('.tsugi-chapter-toolbar p').first().textContent();
  const visiblePages = await reader.locator('.tsugi-chapter-page').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-reader-page')));
  const retainedReaderSession = await page.evaluate(() => window.__readerFixture.activeChapter.session);
  await dock.getByRole('button',{name:'Close music controls',exact:true}).click();
  await dock.waitFor({state:'hidden'});
  assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').evaluate(audio=>audio.paused),false,'closing controls leaves playback running');
  await reader.getByRole('button', { name: 'Music', exact: true }).click();
  await music.waitFor({ state: 'visible' });
  await reader.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.session), retainedReaderSession, 'Music keeps the hidden Reader capability in use');
  await music.getByRole('button', { name: 'Read', exact: true }).click();
  await reader.waitFor({ state: 'visible' });
  assert.equal(await reader.locator('.tsugi-chapter-toolbar p').first().textContent(), chapterBefore);
  assert.deepEqual(await reader.locator('.tsugi-chapter-page').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-reader-page'))), visiblePages);
  assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').evaluate(audio => audio.paused), false);
  assert.equal(await reader.getByRole('button', { name: 'Chapters', exact: true }).isEnabled(), true);
  await dock.waitFor({state:'visible'});
  assert.equal(await dock.getAttribute('data-mode'),'full','returning from Music restores dismissed controls');
  await capture('07-reading-with-music');
  await reader.getByRole('button', { name: 'Chapters', exact: true }).click();
  await readMedia.getByRole('button', { name: 'Movies & TV', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused === true);
  console.log('PASS: real local WAV playback continues in a chapter, focus mode and Music round trip; video entry pauses music.');
  // Exercise the real frontend native audio protocol with synthetic metadata
  // and a fake native transport. Never contact YouTube or resolve a real URL.
  await entryDestinations.getByRole('button', { name: 'Music', exact: true }).click();
  await music.waitFor({ state: 'visible' });
  await music.getByRole('button', { name: 'Music sources', exact: true }).click();
  await musicSettings.getByRole('button', { name: 'Connect YouTube Music', exact: true }).click();
  await music.getByRole('button', { name: 'Discover', exact: true }).click();
  const featuredMusic = music.getByRole('region', { name: 'Featured music', exact: true });
  await featuredMusic.getByRole('heading', { name: /Tsugi audio fixture/ }).waitFor();
  assert.equal(await featuredMusic.getAttribute('data-spotlight'), 'playing', 'returning from Watch keeps Now Playing in the redesigned hero');
  assert.equal(await featuredMusic.getAttribute('data-playback-paused'), 'true', 'the local track remains paused after returning from Watch');
  const beforeBrowseAudio = await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request');
  await featuredMusic.getByRole('button', { name: 'Feature Native fixture track', exact: true }).click();
  await featuredMusic.getByRole('heading', { name: 'Native fixture track', exact: true }).waitFor();
  assert.equal(await featuredMusic.getAttribute('data-spotlight'), 'editorial');
  assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request'), beforeBrowseAudio, 'switching to a catalogue feature does not reload the local track');
  assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').evaluate(audio => audio.paused), true);
  await music.locator('img.oto-discover-banner-img').waitFor();
  assert.equal(await music.locator('[data-ui="landscape-decoration"],[data-ui="landscape-artwork-controls"]').count(),0,'Music does not use anime decoration or its controls');
  assert.equal(await music.locator('.oto-discover-editorial .oto-discover-banner-img').count(),1,'Music projects the original provider cover into the featured hero');
  assert.equal(await featuredMusic.getByRole('heading', { level: 2 }).count(), 1,'Discover has one visible editorial headline');
  const discoveryShelf=music.locator('.tsugi-catalog-lane').filter({ hasText: 'Fixture recommendations' }).filter({hasText:'Native fixture track'});
  await discoveryShelf.waitFor();
  const discoveryFontRoles = [
    [discoveryShelf.getByRole('heading',{name:'Fixture recommendations',exact:true}),650,'Outfit'],
  ];
  const discoveryFontSession=await page.context().newCDPSession(page);
  try {
    await discoveryFontSession.send('DOM.enable');
    await discoveryFontSession.send('CSS.enable');
    const {root}=await discoveryFontSession.send('DOM.getDocument');
    for(const [heading,weight,face] of discoveryFontRoles){
      const identity=await heading.evaluate(async (node,expectedWeight)=>{
        await document.fonts.load(`${expectedWeight} 32px "Outfit"`,node.textContent);
        await document.fonts.ready;
        const style=getComputedStyle(node),parts=[];
        for(let element=node;element.parentElement;element=element.parentElement){
          parts.unshift(`${element.localName}:nth-child(${[...element.parentElement.children].indexOf(element)+1})`);
        }
        return {selector:['html',...parts].join(' > '),family:style.fontFamily,weight:Number(style.fontWeight),stretch:style.fontStretch,overflow:node.scrollWidth>node.clientWidth+1};
      },weight);
      assert.ok(identity.family.includes('Outfit')&&identity.weight===weight&&identity.stretch==='100%'&&!identity.overflow,'Discover reference typography and containment: '+JSON.stringify(identity));
      const {nodeId}=await discoveryFontSession.send('DOM.querySelector',{nodeId:root.nodeId,selector:identity.selector});
      const {fonts}=await discoveryFontSession.send('CSS.getPlatformFontsForNode',{nodeId});
      assert.ok(fonts.some(font=>font.isCustomFont&&font.postScriptName.startsWith(face)&&font.glyphCount>0),'Discover must paint '+face+', not a system fallback: '+JSON.stringify(fonts));
    }
  } finally {await discoveryFontSession.detach();}
  const feature=music.getByRole('region',{name:'Featured music',exact:true});
  assert.equal(await music.locator('.oto-page-note,.oto-feature-japanese').count(),0,'no decorative slogans');
  const beforeSpotlight=await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request');
  await feature.getByRole('button',{name:'Feature Fixture playlist',exact:true}).click();
  await feature.getByRole('heading',{name:'Fixture playlist',exact:true}).waitFor();
  assert.equal(await feature.getByRole('button',{name:'Feature Fixture playlist',exact:true}).getAttribute('aria-pressed'),'true');
  await feature.getByRole('button',{name:'Feature Native fixture track',exact:true}).click();
  await feature.getByRole('heading',{name:'Native fixture track',exact:true}).waitFor();
  assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request'),beforeSpotlight,'browsing featured sleeves does not start playback');
  for(const [width,height,shot] of [[2560,1440,'09-music-discover-wide'],[1440,900,'09-music-discover'],[1024,600,'09-music-discover-short'],[440,900,'09-music-discover-narrow']]){
    await page.setViewportSize({width,height});
    const geometry=await feature.evaluate(node=>{
      const r=node.getBoundingClientRect(),art=node.querySelector('.oto-discover-hero-art').getBoundingClientRect(),copy=node.querySelector('.oto-discover-hero-copy').getBoundingClientRect();
      return {minHeight:r.height>=330,artWidth:art.width>=r.width-1,copy:copy.left>=r.left-1&&copy.right<=r.right+1&&copy.bottom<=r.bottom,
        controls:[...node.querySelectorAll('button')].every(el=>{const box=el.getBoundingClientRect();return box.left>=r.left-1&&box.right<=r.right+1&&box.bottom<=r.bottom+1;})};
    });
    assert.ok(geometry.minHeight&&geometry.artWidth&&geometry.copy&&geometry.controls,shot+': cinematic composition fits the actual workspace '+JSON.stringify(geometry));
    if(width===2560)assert.ok((await music.locator('.tsugi-music-workspace').boundingBox()).width > 2200);
    await capture(shot);
  }
  await page.setViewportSize({width:1440,height:900});
  await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true }).click();
  await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
  await music.getByRole('button', { name: 'Search', exact: true }).last().click();
  await music.getByRole('button', { name: /Fixture playlist/ }).click();
  const detail = page.getByRole('region', { name: 'Music collection', exact: true });
  await detail.getByRole('heading', { name: 'Fixture playlist', exact: true }).waitFor();
  await detail.getByRole('button', { name: 'Play all', exact: true }).waitFor();
  assert.equal(await detail.locator('.tsugi-atmosphere').count(),0);
  const trackBounds = await detail.getByRole('region', { name: 'Collection tracks' }).boundingBox();
  assert.ok(trackBounds.width>1000&&trackBounds.width<=1440,'collection tracks use the available wide canvas');
  assert.equal(await detail.locator('.tsugi-hub-collection').evaluate(node=>getComputedStyle(node).display),'block');
  const collectionInfo = detail.locator('.oto-reference-collection-info');
  assert.equal(await collectionInfo.evaluate(node => node.open), false, 'source and collection information is collapsed by default');
  await collectionInfo.locator('summary').click();
  assert.ok(await collectionInfo.locator('.tsugi-hub-inspector').evaluate(node=>{const s=getComputedStyle(node);return s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.borderRadius==='0px'&&s.boxShadow==='none';}),'Collection source information is unframed');
  await collectionInfo.getByText('Current source',{exact:true}).waitFor();
  await collectionInfo.locator('summary').click();
  assert.equal(await collectionInfo.locator('.tsugi-hub-inspector').isVisible(), false, 'metadata does not occupy the listening workspace');
  assert.equal(await detail.locator('.tsugi-hub-remote-columns').getByText('Artist',{exact:true}).count(),1);
  const trackGrid=detail.locator('.tsugi-music-detail-track-grid');
  const assertTrackSeam = async () => {
    const gap = await trackGrid.evaluate(node => ({ header: node.previousElementSibling.getBoundingClientRect().bottom, row: node.firstElementChild.getBoundingClientRect().top }));
    assert.ok(Math.abs(gap.row-gap.header)<=1,'collection header and first row meet: '+JSON.stringify(gap));
  };
  await assertTrackSeam();
  assert.equal(await trackGrid.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length),1);
  await music.locator('.oto-mini-player').getByRole('button', { name: 'Expand player', exact: true }).click({ trial: true });
  const collectionBottom = await detail.boundingBox();
  const collectionPlayer = await music.locator('.oto-mini-player').boundingBox();
  assert.ok(collectionBottom.y + collectionBottom.height <= collectionPlayer.y + 1, 'collection keeps the live mini-player controls exposed');
  await page.setViewportSize({width:800,height:900});
  assert.equal(await trackGrid.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length),1);
  await assertTrackSeam();
  await music.locator('.oto-mini-player').getByRole('button', { name: 'Expand player', exact: true }).click({ trial: true });
  await page.setViewportSize({width:1440,height:900});
  await detail.getByRole('textbox',{name:'Find collection tracks'}).fill('Collection track 12');
  assert.equal(await detail.locator('.tsugi-music-detail-track').count(),1);
  await detail.getByRole('textbox',{name:'Find collection tracks'}).fill('');
  const saveCollection = detail.getByRole('button',{name:'Save collection to library',exact:true});
  await saveCollection.click();
  await detail.getByRole('button',{name:'Saved to library',exact:true}).waitFor();
  assert.equal(await detail.getByRole('button',{name:'Saved to library',exact:true}).isDisabled(),true);
  const saveRow = detail.locator('.tsugi-music-detail-track').first().getByRole('button',{name:'Save track to library',exact:true});
  await saveRow.click();
  assert.equal(await saveRow.getAttribute('aria-pressed'),'true');
  await saveRow.click();
  assert.equal(await saveRow.getAttribute('aria-pressed'),'false');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-independent-playlists-v1')||'[]').some(list=>list.name==='Fixture playlist'&&list.collection?.type==='playlist'&&list.tracks.length===12));
  await capture('11-music-collection-redesign');
  await detail.getByRole('button', { name: 'Back to music', exact: true }).click();
  await detail.waitFor({ state: 'detached' });
  const metadataCount = (operation, value) => page.evaluate(([op,v])=>window.__readerFixture.musicMetadataRequests.filter(m=>m.operation===op&&(v===undefined||m.value===v)).length,[operation,value]);
  const browseBefore = await metadataCount('browse','VLfixtureplaylist');
  await music.getByRole('button',{name:'Open saved collection: Fixture playlist',exact:true}).waitFor();
  await music.locator('.tsugi-music-search').locator('button.tsugi-search-collection').filter({hasText:'Fixture playlist'}).click();
  await detail.getByRole('button',{name:'Play all',exact:true}).waitFor();
  assert.equal(await metadataCount('browse','VLfixtureplaylist'),browseBefore,'reopened collection uses decoded session cache');
  await detail.getByRole('button',{name:'Refresh collection',exact:true}).click();
  await detail.getByRole('button',{name:'Play all',exact:true}).waitFor();
  assert.equal(await metadataCount('browse','VLfixtureplaylist'),browseBefore+1,'explicit collection refresh contacts provider once');
  await detail.getByRole('button',{name:'Back to music',exact:true}).click();
  await detail.waitFor({state:'detached'});
  const homeBefore=await metadataCount('home','');
  await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Discover',exact:true}).click();
  await music.locator('.tsugi-catalog-lane').filter({hasText:'Fixture recommendations'}).filter({hasText:'Native fixture track'}).waitFor();
  assert.equal(await metadataCount('home',''),homeBefore,'Discover reopens without another home request');
  await music.getByRole('button',{name:'Refresh music',exact:true}).click();
  await music.locator('.tsugi-catalog-lane').filter({hasText:'Fixture recommendations'}).filter({hasText:'Native fixture track'}).waitFor();
  assert.equal(await metadataCount('home',''),homeBefore+1,'explicit Discover refresh contacts provider once');
  await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Search',exact:true}).click();
  const searchBefore=await metadataCount('search','Native fixture track');
  await music.getByRole('button',{name:'Refresh results',exact:true}).click();
  await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).waitFor();
  assert.equal(await metadataCount('search','Native fixture track'),searchBefore+1,'explicit search refresh contacts provider once');
  const catalogueViewport=page.viewportSize();
  for(const width of [1440,720,440]){
    await page.setViewportSize({width,height:900});
    const layout=await music.locator('.tsugi-music-search').evaluate(node=>{
      const form=node.querySelector('.oto-catalog-search'),input=form.querySelector('input'),submit=form.querySelector('[type="submit"]'),refresh=form.querySelector('[type="button"]'),row=node.querySelector('.tsugi-search-track-line'),play=row.querySelector('[data-ui="music-track-row"]');
      const b=e=>e.getBoundingClientRect().toJSON(),controls=[...row.querySelectorAll(':scope > .tsugi-icon-action')].map(b);
      return {width:node.clientWidth,form:b(form),input:b(input),submit:b(submit),refresh:b(refresh),row:b(row),play:b(play),controls,overflow:node.scrollWidth>node.clientWidth+1||row.scrollWidth>row.clientWidth+1};
    });
    assert.ok(!layout.overflow&&layout.input.width>=84&&Math.abs(layout.input.y+layout.input.height/2-layout.submit.y-layout.submit.height/2)<=2&&layout.submit.height>=44&&layout.controls.every(b=>b.height>=40),'Search input and submit share an accessible baseline: '+JSON.stringify(layout));
    if(layout.width<=640)assert.ok(layout.refresh.top>=layout.submit.bottom-1,'secondary refresh action sits below compact search');
    if(layout.width<=440)assert.ok(layout.play.width>=layout.row.width-9&&layout.controls.every(b=>b.top>=layout.play.bottom-1),'narrow Search keeps track identity full width with tools below');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-search-commands-'+width+'.png'),animations:'disabled'});
  }
  if(catalogueViewport)await page.setViewportSize(catalogueViewport);
  console.log('PASS: decoded YouTube metadata cache skips repeated collection/home requests and explicit refresh bypasses cache.');
  const bulkSave=music.getByRole('button',{name:'Save all tracks',exact:true});
  await bulkSave.click();
  assert.equal(await bulkSave.isDisabled(),true);
  await music.getByRole('button',{name:'Save track to library',exact:true}).click();
  assert.equal(await bulkSave.isEnabled(),true);
  await music.getByRole('button',{name:'Send track to Vault',exact:true}).click();
  const selectedVaultQueue=vault.locator('[data-ui="tsugi-native-vault-queue"]');
  await selectedVaultQueue.getByRole('textbox',{name:'Download link',exact:true}).waitFor();
  assert.equal(await selectedVaultQueue.getByRole('textbox',{name:'Download link',exact:true}).inputValue(),'https://www.youtube.com/watch?v=abcdefghijk');
  const queueTrack=selectedVaultQueue.getByRole('button',{name:'Download',exact:true});
  assert.equal(await selectedVaultQueue.getByRole('checkbox',{name:/I have permission/}).count(),0,'no redundant local download permission checkbox');
  assert.equal(await page.evaluate(()=>window.__readerFixture.vaultRequests.length),0,'prefilling a track never submits a download');
  await page.evaluate(()=>{window.__readerFixture.vaultPersistenceError='write';});
  await queueTrack.click();
  await selectedVaultQueue.getByText('Native fixture track - abcdefghijk.m4a',{exact:true}).waitFor();
  const persistenceNotice=selectedVaultQueue.locator('[data-ui="vault-persistence-error"]');
  await persistenceNotice.waitFor();
  assert.equal(await queueTrack.isEnabled(),false,'unsaved queue refuses another submission');
  assert.equal(await selectedVaultQueue.getByRole('textbox',{name:'Download link',exact:true}).inputValue(),'https://www.youtube.com/watch?v=abcdefghijk','do not acknowledge an unsaved submission');
  await page.evaluate(()=>{delete window.__readerFixture.vaultPersistenceError;});
  await selectedVaultQueue.getByRole('button',{name:'Retry saving queue',exact:true}).click();
  await persistenceNotice.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-native-vault-queue"] input[type="url"]')?.value==='');
  assert.equal(await page.evaluate(()=>window.__readerFixture.vaultRequests.length),1,'persistence retry never submits another download');
  assert.equal(await page.evaluate(()=>window.__readerFixture.vaultRequests[0].jobs[0].files[0].url),'https://www.youtube.com/watch?v=abcdefghijk');
  await selectedVaultQueue.getByRole('button',{name:'Batch links',exact:true}).click();
  await selectedVaultQueue.getByLabel('Download links (one per line)').fill('https://example.org/first.epub\nhttps://example.org/second.mp3\nhttps://youtu.be/abcdefghijk');
  assert.equal(await selectedVaultQueue.getByRole('checkbox',{name:/I have permission/}).count(),0,'batch intake has no permission checkbox');
  await selectedVaultQueue.getByRole('button',{name:'Download batch',exact:true}).click();
  await selectedVaultQueue.getByText('second.mp3',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.vaultRequests[1].jobs.length),3);
  const discardRow=selectedVaultQueue.locator('[data-state="queued"].tsugi-vault-task').first();
  const discardId=await discardRow.getAttribute('data-vault-job-id');
  assert.ok(discardId);
  assert.equal(await selectedVaultQueue.getByRole('heading',{name:'Active downloads',exact:true}).count(),0,'queued transfers are not active');
  await discardRow.getByRole('button',{name:'Discard download',exact:true}).click();
  const discardDialog=page.getByRole('dialog',{name:'Discard download',exact:true});
  await discardDialog.getByRole('button',{name:'Keep download',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.__readerFixture.vaultRemoveRequests?.length??0),0,'cancel leaves files untouched');
  await discardRow.getByRole('button',{name:'Discard download',exact:true}).click();
  await discardDialog.getByRole('button',{name:'Discard files',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>window.__readerFixture.vaultRemoveRequests),[{type:'download-remove',id:discardId,files:true}]);
  await selectedVaultQueue.getByText('Transfer settings',{exact:true}).click();
  assert.ok(['transparent', 'rgba(0, 0, 0, 0)'].includes(await selectedVaultQueue.locator('.tsugi-vault-transfer-settings > summary').evaluate(node => getComputedStyle(node).backgroundColor)), 'transfer settings disclosure uses the same unboxed settings label treatment');
  for (const width of [1440,2560,1664,1024,800]) {
    await page.setViewportSize({width,height:900});
    const sizing=await selectedVaultQueue.locator('.tsugi-dashboard-panel').filter({has:page.getByText('Transfer settings',{exact:true})}).evaluate(panel=>{
      const rect=panel.getBoundingClientRect();
      const bounds=[...panel.querySelectorAll('select,button,.tsugi-dashboard-sparkline,.tsugi-vault-saved-path')].map(node=>{
        const box=node.getBoundingClientRect();
        return {left:box.left,right:box.right};
      });
      return {left:rect.left,right:rect.right,viewport:innerWidth,bounds,scroll:panel.scrollWidth,client:panel.clientWidth};
    });
    assert.ok(sizing.right<=sizing.viewport+1 && sizing.scroll<=sizing.client+1 && sizing.bounds.every(box=>box.left>=sizing.left-1&&box.right<=sizing.right+1), 'expanded Vault inspector fits at '+width+': '+JSON.stringify(sizing));
    const operationLabels=await selectedVaultQueue.locator('.tsugi-vault-queue-tools label,.tsugi-dashboard-service,.tsugi-dashboard-service small,.kura-bandwidth-caption').evaluateAll(nodes=>nodes.map(node=>({size:parseFloat(getComputedStyle(node).fontSize),overflow:node.scrollWidth>node.clientWidth+1,label:node.textContent})));
    assert.ok(operationLabels.length>=5&&operationLabels.every(label=>label.size>=12&&!label.overflow),'Vault operational labels remain readable and fit at '+width+': '+JSON.stringify(operationLabels));
    if(width===1664||width===1440) await capture('12-vault-expanded-transfer-settings'+(width===1440?'-1440':''));
  }
  await page.setViewportSize({width:1440,height:900});
  await selectedVaultQueue.getByLabel('Simultaneous local downloads').selectOption('4');
  await page.waitForFunction(()=>window.__readerFixture.vaultConcurrent===4);
  await selectedVaultQueue.getByLabel('Local transfer speed limit (MiB/s)').selectOption('2');
  await page.waitForFunction(()=>window.__readerFixture.vaultRate===2);
  await selectedVaultQueue.getByRole('button',{name:'Refresh local downloads',exact:true}).click();
  assert.equal(await selectedVaultQueue.getByLabel('Local transfer speed limit (MiB/s)').inputValue(),'2');
  await selectedVaultQueue.getByLabel('Local transfer speed limit (MiB/s)').selectOption('0');
  await page.waitForFunction(()=>window.__readerFixture.vaultRate===0);
  console.log('PASS: Vault accepts mixed independent batch jobs and configures shared native concurrency.');
  await selectedVaultQueue.getByText('Managed engine ready',{exact:true}).waitFor();
  await selectedVaultQueue.getByText('Transfer settings',{exact:true}).click();
  await selectedVaultQueue.getByRole('group',{name:'Download destination'}).getByRole('button',{name:/TorBox/}).click();
  const cloud=selectedVaultQueue.locator('[data-ui="tsugi-torbox"]');
  await cloud.getByLabel('TorBox API key').fill('fixture-key');
  await cloud.getByRole('button',{name:'Connect TorBox',exact:true}).click();
  await cloud.getByLabel('Cloud download URL').waitFor();
  assert.equal(await cloud.getByText('Fixture cloud archive.zip',{exact:true}).count(),0,'never render account inventory');
  assert.equal(await cloud.getByRole('table').count(),0);
  assert.equal(await page.evaluate(()=>window.__readerFixture.torboxOperations.includes('list')),false,'no automatic cloud inventory request');
  await capture('12-vault-torbox');
  await cloud.getByLabel('Cloud download URL').fill('https://example.org/fixture.zip');
  assert.equal(await cloud.getByRole('checkbox',{name:/I have permission/}).count(),0,'cloud intake has no redundant permission checkbox');
  await cloud.getByText('Only submit authorized links. Sending a link shares its URL with TorBox.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.torboxOperations.includes('submit')),false,'editing a cloud URL never submits it');
  await cloud.getByRole('button',{name:'Send to TorBox',exact:true}).click();
  await cloud.getByText('Sent to TorBox. Follow the transfer in your TorBox dashboard.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.torboxLink),'https://example.org/fixture.zip');
  assert.equal(await page.evaluate(()=>window.__readerFixture.torboxOperations.includes('list')),false);
  await cloud.getByText('Account',{exact:true}).click();
  await cloud.getByRole('button',{name:'Disconnect TorBox',exact:true}).click();
  await cloud.getByRole('button',{name:'Connect TorBox',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.torboxConnected),false);
  await selectedVaultQueue.getByRole('group',{name:'Download destination'}).getByRole('button',{name:/This PC/}).click();
  await selectedVaultQueue.getByRole('button',{name:/^All downloads/}).click();
  await selectedVaultQueue.getByText('second.mp3',{exact:true}).waitFor();
  await vault.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Music',exact:true}).click();
  await music.locator('[data-ui="music-track-row"]').filter({ hasText: 'Native fixture track' }).click();
  await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(m => m.type === 'music-audio-load'));
  await music.getByRole('button',{name:'Download track',exact:true}).click();
  const downloadDialog=page.getByRole('dialog',{name:'Download track',exact:true});
  assert.equal(await downloadDialog.getByRole('checkbox',{name:/I have permission/}).count(),0,'track export has no redundant permission checkbox');
  await downloadDialog.getByRole('button',{name:'Download',exact:true}).click();
  await downloadDialog.getByText('Added to Vault. You can follow the download there.',{exact:true}).waitFor();
  await downloadDialog.getByRole('button',{name:'Send to TorBox',exact:true}).click();
  await downloadDialog.getByLabel('TorBox API key').fill('fixture-key');
  await downloadDialog.getByRole('button',{name:'Connect TorBox'}).click();
  assert.equal(await downloadDialog.getByRole('checkbox',{name:/I have permission/}).count(),0,'track export has no redundant permission checkbox');
  await downloadDialog.locator('[data-ui="tsugi-torbox"]').getByRole('button',{name:'Send to TorBox',exact:true}).click();
  await downloadDialog.getByText('Sent to TorBox. Follow the transfer in your TorBox dashboard.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.torboxLink),'https://www.youtube.com/watch?v=abcdefghijk');
  await downloadDialog.getByRole('button',{name:'Close',exact:true}).click();
  const nativeRequest = await page.evaluate(() => window.__readerFixture.nativeRequest);
  assert.ok(nativeRequest);
  const searchTrack=music.locator('.tsugi-search-track-line').filter({hasText:'Native fixture track'});
  const beforeQueueLoads=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length);
  // MN1/MN2: explicit catalogue IDs, nested history, restored filter and unchanged audio.
  await searchTrack.getByRole('button',{name:'Queue actions',exact:true}).click();
  await page.getByRole('menuitem',{name:'Go to artist: Navigation fixture artist',exact:true}).click();
  await detail.getByRole('heading',{name:'Navigation fixture artist',exact:true}).waitFor();
  await detail.getByRole('textbox',{name:'Find collection tracks'}).fill('Navigation track');
  await detail.getByRole('heading',{name:'Discography',exact:true}).waitFor();
  await detail.getByText('Navigation fixture biography',{exact:true}).waitFor();
  await detail.getByRole('button',{name:'Browse artist songs',exact:true}).waitFor();
  await detail.getByRole('region',{name:'Similar artists',exact:true}).getByRole('button',{name:/Navigation related artist/}).waitFor();
  await detail.getByRole('region',{name:'Featured on',exact:true}).getByRole('button',{name:/Navigation featured playlist/}).waitFor();
  await detail.getByRole('button',{name:'Browse artist songs',exact:true}).click();
  await detail.getByRole('heading',{name:'Top songs',exact:true}).waitFor();
  await detail.locator('.tsugi-music-detail-track').filter({hasText:'Collection track 1'}).first().waitFor();
  await detail.getByRole('button',{name:'Back to artist',exact:true}).click();
  await detail.getByRole('heading',{name:'Discography',exact:true}).waitFor();
  await capture('08a-music-artist-profile');
  const releaseFilter=detail.getByRole('combobox',{name:'Filter releases',exact:true});
  await releaseFilter.selectOption('single');
  await detail.getByRole('button',{name:/Navigation fixture single/}).waitFor();
  assert.equal(await detail.getByRole('region',{name:'Albums',exact:true}).count(),0);
  const discographySingles=detail.getByRole('region',{name:'Singles & EPs',exact:true});
  await discographySingles.getByRole('button',{name:'Load more releases',exact:true}).click();
  await releaseFilter.locator('option[value="ep"]').waitFor({state:'attached'});
  await releaseFilter.selectOption('ep');
  await discographySingles.getByRole('button',{name:/Additional fixture EP/}).waitFor();
  assert.equal(await discographySingles.getByRole('button',{name:'Load more releases',exact:true}).count(),0);
  await releaseFilter.selectOption('album');
  const discographyAlbums=detail.getByRole('region',{name:'Albums',exact:true});
  await discographyAlbums.getByRole('button',{name:'Load more releases',exact:true}).click();
  await discographyAlbums.getByRole('button',{name:/Additional fixture album/}).waitFor();
  await discographyAlbums.getByRole('button',{name:'Load more releases',exact:true}).click();
  await discographyAlbums.getByRole('button',{name:/Final fixture album/}).waitFor();
  assert.equal(await discographyAlbums.getByRole('button',{name:/Additional fixture album/}).count(),1,'repeated release IDs dedupe');
  assert.equal(await discographyAlbums.getByRole('button',{name:'Load more releases',exact:true}).count(),0);
  await discographyAlbums.getByRole('button',{name:/Navigation fixture album/}).click();
  await detail.getByRole('heading',{name:'Navigation fixture album',exact:true}).waitFor();
  await detail.getByRole('region',{name:'Other editions',exact:true}).getByRole('button',{name:/Navigation alternative edition/}).waitFor();
  await detail.getByRole('region',{name:'Related releases',exact:true}).getByRole('button',{name:/Navigation related release/}).waitFor();
  assert.equal(await detail.locator('.tsugi-music-detail-track').count(),1,'album queue excludes recommendation rows');
  await detail.getByRole('button',{name:'Navigation fixture artist',exact:true}).waitFor();
  const albumTable = detail.getByRole('region',{name:'Collection tracks',exact:true});
  const artistByline = albumTable.getByRole('button',{name:'Go to artist: Navigation fixture artist',exact:true});
  await artistByline.press('Enter');
  await detail.getByRole('heading',{name:'Navigation fixture artist',exact:true}).waitFor();
  await detail.getByRole('button',{name:'Back to collection',exact:true}).click();
  await detail.getByRole('heading',{name:'Navigation fixture album',exact:true}).waitFor();
  await page.waitForFunction(()=>document.activeElement?.dataset.musicNavKey?.startsWith('track-artist:') ||
    document.activeElement?.dataset.musicNavKey?.startsWith('track-compact-artist:'));
  assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),beforeQueueLoads,'track-table byline restores focus and does not play the row');
  await capture('08b-music-album-editions');
  await detail.getByRole('button',{name:'Back to artist',exact:true}).click();
  await detail.getByRole('heading',{name:'Navigation fixture artist',exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.tsugi-detail-search')?.value==='Navigation track');
  assert.equal(await releaseFilter.inputValue(),'album','discography filter survives Back');
  await detail.getByRole('region',{name:'Albums',exact:true}).getByRole('button',{name:/Final fixture album/}).waitFor();
  await detail.getByRole('button',{name:'Forward',exact:true}).click();
  await detail.getByRole('heading',{name:'Navigation fixture album',exact:true}).waitFor();
  await detail.getByRole('button',{name:'Back to artist',exact:true}).click();
  await detail.getByRole('heading',{name:'Navigation fixture artist',exact:true}).waitFor();
  await detail.getByRole('button',{name:'Back to music',exact:true}).click();
  await detail.waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),beforeQueueLoads,'catalogue navigation does not restart playback');
  const rootLocation = music.getByRole('navigation',{name:'Music location',exact:true});
  await rootLocation.getByRole('button',{name:'Next music view',exact:true}).click();
  await detail.getByRole('heading',{name:'Navigation fixture artist',exact:true}).waitFor();
  await detail.getByRole('button',{name:'Back to music',exact:true}).click();
  await detail.waitFor({state:'detached'});
  await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Library',exact:true}).click();
  await rootLocation.getByRole('button',{name:'Previous music view',exact:true}).click();
  await searchTrack.waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),beforeQueueLoads,'workspace history preserves active playback');
  console.log('PASS: artist and album navigation preserve source ownership, collection history and active audio.');
  // MN5: metadata controls navigate rather than expanding/restarting playback.
  const miniPlayer=music.getByRole('region',{name:'Music player',exact:true});
  await miniPlayer.getByRole('button',{name:'Go to artist: Navigation fixture artist',exact:true}).click();
  await detail.getByRole('heading',{name:'Navigation fixture artist',exact:true}).waitFor();
  await detail.getByRole('button',{name:'Back to music',exact:true}).click();
  await searchTrack.waitFor();
  await miniPlayer.getByRole('button',{name:'Go to album: Navigation fixture album',exact:true}).click();
  await detail.getByRole('heading',{name:'Navigation fixture album',exact:true}).waitFor();
  await detail.getByRole('button',{name:'Back to music',exact:true}).click();
  await searchTrack.waitFor();
  assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),beforeQueueLoads,'mini-player catalogue links preserve audio');
  await music.getByRole('button',{name:'Floating player',exact:true}).click();
  await page.waitForFunction(()=>window.__readerFixture.detachedState?.catalogueAlbum==='Navigation fixture album');
  const detachedEpoch=await page.evaluate(()=>window.__readerFixture.detachedState.epoch);
  await page.evaluate(epoch=>window.__readerFixture.emitMusicControl(epoch+1,'open-album'),detachedEpoch);
  assert.equal(await detail.count(),0,'stale detached route cannot open a catalogue');
  await page.evaluate(epoch=>window.__readerFixture.emitMusicControl(epoch,'open-album'),detachedEpoch);
  await detail.getByRole('heading',{name:'Navigation fixture album',exact:true}).waitFor();
  await page.waitForFunction(()=>window.__readerFixture.detachedOpen===false);
  assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),beforeQueueLoads,'detached catalogue handoff leaves playback active');
  await detail.getByRole('button',{name:'Back to music',exact:true}).click();
  await searchTrack.waitFor();
  await searchTrack.getByRole('button',{name:'Queue actions',exact:true}).click();
  await page.getByRole('menuitem',{name:'Add to queue',exact:true}).click();
  await searchTrack.getByRole('button',{name:'Queue actions',exact:true}).click();
  await page.getByRole('menuitem',{name:'Play next',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),beforeQueueLoads,'queue edits do not restart playback');
  const miniQueue = music.locator('[data-ui="mini-queue"]');
  await miniQueue.locator('summary').click();
  await miniQueue.getByText('Native fixture track',{exact:true}).nth(2).waitFor();
  assert.equal(await miniQueue.locator('button[aria-current="true"]').count(),1);
  await miniQueue.getByRole('button',{name:'Browse artist or album',exact:true}).first().click();
  await page.getByRole('menuitem',{name:'Go to album: Navigation fixture album',exact:true}).click();
  await detail.getByRole('heading',{name:'Navigation fixture album',exact:true}).waitFor();
  await detail.getByRole('button',{name:'Back to music',exact:true}).click();
  await searchTrack.waitFor();
  if(await miniQueue.getAttribute('open')===null)await miniQueue.locator('summary').click();
  await miniQueue.getByRole('button',{name:'Clear upcoming',exact:true}).click();
  await miniQueue.locator('button[aria-current="true"]').filter({ hasText: 'Native fixture track' }).waitFor();
  assert.ok(await miniQueue.locator('.tsugi-queue-art').count() >= 1);
  await capture('08-mini-queue');
  await miniQueue.locator('summary').click();
  assert.equal(await miniQueue.getAttribute('open'), null);
  const miniSave = music.getByRole('button', { name: 'Save playing track', exact: true });
  await miniSave.waitFor();
  const wasSaved = await miniSave.getAttribute('aria-pressed');
  const changedSaved = wasSaved === 'true' ? 'false' : 'true';
  await miniSave.click();
  await music.locator('[aria-label="Save playing track"][aria-pressed="' + changedSaved + '"]').waitFor();
  await page.waitForFunction(({ saved }) => {
    const lists = JSON.parse(localStorage.getItem('tsugi-independent-playlists-v1') || '[]');
    const track = lists.find(list => list.id === 'tsugi-saved-tracks')?.tracks.find(item => item.id === 'abcdefghijk');
    return saved ? !!track && track.artist === 'Navigation fixture artist' && track.album === 'Navigation fixture album' && !!track.sourceId && track.artistLinks?.some(link => link.id === 'UCfixtureNav') && track.albumLink?.id === 'MPREfixtureNav' : !track;
  }, { saved: changedSaved === 'true' });
  await miniSave.click();
  await music.locator('[aria-label="Save playing track"][aria-pressed="' + wasSaved + '"]').waitFor();
  assert.equal(await music.getByRole('heading', { name: 'Search music', exact: true }).count(), 1);
  await music.locator('.tsugi-search-results-heading').waitFor();
  await capture('08-mini-player');
  await music.getByRole('button', { name: 'Expand player', exact: true }).click();
  const expanded = music.getByRole('dialog', { name: 'Now playing', exact: true });
  await expanded.waitFor();
  assert.equal(await expanded.locator('[data-ui="tsugi-brand"], .tsugi-brand-wordmark').count(), 0, 'physical-device feedback removes the expanded-player wordmark');
  assert.equal(await expanded.getByRole('button', { name: 'Minimise player', exact: true }).count(), 1, 'expanded player retains its accessible minimise command');
  await expanded.locator('canvas[data-mode="wave"]').waitFor();
  await expanded.locator('.oto-reference-cover img[src*="tsugi-fixture=w544-h544"],img.oto-reference-cover[src*="tsugi-fixture=w544-h544"]').waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('.tsugi-player-dialog .oto-reference-cover img,.tsugi-player-dialog img.oto-reference-cover')].some(img => img.src.includes('tsugi-fixture=w544-h544') && img.complete && img.naturalWidth === 544 && img.naturalHeight === 544));
  assert.ok(artworkRequests.some(url => url.endsWith('=w1024-h1024')), 'expanded player requests a larger original');
  for (const layout of ['default', 'junction', 'nocturne']) {
    await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
    const settings = expanded.getByRole('dialog', { name: 'Player settings' });
    const headerToggle = settings.getByRole('checkbox', { name: 'Show player header' });
    const switchPaint = await headerToggle.evaluate(node => {
      const rail = getComputedStyle(node), thumb = getComputedStyle(node, '::before');
      return { width:parseFloat(rail.width), height:parseFloat(rail.height),
        radius:parseFloat(rail.borderTopLeftRadius), thumb:parseFloat(thumb.width), appearance:rail.appearance };
    });
    assert.ok(switchPaint.appearance === 'none' && switchPaint.width >= switchPaint.height * 1.5 &&
      switchPaint.radius >= switchPaint.height / 2 && switchPaint.thumb > 0 && switchPaint.thumb < switchPaint.height,
    'the real player header toggle uses the approved rounded switch, not the former square checkbox');
    const headerWasChecked = await headerToggle.isChecked();
    await headerToggle.click();
    assert.equal(await headerToggle.isChecked(), !headerWasChecked);
    await headerToggle.click();
    assert.equal(await headerToggle.isChecked(), headerWasChecked);
    await choosePlayerSetting(settings.getByRole('group', { name: 'Player layout' }), layout);
    await choosePlayerSetting(settings.getByRole('combobox', { name: 'Pixel matrix' }), 'immersive');
    await settings.getByRole('button', { name: 'Close', exact: true }).click();
    const stage = expanded.locator('[data-layout="' + layout + '"]');
    await stage.waitFor();
    assert.equal(await expanded.getByRole('button', { name: 'Minimise player', exact: true }).count(), 1);
    assert.equal(await expanded.getByRole('button', { name: 'Player settings', exact: true }).count(), 1);
    assert.equal(await stage.getByRole('button', { name: 'Next track', exact: true }).count(), 1);
    assert.equal(await stage.getByRole('button', { name: 'Previous track', exact: true }).count(), 1);
    const geometry = await stage.evaluate(node => {
      const rect = selector => node.querySelector(selector).getBoundingClientRect();
      const art = rect('.oto-reference-cover'), title = rect('.tsugi-track-title'), controls = rect('.oto-transport');
      const composition = node.querySelector('.oto-reference-composition');
      return { width:node.getBoundingClientRect().width, columns:getComputedStyle(composition).gridTemplateColumns.split(' ').length,
        art:art.width, artHeight:art.height, artX:art.x, artRight:art.right, artBottom:art.bottom,
        titleX:title.x, titleRight:title.right, titleY:title.y, controlsY:controls.y, viewport:innerWidth };
    });
    assert.equal(geometry.columns,layout === 'default' ? 1 : 2);
    assert.ok(geometry.width >= geometry.viewport * .96,'native stage fills viewport');
    assert.ok(Math.abs(geometry.art - geometry.artHeight) <= 1,'native artwork stays square');
    if (layout === 'default') {
      assert.ok(geometry.art >= 200 && geometry.art <= 500 && geometry.titleY >= geometry.artBottom && geometry.controlsY > geometry.titleY,'Gallery stacks art, metadata and transport');
    } else if (layout === 'junction') {
      assert.ok(geometry.art >= 280 && geometry.art <= 520 && geometry.titleY >= geometry.artBottom && await stage.locator('.oto-reference-desk').count() === 1,'Junction has left cover and right listening desk');
    } else {
      assert.ok(geometry.art >= 280 && geometry.art <= 540 && geometry.titleRight < geometry.artX,'Nocturne has left title and right artwork');
    }
    await stage.locator('canvas[data-ui="tsugi-pixel-matrix"]').waitFor();
    const backdrop = stage.locator('[data-ui="tsugi-album-backdrop"]');
    assert.equal(await backdrop.count(), 1, `${layout}: native layout has one album backdrop`);
    await page.waitForFunction(() => { const img = document.querySelector('[data-ui="tsugi-album-backdrop"] img'); return img?.complete && img.naturalWidth > 0; });
    if (layout === 'default') {
      const motion=await stage.locator('canvas[data-mode="immersive"]').evaluate(async canvas=>{
        const ctx=canvas.getContext('2d');
        const first=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        await new Promise(resolve=>setTimeout(resolve,300));
        const second=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        let changed=0, bright=0;
        for(let i=3;i<second.length;i+=4){if(first[i]!==second[i])changed++;if(second[i]>100)bright++;}
        return {changed,bright};
      });
      assert.ok(motion.changed>100&&motion.bright>100,'immersive field visibly animates');
    }
    if (layout === 'nocturne') {
      await stage.getByRole('button', { name: 'Queue', exact: true }).click();
      await stage.getByRole('region', { name: 'Playback queue', exact: true }).waitFor();
      await capture('08-expanded-queue');
      await stage.getByRole('button', { name: 'Close queue', exact: true }).click();
    }
    if (layout !== 'default') {
      await page.setViewportSize({ width: 2560, height: 1440 });
      const wide = await stage.evaluate(node => {
        const rect = selector => node.querySelector(selector).getBoundingClientRect();
        const art = rect('.oto-reference-cover'), panel = rect(node.dataset.layout === 'junction' ? '.oto-reference-desk' : '.oto-reference-copy');
        return { art: { width:art.width,height:art.height,left:art.left,right:art.right }, panel:{ left:panel.left,right:panel.right },
          viewport:innerWidth, scroll:node.scrollWidth, client:node.clientWidth };
      });
      // M5f supersedes the former 400px Junction sleeve: the wide shared
      // composition cap is 1320px, with 64px insets and a 104px gap.
      // Its reference lyric/art columns are .92fr and 1.08fr. The 520px
      // sleeve cap does not bind here. Nocturne's geometry is unchanged.
      const referenceWidth = layout === 'junction' ? Math.min(520,(1320-128-104)*.46) : 522.5;
      await capture('08-expanded-' + layout + '-wide');
      assert.ok(Math.abs(wide.art.width - referenceWidth) <= 2,layout+': wide player respects measured approved artwork scale: '+JSON.stringify(wide));
      assert.ok(Math.abs(wide.art.width - wide.art.height) <= 1,'wide cover stays square');
      assert.ok(layout === 'junction' ? wide.panel.left - wide.art.right >= 24 : wide.art.left - wide.panel.right >= 24,'wide compositions keep their approved column order');
      assert.ok(wide.art.left >= 0 && wide.panel.right <= wide.viewport && wide.art.right <= wide.viewport && wide.scroll <= wide.client + 1,'wide player fits without clipping');
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    await capture('08-expanded-' + layout);
    const artistLink=stage.locator('.oto-reference-meta').getByRole('button',{name:'Go to artist: Navigation fixture artist',exact:true}).first();
    await artistLink.click();
    await expanded.waitFor({state:'hidden'});
    await detail.getByRole('heading',{name:'Navigation fixture artist',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),beforeQueueLoads,layout+' catalogue navigation preserves audio');
    await detail.getByRole('button',{name:'Back to music',exact:true}).click();
    await searchTrack.waitFor();
    await music.getByRole('button',{name:'Expand player',exact:true}).click();
    await expanded.waitFor();
    await stage.waitFor();
  }
  await page.setViewportSize({ width: 440, height: 900 });
  await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
  const narrowSettings = expanded.getByRole('dialog', { name: 'Player settings' });
  const narrowHeaderToggle = narrowSettings.getByRole('checkbox', { name: 'Show player header' });
  const narrowHeaderWasChecked = await narrowHeaderToggle.isChecked();
  await narrowHeaderToggle.uncheck();
  await narrowSettings.getByRole('button', { name: 'Close', exact: true }).click();
  for (const name of ['Minimise player', 'Player settings', 'Download track']) {
    const control = expanded.getByRole('button', { name, exact: true });
    assert.equal(await control.isVisible(), true, name + ' remains visible with the player header disabled');
    const bounds = await control.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 440 && bounds.y >= 0 && bounds.y + bounds.height <= 900, name + ' fits the narrow player');
  }
  await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
  assert.equal(await narrowHeaderToggle.isChecked(), false, 'hidden player context does not hide access to its settings');
  await narrowHeaderToggle.setChecked(narrowHeaderWasChecked);
  await narrowSettings.getByRole('button', { name: 'Close', exact: true }).click();
  const narrowStage = expanded.locator('[data-layout="nocturne"]');
  for (const width of [720,440]) {
    await page.setViewportSize({ width, height: 900 });
    const narrowGeometry = await narrowStage.evaluate(node => {
      const composition=node.querySelector('.oto-reference-composition');
      const art = node.querySelector('.oto-reference-cover').getBoundingClientRect();
      return { columns: getComputedStyle(composition).gridTemplateColumns.split(' ').length, artLeft: art.left, artRight: art.right, artWidth:art.width, artHeight:art.height, viewport: innerWidth };
    });
    // The approved reference has two columns at 720px and stacks at <=620px.
    assert.equal(narrowGeometry.columns, width <= 620 ? 1 : 2, 'Nocturne follows the reference breakpoint');
    assert.ok(narrowGeometry.artLeft >= 0 && narrowGeometry.artRight <= narrowGeometry.viewport+1 && Math.abs(narrowGeometry.artWidth-narrowGeometry.artHeight)<=1, 'narrow artwork stays square and fits the viewport: '+JSON.stringify(narrowGeometry));
    await capture('08-expanded-nocturne-narrow'+(width===720?'-720':''));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
  const matrixSettings = expanded.getByRole('dialog', { name: 'Player settings' });
  await choosePlayerSetting(matrixSettings.getByRole('combobox', { name: 'Pixel matrix' }), 'wave');
  const eqToggle = matrixSettings.getByRole('checkbox', { name: 'Enable equalizer' });
  assert.equal(await eqToggle.isEnabled(),true,'native YouTube Music EQ is available');
  await choosePlayerSetting(matrixSettings.getByLabel('Sound profile'), 'bass');
  await eqToggle.check();
  await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(m => m.action === 'dsp' && m.value === 11));
  await matrixSettings.getByRole('button', { name: 'Close', exact: true }).click();
  await expanded.locator('canvas[data-mode="wave"]').waitFor();
  await expanded.getByText('Audio-reactive dot wave',{exact:true}).waitFor();
  await capture('08-expanded-wave');
  await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
  await matrixSettings.getByRole('checkbox', { name: 'Enable equalizer' }).uncheck();
  await choosePlayerSetting(matrixSettings.getByRole('combobox', { name: 'Pixel matrix' }), 'minimal');
  await matrixSettings.getByRole('button', { name: 'Close', exact: true }).click();
  await expanded.locator('canvas[data-ui="tsugi-pixel-matrix"][data-mode="minimal"]').waitFor();
  const upperPixels = await expanded.locator('canvas[data-mode="minimal"]').evaluate(node => {
    const data = node.getContext('2d').getImageData(0,0,node.width,Math.floor(node.height*.5)).data;
    return data.some((value,index) => index % 4 === 3 && value > 0);
  });
  assert.equal(upperPixels,false,'minimal mode does not fill the upper canvas');
  await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
  assert.equal(await playerChoiceValue(expanded.getByRole('combobox', { name: 'Pixel matrix' })), 'minimal');
  await choosePlayerSetting(expanded.getByRole('combobox', { name: 'Pixel matrix' }), 'off');
  await expanded.getByRole('dialog', { name: 'Player settings' }).getByRole('button', { name: 'Close', exact: true }).click();
  assert.equal(await expanded.locator('canvas[data-ui="tsugi-pixel-matrix"]').count(), 0);
  await expanded.getByRole('button', { name: 'Minimise player', exact: true }).click();
  const retainedReaderView=await page.locator('[data-page="read"]').getAttribute('data-read-view');
  await music.getByRole('button', { name: 'Read', exact: true }).click();
  await rail.waitFor();
  assert.equal(await page.locator('[data-page="read"]').getAttribute('data-read-view'),retainedReaderView,'Reader restores the existing view instead of resetting to Library');
  await rail.getByRole('button',{name:'Library',exact:true}).click();
  await page.locator('.tsugi-manga-card').first().click();
  await page.getByRole('button', { name: /Start or resume reading/ }).click();
  await reader.waitFor({ state: 'visible' });
  await dock.getByRole('button', { name: 'Pause', exact: true }).click();
  await dock.getByRole('button', { name: 'Play', exact: true }).click();
  await dock.getByRole('button', { name: 'Pause', exact: true }).waitFor();
  await reader.getByRole('button', { name: 'Music', exact: true }).click();
  await music.waitFor({ state: 'visible' });
  await music.getByRole('button', { name: 'Read', exact: true }).click();
  await reader.waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => window.__readerFixture.nativeRequest), nativeRequest);
  const nativeMessages = await page.evaluate(() => window.__readerFixture.nativeMessages);
  assert.equal(nativeMessages.filter(m => m.type === 'music-audio-load').length, 1);
  assert.equal(nativeMessages.filter(m => m.action === 'stop').length, 0);
  assert.deepEqual(nativeMessages.filter(m => m.action === 'pause').map(m => m.value), [1, 0]);
  await reader.getByRole('button', { name: 'Chapters', exact: true }).click();
  await readMedia.getByRole('button', { name: 'Movies & TV', exact: true }).click();
  await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(m => m.action === 'stop'));
  console.log('PASS: simulated native music transport remains loaded through Read and Music round trip; video entry sends stop.');
  await page.evaluate(() => { window.__readerFixture.transferEnabled = true; window.__readerFixture.enableMigrationPages(); });
  await entryDestinations.getByRole('button', { name: 'Read', exact: true }).click();
  await rail.waitFor();
  await rail.getByRole('button', { name: 'Migrate', exact: true }).click();
  await page.getByRole('combobox', { name: 'Original title', exact: true }).selectOption('1');
  await page.getByRole('combobox', { name: 'Replacement source', exact: true }).selectOption('67890');
  await page.getByRole('button', { name: 'Search replacement', exact: true }).click();
  await page.locator('.tsugi-transfer-workspace').getByRole('button', { name: /Tsugi Original Fixture/ }).click();
  await page.getByRole('heading', { name: 'Transfer preview', exact: true }).waitFor();
  const migratePages = page.getByRole('checkbox', { name: 'Copy eligible unfinished page positions', exact: true });
  assert.equal(await migratePages.isChecked(), false, 'partial-page transfer is opt-in');
  await migratePages.check();
  await page.getByRole('button',{name:'Review tracker bindings'}).click();
  const bindingChoice=page.getByRole('checkbox',{name:'Copy these local tracker bindings'});
  assert.equal(await bindingChoice.isChecked(),false);
  await bindingChoice.check();
  await capture('10-reader-migration');
  await page.getByRole('button', { name: 'Copy progress and keep original', exact: true }).click();
  await page.getByText(/Replacement verified. Original retained/).waitFor();
  assert.ok(await page.evaluate(()=>window.__readerFixture.requests.some(a=>a.kind==='copy-tracker-binding')));
  assert.ok(await page.evaluate(() => window.__readerFixture.requests.some(a => a.kind === 'set-library' && a.id === 3 && a.inLibrary)));
  assert.ok(await page.evaluate(() => window.__readerFixture.requests.some(a => a.kind === 'restore-manga-progress' && a.id === 3 && a.changes.length === 1 && a.changes[0].page === 2)));
  assert.equal(await page.evaluate(() => window.__readerFixture.requests.some(a => a.kind === 'restore-manga-progress' && a.id === 3 && a.changes.some(c => c.markRead))), false);
  await page.evaluate(() => { window.__readerFixture.migrationPages = false; });
  assert.ok(await page.evaluate(()=>{const state=window.__readerFixture;const shelf=state.categories.find(row=>row.name==='Recovered shelf');return !!shelf&&state.requests.some(a=>a.kind==='assign-category'&&a.mangaId===3&&a.categoryId===shelf.id&&a.assigned);}), 'migration copies the recovered category');
  assert.equal(await page.evaluate(() => window.__readerFixture.requests.some(a => a.kind === 'set-library' && a.id === 1 && !a.inLibrary)), false);
  await rail.getByRole('button', { name: 'Batch Add', exact: true }).click();
  await page.getByRole('combobox', { name: 'Search source', exact: true }).selectOption('67890');
  await page.getByRole('textbox', { name: 'Titles to import', exact: true }).fill('Batch Fixture\nBatch Fixture\nTsugi Original Fixture');
  await page.getByRole('button', { name: 'Find matches', exact: true }).click();
  await page.getByText('Search complete. Review the matches before adding.', { exact: true }).waitFor();
  assert.equal(await page.locator('.tsugi-batch-row').count(), 2);
  await capture('11-reader-batch');
  const reviewedImport = page.getByRole('button', { name: 'Add reviewed titles 1', exact: true });
  await reviewedImport.waitFor();
  assert.equal(await reviewedImport.locator('[data-count-badge="compact"]').textContent(), '1', 'the reviewed import button shows exactly one selected title');
  await reviewedImport.click();
  await page.getByText('1 titles added. Existing entries were not overwritten.', { exact: true }).waitFor();
  assert.ok(await page.evaluate(() => window.__readerFixture.requests.some(a => a.kind === 'set-library' && a.id === 4 && a.inLibrary)));
  const batchInput = page.getByRole('textbox', { name: 'Titles to import', exact: true });
  const diskPicker = page.getByLabel('Choose import file', { exact: true });
  const csv = 'title,status\nTsugi Original Fixture,read\nBatch Fixture,unread\n';
  await diskPicker.setInputFiles({ name: 'batch.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
  await page.getByText('batch.csv', { exact: true }).waitFor();
  assert.equal(await page.getByRole('combobox', { name: 'Import format', exact: true }).inputValue(), 'csv');
  assert.equal(await batchInput.inputValue(), csv);
  await page.getByRole('button',{name:'Review import',exact:true}).click();
  const csvReview=page.locator('[data-ui="deferred-import-preview"]');
  await csvReview.waitFor();
  await csvReview.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(await batchInput.inputValue(),csv);
  await diskPicker.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"backupManga": [', 'utf8') });
  await page.getByRole('alert').waitFor();
  assert.equal(await batchInput.inputValue(), csv, 'invalid file cannot replace accepted input');
  await diskPicker.setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from([0xc3, 0x28]) });
  await page.getByRole('alert').waitFor();
  assert.equal(await batchInput.inputValue(), csv);
  const json = JSON.stringify({ backupManga: [{ title: 'Tsugi Original Fixture' }, { title: 'Batch Fixture' }] });
  await diskPicker.setInputFiles({ name: 'batch.json', mimeType: 'application/json', buffer: Buffer.from(json, 'utf8') });
  await page.getByText('batch.json', { exact: true }).waitFor();
  assert.equal(await page.getByRole('combobox', { name: 'Import format', exact: true }).inputValue(), 'mihon');
  assert.equal(await batchInput.inputValue(), json);
  await diskPicker.setInputFiles({ name: 'large.csv', mimeType: 'text/csv', buffer: Buffer.alloc(2_000_001, 65) });
  await page.getByText('Import files must be 2 MB or smaller.', { exact: true }).waitFor();
  assert.equal(await batchInput.inputValue(), json, 'oversized file leaves current draft intact');
  await page.getByRole('button', { name: 'Find matches', exact: true }).click();
  await page.getByText('Search complete. Review the matches before adding.', { exact: true }).waitFor();
  assert.equal(await page.locator('.tsugi-batch-row').count(), 2, 'file import still uses the existing reviewed match flow');
  assert.deepEqual(errors, []);
  console.log('PASS: migration preview preserves original; reviewed batch import skips duplicate titles.');
  // Real local book files, actual renderer, and real browser IndexedDB.
  await rail.getByRole('button', {name:'Books', exact:true}).click();
  const books = page.locator('[data-page="books"]');
  await books.waitFor();
  await books.getByLabel('Choose ebook files').setInputFiles([
    {name:'Tsugi PDF Fixture.pdf',mimeType:'application/pdf',buffer:pdfFixture()},
    {name:'Tsugi EPUB Fixture.epub',mimeType:'application/epub+zip',buffer:epubFixture()},
  ]);
  await books.getByRole('button',{name:'Grid view',exact:true}).click();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi PDF Fixture'}).click();
  await books.getByRole('button',{name:'Read book',exact:true}).click();
  const bookReader=books.locator('[data-ui="tsugi-book-reader"]');
  await bookReader.getByRole('button',{name:'Next page',exact:true}).waitFor();
  const bookFrame=bookReader.frameLocator('iframe');
  await bookFrame.locator('canvas').waitFor({timeout:30000});
  await bookReader.locator('[data-ui="book-progress"]').getByText('50%',{exact:true}).waitFor();
  const bookPreferences = bookReader.getByRole('button',{name:'Reading settings',exact:true});
  const selectBookPreferences=async label=>{
    if(await bookPreferences.getAttribute('aria-expanded')!=='true')await bookPreferences.click();
    await bookReader.getByRole('button',{name:label,exact:true}).click();
  };
  await selectBookPreferences('Controls');
  assert.equal(await bookReader.getByRole('checkbox',{name:'Reading cat',exact:true}).isChecked(),true,'manga and books share the opt-in companion');
  const bookCat=bookReader.locator('[data-ui="reading-mascot"] svg');
  await bookCat.waitFor();
  assert.equal(await bookCat.locator('.book').count(),1);
  await assertReadingCatFits(bookCat);
  await bookPreferences.click();
  assert.equal(await bookReader.locator('iframe').evaluate(el=>{
    try { return !!el.contentWindow.document; } catch { return false; }
  }),false,'ebook document is cross-origin from privileged page');
  const frame=page.frames().find(f=>f.url().startsWith('http://localhost:4179/tsugi-books/index.html'));
  assert.ok(frame);
  assert.equal(await frame.evaluate(()=>typeof window.aiostreamsApp),'undefined','desktop bridge absent from ebook origin');
  const bookNavigation=bookReader.getByRole('button',{name:/^(Contents|Reading navigation)$/});
  if(await bookNavigation.getAttribute('aria-expanded')==='true')await bookNavigation.click();
  await bookReader.getByRole('button',{name:'Fullscreen',exact:true}).click();
  await bookReader.locator('button[aria-label="Exit fullscreen"]').waitFor();
  assert.equal(await bookReader.getAttribute('data-fullscreen'),'true');
  await bookCat.waitFor({state:'hidden'});
  // The root always reserves a scrollbar in this shell. Measure the actual
  // fixed viewport independently, rather than the nominal window.innerWidth.
  const bookFullscreenGeometry=await bookReader.evaluate(el=>{
    const probe=document.createElement('div');
    Object.assign(probe.style,{position:'fixed',inset:'0',visibility:'hidden',pointerEvents:'none'});
    document.body.appendChild(probe);
    const reader=el.getBoundingClientRect().toJSON(),viewport=probe.getBoundingClientRect().toJSON();
    probe.remove();
    return {reader,viewport};
  });
  assert.ok(['x','y','width','height'].every(key=>Math.abs(bookFullscreenGeometry.reader[key]-bookFullscreenGeometry.viewport[key])<2),'book fullscreen fills the fixed viewport: '+JSON.stringify(bookFullscreenGeometry));
  await bookFrame.locator('canvas').click();
  await page.keyboard.press('ArrowRight');
  await bookReader.locator('[data-ui="book-progress"]').getByText('100%',{exact:true}).waitFor();
  await page.keyboard.press('ArrowLeft');
  await bookReader.locator('[data-ui="book-progress"]').getByText('50%',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await bookReader.getByRole('button',{name:'Fullscreen',exact:true}).waitFor();
  assert.equal(await bookReader.getAttribute('data-fullscreen'),'false');
  await bookReader.evaluate(el=>el.focus());
  await bookCat.waitFor();
  const actualBookCompletion=page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-book-reader"] [data-ui="reading-mascot"] svg')?.dataset.celebrate==='true');
  await page.keyboard.press('ArrowRight');
  await bookReader.locator('[data-ui="book-progress"]').getByText('100%',{exact:true}).waitFor();
  await actualBookCompletion;
  await bookCat.waitFor();
  await capture('12-book-pdf');
  await selectBookPreferences('Controls');
  await bookReader.getByRole('checkbox',{name:'Reading cat',exact:true}).uncheck();
  await bookCat.waitFor({state:'hidden'});
  await bookReader.getByRole('button',{name:'Back to books',exact:true}).click();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi PDF Fixture'}).locator('img').waitFor();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi PDF Fixture'}).click();
  await books.getByRole('button',{name:'Resume reading',exact:true}).click();
  await selectBookPreferences('Layout');
  await bookReader.getByRole('spinbutton',{name:'Page',exact:false}).waitFor();
  assert.equal(await bookReader.getByRole('spinbutton').inputValue(),'2');
  await bookReader.getByRole('button',{name:'Back to books',exact:true}).click();
  // A short two-chapter fixture can occupy a two-column desktop spread.
  // Exercise physical page turns in a single-column reading viewport.
  await page.setViewportSize({width:700,height:900});
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi EPUB Fixture'}).click();
  await books.getByRole('button',{name:'Read book',exact:true}).click();
  await bookReader.getByRole('button',{name:'Contents',exact:true}).waitFor({timeout:30000});
  const epubFrame=page.frames().find(f=>f.url().startsWith('http://localhost:4179/tsugi-books/index.html'));
  assert.ok(epubFrame);
  await epubFrame.waitForFunction(()=>document.querySelector('foliate-view')?.renderer?.getContents?.().some(item=>item.doc?.body?.textContent.includes('Original words for the first chapter.')));
  assert.equal(await epubFrame.evaluate(()=>document.querySelector('foliate-view').renderer.getContents().some(item=>item.doc?.body?.hasAttribute('data-unsafe-script-ran'))),false);
  // Foliate's public getPageTurnKey(delta) describes the exact rendered
  // page, including its spine index and spread offset; a turn need not
  // cross a chapter boundary. Wait for the loaded single-column layout.
  await epubFrame.waitForFunction(()=>{
    const view=document.querySelector('foliate-view');
    return view?.lastLocation?.section?.current===0&&view.renderer?.columnCount===1&&view.renderer.getPageTurnKey?.(1)!=null;
  });
  async function pressEpubPage(key,delta){
    const geometry=await epubFrame.evaluate(async ({key,delta})=>{
      const view=document.querySelector('foliate-view'),renderer=view.renderer;
      const before=renderer.getPageTurnKey(),expected=renderer.getPageTurnKey(delta);
      const doc=renderer.getContents().find(item=>item.index===view.lastLocation.section.current)?.doc;
      const method=delta===1?'goRight':'goLeft',original=view[method];
      let calls=0,completion;
      view[method]=function(){calls++;completion=original.call(this);return completion;};
      let handled=false;
      try{
        const event=new doc.defaultView.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true});
        handled=!doc.body.dispatchEvent(event);
        await completion;
      }finally{delete view[method];}
      return {before,expected,after:renderer.getPageTurnKey(),calls,handled};
    },{key,delta});
    assert.ok(geometry.handled&&geometry.calls===1&&geometry.expected!==null&&geometry.expected!==geometry.before&&geometry.after===geometry.expected,'nested EPUB key turns the exact rendered page: '+JSON.stringify(geometry));
    return geometry;
  }
  const forward=await pressEpubPage('ArrowRight',1);
  const backward=await pressEpubPage('ArrowLeft',-1);
  assert.equal(backward.after,forward.before,'left key returns to the original page');
  await bookReader.getByRole('button',{name:'Contents',exact:true}).click();
  await bookReader.getByRole('button',{name:'Chapter one',exact:true}).click();
  await epubFrame.waitForFunction(()=>document.querySelector('foliate-view')?.lastLocation?.section?.current===0);
  await bookReader.getByRole('button',{name:'Contents',exact:true}).click();
  await bookReader.getByRole('button',{name:'Chapter two',exact:true}).click();
  await epubFrame.waitForFunction(()=>document.querySelector('foliate-view')?.lastLocation?.section?.current===1);
  await selectBookPreferences('Type');
  const sepia=bookReader.getByRole('group',{name:'Paper',exact:true}).getByRole('button',{name:'Sepia',exact:true});
  await sepia.click();
  assert.equal(await sepia.getAttribute('aria-pressed'),'true');
  await bookPreferences.click();
  await page.setViewportSize({width:1440,height:900});
  await capture('13-book-epub');
  await bookReader.getByRole('button',{name:'Back to books',exact:true}).click();
  // Reload the actual application, re-enter Read/Books, and check saved file
  // metadata and PDF page survive a full page reload.
  await page.reload({waitUntil:'domcontentloaded'});
  await landing.locator('.tsugi-world-card[data-world="read"]').click();
  await page.locator('[data-page="read"] .tsugi-reading-rail').getByRole('button',{name:'Books',exact:true}).click();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi Original EPUB'}).waitFor();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi PDF Fixture'}).click();
  await books.getByRole('button',{name:'Resume reading',exact:true}).click();
  await selectBookPreferences('Layout');
  const reloadedPdfPage=bookReader.getByRole('spinbutton',{name:'Page',exact:true});
  await reloadedPdfPage.waitFor();
  assert.equal(await reloadedPdfPage.inputValue(),'2','the saved PDF page survives a full reload');
  await bookReader.getByRole('button',{name:'Back to books',exact:true}).click();
  console.log('PASS: real isolated local EPUB/PDF rendering, disabled book scripts and persistent PDF resume.');
  await books.getByRole('button',{name:'App settings',exact:true}).click();
  const bookSettings=page.getByRole('dialog');
  const bookBackup=bookSettings.getByRole('region',{name:'Book progress backup',exact:true});
  const bookExportEvent=page.waitForEvent('download');
  await bookBackup.getByRole('button',{name:'Export book progress',exact:true}).click();
  const bookExported=await bookExportEvent;
  assert.equal(bookExported.suggestedFilename(),'tsugi-book-progress.json');
  const bookData=JSON.parse(await readFile(await bookExported.path(),'utf8'));
  const pdfProgress=bookData.books.find(row=>row.format==='pdf');
  assert.equal(pdfProgress.progress.position,2);
  assert.match(pdfProgress.sha256,/^[a-f0-9]{64}$/);
  await bookSettings.getByRole('button',{name:'Close',exact:true}).click();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi PDF Fixture'}).click();
  await books.getByRole('button',{name:'Remove from library',exact:true}).click();
  await books.getByRole('button',{name:'Remove saved copy',exact:true}).click();
  // The card is absent while its details are open, so a detached-card wait
  // alone does not establish that the asynchronous deletion finished.
  await books.getByRole('heading',{name:'Your collection',exact:false}).waitFor();
  await books.locator('.tsugi-library-summary strong').filter({hasText:/^1$/}).waitFor();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi PDF Fixture'}).waitFor({state:'detached'});
  await books.getByLabel('Choose ebook files').setInputFiles({name:'Tsugi PDF Fixture.pdf',mimeType:'application/pdf',buffer:pdfFixture()});
  await books.locator('.tsugi-library-summary strong').filter({hasText:/^2$/}).waitFor();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi PDF Fixture'}).getByText('Not started',{exact:true}).waitFor();
  await books.getByRole('button',{name:'App settings',exact:true}).click();
  const freshExportEvent=page.waitForEvent('download');
  await bookBackup.getByRole('button',{name:'Export book progress',exact:true}).click();
  const freshExport=await freshExportEvent;
  const freshData=JSON.parse(await readFile(await freshExport.path(),'utf8'));
  const freshPdf=freshData.books.find(row=>row.format==='pdf');
  assert.notEqual(freshPdf.id,pdfProgress.id,'PDF was reimported with a fresh identity');
  assert.equal(freshPdf.sha256,pdfProgress.sha256,'identical file bytes');
  assert.equal(freshPdf.progress,null,'newly imported file has no reading progress');
  await bookBackup.locator('input[type=file]').setInputFiles({name:'books.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bookData))});
  await bookBackup.getByRole('heading',{name:'Book restore preview',exact:true}).waitFor();
  assert.match(await bookBackup.locator('dl').innerText(),/Ready to restore\s+1/,'restore preview must match exactly one fresh book');
  await bookBackup.getByRole('button',{name:'Restore matched book progress',exact:true}).click();
  await bookBackup.getByText('Matched book metadata and progress restored. Existing files were not replaced.',{exact:true}).waitFor();
  await bookSettings.getByRole('button',{name:'Close',exact:true}).click();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi PDF Fixture'}).getByText('100%',{exact:true}).waitFor();
  await books.locator('.tsugi-manga-card').filter({hasText:'Tsugi PDF Fixture'}).click();
  await books.getByRole('button',{name:'Resume reading',exact:true}).click();
  await selectBookPreferences('Layout');
  const restoredPdfPage=bookReader.getByRole('spinbutton',{name:'Page',exact:true});
  await restoredPdfPage.waitFor();
  assert.equal(await restoredPdfPage.inputValue(),'2','the restored PDF resumes on the original page');
  await bookReader.getByRole('button',{name:'Back to books',exact:true}).click();
  console.log('PASS: content-matched book progress restored to a freshly imported PDF.');
  // Test the actual Vault UI and browser storage, with a synthetic native file response.
  await page.route('**/__tsugi_vault/file/vault-fixture-pdf', async route=>{
    assert.equal(route.request().headers()['x-tsugi-vault-import'],'1');
    await route.fulfill({contentType:'application/pdf',body:pdfFixture()});
  });
  await page.route('**/__tsugi_vault/file/vault-fixture-audio', async route=>{
    assert.equal(route.request().headers()['x-tsugi-vault-import'],'1');
    await route.fulfill({contentType:'audio/wav',body:wav});
  });
  await page.evaluate(()=>{
    window.__readerFixture.vaultJobs=[
      {id:'vault-fixture-pdf',state:'done',bytes:900,total:900,error:null,vault_title:'Vault imported fixture.pdf'},
      {id:'vault-fixture-audio',state:'done',bytes:1024,total:1024,error:null,vault_title:'Vault imported audio.wav'},
    ];
  });
  await books.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Vault',exact:true}).click();
  const nativeQueue=vault.locator('[data-ui="tsugi-native-vault-queue"]');
  await nativeQueue.getByRole('button',{name:'Import into Books',exact:true}).click();
  await page.locator('[data-ui="vault-book-import-review"]').getByRole('button',{name:'Confirm import',exact:true}).click();
  await nativeQueue.locator('[data-vault-import-state="imported"]').waitFor();
  await nativeQueue.getByRole('button',{name:'Open Books',exact:true}).click();
  await books.locator('.tsugi-manga-card').filter({hasText:'Vault imported fixture'}).waitFor();
  await books.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Vault',exact:true}).click();
  await nativeQueue.getByRole('button',{name:'Open Books',exact:true}).click();
  await books.locator('.tsugi-manga-card').filter({hasText:'Vault imported fixture'}).waitFor();
  assert.equal(await books.locator('.tsugi-manga-card').filter({hasText:'Vault imported fixture'}).count(),1);
  await books.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Vault',exact:true}).click();
  await nativeQueue.getByRole('button',{name:'Open in Music',exact:true}).click();
  await music.getByText('Vault imported audio',{exact:true}).waitFor();
  console.log('PASS: completed Vault file import into persistent Books and session Music; duplicate book guarded.');
  await page.evaluate(()=>localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('welcome')));
  await page.goto(origin+'/?readerSetup=1',{waitUntil:'domcontentloaded'});
  await landing.locator('.tsugi-world-card[data-world="read"]').click();
  const setup=page.locator('[data-page="read-setup"]');
  await setup.getByRole('heading',{name:'Mihon-compatible extensions',exact:true}).waitFor();
  await setup.getByText("Already use Mihon, Komikku or another Tachiyomi-compatible fork? Tsugi supports the same compatible extension repositories. After setup, add a trusted repository URL in Settings → Browse → Sources → Extension repositories, then install individual extensions from Extensions. Sources are not bundled, and compatibility varies by extension.",{exact:true}).waitFor();
  const setupArt = await setup.locator('[data-read-hero="setup"] > .tsugi-spotlight-backdrop').boundingBox();
  const setupContent = await setup.locator('.tsugi-reading-content').boundingBox();
  assert.ok(Math.abs(setupArt.x-setupContent.x)<2 && Math.abs(setupArt.x+setupArt.width-setupContent.x-setupContent.width)<2, 'Reader setup artwork fills the workspace width');
  await capture('13-reader-setup-compatibility');
  assert.deepEqual(errors, []);
  // No remaining case uses the main page or its state. End both the renderer
  // and its process before beginning the independent tail.
  await page.close();
  await closeMainBrowser();
  await runRemainingIndependentVerifiers(independentVerifiers, attemptedVerifiers, verifyIndependent, useFreshBrowser);
  finishIndependentVerifiers();
} finally { await closeMainBrowser(); }


// The renderer fixture validates layout, keyboard access, and source identity.
// Real platform window and cookie handoff are separate Windows QA obligations.
async function verifyReaderSourceWebviewBrowser({ browser, origin, installDesktopFixture }) {
  for (const [width, height] of [[2048, 1124], [440, 850]]) {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-GB' });
    try {
      await page.addInitScript(installDesktopFixture);
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await page.goto(origin + '/?sourceWebview', { waitUntil: 'domcontentloaded' });
      await page.locator('.tsugi-world-card[data-world="read"]').click();
      await page.evaluate(() => { window.__readerFixture.installed = true; });
      await page.locator('.tsugi-reading-rail').getByRole('button', { name: 'Browse', exact: true }).click();
      const open = page.getByRole('button', { name: 'Open in WebView', exact: true });
      assert.equal(await open.count(), 0, 'not shown on source directory');
      await page.locator('[data-source-id="12345"]').click();
      await open.waitFor({ state: 'visible' });
      const rect = await open.boundingBox();
      assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= width && rect.height >= 36, 'primary action does not clip');
      await open.focus();
      assert.equal(await open.evaluate(element => document.activeElement === element), true);
      await page.evaluate(() => { window.__readerFixture.holdSourceWebview = true; });
      await open.press('Enter');
      const opening = page.getByText('Opening source WebView. The first visit prepares the browser engine.', { exact: true });
      await opening.waitFor();
      assert.equal(await open.getAttribute('aria-busy'), 'true');
      await page.evaluate(() => { window.__readerFixture.holdSourceWebview = false; window.__readerFixture.finishSourceWebview(); });
      await opening.waitFor({state:'detached'});
      assert.deepEqual(await page.evaluate(() => window.__readerFixture.requests.find(action => action.kind === 'open-source-webview')), { kind: 'open-source-webview', source: '12345' });
      assert.ok(await page.getByRole('heading', { name: 'Original source', exact: true }).isVisible(), 'source page is preserved');
      await page.evaluate(() => { window.__readerFixture.webviewFailure = true; });
      await open.click();
      await page.getByText('Source WebView is not ready.', { exact: true }).waitFor();
      await page.evaluate(() => { window.__readerFixture.webviewFailure = false; });
      await open.click();
      await page.getByText('Source WebView is not ready.', { exact: true }).waitFor({ state: 'detached' });
    } finally {
      await page.close();
    }
  }
  console.log('PASS: Reader source WebView action at reported and compact widths, keyboard, error, and retry.');
}
