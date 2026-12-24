import { listBooks } from '@/app/read/book-library';
import { loadLightNovels } from '@/app/read/light-novel-library';
import { appBridge } from './hosts/shell/bridge';
import { shellDownloads } from './hosts/shell/downloads';
import { readRequest, supportsReading } from './hosts/shell/reading';
import { listAddonProfiles, listWatchCollections, type WatchCollectionItem } from './hosts/shell/stremio';
import { readMusicLibrary } from './music/library';
import type { LibrarySearchRecord, LibraryTarget } from './local-library-search';

export type LibrarySnapshot = { records: LibrarySearchRecord[]; watchProfile?: number; incomplete: boolean };
const WATCH_TYPES = ['movie', 'series', 'anime', 'anime.movie'] as const;
const isWatchType = (type: string): type is Extract<LibraryTarget,{kind:'watch'}>['mediaType'] =>
  (WATCH_TYPES as readonly string[]).includes(type);

/** Native CLIs here read TSUGI's existing local stores. No provider catalogue call. */
export async function savedWatchRecord(target: Extract<LibraryTarget,{kind:'watch'}>): Promise<WatchCollectionItem | undefined> {
  const { activeProfileId } = await listAddonProfiles();
  if (activeProfileId !== target.profileId) return;
  const { favorites, queue } = await listWatchCollections(activeProfileId);
  return [...favorites,...queue].find(item => item.mediaType === target.mediaType && item.id === target.id);
}

async function savedWatchRows() {
  const { activeProfileId } = await listAddonProfiles();
  const { favorites, queue } = await listWatchCollections(activeProfileId);
  const rows = [...favorites,...queue].flatMap((item): LibrarySearchRecord[] => isWatchType(item.mediaType)
    ? [{ target:{kind:'watch',profileId:activeProfileId,mediaType:item.mediaType,id:item.id},title:item.name }]
    : []);
  return { watchProfile:activeProfileId, records:rows };
}

type MangaLibraryPage = { nodes: {id:number|string;sourceId?:string;title:string;author?:string}[]; totalCount:number };
async function savedMangaRows(signal: AbortSignal) {
  const first = await readRequest<MangaLibraryPage>({kind:'library'});
  const rows = [...first.nodes];
  while (rows.length < first.totalCount && rows.length < 24_000) {
    signal.throwIfAborted();
    const page = await readRequest<MangaLibraryPage>({kind:'library-page',offset:rows.length});
    if (!page.nodes.length) break;
    rows.push(...page.nodes);
  }
  signal.throwIfAborted();
  return { records: rows.flatMap((item): LibrarySearchRecord[] => item.sourceId !== undefined
    ? [{target:{kind:'manga',mangaId:Number(item.id),sourceId:item.sourceId},title:item.title,subtitle:item.author}]
    : []), incomplete:rows.length<first.totalCount };
}

function savedVaultRows(signal: AbortSignal): Promise<LibrarySearchRecord[]> {
  return new Promise((resolve,reject) => {
    signal.throwIfAborted();
    let unsubscribe = () => {};
    const cancel = () => complete(null);
    const timeout = setTimeout(cancel,4000);
    function complete(rows: LibrarySearchRecord[] | null) {
      clearTimeout(timeout);
      signal.removeEventListener('abort',cancel);
      unsubscribe();
      if (rows) resolve(rows);
      else reject(Error('local-vault-unavailable'));
    }
    unsubscribe = shellDownloads.subscribe(event => {
      if (event.type !== 'state') return;
      if (event.persistence_error === 'read') {complete(null);return;}
      complete(event.jobs.flatMap((job):LibrarySearchRecord[] => job.id.startsWith('vault-') && job.state === 'done' && job.vault_title
        ? [{target:{kind:'vault',jobId:job.id},title:job.vault_title}]
        : []));
    });
    signal.addEventListener('abort',cancel,{once:true});
    shellDownloads.list();
  });
}

export async function readLocalLibrary(signal:AbortSignal, options:{books:boolean;readerReady:boolean}): Promise<LibrarySnapshot> {
  const bridge = appBridge();
  const get = async (): Promise<LibrarySearchRecord[]> => readMusicLibrary().map(row => ({
    target:{kind:'playlist',id:row.id,sourceId:row.collection?.sourceId},
    title:row.name,subtitle:row.folder,
  }));
  const tasks = await Promise.allSettled([
    bridge?.stremioAddons ? savedWatchRows() : Promise.resolve({ watchProfile:undefined,records:[] as LibrarySearchRecord[] }),
    options.readerReady && supportsReading() ? savedMangaRows(signal) : Promise.resolve({records:[] as LibrarySearchRecord[],incomplete:false}),
    options.books ? listBooks().then(rows=>rows.map((entry):LibrarySearchRecord=>({
      target:{kind:'book',id:entry.id},title:entry.title || entry.name,
    }))) : Promise.resolve([] as LibrarySearchRecord[]),
    Promise.resolve().then(() => !options.books ? [] : loadLightNovels(localStorage).entries.map((row):LibrarySearchRecord=>({
      target:{kind:'novel',id:row.id},title:row.title,subtitle:row.edition,
    }))),
    get(),
    bridge?.platform === 'windows' ? savedVaultRows(signal) : Promise.resolve([] as LibrarySearchRecord[]),
  ]);
  signal.throwIfAborted();
  const [watch,manga,books,novels,music,vault] = tasks;
  return {
    records: [watch.status==='fulfilled'?watch.value.records:[],manga.status==='fulfilled'?manga.value.records:[],
      ...[books,novels,music,vault].map(result=>result.status==='fulfilled'?result.value:[])].flat(),
    watchProfile:watch.status==='fulfilled'?watch.value.watchProfile:undefined,
    incomplete:tasks.some(result=>result.status==='rejected')||(manga.status==='fulfilled'&&manga.value.incomplete),
  };
}
