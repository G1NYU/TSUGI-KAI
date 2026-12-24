import { isReadingQuote, type ReadingQuote } from './reading-note-anchor';

export const READING_NOTES_KEY='tsugi-reading-notes-v1';
export const READING_NOTES_CHANGED='tsugi-reading-notes-changed';
const MAX_ROWS=600;
const MAX_BYTES=2*1024*1024;
const DIGEST=/^[a-f0-9]{64}$/u;
const ID=/^[a-f0-9]{32}$/u;
const CONTROL=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u;
export type ReadingNoteScope={kind:'epub'|'novel';edition:string;section:string};
export type ReadingNote={id:string;scope:ReadingNoteScope;title:string;sectionTitle:string;quote:ReadingQuote;text:string;createdAt:number;updatedAt:number;locator?:string};
type NoteStore=Pick<Storage,'getItem'|'setItem'>;
export type ReadingNoteSnapshot={raw:string|null;notes:ReadingNote[]};
const exact=(row:Record<string,unknown>,keys:readonly string[])=>Object.keys(row).length===keys.length&&keys.every(key=>Object.hasOwn(row,key));
function record(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value);}
function text(value:unknown,max:number,empty=false):value is string{return typeof value==='string'&&value.length<=max&&(empty||!!value.trim())&&!CONTROL.test(value);}
function time(value:unknown):value is number{return typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<=8_640_000_000_000_000;}
export function isNoteScope(value:unknown):value is ReadingNoteScope{
  return record(value)&&exact(value,['kind','edition','section'])&&(value.kind==='epub'||value.kind==='novel')&&
    typeof value.edition==='string'&&DIGEST.test(value.edition)&&typeof value.section==='string'&&DIGEST.test(value.section);
}
function isNote(value:unknown):value is ReadingNote{
  if(!record(value)||!exact(value,['id','scope','title','sectionTitle','quote','text','createdAt','updatedAt',...(Object.hasOwn(value,'locator')?['locator']:[])]))return false;
  return typeof value.id==='string'&&ID.test(value.id)&&isNoteScope(value.scope)&&text(value.title,400)&&text(value.sectionTitle,400,true)&&
    isReadingQuote(value.quote)&&text(value.text,2000,true)&&time(value.createdAt)&&time(value.updatedAt)&&value.updatedAt>=value.createdAt&&
    (value.locator===undefined||(value.scope.kind==='epub'&&text(value.locator,4000)&&value.locator.startsWith('epubcfi(')&&value.locator.endsWith(')')));
}
function parse(raw:string|null):ReadingNote[] {
  if(raw===null)return [];
  if(raw.length>MAX_BYTES||new TextEncoder().encode(raw).length>MAX_BYTES)throw Error('reading-notes-limit');
  const data:unknown=JSON.parse(raw);
  if(!record(data)||!exact(data,['version','notes'])||data.version!==1||!Array.isArray(data.notes)||data.notes.length>MAX_ROWS||!data.notes.every(isNote))throw Error('reading-notes-invalid');
  if(new Set(data.notes.map(item=>item.id)).size!==data.notes.length)throw Error('reading-notes-duplicates');
  return data.notes;
}
export function loadReadingNotes(storage:Pick<Storage,'getItem'>):ReadingNoteSnapshot {
  const raw=storage.getItem(READING_NOTES_KEY);
  return {raw,notes:parse(raw)};
}
export const sameNoteScope=(a:ReadingNoteScope,b:ReadingNoteScope)=>a.kind===b.kind&&a.edition===b.edition&&a.section===b.section;
export type ReadingNoteChange={kind:'add';note:ReadingNote}|{kind:'edit';scope:ReadingNoteScope;id:string;text:string;at:number}|{kind:'remove';scope:ReadingNoteScope;id:string};
export function saveReadingNotes(storage:NoteStore,base:ReadingNoteSnapshot,change:ReadingNoteChange):ReadingNoteSnapshot{
  if(storage.getItem(READING_NOTES_KEY)!==base.raw)throw Error('reading-notes-changed');
  const notes=[...parse(base.raw)];
  if(change.kind==='add')notes.push(change.note);
  else{
    const index=notes.findIndex(note=>note.id===change.id&&sameNoteScope(note.scope,change.scope));
    if(index<0)throw Error('reading-note-not-found');
    if(change.kind==='remove')notes.splice(index,1);
    else notes[index]={...notes[index],text:change.text,updatedAt:Math.max(notes[index].updatedAt,change.at)};
  }
  const raw=JSON.stringify({version:1,notes});
  parse(raw);
  storage.setItem(READING_NOTES_KEY,raw);
  if(storage.getItem(READING_NOTES_KEY)!==raw)throw Error('reading-notes-write');
  return {raw,notes};
}
/** An explicit text export excludes local and provider identity values. */
export function exportReadingNotes(snapshot:ReadingNoteSnapshot, edition:string){
  return JSON.stringify({format:'tsugi-reading-notes',version:1,notes:snapshot.notes.filter(note=>note.scope.edition===edition)
    .map(note=>({title:note.title,section:note.sectionTitle,passage:note.quote.text,note:note.text,createdAt:note.createdAt,updatedAt:note.updatedAt}))},null,2);
}
