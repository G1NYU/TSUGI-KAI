import { DetailBackButton } from '@/components/detail-back-button';
import { CompactSearch } from '@/components/shell/search-controls';
import { discordShareActions } from '@/components/media/discord-share';
import { musicShare } from '@/lib/discord-share-model';
import React from 'react';
import type { AudioBadgePack } from '@/lib/music/audio-badge-pack';
import type { AudioBadge } from '@/lib/music/audio-format';
import './discover.css';
import './radio-rows.css';
import { DiscoverEditorialHero, DiscoverEditorialEntry, type LiveDiscoverPick } from './discover-entry';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BiDisc, BiPlay } from 'react-icons/bi';
import { FiPlay, FiPlus, FiArrowRight, FiChevronRight, FiFolder, FiMoreHorizontal, FiMusic, FiSearch } from 'react-icons/fi';
import { BrushPlug, BrushRefresh, BrushHeart, BrushShuffle, BrushNext, BrushPlus } from '@/components/tsugi-icons';
import {
  catalogTrack,
  isEclipseCatalogueId, type EclipseCatalogItem, type EclipseDetail, type EclipseTrack, type MusicReleaseKind, type MusicDiscographySection,
} from '@/lib/music/eclipse';
import { youtubeMusicConnection, YOUTUBE_MUSIC_ID, type MusicConnection } from '@/lib/music/connections';
import { loadDiscoveryShelves, matchDiscoveryTracks, metadataSnapshotItem, type DiscoveryShelf } from '@/lib/music/metadata-discovery';
import { providerFor, type MusicPageSession, type MusicReleasePageSession } from '@/lib/music/providers';
import { MusicArtwork } from './music-artwork';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { MoodExplorer } from './mood-explorer';
import { DiscoverLane, DiscoverCoverTile, DiscoverCollectionPlay } from './discover-lane';
import { requestYouTubeMusic } from '@/lib/hosts/shell/youtube-music';
import { parseYouTubeMusicRadio } from '@/lib/music/youtube-music';
import { musicBrainzSearchQuery } from '@/lib/music/musicbrainz';
import { creditedYouTubeCollaborators } from '@/lib/music/artist-collaborators';
import { MusicBrainzLookup } from './musicbrainz-lookup';
import type { RecentMusicPlay } from '@/lib/music/history';
import type { QueueEntry, QueueMode } from '@/lib/music/queue';
import { isSamePlaylistPrefix, type MusicCollectionSnapshot, type MusicCollectionHistory, type MusicCollectionVisit as CollectionVisit,
  type MusicReleaseFilter as ReleaseFilter, type MusicReleasePages as ReleasePages, type MusicPlaylistVisit } from '@/lib/music/navigation';
import { QueueTrackMenu, QueueTrackContext, CatalogueByline, catalogueNavigationActions, eclipseCatalogueOpener } from './queue-track-menu';
import { CardActionDropdown, CardContextMenu, CardContextMenuHost, type CardContextAction } from '@/components/media/card-context-menu';
import { AutoMixControl, type AutoMixState } from './automix-control';
import type { SuggestionState } from './use-music-suggestions';

export type PlayCollection = (source: MusicConnection, songs: EclipseTrack[], at: number) => void;
type CollectionSaving = {
  isTrackSaved(source: MusicConnection, track: EclipseTrack): boolean;
  isCollectionSaved(source: MusicConnection, item: EclipseCatalogItem): boolean;
  onToggleTrack(source: MusicConnection, track: EclipseTrack): boolean;
  onSaveCollection(source: MusicConnection, item: EclipseCatalogItem, title: string, tracks: EclipseTrack[]): boolean;
  onQueue(source:MusicConnection,tracks:EclipseTrack[],mode:QueueMode):void;
  isArtistFollowed?(sourceId: string, artistId: string): boolean;
  trackInformation?(track: EclipseTrack, sourceId: string): CardContextAction;
  playlistAction?(track:EclipseTrack,sourceId:string):CardContextAction|undefined;
  onArtistFollow?(sourceId: string, artistId: string, title: string, next: boolean): void;
};

type Shelf = DiscoveryShelf;
type MetadataAction = 'play' | 'play-track' | 'shuffle' | QueueMode | 'save-collection' | 'save-track' | 'remove-track';

function Cover({ src, size = 'full', onReady, onUnavailable }: { src?: string; size?: 'full' | 'small'; onReady?(): void; onUnavailable?(): void }) {
  const box = size === 'small' ? 'size-11' : 'aspect-square w-full';
  return src
    ? <MusicArtwork source={src} target={size === 'small' ? 160 : 384} loading="lazy" onReady={onReady} onUnavailable={onUnavailable}
        className={box + ' tsugi-discovery-cover shrink-0 object-cover'} />
    : <span className={box + ' tsugi-discovery-cover tsugi-discovery-placeholder flex shrink-0 items-center justify-center'}>
        <BiDisc aria-hidden className="text-3xl" />
      </span>;
}

function releaseKindLabel(kind:MusicReleaseKind):string {
  switch(kind) {
    case 'album':return t`Album`;
    case 'single':return t`Single`;
    case 'ep':return t`EP`;
    case 'compilation':return t`Compilation`;
    case 'live':return t`Live release`;
  }
}

/** Reuse the OFFCUT artwork grid for provider-owned catalogue sections. */
function CatalogueGrid({heading,items,preview=false,onOpen,navPrefix,footer}:{
  heading:string;items:EclipseCatalogItem[];preview?:boolean;
  onOpen(item:EclipseCatalogItem):void;navPrefix:string;footer?:React.ReactNode;
}) {
  if(!items.length&&!footer)return null;
  return <section aria-label={heading} className="tsugi-music-detail-albums">
    <div className="tsugi-library-section-head">
      <h2>{heading}</h2><span className="oto-reference-collection-meta">{items.length} {preview?<Trans>shown</Trans>:<Trans>items</Trans>}</span>
    </div>
    <div className="tsugi-collection-release-grid">
      {items.map(item=><button key={item.type+':'+item.id} type="button" data-kind={item.type}
        data-music-nav-key={navPrefix+':'+item.type+':'+item.id}
        onClick={()=>onOpen(item)} className="min-w-0 text-left hover:brightness-110">
        <Cover src={item.artworkURL}/>
        <span className="mt-2 block truncate text-sm font-semibold">{item.title}</span>
        {(item.year||item.releaseKind)&&<small className="block text-xs text-[--tsugi-muted]">{[item.releaseKind?releaseKindLabel(item.releaseKind):undefined,item.year].filter(Boolean).join(' · ')}</small>}
      </button>)}
    </div>
    {preview&&<p className="mt-3 oto-reference-collection-meta"><Trans>The provider returned a preview of this section.</Trans></p>}
    {footer}
  </section>;
}

