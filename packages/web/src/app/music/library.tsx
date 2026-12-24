import { BeuiNavigation } from '@/components/beui/navigation';
import cassetteArt from '@/assets/design/resume/music-orange-blue-cassette.webp';
import { discordShareActions } from '@/components/media/discord-share';
import { musicShare } from '@/lib/discord-share-model';
import { BrushDisc as FiDisc, BrushDownload as FiDownload, BrushFile as FiFilePlus, BrushList as FiList, BrushPlus as FiPlus, BrushRefresh as FiRefreshCw, BrushTrash as FiTrash2, BrushHistory as FiClock, BrushPlay as FiPlay, BrushSearch as FiSearch, BrushShuffle } from '@/components/tsugi-icons';
import React from 'react';
import { BrushMusicLibrary, BrushFolder, BrushHeart, BrushPlug, BrushCompass } from '@/components/tsugi-icons';
import { plural, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Select } from '@aiostreams/ui/select';
import { FiFolderPlus, FiMoreHorizontal } from 'react-icons/fi';
import { ProviderMark } from '@/components/provider-mark';
import { MusicArtwork } from './music-artwork';
import { ExplorerOriginal } from './explorer-original';
import './library-layout.css';
import './player-settings.css';
import type { RecentMusicPlay } from '@/lib/music/history';
import type { QueueMode } from '@/lib/music/queue';
import type { MusicLibraryVisit } from '@/lib/music/navigation';
import type { FollowedArtist } from '@/lib/music/followed-artists';
import type { EclipseCatalogItem } from '@/lib/music/eclipse';
import { FollowedReleases } from './followed-releases';
import { SmartPlaylists } from './smart-playlists';
import { MusicLibrarySearch } from './library-search';
import type { SmartActivity, SmartTrack } from '@/lib/music/smart-playlists';
import { EditPlaylistDetails } from './edit-playlist-details';
import { SelectPlaylistTracks, type PlaylistOccurrence } from './select-playlist-tracks';
import { exportRelativePlaylist } from '@/lib/music/relative-playlist';
import { LOCAL_QUEUE_SOURCE } from '@/lib/music/queue-persistence';
import { QueueTrackMenu, CatalogueByline, type CatalogueOpener } from './queue-track-menu';
import { CardContextMenu, type CardContextAction } from '@/components/media/card-context-menu';
import type { MusicPlaylist, PlaylistCoverTrack, SavedMusicTrack } from '@/lib/music/library';
import type { useRememberedMusicFolder } from './use-remembered-folder';
import {
  createMusicPlaylist, exportMusicPlaylist, importMusicPlaylists, spotifyTrackUrl, isTransferredTrack, addToMusicPlaylist, musicPlaylistCoverArt, recentlyAddedMusicCollections,
} from '@/lib/music/library';

function CollectionTool({ label, children, ...button }: Pick<React.ComponentPropsWithoutRef<'button'>,
  'children' | 'onClick' | 'aria-expanded' | 'aria-controls'> & { label: string }) {
  return <button type="button" className="oto-library-detail-tool" aria-label={label} title={label} {...button}>
    {children}
  </button>;
}

/** Leave a pair on the final row instead of a singleton when a preceding row
 * can spare a tile. The same CSS tracks still size the cards and DOM order holds. */
