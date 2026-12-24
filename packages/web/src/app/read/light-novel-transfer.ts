/** Local, additive Light Novel shelf transfer. No provider, bridge, ebook,
 * download or extension data is included or used to change the shelf. */
import { decodeLightNovels, LIGHT_NOVEL_STORAGE, loadLightNovels, novelSearchKey, type LightNovel, type LightNovelSnapshot } from './light-novel-library';
import { readNovelSourceLinks } from './lnreader-links';

export const NOVEL_TRANSFER_LIMIT = 1024 * 1024;
const MAX_ROWS = 512;
const FORMAT = 'tsugi-light-novel-shelf';
const FIELDS = ['id','title','edition','status','volume','chapter','updatedAt'] as const;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const keys = (value: Record<string, unknown>, fields: readonly string[]) =>
  Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
const isPath = (value: string) => /:\/\/|\\|^(?:[a-z]:\/|\/|~\/|\.\.?\/|(?:file|data|blob):)/iu.test(value);
const privateEdition = (value: string) => isPath(value) || /[/#?]|%(?:2f|5c|3a|3f|23)|(?:^|\W)(?:token|auth|signature)=/iu.test(value);
// Persist the same inert edition identity regardless of the app language.
// eslint-disable-next-line lingui/no-unlocalized-strings
const fingerprintName = (id: string) => `Edition ${id}`;

type TransferRow = Omit<LightNovel,'edition'|'bookId'> & { edition: string | null };
type Backup = { format: typeof FORMAT; version: 1; entries: TransferRow[] };
type Store = Pick<Storage,'getItem'|'setItem'>;
type State = 'add' | 'already-saved' | 'conflict' | 'source-conflict';
export type LightNovelImportReview = {
  text: string; base: string | null; rows: { id: string; title: string; edition: string | null; state: State }[]; added: number;
};

export function parseLightNovelShelfBackup(text: string): Backup {
  if (text.length > NOVEL_TRANSFER_LIMIT || new TextEncoder().encode(text).length > NOVEL_TRANSFER_LIMIT)
    throw new Error('novel-transfer-size');
  const raw: unknown = JSON.parse(text);
  if (!object(raw) || !keys(raw,['format','version','entries']) || raw.format !== FORMAT || raw.version !== 1 ||
    !Array.isArray(raw.entries) || raw.entries.length > MAX_ROWS) throw new Error('novel-transfer-format');
  const localRows = raw.entries.map((row: unknown) => {
    if (!object(row) || !keys(row,Object.hasOwn(row,'catalogue') ? [...FIELDS,'catalogue'] : FIELDS) ||
      typeof row.id !== 'string' || typeof row.title !== 'string' || isPath(row.title) ||
      row.edition !== null && (typeof row.edition !== 'string' || privateEdition(row.edition))) throw new Error('novel-transfer-format');
    return {...row,edition:row.edition ?? fingerprintName(row.id),bookId:null};
  });
  // Use the shelf's closed schema and distinct-edition rules for the final
  // fields, bounded progress, timestamps, IDs and duplicate identities.
  decodeLightNovels(JSON.stringify({version:1,entries:localRows}));
  return {format:FORMAT,version:1,entries:raw.entries as TransferRow[]};
}

export function exportLightNovelShelf(storage: Pick<Storage,'getItem'>) {
  const { entries } = loadLightNovels(storage);
  const linked = readNovelSourceLinks(storage);
  const backup: Backup = {format:FORMAT,version:1,entries:entries.map(row => {
    if (isPath(row.title)) throw new Error('novel-transfer-private-title');
    // Older automatic edition labels appended the raw last two path segments.
    // Match that exact suffix for linked shelves, but preserve plain labels
    // independently written by the user. Never include a path-like edition.
    const tail=linked.get(row.id)?.novel.path.split('/').filter(Boolean).slice(-2).join('/').slice(-56);
    const unnumbered=row.edition.replace(/ · [1-9]\d{0,3}$/u,'');
    const legacy=tail&&unnumbered.endsWith(' · '+tail);
    return {id:row.id,title:row.title,edition:legacy||privateEdition(row.edition)?null:row.edition,
      status:row.status,volume:row.volume,chapter:row.chapter,updatedAt:row.updatedAt,
      ...(row.catalogue?{catalogue:{provider:row.catalogue.provider,id:row.catalogue.id}}:{})};
  })};
  const text = JSON.stringify(backup);
  parseLightNovelShelfBackup(text);
  return {text,count:backup.entries.length,redacted:backup.entries.filter(row=>row.edition===null).length};
}

const manualIdentity = (row: Pick<LightNovel,'title'|'edition'>) =>
  JSON.stringify([novelSearchKey(row.title),novelSearchKey(row.edition)]);
const restoreRow = (row: TransferRow): LightNovel => ({...row,edition:row.edition??fingerprintName(row.id),bookId:null});

function preview(backup: Backup, storage: Pick<Storage,'getItem'>, base: LightNovelSnapshot) {
  const byId = new Map(base.entries.map(row => [row.id,row]));
  const byCatalogue = new Map(base.entries.flatMap(row => row.catalogue ? [[row.catalogue.id,row] as const] : []));
  const byManual = new Set(base.entries.filter(row=>!row.catalogue).map(manualIdentity));
  const linked = readNovelSourceLinks(storage);
  const additions: LightNovel[] = [];
  const rows = backup.entries.map(entry => {
    const row = restoreRow(entry), prior=byId.get(row.id);
    let state: State;
    if (prior) {
      const exact=prior.catalogue&&row.catalogue ? prior.catalogue.id===row.catalogue.id :
        !prior.catalogue&&!row.catalogue&&novelSearchKey(prior.title)===novelSearchKey(row.title)&&
        (entry.edition===null||manualIdentity(prior)===manualIdentity(row));
      state=exact?'already-saved':'conflict';
    } else if (row.catalogue && byCatalogue.has(row.catalogue.id)) {
      state='already-saved';
    } else if (linked.has(row.id)) {
      // An orphaned link must never attach itself to newly imported metadata.
      state='source-conflict';
    } else if (!row.catalogue && byManual.has(manualIdentity(row))) {
      state='conflict';
    } else {
      state='add';
      additions.push(row);
    }
    return {id:row.id,title:row.title,edition:entry.edition,state};
  });
  if (base.entries.length+additions.length>MAX_ROWS) throw new Error('novel-transfer-capacity');
  if (additions.length) decodeLightNovels(JSON.stringify({version:1,entries:[...base.entries,...additions]}));
  return {rows, additions};
}

export function reviewLightNovelShelfImport(text: string, storage: Pick<Storage,'getItem'>): LightNovelImportReview {
  const backup = parseLightNovelShelfBackup(text);
  const base = loadLightNovels(storage);
  const {rows,additions} = preview(backup,storage,base);
  return {text,base:base.raw,rows,added:additions.length};
}

export function applyLightNovelShelfImport(review: LightNovelImportReview, storage: Store) {
  const current = loadLightNovels(storage);
  if (current.raw !== review.base) throw new Error('novel-transfer-changed');
  // Reparse and recalculate at confirmation rather than trusting a UI plan.
  const {rows,additions} = preview(parseLightNovelShelfBackup(review.text),storage,current);
  if (additions.length !== review.added || JSON.stringify(rows) !== JSON.stringify(review.rows))
    throw new Error('novel-transfer-changed');
  if (!additions.length) return {snapshot:current,ids:[] as string[]};
  const raw = JSON.stringify({version:1,entries:[...current.entries,...additions]});
  const snapshot = decodeLightNovels(raw);
  if (storage.getItem(LIGHT_NOVEL_STORAGE) !== review.base) throw new Error('novel-transfer-changed');
  storage.setItem(LIGHT_NOVEL_STORAGE, raw);
  return {snapshot,ids:additions.map(row=>row.id)};
}
