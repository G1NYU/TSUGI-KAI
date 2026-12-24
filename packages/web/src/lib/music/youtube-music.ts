/* eslint-disable lingui/no-unlocalized-strings -- provider protocol and remote metadata */
import { safeHttpsUrl, type EclipseCatalogDefinition, type EclipseCatalogItem, type EclipseDetail, type EclipseSearchResults, type EclipseTrack, type MusicCatalogueLink, type MusicCatalogueLinks, type MusicReleaseKind, type MusicDiscographySection } from './eclipse';
import type { MusicProvider, MusicPageSession, MusicReleasePageSession } from './providers';
import type { YouTubeMetadataCache } from './youtube-metadata-cache';

type ObjectValue = Record<string, unknown>;
type Operation = 'search' | 'search-by' | 'browse' | 'audio' | 'home' | 'session' | 'quality' | 'vault-auth' | 'vpl-load' | 'radio' | 'artist-rd' | 'album-rd' | 'mood-list' | 'mood-page' | 'cache' | 'page-open' | 'page-next' | 'page-stop' | 'lyrics';
export const YOUTUBE_SEARCH_FILTERS = ['all','songs','videos','albums','artists','playlists'] as const;
export type YouTubeSearchFilter = typeof YOUTUBE_SEARCH_FILTERS[number];
export type YouTubeMusicRequest = (operation: Operation, value: string, signal?: AbortSignal) => Promise<unknown>;

const obj = (value: unknown): ObjectValue =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
const arr = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const str = (value: unknown): string => typeof value === 'string' ? value : '';
const videoId = (id: string): boolean => /^[\w-]{11}$/.test(id);
/** Windows owns extraction in the native audio worker. Construct only the
 * canonical public watch target, never a guessed CDN or cached signed URL. */
export function nativeYouTubeTarget(id: string): string {
  if (!videoId(id)) throw new Error('Invalid YouTube Music track.');
  return 'https://www.youtube.com/watch?v=' + id;
}
/** Only predict a deterministic next item. Never prefetch shuffle or repeat-one. */
export function nextNativeYouTubeTarget(queue: readonly { id: string; queueSourceId?: string }[], index: number, shuffle: boolean, repeat: 'off' | 'all' | 'one', sourceId?: string): string | null {
  if (shuffle || repeat === 'one' || index < 0 || index >= queue.length || queue.length < 2) return null;
  const next = queue[index + 1] ?? (repeat === 'all' ? queue[0] : undefined);
  return next && (!sourceId || (queue[index]?.queueSourceId === sourceId && next.queueSourceId === sourceId)) && next.id !== queue[index]?.id && videoId(next.id) ? nativeYouTubeTarget(next.id) : null;
}
export type NativeCrossfadeSeconds = 0 | 3 | 5 | 8;
export function nativeCrossfadeSeconds(value: number): NativeCrossfadeSeconds {
  return value === 3 || value === 5 || value === 8 ? value : 0;
}
/** Only the immediate distinct same-source queue entry is eligible. No
 * repeat wrap, shuffle, repeat-one or provider/radio prediction. */
export function nativeCrossfadeIndex(queue: readonly { id: string; queueSourceId?: string }[],
  index: number, shuffle: boolean, repeat: 'off' | 'all' | 'one', sourceId: string, trackId: string): number {
  const current = queue[index], next = queue[index + 1];
  if (!Number.isInteger(index) || index < 0 || shuffle || repeat === 'one' || !sourceId
    || current?.queueSourceId !== sourceId || current.id !== trackId || !videoId(current.id)
    || next?.queueSourceId !== sourceId || next.id === current.id || !videoId(next.id)) return -1;
  return index + 1;
}
export type NativeCrossfadeIntent = { request: string; url: string | null; seconds: NativeCrossfadeSeconds; epoch: number };
/** A delayed native event can only consume its currently armed intent once. */
export function matchesNativeCrossfadeOffer(intent: NativeCrossfadeIntent | null,
  offer: { request: string; url: string; seconds: number; epoch: number }): boolean {
  return !!intent && intent.seconds !== 0 && intent.epoch !== 0
    && intent.request === offer.request && intent.url === offer.url
    && intent.seconds === offer.seconds && intent.epoch === offer.epoch;
}
/** Unlike crossfade, the native transition already happened; reject an old offer. */
export function matchesNativeGaplessTransition(intent: (NativeCrossfadeIntent & { gaplessEpoch: number }) | null,
  offer: { request: string; epoch: number }, url: string | null): boolean {
  return !!url && !!intent && intent.request === offer.request && intent.url === url &&
    intent.gaplessEpoch !== 0 && intent.gaplessEpoch === offer.epoch;
}
/** Prepare the deterministic next item early for ordinary songs, not only
 * in their final minute. Keep the intent inside the native ten-minute TTL;
 * the worker still waits for verified foreground audio before transferring. */
export function shouldPrefetchNativeTrack(position: number, duration: number, paused = false): boolean {
  return !paused && Number.isFinite(position) && Number.isFinite(duration) && duration > 0
    && position >= 2 && position <= duration && duration - position <= 540;
}
const browseId = (id: string): boolean => /^(?:MPRE|UC|VL|MPLA|OLAK5uy_)[\w-]{1,175}$/.test(id);

function nodes(root: unknown, key: string, limit = 500): ObjectValue[] {
  const result: ObjectValue[] = [];
  let visited = 0;
  function walk(value: unknown, depth: number) {
    if (depth > 48 || ++visited > 30000 || result.length >= limit) return;
    if (Array.isArray(value)) {
      for (const child of value) walk(child, depth + 1);
    } else {
      const node = obj(value);
      if (node[key] && typeof node[key] === 'object') {
        result.push(obj(node[key]));
        return;
      }
      for (const child of Object.values(node)) walk(child, depth + 1);
    }
  }
  walk(root, 0);
  return result;
}

