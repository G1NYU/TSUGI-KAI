import { DetailBackButton } from '@/components/detail-back-button';
import { BeuiNavigation } from '@/components/beui/navigation';
import { useAction } from '@/lib/input';
import { SelectionGlide } from './selection-glide';
import { HoldConfirm, magneticAction } from '@/components/interaction-motion';
import { AppearanceTools } from './watch-appearance';
import { WatchIcon, navigationIcon, settingsIcon } from './watch-icons';
import { readWatchRatingFlags, writeWatchRatingFlag, WatchPosterCard, WatchRatingBadges, WatchRatingScope, type WatchRatingFlags } from './watch-rating-badges';
import { discordShareActions } from '@/components/media/discord-share';
import { watchShare } from '@/lib/discord-share-model';
import { useLatest } from '@/hooks/use-latest';
import { firstPublicPresenceArtwork } from '@/lib/presence-artwork';
import { ProviderMark, ProviderRating, providerMarkId } from '@/components/provider-mark';
import React from 'react';
import { WatchPosterSettings } from './watch-poster-settings';
import { WatchProfileAvatar,WatchProfilePicture } from './watch-profile-avatar';
import { AccountAvatarCircles } from '@/components/account-avatar-circles';
import { WatchHubChooser, type StreamingHubChoice } from './watch-hub-chooser';
import { writeWatchAvatar } from '@/lib/watch-profile-avatar';
import { writeWatchHomeLayout } from '@/lib/hosts/shell/watch-home-layout';
import { isWatchSearchSource, readWatchSearchSource, selectedWatchSearchSource, watchAddonDisplayName, writeWatchSearchSource } from '@/lib/hosts/shell/watch-search';
import { readMalPosterBadges, readPosterPattern, writeMalPosterBadges, writePosterPattern, watchPosterSources } from '@/lib/watch-poster-pattern';
import { StremioAccountImport, AddonLogo, importFailureText, manifestFailureText } from './stremio-account-import';
import { MdblistSettings } from './mdblist-settings';
import { inspectWatchSetup,watchConnectionsReady,WatchSetupGate,TmdbSettings,type WatchSetupCheck,type PreparedWatchEntry } from './watch-setup-gate';
import { MalAnimeLibrary, type AnimeLibraryNavigation } from './mal-anime-library';
import { WatchFollowingShelf } from './watch-following-shelf';
import { WatchSaved } from './watch-saved';
import { WatchTaste } from './watch-taste';
import { TasteClock, TasteGreeting } from './watch-taste-instruments';
import { WatchDoubleFeature } from './watch-double-feature';
import type { TimedFilm } from '@/lib/watch-double-feature';
import { readWatchFollowing, toggleWatchFollowing, watchFollowKey, watchFollowScope, type WatchFollow } from '@/lib/hosts/shell/watch-following';
import { WatchCatalogueBoard } from './watch-catalogue-board';
import type { WatchHistoryMenuDestination,WatchHistoryOpenMode } from './watch-next-episode-shelf';
import { WatchAsianDrama } from './watch-asian-drama';
import { WatchAmvLibrary } from './watch-amv-library';
import { WatchTitleContext } from './watch-title-context';
import { AnimeSeriesLinks } from './anime-series-links';
import { normalizeSeriesIntent, publicWatchMalId, type AnimeSeriesIntent } from '@/lib/anime-series-links';
import { WatchTitleTrailer } from './watch-title-trailer';
import { RefractSettings } from './refract-settings';
import { TraktSettings } from './trakt-settings';
import { TraktIcon } from '@/components/brand-icons';
import { SimklSettings, SimklTitleStatus, simklStatusLabel, simklStatusChoices } from './simkl-settings';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { TsugiBrand } from '@/components/tsugi-brand';
import { BrushHeart, TsugiIcon, TsugiWorkspaceSettingsIcon } from '@/components/tsugi-icons';
import { MovieGlyph } from '@/components/movie-icons';
import { FiArrowLeft, FiArrowUp, FiArrowDown, FiTrash2, FiRefreshCw, FiMoreHorizontal } from 'react-icons/fi';
import { MediaRow } from '@/components/media/media-row';
import { Artwork, PosterCard } from '@/components/media/cards';
import { useNear } from '@/hooks/use-in-view';
import { CardActionDropdown, TitleActionMenu,type CardContextAction } from '@/components/media/card-context-menu';
import { TsugiRail } from './tsugi-rail';
import { readWatchArtworkCandidates, rememberWatchArtwork, watchImdbBackdrop } from '@/lib/hosts/shell/watch-artwork';
import { listWatchCollections,setWatchCollection,loadPosterPattern,savePosterPattern,mdblistStatus,refractStatus,refractWatchlist,simklStatus,simklSetListStatus,simklTitleSupported,simklCompletionSupported,simklSendCompletion,simklTitleState,type SimklTitleState,type WatchCollections,type WatchCollection,type WatchCollectionItem } from '@/lib/hosts/shell/stremio';
import { createPortal } from 'react-dom';
import { useDesktopArea, type WatchEntryPane } from '@/lib/desktop-area';
import { settings, useSetting } from '@/lib/settings';
import { amvsEnabledNow, useAmvsEnabled } from '@/lib/amv-preferences';
import { WatchPlaybackSettings, isWatchPlaybackSection, type WatchPlaybackSection } from '@/app/settings/page';
import { AddonVersionList,StreamBackdrop,StreamTitleStrip } from '@/features/versions/addon-versions';
import { chooseAutoplayVersion } from '@/lib/hosts/shell/watch-autoplay';
import { readContinuityPreference } from '@/lib/hosts/shell/watch-version-preference';
import { reconcileProgressiveStreamGroups } from '@/lib/hosts/shell/watch-stream-progress';
import { isWatchMovie, titleIdentityRoutes, mergeAliasMetadata, watchVideoRoutes } from '@/lib/hosts/shell/watch-identities';
import { refractTitleIds } from '@/lib/hosts/shell/refract-playback-identity';
import './stremio-workspace.css';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { SourceHealthBadge, SourceHealthCheck } from './source-health';
import { healthSource, readHealthFailure, sourceHealth } from '@/lib/source-health';
import { AddonError, retryAddonImport, cancelAddonImport, type ImportResult, listAddons, reviewAddon, configureAddon, reviewAddonReplacement, mutateAddon, cancelAddonReview, loadAddonCatalog, listAddonProfiles, mutateAddonProfile, type ProfileState, type ProfileMutation, type AddonSource, type AddonReview, type CatalogPage, type Mutation, loadAddonMetadata, loadAddonOptions, beginAddonStreams, pollAddonStreams, cancelAddonStreams, retryAddonStreams, type AddonStreamGroup, type AddonMetadata, type AddonVideo, type AddonOptions, listWatchHistory, completeWatch, removeWatchHistory, type WatchPlayback, type WatchPlaybackReturn, type WatchProgress, type WatchHistoryEntry, loadTmdbTitle, loadTmdbIdentity, loadTmdbSeason, type TmdbTitle, type TmdbEpisode, type VideoRoute } from '@/lib/hosts/shell/stremio';

function WatchSearchSourceSetting({profileId,sources,busy}:{profileId:number;sources:AddonSource[];busy:boolean}){
  const [choice,setChoice]=React.useState(()=>readWatchSearchSource(profileId));
  const [failed,setFailed]=React.useState(false);
  const options=sources.filter(isWatchSearchSource);
  const selected=selectedWatchSearchSource(sources,choice);
  const value=choice?(selected?String(selected.sourceId):'unavailable'):'all';
  return <div className="tsugi-watch-form-stack" data-ui="watch-search-source-setting">
    <label><Trans>Search source</Trans><select className="tsugi-menu-select" value={value} disabled={busy} onChange={event=>{
      const source=options.find(option=>String(option.sourceId)===event.target.value);
      if(event.target.value!=='all'&&!source)return;
      const next=source?{sourceId:source.sourceId,manifestId:source.manifest.id}:null;
      try{writeWatchSearchSource(profileId,next);setChoice(next);setFailed(false);}catch{setFailed(true);}
    }}>
      <option value="all"><Trans>All sources</Trans></option>
      {choice&&!selected&&<option value="unavailable" disabled><Trans>Selected addon unavailable</Trans></option>}
      {options.map(source=><option key={source.sourceId} value={source.sourceId}>{watchAddonDisplayName(source,sources)}</option>)}
    </select></label>
    <p><Trans>All sources searches the built-in providers and installed metadata addons. Choosing one addon uses only its configured search catalogues. Playback sources stay unchanged.</Trans></p>
    {failed&&<p role="alert"><Trans>Search source could not be saved.</Trans></p>}
  </div>;
}

/** Keep the stable row/focus target mounted, but compose artwork only near the viewport. */
function EpisodeArtwork({sources}:{sources:string[]}){
  const [ref,near]=useNear<HTMLSpanElement>('250px');
  return <span ref={ref} className="absolute inset-0">{near&&<Artwork eager nativeImage src={sources} alt=""/>}</span>;
}

function feedback(reason: unknown) {
  const code=reason instanceof AddonError?reason.code:'request';
  const manifestReason=manifestFailureText(code);
  if(manifestReason)return manifestReason;
  switch(code){
    case 'invalid-endpoint': return t`Paste a configured HTTPS or stremio:// manifest link ending in /manifest.json.`;
    case 'configuration-required': return t`Configure this addon with its provider first, then paste its configured link.`;
    case 'replacement-origin':return t`The new link must belong to the same addon provider.`;
    case 'replacement-identity':return t`The new manifest identifies a different addon. The installed addon is unchanged.`;
    case 'not-configurable':return t`This addon does not offer a configuration page.`;
    case 'configure-open-failed':return t`The configuration page could not open in your browser.`;
    case 'duplicate': return t`This configured addon is already installed.`;
    case 'expired-review': return t`This review expired. Review the manifest again.`;
    case 'auth': return t`The addon rejected the request. Check its configuration.`;
    case 'rate': return t`The addon is limiting requests. Try again later.`;
    case 'source-limit': return t`Each profile supports up to 128 addons.`;
    case 'profile-limit': return t`You can create up to six profiles.`;
    case 'duplicate-profile': return t`A profile already uses that name.`;
    case 'invalid-profile-name': return t`Enter a valid profile name.`;
    case 'profile-changed': return t`The active profile changed. Refresh before continuing.`;
    case 'profile-store': case 'profile-store-limit': return t`The protected profile store could not be read or saved. Existing saved data has not been reset.`;
    case 'profile-confirmation': return t`Type the exact profile name before deleting it.`;
    case 'active-profile': return t`Switch to another profile before deleting this one.`;
    case 'mal-invalid': return t`The anime collection contains invalid data. No import was applied.`;
    case 'mal-limit': return t`The anime collection exceeds the local storage limit.`;
    case 'watch-history-changed':return t`Watch history changed. Refresh the list and choose the item again.`;
    case 'simkl-invalid-title':case 'simkl-unmatched':return t`SIMKL could not match this exact title.`;
    case 'simkl-disconnected':return t`Connect SIMKL for this Watch profile first.`;
    case 'simkl-invalid-status':return t`That SIMKL status does not apply to this title.`;
    case 'simkl-rate':return t`SIMKL is limiting requests. Try again later.`;
    case 'simkl-auto-pending':return t`This event is queued for automatic SIMKL tracking. Check Connections for its status.`;
    case 'simkl-auto-review':return t`This event needs review in SIMKL Connections before another explicit send.`;
    case 'simkl-auth':return t`SIMKL authorization needs attention in Connections.`;
    case 'simkl-network':return t`SIMKL could not be reached. Local Watch history is unchanged.`;
    case 'refract-unmatched':return t`Refract could not match this exact title.`;
    case 'refract-disconnected':return t`Connect Refract for this Watch profile first.`;
    case 'account-auth': return t`The account service refused sign-in or access. Check your credentials and try again.`;
    case 'account-request': case 'account-response': return t`The account service returned an unsupported response. No addons were imported.`;
    case 'unsupported-resource': return t`This addon does not declare support for that title or video identity.`;
    case 'invalid-item': case 'item-limit': return t`The addon returned an invalid or oversized item response.`;
    case 'locked-remote-profile': return t`This Nuvio profile is protected. Choose an unlocked profile instead.`;
    case 'import-limit': return t`The account addon list exceeds the import limit.`;
    case 'import-selection': return t`Select compatible addons within the available profile slots.`;
    default: return t`The request could not be confirmed. Refresh the installed list before retrying an installation or change.`;
  }
}
type WatchPane = WatchPlaybackSection|'hubs'|'home'|'discover'|'taste'|'calendar'|'continue'|'addons'|'stremio'|'nuvio'|'manual'|'plugins'|'profile'|'artwork'|'mdblist'|'tmdb'|'history'|'favorites'|'queue'|'following'|'refract'|'simkl'|'trakt'|'anime'|'anime-import'|'asian-drama'|'amvs';

const WATCH_HUB_PANES:readonly WatchPane[]=['hubs','home','discover','taste','calendar','continue','anime','asian-drama','amvs','history','favorites','queue','following'];

function watchSourceHealth(profileId: number, source: AddonSource) {
  return healthSource('watch', [profileId, source.sourceId, source.manifest.version], source.manifest.name, source.enabled);
}
function defaultHealthCatalogue(source: AddonSource) {
  return source.manifest.catalogs.find(catalog => catalog.extras.every(extra => !extra.required || extra.name === 'skip'));
}
function watchHealthFailure(reason: unknown) {
  return readHealthFailure('watch', reason instanceof AddonError ? reason.code : reason);
}

export type WatchBrowseLayout = 'profiles' | 'setup' | 'hubs' | 'rail';

