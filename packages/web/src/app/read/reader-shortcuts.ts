/* eslint-disable lingui/no-unlocalized-strings -- keyboard event identifiers and standard keycaps */
export const READER_SHORTCUTS_KEY = 'tsugi-reader-shortcuts-v1';
export const READER_SHORTCUTS_CHANGED = 'tsugi-reader-shortcuts-changed';
export const DEFAULT_READER_SHORTCUTS = {
  pageLeft:'ArrowLeft',pageRight:'ArrowRight',
  previousChapter:'Shift+ArrowLeft',nextChapter:'Shift+ArrowRight',
  scrollUp:'ArrowUp',scrollDown:'ArrowDown',
  viewportUp:'PageUp',viewportDown:'PageDown',
  firstPage:'Home',lastPage:'End',
  zoomIn:'+',zoomOut:'-',resetZoom:'0',focus:'F',settings:'S',chapters:'C',
} as const;
export type ReaderShortcutAction = keyof typeof DEFAULT_READER_SHORTCUTS;
export type ReaderShortcuts = Record<ReaderShortcutAction,string>;
export const READER_SHORTCUT_ACTIONS = Object.keys(DEFAULT_READER_SHORTCUTS) as ReaderShortcutAction[];
const arrows = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
export const READER_SHORTCUT_KEYS: readonly string[] = [...new Set([
  ...Object.values(DEFAULT_READER_SHORTCUTS),...arrows,
  ...arrows.map(key=>'Shift+'+key),...letters,...letters.map(key=>'Shift+'+key),
  ...'123456789'.split(''),
])];
const allowed = new Set(READER_SHORTCUT_KEYS);
export function normalizeReaderShortcuts(value:unknown):ReaderShortcuts {
  const defaults = {...DEFAULT_READER_SHORTCUTS};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return defaults;
  const raw = value as Record<string,unknown>;
  const keys = READER_SHORTCUT_ACTIONS.map(action=>raw[action]);
  if (Object.keys(raw).length !== keys.length || keys.some(key=>typeof key !== 'string'||!allowed.has(key)) ||
      new Set(keys).size !== keys.length) return defaults;
  return Object.fromEntries(READER_SHORTCUT_ACTIONS.map(action=>[action,raw[action]])) as ReaderShortcuts;
}
export function readReaderShortcuts():ReaderShortcuts {
  try {return normalizeReaderShortcuts(JSON.parse(localStorage.getItem(READER_SHORTCUTS_KEY)||'null'));}
  catch {return {...DEFAULT_READER_SHORTCUTS};}
}
export function assignReaderShortcut(current:ReaderShortcuts,action:ReaderShortcutAction,key:string):ReaderShortcuts|null {
  if(!allowed.has(key)||READER_SHORTCUT_ACTIONS.some(other=>other!==action&&current[other]===key))return null;
  return {...current,[action]:key};
}
/** List only choices accepted by the same validator used when committing a binding. */
export function availableReaderShortcutKeys(current:ReaderShortcuts,action:ReaderShortcutAction):string[] {
  return READER_SHORTCUT_KEYS.filter(key=>assignReaderShortcut(current,action,key)!==null);
}
export function saveReaderShortcuts(value:ReaderShortcuts):boolean {
  try {
    const normalized=normalizeReaderShortcuts(value);
    if(READER_SHORTCUT_ACTIONS.some(action=>normalized[action]!==value[action]))return false;
    const raw=JSON.stringify(normalized);
    localStorage.setItem(READER_SHORTCUTS_KEY,raw);
    if(localStorage.getItem(READER_SHORTCUTS_KEY)!==raw)return false;
    window.dispatchEvent(new Event(READER_SHORTCUTS_CHANGED));
    return true;
  }catch{return false;}
}
export type ReaderShortcutKey = Pick<KeyboardEvent,'key'|'shiftKey'|'altKey'|'ctrlKey'|'metaKey'|'repeat'|'isComposing'|'defaultPrevented'>;
/** Map the chosen physical key to the original action, not the reading direction. */
export function originalReaderKey(event:ReaderShortcutKey,bindings:ReaderShortcuts):{key:string;shiftKey:boolean}|null {
  if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return null;
  const raw=event.key;
  // Retain Space and equals aliases only while their original action uses its default.
  if(raw===' ') {
    const action=event.shiftKey?'scrollUp':'scrollDown';
    return bindings[action]===DEFAULT_READER_SHORTCUTS[action]?{key:' ',shiftKey:event.shiftKey}:null;
  }
  if(raw==='='&&!event.shiftKey)return bindings.zoomIn==='+'?{key:'+',shiftKey:false}:null;
  const key=raw.length===1&&/[a-z]/i.test(raw)?raw.toUpperCase():raw==='−'?'-':raw;
  const token=event.shiftKey&&key!=='+'?'Shift+'+key:key;
  const action=READER_SHORTCUT_ACTIONS.find(action=>bindings[action]===token);
  if(!action)return null;
  const original=DEFAULT_READER_SHORTCUTS[action];
  return {key:original.startsWith('Shift+')?original.slice(6).toLowerCase():original.toLowerCase(),shiftKey:original.startsWith('Shift+')};
}
export function readerKeycap(key:string):string {
  return key.replace('Shift+','Shift + ').replace('ArrowLeft','←').replace('ArrowRight','→').replace('ArrowUp','↑').replace('ArrowDown','↓').replace('PageUp','PgUp').replace('PageDown','PgDn');
}