function ArtistGrid({ count, children }: { count: number; children: React.ReactNode }) {
  const grid = React.useRef<HTMLDivElement>(null);
  const [balance, setBalance] = React.useState(false);

  React.useLayoutEffect(() => {
    const node = grid.current;
    if (!node || count < 4) {
      setBalance(false);
      return;
    }
    function measure() {
      if (!node) return;
      const tracks = getComputedStyle(node).gridTemplateColumns;
      const columns = tracks === 'none' ? 0 : tracks.trim().split(/\s+/u).length;
      setBalance(columns >= 3 && count > columns && count % columns === 1);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [count]);

  return <div ref={grid} className="tsugi-library-artist-grid" data-balance-final-row={balance || undefined}>{children}</div>;
}

export function MusicLibrary({
  playlists, smartTracks, smartActivity, rememberHistory, onChange, onPlay, playing, localTracks, onImportLocal, onPlayLocal,
  folder, folderTracks, explorerOriginal, onRemoveVaultAudio, onChooseFolder, onRescanFolder, onForgetFolder, recent, onPlayRecent, activeTrackId, activeSourceId, navigation, onPlayLocalCollection, localRequest=0, sources=[], onManageSources, onDiscover, onSearch, onPlaySavedCollection, view, onViewChange, historyState, historyCapture, followedArtists = [], onUnfollowArtist, onFollowedReleases, onQueueTrack, onQueueSavedCollection, catalogueActions, catalogueOpener,
}: {
  view?: string;
  onViewChange?(view: string): void;
  historyState?: MusicLibraryVisit;
  historyCapture?: React.RefObject<MusicLibraryVisit | undefined>;
  followedArtists?: FollowedArtist[];
  onUnfollowArtist?(artist: FollowedArtist): void;
  onFollowedReleases?(artist: FollowedArtist, signal: AbortSignal): Promise<EclipseCatalogItem[]>;
  catalogueOpener?:CatalogueOpener;
  catalogueActions?(track:SavedMusicTrack):CardContextAction[];
  navigation?: React.ReactNode;
  sources?: {id:string;name:string}[];
  onManageSources?:()=>void;
  onDiscover?:()=>void;
  onSearch?:()=>void;
  onPlaySavedCollection?:(tracks:SavedMusicTrack[])=>void;
  localRequest?: number;
  playlists: MusicPlaylist[];
  recent: RecentMusicPlay[];
  smartTracks: SmartTrack[];
  smartActivity: SmartActivity;
  rememberHistory: boolean;
  activeTrackId?: string;
  activeSourceId?: string;
  onPlayRecent(entry: RecentMusicPlay): void;
  onChange(next: MusicPlaylist[]): boolean;
  onPlay(track: SavedMusicTrack): void;
  onQueueTrack?(track:SavedMusicTrack,mode:QueueMode):void;
  onQueueSavedCollection?(tracks:SavedMusicTrack[],mode:QueueMode):void;
  playing: SavedMusicTrack | null;
  localTracks: SavedMusicTrack[];
  explorerOriginal?: (id: string) => string | undefined;
  folderTracks: SavedMusicTrack[];
  onRemoveVaultAudio?: (id:string)=>Promise<boolean>;
  folder: ReturnType<typeof useRememberedMusicFolder>;
  onChooseFolder(): void;
  onRescanFolder(): void;
  onForgetFolder(): void;
  onImportLocal(files: File[]): void;
  onPlayLocal(track: SavedMusicTrack): void;
  onPlayLocalCollection(tracks: SavedMusicTrack[]): void;
}) {
  const [selected, setSelected] = React.useState<string>(view ?? 'overview');
  const [filter, setFilter] = React.useState(historyState?.filter ?? '');
  const [librarySearchOpen, setLibrarySearchOpen] = React.useState(false);
  const [sourceFilter,setSourceFilter]=React.useState(historyState?.sourceFilter ?? 'all');
  const [sort, setSort] = React.useState<'original' | 'title' | 'artist'>(historyState?.sort ?? 'original');
  const [newName, setNewName] = React.useState('');
  const [confirmDelete,setConfirmDelete]=React.useState(false);
  const removeConfirmationId = React.useId();
  const [editingPlaylist, setEditingPlaylist] = React.useState<MusicPlaylist | null>(null);
  const [selectingPlaylist, setSelectingPlaylist] = React.useState<{ list: MusicPlaylist; rows: PlaylistOccurrence[] } | null>(null);
  const [removeAudio,setRemoveAudio]=React.useState<SavedMusicTrack|null>(null);
  const [group,setGroup]=React.useState<string|null>(historyState?.group ?? null);
  React.useEffect(()=>{if(localRequest && view === undefined){setSelected('local');setFilter('');setGroup(null);}},[localRequest,view]);
  const appliedVisit = React.useRef({ view, historyState });
  React.useLayoutEffect(() => {
    if (appliedVisit.current.view === view && appliedVisit.current.historyState === historyState) return;
    appliedVisit.current = { view, historyState };
    if (!view || (!historyState && view === selected)) return;
    setSelected(view);
    setFilter(historyState?.filter ?? '');
    setGroup(historyState?.group ?? null);
    setConfirmDelete(false);
    setSourceFilter(historyState?.sourceFilter ?? 'all');
    setSort(historyState?.sort ?? 'original');
  }, [view, historyState, selected]);
  React.useLayoutEffect(() => {
    if (historyCapture && (!view || view === selected)) historyCapture.current = { filter, sourceFilter, sort, group };
  }, [historyCapture, view, selected, filter, sourceFilter, sort, group]);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const latestLibrary=React.useRef({playlists,onChange});
  latestLibrary.current={playlists,onChange};
  const removalDialog=React.useRef<HTMLDialogElement>(null);
  const [removeError,setRemoveError]=React.useState(false);
  React.useEffect(()=>{
    const node=removalDialog.current;
    if(removeAudio&&node&&!node.open)node.showModal();
    else if(!removeAudio&&node?.open)node.close();
    return()=>{if(node?.open)node.close();};
  },[removeAudio]);
  async function confirmRemoveAudio(){
    if(!removeAudio||!onRemoveVaultAudio||activeTrackId===removeAudio.id||busy)return;
    setBusy(true);setRemoveError(false);
    try{if(await onRemoveVaultAudio(removeAudio.id))setRemoveAudio(null);else setRemoveError(true);}
    catch{setRemoveError(true);}finally{setBusy(false);}
  }
  const importDialog = React.useRef<HTMLDialogElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const localInputRef = React.useRef<HTMLInputElement>(null);
  const current = playlists.find((list) => list.id === selected);
  const playlistView=selected==='playlists';
  const displayLists=playlistView?playlists.filter(list=>list.id!=='tsugi-saved-tracks'&&(!list.collection||list.collection.type==='playlist')):playlists;
  const playlistFolders = new Map<string, MusicPlaylist[]>();
  for (const list of displayLists) {
    if (!list.folder || list.collection) continue;
    const group = playlistFolders.get(list.folder);
    if (group) group.push(list);
    else playlistFolders.set(list.folder, [list]);
  }
  const recentlyAdded = recentlyAddedMusicCollections(playlists);
  const sourceOptions = [
    { value:'all', label:t`All sources` },
    { value:'local', label:t`Local` },
    ...sources.map(source => ({ value:source.id, label:source.name })),
  ];
  if (!sourceOptions.some(option => option.value === sourceFilter))
    sourceOptions.push({ value:sourceFilter, label:t`Unknown source` });
  const canEditCurrent = !!current && !current.collection && current.id !== 'tsugi-saved-tracks';
  const localView = selected === 'local';
  const songsView=selected==='songs';
  const overview=selected==='overview'||playlistView;
  const grouping=selected==='albums'||selected==='artists';
  const visibleRecent = selected === 'recent';
  const smartView = selected === 'smart';
  const allLocal = [...folderTracks, ...localTracks];
  const localLibraryEmpty = localView && allLocal.length === 0 && !filter.trim();
  const isLocalTrack = (track: SavedMusicTrack) => (!track.sourceId || track.sourceId === LOCAL_QUEUE_SOURCE) && allLocal.some(local => local.id === track.id);
  const isActiveTrack = (track: SavedMusicTrack) => !!activeSourceId && activeTrackId === track.id &&
    activeSourceId === (track.sourceId || (isLocalTrack(track) ? LOCAL_QUEUE_SOURCE : undefined));
  const sourceName=(track:SavedMusicTrack)=>isLocalTrack(track)?t`Local`:spotifyTrackUrl(track)?t`Spotify import`:isTransferredTrack(track)?t`Playlist import`:sources.find(source=>source.id===track.sourceId)?.name||t`Unknown source`;
  const matches = (track: SavedMusicTrack) => (sourceFilter==='all'||(sourceFilter==='local'?isLocalTrack(track):sourceFilter===track.sourceId))&&[track.title, track.artist, track.album].join(' ').toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
  const ordered = <T extends SavedMusicTrack,>(tracks: T[]) => {
    const result = tracks.filter(matches);
    return sort === 'original' ? result : result.sort((a, b) => a[sort].localeCompare(b[sort]));
  };
  const saved=[...new Map(playlists.flatMap(list=>list.tracks).map(track=>[(track.sourceId||'')+':'+track.id,track])).values()];
  const searchTracks=librarySearchOpen?[...new Map([...allLocal,...saved].map(track=>
    [JSON.stringify([track.sourceId,track.id]),track])).values()]:[];
  const groups=new Map<string,SavedMusicTrack[]>();
  if(grouping)for(const track of saved){const name=selected==='albums'?track.album:track.artist;if(name)groups.set(name,[...(groups.get(name)||[]),track]);}
  const visibleGroups = [...groups].filter(([, tracks]) => tracks.some(matches)).sort(([a],[b])=>a.localeCompare(b));
  const rows = ordered(localView ? allLocal : songsView?[...allLocal,...saved.filter(track=>!isLocalTrack(track))]:grouping?groups.get(group||'')||[]:current?.tracks ?? []);
  const trackCount = localView ? allLocal.length : songsView ? rows.length : visibleRecent ? recent.length : grouping ? groups.get(group || '')?.length ?? 0 : current?.tracks.length ?? 0;
  const visibleFollowing = selected === 'artists' ? followedArtists.filter(artist =>
    artist.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()) &&
    (sourceFilter === 'all' || artist.sourceId === sourceFilter)) : [];
  const originalPositions = new Map<SavedMusicTrack, number[]>();
  current?.tracks.forEach((track, at) => {
    const positions = originalPositions.get(track);
    if (positions) positions.push(at);
    else originalPositions.set(track, [at]);
  });
  const rowPositions = current ? rows.map(track => originalPositions.get(track)?.shift()) : [];
  const recentRows = recent.filter(entry => matches({...entry.track,sourceId:entry.sourceId}));
  if (sort !== 'original') recentRows.sort((a, b) => a.track[sort].localeCompare(b.track[sort]));
  function choose(id: string) { setSelected(id);onViewChange?.(id);setFilter('');setGroup(null);setConfirmDelete(false);setSourceFilter('all'); }

  function create(event: React.FormEvent) {
    event.preventDefault();
    try {
      const next = createMusicPlaylist(newName);
      if (!onChange([...playlists,next])) return;
      choose(next.id);
      setNewName('');
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t`Could not create playlist.`);
    }
  }

  const [matchFolderPlaylist, setMatchFolderPlaylist] = React.useState(true);
  const playlistFolderReady = !folder.busy && folder.status === 'ready' && !!folder.handle;

  async function importFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError(t`Playlist files must be smaller than 10 MB.`);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = importMusicPlaylists(file.name, await file.text(), t`Unknown artist`,
        matchFolderPlaylist && playlistFolderReady ? folder.entries : undefined);
      const latest=latestLibrary.current;
      if (!latest.onChange([...latest.playlists,...result.playlists])) return;
      choose(result.playlists[0].id);
      const count=result.playlists.length, skipped=result.skipped;
      setNotice(result.relative ? t`Imported local playlist. Skipped ${skipped} entries that didn’t match your music folder.` : result.spotify?t`Imported ${count} Spotify playlists. Skipped ${skipped} unsupported entries. Tracks are matched against your music sources when played.`:result.transfer?t`Playlist imported. Skipped ${skipped} unsupported entries. Tracks are matched against your music sources when played.`:t`Playlist imported. Unmatched tracks will be searched in the active music source when played.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t`Could not import playlist.`);
    } finally {
      setBusy(false);
    }
  }

  function download(list=current, portable=false) {
    if (!list) return;
    const relative = portable ? exportRelativePlaylist(list.tracks, folder.entries) : undefined;
    if (relative && !relative.count) {
      setError(t`No tracks belong to the remembered music folder. Export TSUGI JSON instead.`);
      return;
    }
    const blob = new Blob([relative?.text ?? exportMusicPlaylist(list)], {
      type:relative ? 'audio/x-mpegurl;charset=utf-8' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = (list.name.replace(/[^\w\d _-]/g,'').slice(0,60) || 'playlist') + (relative ? '.m3u8' : '.json');
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (relative?.skipped) {
      const skipped = relative.skipped;
      setNotice(t`Exported M3U8. Skipped ${skipped} tracks outside your music folder.`);
    }
  }

  function removePlaylist(list=current) {
    if (!list) return;
    const latest=latestLibrary.current;
    if (!latest.onChange(latest.playlists.filter(item => item.id !== list.id))) return;
    if(selected===list.id)choose('overview');
  }

  function removeTrack(listId: string, position: number, track: SavedMusicTrack) {
    const latest = latestLibrary.current;
    const list = latest.playlists.find(item => item.id === listId);
    // If something changed since the user opened the menu, do not delete
    // another occurrence with the same title or provider identity.
    if (list?.tracks[position] !== track) return;
    const next = { ...list, tracks: list.tracks.filter((_, at) => at !== position) };
    latest.onChange(latest.playlists.map(item => item.id === list.id ? next : item));
  }

  function movePlaylistTrack(listId: string, position: number, track: SavedMusicTrack, delta: -1 | 1) {
    const latest = latestLibrary.current;
    const list = latest.playlists.find(item => item.id === listId);
    const target = position + delta;
    if (!list || list.collection || list.tracks[position] !== track || target < 0 || target >= list.tracks.length) return;
    const tracks = list.tracks.slice();
    [tracks[position], tracks[target]] = [tracks[target], tracks[position]];
    if (latest.onChange(latest.playlists.map(item => item.id === list.id ? { ...list, tracks } : item)))
      setNotice(t`Playlist order updated.`);
  }

  function addCurrent() {
    if (!current || !playing) return;
    const exists = current.tracks.some(track => track.id === playing.id && track.sourceId === playing.sourceId);
    if (!exists) onChange(playlists.map(list =>
      list.id === current.id ? { ...list, tracks:[...list.tracks, playing] } : list));
  }

  function collectionActions(tracks:SavedMusicTrack[],open:()=>void,list?:MusicPlaylist):CardContextAction[]{
    const actions:CardContextAction[]=[{id:'open',label:t`Open collection`,icon:'expand',run:open}];
    if(onPlaySavedCollection){
      actions.unshift({id:'play',label:t`Play all`,icon:'play',disabled:!tracks.length,run:()=>onPlaySavedCollection(tracks)},
        {id:'shuffle',label:t`Shuffle`,icon:'shuffle',disabled:!tracks.length,run:()=>{const shuffled=[...tracks];for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}onPlaySavedCollection(shuffled);}});
    }
    if(onQueueSavedCollection)actions.push({id:'next',label:t`Play next`,icon:'next',disabled:!tracks.length,run:()=>onQueueSavedCollection(tracks,'next')},{id:'queue',label:t`Add to queue`,icon:'list',disabled:!tracks.length,run:()=>onQueueSavedCollection(tracks,'append')});
    if(list){
      const group=t`Library`;
      actions.push({id:'export',label:t`Export TSUGI JSON`,icon:'download',group,run:()=>download(list)});
      if (playlistFolderReady && list.tracks.some(track => !track.sourceId && track.id.startsWith('folder:')))
        actions.push({id:'export-m3u',label:t`Export relative M3U8`,icon:'download',group,run:()=>download(list,true)});
      if (!list.collection && list.id !== 'tsugi-saved-tracks')
        actions.push({ id: 'edit-playlist', label: t`Edit playlist details`, icon: 'file', group, run: () => setEditingPlaylist(list) });
      if(list.id!=='tsugi-saved-tracks')actions.push({id:'remove-collection',label:list.collection?t`Remove saved collection`:t`Delete playlist`,icon:'trash',group,destructive:true,confirmLabel:t`Confirm deletion`,run:()=>removePlaylist(list)});
    }
    return actions;
  }
  function shareTrack(track:SavedMusicTrack){return musicShare(track,track.sourceId,isLocalTrack(track),spotifyTrackUrl(track)?.split('/').at(-1));}
  function trackActions(track:SavedMusicTrack,play:()=>void,remove?:()=>void,moveEarlier?:()=>void,moveLater?:()=>void):CardContextAction[]{
    const actions:CardContextAction[]=[{id:'play',label:t`Play`,icon:'play',run:play},...discordShareActions(shareTrack(track))];
    actions.push(...(catalogueActions?.(track) ?? []));
    if(onQueueTrack)actions.push({id:'next',label:t`Play next`,icon:'next',run:()=>onQueueTrack(track,'next')},{id:'queue',label:t`Add to queue`,icon:'list',run:()=>onQueueTrack(track,'append')});
    if(!actions.some(action=>action.id==='add-to-playlist')&&!isLocalTrack(track)&&(track.sourceId||isTransferredTrack(track)))for(const list of playlists.filter(row=>!row.collection)){
      const exists=list.tracks.some(item=>item.id===track.id&&item.artist===track.artist&&item.sourceId===track.sourceId);
      actions.push({id:'playlist-'+list.id,label:list.name,icon:'list',group:t`Add to playlist`,selected:exists,disabled:exists||list.tracks.length>=1000,run:()=>{
        const latest=latestLibrary.current,target=latest.playlists.find(row=>row.id===list.id&&!row.collection);
        if(!target)return;
        const next=addToMusicPlaylist(target,track);
        if(next===target||next.tracks.length===target.tracks.length)return;
        if(latest.onChange(latest.playlists.map(row=>row.id===target.id?next:row)))setNotice(t`Track added to playlist.`);
      }});
    }
    const group=t`Manage track`;
    if (moveEarlier) actions.push({ id: 'move-playlist-earlier', label: t`Move earlier in playlist`, icon: 'list', group, run: moveEarlier });
    if (moveLater) actions.push({ id: 'move-playlist-later', label: t`Move later in playlist`, icon: 'list', group, run: moveLater });
    const spotify=spotifyTrackUrl(track);
    if(spotify)actions.push({id:'open-spotify',label:t`Open original track on Spotify`,icon:'expand',group,run:()=>window.open(spotify,'_blank','noopener')});
    if(remove)actions.push({id:'remove-track',label:t`Remove track from playlist`,icon:'trash',group,destructive:true,confirmLabel:t`Confirm removal`,run:remove});
    if(!remove&&localView&&track.id.startsWith('vault-audio:')&&onRemoveVaultAudio)actions.push({id:'remove-copy',label:t`Remove saved audio copy`,icon:'trash',group,destructive:true,disabled:activeTrackId===track.id||busy,run:()=>{setRemoveError(false);setRemoveAudio(track);}});
    return actions;
  }

  function trackRow(track: SavedMusicTrack, key: string, play: () => void, remove?: () => void, disabled = false, index=0, moveEarlier?: () => void, moveLater?: () => void) {
    const spotify=spotifyTrackUrl(track);
    const original = localView && !disabled ? explorerOriginal?.(track.id) : undefined;
    return <li key={key} className="tsugi-collection-row" data-active={isActiveTrack(track) ? 'true' : 'false'}>
      <CardContextMenu title={track.title} disabled={disabled} actions={trackActions(track,play,remove,moveEarlier,moveLater)}>
      <div className="tsugi-collection-play tsugi-track-link-row" data-disabled={disabled} aria-current={isActiveTrack(track) ? 'true' : undefined}>
        <button type="button" className="tsugi-track-play-target" data-music-nav-key={'library-row:' + key} aria-label={track.title} aria-current={isActiveTrack(track) ? 'true' : undefined} onClick={play} disabled={disabled} />
        <span className="tsugi-hub-track-number">{isActiveTrack(track)?<FiPlay aria-hidden/>:index+1}</span>
        <span className="tsugi-collection-title oto-track-identity">
          {track.artworkURL ? <MusicArtwork source={track.artworkURL} target={160} loading="lazy" className="oto-row-art" /> : <span className="oto-row-art oto-row-placeholder"><FiDisc aria-hidden /></span>}
          <span><strong>{track.title}</strong><small><CatalogueByline track={track} kind="artist" navKey={'library-artist:' + key} open={disabled?undefined:catalogueOpener?.(track.sourceId)} /></small></span>
        </span>
        <CatalogueByline track={track} kind="album" navKey={'library-album:' + key} open={disabled?undefined:catalogueOpener?.(track.sourceId)} className="tsugi-collection-album" fallback="—" />
        <span className="tsugi-hub-source"><span>{sourceName(track)}</span></span>
        <span className="tsugi-track-duration">{typeof track.duration === 'number' ? Math.floor(track.duration / 60) + ':' + String(Math.floor(track.duration % 60)).padStart(2, '0') : '—'}</span>
        <FiPlay aria-hidden className="tsugi-collection-play-icon" />
      </div></CardContextMenu>
      {spotify&&<a href={spotify} target="_blank" rel="noopener noreferrer" className="tsugi-icon-action oto-library-spotify" title={t`Open original track on Spotify`} aria-label={t`Open original track on Spotify`}><ProviderMark provider="spotify"/></a>}
      {original && <ExplorerOriginal token={original} />}
      {onQueueTrack&&<QueueTrackMenu navigation={catalogueActions?.(track)} share={shareTrack(track)} className="oto-library-queue" disabled={disabled} onQueue={mode=>onQueueTrack(track,mode)}/>}
      {!remove&&localView&&track.id.startsWith('vault-audio:')&&onRemoveVaultAudio&&<button type="button" className="tsugi-icon-action oto-library-remove" aria-label={t`Remove saved audio copy`} title={t`Remove saved audio copy`} disabled={activeTrackId===track.id||busy} onClick={()=>{setRemoveError(false);setRemoveAudio(track);}}><FiTrash2 aria-hidden/></button>}
      {remove && <button type="button" className="tsugi-icon-action oto-library-remove" onClick={remove} aria-label={t`Remove track from playlist`}><FiTrash2 aria-hidden /></button>}
    </li>;
  }
  function cover(tracks:SavedMusicTrack[],fallback:React.ReactNode=<FiDisc aria-hidden/>, selected?: PlaylistCoverTrack){
    const choice = musicPlaylistCoverArt(tracks, selected);
    const artwork = choice ? [choice] : [...new Set(tracks.flatMap(track=>track.artworkURL?[track.artworkURL]:[]))].slice(0,4);
    return <span className="tsugi-library-cover" data-mosaic={artwork.length===4}>{artwork.length?(artwork.length===4?artwork:artwork.slice(0,1)).map(url=><MusicArtwork key={url} source={url} className="size-full object-cover" target={384} loading="lazy" />):fallback}</span>;
  }
  function artistAvatar(name: string, tracks: SavedMusicTrack[] = []) {
    const artwork = tracks.find(track => track.artworkURL)?.artworkURL;
    const initials = name.trim().split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0] ?? '').join('').toLocaleUpperCase();
    return <span className="tsugi-library-artist-avatar" aria-hidden="true">
      <span>{initials}</span>
      {artwork && <MusicArtwork source={artwork} className="tsugi-library-artist-image" target={384} loading="lazy" />}
    </span>;
  }
  function playlistCard(list: MusicPlaylist, navPrefix = 'playlist') {
    return <CardContextMenu key={list.id} title={list.name} actions={collectionActions(list.tracks, () => choose(list.id), list)}>
      <button type="button" className="tsugi-library-card" data-music-nav-key={navPrefix + ':' + list.id} onClick={() => choose(list.id)}>
        {cover(list.tracks, <BrushHeart aria-hidden />, list.coverTrack)}<strong>{list.name}</strong><small>{plural(list.tracks.length, { one: '# track', other: '# tracks' })}</small>
      </button>
    </CardContextMenu>;
  }
  function applySelection(entries: PlaylistOccurrence[], mode?: QueueMode): boolean {
    const latest = latestLibrary.current;
    const list = selectingPlaylist?.list;
    if (!list || latest.playlists.find(item => item.id === list.id) !== list ||
        !entries.length || entries.some(({ position, track }) => list.tracks[position] !== track)) return false;
    if (mode && onQueueSavedCollection) {
      onQueueSavedCollection(entries.map(row => row.track), mode);
      return true;
    }
    if (mode) return false;
    const positions = new Set(entries.map(row => row.position));
    if (positions.size !== entries.length) return false;
    const changed = { ...list, tracks: list.tracks.filter((_, position) => !positions.has(position)) };
    if (!latest.onChange(latest.playlists.map(item => item.id === list.id ? changed : item))) return false;
    setNotice(t`Selected tracks removed from this playlist.`);
    return true;
  }
  const navItems=[{id:'overview',label:t`Overview`,icon:BrushMusicLibrary,count:undefined},{id:'local',label:t`Local music`,icon:FiDisc,count:allLocal.length},{id:'songs',label:t`Songs`,icon:BrushMusicLibrary,count:allLocal.length+saved.filter(track=>!isLocalTrack(track)).length},{id:'albums',label:t`Albums`,icon:FiDisc,count:undefined},{id:'playlists',label:t`Playlists`,icon:FiList,count:undefined},{id:'artists',label:t`Artists`,icon:FiList,count:undefined},{id:'recent',label:t`Recently played`,icon:FiClock,count:recent.length},{id:'smart',label:t`Smart playlists`,icon:FiList,count:undefined}];
  return <section data-ui="tsugi-library" className="tsugi-library tsugi-collection tsugi-library-v2 tsugi-music-hub">
    {librarySearchOpen && <MusicLibrarySearch collections={playlists} tracks={searchTracks}
      onClose={() => setLibrarySearchOpen(false)}
      onOpen={collection => {setLibrarySearchOpen(false);choose(collection.id);}}
      onPlay={track => {setLibrarySearchOpen(false);if(isLocalTrack(track))onPlayLocal(track);else onPlay(track);}}/>}

    {selectingPlaylist && <SelectPlaylistTracks key={selectingPlaylist.list.id} rows={selectingPlaylist.rows}
      onClose={() => setSelectingPlaylist(null)} onQueue={onQueueSavedCollection ? applySelection : undefined}
      onRemove={entries => applySelection(entries)} />}
    {editingPlaylist && <EditPlaylistDetails key={editingPlaylist.id} playlist={editingPlaylist} onClose={() => setEditingPlaylist(null)}
      onSave={changed => {
        const latest = latestLibrary.current;
        if (latest.playlists.find(list => list.id === changed.id) !== editingPlaylist) return false;
        return latest.onChange(latest.playlists.map(list => list.id === changed.id ? changed : list));
      }} />}
    <header className="tsugi-collection-header">
      <div><h1><Trans>Library</Trans></h1></div>
      {navigation}
      <div className="tsugi-collection-actions">
        <button type="button" className="tsugi-read-action" aria-haspopup="dialog" onClick={()=>setLibrarySearchOpen(true)}><FiSearch aria-hidden/><Trans>Search library</Trans></button>
        <button type="button" className="tsugi-collection-primary tsugi-file-action" onClick={()=>localInputRef.current?.click()}><FiFolderPlus aria-hidden/><Trans>Open local audio</Trans></button>
        <button type="button" className="tsugi-read-action" onClick={()=>{if(importDialog.current&&!importDialog.current.open)importDialog.current.showModal();}} disabled={busy}><FiFilePlus aria-hidden/><Trans>Import playlist</Trans></button>
      </div>
      <input ref={localInputRef} type="file" multiple accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg" aria-label={t`Open local audio`} className="sr-only" onChange={event=>{const files=Array.from(event.target.files??[]);event.target.value='';onImportLocal(files);}}/>
    </header>
    {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}{notice&&<p role="status" className="text-sm text-[--tsugi-muted]">{notice}</p>}
    <nav className="oto-library-tabs" aria-label={t`Music collection`}><BeuiNavigation label={t`Music collection`} value={selected} onChange={choose}
      choices={navItems.map(item=>({value:item.id,label:item.label,icon:<item.icon aria-hidden/>,suffix:item.count!==undefined?<small data-count-badge="compact">{item.count}</small>:undefined}))}/></nav>
    <div className="tsugi-library-shell">
      <aside className="tsugi-library-sidebar">
        <div className="tsugi-library-sidebar-head"><h2><Trans>Playlists</Trans></h2><button type="button" className="tsugi-icon-action" title={t`New playlist`} aria-label={t`New playlist`} onClick={()=>document.getElementById('tsugi-new-playlist')?.focus()}><FiPlus aria-hidden/></button></div>
        <nav aria-label={t`Playlists`}>{playlists.map(list=><CardContextMenu key={list.id} title={list.name} actions={collectionActions(list.tracks,()=>choose(list.id),list)}><button type="button" className="tsugi-library-nav tsugi-library-playlist-nav" aria-current={current?.id===list.id?'page':undefined} onClick={()=>choose(list.id)}>{cover(list.tracks,<BrushHeart aria-hidden/>,list.coverTrack)}<span>{list.name}</span><small data-count-badge="compact">{list.tracks.length}</small></button></CardContextMenu>)}</nav>
        <form onSubmit={create} className="tsugi-collection-create"><input id="tsugi-new-playlist" value={newName} maxLength={80} onChange={event=>setNewName(event.target.value)} placeholder={t`New playlist`} aria-label={t`Playlist name`} className="tsugi-library-input"/><button type="submit" className="tsugi-icon-action" disabled={!newName.trim()} aria-label={t`Create playlist`}><FiPlus aria-hidden/></button></form>
        <section className="tsugi-library-folder">
          <div className="tsugi-library-utility-head tsugi-library-folder-header">
            <div className="tsugi-library-folder-label">
              <BrushFolder aria-hidden/>
              <div><h3><Trans>Music folder</Trans></h3><p title={folder.handle?.name}>{folder.handle?.name||t`No folder selected`}</p></div>
            </div>
            {folder.supported&&<button type="button" className="tsugi-library-inline-action" disabled={folder.busy} onClick={onChooseFolder}><FiFolderPlus aria-hidden/>{folder.handle?<Trans>Change folder</Trans>:<Trans>Remember music folder</Trans>}</button>}
          </div>
          {folder.handle&&<div className="tsugi-collection-actions"><button type="button" className="tsugi-icon-action" aria-label={t`Rescan folder`} title={t`Rescan folder`} disabled={folder.busy} onClick={onRescanFolder}><FiRefreshCw aria-hidden/></button><button type="button" className="tsugi-icon-action" aria-label={t`Forget folder`} title={t`Forget folder`} disabled={folder.busy} onClick={onForgetFolder}><FiTrash2 aria-hidden/></button></div>}
          {folder.busy&&<p role="status"><Trans>Scanning music folder…</Trans></p>}{!folder.busy&&folder.status==='permission'&&<p role="status"><Trans>Rescan to reconnect folder access.</Trans></p>}{!folder.busy&&folder.status==='error'&&<p role="alert"><Trans>Could not access the remembered music folder.</Trans></p>}{folder.truncated&&<p><Trans>Folder scan limited to 1,000 tracks or 20,000 entries.</Trans></p>}
        </section>
      </aside>
      <div className="tsugi-library-main" data-library-view={selected}>
        {!overview && !smartView && !localLibraryEmpty && <div className="tsugi-hub-search">
          <label className="tsugi-library-inline-filter" data-tsugi-search="compact">
            <FiSearch aria-hidden />
            <input data-music-nav-key="library-filter" value={filter} onChange={event=>setFilter(event.target.value)}
              aria-label={t`Find tracks`} placeholder={t`Search your library`} />
          </label>
          <Select aria-label={t`Filter music source`} data-music-nav-key="library-source-filter"
            fieldClass="tsugi-library-source-filter" className="tsugi-player-choice-trigger tsugi-library-source-trigger"
            contentClass="tsugi-player-choice-popup tsugi-library-source-popup" viewportClass="tsugi-player-choice-viewport"
            itemClass="tsugi-player-choice-item" menuPosition="popper" nativeMenuScroll
            title={sourceOptions.find(option => option.value===sourceFilter)?.label}
            rightIcon={<FiMoreHorizontal aria-hidden data-library-source-dots />}
            value={sourceFilter} options={sourceOptions} onValueChange={setSourceFilter} />
        </div>}
        {smartView ? <SmartPlaylists tracks={smartTracks} activity={smartActivity} rememberHistory={rememberHistory} sources={sources}
          onPlay={onPlaySavedCollection} onQueue={onQueueSavedCollection ? tracks => onQueueSavedCollection(tracks, 'append') : undefined}/> : overview?<div className="tsugi-library-overview">
          {!playlistView&&<div className="tsugi-library-intro"><div><h2><Trans>Collection overview</Trans></h2><p><Trans>Browse your files, saved collections and listening history.</Trans></p><div className="tsugi-collection-actions"><button type="button" className="tsugi-collection-primary" onClick={()=>choose('local')}><FiDisc aria-hidden/><Trans>Browse local music</Trans></button>{folder.supported&&<button type="button" className="tsugi-library-inline-action" disabled={folder.busy} onClick={onChooseFolder}><FiFolderPlus aria-hidden/><Trans>Choose folder</Trans></button>}</div></div><div className="tsugi-library-metrics"><span><strong>{allLocal.length}</strong><Trans>Local tracks</Trans></span><span><strong>{playlists.length}</strong><Trans>Playlists</Trans></span><span><strong>{recent.length}</strong><Trans>Recent tracks</Trans></span></div></div>}
          <section><div className="tsugi-library-section-head"><h3><Trans>Playlists</Trans></h3><button type="button" className="tsugi-library-inline-action" onClick={()=>document.getElementById('tsugi-new-playlist')?.focus()}><Trans>Create playlist</Trans></button></div>
          {displayLists.length ? <>
            <div className="tsugi-library-card-grid">{displayLists.filter(list => !list.folder || !!list.collection).map(list => playlistCard(list))}</div>
            {[...playlistFolders].map(([name, lists]) => <section key={name} aria-label={name} className="mt-4">
              <h4 className="tsugi-library-muted mb-2">{name}</h4>
              <div className="tsugi-library-card-grid">{lists.map(list => playlistCard(list))}</div>
            </section>)}
          </> : <p className="tsugi-library-muted tsugi-library-empty-illustrated"><img src={cassetteArt} alt="" width={40} height={40} decoding="async"/><Trans>No playlists yet</Trans></p>}</section>
          {!playlistView && !!recentlyAdded.length && <section aria-label={t`Recently added collections`}>
            <div className="tsugi-library-section-head"><h3><Trans>Recently added</Trans></h3></div>
            <div className="tsugi-library-card-grid">{recentlyAdded.map(list => playlistCard(list, 'recently-added'))}</div>
          </section>}
          {!playlistView&&<section><div className="tsugi-library-section-head"><h3><Trans>Recently played</Trans></h3><button type="button" className="tsugi-library-inline-action" onClick={()=>choose('recent')}><Trans>View history</Trans></button></div>{recent.length?<div className="tsugi-library-card-grid">{recent.slice(0,8).map((entry,i)=><CardContextMenu key={entry.sourceId+':'+entry.track.id+':'+i} title={entry.track.title} actions={trackActions({...entry.track,sourceId:entry.sourceId},()=>onPlayRecent(entry))}><button type="button" className="tsugi-library-card" onClick={()=>onPlayRecent(entry)}>{cover([entry.track])}<strong>{entry.track.title}</strong><small>{entry.track.artist}</small></button></CardContextMenu>)}</div>:<p className="tsugi-library-muted"><Trans>Play something to build your listening history.</Trans></p>}</section>}
        </div>:grouping&&!group?<>{selected === 'artists' && followedArtists.length > 0 && <section aria-label={t`Followed artists`} className="mb-6">
          <div className="tsugi-library-section-head"><h2><Trans>Following</Trans></h2></div>
          {!visibleFollowing.length && <p className="tsugi-library-muted"><Trans>No followed artists match these filters.</Trans></p>}
          {visibleFollowing.length > 0 && <ArtistGrid count={visibleFollowing.length}>
            {visibleFollowing.map(artist => {
              const open = catalogueOpener?.(artist.sourceId);
              const name = sources.find(source => source.id === artist.sourceId)?.name;
              const key = artist.sourceId + '/' + artist.artistId;
              const artistTitle = artist.title;
              return <div key={key} className="tsugi-library-followed-artist">
                <button type="button" className="tsugi-library-card tsugi-library-artist-card" disabled={!open} data-music-nav-key={'followed-artist:' + key}
                  onClick={() => open?.({ id: artist.artistId, type: 'artist', title: artist.title })}>
                  {artistAvatar(artist.title)}<strong>{artist.title}</strong><small>{open ? name : <Trans>Reconnect original source</Trans>}</small>
                </button>
                {onUnfollowArtist && <button type="button" className="tsugi-library-inline-action"
                  aria-label={t`Unfollow ${artistTitle}`} onClick={() => onUnfollowArtist(artist)}><Trans>Unfollow</Trans></button>}
              </div>;
            })}
          </ArtistGrid>}
        </section>}
        {selected === 'artists' && onFollowedReleases && <FollowedReleases
          artists={followedArtists.filter(artist => !!catalogueOpener?.(artist.sourceId))}
          getAlbums={onFollowedReleases} catalogueOpener={catalogueOpener} />}
        <div className="tsugi-library-section-head"><h2>{selected==='albums'?t`Albums`:t`Artists`}</h2><span className="tsugi-library-muted">{visibleGroups.length} <Trans>from saved tracks</Trans></span></div>
          {visibleGroups.length ? (() => {
            const artist = selected === 'artists';
            const cards = visibleGroups.map(([name,tracks])=>{
              const open = () => { setGroup(name); setFilter(''); };
              return <CardContextMenu key={name} title={name} actions={collectionActions(tracks, open)}>
                <button type="button" className={artist ? 'tsugi-library-card tsugi-library-artist-card' : 'tsugi-library-card'}
                  data-music-nav-key={'library-group:' + name} onClick={open}>
                  {artist ? artistAvatar(name, tracks) : cover(tracks)}<strong>{name}</strong><small>{plural(tracks.length, { one: '# track', other: '# tracks' })}</small>
                </button>
              </CardContextMenu>;
            });
            return artist ? <ArtistGrid count={cards.length}>{cards}</ArtistGrid> : <div className="tsugi-library-card-grid">{cards}</div>;
          })() : <div className="tsugi-library-empty"><FiDisc aria-hidden/>
            <h3>{groups.size ? t({id:'No matching collections',message:'No matching collections'}) : t`No saved collections yet`}</h3>
            <p>{groups.size ? t`Try another search.` : t`Save tracks with album or artist information to browse them here.`}</p>
            {groups.size ?
              <button type="button" className="tsugi-library-inline-action" onClick={()=>{setFilter('');setSourceFilter('all');}}><Trans>Clear filters</Trans></button> :
              <button type="button" className="tsugi-library-inline-action" onClick={()=>choose('overview')}><Trans>Back to overview</Trans></button>}
          </div>}</>:<>
          {grouping&&<button type="button" className="tsugi-vault-quiet" onClick={()=>setGroup(null)}><Trans>Back to collections</Trans></button>}
          <div className="tsugi-library-detail-head">{cover(localView?allLocal:songsView?rows:visibleRecent?recent.map(e=>e.track):grouping?groups.get(group||'')||[]:current?.tracks||[],localView?<BrushFolder aria-hidden/>:<FiDisc aria-hidden/>, current?.coverTrack)}<div><p className="tsugi-vault-overline">{current?(current.collection?.type === 'album'?t`Album`:current.collection?.type === 'artist'?t`Artist`:t`Playlist`):localView?t`Local library`:visibleRecent?t`History`:t`Collection`}</p><h2>{localView?t`Local music`:songsView?t`Songs`:visibleRecent?t`Recently played`:grouping?group:current?.name||t`Saved tracks`}</h2>{current?.folder && <p className="tsugi-library-muted">{current.folder}</p>}
          {current?.description && <p className="whitespace-pre-wrap break-words">{current.description}</p>}<p>{plural(trackCount, { one: '# track', other: '# tracks' })}</p>
          <div className="tsugi-collection-actions">
            {localView && rows.length > 0 && <button type="button" className="tsugi-collection-primary" onClick={() => onPlayLocalCollection(rows)}><FiPlay aria-hidden/><Trans>Play all</Trans></button>}
            {localView && folder.supported && <button type="button" className="tsugi-read-action" onClick={onChooseFolder} disabled={folder.busy}><FiFolderPlus aria-hidden/><Trans>Choose folder</Trans></button>}
            {!localView && !visibleRecent && rows.length > 0 && onPlaySavedCollection &&
              <button type="button" className="tsugi-collection-primary" onClick={() => onPlaySavedCollection(rows)}><FiPlay aria-hidden/><Trans>Play all</Trans></button>}
            {(current || (!localView && !visibleRecent && rows.length > 0 && onPlaySavedCollection)) &&
              <div className="oto-library-detail-tools" role="group" aria-label={t`Collection actions`}>
                {!localView && !visibleRecent && rows.length > 0 && onPlaySavedCollection &&
                  <CollectionTool label={t`Shuffle`} onClick={() => {
                    const shuffled = [...rows];
                    for (let i = shuffled.length - 1; i > 0; i--) {
                      const j = Math.floor(Math.random() * (i + 1));
                      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
                    }
                    onPlaySavedCollection(shuffled);
                  }}><BrushShuffle aria-hidden/></CollectionTool>}
                {current && playing && <CollectionTool label={t`Add playing track`} onClick={addCurrent}><FiPlus aria-hidden/></CollectionTool>}
                {current && <>
                  <CollectionTool label={t`Export`} onClick={() => download()}><FiDownload aria-hidden/></CollectionTool>
                  {playlistFolderReady && current.tracks.some(track => !track.sourceId && track.id.startsWith('folder:')) &&
                    <CollectionTool label={t`Export relative M3U8`} onClick={() => download(current,true)}><FiList aria-hidden/></CollectionTool>}
                  <CollectionTool label={current.collection ? t`Remove saved collection` : t`Delete playlist`}
                    aria-expanded={confirmDelete} aria-controls={confirmDelete ? removeConfirmationId : undefined}
                    onClick={() => setConfirmDelete(value => !value)}><FiTrash2 aria-hidden/></CollectionTool>
                </>}
              </div>}
            {canEditCurrent && current && <button type="button" className="tsugi-read-action" onClick={() => setEditingPlaylist(current)}><Trans>Edit playlist details</Trans></button>}
            {canEditCurrent && current && rows.length > 0 && <button type="button" className="tsugi-read-action" onClick={() => {
              const occurrences = rows.flatMap((track, at) => rowPositions[at] === undefined ? [] : [{ track, position: rowPositions[at] }]);
              if (occurrences.length) setSelectingPlaylist({ list: current, rows: occurrences });
            }}><Trans>Select tracks</Trans></button>}
          </div>
          {confirmDelete && current && <div id={removeConfirmationId} className="tsugi-collection-actions">
            <span>{current.collection ? t`Remove this saved collection?` : t`Remove this playlist?`}</span>
            <button type="button" className="tsugi-read-action" onClick={() => removePlaylist()}><Trans>Confirm deletion</Trans></button>
            <button type="button" className="tsugi-read-action" onClick={() => setConfirmDelete(false)}><Trans>Cancel</Trans></button>
          </div>}</div></div>
          {!localLibraryEmpty && <div className="tsugi-collection-filter"><select data-music-nav-key="library-sort" aria-label={t`Sort tracks`} className="tsugi-read-input" value={sort} onChange={event=>setSort(event.target.value as typeof sort)}><option value="original"><Trans>Original order</Trans></option><option value="title"><Trans>Title</Trans></option><option value="artist"><Trans>Artist</Trans></option></select></div>}
          {(visibleRecent?recentRows.length:rows.length)>0?<div className="oto-library-track-table"><div className="tsugi-collection-columns tsugi-hub-columns"><span>#</span><span><Trans>Title</Trans></span><span><Trans>Album</Trans></span><span><Trans>Source</Trans></span><span><Trans>Time</Trans></span><span/></div><ol className="tsugi-collection-tracks">{visibleRecent?recentRows.map((entry,index)=>trackRow({...entry.track,sourceId:entry.sourceId},entry.sourceId+':'+entry.track.id,()=>onPlayRecent(entry),undefined,false,index)):rows.map((track,index)=>{
            const original = rowPositions[index], listId = current?.id;
            const canReorder = !!listId && !current?.collection && sort === 'original' && !filter.trim() && sourceFilter === 'all';
            const moveEarlier = canReorder && listId && original !== undefined && original > 0
              ? () => movePlaylistTrack(listId, original, track, -1) : undefined;
            const moveLater = canReorder && listId && original !== undefined && original < (current?.tracks.length ?? 0) - 1
              ? () => movePlaylistTrack(listId, original, track, 1) : undefined;
            return trackRow(track,(track.sourceId||LOCAL_QUEUE_SOURCE)+':'+track.id+':'+(original ?? index),
              ()=>isLocalTrack(track)?onPlayLocal(track):onPlay(track),
              listId && original !== undefined ? () => removeTrack(listId, original, track) : undefined,
              localView && folder.busy && folderTracks.some(item=>item.id===track.id), index, moveEarlier, moveLater);
          })}</ol></div>:<div className="tsugi-library-empty"><FiDisc aria-hidden/><h3>{filter.trim()?t`No matching tracks`:localView?t`Add your music`:visibleRecent?t`No recent tracks`:t`This playlist is empty`}</h3><p>{filter.trim()?t`Try another search.`:localView?t`Open files or choose a music folder. Your files stay on your device.`:t`Save tracks from search to build your collection.`}</p>{localView&&!filter.trim()&&<button type="button" className="tsugi-collection-primary tsugi-file-action" onClick={()=>localInputRef.current?.click()}><FiFolderPlus aria-hidden/><Trans>Open files</Trans></button>}</div>}
        </>}
      </div>
      <aside className="tsugi-dashboard-right tsugi-hub-inspector tsugi-library-inspector">
        <section className="tsugi-dashboard-panel">
          <header className="tsugi-library-utility-head"><h3><Trans>Collection details</Trans></h3></header>
          <dl className="tsugi-hub-details">
            <div><dt><Trans>Collection</Trans></dt><dd>{current?.name||group||(localView?t`Local music`:songsView?t`Songs`:visibleRecent?t`Recently played`:t`Library`)}</dd></div>
            <div><dt><Trans>Tracks</Trans></dt><dd>{overview?allLocal.length+saved.length:visibleRecent?recentRows.length:rows.length}</dd></div>
            <div><dt><Trans>Duration</Trans></dt><dd>{rows.length&&rows.every(track=>typeof track.duration==='number')?Math.round(rows.reduce((sum,track)=>sum+(track.duration||0),0)/60)+' min':'—'}</dd></div>
          </dl>
        </section>
        <section className="tsugi-dashboard-panel">
          <header className="tsugi-library-utility-head">
            <h3><Trans>Your music sources</Trans></h3>
            {onManageSources&&<button type="button" className="tsugi-library-inline-action" onClick={onManageSources}><BrushPlug aria-hidden/><Trans>Manage music sources</Trans></button>}
          </header>
          <div className="tsugi-dashboard-service"><span><Trans>Local files</Trans></span><small>{allLocal.length} <Trans>tracks</Trans></small></div>
          {sources.map(source=><div className="tsugi-dashboard-service" key={source.id}><span>{source.name}</span><small><Trans>Configured</Trans></small></div>)}
          {(onDiscover||onSearch)&&<div className="oto-library-links">
            {onDiscover&&<button type="button" className="tsugi-library-inline-action" onClick={onDiscover}><BrushCompass aria-hidden/><Trans>Explore music</Trans></button>}
            {onSearch&&<button type="button" className="tsugi-library-inline-action" onClick={onSearch}><FiSearch aria-hidden/><Trans>Search sources</Trans></button>}
          </div>}
        </section>
      </aside>
    </div>
    <dialog ref={importDialog} className="tsugi-global-settings" aria-label={t`Import playlist`}>
      <header><h2><Trans>Import playlist</Trans></h2></header>
      <p className="text-sm text-[--tsugi-muted]"><Trans>Import TSUGI JSON, M3U/M3U8, Spotify Playlist JSON or playlist CSV and converted JSON. TSUGI never opens addresses from a playlist.</Trans></p>
      {playlistFolderReady && <label className="mt-3 flex items-start gap-3 text-sm">
        <input type="checkbox" checked={matchFolderPlaylist} onChange={event => setMatchFolderPlaylist(event.target.checked)} />
        <span><Trans>Match M3U/M3U8 paths relative to my remembered music folder</Trans></span>
      </label>}
      <input ref={inputRef} type="file" className="sr-only" accept=".json,.csv,.m3u,.m3u8,application/json,text/csv,audio/x-mpegurl" aria-label={t`Import playlist`} onChange={event=>{if(event.target.files?.length)importDialog.current?.close();void importFile(event);}}/>
      <div className="tsugi-collection-actions">
        <button type="button" className="tsugi-read-action" onClick={()=>importDialog.current?.close()}><Trans>Cancel</Trans></button>
        <button type="button" className="tsugi-collection-primary tsugi-file-action" disabled={busy} onClick={()=>inputRef.current?.click()}><FiFilePlus aria-hidden/><Trans>Choose playlist file</Trans></button>
      </div>
    </dialog>
    <dialog ref={removalDialog} className="tsugi-global-settings" aria-label={t`Remove saved audio copy`} onCancel={event=>{event.preventDefault();if(!busy)setRemoveAudio(null);}}>
      {removeAudio&&<><header><h2><Trans>Remove saved audio copy?</Trans></h2></header>
        <p className="break-words">{removeAudio.title}</p><p><Trans>This removes only Music's saved copy. The original Vault download stays in place.</Trans></p>
        {removeError&&<p role="alert"><Trans>Could not remove the saved copy. Try again.</Trans></p>}
        <div className="tsugi-collection-actions"><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setRemoveAudio(null)}><Trans>Cancel</Trans></button>
        <button type="button" className="tsugi-read-action" disabled={busy||activeTrackId===removeAudio.id} onClick={()=>void confirmRemoveAudio()}><Trans>Remove copy</Trans></button></div></>}
    </dialog>
  </section>;
}