export function StremioAddonSettings({workspace=false,onBrowseLayout,initialProfileId,onProfileSelected,onHubSelected,onPlay,returnedPlayback,historyActive=false,setupConnections=false,initialPane='addons',initialAnimeSearch='',openServer,preparedEntry}:{preparedEntry?:PreparedWatchEntry;onBrowseLayout?:(layout:WatchBrowseLayout)=>void;initialProfileId?:number;onProfileSelected?:(id:number|undefined)=>void;onHubSelected?:(pane:'home'|'anime')=>void;workspace?:boolean;openServer?:()=>void;onPlay?:(playback:WatchPlayback)=>void;returnedPlayback?:WatchPlaybackReturn|null;historyActive?:boolean;setupConnections?:boolean;initialPane?:WatchEntryPane;initialAnimeSearch?:string}={}){
  const desktopArea=useDesktopArea();
  const prepared=preparedEntry&&'state' in preparedEntry?preparedEntry:undefined;
  const preparedMatches=!!prepared&&prepared.state.activeProfileId===initialProfileId;
  const [autoPlayFirst]=useSetting(settings.playback.autoPlayFirst);
  const [maxQuality]=useSetting(settings.playback.watchAutoplayMaxQuality);
  const [maxSizeGb]=useSetting(settings.playback.watchAutoplayMaxSizeGb);
  const [autoTrailer,setAutoTrailer]=useSetting(settings.interface.watchTitleTrailer);
  const [manualTrailer,setManualTrailer]=React.useState(false);
  const [boardSearch,setBoardSearch]=React.useState('');
  const [boardSearchKind,setBoardSearchKind]=React.useState<'movie'|'series'>();
  const [animeSearch,setAnimeSearch]=React.useState(initialAnimeSearch);
  const animeNavigation=React.useRef<AnimeLibraryNavigation>(null);
  const [animeNestedView,setAnimeNestedView]=React.useState(false);
  const [searchMount,setSearchMount]=React.useState<HTMLDivElement|null>(null);
  const [homeLayoutMount,setHomeLayoutMount]=React.useState<HTMLDivElement|null>(null);
  const [entered,setEntered]=React.useState(workspace&&initialProfileId!==undefined&&(!prepared||preparedMatches));
  const amvsEnabled=useAmvsEnabled();
  const [requestedPane,setPane]=React.useState<WatchPane>(initialPane);
  const pane=requestedPane==='amvs'&&!amvsEnabled?'home':requestedPane;
  const inSettings=!WATCH_HUB_PANES.includes(pane);
  const workspaceContent=React.useRef<HTMLDivElement>(null);
  const scrollSettings=workspace&&!!onPlay&&inSettings;
  React.useLayoutEffect(()=>{
    // Watch browsing and settings share a scroller, not a reading position.
    // Reset after the new pane commits, before Chrome paints a clamped offset.
    if(scrollSettings)workspaceContent.current?.closest('.tsugi-direct-watch')?.scrollTo({top:0,behavior:'instant'});
  },[pane,scrollSettings]);
  // A deep link applies to the initial entry. Explicit profile selection
  // from the playable workspace must return to the destination chooser.
  const profileEntryPane=React.useRef<WatchPane>(initialPane);
  const settingsReturnPane=React.useRef<WatchPane>('home');
  React.useEffect(()=>{
    if(amvsEnabled)return;
    if(requestedPane==='amvs')setPane('home');
    if(settingsReturnPane.current==='amvs')settingsReturnPane.current='home';
  },[amvsEnabled,requestedPane]);
  const [hubChoice,setHubChoice]=React.useState<StreamingHubChoice>('standalone');
  const [creating,setCreating]=React.useState(false);
  const titleId=React.useId();
  const [profileState,setProfileState]=React.useState<ProfileState|null>(prepared?.state??null);
  const [profileReady,setProfileReady]=React.useState(!!prepared);
  const [setupVerified,setSetupVerified]=React.useState<number|undefined>(preparedMatches&&prepared?.check&&watchConnectionsReady(prepared.check)?prepared.state.activeProfileId:undefined);
  const [setupCheck,setSetupCheck]=React.useState<WatchSetupCheck|undefined>(prepared?.check);
  const [profileName,setProfileName]=React.useState('');
  const [renameName,setRenameName]=React.useState('');
  const [,setAvatarRevision]=React.useState(0);
  const [deleteId,setDeleteId]=React.useState(0);
  const [deleteName,setDeleteName]=React.useState('');
  const profileId=profileState?.activeProfileId;
  React.useEffect(()=>{if(entered&&profileId!==undefined&&setupVerified===profileId&&(pane==='home'||pane==='anime'&&!animeSearch))onHubSelected?.(pane);},[entered,pane,profileId,setupVerified,onHubSelected,animeSearch]);
  const [protectedPoster,setProtectedPoster]=React.useState<{profileId:number;capability?:string;unavailable?:boolean}|null>(null);
  React.useEffect(()=>{
    if(!workspace||!profileReady||profileId===undefined)return;
    let active=true;
    void loadPosterPattern(profileId).then(capability=>{if(active)setProtectedPoster({profileId,capability});},
      ()=>{if(active)setProtectedPoster({profileId,unavailable:true});});
    return ()=>{active=false;};
  },[workspace,profileReady,profileId]);
  const nativePoster=protectedPoster?.profileId===profileId?protectedPoster:null;
  // Preserve existing key-free configurations on upgrade until the user
  // replaces or clears them. New configurations are native-only.
  const posterPattern=nativePoster?.capability??readPosterPattern(profileId);
  const [malPosterOverride,setMalPosterOverride]=React.useState<{profileId:number;enabled:boolean}>();
  const showMalBadges=malPosterOverride?.profileId===profileId&&malPosterOverride?malPosterOverride.enabled:readMalPosterBadges(profileId);
  const [ratingOverrides,setRatingOverrides]=React.useState<{profileId:number;flags:WatchRatingFlags}>();
  const ratingFlags=ratingOverrides&&ratingOverrides.profileId===profileId?ratingOverrides.flags:readWatchRatingFlags(profileId);
  const activeProfile=profileState?.profiles.find(p=>p.profileId===profileId);
  React.useEffect(()=>{setRenameName(activeProfile?.name??'');},[profileId,activeProfile?.name]);
  const deleteTarget=profileState?.profiles.find(p=>p.profileId===deleteId&&p.profileId!==profileId);
  const [importActive,setImportActive]=React.useState(false);
  const [url,setUrl]=React.useState('');
  const [consent,setConsent]=React.useState(false);
  const [review,setReview]=React.useState<AddonReview|null>(null);
  const [configureId,setConfigureId]=React.useState<number|null>(null);
  const [replacement,setReplacement]=React.useState<AddonReview|null>(null);
  const [replacementUrl,setReplacementUrl]=React.useState('');
  const [replacementConsent,setReplacementConsent]=React.useState(false);
  const [sources,setSources]=React.useState<AddonSource[]>(prepared?.sources??[]);
  React.useEffect(() => {
    if (profileReady && profileId !== undefined) sourceHealth.publish('watch', sources.map(source => watchSourceHealth(profileId, source)));
  }, [profileId, profileReady, sources]);
  const [busy,setBusy]=React.useState(false);
  const [error,setError]=React.useState(preparedEntry&&'error' in preparedEntry?feedback(preparedEntry.error):'');
  const [importReport,setImportReport]=React.useState<{profileId:number;result:ImportResult}|null>(null);
  const importedCount=importReport?.result.historyImport?.imported??0;
  const [notice,setNotice]=React.useState('');
  const closeManualTrailer=React.useCallback((unavailable=false)=>{
    setManualTrailer(false);
    if(unavailable)setNotice(t`Trailer playback is unavailable. Try Open on YouTube from the title menu.`);
  },[]);
  const [collectionState,setCollectionState]=React.useState<{profileId:number;data:WatchCollections}|null>(null);
  const collections=collectionState?.profileId===profileId?collectionState?.data:undefined;
  const savedFollowing=React.useMemo(()=>{
    if(!profileReady||profileId===undefined)return [];
    try{return readWatchFollowing(localStorage,profileId);}catch{return [];}
  },[profileId,profileReady]);
  const [followingState,setFollowingState]=React.useState<{profileId:number;rows:WatchFollow[]}>();
  const following=profileReady&&followingState?.profileId===profileId?followingState?.rows??savedFollowing:savedFollowing;
  const followOrigin=React.useRef<WatchCollectionItem|null>(null);

  const [trackerConnections,setTrackerConnections]=React.useState<{profileId:number;pane:WatchPane;refract:boolean;simkl:boolean;mdblist:boolean}|null>(null);
  const directWatch=!!onPlay;
  React.useEffect(()=>{
    if(!entered||!directWatch||!profileReady||profileId===undefined||setupVerified!==profileId)return;
    let live=true;
    void Promise.all([
      refractStatus(profileId).then(value=>value.connected,()=>false),
      appBridge()?.simkl===true?simklStatus(profileId).then(value=>value.connected,()=>false):Promise.resolve(false),
      ratingFlags.mdblist?mdblistStatus(profileId).catch(()=>false):Promise.resolve(false)
    ]).then(([refract,simkl,mdblist])=>{if(live)setTrackerConnections({profileId,pane,refract,simkl,mdblist});});
    return()=>{live=false;};
  },[entered,directWatch,profileReady,profileId,setupVerified,pane,ratingFlags.mdblist]);
  const activeTrackers=trackerConnections?.profileId===profileId&&trackerConnections?.pane===pane?trackerConnections:null;
  React.useEffect(()=>{if(!entered||!onPlay||profileId===undefined||setupVerified!==profileId)return;let live=true;void listWatchCollections(profileId).then(data=>{if(live)setCollectionState({profileId,data});}).catch(()=>{});return ()=>{live=false;};},[entered,profileId,setupVerified,onPlay]);
  const [title,setTitle]=React.useState<CatalogPage['items'][number]|null>(null);
  const [seriesLinks,setSeriesLinks]=React.useState<AnimeSeriesIntent|null>(null);
  const [details,setDetails]=React.useState<AddonMetadata|null>(null);
  const [titleLoading,setTitleLoading]=React.useState(false);
  const titleRequest=React.useRef<object|null>(null);
  const [tmdbSelectionId,setTmdbSelectionId]=React.useState<string>();
  const [cinemaArt,setCinema]=React.useState<{key:string;title:TmdbTitle}|null>(null);
  const [seasonArtwork,setSeasonArt]=React.useState<{key:string;episodes:TmdbEpisode[]}|null>(null);
  const [episodeHistory,setEpisodeHistory]=React.useState<{profileId:number;entries:WatchHistoryEntry[]}|null>(null);
  const [videoId,setVideoId]=React.useState('');
  const [seasonChoice,setSeasonChoice]=React.useState<string|null>(null);
  const [detailTab,setDetailTab]=React.useState<'episodes'|'cast'|'details'|'related'|null>(null);
  const [episodeFilter,setEpisodeFilter]=React.useState<'all'|'unwatched'|'watched'>('all');
  const [sourceOpen,setSourceOpen]=React.useState(false);
  const sourceTrigger=React.useRef<HTMLElement|null>(null);
  const streamRequest=React.useRef<{profileId:number;queryId?:number;cancelled:boolean}|null>(null);
  const [streamPending,setStreamPending]=React.useState<number|null>(null);
  const streamBack=React.useRef<HTMLButtonElement>(null);
  const streamDialog=React.useRef<HTMLElement>(null);
  const browseTrigger=React.useRef<HTMLElement|null>(null);
  const browseScroll=React.useRef<{element:Element;top:number;left:number}[]>([]);
  const handledReturn=React.useRef<WatchPlaybackReturn|null>(null);
  const [resumeEntry,setResumeEntry]=React.useState<WatchProgress|null>(null);
  const [options,setOptions]=React.useState<({sourceId:number;subtitles:boolean}&AddonOptions)|null>(null);
  const [streamGroups,setStreamGroups]=React.useState<AddonStreamGroup[]|null>(null);
  const [automatic,setAutomatic]=React.useState(false);
  const detailRef=React.useRef<HTMLElement>(null);
  React.useEffect(()=>{
    if(automatic&&title){const detail=detailRef.current;if(!streamDialog.current)detail?.focus({preventScroll:true});const scroll=detail?.closest('.tsugi-direct-watch');if(scroll)scroll.scrollTo({top:0});else detail?.scrollIntoView({block:'start'});}
  },[automatic,title]);
  const mounted=React.useRef(false);
  const flight=React.useRef(false);
  const pending=React.useRef<{profileId:number;reviewId:number}|null>(null);
  const blocked=busy||!profileReady||profileId===undefined;
  const manualBlocked=blocked||importActive;

  async function run(work:()=>Promise<void>){
    if(flight.current)return;
    flight.current=true;setBusy(true);setError('');setNotice('');
    try{await work();}catch(reason){if(mounted.current)setError(feedback(reason));}
    finally{flight.current=false;if(mounted.current)setBusy(false);}
  }
  React.useEffect(()=>{
    mounted.current=true;
    if(preparedEntry){
      if(prepared)onProfileSelected?.(preparedMatches?prepared.state.activeProfileId:undefined);
    }else void run(async()=>{
      const state=await listAddonProfiles();
      if(!mounted.current)return;
      // A remembered profile indicates an entry preference, not verified
      // credentials. Do not mount either chooser until native state agrees.
      const reentry=initialProfileId===state.activeProfileId;
      if(initialProfileId!==undefined&&!reentry){setEntered(false);onProfileSelected?.(undefined);}
      await reloadProfiles(state,reentry);
      if(mounted.current&&reentry){setEntered(true);onProfileSelected?.(state.activeProfileId);}
    });
    return ()=>{mounted.current=false;stopStreams(true,false);const current=pending.current;pending.current=null;if(current)void cancelAddonReview(current.profileId,current.reviewId).catch(()=>{});};
  },[]);
  const stopStreams=React.useCallback((cancelNative=true,update=true)=>{
    const request=streamRequest.current;streamRequest.current=null;
    if(request){request.cancelled=true;if(cancelNative&&request.queryId!==undefined)void cancelAddonStreams(request.profileId,request.queryId).catch(()=>{});}
    if(update)setStreamPending(null);
  },[]);
  const closeStreams=React.useCallback(()=>{
    if(flight.current)return;
    stopStreams();setSourceOpen(false);
    requestAnimationFrame(()=>{
      const trigger=sourceTrigger.current;
      if(trigger?.isConnected&&trigger.getClientRects().length&&!trigger.closest('[hidden],[inert]')&&!trigger.matches(':disabled'))trigger.focus({preventScroll:true});
      else detailRef.current?.focus({preventScroll:true});
    });
  },[stopStreams]);
  React.useEffect(()=>{
    if(!automatic||!sourceOpen||!historyActive)return;
    const dialog=streamDialog.current;
    if(!dialog)return;
    const focusBack=()=>{
      const back=streamBack.current;
      if(back&&!back.disabled)back.focus({preventScroll:true});
      else dialog.focus({preventScroll:true});
    };
    focusBack();
    // A responsive filter control can disappear at a breakpoint while it
    // owns focus. Keep keyboard navigation on the stream page in that case.
    let frame=0;
    const resize=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(!dialog.isConnected)return;
        const active=document.activeElement;
        if(active===document.body||active===document.documentElement||
          (active instanceof HTMLElement&&dialog.contains(active)&&active.getClientRects().length===0))focusBack();
      });
    };
    const keydown=(event:KeyboardEvent)=>{
      if(event.key!=='Escape'||event.isComposing||!dialog.isConnected)return;
      if(dialog.querySelector('[data-ui="stream-provider-trigger"][aria-expanded="true"]')&&document.activeElement?.closest('[data-ui="stream-provider-picker"]'))return;
      const active=document.activeElement;
      // Only own Escape while focus is here or has fallen back to the
      // document during responsive reflow; leave other dialogs alone.
      if(active!==document.body&&active!==document.documentElement&&!dialog.contains(active))return;
      event.preventDefault();
      event.stopPropagation();
      closeStreams();
    };
    window.addEventListener('resize',resize);
    window.addEventListener('keydown',keydown,true);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener('resize',resize);
      window.removeEventListener('keydown',keydown,true);
    };
  },[automatic,sourceOpen,historyActive,closeStreams]);
  function clearTitle(){followOrigin.current=null;setSeriesLinks(null);setManualTrailer(false);titleRequest.current=null;setTitleLoading(false);setTmdbSelectionId(undefined);stopStreams();setCinema(null);setSeasonArt(null);setTitle(null);setDetails(null);setVideoId('');setSeasonChoice(null);setDetailTab(null);setEpisodeFilter('all');setSourceOpen(false);setOptions(null);setResumeEntry(null);setStreamGroups(null);setAutomatic(false);}
  function rememberBrowse(opener?:HTMLElement){
    browseTrigger.current=opener??(document.activeElement instanceof HTMLElement?document.activeElement:null);
    const ancestors:Element[]=[];
    for(let element=browseTrigger.current?.parentElement;element;element=element.parentElement)ancestors.push(element);
    if(document.scrollingElement&&!ancestors.includes(document.scrollingElement))ancestors.push(document.scrollingElement);
    browseScroll.current=ancestors.map(element=>({element,top:element.scrollTop,left:element.scrollLeft}));
  }
  function closeTitle(){
    clearTitle();
    requestAnimationFrame(()=>{
      for(const {element,top,left} of browseScroll.current)if(element.isConnected){element.scrollTop=top;element.scrollLeft=left;}
      const opener=browseTrigger.current;
      // The Search button is portalled and briefly unmounted while title
      // details own the workspace. Its stable ID follows the logical opener.
      const remounted=opener?.id?document.getElementById(opener.id):null;
      const target=opener?.isConnected?opener:remounted;
      if(target?.getClientRects().length&&!target.matches(':disabled'))target.focus({preventScroll:true});
    });
  }
  useAction('back',input=>{
    if(!input.startsWith('Gamepad')||!title)return false;
    if(flight.current)return; // A disabled Back control is not a request to leave the app.
    if(sourceOpen)closeStreams();
    else closeTitle();
  },workspace&&!!onPlay&&historyActive&&!!title);
  function seasonOf(video:AddonVideo){return video.season===null?'other':String(video.season);}
  function showSources(trigger:HTMLElement|null=document.activeElement instanceof HTMLElement?document.activeElement:null){
    sourceTrigger.current=trigger;
    setSourceOpen(true);
  }
  function revealAddonPanel(id:number){
    requestAnimationFrame(()=>document.getElementById(titleId+'-configure-'+id)?.querySelector('h4')?.scrollIntoView({block:'nearest'}));
  }
  function clearReview(){const previous=pending.current;pending.current=null;setReview(null);setUrl('');setConsent(false);setConfigureId(null);setReplacement(null);setReplacementUrl('');setReplacementConsent(false);return previous;}
  async function reloadProfiles(next?:ProfileState,verifyEntry=entered){
    setSetupVerified(undefined);setSetupCheck(undefined);setProfileReady(false);setProtectedPoster(null);setSources([]);clearTitle();
    const result=next??await listAddonProfiles();
    if(!mounted.current)return;
    setProfileState(result);
    const id=result.activeProfileId;
    const sourceRequest=listAddons(id);
    const [rows,check]=await Promise.all([sourceRequest,
      workspace&&(directWatch||setupConnections)&&verifyEntry?inspectWatchSetup(id,sourceRequest):undefined]);
    if(mounted.current){
      if(check){
        setSetupCheck(check);
        if(watchConnectionsReady(check))setSetupVerified(id);
      }
      setSources(rows);setProfileReady(true);
    }
  }
  async function refreshProfiles(){
    await run(async()=>{
      const previous=clearReview();
      if(previous)await cancelAddonReview(previous.profileId,previous.reviewId).catch(()=>{});
      await reloadProfiles();
    });
  }
  async function changeProfile(action:ProfileMutation,enter=false){
    if(flight.current||!profileState)return;
    await run(async()=>{
      if(action.kind==='profile-rename'){
        // A rename changes only the stored display name, not the active
        // profile, its source registry or verified connection setup.
        const result=await mutateAddonProfile(action);
        if(!mounted.current)return;
        setProfileState(result);
        setNotice(t`Profile renamed.`);
        return;
      }
      const previous=clearReview();
      if(previous)await cancelAddonReview(previous.profileId,previous.reviewId).catch(()=>{});
      setSetupVerified(undefined);setProfileReady(false);setSources([]);clearTitle();
      let result=await mutateAddonProfile(action);
      if (result.activeProfileId !== profileId) sourceHealth.publish('watch', []);
      if(action.kind==='profile-remove'){try{writeWatchAvatar(action.profileId,null);}catch{/* A retired native profile ID is never reassigned. */}try{writeWatchHomeLayout(action.profileId,null);}catch{/* A retired profile cannot reuse this layout. */}try{writeWatchSearchSource(action.profileId,null);}catch{/* A retired profile cannot reuse this preference. */}}
      if(!mounted.current)return;
      if(enter&&action.kind==='profile-create'){
        const created=result.profiles.find(p=>!profileState.profiles.some(old=>old.profileId===p.profileId));
        if(!created)throw new AddonError('invalid-response');
        setProfileState(result);
        result=await mutateAddonProfile({kind:'profile-switch',profileId:created.profileId});
        if(!mounted.current)return;
      }
      setProfileName('');setDeleteId(0);setDeleteName('');
      await reloadProfiles(result,entered||enter);
      if(mounted.current&&(enter||onPlay&&action.kind==='profile-switch'))onProfileSelected?.(result.activeProfileId);
      if(mounted.current&&enter){setCreating(false);setPane(profileEntryPane.current);setEntered(true);}

    });
  }
  function updateSources(next:AddonSource[],id:number){setSources(next);setProfileState(old=>old?{...old,profiles:old.profiles.map(p=>p.profileId===id?{...p,sourceCount:next.length}:p)}:null);clearTitle();}
  async function inspect(){
    const candidate=url.trim();
    if(!candidate||!consent||flight.current||profileId===undefined||!profileReady||importActive)return;
    setUrl('');setConsent(false);setReview(null);pending.current=null;
    await run(async()=>{
      const next=await reviewAddon(profileId,candidate);
      if(!mounted.current){void cancelAddonReview(profileId,next.reviewId).catch(()=>{});return;}
      pending.current={profileId,reviewId:next.reviewId};setReview(next);
    });
  }
  async function closeConfiguration(){
    if(flight.current)return;
    const previous=clearReview();
    if(previous)await run(async()=>{await cancelAddonReview(previous.profileId,previous.reviewId);});
  }
  async function openConfiguration(sourceId:number){
    if(blocked||flight.current||profileId===undefined)return;
    const previous=clearReview();clearTitle();setConfigureId(sourceId);revealAddonPanel(sourceId);
    await run(async()=>{
      if(previous)await cancelAddonReview(previous.profileId,previous.reviewId);
      await configureAddon(profileId,sourceId);
    });
  }
  async function inspectReplacement(sourceId:number){
    const candidate=replacementUrl.trim();
    if(blocked||flight.current||profileId===undefined||configureId!==sourceId||!candidate||!replacementConsent)return;
    setReplacementUrl('');setReplacementConsent(false);setReplacement(null);pending.current=null;
    await run(async()=>{
      const next=await reviewAddonReplacement(profileId,sourceId,candidate);
      if(!mounted.current){void cancelAddonReview(profileId,next.reviewId).catch(()=>{});return;}
      pending.current={profileId,reviewId:next.reviewId};setReplacement(next);
    });
  }
  async function updateConfiguration(action:Extract<Mutation,{kind:'replace-source'|'refresh-source'}>){
    if(blocked||flight.current||profileId===undefined)return;
    setReplacement(null);pending.current=null;
    await run(async()=>{
      const next=await mutateAddon(profileId,action);
      if(mounted.current){updateSources(next,profileId);clearReview();setNotice(t`Addon settings updated.`);}
    });
  }
  async function change(action:Mutation){
    if(flight.current||profileId===undefined||!profileReady)return;
    if(action.kind==='install'){setReview(null);pending.current=null;}
    const previous=configureId!==null?clearReview():null;
    await run(async()=>{if(previous)await cancelAddonReview(previous.profileId,previous.reviewId);const next=await mutateAddon(profileId,action);if(mounted.current){updateSources(next,profileId);if(action.kind==='install'&&workspace&&onPlay)setPane('home');}});
  }
  async function cancel(){
    const current=pending.current;if(!current||flight.current)return;
    setReview(null);pending.current=null;
    await run(async()=>{await cancelAddonReview(current.profileId,current.reviewId);});
  }
  async function checkWatchSource(owner: AddonSource) {
    const target = defaultHealthCatalogue(owner);
    if (!target || !owner.enabled || flight.current || !profileReady || profileId === undefined) return;
    await run(async () => {
      const finish = sourceHealth.start(watchSourceHealth(profileId, owner), 'catalogue');
      try {
        await loadAddonCatalog(profileId, { kind:'catalog', sourceId:owner.sourceId, mediaType:target.mediaType, catalogId:target.id,
          extras: target.extras.some(extra => extra.name === 'skip' && extra.required) ? { skip: '0' } : {} });
        finish(mounted.current ? 'online' : undefined);
      } catch (reason) { finish(mounted.current ? watchHealthFailure(reason) : undefined); }
    });
  }
  type Title=CatalogPage['items'][number];
  function savedIn(collection:WatchCollection,item:WatchCollectionItem){return !!collections?.[collection].some(row=>row.id===item.id&&row.mediaType===item.mediaType);}
  async function changeCollection(collection:WatchCollection,item:WatchCollectionItem,enabled:boolean,position?:number){
    if(profileId===undefined||!profileReady||!collections||flight.current)return false;
    let confirmed=false;
    await run(async()=>{
      const data=await setWatchCollection(profileId,collection,{id:item.id,mediaType:item.mediaType,name:item.name,poster:item.poster,background:item.background},enabled,position);
      if(!mounted.current)return;
      setCollectionState({profileId,data});
      confirmed=data[collection].some(row=>row.id===item.id&&row.mediaType===item.mediaType)===enabled;
    });
    return confirmed;
  }
  async function addDoubleFeature(films:readonly TimedFilm[]){
    if(profileId===undefined||!profileReady||!collections||flight.current||films.length!==2)return {queued:0,complete:false};
    let queued=0;
    await run(async()=>{
      let queue=collections.queue;
      for(const film of films){
        if(!mounted.current)return;
        const contains=(row:WatchCollectionItem)=>row.mediaType==='movie'&&[film.id,film.imdbId,...(film.identities??[])].includes(row.id);
        if(!queue.some(contains)){
          const data=await setWatchCollection(profileId,'queue',{id:film.id,mediaType:film.mediaType,name:film.name,poster:film.poster,background:film.background},true);
          if(!mounted.current)return;
          setCollectionState({profileId,data});
          queue=data.queue;
        }
        if(!queue.some(contains))return;
        queued++;
      }
    });
    return {queued,complete:queued===films.length};
  }
  function toggleCollection(collection:WatchCollection,item:WatchCollectionItem){
    return changeCollection(collection,item,!savedIn(collection,item));
  }
  function changeFollowing(entry:WatchFollow){
    if(profileId===undefined||!profileReady||flight.current)return;
    try{
      const changed=toggleWatchFollowing(localStorage,profileId,entry);
      setFollowingState({profileId,rows:changed.rows});
      setNotice(changed.enabled?(entry.scope==='anime'?t`Added to Followed anime.`:t`Added to Followed movies & TV.`):t`Title unfollowed.`);
    }catch{setNotice(t`Could not update followed titles on this device. Your list is unchanged.`);}
  }
  function toggleTitleFollowing(item:WatchCollectionItem,anime=pane==='anime'){
    const scope=watchFollowScope(item,anime);
    if(scope)changeFollowing({...item,scope});
  }
  function cardActions(item:WatchCollectionItem,aliases:VideoRoute[]=[],showConnections=false,followTarget=item):CardContextAction[]{
    const actions:CardContextAction[]=(['favorites','queue'] as const).map(collection=>{
      const saved=savedIn(collection,item);
      return {id:collection,selected:saved,label:collection==='favorites'?(saved?t`Remove from favorites`:t`Add to favorites`):(saved?t`Remove from queue`:t`Add to queue`),disabled:busy||!collections,run:()=>void toggleCollection(collection,{id:item.id,mediaType:item.mediaType,name:item.name,poster:item.poster,background:item.background})};
    });
    if(profileId===undefined||!profileReady)return actions;
    const id=profileId;
    const followScope=watchFollowScope(followTarget,pane==='anime');
    if(onPlay&&followScope){
      const already=following.find(row=>watchFollowKey(row)===watchFollowKey(followTarget));
      actions.push({id:'follow',icon:'bookmark',selected:!!already,label:already?t`Unfollow`:t`Follow`,disabled:busy,
        run:()=>changeFollowing(already??{...followTarget,scope:followScope})});
    }
    const routes=[{mediaType:item.mediaType,videoId:item.id},...aliases];
    actions.push(...discordShareActions(watchShare(item,aliases,pane==='anime'),id));
    const refractRoute=routes.find(route=>['movie','series'].includes(route.mediaType)&&(/^(?:imdb:)?tt[0-9]{1,12}$/.test(route.videoId)||(route.mediaType==='movie'?/^tmdb:movie:[1-9][0-9]{0,9}$/:/^(?:tmdb:tv|tvdb):[1-9][0-9]{0,9}$/).test(route.videoId)));
    if(activeTrackers?.refract&&refractRoute)for(const add of [true,false]){
      actions.push({id:add?'refract-add':'refract-remove',group:t`Refract`,label:add?t`Add to Refract watchlist`:t`Remove from Refract watchlist`,confirmLabel:add?undefined:t`Confirm Refract removal`,disabled:busy,run:()=>void run(async()=>{
        const result=await refractWatchlist(id,refractRoute.mediaType,refractRoute.videoId,add);
        if(mounted.current)setNotice(result==='queued'?t`Refract watchlist change queued.`:result==='protected'?t`Refract kept tracked library data unchanged.`:t`Refract watchlist updated.`);
      })});
    }
    if(showConnections&&(!activeTrackers?.refract||!refractRoute)){
      actions.push({id:'refract-connect',group:t`Refract`,label:!activeTrackers?t`Checking connection…`:activeTrackers.refract?t`No matching Refract identity`:t`Connect Refract`,disabled:busy||!activeTrackers||activeTrackers.refract,run:()=>void selectPane('refract')});
    }
    const simklRoute=routes.find(route=>(!item.mediaType.startsWith('anime')||route.mediaType.startsWith('anime'))&&simklTitleSupported(route.mediaType,route.videoId));
    if(activeTrackers?.simkl&&simklRoute)for(const status of simklStatusChoices(simklRoute.mediaType)){
      const label=simklStatusLabel(status);
      actions.push({id:'simkl-'+status,group:t`SIMKL`,label,confirmLabel:t`Confirm SIMKL: ${label}`,disabled:busy,run:()=>void run(async()=>{
        const actual=simklStatusLabel(await simklSetListStatus(id,simklRoute.mediaType,simklRoute.videoId,status));
        if(mounted.current)setNotice(t`SIMKL saved: ${actual}`);
      })});
    }
    if(showConnections&&appBridge()?.simkl===true&&(!activeTrackers?.simkl||!simklRoute)){
      actions.push({id:'simkl-connect',group:t`SIMKL`,label:!activeTrackers?t`Checking connection…`:activeTrackers.simkl?t`No matching SIMKL identity`:t`Connect SIMKL`,disabled:busy||!activeTrackers||activeTrackers.simkl,run:()=>void selectPane('simkl')});
    }
    return actions;
  }
  function detailActions(item:Title):CardContextAction[]{
    const aliases=titleIdentityRoutes({...item,imdbId:item.imdbId??cinema?.imdbId,identities:[...(item.identities??[]),...(cinema?.identities??[]),...(cinema?[cinema.id]:[])]},details);
    const actions=cardActions(item,aliases,true,followOrigin.current??item);
    const trailers=cinema?.trailers??[];
    if(trailers.length){
      actions.splice(2,0,
        {id:'watch-trailer',group:t`Trailers`,label:t`Watch trailer`,disabled:busy||!historyActive,run:()=>setManualTrailer(true)},
        {id:'trailer-youtube',group:t`Trailers`,label:t`Open on YouTube`,run:()=>{window.open('https://www.youtube.com/watch?v='+trailers[0].id,'_blank','noopener,noreferrer');}},
        {id:'trailer-autoplay',group:t`Trailers`,label:autoTrailer?t`Disable automatic trailers`:t`Enable automatic trailers`,selected:autoTrailer,run:()=>setAutoTrailer(!autoTrailer)}
      );
    }
    return actions;
  }
  function contentPane(){return !!onPlay&&['home','discover','taste','calendar','continue','anime','asian-drama','amvs','favorites','queue','following'].includes(pane);}
  async function launchStream(item:Title,video:string,metadata:AddonMetadata|null,picked:AddonOptions,index:number,startMs=0,episodeTitle:string|null=null){
    if(profileId===undefined||!onPlay||!picked.rows[index]?.supported)return;
    stopStreams(false);
    const played=metadata?.videos.find(v=>v.id===video);
    const sameDetail=title?.id===item.id&&title.mediaType===item.mediaType;
    const titleCinema=sameDetail?cinema:null;
    const still=sameDetail&&played&&String(played.season)===selectedSeason?seasonArt.find(e=>e.episode===played.episode)?.thumbnail:undefined;
    const episodeArtwork=firstPublicPresenceArtwork('video',still);
    const titleArtwork=firstPublicPresenceArtwork('video',titleCinema?.background,metadata?.background,item.background,
      titleCinema?.poster,metadata?.poster,item.poster,...(item.posterAlternatives??[]));
    rememberWatchArtwork(profileId,{mediaType:item.mediaType,itemId:item.id,videoId:video},still,played?.thumbnail,cinema?.background,metadata?.background,item.background,metadata?.poster,item.poster,...(item.posterAlternatives??[]));
    if(!mounted.current)return;
    // Like in-player version changes, prepare the grant only once the native
    // engine has mounted. A previous player-stop or passive UI read must not
    // destroy an already-issued capability before it can be consumed.
    onPlay({profileId,selection:{reviewId:picked.reviewId,optionIndex:index},mediaType:item.mediaType,itemId:item.id,videoId:video,title:metadata?.name??item.name,
      episodeTitle:isWatchMovie(item.mediaType)?null:metadata?.videos.find(v=>v.id===video)?.name??episodeTitle,
      titleArtwork,certifications:titleCinema?.certifications,titleLogo:titleCinema?.logo,titlePoster:titleCinema?.poster??metadata?.poster??item.poster,titleDescription:metadata?.description??titleCinema?.description??item.description,episodeArtwork:episodeArtwork?{videoId:video,url:episodeArtwork}:undefined,
      startMs,anime:pane==='anime'||item.mediaType.startsWith('anime')||item.id.startsWith('kitsu:')||(pane==='taste'&&watchFollowScope(followOrigin.current??item,false)==='anime'),videos:metadata?.videos??[],routes:watchVideoRoutes(item,video,metadata),refractTitleIds:refractTitleIds(item,metadata,cinema),streamSources:sources.filter(s=>s.enabled&&s.manifest.resources.includes('stream')).map(s=>({sourceId:s.sourceId,name:s.manifest.name,logo:s.manifest.logo})),
      subtitleSources:sources.filter(s=>s.enabled&&s.manifest.resources.includes('subtitles')).map(s=>({sourceId:s.sourceId,name:s.manifest.name}))});
  }
  async function fetchStreams(item:Title,video:string,autoStart=false,metadata:AddonMetadata|null=null,entry:WatchProgress|null=null){
    if(profileId===undefined||!video)return;
    const resolvedMetadata=metadata??(details?.id===item.id&&details.mediaType===item.mediaType?details:null);
    stopStreams();setStreamGroups(null);setStreamPending(-1);setError('');setNotice('');
    const request:{profileId:number;queryId?:number;cancelled:boolean}={profileId,cancelled:false};
    streamRequest.current=request;
    try{
      let snapshot=await beginAddonStreams(profileId,item.mediaType,video,watchVideoRoutes(item,video,resolvedMetadata));
      request.queryId=snapshot.queryId;
      if(request.cancelled){void cancelAddonStreams(profileId,snapshot.queryId).catch(()=>{});return;}
      let published:AddonStreamGroup[]|null=null;
      while(mounted.current&&streamRequest.current===request){
        const groups=reconcileProgressiveStreamGroups(published,sources.filter(s=>s.enabled).flatMap(s=>snapshot.groups.filter(g=>g.sourceId===s.sourceId)));
        if(groups!==published){published=groups;setStreamGroups(groups);}
        setStreamPending(snapshot.done?null:snapshot.pendingSourceIds.length);
        if(snapshot.done){
          for (const group of groups) {
            const owner = sources.find(entry => entry.sourceId === group.sourceId);
            if (owner?.enabled) sourceHealth.start(watchSourceHealth(profileId, owner), 'stream')(
              group.error ? readHealthFailure('watch', group.error) : group.options?.rows.length ? 'online' : 'limited'
            );
          }
          if(autoStart&&autoPlayFirst&&onPlay&&!flight.current){
            const preference=readContinuityPreference({profileId,mediaType:item.mediaType,itemId:item.id});
            const choice=chooseAutoplayVersion(groups,preference,{maxQuality,maxSizeGb},true);
            if(choice.kind==='play'){
              const startMs=entry&&!entry.completed&&entry.positionMs<entry.durationMs?entry.positionMs:0;
              await run(()=>launchStream(item,video,resolvedMetadata,choice.result,choice.index,startMs,entry?.episodeTitle??null));
            }else if(choice.kind==='filtered')setNotice(t({id:"No stream matches your autoplay filters. Choose a stream.",message:"No stream matches your autoplay filters. Choose a stream."}));
            else if(choice.kind==='continuity')setNotice(t`Remembered stream is unavailable or ambiguous. Choose a stream.`);
          }
          return;
        }
        await new Promise(resolve=>setTimeout(resolve,250));
        if(request.cancelled||!mounted.current||streamRequest.current!==request)return;
        snapshot=await pollAddonStreams(profileId,snapshot.queryId,item.mediaType,video);
      }
    }catch(reason){if(mounted.current&&streamRequest.current===request){setStreamPending(null);setError(feedback(reason));}}
  }
  type ResolvedTitle={item:Title;metadata:AddonMetadata|null};
  async function resolveMetadata(item:Title,preferredSourceId?:number,allowMapping=true,current?:()=>boolean,onPlayable?:(resolved:ResolvedTitle)=>void):Promise<ResolvedTitle>{
    const live=current??(()=>mounted.current);
    const passive=!!current;
    if(profileId===undefined||!live())return {item,metadata:null};
    // Obtain an explicit TMDB/IMDb alias before looking for exact addon metadata.
    if(!item.imdbId&&/^tmdb:/.test(item.id)){
      try{
        if(passive){
          const imdbId=await loadTmdbIdentity(profileId,item.mediaType,item.id);
          item={...item,imdbId,identities:[...new Set([item.id,...(item.identities??[]),...(imdbId?[imdbId]:[])])].slice(0,8)};
        }else{
          const tmdb=await loadTmdbTitle(profileId,item.mediaType,item.id);
          item={...item,imdbId:tmdb.imdbId,identities:tmdb.identities,poster:item.poster??tmdb.poster,background:item.background??tmdb.background};
        }
      }catch{/* Addon metadata remains usable. */}
      if(!live())return {item,metadata:null};
    }
    // A movie's verified title ID is its default video ID in the Stremio
    // contract. TMDB-origin films need neither cast/credits nor addon meta
    // before requesting compatible streams. Keep both explicit identities.
    if(passive&&isWatchMovie(item.mediaType)){
      return {item:item.imdbId?{...item,id:item.imdbId}:item,metadata:null};
    }
    const candidates=sources.filter(source=>source.enabled&&source.manifest.resources.includes('meta'));
    candidates.sort((a,b)=>Number(b.sourceId===preferredSourceId)-Number(a.sourceId===preferredSourceId));
    async function lookup(target:Title,publicSource:boolean,alternate=false){
      let metadata:AddonMetadata|null=null;
      const ids=(alternate?candidates.slice(0,4):candidates).map(source=>source.sourceId);
      const ordered=alternate&&publicSource?[0,...ids]:[...ids,...(publicSource?[0]:[])];
      async function read(sourceId:number){
        if(!live())return null;
        try{
          const next=await loadAddonMetadata(profileId!,sourceId,target.mediaType,target.id,passive);
          if(live()&&next.videos.length)onPlayable?.({item:target,metadata:next});
          return next;
        }catch{return null;}
      }
      // Preserve existing provider priority, but overlap independent exact
      // reads in small waves for TMDB-origin titles. No stream capabilities
      // are created by these passive native requests.
      const width=passive?2:1;
      // A successful public IMDb/Kitsu alias must not wait for another
      // installed provider in the same wave. Try it alone, as before.
      let start=0;
      if(passive&&alternate&&publicSource){
        metadata=await read(0);
        if(!live())return null;
        if(metadata&&(isWatchMovie(target.mediaType)||metadata.videos.length))return metadata;
        start=1;
      }
      for(let at=start;at<ordered.length;at+=width){
        const batch=await Promise.all(ordered.slice(at,at+width).map(read));
        if(!live())return null;
        for(const next of batch){
          if(!next)continue;
          if(!metadata||next.videos.length)metadata=next;
          if(isWatchMovie(target.mediaType)||next.videos.length)return metadata;
        }
      }
      return metadata;
    }
    const publicSource=(id:string)=>/^tt[0-9]{1,12}$/.test(id)||/^kitsu:[1-9][0-9]{0,9}$/.test(id);
    const hasStreams=sources.some(source=>source.enabled&&source.manifest.resources.includes('stream'));
    const firstRoute=passive?titleIdentityRoutes(item,null)[0]:undefined;
    const firstAlias=firstRoute?{...item,id:firstRoute.videoId,mediaType:firstRoute.mediaType}:undefined;
    const [exact,firstResult]=await Promise.all([
      lookup(item,publicSource(item.id)),
      firstAlias?lookup(firstAlias,publicSource(firstAlias.id),true):Promise.resolve(null)
    ]);
    if(!live())return {item,metadata:null};
    let target=item,combined=exact;
    // Resolve at most three explicit alternate title identities. The
    // metadata lookup must succeed before an episode alias can be attached.
    if(hasStreams||passive){
      for(const route of titleIdentityRoutes(item,exact).slice(0,3)){
        if(!live())break;
        const alias={...item,id:route.videoId,mediaType:route.mediaType};
        const next=firstAlias&&firstAlias.id===alias.id&&firstAlias.mediaType===alias.mediaType?firstResult:await lookup(alias,publicSource(alias.id),true);
        if(!live())break;
        if(!next)continue;
        if(combined&&(combined.videos.length||isWatchMovie(target.mediaType))){
          combined=mergeAliasMetadata(combined,next);
        }else if(allowMapping&&(next.videos.length||isWatchMovie(alias.mediaType))){
          target=alias;combined=combined?mergeAliasMetadata(next,combined):next;
        }
      }
    }
    if(combined?.videos.length||combined&&isWatchMovie(target.mediaType))return {item:target,metadata:combined};
    const mal=/^mal:([1-9][0-9]{0,9})$/.exec(item.id);
    if(!live()||!allowMapping||!mal||!hasStreams)return {item,metadata:exact};
    // Resolve a public identity, never construct a video/episode ID ourselves.
    try{
      const response=await fetch('https://relations.yuna.moe/api/ids?source=myanimelist&id='+mal[1],{signal:AbortSignal.timeout(6000),credentials:'omit',referrerPolicy:'no-referrer'});
      if(!response.ok)return {item,metadata:exact};
      const raw=await response.text();
      if(raw.length>16384)return {item,metadata:exact};
      const mapped=JSON.parse(raw);
      const kitsu=Number(mapped?.kitsu);
      if(!Number.isSafeInteger(kitsu)||kitsu<=0||kitsu>9999999999||!mounted.current)return {item,metadata:exact};
      for(const mediaType of [item.mediaType,'anime']){
        const target={...item,id:'kitsu:'+kitsu,mediaType};
        const metadata=await lookup(target,true);
        if(metadata?.videos.length||metadata&&isWatchMovie(mediaType))return {item:target,metadata};
        if(!mounted.current)break;
      }
    }catch{/* Offline or unmapped: keep the original public detail and search fallback. */}
    return {item,metadata:exact};
  }
  const handledLibraryTarget=React.useRef<unknown>(null);
  React.useEffect(()=>{
    const target=desktopArea?.libraryTarget;
    if(!workspace||!profileReady||busy||!collections||target?.kind!=='watch'||target.profileId!==profileId||handledLibraryTarget.current===target)return;
    handledLibraryTarget.current=target;
    desktopArea?.consumeLibraryTarget?.(target);
    const item=[...collections.favorites,...collections.queue].find(row=>row.id===target.id&&row.mediaType===target.mediaType);
    if(item)void openTitle(item);
    else setNotice(t`This title is no longer saved in this profile.`);
    // The verified profile and item list, not transient detail state, own this handoff.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[workspace,profileReady,busy,collections,desktopArea,profileId]);
  async function openTitle(item:Title,preferredSourceId?:number,retainBrowse=false,opener?:HTMLElement){
    if(flight.current||profileId===undefined)return;
    const auto=contentPane();
    if(!retainBrowse)rememberBrowse(opener);
    clearTitle();followOrigin.current=item;setTitle(item);setAutomatic(auto);
    const malId = publicWatchMalId(item.id);
    if (malId || pane === 'anime' || item.mediaType.startsWith('anime') || item.id.startsWith('kitsu:')) {
      setSeriesLinks(normalizeSeriesIntent(item.name, malId));
    }
    if(isWatchMovie(item.mediaType))setVideoId(item.id);
    function applyResolved(resolved:{item:Title;metadata:AddonMetadata|null}){
      const target=resolved.item,metadata=resolved.metadata;
      setTitle(target);setDetails(metadata);
      const chosen=isWatchMovie(target.mediaType)?metadata?.videos[0]?.id??target.id:metadata?.videos.length===1?metadata.videos[0].id:'';
      setVideoId(chosen);
    }
    const tmdbOrigin=auto&&preferredSourceId===undefined&&(item.mediaType==='movie'||item.mediaType==='series')&&/^tmdb:(?:movie|tv):[1-9][0-9]{0,9}$/.test(item.id);
    if(!tmdbOrigin){
      await run(async()=>{const resolved=await resolveMetadata(item,preferredSourceId);if(mounted.current)applyResolved(resolved);});
      return;
    }
    // TMDB title reads no longer own the global mutation lock. The selection
    // token discards late replies after Close, another title or profile change.
    const request={};titleRequest.current=request;setTmdbSelectionId(item.id);setTitleLoading(true);setError('');setNotice('');
    const live=()=>mounted.current&&titleRequest.current===request;
    let primary:ResolvedTitle|undefined;
    function publish(resolved:ResolvedTitle){
      if(!live())return;
      if(!primary){
        primary=resolved;applyResolved(resolved);setTitleLoading(false);
      }else if(primary.metadata&&resolved.metadata){
        // Retain the visible title and exact primary episode IDs; additional
        // providers contribute only verified alternate routes and display data.
        const metadata=mergeAliasMetadata(primary.metadata,resolved.metadata);
        primary={...primary,metadata};setDetails(metadata);
      }
    }
    try{
      const resolved=await resolveMetadata(item,preferredSourceId,true,live,publish);
      if(live())publish(resolved);
    }
    catch(reason){if(live()&&!primary)setError(feedback(reason));}
    finally{if(live()){titleRequest.current=null;setTitleLoading(false);}}
  }
  const requestedResume=desktopArea?.resumeTarget;
  const consumeResume=desktopArea?.consumeResume;
  React.useEffect(()=>{
    const target=requestedResume;
    if(!workspace||!profileReady||profileId===undefined||target?.kind!=='watch')return;
    if(target.profileId!==profileId){consumeResume?.(target);return;}
    if(!entered||!directWatch||setupVerified!==profileId||!historyActive||pane!=='continue'||busy)return;
    let live=true;
    void (async()=>{
      try{
        const initial=await listAddonProfiles();
        if(!live||!mounted.current)return;
        if(initial.activeProfileId!==target.profileId)throw Error('watch-resume-profile');
        const rows=await listWatchHistory(target.profileId);
        const latest=await listAddonProfiles();
        if(!live||!mounted.current)return;
        if(latest.activeProfileId!==target.profileId)throw Error('watch-resume-profile');
        const entry=rows.find(({progress})=>progress.mediaType===target.mediaType&&progress.itemId===target.itemId&&
          progress.videoId===target.videoId&&!progress.completed&&progress.positionMs>0&&progress.positionMs<progress.durationMs)?.progress;
        consumeResume?.(target);
        if(entry)openHistory(entry);
        else setNotice(t`This episode is no longer in Continue watching.`);
      }catch{
        if(!live||!mounted.current)return;
        consumeResume?.(target);
        setNotice(t`Could not verify this episode on the active Watch profile. Choose it from Watch history.`);
      }
    })();
    return()=>{live=false;};
    // Run once for a verified destination; openHistory is the existing scoped path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[requestedResume,consumeResume,workspace,profileReady,profileId,entered,directWatch,setupVerified,historyActive,pane,busy,sources]);
  const historyMenuDestination:WatchHistoryMenuDestination=mode=>{
    if(mode==='title')return detailRef.current;
    const back=streamBack.current;
    return back&&!back.disabled?back:streamDialog.current;
  };
  function openHistory(entry:WatchProgress,verifiedMetadata?:AddonMetadata,mode:WatchHistoryOpenMode='default',opener?:HTMLElement){
    if(flight.current||!profileReady)return;
    const item={id:entry.itemId,name:entry.title,mediaType:entry.mediaType};
    const verified=verifiedMetadata?.id===item.id&&verifiedMetadata.mediaType===item.mediaType&&verifiedMetadata.videos.some(video=>video.id===entry.videoId)?verifiedMetadata:null;
    if(mode==='title'&&!verified){void openTitle(item);return;}
    const auto=contentPane();
    rememberBrowse(opener);clearTitle();setTitle(item);setAutomatic(auto);setVideoId(entry.videoId);setResumeEntry(entry);
    if(mode==='title'){setDetails(verified);setDetailTab('episodes');return;}
    if(auto){showSources(null);void run(async()=>{
      const {metadata:resolved}=await resolveMetadata(item,undefined,false);
      if(!mounted.current)return;
      // The passive shelf may know an exact successor that a later metadata
      // provider omits. Keep the verified selection, not a guessed alias.
      const metadata=resolved?.videos.some(video=>video.id===entry.videoId)?resolved:verified??resolved;
      setDetails(metadata);
      void fetchStreams(item,entry.videoId,mode==='default',metadata,entry);
    });}
  }
  async function readMetadata(item:Title,sourceId:number){
    if(flight.current||titleLoading||profileId===undefined)return;
    // An explicit metadata source supersedes any automatic passive lookup.
    titleRequest.current=null;
    // A metadata request invalidates native stream reviews even on failure.
    setOptions(null);setStreamGroups(null);
    await run(async()=>{
      const next=await loadAddonMetadata(profileId,sourceId,item.mediaType,item.id);
      if(!mounted.current)return;
      const videos=new Map(details?.videos.map(video=>[video.id,video]));
      for(const video of next.videos){
        const previous=videos.get(video.id);
        videos.set(video.id,{...video,season:video.season??previous?.season??null,episode:video.episode??previous?.episode??null,
          ...(video.imdbSeason===undefined&&previous?.imdbSeason!==undefined&&previous.imdbEpisode!==undefined?{imdbSeason:previous.imdbSeason,imdbEpisode:previous.imdbEpisode}:{}),
          thumbnail:video.thumbnail??previous?.thumbnail,description:video.description??previous?.description,routes:previous?.routes});
      }
      const merged:AddonMetadata={...next,description:next.description??details?.description??null,videos:[...videos.values()],
        poster:next.poster??details?.poster,background:next.background??details?.background,releaseInfo:next.releaseInfo??details?.releaseInfo,
        runtime:next.runtime??details?.runtime,imdbRating:next.imdbRating??details?.imdbRating,
        genres:next.genres??details?.genres,cast:next.cast??details?.cast,directors:next.directors??details?.directors,
        identities:[...new Set([...(details?.identities??[]),...(next.identities??[])])].slice(0,8)};
      const preferred=videoId||resumeEntry?.videoId;
      const chosen=preferred&&videos.has(preferred)?preferred:isWatchMovie(item.mediaType)?merged.videos[0]?.id??item.id:merged.videos.length===1?merged.videos[0].id:'';
      setDetails(merged);setVideoId(chosen);
      setSourceOpen(false);
    });
  }
  function progressFor(item:Title,video:string):WatchProgress|null{
    const matches=(p:WatchProgress)=>p.itemId===item.id&&p.mediaType===item.mediaType&&p.videoId===video;
    if(resumeEntry&&matches(resumeEntry))return resumeEntry;
    return episodeHistory?.profileId===profileId?episodeHistory?.entries.find(({progress})=>matches(progress))?.progress??null:null;
  }
  function selectVideo(video:string){
    if(flight.current||titleLoading)return;
    setManualTrailer(false);
    const entry=title&&video?progressFor(title,video):null;
    setVideoId(video);setResumeEntry(entry);setOptions(null);setStreamGroups(null);
    if(automatic&&title&&video){showSources();void fetchStreams(title,video,true,details,entry);}
  }
  const returnedStreamContext=useLatest({fetchStreams,sourceOpen,videoId});
  React.useEffect(()=>{
    if(!returnedPlayback||handledReturn.current===returnedPlayback||!title)return;
    const {playback,failed}=returnedPlayback;
    if(playback.profileId!==profileId||playback.mediaType!==title.mediaType||playback.itemId!==title.id)return;
    handledReturn.current=returnedPlayback;
    const streamContext=returnedStreamContext.current;
    const recoverSources=failed&&streamContext.sourceOpen&&streamContext.videoId===playback.videoId;
    if(!recoverSources){
      setSourceOpen(false);setOptions(null);setStreamGroups(null);
      detailRef.current?.focus({preventScroll:true});
    }else{
      // The player consumed the old review. Fetch a fresh one without remounting filters.
      void streamContext.fetchStreams(title,playback.videoId);
    }
    const video=playback.videos.find(v=>v.id===playback.videoId);
    setVideoId(playback.videoId);setSeasonChoice(video?seasonOf(video):null);setResumeEntry(null);
    let current=true;
    void listWatchHistory(playback.profileId).then(rows=>{
      if(current&&mounted.current)setResumeEntry(rows.find(({progress:p})=>p.mediaType===playback.mediaType&&p.itemId===playback.itemId&&p.videoId===playback.videoId)?.progress??null);
    }).catch(()=>{});
    return ()=>{current=false;};
  },[returnedPlayback,profileId,title,returnedStreamContext]);
  function retryStream(sourceId:number){
    if(flight.current||streamPending!==null||profileId===undefined||!title||!videoId||!streamGroups?.some(group=>group.sourceId===sourceId))return;
    void run(async()=>{
      const group=await retryAddonStreams(profileId,sourceId,title.mediaType,videoId);
      if(mounted.current) {
        const owner = sources.find(entry => entry.sourceId === sourceId);
        if (owner?.enabled) sourceHealth.start(watchSourceHealth(profileId, owner), 'stream')(
          group.error ? readHealthFailure('watch', group.error) : group.options?.rows.length ? 'online' : 'limited'
        );
        setStreamGroups(previous=>previous?.map(row=>row.sourceId===sourceId?group:row)??null);
      }
    });
  }
  function refreshStreams(){
    if(flight.current||!title||!videoId)return;
    setOptions(null);setStreamGroups(null);if(!sourceOpen)showSources();void fetchStreams(title,videoId);
  }
  async function readOptions(sourceId:number,subtitles:boolean){
    if(flight.current||profileId===undefined||!title||!videoId)return;
    setOptions(null);setStreamGroups(null);
    await run(async()=>{
      const owner = !subtitles && sources.find(entry => entry.sourceId === sourceId && entry.enabled);
      const finish = owner ? sourceHealth.start(watchSourceHealth(profileId, owner), 'stream') : undefined;
      try {
        const result=await loadAddonOptions(profileId,sourceId,title.mediaType,videoId,subtitles);
        finish?.(mounted.current ? (result.rows.length ? 'online' : 'limited') : undefined);
        if(mounted.current)setOptions({sourceId,subtitles,...result});
      } catch (reason) {
        finish?.(mounted.current ? watchHealthFailure(reason) : undefined);
        throw reason;
      }
    });
  }
  const resumeMatch=title&&videoId?progressFor(title,videoId):null;
  const resumeMs=resumeMatch&&!resumeMatch.completed&&resumeMatch.positionMs<resumeMatch.durationMs?resumeMatch.positionMs:0;
  async function playOption(index:number,resume=false,picked=options){
    if(flight.current||profileId===undefined||!title||!videoId||!picked||picked.subtitles||!onPlay||!picked.rows[index]?.supported)return;
    await run(()=>launchStream(title,videoId,details,picked,index,resume?resumeMs:0,resumeMatch?.episodeTitle??null));
  }
  async function selectPane(next:WatchPane){
    if(next==='amvs'&&!amvsEnabledNow())next='home';
    if(flight.current||pane===next)return;
    const previous=clearReview();
    if(next==='profile')setRenameName(activeProfile?.name??'');
    const browsingPanes:WatchPane[]=['home','discover','taste','calendar','continue','anime','asian-drama','amvs','history','favorites','queue','following'];
    if((pane==='hubs'||browsingPanes.includes(pane))&&!browsingPanes.includes(next)&&next!=='hubs')settingsReturnPane.current=pane;
    if(next==='hubs'&&(pane==='anime'||pane==='home'))setHubChoice(pane==='anime'?'anime':'standalone');
    setImportActive(false);clearTitle();setBoardSearch('');setBoardSearchKind(undefined);setAnimeSearch('');setPane(next);
    if(previous)await run(async()=>{await cancelAddonReview(previous.profileId,previous.reviewId);});
  }
  function confirmHub(choice:typeof hubChoice){
    if(busy||flight.current||pane!=='hubs')return;
    if(choice==='aio'){openServer?.();return;}
    void selectPane(choice==='anime'?'anime':'home');
  }
  async function backToProfiles(){
    if(flight.current)return;
    const previous=clearReview();
    if(workspace&&onPlay){profileEntryPane.current='hubs';settingsReturnPane.current='home';setHubChoice('standalone');setAnimeSearch('');}
    onProfileSelected?.(undefined);setImportActive(false);clearTitle();setEntered(false);setCreating(false);
    if(previous)await run(async()=>{await cancelAddonReview(previous.profileId,previous.reviewId);});
  }
  const videos=React.useMemo(()=>details?.videos??[],[details?.videos]);
  const seasons=React.useMemo(()=>[...new Set(videos.map(seasonOf))].sort((a,b)=>a==='other'?1:b==='other'?-1:Number(a)-Number(b)),[videos]);
  const knownSeasonCount=seasons.filter(season=>season!=='other'&&season!=='0').length;
  const selectedVideo=videos.find(v=>v.id===videoId);
  const streamSeason=selectedVideo?.season,streamEpisode=selectedVideo?.episode;
  const titleKey=title?.id,titleKind=title?.mediaType;
  const [simklTitle,setSimklTitle]=React.useState<{profileId:number;itemId:string;mediaType:string;entry:SimklTitleState|null}|null>(null);
  React.useEffect(()=>{
    if(profileId===undefined||!titleKey||!titleKind||!activeTrackers?.simkl||!simklTitleSupported(titleKind,titleKey))return;
    let current=true;
    void simklTitleState(profileId,titleKind,titleKey).then(entry=>{if(current)setSimklTitle({profileId,itemId:titleKey,mediaType:titleKind,entry});}).catch(()=>{});
    return()=>{current=false;};
  },[profileId,titleKey,titleKind,activeTrackers?.simkl,pane]);
  const cachedSimkl=activeTrackers?.simkl&&simklTitle&&simklTitle.profileId===profileId&&simklTitle.itemId===titleKey&&simklTitle.mediaType===titleKind?simklTitle.entry:null;
  const remoteEpisodes=React.useMemo(()=>new Set(cachedSimkl?.episodes.map(ep=>ep.season+':'+ep.episode)??[]),[cachedSimkl]);
  function remoteWatched(video:AddonVideo){
    return titleKind==='series'&&video.season!==null&&video.episode!==null&&video.id===titleKey+':'+video.season+':'+video.episode&&remoteEpisodes.has(video.season+':'+video.episode);
  }
  const cinemaKey=tmdbSelectionId??title?.imdbId??titleKey;
  const cinemaScope=JSON.stringify([profileId,titleKind,cinemaKey]);
  const cinema=cinemaArt?.key===cinemaScope?cinemaArt.title:null;
  React.useEffect(()=>{setCinema(null);if(profileId===undefined||!cinemaKey||!titleKind)return;let current=true;void loadTmdbTitle(profileId,titleKind,cinemaKey).then(item=>{if(current)setCinema({key:cinemaScope,title:item});}).catch(()=>{});return ()=>{current=false;};},[profileId,cinemaKey,titleKind,cinemaScope]);
  const preferredResume=title&&episodeHistory?.profileId===profileId?episodeHistory?.entries.find(({progress:p})=>p.mediaType===title.mediaType&&p.itemId===title.id&&!p.completed&&p.positionMs>0&&p.positionMs<p.durationMs&&videos.some(video=>video.id===p.videoId))?.progress:undefined;
  const resumeVideo=videos.find(video=>video.id===preferredResume?.videoId);
  const initialVideo=selectedVideo??resumeVideo;
  const selectedSeason=seasonChoice!==null&&seasons.includes(seasonChoice)?seasonChoice:initialVideo?seasonOf(initialVideo):seasons.find(s=>s!=='0'&&s!=='other')??seasons[0]??'other';
  const cinemaId=cinema?.tmdbId,cinemaRuntime=cinema?.runtime;
  const creditLabels={director:t`Directed by`,writer:t`Writers`,producer:t`Producers`,cinematography:t`Cinematography`,music:t`Music`,editor:t`Editor`,creator:t`Created by`};
  const credits=cinema?.crewCredits??[];
  const genres=cinema?.genres?.length?cinema.genres:details?.genres;
  const castNames=cinema?.cast?.length?cinema.cast:details?.cast;
  const seasonScope=JSON.stringify([cinemaScope,cinemaId,selectedSeason]);
  const seasonArt=React.useMemo(()=>seasonArtwork?.key===seasonScope?seasonArtwork.episodes:[],[seasonArtwork,seasonScope]);
  const seasonArtByNumber=React.useMemo(()=>{
    const index=new Map<number,TmdbEpisode|null>();
    for(const art of seasonArt)index.set(art.episode,index.has(art.episode)?null:art);
    return index;
  },[seasonArt]);
  React.useEffect(()=>{setSeasonArt(null);if(profileId===undefined||!cinemaId||cinema?.mediaType!=='series'||!/^\d+$/.test(selectedSeason))return;let current=true;void loadTmdbSeason(profileId,cinemaId,Number(selectedSeason)).then(episodes=>{if(current)setSeasonArt({key:seasonScope,episodes});}).catch(()=>{});return ()=>{current=false;};},[profileId,cinemaId,cinema?.mediaType,selectedSeason,seasonScope]);
  const seasonVideos=React.useMemo(()=>videos.filter(v=>seasonOf(v)===selectedSeason).sort((a,b)=>(a.episode??Number.MAX_SAFE_INTEGER)-(b.episode??Number.MAX_SAFE_INTEGER)),[videos,selectedSeason]);
  React.useEffect(()=>{
    if(profileId===undefined||!titleKey||!historyActive||sourceOpen)return;
    let current=true;
    void listWatchHistory(profileId).then(entries=>{if(current)setEpisodeHistory({profileId,entries});}).catch(()=>{});
    return ()=>{current=false;};
  },[profileId,titleKey,historyActive,sourceOpen,returnedPlayback]);
  const episodeProgressById=React.useMemo(()=>{
    const index=new Map<string,WatchProgress>();
    if(!titleKey||!titleKind)return index;
    if(episodeHistory&&episodeHistory.profileId===profileId)for(const {progress} of episodeHistory.entries){
      if(progress.itemId===titleKey&&progress.mediaType===titleKind&&!index.has(progress.videoId))index.set(progress.videoId,progress);
    }
    if(resumeEntry?.itemId===titleKey&&resumeEntry.mediaType===titleKind)index.set(resumeEntry.videoId,resumeEntry);
    return index;
  },[titleKey,titleKind,episodeHistory,profileId,resumeEntry]);
  function episodeProgress(video:AddonVideo){
    return episodeProgressById.get(video.id)??null;
  }
  const historyKnown=episodeHistory?.profileId===profileId&&episodeHistory!==null;
  const hasEpisodeTab=!!title&&(!isWatchMovie(title.mediaType)||videos.length>1);
  const activeDetailTab=detailTab==='episodes'&&!hasEpisodeTab?'details':detailTab??(title&&isWatchMovie(title.mediaType)?'cast':'episodes');
  const episodeWatched=(video:AddonVideo)=>episodeProgress(video)?.completed===true||remoteWatched(video);
  const shownEpisodes=seasonVideos.filter(video=>!historyKnown||episodeFilter==='all'||(episodeFilter==='watched'?episodeWatched(video):!episodeWatched(video)));
  const completedEpisodes=historyKnown?videos.filter(episodeWatched).length:0;
  const knownProgressPercent=videos.length?Math.round(100*completedEpisodes/videos.length):0;
  const heroVideoId=videoId||(seasonChoice===null?resumeVideo?.id:undefined)||seasonVideos[0]?.id;
  const heroProgress=title&&heroVideoId?progressFor(title,heroVideoId):null;
  const canResumeHero=!!heroProgress&&!heroProgress.completed&&heroProgress.positionMs>0&&heroProgress.positionMs<heroProgress.durationMs;
  const titleBackdropSources=[cinema?.background,details?.background,title?.background,cinema?.poster,details?.poster,title?.poster,...(title?.posterAlternatives??[])].filter((value):value is string=>!!value);
  const titleFacts:{label:string;provider?:string;value:React.ReactNode}[]=[
    {label:t`Release`,value:details?.releaseInfo??cinema?.releaseInfo??title?.releaseInfo},
    {label:t`Seasons`,value:hasEpisodeTab?seasons.filter(season=>season!=='other'&&season!=='0').length||undefined:undefined},
    {label:t`Known episodes`,value:hasEpisodeTab?videos.length||undefined:undefined},
    {label:t`Runtime`,value:details?.runtime??(cinemaRuntime?t`${cinemaRuntime} min`:undefined)},
    {label:t`Genres`,value:genres?.join(', ')},
    {label:t`IMDb`,provider:'imdb',value:details?.imdbRating!==undefined?details.imdbRating.toFixed(1)+'/10':undefined},
    {label:t`TMDB`,provider:'tmdb',value:cinema?.tmdbRating!==undefined?cinema.tmdbRating.toFixed(1)+'/10':undefined},
    {label:t`MAL`,provider:'mal',value:title?.malRating!==undefined?title.malRating.toFixed(1)+'/10':undefined}
  ].filter(row=>row.value!==undefined&&row.value!==null&&row.value!=='');
  const needsSetup=workspace&&(directWatch||setupConnections)&&(!profileReady||profileId===undefined||setupVerified!==profileId);
  const hubChooser=workspace&&directWatch&&pane==='hubs';
  const layout:WatchBrowseLayout=!entered?'profiles':needsSetup?'setup':hubChooser?'hubs':'rail';
  React.useLayoutEffect(()=>{
    if(workspace&&directWatch)onBrowseLayout?.(layout);
  },[workspace,directWatch,onBrowseLayout,layout]);

  if(workspace&&!entered)return <section className="tsugi-watch-picker" data-ui="watch-profile-picker" aria-labelledby={titleId}>
    <div className="tsugi-watch-picker-art" aria-hidden="true" style={{'--tsugi-watch-art':"url('/design/shared/hero-neon.webp')"} as React.CSSProperties}/>
    <div className="tsugi-watch-picker-content">
      <TsugiBrand />
      <h3 id={titleId}><Trans>Who’s watching?</Trans></h3>
      <p><Trans>Choose your Watch profile. Your addons and source order are yours.</Trans></p>
      {setupConnections&&<p><Trans>TMDB and a configured streaming source are required. MyAnimeList, Refract and MDBList are optional.</Trans></p>}
      {profileState&&<div className="tsugi-watch-profiles">
        {profileState.profiles.map(p=><button key={p.profileId} type="button" className="tsugi-watch-profile" data-profile-id={p.profileId} disabled={blocked} onClick={()=>void changeProfile({kind:'profile-switch',profileId:p.profileId},true)}>
          <WatchProfileAvatar profileId={p.profileId} name={p.name}/>
          <strong>{p.name}</strong><small>{p.sourceCount} <Trans>addons</Trans></small>
        </button>)}
        {profileState.profiles.length<6&&<button type="button" className="tsugi-watch-profile" disabled={blocked} onClick={()=>{setCreating(true);setProfileName('');}}>
          <span className="tsugi-watch-avatar tsugi-watch-create"><TsugiIcon name="plus"/></span>
          <strong><Trans>Create profile</Trans></strong>
        </button>}
      </div>}
      {creating&&<form className="tsugi-watch-create-form" onSubmit={e=>{e.preventDefault();void changeProfile({kind:'profile-create',name:profileName},true);}}>
        <label><Trans>Profile name</Trans><input className="tsugi-read-input w-full" autoComplete="off" required maxLength={64} value={profileName} disabled={blocked} onChange={e=>setProfileName(e.target.value)}/></label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="tsugi-read-action tsugi-series-primary" disabled={blocked||!profileName.trim()}><Trans>Create and continue</Trans></button>
          <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setCreating(false)}><Trans>Cancel</Trans></button>
        </div>
      </form>}
      {busy&&<p role="status"><Trans>Loading profiles…</Trans></p>}
      {error&&<p role="alert">{error}</p>}
      {!profileReady&&!busy&&<button type="button" className="tsugi-read-action" onClick={()=>void refreshProfiles()}><Trans>Refresh profiles</Trans></button>}
    </div>
  </section>;
  if(needsSetup){
    if(!profileReady||profileId===undefined)return <section className="tsugi-watch-picker">
      {error?<p role="alert">{error}</p>:<p role="status"><Trans>Checking your connections…</Trans></p>}
      {!busy&&<button type="button" className="tsugi-read-action" onClick={()=>void refreshProfiles()}>{error?t`Check saved connections again`:t`Refresh profiles`}</button>}
      {error&&!busy&&<button type="button" className="tsugi-read-action" onClick={()=>void backToProfiles()}><Trans>Back</Trans></button>}
    </section>;
    return <WatchSetupGate key={profileId} profileId={profileId} initialCheck={setupCheck?.profileId===profileId?setupCheck:undefined} onBack={()=>void backToProfiles()} onReady={async id=>{
      const next=await listAddons(id);
      if(mounted.current){updateSources(next,id);setSetupVerified(id);}
    }}/>;
  }
  const show=(...panes:WatchPane[])=>!workspace||panes.includes(pane);
  const homeChrome=workspace&&!!onPlay&&pane==='home'&&!title;
  const discoverChrome=workspace&&!!onPlay&&pane==='discover'&&!title;
  const animeChrome=workspace&&!!onPlay&&pane==='anime'&&!title;
  const dramaChrome=workspace&&!!onPlay&&pane==='asian-drama'&&!title;
  const amvChrome=workspace&&!!onPlay&&pane==='amvs'&&!title;
  const browseChrome=discoverChrome||animeChrome||dramaChrome||amvChrome;
  function backFromBrowse(){
    if(busy||flight.current)return;
    if(animeChrome&&animeNavigation.current?.backToOverview()){
      workspaceContent.current?.closest('.tsugi-direct-watch')?.scrollTo({top:0,behavior:'instant'});
      return;
    }
    void selectPane('home');
  }
  const libraryChrome=!title&&(pane==='favorites'||pane==='queue'||pane==='history'||pane==='following'||pane==='taste');
  const settingsTabs=([
    ['addons',t`Your addons`,'addons'],
    ['stremio',t`Stremio import`,'stremio'],
    ['nuvio',t`Nuvio import`,'nuvio'],
    ['manual',t`Add addon`,'add'],
    ['plugins',t`Plugins`,'addons'],
    ['tmdb',t`TMDB`,'mdblist'],
    ['artwork',t`Artwork`,'settings'],
    ['mdblist',t`MDBList`,'mdblist'],
    ['anime-import',t`MyAnimeList XML`,'anime'],
    ['refract',t`Refract`,'refract'],
    ['simkl',t`SIMKL`,'refract'],
    ['trakt',t`Trakt`,'refract'],
    ['playback',t`Playback`,'tv'],
    ['player',t`Player`,'tv'],
    ['audio',t`Audio`,'settings'],
    ['subtitles',t`Subtitles`,'settings'],
    ['interface',t`Interface`,'settings'],
    ['theme',t`Theme`,'settings'],
    ['shortcuts',t`Shortcuts`,'settings'],
    ['profile',t`Profile settings`,'settings']
  ] as const).filter(([id])=>(id!=='plugins'||!!onPlay)&&(id!=='trakt'||appBridge()?.traktTracking===true&&(!!onPlay||setupConnections))&&(id!=='simkl'||appBridge()?.simkl===true&&(!!onPlay||setupConnections))&&(id!=='refract'||!!onPlay||setupConnections)&&(!isWatchPlaybackSection(id)||!!onPlay)&&(id!=='shortcuts'||!matchMedia('(pointer: coarse)').matches)&&(id!=='anime-import'||!!onPlay));
  const settingChoices=(!onPlay&&setupConnections?[...settingsTabs,['anime',t`Anime`,'anime'] as const]:settingsTabs);
  const settingGroups=([
    [t`Sources`,['addons','stremio','nuvio','manual','plugins']],
    [t`Connections`,['tmdb','mdblist','anime-import','refract','simkl','trakt','anime']],
    [t`Watching`,['playback','player','audio','subtitles']],
    [t`Preferences`,['artwork','interface','theme','shortcuts','profile']]
  ] as const).map(([label,ids])=>({label,tabs:settingChoices.filter(([id])=>(ids as readonly string[]).includes(id))})).filter(group=>group.tabs.length);
  const hubNavigation=workspace&&onPlay&&<nav className="tsugi-watch-text-tabs" data-ui="watch-hub-tabs" data-selection-glide="border" aria-label={t`Browse Watch`}>
    {([['home',t`For you`],['discover',t`All series`],['anime',t`Anime`],['calendar',t`New episodes`],['queue',t`My queue`]] as const).map(([id,label])=><button key={id} type="button" aria-current={pane===id?'page':undefined} disabled={busy} onClick={()=>void selectPane(id)}>{label}</button>)}
    <SelectionGlide kind="border" selection={pane} keyboard/>
  </nav>;
  function searchAnimeFromAmv(name:string){
    if(flight.current)return;
    clearTitle();setAnimeSearch(name);setPane('anime');
  }
  function searchTitleInAddons(){
    if(!title||flight.current)return;
    const name=title.name;
    clearTitle();setBoardSearchKind(undefined);setBoardSearch(name);setPane('home');
  }
  const ratingEnabled={...ratingFlags,mdblist:ratingFlags.mdblist&&trackerConnections?.profileId===profileId&&trackerConnections?.mdblist===true,simkl:ratingFlags.simkl&&trackerConnections?.profileId===profileId&&trackerConnections?.simkl===true};
  const tasteHeroMasthead = workspace && onPlay && !!desktopArea && pane==='taste' && profileReady && profileId!==undefined && !title;
  return <WatchRatingScope key={profileId??0} profileId={profileId} enabled={ratingEnabled}><section className={workspace?onPlay?'tsugi-watch-workspace tsugi-watch-hub':'tsugi-app-general tsugi-watch-workspace tsugi-watch-configuration':'tsugi-app-general'} data-ui="stremio-addon-settings" data-watch-layout={workspace&&directWatch?layout:undefined} data-watch-pane={pane} aria-labelledby={titleId}>
    {workspace&&!hubChooser&&!tasteHeroMasthead&&<header className={browseChrome?'tsugi-watch-hub-header tsugi-discover-topbar':homeChrome?'tsugi-watch-hub-header tsugi-watch-home-topbar':onPlay&&!inSettings?'tsugi-watch-hub-header':'tsugi-watch-workspace-banner'} style={{'--tsugi-watch-art':"url('/design/watch/watch-hero.webp')"} as React.CSSProperties}>
      {browseChrome?<><div className="tsugi-discover-crumb"><DetailBackButton className="tsugi-discover-icon" label={animeChrome&&animeNestedView?t`Back to overview`:t`Back to Movies & TV`} disabled={busy} onClick={backFromBrowse}/><span><Trans>Movies &amp; TV</Trans></span><span aria-hidden="true">/</span><h3 id={titleId}>{animeChrome?<Trans>Anime</Trans>:dramaChrome?<Trans>Asian Drama</Trans>:amvChrome?<Trans>AMVs</Trans>:<Trans>Discover</Trans>}</h3></div>
        <div className="tsugi-discover-top-tools">{!desktopArea&&<div ref={setSearchMount} data-ui="watch-discover-search"/>}{discoverChrome&&<button type="button" className="tsugi-discover-icon" data-focus={desktopArea?'own':undefined} aria-label={t`Open release calendar`} disabled={busy} onClick={()=>void selectPane('calendar')}><MovieGlyph name="calendar"/></button>}<button type="button" className="tsugi-discover-icon" data-focus={desktopArea&&(discoverChrome||animeChrome||dramaChrome)?'own':undefined} aria-label={t`Open Watch settings`} disabled={busy} onClick={()=>void selectPane('addons')}><TsugiWorkspaceSettingsIcon /></button></div></>:<>
      <div className={homeChrome&&desktopArea&&layout==='rail'?'tsugi-watch-heading-copy tsugi-watch-home-heading-a11y':'tsugi-watch-heading-copy'}>{title&&<DetailBackButton className="tsugi-watch-close-title tsugi-watch-masthead-back" label={t`Close title`} disabled={busy} onClick={closeTitle}/>}{!(homeChrome&&desktopArea&&layout==='rail')&&<TsugiBrand className="tsugi-watch-header-brand"/>}{pane!=='taste'&&<p>{!title&&(pane==='favorites'||pane==='queue')?<Trans>Movies &amp; TV</Trans>:<><Trans>Watch profile</Trans> / {activeProfile?.name}</>}</p>}<h3 id={titleId} className={libraryChrome?'tsugi-watch-collection-heading':undefined} tabIndex={libraryChrome?-1:undefined}>{pane==='anime'?<Trans>Anime</Trans>:pane==='discover'?<Trans>Series hub</Trans>:pane==='taste'?<TasteGreeting name={activeProfile?.name} active={historyActive&&!title}/>:pane==='calendar'?<Trans>Release calendar</Trans>:pane==='continue'?<Trans>Continue watching</Trans>:pane==='asian-drama'?<Trans>Asian Drama</Trans>:pane==='amvs'?<Trans>AMVs</Trans>:pane==='following'?<Trans>Followed movies &amp; TV</Trans>:pane==='favorites'?<Trans>Favorites</Trans>:pane==='queue'?<Trans>Your queue</Trans>:pane==='history'?<Trans>Watch history</Trans>:homeChrome?<><Trans>Movies &amp; TV</Trans> <span aria-hidden="true">/</span> <Trans>Home</Trans></>:pane==='home'?<Trans>Movies &amp; TV</Trans>:<Trans>Watch settings</Trans>}</h3></div>
      {pane==='taste'&&!title&&<TasteClock active={historyActive}/>}
      {homeChrome&&profileReady&&profileId!==undefined&&<AppearanceTools key={profileId} profile={profileId} homeLayoutMount={setHomeLayoutMount}/>}
      {!desktopArea&&onPlay&&profileReady&&!title&&['home','discover','calendar','continue','anime'].includes(pane)&&<div ref={setSearchMount} className="tsugi-watch-header-search"/>}
      {(!onPlay||!desktopArea)&&<div className="tsugi-watch-header-actions">
        {onPlay&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void selectPane('hubs')}><MovieGlyph name="grid"/> <Trans>Streaming hubs</Trans></button>}
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void backToProfiles()}><MovieGlyph name="people"/> <Trans>Switch profile</Trans></button>
      </div>}
      </>}
    </header>}
    {hubChooser&&<WatchHubChooser titleId={titleId} profile={activeProfile} choice={hubChoice} canOpenServer={!!openServer} busy={busy}
      onChoose={setHubChoice} onConfirm={confirmHub} onBack={()=>void backToProfiles()} onSettings={()=>void selectPane('addons')} onHome={desktopArea?.openWelcome}/>}
    {workspace&&onPlay&&layout==='rail'&&<TsugiRail area="video" disabled={busy} workspaceSettings={{ label: t`Open workspace settings`, open: () => void selectPane('addons') }} className="tsugi-watch-shared-rail"
      utilities={<nav className="tsugi-watch-nav tsugi-rail-local tsugi-watch-rail-actions" data-ui="watch-rail-actions">
        <button type="button" className="tsugi-watch-nav-item" title={t`Streaming hubs`} aria-label={t`Streaming hubs`} disabled={busy} onClick={()=>void selectPane('hubs')}><WatchIcon name="Layers" rail="grid"/><span><Trans>Streaming hubs</Trans></span></button>
        <button type="button" className="tsugi-watch-nav-item" title={t`Settings`} aria-label={t`Settings`} aria-current={inSettings?'page':undefined} aria-pressed={inSettings} disabled={busy} onClick={()=>void selectPane('addons')}><WatchIcon name="SlidersHorizontal" rail="settings" data-settings-scope="workspace"/><span><Trans>Settings</Trans></span></button>
      </nav>}
      footer={<div className="tsugi-rail-profile">{activeProfile&&<button type="button" className="tsugi-watch-profile-badge" data-ui="watch-profile-badge" aria-label={t`Manage Watch profile`} title={activeProfile.name} disabled={busy} onClick={()=>void selectPane('profile')}><WatchProfileAvatar profileId={activeProfile.profileId} name={activeProfile.name} rail/><span className="tsugi-rail-profile-copy"><strong>{activeProfile.name}</strong></span></button>}<button type="button" className="tsugi-rail-profile-switch" title={t`Switch profile`} aria-label={t`Switch profile`} disabled={busy} onClick={()=>void backToProfiles()}><span><Trans>Switch profile</Trans></span><WatchIcon name="Chevrons" rail="switch"/></button></div>}>
      <div ref={desktopArea?setSearchMount:undefined} className="tsugi-watch-nav tsugi-rail-local tsugi-watch-rail-search" data-ui="watch-rail-search"/>
      <nav className="tsugi-watch-nav tsugi-rail-local" aria-label={t`Watch navigation`} data-ui="watch-hub-navigation">
      {([
        [t`Explore`,[['home',t`Home`,'home'],['discover',t`Discover`,'discover'],['taste',t`Your Taste`,'taste'],['anime',t`Anime Hub`,'anime'],['asian-drama',t`Asian Drama`,'tv'],['amvs',t`AMVs`,'amv'],['calendar',t`Release calendar`,'calendar']]],
        [t`Your library`,[['continue',t`Continue watching`,'tv'],['favorites',t`Favorites`,'heart'],['queue',t`Queue`,'list'],['following',t`Following`,'following'],['history',t`Watch history`,'history']]]
      ] as const).map(([heading,items])=><React.Fragment key={heading}><span className="tsugi-rail-label">{heading}</span>{items.filter(([id])=>id!=='amvs'||amvsEnabled).map(([id,label,icon])=><button key={id} type="button" className="tsugi-watch-nav-item" title={label} aria-label={label} aria-current={pane===id?'page':undefined} aria-pressed={pane===id} disabled={busy} onClick={()=>void selectPane(id)}>{<WatchIcon rail={icon} name={navigationIcon(icon,id==='continue')}/>}<span>{label}</span></button>)}</React.Fragment>)}
      </nav>
    </TsugiRail>}
    <div ref={workspaceContent} className={workspace?inSettings?'tsugi-watch-content tsugi-settings-surface tsugi-hub-settings':'tsugi-watch-content':'contents'} data-watch-settings={workspace&&inSettings||undefined} hidden={hubChooser}>
    {workspace&&(!onPlay||inSettings)&&<nav className="tsugi-watch-settings-nav" aria-label={t`Watch settings`} data-ui="watch-settings-navigation">
      <label className="tsugi-watch-settings-compact">
        <span><Trans>Settings section</Trans></span>
        <select className="tsugi-menu-select" value={settingChoices.some(([id])=>id===pane)?pane:'addons'} disabled={busy}
          onChange={event=>{const target=settingChoices.find(([id])=>id===event.target.value);if(target)void selectPane(target[0]);}}>
          {settingGroups.map(({label,tabs})=><optgroup key={label} label={label}>{tabs.map(([id,name])=><option key={id} value={id}>{name}</option>)}</optgroup>)}
        </select>
      </label>
      <BeuiNavigation className="tsugi-watch-settings-group" label={t({id:"Watch settings sections",message:"Watch settings sections"})} value={pane}
        onChange={next=>void selectPane(next)} choices={settingGroups.flatMap(({tabs})=>tabs.map(([id,name,icon])=>{const symbol=settingsIcon(id);return {
          value:id,label:name,disabled:busy,icon:!isWatchPlaybackSection(id)&&(id==='trakt'?<TraktIcon/>:providerMarkId(id)?<ProviderMark provider={id}/>:symbol?<WatchIcon name={symbol}/>:<MovieGlyph name={icon}/>)
        };}))}/>
      {onPlay&&<button type="button" className="tsugi-watch-settings-back tsugi-watch-nav-item" disabled={busy} onClick={()=>void selectPane(settingsReturnPane.current)}><WatchIcon name="Back"/><span><Trans>Back to streaming hub</Trans></span></button>}
    </nav>}
    {!workspace&&<h3 id={titleId}><Trans>Stremio addons</Trans></h3>}
    {workspace&&onPlay&&profileReady&&profileId!==undefined&&['home','discover','calendar','continue','asian-drama','amvs'].includes(pane)&&<WatchCatalogueBoard key={JSON.stringify([profileId,pane,boardSearch,boardSearchKind])} initialQuery={boardSearch} initialKind={boardSearchKind} searchMount={searchMount} searchOnly={pane==='asian-drama'||pane==='amvs'} homeLayoutMount={homeChrome?homeLayoutMount:null} profileId={profileId} posterPattern={posterPattern} sources={sources} collections={collections} following={following} busy={busy} run={run} active={historyActive} paused={!!title} includeHistory={pane==='home'||pane==='continue'} resumeOnly={pane==='continue'} seriesDiscovery={pane==='discover'||pane==='calendar'} calendarOnly={pane==='calendar'} browseNavigation={hubNavigation} viewContinue={()=>void selectPane('continue')} cardActions={cardActions} openTitle={(item,sourceId,opener)=>void openTitle(item,sourceId,false,opener)} openHistory={openHistory} historyMenuDestination={historyMenuDestination} openAddons={()=>void selectPane('addons')}/>}
    {workspace&&onPlay&&profileReady&&profileId!==undefined&&pane==='asian-drama'&&<WatchAsianDrama key={profileId} profileId={profileId} detailOpen={!!title} busy={busy} posterPattern={posterPattern} queue={collections?.queue} cardActions={cardActions} openTitle={item=>void openTitle(item)} openHistory={openHistory} openQueue={()=>void selectPane('queue')} viewHistory={()=>void selectPane('history')} openTmdb={()=>void selectPane('tmdb')}/>}
    {workspace&&onPlay&&profileReady&&profileId!==undefined&&pane==='amvs'&&<div className="tsugi-watch-board" hidden={!!title} inert={!!title}><WatchAmvLibrary profileId={profileId} active={historyActive&&!title} searchWatch={busy?undefined:searchAnimeFromAmv}/></div>}
    {workspace&&onPlay&&isWatchPlaybackSection(pane)&&<section className="min-w-0" data-ui="watch-playback-settings"><WatchPlaybackSettings key={pane} section={pane} subtitleScope={profileId===undefined?undefined:{profileId,sources:sources.filter(s=>s.enabled&&s.manifest.resources.includes('subtitles')).map(s=>({sourceId:s.sourceId,name:s.manifest.name}))}}/></section>}
    {show('profile')&&<>
    <p><Trans>Each local profile has its own addons, without an AIOStreams connection. Browse catalogues and select supported direct HTTPS streams in Watch.</Trans></p>
    <p><Trans>Configured links are protected by your Windows account and excluded from portable backups. Local profiles are not password-protected from other people using this Windows account. Only contact addon hosts you trust.</Trans></p>
    <div className="tsugi-watch-form-stack" data-ui="stremio-profile-management">
      <div className="tsugi-account-avatar-heading">
        <h4><Trans>Addon profiles</Trans></h4>
        {profileState&&activeProfile&&<AccountAvatarCircles entries={[activeProfile,...profileState.profiles.filter(profile=>profile.profileId!==profileId)]
          .map(({profileId:id,name})=>({id,name,avatar:<WatchProfileAvatar profileId={id} name={name}/>}))}/>}
      </div>
      {profileState&&activeProfile&&<>
        <label><Trans>Active addon profile</Trans><select data-ui="watch-active-profile-select" aria-label={t`Active addon profile`} className="tsugi-menu-select w-full" value={profileId} disabled={busy} onChange={e=>void changeProfile({kind:'profile-switch',profileId:Number(e.target.value)})}>
          {profileState.profiles.map(p=><option key={p.profileId} value={p.profileId}>{p.name}</option>)}
        </select></label>
        <form className="tsugi-watch-profile-form" data-ui="watch-rename-profile" onSubmit={e=>{e.preventDefault();const name=renameName.trim();if(!busy&&name&&name!==activeProfile.name)void changeProfile({kind:'profile-rename',profileId:activeProfile.profileId,name});}}>
          <label><Trans>Profile name</Trans><input aria-label={t`Profile name`} className="tsugi-read-input w-full min-w-0" autoComplete="off" required maxLength={64} value={renameName} disabled={busy} onChange={e=>setRenameName(e.target.value)}/></label>
          <button type="submit" className="tsugi-read-action tsugi-series-primary" disabled={busy||!renameName.trim()||renameName.trim()===activeProfile.name}><Trans>Rename active profile</Trans></button>
        </form>
        <WatchProfilePicture key={activeProfile.profileId} profileId={activeProfile.profileId} name={activeProfile.name} busy={busy} onChanged={()=>setAvatarRevision(n=>n+1)}/>
        {profileState.profiles.length<6&&<form className="tsugi-watch-profile-form" data-ui="watch-create-profile" onSubmit={e=>{e.preventDefault();if(!busy&&profileName.trim())void changeProfile({kind:'profile-create',name:profileName});}}>
          <label><Trans>New profile name</Trans><input aria-label={t`New profile name`} className="tsugi-read-input w-full min-w-0" autoComplete="off" required maxLength={64} value={profileName} disabled={busy} onChange={e=>setProfileName(e.target.value)}/></label>
          <button type="submit" className="tsugi-read-action" disabled={busy||!profileName.trim()}><Trans>Create profile</Trans></button>
        </form>}
        {profileState.profiles.length>1&&<details>
          <summary><Trans>Delete an inactive profile</Trans></summary>
          <div className="space-y-2">
            <p><Trans>Deleting a profile removes its saved addon configurations, connected account credentials, imported anime collection and source assignments, and local Watch history. Switch away from it first. This cannot be undone.</Trans></p>
            <label><Trans>Profile to delete</Trans><select className="tsugi-menu-select w-full" disabled={busy} value={deleteId} onChange={e=>{setDeleteId(Number(e.target.value));setDeleteName('');}}>
              <option value={0}>{t`Select`}</option>{profileState.profiles.filter(p=>p.profileId!==profileId).map(p=><option key={p.profileId} value={p.profileId}>{p.name}</option>)}
            </select></label>
            {deleteTarget&&<><label><Trans>Confirm profile name</Trans><input className="tsugi-read-input w-full min-w-0" disabled={busy} autoComplete="off" value={deleteName} onChange={e=>setDeleteName(e.target.value)}/></label>
              <HoldConfirm key={deleteTarget.profileId} label={t`Delete profile`} disabled={busy||deleteName!==deleteTarget.name} onConfirm={()=>void changeProfile({kind:'profile-remove',profileId:deleteTarget.profileId,confirmedName:deleteName})}/></>}
          </div>
        </details>}
      </>}
      <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void refreshProfiles()}><Trans>Refresh profiles</Trans></button>
    </div>
    </>}
    {show('stremio','nuvio')&&profileReady&&profileId!==undefined&&<StremioAccountImport key={workspace?profileId+':'+pane:profileId} fixedProvider={workspace?(pane==='nuvio'?'nuvio':'stremio'):undefined} profileId={profileId} busy={busy} run={run} onActive={setImportActive} onConnect={()=>{clearReview();setImportReport(null);}} onSources={result=>{updateSources(result.sources,profileId);setImportReport({profileId,result});if(workspace&&onPlay)setPane('home');}}/>}
    {show('manual')&&<>
    <form className="tsugi-watch-form-stack" onSubmit={e=>{e.preventDefault();void inspect();}}>
      <h4 className="tsugi-settings-section-header"><WatchIcon name="Plus" aria-hidden/><Trans>Add a manifest</Trans></h4>
      <label><Trans>Configured manifest URL</Trans><input className="tsugi-read-input w-full min-w-0" type="password" autoComplete="off" spellCheck={false} maxLength={16384} value={url} required disabled={manualBlocked} onChange={e=>{setUrl(e.target.value);setConsent(false);}}/></label>
      <label className="flex items-start gap-2"><input type="checkbox" checked={consent} disabled={manualBlocked} onChange={e=>setConsent(e.target.checked)}/><Trans>I trust this addon host and want Tsugi to contact it.</Trans></label>
      <button type="submit" className="tsugi-read-action" disabled={manualBlocked||!url.trim()||!consent}><Trans>Review addon</Trans></button>
    </form>
    {review&&<div className="space-y-2" data-ui="stremio-review">
      <h4 className="flex items-center gap-3 break-words"><AddonLogo logo={review.manifest.logo}/>{review.manifest.name}</h4>
      <p>{review.manifest.version} · {review.manifest.resources.join(', ')}</p>
      <p>{review.manifest.catalogs.length} <Trans>catalogues</Trans></p>
      {review.manifest.configurationRequired&&<p role="alert"><Trans>This addon needs configuration before installation.</Trans></p>}
      {review.manifest.p2p&&<p><Trans>This addon declares peer-to-peer support. Tsugi does not enable peer-to-peer playback here.</Trans></p>}
      {review.manifest.adult&&<p><Trans>This addon declares adult content.</Trans></p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="tsugi-read-action" disabled={manualBlocked||review.manifest.configurationRequired} onClick={()=>void change({kind:'install',reviewId:review.reviewId})}><Trans>Install into profile</Trans></button>
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void cancel()}><Trans>Cancel review</Trans></button>
      </div>
    </div>}
    </>}
    {workspace&&onPlay&&pane==='manual'&&<div className="tsugi-watch-form-stack tsugi-watch-plugin-note" data-ui="watch-plugin-shortcut">
      <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void selectPane('plugins')}><Trans>Plugins</Trans></button>
    </div>}
    {workspace&&onPlay&&pane==='plugins'&&<section aria-labelledby={titleId+'-plugins'} className="tsugi-watch-form-stack" data-ui="watch-plugins">
      <h4 id={titleId+'-plugins'}><Trans>Plugins</Trans></h4>
      <p><Trans>Native Nuvio plugins aren’t supported in this build. You can still import Stremio-compatible addons from your Nuvio account.</Trans></p>
      <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void selectPane('nuvio')}><Trans>Open Nuvio import</Trans></button>
    </section>}
    {show('addons')&&<>
    <section className="tsugi-watch-addon-section tsugi-settings-section">
      <header className="tsugi-watch-addon-section-head">
        <div>
          <h4 className="tsugi-settings-section-header"><WatchIcon name="Layers" aria-hidden/><Trans>Installed addons</Trans></h4>
          {workspace&&<p><Trans>Sources are tried in this order. Use the arrows to change their priority.</Trans></p>}
        </div>
        <button type="button" className="tsugi-read-action tsugi-watch-refresh" disabled={busy} onClick={()=>void refreshProfiles()}><Trans>Refresh installed addons</Trans></button>
      </header>
    {workspace&&onPlay&&profileReady&&profileId!==undefined&&<WatchSearchSourceSetting key={profileId} profileId={profileId} sources={sources} busy={busy}/>}
    {profileReady&&!sources.length&&<p><Trans>No addons installed for this profile.</Trans></p>}
    <div className="tsugi-watch-addon-list" data-ui="watch-installed-addons">{sources.map((s,index)=><div key={s.sourceId} data-stremio-source-id={s.sourceId} className="tsugi-watch-addon-row">
      <div className="tsugi-watch-addon-identity">
        <AddonLogo logo={s.manifest.logo}/>
        <div className="tsugi-watch-addon-copy"><span>{watchAddonDisplayName(s,sources)}</span><small>{s.manifest.version} · {s.enabled?t`Enabled`:t`Disabled`}</small>
          {profileId !== undefined && <SourceHealthBadge source={watchSourceHealth(profileId, s)} announce />}
        </div>
      </div>
      <div className="tsugi-watch-addon-actions">
        {profileId !== undefined && !!defaultHealthCatalogue(s) && <SourceHealthCheck source={watchSourceHealth(profileId, s)} disabled={busy || !profileReady} onCheck={()=>void checkWatchSource(s)} />}
        {(s.manifest.configurable||s.manifest.configurationRequired)&&<button type="button" className="tsugi-watch-addon-configure" disabled={blocked} aria-expanded={configureId===s.sourceId} aria-controls={titleId+'-configure-'+s.sourceId} onClick={()=>void openConfiguration(s.sourceId)}><Trans>Configure</Trans></button>}
        <button type="button" className="tsugi-watch-addon-toggle" disabled={busy} aria-pressed={s.enabled} onClick={()=>void change({kind:'set-enabled',sourceId:s.sourceId,enabled:!s.enabled})}>{s.enabled?t`Disable`:t`Enable`}</button>
        <button type="button" className="tsugi-watch-addon-icon" aria-label={t`Move up`} title={t`Move up`} disabled={busy||index===0} onClick={()=>void change({kind:'move',sourceId:s.sourceId,position:index-1})}><FiArrowUp aria-hidden/></button>
        <button type="button" className="tsugi-watch-addon-icon" aria-label={t`Move down`} title={t`Move down`} disabled={busy||index===sources.length-1} onClick={()=>void change({kind:'move',sourceId:s.sourceId,position:index+1})}><FiArrowDown aria-hidden/></button>
        <button type="button" className="tsugi-watch-addon-icon" aria-label={t`Remove`} title={t`Remove`} disabled={busy} onClick={()=>void change({kind:'remove',sourceId:s.sourceId})}><FiTrash2 aria-hidden/></button>
      </div>
    {configureId===s.sourceId&&<div id={titleId+'-configure-'+s.sourceId} className="tsugi-watch-addon-inline tsugi-watch-form-stack" data-ui="addon-configure">
      <h4><Trans>Update addon settings</Trans></h4>
      {!replacement&&<><p><Trans>After configuring in your browser, refresh the manifest if the link is unchanged, or paste the new link below if the provider generates one.</Trans></p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void updateConfiguration({kind:'refresh-source',sourceId:s.sourceId})}><Trans>Refresh manifest</Trans></button>
        <button type="button" className="tsugi-watch-text-action" disabled={busy} onClick={()=>void closeConfiguration()}><Trans>Close</Trans></button>
      </div>
      <form className="tsugi-watch-form-stack" onSubmit={e=>{e.preventDefault();void inspectReplacement(s.sourceId);}}>
        <label><Trans>New manifest link</Trans><input className="tsugi-read-input w-full min-w-0" type="password" autoComplete="off" spellCheck={false} maxLength={16384} value={replacementUrl} disabled={busy||!!replacement} onChange={e=>{setReplacementUrl(e.target.value);setReplacementConsent(false);}}/></label>
        <label className="tsugi-watch-addon-consent"><input type="checkbox" checked={replacementConsent} disabled={busy||!!replacement} onChange={e=>setReplacementConsent(e.target.checked)}/><Trans>I trust this addon provider.</Trans></label>
        <button type="submit" className="tsugi-read-action" disabled={busy||!replacementConsent||!replacementUrl.trim()}><Trans>Review update</Trans></button>
      </form></>}
      {replacement&&<div className="tsugi-watch-form-stack" data-ui="addon-replacement-review">
        <h4>{replacement.manifest.name} · {replacement.manifest.version}</h4>
        <p><Trans>Your addon position and enabled state will be preserved.</Trans></p>
        <div className="flex flex-wrap gap-2"><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void updateConfiguration({kind:'replace-source',sourceId:s.sourceId,reviewId:replacement.reviewId})}><Trans>Apply update</Trans></button><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void closeConfiguration()}><Trans>Cancel</Trans></button></div>
      </div>}
    </div>}
    </div>)}</div>
    </section>
    </>}
    {workspace&&(pane==='favorites'||pane==='queue')&&<WatchSaved key={JSON.stringify([profileId,pane])}
      pane={pane} rows={collections?.[pane]} headingId={titleId} profileId={profileId} hidden={!!title} disabled={busy}
      posterPattern={posterPattern} actions={cardActions} onOpen={(item,opener)=>void openTitle(item,undefined,false,opener)}
      onChange={(item,enabled,position)=>changeCollection(pane,item,enabled,position)}/>}
    {workspace&&onPlay&&pane==='following'&&profileReady&&profileId!==undefined&&<WatchFollowingShelf key={profileId} hidden={!!title} headingId={titleId} rows={following} posterPattern={posterPattern} busy={busy} cardActions={cardActions} openTitle={item=>void openTitle(item)} unfollow={changeFollowing}/>}
    {workspace&&onPlay&&pane==='taste'&&profileReady&&profileId!==undefined&&<WatchTaste key={profileId} profileId={profileId}
      active={historyActive} hidden={!!title} busy={busy} headingId={titleId} posterPattern={posterPattern}
      masthead={tasteHeroMasthead ? {name:activeProfile?.name} : undefined}
      openTitle={(item,opener)=>void openTitle(item,undefined,false,opener)}
      resumeTitle={(progress,opener)=>openHistory(progress,undefined,'default',opener)}
      favorites={collections?.favorites} changeFavorite={(item, enabled)=>changeCollection('favorites',item,enabled)}
      openFavorites={()=>void selectPane('favorites')} openContinue={()=>void selectPane('continue')}
      searchWatch={(kind,query)=>{
        if(flight.current || busy)return;
        void selectPane(kind==='anime'?'anime':kind==='series'?'discover':'home');
        if(kind==='anime')setAnimeSearch(query);
        else {setBoardSearchKind(kind);setBoardSearch(query);}
      }}
      actions={<WatchDoubleFeature profileId={profileId} disabled={busy} queue={collections?.queue} onAdd={addDoubleFeature}/>}/>}
    {workspace&&pane==='history'&&profileReady&&profileId!==undefined&&<WatchHistory key={profileId} profileId={profileId} headingId={titleId} collections={collections} busy={busy} active={historyActive} hidden={!!title} simklConnected={activeTrackers?.simkl===true} run={run} open={openHistory}/>}
    {workspace&&(pane==='anime'||pane==='anime-import')&&profileReady&&profileId!==undefined&&<MalAnimeLibrary key={profileId+':'+pane} ref={pane==='anime'?animeNavigation:undefined} onNestedViewChange={pane==='anime'?setAnimeNestedView:undefined} profileId={profileId} posterPattern={posterPattern} showMalBadges={showMalBadges} sources={sources} busy={busy} historyActive={pane==='anime'&&historyActive} setupOnly={!onPlay||pane==='anime-import'} detailOpen={!!title} searchMount={searchMount} initialSearch={pane==='anime'?animeSearch:undefined} collections={collections} following={following} onFollow={item=>toggleTitleFollowing(item,true)} onUnfollow={changeFollowing} run={run} cardActions={onPlay?cardActions:undefined} openTitle={(item,sourceId)=>void openTitle(item,sourceId)} openHistory={openHistory} clearTitle={clearTitle} openAddons={()=>void selectPane('addons')} openPlaybackSettings={onPlay?()=>void selectPane('playback'):undefined}/>}
    {workspace&&pane==='artwork'&&profileReady&&profileId!==undefined&&(nativePoster?<WatchPosterSettings key={profileId} ratings={ratingFlags} onRatingChange={(provider,value)=>{writeWatchRatingFlag(profileId,provider,value);setRatingOverrides({profileId,flags:{...ratingFlags,[provider]:value}});}} showMalBadges={showMalBadges} onMalBadgesChange={enabled=>{writeMalPosterBadges(profileId,enabled);setMalPosterOverride({profileId,enabled});}} configured={!!posterPattern} unavailable={!!nativePoster?.unavailable} onSave={async pattern=>{
      const capability=await savePosterPattern(profileId,pattern);
      writePosterPattern(profileId,undefined);
      if(mounted.current)setProtectedPoster(current=>current?.profileId===profileId?{profileId,capability}:current);
    }}/>:<p role="status"><Trans>Loading poster preference…</Trans></p>)}
    {workspace&&pane==='tmdb'&&profileReady&&profileId!==undefined&&<TmdbSettings key={profileId} profileId={profileId}/>}
    {workspace&&pane==='mdblist'&&profileReady&&profileId!==undefined&&<MdblistSettings key={profileId} profileId={profileId} openTitle={item=>void openTitle(item)}/>}
    {workspace&&pane==='refract'&&(historyActive||setupConnections)&&profileReady&&profileId!==undefined&&<RefractSettings key={profileId} profileId={profileId} busy={busy} run={run}/>}
    {workspace&&pane==='trakt'&&appBridge()?.traktTracking===true&&(historyActive||setupConnections)&&profileReady&&profileId!==undefined&&<TraktSettings key={profileId} profileId={profileId}/>}
    {workspace&&pane==='simkl'&&appBridge()?.simkl===true&&(historyActive||setupConnections)&&profileReady&&profileId!==undefined&&<SimklSettings key={profileId} profileId={profileId} busy={busy} run={run} openTitle={onPlay?item=>void openTitle(item):undefined}/>}
    {workspace&&title&&<section ref={detailRef} tabIndex={-1} className={automatic?'space-y-3 tsugi-watch-detail':'space-y-3'} data-ui="watch-item-details"
      data-native-title={pane!=='anime'&&(title.mediaType==='movie'||title.mediaType==='series')?title.mediaType:undefined}>
      <div className="tsugi-watch-title-hero" data-ui="watch-detail-hero" data-has-backdrop={!!(cinema?.background||details?.background||title.background||cinema?.poster||details?.poster||title.poster)||undefined}>
        {(cinema?.background||details?.background||title.background||cinema?.poster||details?.poster||title.poster)&&<div className="tsugi-watch-title-backdrop" aria-hidden="true"><div className="tsugi-watch-title-art-primary"><Artwork eager src={titleBackdropSources} alt=""/></div><div className="tsugi-watch-title-blur-layer"><Artwork eager src={titleBackdropSources} alt=""/></div></div>}
        <div className="tsugi-watch-title-art"><Artwork src={watchPosterSources({...title,identities:[...(title.identities??[]),...(cinema?.identities??[]),...(cinema?[cinema.id]:[])],imdbId:cinema?.imdbId??title.imdbId},posterPattern,details?.poster??cinema?.poster)} alt={title.name}/></div>
        {!!onPlay&&!!cinema?.trailers?.length&&<WatchTitleTrailer key={JSON.stringify([profileId,title.mediaType,title.id,cinema.id])} title={title.name} itemId={title.id} trailers={cinema.trailers} active={historyActive&&!sourceOpen&&!busy&&!titleLoading} automatic={automatic&&!!titleBackdropSources.length&&autoTrailer} manual={manualTrailer} onManualClose={closeManualTrailer}/>}
        <div className="tsugi-watch-title-copy">
          <small className="tsugi-watch-detail-kicker">{isWatchMovie(title.mediaType)?t`Movie`:title.mediaType==='anime'?t`Anime`:t`Series`}</small>
          {cinema?.tagline&&<p className="tsugi-watch-tagline">{cinema.tagline}</p>}
          <h4 className="tsugi-watch-title-name">{cinema?.logo?<span className="tsugi-watch-title-logo-frame"><Artwork eager src={cinema.logo} alt={details?.name??title.name} standIn={<span className="tsugi-watch-featured-logo-fallback">{details?.name??title.name}</span>} className="tsugi-watch-title-logo"/></span>:details?.name??title.name}</h4>
          <div className="tsugi-watch-title-meta">
            {hasEpisodeTab&&knownSeasonCount>0&&<span>{knownSeasonCount===1?<Trans>1 season</Trans>:<Trans>{knownSeasonCount} seasons</Trans>}</span>}
            {(details?.releaseInfo||cinema?.releaseInfo)&&<span>{details?.releaseInfo??cinema?.releaseInfo?.slice(0,4)}</span>}
            {details?.imdbRating!==undefined&&<span><ProviderRating provider="imdb" label={t`IMDb`} value={details.imdbRating.toFixed(1)+'/10'}/></span>}
            {cinema?.tmdbRating!==undefined&&<span className="tsugi-watch-rating" data-rating-source="tmdb"><ProviderRating provider="tmdb" label={t`TMDB`} value={cinema.tmdbRating.toFixed(1)+'/10'}/></span>}
            {title.malRating!==undefined&&<span className="tsugi-watch-rating"><ProviderRating provider="mal" label={t`MAL`} value={title.malRating.toFixed(1)+'/10'}/></span>}
            <WatchRatingBadges item={{...title,imdbId:cinema?.imdbId??title.imdbId,identities:[...(title.identities??[]),...(cinema?.identities??[]),...(cinema?[cinema.id]:[])]}} detail={historyActive&&!sourceOpen} imdbScore={details?.imdbRating}/>
            {details?.runtime?<span>{details.runtime}</span>:cinema?.runtime?<span><Trans>{cinemaRuntime} min</Trans></span>:null}
          </div>
          {genres?.length? <p className="tsugi-watch-muted">{genres.join(' · ')}</p>:null}
          {(cinema?.description||details?.description||title.description)&&<p className="break-words">{cinema?.description??details?.description??title.description}</p>}
          {automatic&&<div className="tsugi-watch-title-actions">
            {heroVideoId&&<button type="button" {...magneticAction} data-ui="watch-play-title" className="tsugi-read-action tsugi-series-primary" disabled={busy||titleLoading} onClick={()=>selectVideo(heroVideoId)}><MovieGlyph name="tv"/><span>{canResumeHero?<Trans>Resume</Trans>:<Trans>Play</Trans>}</span></button>}
            {(['favorites','queue'] as const).map(collection=>{
              const saved=savedIn(collection,title);
              const item:WatchCollectionItem={id:title.id,mediaType:title.mediaType,name:details?.name??title.name,poster:cinema?.poster??details?.poster??title.poster,background:cinema?.background??details?.background??title.background};
              return <button key={collection} type="button" className="tsugi-read-action tsugi-watch-title-secondary" aria-pressed={saved} disabled={busy||titleLoading||!collections} onClick={()=>void toggleCollection(collection,item)}>{collection==='favorites'?<BrushHeart fill={saved?'currentColor':'none'}/>:<MovieGlyph name="list"/>}{collection==='favorites'?(saved?t`Favorited`:t`Add to favorites`):(saved?t`In queue`:t`Add to queue`)}</button>;
            })}
            {onPlay&&<TitleActionMenu key={JSON.stringify([profileId,title.mediaType,title.id])} title={details?.name??title.name} actions={detailActions(title)} disabled={busy||titleLoading}/>}

          </div>}
        </div>
      </div>
      {!automatic&&<div className="flex flex-wrap items-center justify-start gap-2">{onPlay&&<TitleActionMenu key={JSON.stringify([profileId,title.mediaType,title.id])} title={details?.name??title.name} actions={detailActions(title)} disabled={busy||titleLoading}/>}</div>}
      {resumeMatch?.episodeTitle&&<p>{resumeMatch.episodeTitle}</p>}
      {resumeMs>0&&<p><Trans>Saved playback position:</Trans> {watchTime(resumeMs)}</p>}
      {automatic&&<nav className="tsugi-watch-text-tabs tsugi-watch-detail-tabs" data-ui="watch-detail-tabs" data-selection-glide="border" aria-label={t`Title sections`}>
        {([...(hasEpisodeTab?[['episodes',t`Episodes`] as const]:[]),['cast',t`Cast & crew`] as const,['details',t`Details`] as const,['related',t`More like this`] as const]).map(([id,label])=><button key={id} type="button" aria-pressed={activeDetailTab===id} onClick={()=>setDetailTab(id)}>{label}</button>)}
        <SelectionGlide kind="border" selection={activeDetailTab} keyboard/>
      </nav>}
      <div className={automatic?'tsugi-watch-detail-grid':'contents'}>
      <div className="tsugi-watch-detail-main">
      {!automatic&&videos.length>0&&<label className="block"><Trans>Video</Trans><select aria-label={t`Video`} className="tsugi-read-input w-full" value={videoId} disabled={busy} onChange={e=>selectVideo(e.target.value)}><option value=""><Trans>Select an episode or video</Trans></option>{videos.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}
      {automatic&&hasEpisodeTab&&videos.length>0&&<section className="space-y-3" data-ui="watch-episode-grid" hidden={activeDetailTab!=='episodes'}>
        <header className="tsugi-watch-episode-toolbar">
          <h4 className="tsugi-watch-episode-count">{isWatchMovie(title.mediaType)?<Trans>Videos</Trans>:<Trans>Episodes</Trans>} <span data-count-badge="heading">{shownEpisodes.length}</span></h4>
          <div className="tsugi-watch-filter-controls">
          <select aria-label={t`Select season`} className="tsugi-menu-select" value={selectedSeason} disabled={busy} onChange={e=>setSeasonChoice(e.target.value)}>
            {seasons.map(s=><option key={s} value={s}>{s==='other'?t`Other episodes`:s==='0'?t`Specials (season 0)`:t`Season ${s}`}</option>)}
          </select>
          <select aria-label={t`Filter episodes`} className="tsugi-menu-select" value={historyKnown?episodeFilter:'all'} disabled={busy||!historyKnown} onChange={e=>setEpisodeFilter(e.target.value as typeof episodeFilter)}>
            <option value="all"><Trans>All episodes</Trans></option><option value="unwatched"><Trans>Unwatched</Trans></option><option value="watched"><Trans>Watched</Trans></option>
          </select>
          </div>
        </header>
        {!shownEpisodes.length&&<p className="tsugi-watch-muted"><Trans>No episodes in this selection.</Trans></p>}
        <div className="tsugi-watch-episode-list" data-long-episodes={shownEpisodes.length>60||undefined}>{shownEpisodes.map(video=>{const art=video.episode===null?undefined:seasonArtByNumber.get(video.episode)??undefined;const episodeRuntime=art?.runtime,progress=episodeProgress(video),remote=remoteWatched(video),seasonNumber=video.season,episodeNumber=video.episode;return <button key={video.id} type="button" className="tsugi-read-action tsugi-watch-episode" data-video-id={video.id} data-has-progress={!!progress&&progress.durationMs>0||undefined} aria-current={videoId===video.id?'true':undefined} disabled={busy} onClick={()=>selectVideo(video.id)}>
          <span className="tsugi-watch-episode-art" aria-hidden="true"><EpisodeArtwork sources={[art?.thumbnail,video.thumbnail,cinema?.background,details?.background].filter((value):value is string=>!!value)}/>{episodeNumber!==null&&<span className="tsugi-watch-episode-number">{episodeNumber}</span>}{art?.tmdbRating!==undefined&&<span className="tsugi-watch-episode-rating">★ {art.tmdbRating.toFixed(1)}</span>}{progress&&progress.durationMs>0&&<span className="tsugi-watch-episode-progress" style={{width:Math.min(100,100*progress.positionMs/progress.durationMs)+'%'}}/>}</span>
          <span className="tsugi-watch-episode-copy min-w-0 flex-1 break-words"><strong>{art?.name??video.name}</strong><span className="tsugi-watch-episode-meta">{seasonNumber!==null&&episodeNumber!==null&&<span><Trans>S{seasonNumber} E{episodeNumber}</Trans></span>}{art?.runtime&&<span><Trans>{episodeRuntime} min</Trans></span>}{remote&&!progress?.completed&&<span><Trans>Watched on SIMKL</Trans></span>}</span>{(video.description||art?.description)&&<span className="tsugi-watch-episode-synopsis line-clamp-2">{video.description??art?.description}</span>}</span>
          <span className="ms-auto tsugi-watch-episode-action" data-completed={(progress?.completed||remote)||undefined}><MovieGlyph name="tv"/>{progress?.completed?<Trans>Watched</Trans>:progress&&progress.positionMs>0?<Trans>Continue</Trans>:remote?<Trans>Watched</Trans>:<Trans>Watch</Trans>}</span>
        </button>})}</div>
      </section>}
      {titleLoading&&<p role="status" data-ui="watch-title-loading" className="tsugi-watch-muted"><Trans>Resolving playable titles and episodes…</Trans></p>}
      {!titleLoading&&!videoId&&!videos.length&&(!automatic||activeDetailTab==='episodes'||activeDetailTab==='details')&&<p><Trans>Select a video from a compatible metadata addon before requesting streams.</Trans></p>}
      <div data-ui="watch-detail-cast" className="tsugi-watch-detail-panel" hidden={automatic&&activeDetailTab!=='cast'}>
      {automatic&&!credits.length&&!details?.directors?.length&&!cinema?.castMembers?.length&&!castNames?.length&&<p className="tsugi-watch-muted"><Trans>No cast or crew information available.</Trans></p>}
      {(credits.length>0||!!details?.directors?.length)&&<section className="tsugi-watch-credits" data-ui="watch-title-credits">
        {!credits.some(credit=>credit.role==='director')&&!!details?.directors?.length&&<div><h5><Trans>Directed by</Trans></h5><p>{details.directors.join(', ')}</p></div>}
        {credits.map(credit=><div key={credit.role}><h5>{creditLabels[credit.role]}</h5><p>{credit.names.join(', ')}</p></div>)}
      </section>}
      {cinema?.castMembers?.length?<MediaRow contained shape="poster" title={t`Cast`} itemClass="basis-[8rem] sm:basis-[9rem] lg:basis-[10rem]">
        {cinema.castMembers.map(person=><article key={person.id} data-ui="watch-cast-card" className="tsugi-watch-cast-card"><div className="tsugi-watch-cast-portrait"><Artwork src={person.portrait??null} alt={person.name}/></div><strong>{person.name}</strong>{person.character&&<small>{person.character}</small>}</article>)}
      </MediaRow>:!!castNames?.length&&<section className="tsugi-watch-credits"><div><h5><Trans>Cast</Trans></h5><p>{castNames.join(', ')}</p></div></section>}
      </div>
      {automatic&&<div className="tsugi-watch-detail-panel" data-ui="watch-detail-related" hidden={activeDetailTab!=='related'}>
      {seriesLinks && <AnimeSeriesLinks key={JSON.stringify([profileId, seriesLinks.malId, seriesLinks.title])} {...seriesLinks} active={activeDetailTab === 'related'} />}
      {!seriesLinks&&!cinema?.related?.length&&<p className="tsugi-watch-muted"><Trans>No related titles available.</Trans></p>}
      {!!cinema?.related?.length&&<section data-ui="watch-related-titles" className="min-w-0 pt-4">
        <MediaRow contained shape="poster" title={t`More Like This`}>
          {cinema.related.map(item=><WatchPosterCard ratingItem={item} key={item.id} title={item.name} image={watchPosterSources(item,posterPattern)} subtitle={item.releaseInfo?.slice(0,4)} disabled={busy} contextActions={cardActions(item)} onClick={()=>void openTitle(item,undefined,true)}/>)}
        </MediaRow>
      </section>}
      </div>}
      {automatic&&<div className="tsugi-watch-detail-panel" data-ui="watch-detail-information" hidden={activeDetailTab!=='details'}>
        <h4><Trans>Metadata and availability</Trans></h4>
        {!cinema&&<p className="tsugi-watch-muted"><Trans>No additional TMDB metadata is available.</Trans></p>}
        {cinema&&profileId!==undefined&&<WatchTitleContext key={JSON.stringify([profileId,title.mediaType,title.id,cinema.tmdbId])} profileId={profileId} cinema={cinema} posterPattern={posterPattern} busy={busy} openTitle={item=>void openTitle(item,undefined,true)}/>}
      </div>}
      </div>
      <aside className={automatic?'tsugi-watch-detail-aside':'contents'} data-ui={automatic?'watch-detail-summary':undefined}>
        {automatic&&hasEpisodeTab&&videos.length>0&&<section className="tsugi-watch-detail-progress">
          <h4><Trans>Your progress</Trans></h4>
          {historyKnown?<><div className="tsugi-watch-progress-label"><strong>{completedEpisodes}/{videos.length}</strong><span>{knownProgressPercent}%</span></div>
          <progress aria-label={t`Episodes watched`} max={videos.length} value={completedEpisodes}/><small className="tsugi-watch-muted"><Trans>Known episodes watched</Trans></small></>:<p className="tsugi-watch-muted"><Trans>Watch progress is not available yet.</Trans></p>}
        </section>}
        {automatic&&titleFacts.length>0&&<section className="tsugi-watch-title-facts"><h4>{isWatchMovie(title.mediaType)?<Trans>Movie information</Trans>:<Trans>Series information</Trans>}</h4>
          <dl>{titleFacts.map(row=><div key={row.label}><dt>{row.provider?<ProviderRating provider={row.provider} label={row.label}/>:row.label}</dt><dd>{row.value}</dd></div>)}</dl>
        </section>}
      {automatic&&<div className="tsugi-watch-detail-recovery"><button type="button" className="tsugi-watch-text-action" disabled={busy} onClick={searchTitleInAddons}><Trans>Search this title across addons</Trans></button>{desktopArea?.openServerSearch&&<button type="button" className="tsugi-watch-text-action" disabled={busy} onClick={()=>desktopArea.openServerSearch?.(title.name)}><Trans>Find on AIOStreams / media server</Trans></button>}</div>}
      {onPlay&&appBridge()?.simkl===true&&profileReady&&profileId!==undefined&&<SimklTitleStatus key={JSON.stringify([profileId,title.mediaType,title.id])} profileId={profileId} mediaType={title.mediaType} itemId={title.id} cachedStatus={cachedSimkl?.status} busy={busy||titleLoading} run={run}/>}
      <details className="tsugi-watch-provider-details"><summary><Trans>Metadata sources</Trans></summary><div className="flex flex-wrap gap-2">{sources.filter(s=>s.enabled&&s.manifest.resources.includes('meta')).map(s=><button key={s.sourceId} type="button" className="tsugi-read-action" disabled={busy||titleLoading} onClick={()=>void readMetadata(title,s.sourceId)}><Trans>Details</Trans> · {s.manifest.name}</button>)}</div></details>
      </aside>
      </div>
      {automatic&&sourceOpen&&createPortal(<section ref={streamDialog} tabIndex={-1} className="tsugi-watch-stream-page" hidden={!historyActive} inert={!historyActive} role="dialog" aria-modal={historyActive||undefined} aria-label={t`Choose your stream`} onScroll={event=>{event.currentTarget.dataset.streamScrolled=event.currentTarget.scrollTop>8?'true':'false';}}>
        <StreamBackdrop artwork={[seasonArt.find(e=>e.episode===selectedVideo?.episode&&String(selectedVideo?.season)===selectedSeason)?.thumbnail,selectedVideo?.thumbnail,cinema?.background,details?.background,title.background,details?.poster,title.poster,...(title.posterAlternatives??[])].filter((value):value is string=>!!value)}/>
        <div className="tsugi-watch-stream-inner" data-ui="watch-stream-groups">
          <header className="tsugi-watch-stream-header"><div className="tsugi-stream-header-left"><button ref={streamBack} type="button" className="tsugi-read-action" disabled={busy} onClick={closeStreams}><FiArrowLeft aria-hidden/><Trans>Back</Trans></button><TsugiBrand className="tsugi-stream-brand"/><span className="tsugi-watch-muted"><Trans>Movies &amp; TV</Trans> / <Trans>Streams</Trans></span></div><button type="button" className="tsugi-stream-refresh" disabled={busy} onClick={refreshStreams}><FiRefreshCw aria-hidden/><Trans>Refresh streams</Trans></button></header>
          {streamPending!==null&&<p role="status" className="tsugi-watch-muted">{streamPending<0?<Trans>Finding streams from your addons…</Trans>:<Trans>{streamPending} providers still loading…</Trans>}</p>}
          {streamGroups&&streamPending===null&&streamGroups.every(group=>group.error==='unsupported-resource')&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>{closeStreams();void selectPane('addons');}}><Trans>Manage addons</Trans></button>}
          <AddonVersionList key={profileId} cueTitle={details?.name??title.name} context={<StreamTitleStrip key={videoId} title={details?.name??title.name} episodeTitle={selectedVideo&&!isWatchMovie(title.mediaType)?selectedVideo.name:null} season={streamSeason} number={streamEpisode} artwork={[seasonArt.find(e=>e.episode===selectedVideo?.episode&&String(selectedVideo?.season)===selectedSeason)?.thumbnail,selectedVideo?.thumbnail,cinema?.background,details?.background,title.background,details?.poster,title.poster,...(title.posterAlternatives??[])].filter((value):value is string=>!!value)} releaseInfo={details?.releaseInfo} description={selectedVideo?.description??details?.description??null} resumeMs={resumeMs} durationMs={resumeMatch?.durationMs}/>} loading={streamPending!==null} groups={streamGroups??[]} sources={sources.map(s=>({sourceId:s.sourceId,name:s.manifest.name,logo:s.manifest.logo}))} busy={busy} preferFor={title&&profileId!==undefined?{profileId,mediaType:title.mediaType,itemId:title.id}:undefined} resumeMs={resumeMs} onRetry={streamPending===null?retryStream:undefined} onPick={(group,result,index,resume)=>void playOption(index,resume,{sourceId:group.sourceId,subtitles:false,...result})}/>
          {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
        </div>
      </section>,document.body)}
      {videoId&&!automatic&&<><h4><Trans>Available sources</Trans></h4><div className="flex flex-wrap gap-2">
        {sources.filter(s=>s.enabled&&s.manifest.resources.includes('stream')).map(s=><button key={s.sourceId} type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void readOptions(s.sourceId,false)}><Trans>Streams</Trans> · {s.manifest.name}</button>)}
        {sources.filter(s=>s.enabled&&s.manifest.resources.includes('subtitles')).map(s=><button key={s.sourceId} type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void readOptions(s.sourceId,true)}><Trans>Subtitles</Trans> · {s.manifest.name}</button>)}
      </div></>}
      {options&&<div className="space-y-2" data-ui="watch-item-options"><h4>{options.subtitles?<Trans>Subtitle options</Trans>:<Trans>Stream options</Trans>}</h4>
        {options.rows.length===0?<p><Trans>No options returned by this addon.</Trans></p>:<ul className="max-h-64 overflow-auto">{options.rows.map((row,index)=><li className="tsugi-read-row break-words" key={index}><span>{row.name}</span><span className="text-sm">{row.supported?<Trans>Direct HTTPS</Trans>:row.reason==='proxy-headers'?<Trans>Proxy headers required</Trans>:<Trans>Unsupported transport</Trans>}</span>{onPlay&&!options.subtitles&&row.supported&&<div className="flex flex-wrap gap-2">{resumeMs>0&&<button type="button" className="tsugi-read-action tsugi-series-primary" disabled={busy} onClick={()=>void playOption(index,true)}><Trans>Resume</Trans></button>}<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void playOption(index)}>{resumeMs>0?<Trans>Play from beginning</Trans>:<Trans>Play</Trans>}</button></div>}</li>)}</ul>}
        {!onPlay&&<p><Trans>Compatibility preview. Open Watch from the home screen to play direct HTTPS streams.</Trans></p>}
      </div>}
    </section>}
    {busy&&<p role="status"><Trans>Loading sources…</Trans></p>}
    {importReport&&importReport.profileId===profileId&&importReport.result.historyImport&&<p role="status">{importReport.result.historyImport.unavailable?<Trans>Addon import succeeded, but Stremio watch history was unavailable. Reconnect Stremio to retry.</Trans>:<Trans>{importedCount} Continue watching entries imported from Stremio.</Trans>}</p>}
    {importReport&&importReport.profileId===profileId&&importReport.result.rejected.length>0&&<div className="space-y-2" data-ui="addon-import-report">
      <div role="status">{importReport.result.rejected.map(row=><p key={row.candidateId}>{importFailureText(row)}</p>)}</div>
      {importReport.result.retryImportId!==null&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void run(async()=>{
        const result=await retryAddonImport(importReport.profileId,importReport.result.retryImportId!);
        if(!mounted.current)return;
        updateSources(result.sources,importReport.profileId);setImportReport({profileId:importReport.profileId,result:{...result,historyImport:result.historyImport??importReport.result.historyImport}});
        if(!result.rejected.length)setNotice(t`Failed addons recovered.`);
      })}><Trans>Retry failed addons</Trans></button>}
      <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void run(async()=>{
        if(importReport.result.retryImportId!==null)await cancelAddonImport(importReport.profileId,importReport.result.retryImportId);
        if(mounted.current)setImportReport(null);
      })}><Trans>Dismiss</Trans></button>
    </div>}
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
    </div>
  </section></WatchRatingScope>;
}

