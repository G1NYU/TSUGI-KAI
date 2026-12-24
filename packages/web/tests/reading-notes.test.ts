import { describe,expect,it } from 'vitest';
import { captureReadingQuote } from '../src/app/read/reading-note-anchor';
import { exportReadingNotes,loadReadingNotes,READING_NOTES_KEY,saveReadingNotes,type ReadingNote } from '../src/app/read/reading-notes';

const scope={kind:'novel' as const,edition:'a'.repeat(64),section:'b'.repeat(64)};
const note:ReadingNote={id:'a'.repeat(32),scope,title:'Fiction title',sectionTitle:'Chapter one',quote:captureReadingQuote('Selected words',0,8)!,text:'My note',createdAt:150,updatedAt:150};
function store(){const rows=new Map<string,string>();return {getItem:(key:string)=>rows.get(key)??null,setItem:(key:string,raw:string)=>{rows.set(key,raw);}};}

describe('local reading notes',()=>{
  it('updates and removes only a matching edition and chapter',()=>{
    const storage=store();
    const empty=loadReadingNotes(storage);
    const added=saveReadingNotes(storage,empty,{kind:'add',note});
    expect(()=>saveReadingNotes(storage,empty,{kind:'add',note})).toThrow('reading-notes-changed');
    expect(()=>saveReadingNotes(storage,added,{kind:'remove',id:note.id,scope:{...scope,section:'c'.repeat(64)}})).toThrow('reading-note-not-found');
    const edited=saveReadingNotes(storage,added,{kind:'edit',scope,id:note.id,text:'Revised note',at:160});
    expect(edited.notes[0].text).toBe('Revised note');
    expect(saveReadingNotes(storage,edited,{kind:'remove',scope,id:note.id}).notes).toEqual([]);
  });
  it('exports selected text and note without exact local identity or unrelated editions',()=>{
    const storage=store();
    const added=saveReadingNotes(storage,loadReadingNotes(storage),{kind:'add',note});
    const other=saveReadingNotes(storage,added,{kind:'add',note:{...note,id:'b'.repeat(32),scope:{...scope,edition:'c'.repeat(64)},text:'Separate novel'}});
    const result=exportReadingNotes(other,scope.edition);
    expect(result).toContain('My note');
    expect(result).not.toContain('Separate novel');
    expect(result).not.toContain(scope.edition);
    expect(result).not.toMatch(/locator|sectionDigest/u);
  });
  it('leaves malformed local data untouched',()=>{
    const storage=store();
    storage.setItem(READING_NOTES_KEY,'{"version":1,"notes":[{"script":"untrusted"}]}');
    expect(()=>loadReadingNotes(storage)).toThrow('reading-notes-invalid');
    expect(storage.getItem(READING_NOTES_KEY)).toContain('untrusted');
  });
});