/** Each collection is loaded through the addon that supplied its item id. */
export function MusicCollection({
  source, selected, onClose, onPlay, saving, playing, playingSourceId, playbackQueue, playbackIndex, visible, backRef, forwardRef, historyCapture, historyState, rootCanForward = false, onRootForward, metadata = false, focusDiscography = false, onFindMetadataTrack, captureMetadataAction,
}: {
  source: MusicConnection;
  selected: EclipseCatalogItem;
  metadata?: boolean;
  focusDiscography?: boolean;
  onFindMetadataTrack(track: EclipseTrack): void;
  captureMetadataAction(): () => boolean;
  playing: EclipseTrack | null;
  playingSourceId: string;
  playbackQueue: readonly QueueEntry<EclipseTrack>[];
  playbackIndex: number;
  visible: boolean;
  onClose(): void;
  backRef?: React.MutableRefObject<(() => void) | null>;
  forwardRef?: React.MutableRefObject<(() => void) | null>;
  historyCapture?: React.RefObject<(() => MusicCollectionSnapshot) | null>;
  historyState?: MusicCollectionSnapshot;
  rootCanForward?: boolean;
  onRootForward?(): void;
  onPlay: PlayCollection;
  saving: CollectionSaving;
}) {
  const [loaded, setLoaded] = React.useState<{ source: MusicConnection; item: EclipseCatalogItem; detail: EclipseDetail } | null>(null);
  const initialHistory = historyState?.sourceId === source.id && historyState.rootId === selected.id &&
    historyState.rootType === selected.type && historyState.metadata === metadata ? historyState : undefined;
  const [history, setHistory] = React.useState<MusicCollectionHistory>(() => initialHistory ?? ({
    visits:[{item:selected,scroll:0,filter:'',showAll:false,releaseFilter:'all'}],cursor:0,
  }));
  const restore = React.useRef<CollectionVisit | null>(initialHistory?.visits[initialHistory.cursor] ?? null);
  const [trackFilter,setTrackFilter]=React.useState('');
  const [albumDisc, setAlbumDisc] = React.useState<number>();
  const [showAllTracks, setShowAllTracks] = React.useState(false);
  const [releaseFilter,setReleaseFilter]=React.useState<ReleaseFilter>('all');
  const [releasePages,setReleasePages]=React.useState<ReleasePages>({});
  const releaseSessions=React.useRef(new Map<MusicDiscographySection,MusicReleasePageSession>());
  const releaseController=React.useRef<AbortController|null>(null);
  const releaseLoading=React.useRef(new Set<MusicDiscographySection>());
  const discographyProvider=React.useMemo(()=>providerFor(metadata?youtubeMusicConnection():source),[metadata,source]);
  const collectionRegion = React.useRef<HTMLElement>(null);
  const [saveNotice,setSaveNotice]=React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const current = history.visits[history.cursor].item;
  const previousVisit = history.visits[history.cursor - 1];
  const nested = history.cursor > 0;
  const [detailRevision, setDetailRevision] = React.useState(0);
  const pages = React.useRef<MusicPageSession<EclipseDetail> | null>(null);
  const playlistPages = React.useRef(0);
  const playlistReplay = React.useRef<{ saved: MusicPlaylistVisit; refreshed: EclipseTrack[]; count: number } | null>(null);
  const [playlistChanged, setPlaylistChanged] = React.useState(false);
  const [more, setMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [pageError, setPageError] = React.useState(false);
  const refreshDetail = React.useRef<{source: MusicConnection; item: EclipseCatalogItem} | null>(null);
  const detail = loaded?.source === source && loaded.item === current ? loaded.detail : null;
  const discographyHeading=React.useRef<HTMLHeadingElement>(null);
  const initialDiscography=React.useRef(focusDiscography && !initialHistory);
  React.useLayoutEffect(()=>{
    if(!detail || !visible || current.type!=='artist' || !initialDiscography.current || !discographyHeading.current)return;
    initialDiscography.current=false;
    discographyHeading.current.focus({preventScroll:true});
    discographyHeading.current.scrollIntoView({block:'start'});
  },[detail,visible,current]);
  const artistReleases = React.useRef<{source: MusicConnection; item: EclipseCatalogItem; albums: EclipseCatalogItem[]} | null>(null);
  const sourceName = source.manifest.name;
  const matchAction = React.useRef<AbortController | null>(null);
  const [matchProgress, setMatchProgress] = React.useState<{done: number; total: number} | null>(null);
  const [matchedTracks, setMatchedTracks] = React.useState<Map<string, EclipseTrack>>(new Map());
  const latestActions = React.useRef({ saving, onPlay, onFindMetadataTrack });
  latestActions.current = { saving, onPlay, onFindMetadataTrack };
  const previousArtist = artistReleases.current;
  const releaseYear=detail?.year??current.year;
  const artistCredits=detail?.artistLinks??current.artistLinks;
  const collaborators = current.type === 'artist' && detail && (metadata || source.kind === 'youtube-music')
    ? creditedYouTubeCollaborators(detail.tracks, current.id) : [];
  const releases = detail?.albums.length ? detail.albums : current.type === 'album' && previousArtist?.source === source && previousArtist.albums.some(album => album.id === current.id) ? previousArtist.albums.filter(album=>album.id!==current.id) : [];
  const groups:NonNullable<EclipseDetail['releaseSections']>=detail?.releaseSections?.length?detail.releaseSections.map(group=>{
    const loaded=group.section?releasePages[group.section]:undefined;
    return loaded?.items.length?{...group,items:loaded.items,moreAvailable:loaded.more||loaded.limited}:group;
  }):[{title:current.type==='artist'?t`Releases`:t`More releases`,items:releases,moreAvailable:false}];
  const allReleases=groups.flatMap(group=>group.items);
  const releaseCount=new Set(allReleases.map(item=>item.id)).size;
  const moreReleases=groups.some(group=>group.moreAvailable);
  const releaseKinds=[...new Set(allReleases.flatMap(item=>item.releaseKind?[item.releaseKind]:[]))];
  const filterReleases=(items:EclipseCatalogItem[])=>releaseFilter==='all'?items:items.filter(item=>item.releaseKind===releaseFilter);
  const canLoadRelease=(section:MusicDiscographySection|undefined)=>!!section&&!!discographyProvider.openDiscography&&current.type==='artist';
  const knownReleaseKind=detail?.releaseKind??current.releaseKind;
  const catalogueTitle = detail?.title || current.title;
  const ownedArtist = source.id === YOUTUBE_MUSIC_ID ? /^UC[\w-]{1,175}$/.test(current.id)
    : (!source.kind || source.kind === 'eclipse') && isEclipseCatalogueId(current.id);
  const canFollowArtist = !metadata && current.type === 'artist' && ownedArtist && !loading &&
    detail?.id === current.id && !!saving.onArtistFollow;
  const artistFollowed = canFollowArtist && !!saving.isArtistFollowed?.(source.id, current.id);
  const bridge = appBridge();
  const radioKind = !metadata && source.id === YOUTUBE_MUSIC_ID
    ? current.type === 'artist' && detail?.artistRadioAvailable === true && bridge?.youtubeMusicArtistRadio === true ? 'artist'
      : current.type === 'album' && detail?.albumRadioAvailable === true && bridge?.youtubeMusicAlbumRadio === true ? 'album' : null
    : null;
  const catalogueRadioAction = React.useRef<AbortController | null>(null);
  const [catalogueRadioState, setCatalogueRadioState] = React.useState<'idle' | 'pending' | 'unavailable'>('idle');
  React.useLayoutEffect(() => {
    setCatalogueRadioState('idle');
    return () => { catalogueRadioAction.current?.abort(); catalogueRadioAction.current = null; };
  }, [source, current, detailRevision, visible]);

  function cancelCatalogueRadio() {
    catalogueRadioAction.current?.abort();
    catalogueRadioAction.current = null;
    setCatalogueRadioState('idle');
  }

  async function startCatalogueRadio() {
    if (!radioKind || catalogueRadioAction.current || !visible) return;
    const controller = new AbortController();
    const isCurrentPlayback = captureMetadataAction();
    catalogueRadioAction.current = controller;
    setCatalogueRadioState('pending');
    try {
      const tracks = parseYouTubeMusicRadio(await requestYouTubeMusic(radioKind === 'artist' ? 'artist-rd' : 'album-rd', current.id, controller.signal));
      if (controller.signal.aborted || !isCurrentPlayback()) return;
      if (tracks.length) { setCatalogueRadioState('idle'); onPlay(source, tracks, 0); }
      else setCatalogueRadioState('unavailable');
    } catch {
      if (!controller.signal.aborted && isCurrentPlayback()) setCatalogueRadioState('unavailable');
    } finally {
      if (catalogueRadioAction.current === controller) {
        catalogueRadioAction.current = null;
        if (!isCurrentPlayback()) setCatalogueRadioState('idle');
      }
    }
  }
  const catalogueArtist = detail?.artist || current.artist;
  const providerCover = detail?.artworkURL || current.artworkURL;
  const providerCoverKey = JSON.stringify([source.id, current.type, current.id, providerCover, detailRevision]);
  const [unavailableCover, setUnavailableCover] = React.useState<string>();
  const onProviderCoverUnavailable = React.useCallback(() => setUnavailableCover(providerCoverKey), [providerCoverKey]);
  const onProviderCoverReady = React.useCallback(() => setUnavailableCover(previous =>
    previous === providerCoverKey ? undefined : previous), [providerCoverKey]);
  React.useLayoutEffect(() => { setUnavailableCover(undefined); }, [providerCoverKey]);
  const mayShowGroupCover = !providerCover || unavailableCover === providerCoverKey;
  const albumLookup = visible && !loading && current.type === 'album' && !!catalogueArtist &&
    (artistCredits?.length ?? 0) <= 1 && appBridge()?.musicBrainzAlbum
    ? { kind: 'release-group', title: catalogueTitle, artist: catalogueArtist } as const : undefined;
  const artistLookup = visible && !loading && current.type === 'artist' && appBridge()?.musicBrainzCatalogue
    ? { kind: 'artist', name: catalogueTitle } as const : undefined;
  const catalogueLookup = albumLookup ?? artistLookup;

  React.useLayoutEffect(() => {
    setMatchProgress(null);
    return () => { matchAction.current?.abort(); matchAction.current = null; };
  }, [source, current, detailRevision, visible]);
  React.useLayoutEffect(() => { setMatchedTracks(new Map()); }, [source, current, detailRevision]);

  React.useLayoutEffect(() => {
    const region = collectionRegion.current;
    if (region && visible) { region.scrollTop = 0; region.focus({ preventScroll: true }); }
  }, [current, visible]);
  React.useEffect(() => {
    if (!current) return;
    const controller = new AbortController();
    releaseController.current=controller;
    releaseLoading.current.clear();
    setReleasePages(restore.current?.releasePages??{});
    setLoaded(null);
    setTrackFilter(restore.current?.filter ?? '');
    setAlbumDisc(restore.current?.disc);
    setShowAllTracks(restore.current?.showAll ?? false);
    setReleaseFilter(restore.current?.releaseFilter ?? 'all');
    setSaveNotice('');
    setError('');
    setLoading(true);
    setMore(false);
    setLoadingMore(false);
    setPageError(false);
    setPlaylistChanged(false);
    playlistPages.current = 0;
    playlistReplay.current = null;
    const fresh = refreshDetail.current?.source === source && refreshDetail.current.item === current;
    refreshDetail.current = null;
    const provider = providerFor(metadata ? youtubeMusicConnection() : source);
    const open = async () => {
      if (current.type !== 'playlist' || !provider.openCollection) return provider.detail(current, controller.signal, fresh);
      const session = await provider.openCollection(current, controller.signal);
      if (controller.signal.aborted) { session.close(); throw new DOMException('', 'AbortError'); }
      pages.current = session;
      const saved = fresh || restore.current?.item !== current ? undefined : restore.current.playlist;
      if (saved && session.more && session.first.tracks.length &&
          isSamePlaylistPrefix(session.first.tracks, saved.tracks)) {
        playlistReplay.current = { saved, refreshed: [...session.first.tracks], count: 0 };
        playlistPages.current = saved.pages;
        setMore(saved.more);
        return { ...session.first, tracks: saved.tracks };
      }
      setMore(session.more);
      return session.first;
    };
    open().then((result) => {
      if (!controller.signal.aborted) {
        if (current.type === 'artist') artistReleases.current = { source, item: current, albums: result.albums };
        setLoaded({ source, item: current, detail: result });
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError(metadata ? t`Collection metadata is currently unavailable.` : t`This collection is unavailable from the addon.`);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => {
      controller.abort();
      if(releaseController.current===controller)releaseController.current=null;
      for(const session of releaseSessions.current.values())session.close();
      releaseSessions.current.clear();
      releaseLoading.current.clear();
      pages.current?.close();
      pages.current = null;
    };
  }, [current, source, detailRevision, metadata]);

  async function loadMore() {
    const session = pages.current;
    if (!session?.more || loadingMore || !detail) return;
    setLoadingMore(true);
    setPageError(false);
    setPlaylistChanged(false);
    try {
      const replay = playlistReplay.current;
      if (replay) {
        const { saved, refreshed } = replay;
        // A closed native continuation cannot be reused. Replay only when
        // asked for more, then compare the old ordered occurrences exactly.
        // Retain already verified pages if a following request must retry.
        while (replay.count < saved.pages && session.more && isSamePlaylistPrefix(refreshed, saved.tracks)) {
          const loaded = await session.next();
          if (pages.current !== session) return;
          refreshed.push(...loaded.tracks);
          replay.count++;
        }
        playlistReplay.current = null;
        playlistPages.current = replay.count;
        if (replay.count !== saved.pages || refreshed.length !== saved.tracks.length ||
            !isSamePlaylistPrefix(refreshed, saved.tracks)) {
          setLoaded(previous => previous?.source === source && previous.item === current
            ? { ...previous, detail: { ...previous.detail, tracks: refreshed } } : previous);
          setMore(session.more);
          setPlaylistChanged(true);
          return;
        }
      }
      if (!session.more) { setMore(false); return; }
      const page = await session.next();
      if (pages.current !== session) return;
      playlistPages.current++;
      setLoaded(previous => previous?.source === source && previous.item === current
        ? {...previous, detail: {...previous.detail, tracks: [...previous.detail.tracks, ...page.tracks]}}
        : previous);
      setMore(page.more);
    } catch {
      if (pages.current === session) setPageError(true);
    } finally {
      if (pages.current === session) setLoadingMore(false);
    }
  }

  async function loadMoreReleases(section:MusicDiscographySection,preview:EclipseCatalogItem[]) {
    const controller=releaseController.current;
    const open=discographyProvider.openDiscography;
    if(!open||!controller||controller.signal.aborted||releaseLoading.current.has(section))return;
    releaseLoading.current.add(section);
    const previous=releasePages[section];
    const initial:NonNullable<ReleasePages[MusicDiscographySection]>=previous??{items:preview,more:true,limited:false,loading:false,error:false};
    setReleasePages(old=>({...old,[section]:{...initial,loading:true,error:false}}));
    const valid=()=>releaseController.current===controller&&!controller.signal.aborted;
    try{
      let session=releaseSessions.current.get(section);
      let items=previous?.items??[];
      if(!session){
        session=await open(current,section,controller.signal);
        if(!valid()){session.close();return;}
        releaseSessions.current.set(section,session);
        items=[...session.first];
        // Returning through history restores the prior data, then advances the
        // new native scope through already-seen pages before exposing new rows.
        const existing=new Set(items.map(item=>item.id));
        for(const item of previous?.items??[])if(!existing.has(item.id)){existing.add(item.id);items.push(item);}
        const previewIds=new Set((previous?.items??preview).map(item=>item.id));
        while(session.more&&!items.some(item=>!previewIds.has(item.id))){
          const next=await session.next();
          if(!valid())return;
          for(const item of next.items)if(!existing.has(item.id)){existing.add(item.id);items.push(item);}
        }
      }else if(session.more){
        const next=await session.next();
        if(!valid())return;
        const existing=new Set(items.map(item=>item.id));
        for(const item of next.items)if(!existing.has(item.id)){existing.add(item.id);items.push(item);}
      }
      if(valid()){
        setReleasePages(old=>({...old,[section]:{items,more:session.more,limited:session.limited,loading:false,error:false}}));
      }
    }catch{
      if(valid()){
        releaseSessions.current.get(section)?.close();
        releaseSessions.current.delete(section);
        setReleasePages(old=>({...old,[section]:{...initial,loading:false,error:true}}));
      }
    }finally{if(valid())releaseLoading.current.delete(section);}
  }

  function captureVisit(): CollectionVisit {
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return {item:current,scroll:collectionRegion.current?.scrollTop ?? 0,filter:trackFilter,showAll:showAllTracks,releaseFilter, disc:albumDisc,
      releasePages:Object.fromEntries(Object.entries(releasePages).map(([section,page])=>[section,{...page,loading:false,error:false}])),
      playlist: current.type === 'playlist' && detail && playlistPages.current > 0 && playlistPages.current <= 10 && detail.tracks.length <= 1000
        ? { tracks: detail.tracks, pages: playlistPages.current, more } : undefined,
      focusKey:collectionRegion.current?.contains(focused) ? focused?.dataset.musicNavKey : undefined};
  }
  React.useLayoutEffect(() => {
    if (!historyCapture) return;
    const capture = (): MusicCollectionSnapshot => {
      const visits = history.visits.slice();
      visits[history.cursor] = captureVisit();
      return { visits, cursor: history.cursor, sourceId: source.id, rootId: selected.id, rootType: selected.type, metadata };
    };
    historyCapture.current = capture;
    return () => { if (historyCapture.current === capture) historyCapture.current = null; };
  });
  function openNested(item: EclipseCatalogItem) {
    if (item.type === current.type && item.id === current.id) return;
    if(current.type==='artist')artistReleases.current={source,item:current,albums:allReleases};
    const captured = captureVisit();
    const visits = history.visits.slice(0,history.cursor+1);
    visits[history.cursor] = captured;
    const visit:CollectionVisit = {item,scroll:0,filter:'',showAll:false,releaseFilter:'all'};
    visits.push(visit);
    // Keep an explicit bounded history, without changing provider/playback state.
    if (visits.length > 32) visits.shift();
    restore.current = visit;
    setHistory({visits,cursor:visits.length-1});
  }
  function stepHistory(delta: -1 | 1) {
    const cursor = history.cursor + delta;
    if (cursor < 0 || cursor >= history.visits.length) return;
    const visits = history.visits.slice();
    visits[history.cursor] = captureVisit();
    restore.current = visits[cursor];
    setHistory({visits,cursor});
  }
  const goBack = () => { if (nested) stepHistory(-1); else onClose(); };
  const canForward = history.cursor + 1 < history.visits.length;
  const goForward = () => { if(canForward) stepHistory(1); else if(rootCanForward) onRootForward?.(); };
  const eclipseCatalogue = !metadata && (!source.kind || source.kind === 'eclipse');
  const openTrackCatalogue = eclipseCatalogue ? eclipseCatalogueOpener(source.id, item => openNested(item))
    : metadata || source.kind === 'youtube-music' ? openNested : undefined;
  const linkedTrack = (track: EclipseTrack): EclipseTrack => eclipseCatalogue ? {
    ...track,
    artistLinks: current.type === 'artist' ? track.artistLinks?.filter(link => link.id !== current.id) : track.artistLinks,
    albumLink: current.type === 'album' && track.albumLink?.id === current.id ? undefined : track.albumLink,
  } : track;
  const navigation = (track: EclipseTrack) => [
    ...(openTrackCatalogue ? catalogueNavigationActions(linkedTrack(track), openTrackCatalogue) : []),
    ...(!metadata && saving.trackInformation ? [saving.trackInformation(track, source.id)] : []),
    ...(!metadata ? [saving.playlistAction?.(track,source.id)].filter((action):action is CardContextAction=>!!action) : []),
  ];
  React.useLayoutEffect(() => {
    if (!detail || !visible || !restore.current || restore.current.item !== current) return;
    const visit = restore.current;
    restore.current = null;
    const region = collectionRegion.current;
    if (region) {
      region.scrollTop = visit.scroll;
      if (visit.focusKey) Array.from(region.querySelectorAll<HTMLElement>('[data-music-nav-key]')).find(node => node.dataset.musicNavKey === visit.focusKey)?.focus({preventScroll:true});
    }
  }, [detail, current, visible]);
  React.useLayoutEffect(() => {
    if (!backRef || !visible) return;
    backRef.current = goBack;
    return () => { if (backRef.current === goBack) backRef.current = null; };
  }, [backRef, visible, goBack]);
  React.useLayoutEffect(() => {
    if (!forwardRef || !visible) return;
    forwardRef.current = goForward;
    return () => { if (forwardRef.current === goForward) forwardRef.current = null; };
  }, [forwardRef,visible,goForward]);
  const sourceTrack = (track: EclipseTrack) => metadata ? matchedTracks.get(track.id) : track;
  const ownsAlbumQueue = !metadata && current.type === 'album' && !!detail &&
    playbackQueue.length === detail.tracks.length &&
    playbackQueue.every((track, at) => track.queueSourceId === source.id && track.id === detail.tracks[at].id);
  const isPlaying = (track: EclipseTrack, at: number) => {
    const matched = sourceTrack(track);
    if (!matched || playingSourceId !== source.id || playing?.id !== matched.id) return false;
    return !ownsAlbumQueue || at === playbackIndex;
  };
  const trackSaved = (track: EclipseTrack) => {
    const matched = sourceTrack(track);
    return !!matched && saving.isTrackSaved(source, matched);
  };
  const collectionIdentity = metadata ? metadataSnapshotItem(current) : current;
  const collectionSaved = saving.isCollectionSaved(source, collectionIdentity);

  function cancelMetadataMatching() {
    matchAction.current?.abort();
    matchAction.current = null;
    setMatchProgress(null);
    setSaveNotice(t`Matching cancelled.`);
  }

  async function runMetadataAction(targets: EclipseTrack[], mode: MetadataAction) {
    if (!metadata || !visible || !targets.length || matchAction.current) return;
    const controller = new AbortController();
    const guard = captureMetadataAction();
    const currentAction = () => matchAction.current === controller && !controller.signal.aborted;
    matchAction.current = controller;
    setMatchProgress({ done: 0, total: targets.length });
    setSaveNotice('');
    try {
      const results = await matchDiscoveryTracks(providerFor(source), targets, controller.signal,
        (done, total) => { if (currentAction()) setMatchProgress({ done, total }); });
      if (!currentAction()) return;
      if (!guard()) {
        setSaveNotice(t`Playback or source changed. Matching was cancelled.`);
        return;
      }
      const matches = results.filter((track): track is EclipseTrack => track !== null);
      setMatchedTracks(previous => {
        const next = new Map(previous);
        targets.forEach((target, index) => {
          const match = results[index];
          if (match) next.set(target.id, match);
          else next.delete(target.id);
        });
        return next;
      });
      const actions = latestActions.current;
      if (!matches.length) {
        if (mode === 'play-track') actions.onFindMetadataTrack(targets[0]);
        else setSaveNotice(t`No unambiguous matches were found in this music source.`);
        return;
      }
      const missing = targets.length - matches.length;
      let saved = true;
      if (mode === 'play' || mode === 'play-track' || mode === 'shuffle') {
        if (mode === 'shuffle') for (let i = matches.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [matches[i], matches[j]] = [matches[j], matches[i]];
        }
        actions.onPlay(source, matches, 0);
      } else if (mode === 'save-collection') {
        saved = actions.saving.onSaveCollection(source, collectionIdentity, detail?.title || current.title, matches);
      } else if (mode === 'save-track' || mode === 'remove-track') {
        const track = matches[0];
        const shouldSave = mode === 'save-track';
        saved = actions.saving.isTrackSaved(source, track) === shouldSave ||
          actions.saving.onToggleTrack(source, track);
      } else actions.saving.onQueue(source, matches, mode);
      if (!saved) setSaveNotice(t`Could not update your library. Check storage and library limits.`);
      else if (missing) setSaveNotice(t`${missing} tracks could not be matched and were skipped.`);
      else if (mode === 'save-collection') setSaveNotice(t`Collection saved to your library.`);
      else if (mode === 'save-track' || mode === 'remove-track') setSaveNotice(t`Saved tracks updated.`);
    } catch {
      if (currentAction()) setSaveNotice(t`Could not match tracks from this source. No changes were made. Try again.`);
    } finally {
      if (matchAction.current === controller) {
        matchAction.current = null;
        setMatchProgress(null);
      }
    }
  }
  const selectedDisc = detail?.albumDiscs?.find(disc => disc.number === albumDisc);
  const visibleTracks = detail?.tracks.map((track, at) => ({ track, at })).filter(({ track, at }) =>
    (!selectedDisc || (at >= selectedDisc.start && at < selectedDisc.start + selectedDisc.count)) &&
    [track.title, track.artist, track.album].join(' ').toLocaleLowerCase().includes(trackFilter.trim().toLocaleLowerCase())) ?? [];
  const visibleTrackCount = visibleTracks.length;
  const previewTracks = current.type === 'artist' && !!detail?.albums.length && !trackFilter.trim() && visibleTracks.length > 5;
  const displayedTracks = previewTracks && !showAllTracks ? visibleTracks.slice(0, 5) : visibleTracks;
  const collectionDuration = detail?.tracks.reduce((total, track) => total + (typeof track.duration === 'number' && Number.isFinite(track.duration) ? track.duration : 0), 0) ?? 0;
  return (
    <section ref={collectionRegion} aria-label={t`Music collection`} tabIndex={-1} data-ui="music-collection-workspace"
      onKeyDown={event => {
        if (event.defaultPrevented || event.nativeEvent.isComposing || !visible || document.querySelector('[role=menu][data-state=open],dialog[open]')) return;
        const editing = event.target instanceof Element && !!event.target.closest('input,textarea,select,[contenteditable="true"]');
        if (event.key === 'Escape') {event.preventDefault();event.stopPropagation();goBack();return;}
        if (!editing && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.repeat) {
          if (event.key === 'ArrowLeft') {event.preventDefault();event.stopPropagation();goBack();}
          if (event.key === 'ArrowRight' && (canForward || rootCanForward)) {event.preventDefault();event.stopPropagation();goForward();}
        }
      }}
      className="tsugi-music-detail fixed inset-0 z-20 overflow-y-auto">
      <div className="tsugi-music-detail-canvas tsugi-hub-collection min-h-screen w-full px-6 pb-32 pt-14 sm:px-[3vw]">
        <div className="tsugi-hub-collection-main">
        {providerCover&&<div className="oto-collection-atmosphere" aria-hidden="true">
          <MusicArtwork source={providerCover} target={384} projection className="oto-collection-ambience"/>
        </div>}
        <div className="oto-reference-crumb">
          <DetailBackButton onClick={goBack} label={nested ? previousVisit?.item.type === 'artist' ? t`Back to artist` : t`Back to collection` : t`Back to music`}/>
          {(history.visits.length > 1 || rootCanForward) && <button type="button" className="tsugi-icon-action" aria-label={t`Forward`} title={t`Forward`} disabled={!canForward && !rootCanForward} onClick={goForward}><FiChevronRight aria-hidden/></button>}
          <span>{current.type === 'artist' ? <Trans>Artist</Trans> : current.type === 'album' ? <Trans>Album</Trans> : <Trans>Playlist</Trans>}</span>
          {(metadata || source.kind === 'youtube-music') && <button type="button" className="tsugi-read-action" disabled={loading||!!matchProgress}
            onClick={() => { refreshDetail.current = {source, item: current}; setDetailRevision(value => value + 1); }}>
            <BrushRefresh aria-hidden /><Trans>Refresh collection</Trans>
          </button>}
        </div>
        <header data-kind={current.type} className="tsugi-music-detail-hero">
          <div className="tsugi-collection-portrait"><Cover key={providerCoverKey} src={providerCover} onReady={onProviderCoverReady} onUnavailable={onProviderCoverUnavailable} /></div>
          <div className="min-w-0 flex-1">
            <p className="tsugi-music-detail-kicker">
              {current.type === 'artist' ? <Trans>Artist</Trans> : current.type === 'album' ? (knownReleaseKind?releaseKindLabel(knownReleaseKind):t`Album`) : <Trans>Playlist</Trans>}
            </p>
            <h1>{detail?.title ?? current.title}</h1>
            <p className="oto-reference-collection-meta">
              {current.type !== 'artist' && (detail?.artist || current.artist || artistCredits?.length) && <>{(metadata || source.kind === 'youtube-music') && artistCredits?.length ? artistCredits.map((artist,at)=><React.Fragment key={artist.id}>{at>0 && ', '}<button type="button" className="hover:underline focus-visible:underline" data-music-nav-key={'artist-credit:'+artist.id} onClick={()=>openNested({id:artist.id,type:'artist',title:artist.title})}>{artist.title}</button></React.Fragment>) : detail?.artist || current.artist} · </>}
              {releaseYear && <>{releaseYear} · </>}
              {current.type==='artist'&&detail?.audience&&<>{detail.audience} · </>}
              {current.type === 'artist' && !!releaseCount && <>{releaseCount} {moreReleases?<Trans>loaded releases</Trans>:<Trans>releases</Trans>} · </>}
              {detail && <>{detail.tracks.length} {pages.current || detail.songsPreview ? <Trans>loaded tracks</Trans> : <Trans>tracks</Trans>}{current.type === 'artist' || !collectionDuration ? ' · ' : ' · '+Math.floor(collectionDuration/60)+':'+String(Math.floor(collectionDuration%60)).padStart(2,'0')}</>}
              {(current.type === 'artist' || !detail || !collectionDuration) && source.manifest.name}
            </p>
            {metadata && <p className="oto-reference-collection-meta"><Trans>YouTube Music metadata · Playback: {sourceName}</Trans></p>}
            {metadata && !!detail?.tracks.length && <p className="oto-reference-collection-meta"><Trans>Tracks are matched against your selected music source before playback or saving.</Trans></p>}
            {((detail && detail.tracks.length > 0) || canFollowArtist || radioKind) && <div className="tsugi-collection-actions oto-reference-collection-actions">
              {detail && detail.tracks.length > 0 && <>
                <button type="button" disabled={!!matchProgress} onClick={() => metadata ? void runMetadataAction(detail.tracks, 'play') : onPlay(source, detail.tracks, 0)}
                  className="oto-reference-collection-play" aria-label={more || detail.songsPreview ? t`Play loaded tracks` : t`Play all`}><BiPlay aria-hidden/><Trans>Play</Trans></button>
                <button type="button" disabled={!!matchProgress} className="oto-reference-collection-shuffle" onClick={()=>{if(metadata){void runMetadataAction(detail.tracks,'shuffle');return;}const tracks=[...detail.tracks];for(let i=tracks.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[tracks[i],tracks[j]]=[tracks[j],tracks[i]];}onPlay(source,tracks,0);}}><BrushShuffle aria-hidden/><Trans>Shuffle</Trans></button>
                {current.type !== 'track' && <button type="button" className="oto-reference-collection-icon tsugi-save-track" title={collectionSaved?t`Saved to library`:t`Save collection to library`} aria-label={collectionSaved?t`Saved to library`:t`Save collection to library`} disabled={collectionSaved||!!matchProgress} aria-pressed={collectionSaved} onClick={()=>metadata?void runMetadataAction(detail.tracks,'save-collection'):setSaveNotice(saving.onSaveCollection(source,current,detail.title||current.title,detail.tracks)?t`Collection saved to your library.`:t`Could not save this collection. Check storage and library limits.`)}><BrushHeart aria-hidden fill={collectionSaved?'currentColor':'none'}/></button>}
                <button type="button" className="oto-reference-collection-icon" title={t`Add to queue`} aria-label={t`Add to queue`} disabled={!!matchProgress} onClick={()=>metadata?void runMetadataAction(detail.tracks,'append'):saving.onQueue(source,detail.tracks,'append')}><BrushPlus aria-hidden/></button>
                <button type="button" className="oto-reference-collection-icon" title={t`Play next`} aria-label={t`Play next`} disabled={!!matchProgress} onClick={()=>metadata?void runMetadataAction(detail.tracks,'next'):saving.onQueue(source,detail.tracks,'next')}><BrushNext aria-hidden/></button>
              </>}
              {canFollowArtist && <button type="button" className="oto-reference-catalogue-action tsugi-read-action" aria-pressed={artistFollowed}
                onClick={() => saving.onArtistFollow?.(source.id, current.id, catalogueTitle, !artistFollowed)}>
                <BrushHeart aria-hidden fill={artistFollowed ? 'currentColor' : 'none'} />
                {artistFollowed ? <Trans>Unfollow artist</Trans> : <Trans>Follow artist</Trans>}
              </button>}
              {radioKind && <button type="button" className="oto-reference-catalogue-action tsugi-read-action" aria-disabled={catalogueRadioState === 'pending'}
                onClick={() => void startCatalogueRadio()}>{radioKind === 'artist' ? <Trans>Start artist radio</Trans> : <Trans>Start album radio</Trans>}</button>}
              {catalogueRadioState === 'pending' && <button type="button" className="oto-reference-catalogue-action tsugi-read-action" onClick={cancelCatalogueRadio}><Trans>Cancel radio</Trans></button>}
            </div>}
            {radioKind && <p role="status" className="oto-reference-collection-meta oto-reference-catalogue-status">
              {catalogueRadioState === 'pending' && <Trans>Loading radio…</Trans>}
              {catalogueRadioState === 'unavailable' && <Trans>This radio is unavailable. Try again.</Trans>}
            </p>}
          </div>
        </header>
        {playlistChanged && <p role="status" className="tsugi-library-muted"><Trans>This playlist changed. Showing the tracks confirmed by its source.</Trans></p>}
        {(more || detail?.songsPreview) && <p className="tsugi-library-muted"><Trans>Playback, queue and save use tracks loaded so far.</Trans></p>}
        {matchProgress && <div className="flex flex-wrap items-center gap-3"><p role="status" className="tsugi-library-muted"><Trans>Matching tracks</Trans> · {matchProgress.done} / {matchProgress.total}</p><button type="button" className="tsugi-read-action" onClick={cancelMetadataMatching}><Trans>Cancel matching</Trans></button></div>}
        {saveNotice && <p role="status" className="text-sm text-[--tsugi-muted]">{saveNotice}</p>}
        {loading && <p role="status" className="text-sm text-white/50"><Trans>Loading music…</Trans></p>}
        {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
        {detail && detail.tracks.length > 0 && (
          <section aria-label={t`Collection tracks`} className="tsugi-music-detail-tracks">
            <div className="tsugi-library-section-head">
              <h2 className="text-xl font-semibold">{current.type === 'artist' ? <Trans>Top songs</Trans> : <Trans>Tracks</Trans>}</h2>
              <CompactSearch data-music-nav-key="filter" className="tsugi-detail-search" fieldClass="oto-detail-search-pill" value={trackFilter} onChange={event=>setTrackFilter(event.target.value)} aria-label={t`Find collection tracks`} placeholder={t`Find tracks`}/>
            </div>
            {detail.albumDiscs && detail.albumDiscs.length > 1 && <div role="group" aria-label={t`Album discs`} className="mb-3 flex flex-wrap gap-2">
              <button type="button" className="tsugi-read-action" aria-pressed={!selectedDisc}
                data-music-nav-key="all-discs" onClick={() => setAlbumDisc(undefined)}><Trans>All discs</Trans></button>
              {detail.albumDiscs.map(({ number }) => <button key={number} type="button" className="tsugi-read-action"
                aria-pressed={selectedDisc?.number === number} data-music-nav-key={'disc:' + number} onClick={() => setAlbumDisc(number)}>
                <Trans>Disc {number}</Trans>
              </button>)}
            </div>}
            {visibleTracks.length===0&&<p className="tsugi-library-muted"><Trans>No matching tracks.</Trans></p>}
            <div className="tsugi-hub-remote-columns"><span>#</span><span><Trans>Title</Trans></span><span><Trans>Artist</Trans></span><span><Trans>Album</Trans></span><span><Trans>Time</Trans></span><span aria-hidden/></div>
            <div className="tsugi-music-detail-track-grid">
            {displayedTracks.map(({track,at}) => (
              <div key={track.id + ':' + at} data-active={isPlaying(track, at)} className="tsugi-music-detail-track">
              <QueueTrackContext title={track.title} navigation={navigation(track)} share={musicShare(track,metadata?YOUTUBE_MUSIC_ID:source.id)} onQueue={mode=>metadata?void runMetadataAction([track],mode):saving.onQueue(source,[track],mode)} disabled={!!matchProgress}>
              <div aria-current={isPlaying(track, at) ? 'true' : undefined} className="tsugi-remote-track-play tsugi-track-link-row text-left" data-disabled={!!matchProgress}>
                <button type="button" className="tsugi-track-play-target" aria-label={track.title} aria-current={isPlaying(track, at) ? 'true' : undefined} disabled={!!matchProgress}
                  data-music-nav-key={'track:' + track.id + ':' + at}
                  onClick={() => metadata ? void runMetadataAction([track], 'play-track') : onPlay(source, detail.tracks, at)} />
                <span className="tsugi-hub-track-number">{isPlaying(track, at) ? <BiPlay aria-hidden /> : at + 1}</span>
                <span className="oto-track-identity">
                  {track.artworkURL ? <MusicArtwork source={track.artworkURL} target={160} loading="lazy" className="oto-row-art" /> : <span className="oto-row-art oto-row-placeholder"><BiDisc aria-hidden /></span>}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{track.title}</span>
                    <CatalogueByline track={linkedTrack(track)} kind="artist" open={matchProgress?undefined:openTrackCatalogue}
                      navKey={'track-compact-artist:'+track.id+':'+at} className="tsugi-remote-artist-fallback block truncate text-xs text-[--tsugi-muted]" />
                  </span>
                </span>
                <CatalogueByline track={linkedTrack(track)} kind="artist" open={matchProgress?undefined:openTrackCatalogue}
                  navKey={'track-artist:'+track.id+':'+at} className="tsugi-hub-remote-artist truncate" fallback="—" />
                <CatalogueByline track={linkedTrack(track)} kind="album" open={matchProgress?undefined:openTrackCatalogue}
                  navKey={'track-album:'+track.id+':'+at} className="tsugi-hub-remote-album truncate" fallback={current.type==='album'?current.title:'—'} />
                <span className="tsugi-track-duration">{typeof track.duration==='number'?Math.floor(track.duration/60)+':'+String(Math.floor(track.duration%60)).padStart(2,'0'):'—'}</span>
              </div></QueueTrackContext>
              <div className="tsugi-collection-queue-tools">
              <button type="button" className="tsugi-icon-action tsugi-save-track" disabled={!!matchProgress} aria-label={t`Save track to library`} aria-pressed={trackSaved(track)} title={trackSaved(track)?t`Remove from saved tracks`:t`Save track to library`} onClick={()=>metadata?void runMetadataAction([track],trackSaved(track)?'remove-track':'save-track'):setSaveNotice(saving.onToggleTrack(source,track)?t`Saved tracks updated.`:t`Could not update saved tracks. Check storage and library limits.`)}><BrushHeart aria-hidden fill={trackSaved(track)?'currentColor':'none'}/></button>
              <QueueTrackMenu navigation={navigation(track)} share={musicShare(track,metadata?YOUTUBE_MUSIC_ID:source.id)} disabled={!!matchProgress} onQueue={mode=>metadata?void runMetadataAction([track],mode):saving.onQueue(source,[track],mode)}/></div>
              </div>
            ))}
            </div>
            {more && <button type="button" className="tsugi-collection-track-toggle" disabled={loadingMore||!!matchProgress} onClick={() => void loadMore()}>
              {loadingMore ? <Trans>Loading tracks…</Trans> : <Trans>Load more tracks</Trans>}
            </button>}
            {pageError && <p role="alert" className="tsugi-library-muted"><Trans>Could not load more tracks. Retry or refresh the collection.</Trans></p>}
            {detail.songsCollection&&<button type="button" className="tsugi-collection-track-toggle" data-music-nav-key="all-artist-songs" onClick={()=>{if(detail.songsCollection)openNested(detail.songsCollection);}}><Trans>Browse artist songs</Trans></button>}
            {previewTracks && <button type="button" className="tsugi-collection-track-toggle" aria-expanded={showAllTracks} onClick={() => setShowAllTracks(value => !value)}>
              {showAllTracks ? <Trans>Show fewer tracks</Trans> : <Trans>Show all {visibleTrackCount} tracks</Trans>}
            </button>}
          </section>
        )}
        {detail && (releases.length>0 || (focusDiscography && current.type==='artist'))&&<>
          {current.type==='artist'&&(releaseKinds.length>0 || focusDiscography)&&<div className="mt-6 flex items-center justify-between gap-3">
            <h2 ref={discographyHeading} tabIndex={focusDiscography?-1:undefined} className="text-xl font-semibold"><Trans>Discography</Trans></h2>
            {releaseKinds.length>0&&<select className="tsugi-read-input tsugi-detail-search" aria-label={t`Filter releases`} data-music-nav-key="release-filter" value={releaseFilter}
              onChange={event=>setReleaseFilter(event.target.value as ReleaseFilter)}>
              <option value="all"><Trans>All releases</Trans></option>
              {releaseKinds.map(kind=><option key={kind} value={kind}>{releaseKindLabel(kind)}</option>)}
            </select>}
          </div>}
          {groups.map((group,index)=>{
            const section=group.section;
            const loaded=section?releasePages[section]:undefined;
            const items=filterReleases(group.items);
            const enabled=canLoadRelease(section)&&(group.moreAvailable||loaded?.error);
            // Do not hide an unexpanded matching section just because the
            // provider preview did not happen to contain that release type.
            const matchingSection=releaseFilter==='all'||items.length>0||
              (section==='albums'&&releaseFilter==='album')||(section==='singles'&&(releaseFilter==='single'||releaseFilter==='ep'))||
              (section==='eps'&&releaseFilter==='ep')||(section==='compilations'&&releaseFilter==='compilation')||(section==='live'&&releaseFilter==='live');
            const footer=enabled&&section&&matchingSection&&!loaded?.limited?<div className="mt-3">
              <button type="button" className="tsugi-collection-track-toggle" data-music-nav-key={'more-releases:'+section}
                disabled={loaded?.loading} onClick={()=>void loadMoreReleases(section,group.items)}>
                {loaded?.loading?<Trans>Loading releases…</Trans>:<Trans>Load more releases</Trans>}
              </button>
              {loaded?.error&&<p role="alert" className="oto-reference-collection-meta"><Trans>Could not load releases. Retry to reopen the provider section.</Trans></p>}
            </div>:loaded?.limited&&matchingSection?<p className="mt-3 oto-reference-collection-meta"><Trans>Release loading limit reached.</Trans></p>:undefined;
            return <CatalogueGrid key={group.title+':'+index} heading={group.title} items={items} preview={group.moreAvailable&&!loaded?.limited} navPrefix={'release:'+index} onOpen={openNested} footer={footer}/>;
          })}
          {focusDiscography && !releases.length && <p className="mt-4 tsugi-library-muted"><Trans>This source does not list releases for this artist.</Trans></p>}
          {releases.length>0&&!filterReleases(allReleases).length&&<p className="mt-4 tsugi-library-muted"><Trans>No loaded releases match this filter.</Trans></p>}
        </>}
        {detail?.otherVersions?.length? <CatalogueGrid heading={t`Other editions`} items={detail.otherVersions} navPrefix="edition" onOpen={openNested}/>:null}
        {detail?.relatedReleases?.length? <CatalogueGrid heading={t`Related releases`} items={detail.relatedReleases} navPrefix="related-release" onOpen={openNested}/>:null}
        {collaborators.length > 0 && <CatalogueGrid heading={t`Credited collaborators`} items={collaborators}
          navPrefix="collaborator" onOpen={openNested}
          footer={<p className="mt-3 oto-reference-collection-meta"><Trans>Artists credited together on the tracks shown here.</Trans></p>} />}
        {detail?.featuredPlaylists?.length? <CatalogueGrid heading={t`Featured on`} items={detail.featuredPlaylists} navPrefix="featured" onOpen={openNested}/>:null}
        {detail?.relatedArtists?.length? <CatalogueGrid heading={t`Similar artists`} items={detail.relatedArtists} navPrefix="related-artist" onOpen={openNested}/>:null}
        {current.type==='artist'&&detail?.description&&<section aria-label={t`About the artist`} className="tsugi-music-detail-albums">
          <div className="tsugi-library-section-head"><h2><Trans>About</Trans></h2></div>
          <p className="oto-reference-collection-meta whitespace-pre-wrap break-words max-w-3xl">{detail.description}</p>
        </section>}
        {detail && !detail.tracks.length && more && <button type="button" className="tsugi-collection-track-toggle" disabled={loadingMore||!!matchProgress} onClick={() => void loadMore()}>
          {loadingMore ? <Trans>Loading tracks…</Trans> : <Trans>Load more tracks</Trans>}
        </button>}
        {detail && !detail.tracks.length && more && pageError && <p role="alert" className="tsugi-library-muted"><Trans>Could not load more tracks. Retry or refresh the collection.</Trans></p>}
        {detail && !detail.tracks.length && !detail.albums.length && !more && (
          <p className="text-white/50">{metadata ? <Trans>No track metadata available.</Trans> : <Trans>No tracks available from this addon.</Trans>}</p>
        )}
        <details className="oto-reference-collection-info"><summary><Trans>Collection details & sources</Trans></summary>
        {catalogueLookup && musicBrainzSearchQuery(catalogueLookup) && <MusicBrainzLookup
          key={JSON.stringify([source.id, current.id, catalogueLookup, detailRevision])}
          lookup={catalogueLookup} mayShowGroupCover={mayShowGroupCover} />}
        {current.type!=='artist' && detail?.description && <p className="oto-reference-collection-meta whitespace-pre-wrap break-words">{detail.description}</p>}
        <aside className="tsugi-dashboard-right tsugi-hub-inspector"><section className="tsugi-dashboard-panel"><h3><Trans>Collection details</Trans></h3><dl className="tsugi-hub-details"><div><dt><Trans>Title</Trans></dt><dd>{detail?.title||current.title}</dd></div><div><dt><Trans>Artist</Trans></dt><dd>{detail?.artist||current.artist||'—'}</dd></div>{releaseYear&&<div><dt><Trans>Year</Trans></dt><dd>{releaseYear}</dd></div>}<div><dt><Trans>Tracks</Trans></dt><dd>{detail?.tracks.length??'—'}</dd></div></dl></section><section className="tsugi-dashboard-panel"><h3><Trans>Sources & plugins</Trans></h3><div className="tsugi-dashboard-service"><span>{source.manifest.name}</span><small><Trans>Current source</Trans></small></div></section></aside></details></div>
      </div>
    </section>
  );
}

function radioDuration(seconds: number | undefined): string | undefined {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.floor(seconds), minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, '0');
  return minutes < 60 ? minutes + ':' + rest : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + rest;
}

/** Radio gets transport rows; compact queue suggestions still mean Play next. */
export function MusicRecommendations({source,seed,state,automix,onPlay,onQueue,onFindMetadataTrack,catalogueActionsFor,compact=false,collapsibleRadio=false}:{
  source:MusicConnection;seed:EclipseTrack;state:SuggestionState;automix?:AutoMixState;compact?:boolean;collapsibleRadio?:boolean;
  onPlay:PlayCollection;onQueue:(sourceId:string,tracks:EclipseTrack[],mode:QueueMode)=>void;
  onFindMetadataTrack?:(track:EclipseTrack)=>void;
  catalogueActionsFor?:(track:EclipseTrack,sourceId?:string)=>CardContextAction[];
}){
  const metadata=state.metadata;
  const seedTitle=seed.title,sourceName=metadata==='deezer'?t`Deezer metadata`:metadata==='youtube-music'?t`YouTube Music metadata`:source.manifest.name;
  const identity = JSON.stringify([source.id, seed.id]);
  const isRadio = !compact && state.kind === 'radio';
  const canCollapse = isRadio && collapsibleRadio;
  const radioPreviewCount = 3;
  const initialCount=compact?4:12;
  const [display, setDisplay] = React.useState({identity, count:initialCount});
  const [expandedRadio, setExpandedRadio] = React.useState<string>();
  const radioListId = React.useId();
  const radioExpanded = canCollapse && expandedRadio === identity;
  const shown = canCollapse ? (radioExpanded?state.tracks.length:radioPreviewCount)
    : display.identity === identity ? display.count : initialCount;
  const actionsFor = (track: EclipseTrack): CardContextAction[] => [
    {id:'queue',label:t`Add to queue`,run:()=>onQueue(source.id,[track],'append')},
    {id:'next',label:t`Play next`,run:()=>onQueue(source.id,[track],'next')},
    ...(catalogueActionsFor?.(track,source.id)??[]),
    ...discordShareActions(musicShare(track,source.id)),
  ];
  return <section aria-label={t`Listening suggestions`} data-ui={compact?'music-queue-suggestions':'music-suggestions'}
    className={compact?'mt-4 border-t border-[--tsugi-line] pt-4':isRadio?'oto-radio':undefined}>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4 oto-suggestions-head">
      <div className="min-w-0">
        <h3 className={compact?'text-base font-semibold':state.kind==='artist'?'oto-discover-section-title':'text-2xl font-semibold'}>{state.kind==='radio'?<Trans>Track radio</Trans>:state.kind==='soundtrack'?<Trans>Soundtrack picks</Trans>:state.kind==='related'?<Trans>Related tracks</Trans>:<Trans>More from this artist</Trans>}</h3>
        <p className="mt-1 truncate text-sm text-[--tsugi-muted]"><Trans>Based on {seedTitle}</Trans> · {sourceName}</p>
      </div>
      {automix&&<AutoMixControl state={automix}/>}
    </div>
    {state.loading?<p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Finding tracks…</Trans></p>:
      state.error?<p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Suggestions are temporarily unavailable.</Trans></p>:
      !state.tracks.length?<p className="text-sm text-[--tsugi-muted]"><Trans>No other tracks were found on this source.</Trans></p>:
      isRadio?<ul id={radioListId} className="oto-radio-list" role="list">
        {state.tracks.slice(0,shown).map((track,index)=>{
          const actions=actionsFor(track), duration=radioDuration(track.duration), name=track.title;
          return <li key={track.id} className="oto-radio-row">
            <CardContextMenu title={track.title} actions={actions} cinematic>
              <button type="button" className="oto-radio-play" onClick={()=>onPlay(source,state.tracks,index)}
                aria-label={t`Play ${name}`} title={name}>
                <span className="oto-radio-thumb" aria-hidden="true">
                  <Cover src={track.artworkURL} size="small"/>
                  <span className="oto-radio-play-overlay"><FiPlay aria-hidden/></span>
                </span>
                <span className="oto-radio-copy"><strong>{track.title}</strong>{track.artist&&<small>{track.artist}</small>}</span>
                <span className="oto-radio-duration" aria-hidden={!duration} title={t`Duration`}>{duration??'—'}</span>
              </button>
            </CardContextMenu>
            <CardActionDropdown title={track.title} actions={actions} align="end" ui="music-radio-menu" cinematic
              trigger={<button type="button" className="oto-radio-more" title={t`More actions for ${name}`} aria-label={t`More actions for ${name}`}><FiMoreHorizontal aria-hidden/></button>}/>
          </li>;
        })}
      </ul>:
      <div className={compact?'grid gap-2':'tsugi-recent-music-grid'}>
        {state.tracks.slice(0,shown).map((track,index)=>{
          const name=track.title;
          const row=<button type="button" className={compact?'flex w-full min-w-0 items-center gap-3 rounded-md px-2 py-2 text-start hover:bg-[--tsugi-row-hover]':'tsugi-recent-music-card'}
            aria-label={metadata?t`Find playable match for ${name}`:undefined}
            onClick={()=>metadata?onFindMetadataTrack?.(track):compact?onQueue(source.id,[track],'next'):onPlay(source,state.tracks,index)}>
            <Cover src={track.artworkURL} size="small"/>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{track.title}</span><span className="block truncate text-xs text-[--tsugi-muted]">{track.artist}</span></span>
            {compact?<span className="flex shrink-0 items-center gap-1 text-xs text-[--tsugi-muted]"><BrushNext aria-hidden/><Trans>Play next</Trans></span>:metadata?<FiSearch aria-hidden/>:<FiPlay aria-hidden/>}
          </button>;
          return metadata?<React.Fragment key={track.id}>{row}</React.Fragment>:<CardContextMenu key={track.id} title={name} actions={actionsFor(track)}>{row}</CardContextMenu>;
        })}
      </div>}
    {!state.loading && !state.error && canCollapse && state.tracks.length > radioPreviewCount && <button type="button" className="tsugi-collection-track-toggle"
      aria-controls={radioListId} aria-expanded={radioExpanded}
      onClick={() => setExpandedRadio(radioExpanded?undefined:identity)}>
      {radioExpanded?<Trans>Show fewer tracks</Trans>:<Trans>Show all tracks</Trans>}
    </button>}
    {!state.loading && !state.error && !canCollapse && state.tracks.length > shown && <button type="button" className="tsugi-collection-track-toggle" onClick={() => setDisplay({identity, count:shown+12})}><Trans>Show more tracks</Trans></button>}
    {!state.loading && !state.error && state.tracks.length <= shown && state.more && <button type="button" className="tsugi-collection-track-toggle" disabled={state.loadingMore} onClick={() => {
      if(canCollapse)setExpandedRadio(identity);
      else setDisplay({identity, count:shown+24});
      state.loadMore?.();
    }}>{state.loadingMore ? <Trans>Loading radio…</Trans> : <Trans>Load more radio</Trans>}</button>}
    {state.pageError && <p role="alert" className="tsugi-library-muted"><Trans>Could not extend radio. Try again.</Trans></p>}
  </section>;
}

export function MusicDiscover({
  source, onPlay, recent, onPlayRecent, onConfigure, onLibrary, onSearch, saving, recommendations, onOpenCollection, catalogueActionsFor,
  metadataAvailable, onFindMetadataTrack, nowPlaying, onOpenPlayer, recommendationsFirst,
  collectionPlayAvailable, captureCollectionPlay, badgePack, automix, onBuildMix,
}: {
  source: MusicConnection | undefined;
  collectionPlayAvailable: boolean;
  captureCollectionPlay(): () => boolean;
  badgePack: AudioBadgePack;
  automix?:AutoMixState;
  nowPlaying?: { track: EclipseTrack; sourceId: string; sourceName?: string; paused: boolean; badges: AudioBadge[]; quality: string };
  onOpenPlayer(): void;
  onOpenCollection(item: EclipseCatalogItem, metadata?: boolean): void;
  catalogueActionsFor?:(track:EclipseTrack,sourceId?:string)=>CardContextAction[];
  metadataAvailable: boolean;
  onFindMetadataTrack(track: EclipseTrack): void;
  onPlay: PlayCollection;
  saving: CollectionSaving;
  recent: RecentMusicPlay[];
  onPlayRecent(item: RecentMusicPlay): void;
  onConfigure(): void;
  onLibrary(): void;
  onSearch(): void;
  recommendations?: React.ReactNode;
  recommendationsFirst?: boolean;
  onBuildMix?(): void;
}) {
  const [shelves, setShelves] = React.useState<Shelf[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [hasCatalog, setHasCatalog] = React.useState(false);
  const [spotlight, setSpotlight] = React.useState<number | null>(null);
  const [homeRevision, setHomeRevision] = React.useState(0);
  const refreshHome = React.useRef<MusicConnection | null>(null);
  const collectionPlay = React.useRef<AbortController | null>(null);
  const [mixPlay, setMixPlay] = React.useState<{key:string; message?:string}>();
  React.useLayoutEffect(() => {
    setMixPlay(undefined);
    return () => { collectionPlay.current?.abort(); collectionPlay.current = null; };
  }, [source, collectionPlayAvailable]);

  const canUseMetadata = metadataAvailable && !!source && (source.kind === undefined || source.kind === 'eclipse');
  const sourceName = source?.manifest.name ?? '';

  React.useEffect(() => {
    if (!source) {
      setShelves([]);
      setHasCatalog(false);
      return;
    }
    const controller = new AbortController();
    setShelves([]);
    setSpotlight(null);
    setError('');
    setLoading(true);
    const fresh = refreshHome.current === source;
    refreshHome.current = null;
    async function refresh() {
      if (!source) return;
      try {
        const provider = providerFor(source);
        const metadata = canUseMetadata ? providerFor(youtubeMusicConnection()) : undefined;
        const rows = await loadDiscoveryShelves(provider, metadata, controller.signal, fresh);
        if (!controller.signal.aborted) {
          setHasCatalog(rows.some(row => row.items.length > 0));
          setShelves(rows);
        }
      } catch {
        if (!controller.signal.aborted) setError(t`Could not load this addon's music catalogs.`);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    return () => controller.abort();
  }, [source, homeRevision, canUseMetadata]);

  function cancelCollectionPlay() {
    collectionPlay.current?.abort();
    collectionPlay.current = null;
    setMixPlay(undefined);
  }
  const quickPlayKey = (row: Shelf, item: EclipseCatalogItem) => JSON.stringify([row.catalog.id, item.type, item.id]);
  async function playCatalogueCollection(row: Shelf, item: EclipseCatalogItem) {
    if (!source || !collectionPlayAvailable || (item.type !== 'playlist' && item.type !== 'album')) return;
    const controller = new AbortController();
    const guard = captureCollectionPlay();
    const key = quickPlayKey(row, item);
    collectionPlay.current?.abort();
    collectionPlay.current = controller;
    setMixPlay({key});
    let session: MusicPageSession<EclipseDetail> | undefined;
    const current = () => collectionPlay.current === controller && !controller.signal.aborted;
    const matchError = () => t`Could not match tracks from this source. No changes were made. Try again.`;
    const timeout = row.metadata ? window.setTimeout(() => {
      if (!current()) return;
      controller.abort();
      collectionPlay.current = null;
      setMixPlay(guard() ? {key, message:matchError()} : undefined);
    }, 18_000) : undefined;
    try {
      const provider = providerFor(source);
      const catalogue = row.metadata ? providerFor(youtubeMusicConnection()) : provider;
      if (item.type === 'playlist' && catalogue.openCollection) session = await catalogue.openCollection(item, controller.signal);
      const detail = session?.first ?? await catalogue.detail(item, controller.signal);
      if (!current()) return;
      if (!guard()) {
        setMixPlay(undefined);
        return;
      }
      if (!detail.tracks.length) {
        setMixPlay({key, message:row.metadata ? t`No track metadata available.` : t`No tracks available from this addon.`});
        return;
      }
      // A quick preview does not launch a full-library matching job. Keep
      // provider order and never hand a metadata ID to playback.
      const preview = row.metadata ? detail.tracks.slice(0, 8) : detail.tracks;
      const tracks = row.metadata
        ? (await matchDiscoveryTracks(provider, preview, controller.signal)).filter((track): track is EclipseTrack => track !== null)
        : preview;
      if (!current()) return;
      if (!guard()) {
        setMixPlay(undefined);
        return;
      }
      if (!tracks.length) {
        setMixPlay({key, message:t`No unambiguous matches were found in this music source.`});
        return;
      }
      const missing = preview.length - tracks.length;
      const previewOnly = row.metadata && (detail.tracks.length > preview.length || session?.more);
      if (previewOnly) {
        setMixPlay({key, message:t({id:'Playing exact matches from the collection preview.',message:'Playing exact matches from the collection preview.'})});
      } else if (missing > 0) setMixPlay({key, message:t`${missing} tracks could not be matched and were skipped.`});
      else setMixPlay(undefined);
      onPlay(source, tracks, 0);
    } catch {
      if (current()) setMixPlay(guard() ? {key, message:row.metadata ? matchError() : t`This collection is unavailable from the addon.`} : undefined);
    } finally {
      if (timeout !== undefined) window.clearTimeout(timeout);
      session?.close();
      if (collectionPlay.current === controller) collectionPlay.current = null;
    }
  }

  function openCatalogItem(row: Shelf, item: EclipseCatalogItem) {
    cancelCollectionPlay();
    if (!source) return;
    if (row.metadata) {
      if (item.type === 'track') onFindMetadataTrack(catalogTrack(item));
      else onOpenCollection(item, true);
      return;
    }
    if (item.type === 'track') {
      const songs = row.items.filter((entry) => entry.type === 'track').map(catalogTrack);
      const at = songs.findIndex((song) => song.id === item.id);
      if (at >= 0) onPlay(source, songs, at);
    } else {
      onOpenCollection(item);
    }
  }

  const discoverRoot=React.useRef<HTMLElement>(null);
  const shelfNavigation=(row:Shelf,item:EclipseCatalogItem)=>item.type!=='track'?[]:row.metadata?catalogueNavigationActions(catalogTrack(item),target=>onOpenCollection(target,true)):catalogueActionsFor?.(catalogTrack(item),source?.id)??[];
  const filled = shelves.filter((row) => row.items.length > 0);
  // Use only real results from the provider catalogue. Prefer an actual
  // album cover, otherwise use the track/playlist cover from that same item.
  // Never pick a neighboring album's image or use the prototype's samples.
  const available = filled.flatMap(row => row.items.filter(item => !!item.artworkURL).map(item => ({row,item})));
  const seen=new Set<string>();
  const uniqueArtwork=available.filter(({row,item})=>{
    const key=JSON.stringify([row.metadata,item.type,item.id]);
    if(seen.has(key))return false;
    seen.add(key);return true;
  });
  const heroItems=[...uniqueArtwork.filter(entry=>entry.item.type==='album'),...uniqueArtwork.filter(entry=>entry.item.type!=='album')].slice(0,6);
  // Playback contributes one contextual slide, not a new source or queue.
  // Explicit editorial browsing stays put as songs change or playback pauses.
  const editorialCount = heroItems.length || (filled.length ? 1 : 0);
  const showPlaying = !!nowPlaying && (spotlight === null || spotlight < 0);
  const editorialIndex = Math.max(0, spotlight ?? 0) % Math.max(editorialCount, 1);
  const hero = heroItems[editorialIndex];
  const featuredRow = hero?.row ?? filled[0];
  const featured = hero?.item ?? featuredRow?.items[0];
  const recentFromSource = recent.filter((item) => item.sourceId === source?.id);
  const contextualTrack = showPlaying ? nowPlaying?.track : undefined;
  const playingNavigation = contextualTrack && nowPlaying ? catalogueActionsFor?.(contextualTrack, nowPlaying.sourceId) : undefined;
  const playingAction = playingNavigation?.find(action => action.id.startsWith('open-album:')) ??
    playingNavigation?.find(action => action.id.startsWith('open-artist:'));
  const playbackActions=['add-to-playlist','open-discography'].flatMap(id=>playingNavigation?.filter(action=>action.id===id)??[]);
  const catalogueJump=()=>{
    const lane=discoverRoot.current?.querySelector<HTMLElement>('.tsugi-catalog-lane:has(.tsugi-music-tile)');
    if(!lane){onSearch();return;}
    lane.focus({preventScroll:true});
    lane.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  };
  const collections:LiveDiscoverPick[]=uniqueArtwork.filter(({item})=>item.type==='album'||item.type==='playlist').slice(0,3).map(({row,item})=>{
    const open=()=>openCatalogItem(row,item);
    return {key:JSON.stringify([row.metadata,item.type,item.id]),item,open,actions:[
      {id:'open-collection',label:item.type==='album'?t`Explore album`:t`Explore playlist`,icon:'musicLibrary',run:open},
    ]};
  });
  const visiblePicks=collections.length>0?collections:heroItems.slice(0,3).flatMap(({row,item})=>{
    if(item.type!=='track'||!source)return [];
    const track=catalogTrack(item),open=()=>openCatalogItem(row,item);
    const actions:CardContextAction[]=row.metadata?shelfNavigation(row,item):[
      {id:'queue',label:t`Add to queue`,run:()=>saving.onQueue(source,[track],'append')},
      {id:'next',label:t`Play next`,run:()=>saving.onQueue(source,[track],'next')},
      ...shelfNavigation(row,item),...discordShareActions(musicShare(track,source.id)),
    ];
    return [{key:JSON.stringify([row.metadata,item.type,item.id]),item,open,actions}];
  });
  const entry=<DiscoverEditorialEntry picks={visiblePicks} onCatalogue={catalogueJump}/>;
  const slides=heroItems.length>0?heroItems.map(({row,item})=>({key:JSON.stringify([row.metadata,item.type,item.id]),title:item.title}))
    : featured?[{key:featured.id,title:featured.title}]:[];
  const editorialHero=<DiscoverEditorialHero featured={featured} byline={featured?.artist||featured?.album}
    providerLabel={source&&(featuredRow?.metadata?<Trans>YouTube Music metadata · Playback: {sourceName}</Trans>:sourceName)}
    slides={slides} current={editorialIndex} onSelect={setSpotlight} hasPlayback={!!nowPlaying} onPlaying={()=>setSpotlight(-1)}
    badgePack={badgePack} automix={automix}
    playback={contextualTrack&&nowPlaying?{
      title:contextualTrack.title,byline:[contextualTrack.artist,contextualTrack.album].filter(Boolean).join(' · '),
      providerLabel:nowPlaying.sourceName,badges:nowPlaying.badges,quality:nowPlaying.quality,artwork:contextualTrack.artworkURL,paused:nowPlaying.paused,
      action:playingAction?.id.startsWith('open-album:')?'album':playingAction?'artist':'player',
      actionLabel:playingAction?.label,open:playingAction?()=>playingAction.run():onOpenPlayer, actions:playbackActions,
    }:undefined}
    hasSource={!!source} loading={loading} findAndPlay={!!featuredRow?.metadata} onLibrary={onLibrary}
    onOpen={()=>featured&&featuredRow?openCatalogItem(featuredRow,featured):source?onSearch():onConfigure()}
    more={source&&featured?.type==='track'&&!featuredRow?.metadata
      ? <QueueTrackMenu cinematic navigation={featuredRow?shelfNavigation(featuredRow,featured):[]} share={musicShare(catalogTrack(featured),source.id)}
          onQueue={mode=>saving.onQueue(source,[catalogTrack(featured)],mode)}/>:undefined}/>;

  const browsingStatus=(source||onBuildMix)?<header className="tsugi-discovery-source oto-source-status flex flex-wrap items-center justify-between gap-3">
        {source&&<span><Trans>Browsing</Trans> <strong>{source.manifest.name}</strong></span>}
        <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
          {onBuildMix&&<button type="button" className="tsugi-read-action" onClick={onBuildMix}><Trans>Make me a mix</Trans></button>}
          {source&&(source.kind === 'youtube-music' || canUseMetadata) && <button type="button" className="tsugi-read-action" disabled={loading}
            onClick={() => { refreshHome.current = source; setHomeRevision(value => value + 1); }}>
            <BrushRefresh aria-hidden /><Trans>Refresh music</Trans>
          </button>}
        </div>
      </header>:null;

  if (!source) return (
    <section ref={discoverRoot} aria-label={t`Music discovery`} className="tsugi-hub tsugi-discovery-workspace" data-discover-style="cinematic">
      {editorialHero}
      <div className="oto-welcome-heading"><h3><Trans>Music sources and library</Trans></h3></div>
      <div className="oto-start-grid">
        <section className="oto-start-card"><FiMusic aria-hidden /><div><h3><Trans>Music sources</Trans></h3><p><Trans>Connect a music source to browse albums, playlists and tracks.</Trans></p></div><button type="button" className="tsugi-read-action" onClick={onConfigure}><BrushPlug aria-hidden /><Trans>Manage music sources</Trans><FiArrowRight aria-hidden /></button></section>
        <section className="oto-start-card"><FiFolder aria-hidden /><div><h3><Trans>Local library</Trans></h3><p><Trans>Open local audio, import playlists and keep your favourite music close.</Trans></p></div><button type="button" className="tsugi-read-action" onClick={onLibrary}><Trans id="Open local library">Open local library</Trans><FiArrowRight aria-hidden /></button></section>
      </div>
      {browsingStatus}
    </section>
  );

  return (
    <section ref={discoverRoot} aria-label={t`Music discovery`} className="tsugi-hub tsugi-discovery-workspace" data-discover-style="cinematic">
      {editorialHero}
      <CardContextMenuHost>
      {recommendationsFirst&&recommendations}
      {entry}
      {browsingStatus}
      {loading && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Loading music…</Trans></p>}
      {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}

      {!recommendationsFirst&&recommendations}

      {recentFromSource.length > 0 && (
        <section aria-label={t`Recently played`} className="oto-discover-recent">
          <DiscoverLane heading={<Trans>Recently played</Trans>} actions={()=>
            <button type="button" className="oto-discover-text-action" onClick={onLibrary}><Trans>Open library</Trans><FiArrowRight aria-hidden /></button>}/>
          <div className="tsugi-recent-music-grid">
            {recentFromSource.slice(0, 12).map((item) => (
              <CardContextMenu key={item.sourceId + ':' + item.track.id} title={item.track.title} actions={[{id:'queue',label:t`Add to queue`,run:()=>saving.onQueue(source,[item.track],'append')},{id:'next',label:t`Play next`,run:()=>saving.onQueue(source,[item.track],'next')},...(catalogueActionsFor?.(item.track,item.sourceId)??[]),...discordShareActions(musicShare(item.track,item.sourceId))]}><button type="button"
                onClick={() => onPlayRecent(item)} className="tsugi-recent-music-card"
                data-playing={nowPlaying?.sourceId === item.sourceId && nowPlaying.track.id === item.track.id && !nowPlaying.paused ? 'true' : undefined}>
                <Cover src={item.track.artworkURL} size="small" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.track.title}</span>
                  {item.track.artist && <span className="block truncate text-xs text-[--tsugi-muted]">{item.track.artist}</span>}
                </span>
                <FiPlay aria-hidden />
              </button></CardContextMenu>
            ))}
          </div>
        </section>
      )}

      {!loading && !error && !hasCatalog && (
        <div className="tsugi-discovery-note">
          <p className="text-sm text-[--tsugi-muted]">
            {source.kind === 'youtube-music'
              ? <Trans>No YouTube Music shelves are available right now. Explore independent charts below or use Search.</Trans>
              : source.kind === 'soundcloud'
                ? <Trans>Search public SoundCloud tracks or explore independent charts below.</Trans>
                : <Trans>This addon does not publish shelves. Explore independent charts below or use Search.</Trans>}
          </p>
        </div>
      )}

      {shelves.map((row) => (
        <section tabIndex={-1} aria-label={row.catalog.name} key={(row.metadata ? 'metadata:' : 'source:') + row.catalog.id} data-catalog-origin={row.metadata ? 'metadata' : 'source'} className="tsugi-catalog-lane">
          <DiscoverLane heading={row.catalog.name}
            caption={row.metadata ? <Trans>YouTube Music metadata</Trans> : undefined}>
              {row.items.map((item, index) => {
                const key = item.id + ':' + index;
                const cell = <CardContextMenu key={key} title={item.title} actions={!row.metadata&&item.type==='track'?[{id:'queue',label:t`Add to queue`,run:()=>saving.onQueue(source,[catalogTrack(item)],'append')},{id:'next',label:t`Play next`,run:()=>saving.onQueue(source,[catalogTrack(item)],'next')},...shelfNavigation(row,item),...discordShareActions(musicShare(catalogTrack(item),source.id))]:item.type==='track'?[...shelfNavigation(row,item),...discordShareActions(musicShare(catalogTrack(item),row.metadata?YOUTUBE_MUSIC_ID:undefined))]:undefined}>
                  <button type="button" onClick={() => openCatalogItem(row, item)} className="tsugi-music-tile oto-discover-tile">
                    <DiscoverCoverTile playable={item.type==='track'&&!row.metadata}><Cover src={item.artworkURL} /></DiscoverCoverTile>
                    <span className="oto-discover-tile-caption">{item.title}</span>
                    <span className="oto-discover-tile-caption">{item.artist ?? item.album ?? ''}</span>
                  </button>
                </CardContextMenu>;
                if (item.type !== 'album' && item.type !== 'playlist') return cell;
                const working = mixPlay?.key === quickPlayKey(row, item) && !mixPlay.message;
                return <div key={key} className="oto-discover-tile-group">
                  {cell}
                  <DiscoverCollectionPlay title={item.title} pending={working} available={collectionPlayAvailable} match={row.metadata}
                    onPlay={() => void playCatalogueCollection(row,item)}/>
                </div>;
              })}
          </DiscoverLane>
          {mixPlay?.message && row.items.some(item => quickPlayKey(row,item) === mixPlay.key) &&
            <p role="status" className="oto-shelf-origin">{mixPlay.message}</p>}
          {row.unavailable && <p className="text-sm text-[--tsugi-muted]"><Trans>This shelf is temporarily unavailable.</Trans></p>}
        </section>
      ))}

      </CardContextMenuHost>
      {(source.kind === 'youtube-music' || canUseMetadata) && appBridge()?.youtubeMusicMoods &&
        <MoodExplorer key={source.id} needsMatch={canUseMetadata} onOpen={item => onOpenCollection(item, canUseMetadata)}
          onPlay={track => canUseMetadata ? onFindMetadataTrack(track) : onPlay(source, [track], 0)} />}
    </section>
  );
}