function watchTime(ms:number){
  const seconds=Math.floor(ms/1000);
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
// A removed focused badge should not strand keyboard users at the document root.
function afterWatchCollectionRemoval(control:HTMLElement|undefined,headingId:string){
  const card=control?.closest<HTMLLIElement>('.tsugi-watch-collection-card');
  const next=card?.nextElementSibling??card?.previousElementSibling;
  return ()=>requestAnimationFrame(()=>{
    if(!card||card.isConnected||document.activeElement!==document.body)return;
    const target=next?.querySelector<HTMLButtonElement>('[data-ui="poster-card"]')??document.getElementById(headingId);
    if(target?.isConnected)target.focus({preventScroll:true});
  });
}

function WatchHistory({profileId,headingId,collections,busy,active,hidden,simklConnected,run,open}:{profileId:number;headingId:string;collections:WatchCollections|undefined;busy:boolean;active:boolean;hidden:boolean;simklConnected:boolean;run(work:()=>Promise<void>):Promise<void>;open:(entry:WatchProgress)=>void}){
  const [rows,setRows]=React.useState<WatchHistoryEntry[]|null>(null);
  const [failed,setFailed]=React.useState(false);
  const [revision,setRevision]=React.useState(0);
  const [syncNotice,setSyncNotice]=React.useState('');
  const mounted=React.useRef(false);
  const pendingRead=React.useRef<Promise<WatchHistoryEntry[]>|null>(null);
  // This is a profile-scoped local read. The native worker explicitly keeps
  // passive history reads from revoking a pending playback grant.
  React.useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  React.useEffect(()=>{
    if(!active){pendingRead.current=null;return;}
    let live=true;
    // StrictMode can re-run mount effects before the first local reply.
    const request=pendingRead.current??=listWatchHistory(profileId);
    void request.then(next=>{if(live){pendingRead.current=null;setRows(next);setFailed(false);}},()=>{
      if(live){pendingRead.current=null;setFailed(true);}
    });
    return()=>{live=false;};
  },[active,profileId,revision]);
  function refresh(){setRows(null);setFailed(false);setSyncNotice('');setRevision(value=>value+1);}
  async function remove(entry:WatchProgress,opener?:HTMLElement){
    const moveFocus=afterWatchCollectionRemoval(opener,headingId);
    await run(async()=>{const next=await removeWatchHistory(profileId,entry);if(mounted.current)setRows(next);});
    moveFocus();
  }
  const artwork=React.useMemo(()=>active?readWatchArtworkCandidates(profileId):()=>[],[active,profileId]);
  return <section className="tsugi-watch-collection" data-ui="watch-history" aria-labelledby={headingId} hidden={hidden||!active}>
    <div className="tsugi-watch-history-intro">
      <p className="tsugi-watch-muted"><Trans>Local playback progress for this profile. History is not sent to your addons.</Trans></p>
      {rows&&<button type="button" className="tsugi-watch-text-action" disabled={busy} onClick={refresh}><FiRefreshCw aria-hidden="true"/><Trans>Refresh history</Trans></button>}
    </div>
    {!rows&&!failed&&<p role="status" className="tsugi-watch-muted"><Trans>Loading your watch history…</Trans></p>}
    {failed&&<div className="tsugi-watch-history-intro">
      <p role="alert"><Trans>Watch history couldn’t be loaded.</Trans></p>
      <button type="button" className="tsugi-read-action" disabled={busy} onClick={refresh}><Trans>Try again</Trans></button>
    </div>}
    {syncNotice&&<p role="status">{syncNotice}</p>}
    {rows?.length===0&&<p className="tsugi-watch-muted"><Trans>No Watch history for this profile.</Trans></p>}
    {!!rows?.length&&<ul className="tsugi-watch-collection-grid" role="list">{rows.map(({progress:p,updatedAt})=>{
      const key=JSON.stringify([p.mediaType,p.itemId,p.videoId]);
      const {title,episodeTitle}=p;
      const name=episodeTitle?t`${title}: ${episodeTitle}`:title;
      const actions:CardContextAction[]=[];
      if(!p.completed)actions.push({id:'mark-watched',label:t`Mark watched`,run:()=>void run(async()=>{
        const next=await completeWatch(profileId,{progress:p,updatedAt});
        if(mounted.current)setRows(next);
      })});
      if(simklConnected&&simklCompletionSupported(p))actions.push({id:'simkl-send',label:t`Send to SIMKL`,confirmLabel:t`Confirm SIMKL watch event`,run:()=>void run(async()=>{
        setSyncNotice('');
        const added=await simklSendCompletion(profileId,{progress:p,updatedAt});
        if(mounted.current)setSyncNotice(added?t`Watch event sent to SIMKL.`:t`SIMKL acknowledged the item without adding another watch event.`);
      })});
      const confirmRemoval:CardContextAction={id:'remove-history',label:t`Remove from history`,confirmLabel:t`Confirm removal`,destructive:true,run:()=>void remove(p),runWithOpener:opener=>void remove(p,opener)};
      const item=collections?.favorites.find(item=>item.id===p.itemId&&item.mediaType===p.mediaType)??collections?.queue.find(item=>item.id===p.itemId&&item.mediaType===p.mediaType);
      // Look in the local image cache only. An exact series poster already
      // seen elsewhere can fill in for a missing episode image.
      const candidates=[...(item?watchPosterSources(item):[]),...artwork(p),...artwork({...p,videoId:p.itemId}),watchImdbBackdrop(p.itemId)];
      return <li key={key} className="tsugi-watch-collection-card">
        <PosterCard title={p.title} accessibleTitle={name} image={null} cachedArtwork={candidates.filter((url):url is string=>!!url)} disabled={busy} onClick={()=>open(p)} progress={!p.completed&&p.durationMs>0?p.positionMs/p.durationMs*100:null}/>
        <div className="tsugi-watch-history-meta">
          <div>
            {p.episodeTitle&&<p title={p.episodeTitle}>{p.episodeTitle}</p>}
            <small>{p.completed?<Trans>Completed</Trans>:<>{watchTime(p.positionMs)} / {watchTime(p.durationMs)}</>}</small>
          </div>
          <CardActionDropdown title={name} actions={[...actions,confirmRemoval]} disabled={busy} align="end" ui="watch-history-actions-menu" trigger={<button type="button" className="tsugi-watch-history-actions" data-ui="watch-history-item-actions" aria-label={t`More actions for ${name}`} title={t`More actions for ${name}`} disabled={busy}><FiMoreHorizontal aria-hidden="true"/></button>}/>
        </div>
      </li>;
    })}</ul>}
  </section>;
}
