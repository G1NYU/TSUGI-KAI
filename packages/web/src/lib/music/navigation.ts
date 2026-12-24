import type { EclipseCatalogItem, EclipseSearchResults, EclipseTrack, MusicDiscographySection, MusicReleaseKind } from './eclipse';
import type { YouTubeSearchFilter } from './youtube-music';

export type MusicTab = 'discover' | 'anime-music' | 'listen' | 'ink' | 'search' | 'library';
export type MusicRoute = {
  tab: MusicTab;
  libraryView: string;
  collection: EclipseCatalogItem | null;
  metadata: boolean;
  /** Explicit owner for links opened from a different playing/queued source. */
  collectionSourceId?: string;
  collectionFocus?: 'discography';
  /** Identity of the submitted search, not its editable draft. */
  searchKey?: string;
};
export type MusicLibraryVisit = {
  filter: string;
  sourceFilter: string;
  sort: 'original' | 'title' | 'artist';
  group: string | null;
};

export type MusicSearchVisit = {
  /** Catalogue owner of the saved result snapshot. */
  sourceId?: string;
  query: string;
  searchedQuery: string;
  filter: YouTubeSearchFilter;
  tracks: EclipseTrack[];
  collections: EclipseCatalogItem[];
  topResult: EclipseSearchResults['topResult'];
  error: string;
  searching: boolean;
};

export type MusicReleaseFilter = 'all' | MusicReleaseKind;
export type MusicReleasePages = Partial<Record<MusicDiscographySection, {
  items: EclipseCatalogItem[]; more: boolean; limited: boolean; loading: boolean; error: boolean;
}>>;
export type MusicPlaylistVisit = { tracks: EclipseTrack[]; pages: number; more: boolean };

/** Ordered occurrences, not sets: repeats are legitimate playlist entries. */
export function isSamePlaylistPrefix(prefix: readonly EclipseTrack[], full: readonly EclipseTrack[]): boolean {
  return prefix.length <= full.length && prefix.every((track, at) => track.id === full[at].id &&
    track.title === full[at].title && track.artist === full[at].artist && track.recordingType === full[at].recordingType);
}

export type MusicCollectionVisit = {
  item: EclipseCatalogItem; scroll: number; filter: string; showAll: boolean; releaseFilter: MusicReleaseFilter;
  releasePages?: MusicReleasePages; playlist?: MusicPlaylistVisit; disc?: number; focusKey?: string;
};
export type MusicCollectionHistory = { visits: MusicCollectionVisit[]; cursor: number };
export type MusicCollectionSnapshot = MusicCollectionHistory & {
  sourceId: string; rootId: string; rootType: EclipseCatalogItem['type']; metadata: boolean;
};

export type MusicVisit = {
  route: MusicRoute;
  scroll: number;
  opener?: HTMLElement | null;
  openerKey?: string;
  library?: MusicLibraryVisit;
  search?: MusicSearchVisit;
  collection?: MusicCollectionSnapshot;
};
export type MusicNavigation = { visits: MusicVisit[]; cursor: number };
const MAX_VISITS = 32;

export function initialMusicNavigation(route: MusicRoute = {tab:'discover',libraryView:'overview',collection:null,metadata:false}): MusicNavigation {
  return {visits:[{route,scroll:0}],cursor:0};
}

function sameRoute(a: MusicRoute, b: MusicRoute): boolean {
  return a.tab === b.tab && a.libraryView === b.libraryView && a.metadata === b.metadata && a.collectionSourceId === b.collectionSourceId && a.collectionFocus === b.collectionFocus && a.searchKey === b.searchKey &&
    a.collection?.id === b.collection?.id && a.collection?.type === b.collection?.type;
}

/** Desktop-only navigation: no provider requests, transport mutations or durable state. */
export function pushMusicRoute(state: MusicNavigation, current: MusicVisit, route: MusicRoute): MusicNavigation {
  if (sameRoute(state.visits[state.cursor].route,route)) return state;
  const visits = state.visits.slice(0,state.cursor+1);
  visits[state.cursor] = current;
  visits.push({route,scroll:0});
  if (visits.length > MAX_VISITS) visits.shift();
  return {visits,cursor:visits.length-1};
}

export function stepMusicRoute(state: MusicNavigation, current: MusicVisit, delta: -1 | 1): MusicNavigation {
  const cursor = state.cursor + delta;
  if (cursor < 0 || cursor >= state.visits.length) return state;
  const visits = state.visits.slice();
  visits[state.cursor] = current;
  return {visits,cursor};
}