function runs(value: unknown): ObjectValue[] {
  return arr(obj(value).runs).map(obj);
}
function text(value: unknown): string {
  return runs(value).map(run => str(run.text)).join('').trim();
}
function columns(row: ObjectValue): ObjectValue[][] {
  return arr(row.flexColumns).map(col => runs(obj(obj(col).musicResponsiveListItemFlexColumnRenderer).text));
}
function endpoint(run: ObjectValue): ObjectValue {
  return obj(obj(run.navigationEndpoint).browseEndpoint);
}
function kind(id: string): EclipseCatalogItem['type'] | null {
  if (!browseId(id)) return null;
  if (id.startsWith('MPRE')) return 'album';
  if (id.startsWith('UC')) return 'artist';
  return 'playlist';
}
/** Retain only typed browse references from the item's own byline. */
function catalogueLinks(runs: ObjectValue[]): MusicCatalogueLinks {
  const artists = new Map<string, MusicCatalogueLink<'artist'>>();
  const albums = new Map<string, MusicCatalogueLink<'album'>>();
  for (const run of runs.slice(0, 100)) {
    const id = str(endpoint(run).browseId), title = str(run.text).trim();
    if (!title || title.length > 512 || /[\x00-\x1f\x7f]/.test(title)) continue;
    const type = kind(id);
    if (type === 'artist' && artists.size < 16 && !artists.has(id))
      artists.set(id, {provider:'youtube-music', kind:'artist', id, title});
    if (type === 'album' && !albums.has(id))
      albums.set(id, {provider:'youtube-music', kind:'album', id, title});
  }
  return {
    ...(artists.size ? {artistLinks:[...artists.values()]} : {}),
    // Multiple conflicting albums do not establish an unambiguous target.
    ...(albums.size === 1 ? {albumLink:[...albums.values()][0]} : {}),
  };
}
function thumbnail(row: ObjectValue): string | undefined {
  const candidates = nodes(row.thumbnail ?? row.thumbnailRenderer, 'musicThumbnailRenderer', 1);
  const items = arr(obj(candidates[0]?.thumbnail).thumbnails);
  // Some renderer responses are not sorted by size. Choose the largest
  // declared thumbnail, using provider order only when dimensions are absent.
  return items.map((item, index) => {
    const entry = obj(item);
    const width = Number(entry.width);
    const height = Number(entry.height);
    return { url: safeHttpsUrl(entry.url), area: Number.isFinite(width * height) && width > 0 && height > 0 ? width * height : 0, index };
  }).filter(item => item.url).sort((a, b) => b.area - a.area || b.index - a.index)[0]?.url;
}
function duration(row: ObjectValue, subtitle: ObjectValue[]): number | undefined {
  const fixed = arr(row.fixedColumns).map(col => text(obj(obj(col).musicResponsiveListItemFixedColumnRenderer).text));
  const values = [...fixed, ...subtitle.map(run => str(run.text))];
  const value = values.find(value => /^\d{1,2}:\d{2}(?::\d{2})?$/.test(value.trim()));
  return value?.split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

function releaseFacts(runs: ObjectValue[]): {year?:string; releaseKind?:MusicReleaseKind} {
  const values = runs.filter(run=>!str(endpoint(run).browseId))
    .flatMap(run=>str(run.text).split(/[•·]/)).map(value=>value.trim().toLowerCase());
  const year = values.find(value=>/^(?:18|19|20|21)\d{2}$/.test(value));
  const types = values.filter((value):value is MusicReleaseKind =>
    value==='album'||value==='single'||value==='ep'||value==='compilation'||value==='live');
  const unique = [...new Set(types)];
  return {...(year ? {year}:{}), ...(unique.length===1 ? {releaseKind:unique[0]}:{})};
}
function decodeRow(row: ObjectValue): { track?: EclipseTrack; item?: EclipseCatalogItem } {
  const cols = columns(row);
  const titleRuns = cols[0] ?? runs(row.title);
  const title = titleRuns.map(run => str(run.text)).join('').trim();
  if (!title) return {};
  const subtitle = cols[1] ?? runs(row.subtitle);
  const metadataRuns = cols.length > 1 ? cols.slice(1).flat() : subtitle;
  const artworkURL = thumbnail(row);
  const links = catalogueLinks(metadataRuns);
  const navigation = obj(row.navigationEndpoint);
  const directBrowse = str(obj(navigation.browseEndpoint).browseId) ||
    str(endpoint(titleRuns[0] ?? {}).browseId);
  const type = kind(directBrowse);
  const names = metadataRuns.filter(run => kind(str(endpoint(run).browseId)) === 'artist')
    .map(run => str(run.text).trim()).filter(Boolean);
  const fallback = subtitle.map(run => str(run.text)).join('').split(/[•·]/)
    .map(part => part.trim()).find(part =>
      part && !/^(song|video|album|artist|playlist|single|ep)$/i.test(part) &&
      !/^\d{1,2}:\d{2}(?::\d{2})?$/.test(part) && !/^(?:18|19|20|21)\d{2}$/.test(part));
  const artist = [...new Set(names)].join(', ') || fallback || '';
  if (type) return { item: { id: directBrowse, type, title, artist: type === 'artist' ? undefined : artist || undefined, artworkURL, ...links,
    ...(type === 'album' ? releaseFacts(metadataRuns) : {}) } };
  const id = str(obj(row.playlistItemData).videoId) || str(obj(navigation.watchEndpoint).videoId) ||
    str(obj(obj(titleRuns[0]?.navigationEndpoint).watchEndpoint).videoId);
  if (!videoId(id)) return {};
  const label = metadataRuns.flatMap(run => str(run.text).split(/[•·]/)).map(part => part.trim().toLowerCase());
  const watch = obj(navigation.watchEndpoint ?? obj(titleRuns[0]?.navigationEndpoint).watchEndpoint);
  const videoType = obj(obj(watch.watchEndpointMusicSupportedConfigs).watchEndpointMusicConfig).musicVideoType;
  const recordingType = label.includes('video') || videoType === 'MUSIC_VIDEO_TYPE_OMV' ? 'video'
    : label.includes('song') || videoType === 'MUSIC_VIDEO_TYPE_ATV' ? 'song' : undefined;
  return { track: { id, title, artist, artworkURL, ...links, album: links.albumLink?.title, duration: duration(row, metadataRuns),
    ...(recordingType ? { recordingType } : {}) } };
}

/** Only item-level endpoints determine identity. Do not select unrelated menu IDs. */
export function parseYouTubeMusicResults(root: unknown, includeCards = true): EclipseSearchResults {
  const result: EclipseSearchResults = { tracks: [], albums: [], artists: [], playlists: [] };
  const seen = new Set<string>();
  const rows = [...nodes(root, 'musicResponsiveListItemRenderer'), ...nodes(root, 'musicTwoRowItemRenderer'),
    ...(includeCards ? nodes(root, 'musicCardShelfRenderer') : [])];
  for (const row of rows) {
    const { track, item } = decodeRow(row);
    const id = track ? 'track:' + track.id : item ? item.type + ':' + item.id : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (track) result.tracks.push(track);
    else if (item?.type === 'album') result.albums.push(item);
    else if (item?.type === 'artist') result.artists.push(item);
    else if (item?.type === 'playlist') result.playlists.push(item);
  }
  return result;
}

// A top result must be the one direct provider-promoted card, not an
// unrelated card nested inside a menu, recommendation or continuation.
function explicitSearchTop(root: unknown): {track?: EclipseTrack; item?: EclipseCatalogItem} {
  const contents = obj(obj(root).contents);
  const tabs = arr(obj(contents.tabbedSearchResultsRenderer).tabs);
  const list = obj(obj(obj(tabs[0]).tabRenderer).content ?? contents);
  const sections = arr(obj(list.sectionListRenderer).contents);
  const cards = sections.map(section => obj(obj(section).musicCardShelfRenderer))
    .filter(card => Object.keys(card).length > 0);
  if (cards.length !== 1) return {};
  const card = cards[0];
  const titleEndpoint = obj(runs(card.title)[0]?.navigationEndpoint);
  const tap = obj(card.onTap);
  const identity = (ep: ObjectValue) => {
    const video = str(obj(ep.watchEndpoint).videoId), browse = str(obj(ep.browseEndpoint).browseId);
    if (video && browse) return '';
    return videoId(video) ? 'track:' + video : kind(browse) ? kind(browse) + ':' + browse : '';
  };
  const declared = [tap, titleEndpoint].filter(ep => Object.keys(ep).length > 0);
  const keys = declared.map(identity);
  if (!keys.length || keys.some(key => !key || key !== keys[0])) return {};
  const row = decodeRow({...card, navigationEndpoint: declared[0]});
  const found = row.track ? 'track:' + row.track.id : row.item ? row.item.type + ':' + row.item.id : '';
  return found === keys[0] ? row : {};
}

export function parseYouTubeMusicSearch(root: unknown, filter: YouTubeSearchFilter = 'all'): EclipseSearchResults {
  // Cards need explicit search-level identity validation. Ordinary rows are
  // decoded separately so a conflicting/nested card cannot become a track.
  const result = parseYouTubeMusicResults(root, false);
  if (filter !== 'all') {
    const selected: EclipseSearchResults = {tracks:[], albums:[], artists:[], playlists:[]};
    if (filter === 'songs' || filter === 'videos') {
      const recordingType = filter === 'songs' ? 'song' : 'video';
      // The provider-side filter supplies the category for unlabeled rows;
      // explicitly contradictory rows must not be relabeled.
      selected.tracks = result.tracks.filter(track => !track.recordingType || track.recordingType === recordingType)
        .map(track => ({...track, recordingType}));
    } else if (filter === 'albums' || filter === 'artists' || filter === 'playlists') {
      selected[filter] = result[filter];
    }
    return selected;
  }
  const {track, item} = explicitSearchTop(root);
  if (track) {
    const previous = result.tracks.find(row => row.id === track.id);
    // Retain richer metadata from a matching item row, not a different ID.
    result.tracks = [{
      ...track, artist: previous?.artist || track.artist, artworkURL: previous?.artworkURL ?? track.artworkURL,
      album: previous?.album ?? track.album, duration: previous?.duration ?? track.duration,
      ...(previous?.artistLinks?.length ? {artistLinks:previous.artistLinks} : {}),
      ...(previous?.albumLink ? {albumLink:previous.albumLink} : {}),
      // Never downgrade an explicitly identified video to a song on conflict.
      recordingType: track.recordingType === 'video' || previous?.recordingType === 'video'
        ? 'video' : track.recordingType ?? previous?.recordingType,
    }, ...result.tracks.filter(row => row.id !== track.id)];
    result.topResult = {type:'track',id:track.id};
  } else if (item && item.type !== 'track') {
    const group = item.type === 'album' ? 'albums' : item.type === 'artist' ? 'artists' : 'playlists';
    const previous = result[group].find(row => row.id === item.id);
    result[group] = [{...item, artist: previous?.artist || item.artist, artworkURL: previous?.artworkURL ?? item.artworkURL},
      ...result[group].filter(row => row.id !== item.id)];
    result.topResult = {type:item.type,id:item.id};
  }
  return result;
}

/** Only the provider's actual watch queue and its primary rows are radio
 * candidates. Ignore alternate versions, menus, lyrics and related-tab data. */
export function parseYouTubeMusicRadio(root: unknown, limit = 30): EclipseTrack[] {
  return parseRadioRows(primaryRadioRows(root), limit);
}

function primaryRadioRows(root: unknown): unknown[] {
  const next = obj(obj(obj(root).contents).singleColumnMusicWatchNextResultsRenderer);
  const tabs = arr(obj(obj(next.tabbedRenderer).watchNextTabbedResultsRenderer).tabs);
  const panels = tabs.map(tab => {
    const content = obj(obj(obj(tab).tabRenderer).content);
    return obj(obj(obj(content.musicQueueRenderer).content).playlistPanelRenderer);
  }).filter(panel => Array.isArray(panel.contents));
  if (panels.length !== 1) return [];
  return arr(panels[0].contents);
}

/** Follow only the selected recording's own album link. Queue neighbours,
 * secondary video versions and recommendation shelves do not establish identity. */
export async function recordingAlbumCover(request: YouTubeMusicRequest, id: string, signal: AbortSignal): Promise<string | undefined> {
  if (!videoId(id)) return;
  const queue = await request('radio', id, signal);
  const albumIds = new Set<string>();
  for (const raw of primaryRadioRows(queue).slice(0, 500)) {
    const node = obj(raw);
    const wrapped = obj(obj(node.playlistPanelVideoWrapperRenderer).primaryRenderer);
    const row = obj(node.playlistPanelVideoRenderer ?? wrapped.playlistPanelVideoRenderer);
    const watchId = obj(obj(row.navigationEndpoint).watchEndpoint).videoId;
    if (row.videoId !== id || (watchId != null && watchId !== id)) continue;
    for (const run of runs(row.longBylineText)) {
      const albumId = str(endpoint(run).browseId);
      if (kind(albumId) === 'album') albumIds.add(albumId);
    }
  }
  if (albumIds.size !== 1 || signal.aborted) return;
  const album = obj(await request('browse', [...albumIds][0], signal));
  const header = obj(album.header);
  const contents = obj(album.contents);
  const layout = obj(contents.twoColumnBrowseResultsRenderer ?? contents.singleColumnBrowseResultsRenderer);
  const tab = obj(obj(arr(layout.tabs)[0]).tabRenderer);
  const sections = arr(obj(obj(tab.content).sectionListRenderer).contents);
  const headers = [header.musicDetailHeaderRenderer, header.musicResponsiveHeaderRenderer,
    ...sections.map(section => obj(section).musicResponsiveHeaderRenderer)].filter(Boolean);
  if (headers.length !== 1) return;
  const albumHeader = obj(headers[0]);
  const cropped = obj(obj(albumHeader.thumbnail).croppedSquareThumbnailRenderer);
  return thumbnail(albumHeader) ?? thumbnail({ thumbnail: { musicThumbnailRenderer: cropped } });
}

function parseRadioRows(rows: unknown, limit: number): EclipseTrack[] {
  const tracks: EclipseTrack[] = [];
  const seen = new Set<string>();
  for (const raw of arr(rows).slice(0, 500)) {
    const node = obj(raw);
    const wrapped = obj(obj(node.playlistPanelVideoWrapperRenderer).primaryRenderer);
    const row = obj(node.playlistPanelVideoRenderer ?? wrapped.playlistPanelVideoRenderer);
    const id = str(row.videoId), title = text(row.title);
    const watch = obj(obj(row.navigationEndpoint).watchEndpoint);
    if (!videoId(id) || !title || title.length > 512 || row.unplayableText != null || row.isPlayable === false ||
      (watch.videoId != null && watch.videoId !== id) || seen.has(id)) continue;
    const byline = runs(row.longBylineText ?? row.shortBylineText);
    const names = byline.filter(run => kind(str(endpoint(run).browseId)) === 'artist').map(run => str(run.text).trim()).filter(Boolean);
    const artist = [...new Set(names)].join(', ') || byline.map(run => str(run.text)).join('').split(/[•·]/)[0].trim();
    const album = byline.find(run => kind(str(endpoint(run).browseId)) === 'album');
    const artworkURL = thumbnail({thumbnail:{musicThumbnailRenderer:{thumbnail:row.thumbnail}}});
    const length = text(row.lengthText);
    const seconds = /^\d{1,2}:\d{2}(?::\d{2})?$/.test(length)
      ? length.split(':').reduce((total, part) => total * 60 + Number(part), 0) : undefined;
    const config = obj(obj(watch.watchEndpointMusicSupportedConfigs).watchEndpointMusicConfig);
    const recordingType = config.musicVideoType === 'MUSIC_VIDEO_TYPE_ATV' ? 'song' :
      config.musicVideoType === 'MUSIC_VIDEO_TYPE_OMV' ? 'video' : undefined;
    seen.add(id);
    tracks.push({ id, title, artist, artworkURL, ...catalogueLinks(byline), album: str(album?.text) || undefined, duration: seconds, recordingType });
    if (tracks.length >= limit) break;
  }
  return tracks;
}

type CollectionMetadata = Pick<EclipseDetail,'title'|'artist'|'artistLinks'|'artworkURL'|'description'|'year'|'releaseKind'|'audience'|
  'releaseSections'|'relatedArtists'|'featuredPlaylists'|'relatedReleases'|'otherVersions'|'songsPreview'|'songsCollection'|'artistRadioAvailable'|'albumRadioAvailable'|'albumDiscs'>;
type CollectionResult = EclipseSearchResults & { metadata?:Partial<CollectionMetadata>; ownedAlbumTracks?:boolean };
const emptyCollection = ():CollectionResult => ({tracks:[],albums:[],artists:[],playlists:[]});

function sectionContents(value:unknown):ObjectValue[] {
  return arr(obj(obj(value).sectionListRenderer).contents).map(obj).slice(0,100);
}
function browseSections(root:unknown) {
  const contents=obj(obj(root).contents);
  const two=obj(contents.twoColumnBrowseResultsRenderer);
  const layout=Object.keys(two).length?two:obj(contents.singleColumnBrowseResultsRenderer);
  const primary=sectionContents(obj(obj(arr(layout.tabs)[0]).tabRenderer).content);
  return {primary,secondary:sectionContents(two.secondaryContents),structured:Object.keys(layout).length>0};
}
function boundedText(value:unknown,limit:number):string|undefined {
  const label=text(value);
  return label && label.length<=limit && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(label) ? label : undefined;
}
function descriptionFrom(value:unknown):string|undefined {
  const node=obj(value);
  return boundedText(obj(node.musicDescriptionShelfRenderer).description ?? value,12000);
}
function readCarousel(section:ObjectValue) {
  const shelf=obj(section.musicCarouselShelfRenderer);
  const header=obj(obj(shelf.header).musicCarouselShelfBasicHeaderRenderer);
  return {title:boundedText(header.title,220)??'',shelf,header};
}
function directItems(rows:unknown,type:EclipseCatalogItem['type']):EclipseCatalogItem[] {
  const seen=new Set<string>();
  const items:EclipseCatalogItem[]=[];
  for(const raw of arr(rows).slice(0,500)){
    const row=obj(raw);
    const list=row.musicResponsiveListItemRenderer,tile=row.musicTwoRowItemRenderer;
    if((list==null)===(tile==null))continue;
    const {item}=decodeRow(obj(list??tile));
    if(item?.type!==type||seen.has(item.id))continue;
    seen.add(item.id);items.push(item);
  }
  return items;
}
function distinctItems(items:EclipseCatalogItem[]):EclipseCatalogItem[] {
  const seen=new Set<string>();
  return items.filter(item=>{if(seen.has(item.id))return false;seen.add(item.id);return true;}).slice(0,500);
}

/** Artist shelves are catalogue previews, not a flattened play queue.
 * Native WEB_REMIX requests English labels; unrecognized shelves are omitted,
 * rather than silently presenting recommendation albums as the discography. */
const DISCOGRAPHY_SECTIONS:readonly MusicDiscographySection[]=['albums','singles','eps','compilations','live'];
function discographySection(title:string):MusicDiscographySection|undefined {
  const name=title.trim().toLowerCase();
  if(name==='singles & eps')return 'singles';
  if(name==='live albums')return 'live';
  return DISCOGRAPHY_SECTIONS.find(section=>section===name);
}
function releaseSectionItems(rows:unknown,section:MusicDiscographySection):EclipseCatalogItem[] {
  return directItems(rows,'album').map(item=>{
    if(item.releaseKind)return item;
    const inferred:MusicReleaseKind|undefined=section==='albums'?'album':section==='eps'?'ep':
      section==='compilations'?'compilation':section==='live'?'live':undefined;
    return inferred?{...item,releaseKind:inferred}:item;
  });
}
function watchPlaylistId(endpoint: unknown, pattern: RegExp): string | undefined {
  const pointer = obj(endpoint);
  const ids = [str(obj(pointer.watchEndpoint).playlistId), str(obj(pointer.watchPlaylistEndpoint).playlistId)].filter(Boolean);
  return ids.length && pattern.test(ids[0]) && ids.every(id => id === ids[0]) ? ids[0] : undefined;
}

function hasAlbumRadio(header: ObjectValue): boolean {
  const buttons = arr(header.buttons);
  if (buttons.length > 16) return false;
  const plays = buttons.flatMap(value => obj(value).musicPlayButtonRenderer ? [obj(obj(value).musicPlayButtonRenderer)] : []);
  const menus = buttons.flatMap(value => obj(value).menuRenderer ? [obj(obj(value).menuRenderer)] : []);
  if (plays.length !== 1 || menus.length !== 1) return false;
  const items = arr(menus[0].items);
  if (items.length > 32) return false;
  const mix = items.map(value => obj(obj(value).menuNavigationItemRenderer)).filter(row => obj(row.icon).iconType === 'MIX');
  const album = watchPlaylistId(plays[0].playNavigationEndpoint, /^OLAK5uy_[\w-]{1,172}$/);
  if (!album || mix.length !== 1) return false;
  return watchPlaylistId(mix[0].navigationEndpoint, /^RDAMPLOLAK5uy_[\w-]{1,166}$/) === 'RDAMPL' + album;
}

function artistCollection(root:unknown,primary:ObjectValue[]):CollectionResult {
  const result=emptyCollection();
  const header=obj(obj(obj(root).header).musicImmersiveHeaderRenderer);
  const metadata:Partial<CollectionMetadata>={};
  const title=boundedText(header.title,512), audience=boundedText(header.monthlyListenerCount,120);
  if(title)metadata.title=title;
  if(audience)metadata.audience=audience;
  const radio = obj(obj(header.startRadioButton).buttonRenderer).navigationEndpoint;
  if (watchPlaylistId(radio, /^RDEM[\w-]{1,176}$/)) metadata.artistRadioAvailable = true;

  const artworkURL=thumbnail(header);
  if(artworkURL)metadata.artworkURL=artworkURL;
  const descriptionShelf=primary.map(section=>obj(section.musicDescriptionShelfRenderer))
    .find(section=>Object.keys(section).length>0);
  const description=descriptionFrom(descriptionShelf?.description??header.description);
  if(description)metadata.description=description;
  const releases:NonNullable<EclipseDetail['releaseSections']>=[];
  const related:EclipseCatalogItem[]=[],featured:EclipseCatalogItem[]=[];
  const songs=primary.map(section=>obj(section.musicShelfRenderer))
    .find(shelf=>/^(?:top songs|songs)$/i.test(text(shelf.title)));
  if(songs){
    result.tracks=parseCollectionRows(songs.contents);
    const songsId=str(endpoint(runs(songs.title)[0]??{}).browseId);
    if(kind(songsId)==='playlist'&&songsId.startsWith('VL'))metadata.songsCollection={id:songsId,type:'playlist',title:boundedText(songs.title,512)??'Top songs',artist:title};
    metadata.songsPreview=!!metadata.songsCollection||arr(songs.continuations).length>0;
  }
  for(const section of primary){
    const {title,shelf,header}=readCarousel(section);
    if(!title)continue;
    const releaseSection=discographySection(title);
    if(releaseSection){
      const items=releaseSectionItems(shelf.contents,releaseSection);
      // A carousel continuation alone is a preview, not necessarily a browse
      // endpoint. Only offer the native full-grid operation for a direct pointer.
      const direct=!!str(endpoint(runs(header.title)[0]??{}).browseId)||
        !!str(endpoint(obj(obj(header.moreContentButton).buttonRenderer)).browseId);
      if(items.length)releases.push({title,items,moreAvailable:!!header.moreContentButton||arr(shelf.continuations).length>0||direct,
        ...(direct?{section:releaseSection}:{})});
    }else if(/^(?:fans might also like|similar artists|related artists)$/i.test(title)){
      related.push(...directItems(shelf.contents,'artist'));
    }else if(/^featured on$/i.test(title)){
      featured.push(...directItems(shelf.contents,'playlist'));
    }
  }
  result.albums=distinctItems(releases.flatMap(section=>section.items));
  if(releases.length)metadata.releaseSections=releases;
  if(related.length)metadata.relatedArtists=distinctItems(related);
  if(featured.length)metadata.featuredPlaylists=distinctItems(featured);
  return {...result,metadata};
}

/** The album's owned song shelf is distinct from secondary recommendation
 * carousels. Do not mix the latter into playback or infer edition identity. */
function albumCollection(root:unknown,primary:ObjectValue[],secondary:ObjectValue[]):CollectionResult {
  const result=emptyCollection();
  const candidates=[obj(obj(root).header).musicDetailHeaderRenderer,...primary.map(section=>section.musicResponsiveHeaderRenderer)]
    .filter(candidate=>Object.keys(obj(candidate)).length>0);
  const header=candidates.length===1?obj(candidates[0]):{};
  const metadata:Partial<CollectionMetadata>={...releaseFacts(runs(header.subtitle))};
  if (hasAlbumRadio(header)) metadata.albumRadioAvailable = true;
  const title=boundedText(header.title,512);
  if(title)metadata.title=title;
  const credits=catalogueLinks([...runs(header.straplineTextOne),...runs(header.subtitle)]);
  if(credits.artistLinks?.length){
    metadata.artistLinks=credits.artistLinks;
    metadata.artist=credits.artistLinks.map(artist=>artist.title).join(', ');
  }
  const cropped=obj(obj(header.thumbnail).croppedSquareThumbnailRenderer);
  const artworkURL=thumbnail(header)??thumbnail({thumbnail:{musicThumbnailRenderer:cropped}});
  if(artworkURL)metadata.artworkURL=artworkURL;
  const description=descriptionFrom(header.description);
  if(description)metadata.description=description;
  const owned=(secondary.length?secondary:primary).flatMap(section=>{
    const shelf=section.musicShelfRenderer??section.musicPlaylistShelfRenderer;
    return Object.keys(obj(shelf)).length?[obj(shelf)]:[];
  });
  // A single owned shelf is the normal provider shape. More than one is
  // only trustworthy when every shelf explicitly identifies its disc.
  let ownedAlbumTracks = owned.length === 1;
  if (ownedAlbumTracks) result.tracks = parseCollectionRows(owned[0].contents, false);
  else if (owned.length > 1 && owned.length <= 20) {
    const discs = owned.map(shelf => ({
      number: Number(/^Disc ([1-9]\d?)$/i.exec(text(shelf.title).trim())?.[1]),
      tracks: parseCollectionRows(shelf.contents, false),
    })).sort((a, b) => a.number - b.number);
    if (discs.every((disc, at) => disc.number === at + 1 && disc.tracks.length > 0) &&
        discs.reduce((count, disc) => count + disc.tracks.length, 0) <= 500) {
      ownedAlbumTracks = true;
      metadata.albumDiscs = discs.map(disc => {
        const start = result.tracks.length;
        result.tracks.push(...disc.tracks);
        return { number: disc.number, start, count: disc.tracks.length };
      });
    }
  }
  const related:EclipseCatalogItem[]=[],versions:EclipseCatalogItem[]=[];
  for(const section of [...primary,...secondary]){
    const {title,shelf}=readCarousel(section);
    if(/^(?:other versions|other editions)$/i.test(title))versions.push(...directItems(shelf.contents,'album'));
    else if(/^(?:releases for you|related albums|recommended albums|more by .+)$/i.test(title))related.push(...directItems(shelf.contents,'album'));
  }
  if(related.length)metadata.relatedReleases=distinctItems(related);
  if(versions.length)metadata.otherVersions=distinctItems(versions);
  return {...result,metadata,ownedAlbumTracks};
}

function parseYouTubeMusicCollection(root: unknown, id: string): CollectionResult {
  const type=kind(id);
  const {primary,secondary,structured}=browseSections(root);
  if(type==='artist'&&structured)return artistCollection(root,primary);
  if(type==='album'&&structured)return albumCollection(root,primary,secondary);
  if(type!=='playlist')return parseYouTubeMusicResults(root);
  const shelves = nodes(obj(root).contents ?? root, 'musicPlaylistShelfRenderer', 2);
  // Retain legacy browse layouts that do not expose an owned shelf.
  if (!shelves.length) return parseYouTubeMusicResults(root);
  if (shelves.length !== 1) return emptyCollection();
  return { tracks: parseCollectionRows(shelves[0].contents), albums: [], artists: [], playlists: [] };
}

function parseCollectionRows(rows: unknown, deduplicate = true): EclipseTrack[] {
  const tracks: EclipseTrack[] = [];
  const seen = new Set<string>();
  for (const raw of arr(rows).slice(0, 500)) {
    const entry = obj(raw);
    const list = entry.musicResponsiveListItemRenderer;
    const tile = entry.musicTwoRowItemRenderer;
    if ((list == null) === (tile == null)) continue;
    const { track } = decodeRow(obj(list ?? tile));
    if (!track || (deduplicate && seen.has(track.id))) continue;
    seen.add(track.id);
    tracks.push(track);
  }
  return tracks;
}

export function parseYouTubeMusicDetail(root: unknown, item: EclipseCatalogItem): EclipseDetail {
  return detailFromResults(parseYouTubeMusicCollection(root, item.id), item);
}

function detailFromResults(result: CollectionResult, item: EclipseCatalogItem): EclipseDetail {
  const metadata=result.metadata;
  const title=metadata?.title??item.title;
  const artist=metadata?.artist??item.artist;
  const artworkURL=metadata?.artworkURL??item.artworkURL;
  const artistLinks=metadata?.artistLinks??item.artistLinks;
  const albumLink=result.ownedAlbumTracks&&item.type==='album'?{provider:'youtube-music' as const,kind:'album' as const,id:item.id,title}:undefined;
  return {
    ...metadata,id:item.id,title,artist,artworkURL,artistLinks,
    year:metadata?.year??item.year,releaseKind:metadata?.releaseKind??item.releaseKind,
    tracks: result.tracks.map(track => ({ ...track, artist: track.artist || artist || (item.type==='artist'?title:''),
      ...(albumLink?{albumLink,album:title}:{album:track.album??(item.type==='album'?title:undefined)}),
      artworkURL: track.artworkURL ?? artworkURL })),
    albums: item.type === 'artist' ? result.albums : [],
  };
}

type HomeShelf = { definition: EclipseCatalogDefinition; items: EclipseCatalogItem[] };

/** Home shelves keep provider titles and item identities, not invented chart ranks.
 * Mixed shelves retain their source title but are split by playable item type. */
export function parseYouTubeMusicHome(root: unknown): HomeShelf[] {
  const shelves: HomeShelf[] = [];
  const sections = [
    ...nodes(root, 'musicCarouselShelfRenderer', 30),
    ...nodes(root, 'musicShelfRenderer', 30),
  ];
  for (const [index, section] of sections.entries()) {
    const header = obj(obj(section.header).musicCarouselShelfBasicHeaderRenderer);
    const name = text(header.title) || text(section.title);
    if (!name) continue;
    const result = parseYouTubeMusicResults(section.contents);
    const tracks: EclipseCatalogItem[] = result.tracks.map(track => ({
      id: track.id, type: 'track', title: track.title, artist: track.artist,
      album: track.album, artworkURL: track.artworkURL,
      ...(track.artistLinks?.length ? {artistLinks:track.artistLinks} : {}),
      ...(track.albumLink ? {albumLink:track.albumLink} : {}),
      ...(track.recordingType ? { recordingType: track.recordingType } : {}),
      durationMs: track.duration === undefined ? undefined : track.duration * 1000,
    }));
    const groups: EclipseCatalogItem[][] = [tracks, result.albums, result.artists, result.playlists];
    for (const items of groups) {
      const type = items[0]?.type;
      if (!type) continue;
      shelves.push({ definition: { id: 'home:' + index + ':' + type, name, type }, items: items.slice(0, 30) });
      if (shelves.length >= 16) return shelves;
    }
  }
  return shelves;
}

const hasResults = (result: EclipseSearchResults) =>
  result.tracks.length + result.albums.length + result.artists.length + result.playlists.length > 0;

/** The scope is a per-open handle, not a provider token. Native code owns
 * the cursor, exact seed, response envelope and page-count bound. */
async function openNativePages<T>(
  request: YouTubeMusicRequest, kind: 'collection' | 'radio', seed: string,
  decodeFirst: (raw: unknown) => T, firstTracks: (value: T) => EclipseTrack[],
  decodeRows: (rows: unknown) => EclipseTrack[], limit: number, signal?: AbortSignal,
): Promise<MusicPageSession<T>> {
  if (signal?.aborted) throw new DOMException('', 'AbortError');
  // getRandomValues is available in the bundled desktop origin even where
  // randomUUID is restricted to secure contexts.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  const scope = [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
  const controller = new AbortController();
  let closed = false, more = false, busy = false;
  const close = () => {
    if (closed) return;
    closed = true;
    more = false;
    signal?.removeEventListener('abort', close);
    controller.abort();
    // Revocation is independent of the cancelled fetch, and never needs a
    // raw continuation token or a second provider request.
    void request('page-stop', scope).catch(() => {});
  };
  signal?.addEventListener('abort', close, { once: true });
  const seen = new Set<string>(kind === 'radio' ? [seed] : []);
  const collect = (tracks: EclipseTrack[]): EclipseTrack[] => {
    const result: EclipseTrack[] = [];
    for (const track of tracks) {
      if (seen.has(track.id) || !videoId(track.id) || !track.title.trim()) continue;
      if (seen.size >= limit + (kind === 'radio' ? 1 : 0)) break;
      seen.add(track.id);
      result.push(track);
    }
    return result;
  };
  try {
    const raw = obj(await request('page-open', [scope, kind, seed].join('\n'), controller.signal));
    if (closed || controller.signal.aborted) throw new DOMException('', 'AbortError');
    const first = decodeFirst(raw);
    const initial = collect(firstTracks(first));
    // The decoders' first-track lists already dedupe; radio additionally
    // excludes its seed. A session never shares these mutable arrays.
    const tracks = firstTracks(first);
    tracks.splice(0, tracks.length, ...initial);
    more = raw.more === true && seen.size < limit + (kind === 'radio' ? 1 : 0);
    if (!more) close();
    return {
      first,
      get more() { return more; },
      close,
      async next() {
        if (closed || !more) return { tracks: [], more: false };
        if (busy) throw new Error('YouTube Music page is already loading.');
        busy = true;
        try {
          const raw = obj(await request('page-next', scope, controller.signal));
          if (closed || controller.signal.aborted) throw new DOMException('', 'AbortError');
          const tracks = collect(decodeRows(raw.rows));
          more = raw.more === true && tracks.length > 0 && seen.size < limit + (kind === 'radio' ? 1 : 0);
          if (!more) close();
          return { tracks, more };
        } finally { busy = false; }
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}

/** Artist-release sessions use the same opaque native scope, but never send
 * provider browse parameters or continuation tokens through the webview. */
async function openNativeDiscography(request:YouTubeMusicRequest,artist:EclipseCatalogItem,section:MusicDiscographySection,
  signal?:AbortSignal):Promise<MusicReleasePageSession> {
  if(artist.type!=='artist'||kind(artist.id)!=='artist'||!DISCOGRAPHY_SECTIONS.includes(section))throw new Error('Invalid artist discography.');
  if(signal?.aborted)throw new DOMException('','AbortError');
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
  const scope=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  const controller=new AbortController();
  const seen=new Set<string>();
  const limit=1000;
  let closed=false,more=false,busy=false,limited=false;
  const close=()=>{
    if(closed)return;
    closed=true;more=false;
    signal?.removeEventListener('abort',close);
    controller.abort();
    void request('page-stop',scope).catch(()=>{});
  };
  signal?.addEventListener('abort',close,{once:true});
  const collect=(raw:unknown)=>{
    const data=obj(raw);
    const items:EclipseCatalogItem[]=[];
    for(const item of releaseSectionItems(data.rows,section)){
      if(seen.has(item.id)||!item.title.trim())continue;
      if(seen.size>=limit){limited=true;break;}
      seen.add(item.id);items.push(item);
    }
    limited ||= data.limited===true || (seen.size>=limit&&data.more===true);
    more=data.more===true&&!limited;
    return items;
  };
  try {
    const raw=await request('page-open',[scope,'discography-'+section,artist.id].join('\n'),controller.signal);
    if(closed||controller.signal.aborted)throw new DOMException('','AbortError');
    const first=collect(raw);
    if(!first.length)throw new Error('YouTube Music did not provide release entries.');
    if(!more)close();
    return {
      first,get more(){return more;},get limited(){return limited;},close,
      async next(){
        if(closed||!more)return {items:[],more:false,limited};
        if(busy)throw new Error('YouTube Music release page is already loading.');
        busy=true;
        try{
          const raw=await request('page-next',scope,controller.signal);
          if(closed||controller.signal.aborted)throw new DOMException('','AbortError');
          const items=collect(raw);
          if(!more)close();
          return {items,more,limited};
        }finally{busy=false;}
      },
    };
  }catch(error){close();throw error;}
}

export function youtubeMusicProvider(request: YouTubeMusicRequest, cache?: YouTubeMetadataCache, paging = false, discography = false): MusicProvider {
  // Native metadata always uses the anonymous public WEB_REMIX path. Cache
  // only the decoded result; session choice and audio are separate operations.
  const metadata = <T>(operation: 'search' | 'search-by' | 'browse' | 'home', value: string,
    decode: (raw: unknown) => T, usable: (result: T) => boolean, signal?: AbortSignal, refresh = false): Promise<T> =>
    cache
      ? cache.read(JSON.stringify([operation, value]), operation === 'search' || operation === 'search-by' ? 30_000 : 300_000,
        async inner => decode(await request(operation, value, inner)), usable, signal, refresh)
      : request(operation, value, signal).then(decode);
  // The discovery page calls catalogs() and then catalog() on this same
  // provider. Fetch once, rather than issuing parallel remote browse requests.
  let home: HomeShelf[] = [];
  return {
    kind: 'youtube-music',
    async search(query, signal, _partial, refresh, filter = 'all') {
      if (!YOUTUBE_SEARCH_FILTERS.includes(filter)) throw Error('Invalid YouTube Music search filter.');
      const term = query.trim().slice(0, 200);
      if (filter === 'all') return metadata('search', term, raw => parseYouTubeMusicSearch(raw), hasResults, signal, refresh);
      return metadata('search-by', filter + '\n' + term, raw => parseYouTubeMusicSearch(raw, filter), hasResults, signal, refresh);
    },
    async catalogs(signal, refresh) {
      home = await metadata('home', '', parseYouTubeMusicHome, shelves => shelves.length > 0, signal, refresh);
      return home.map(shelf => shelf.definition);
    },
    async catalog(definition, skip = 0) {
      if (skip > 0) return [];
      return home.find(shelf => shelf.definition.id === definition.id && shelf.definition.type === definition.type)?.items ?? [];
    },
    async detail(item, signal, refresh) {
      if (item.type === 'track' || kind(item.id)!==item.type) throw new Error('Invalid YouTube Music collection.');
      const result = await metadata('browse', item.id, raw => parseYouTubeMusicCollection(raw, item.id), result=>hasResults(result)||!!result.metadata?.title, signal, refresh);
      return detailFromResults(result, item);
    },
    async radio(track, signal) {
      if (!videoId(track.id)) throw new Error('Invalid YouTube Music radio seed.');
      return parseYouTubeMusicRadio(await request('radio', track.id, signal));
    },
    ...(paging ? {
      async openCollection(item: EclipseCatalogItem, signal?: AbortSignal) {
        if (item.type !== 'playlist' || kind(item.id) !== 'playlist') throw new Error('Invalid YouTube Music collection.');
        const detail = (tracks: EclipseTrack[]) => detailFromResults({tracks, albums:[], artists:[], playlists:[]}, item).tracks;
        return openNativePages(request, 'collection', item.id, raw => parseYouTubeMusicDetail(raw, item),
          value => value.tracks, rows => detail(parseCollectionRows(rows)), 1000, signal);
      },
      async openRadio(track: EclipseTrack, signal?: AbortSignal) {
        if (!videoId(track.id)) throw new Error('Invalid YouTube Music radio seed.');
        return openNativePages(request, 'radio', track.id, raw => parseYouTubeMusicRadio(raw, 120),
          value => value, rows => parseRadioRows(rows, 120), 120, signal);
      },
    } : {}),
    ...(discography?{openDiscography:(artist:EclipseCatalogItem,section:MusicDiscographySection,signal?:AbortSignal)=>openNativeDiscography(request,artist,section,signal)}:{}),
    async resolve(track, signal) {
      if (!videoId(track.id)) throw new Error('Invalid YouTube Music track.');
      const result = obj(await request('audio', track.id, signal));
      const url = safeHttpsUrl(result.url);
      const nativeTarget = url === 'https://www.youtube.com/watch?v=' + track.id;
      if (!url || (!nativeTarget && (!/(^|\.)googlevideo\.com$/.test(new URL(url).hostname) || new URL(url).port))) {
        throw new Error('YouTube Music did not provide a playable audio stream.');
      }
      return { url, format: str(result.format), quality: str(result.quality) };
    },
  };
}
