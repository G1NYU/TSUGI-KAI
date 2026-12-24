import { describe,expect,it } from 'vitest';
import {captureReadingQuote,isReadingQuote,resolveReadingQuote} from '../src/app/read/reading-note-anchor';

describe('exact reading-note ranges',()=>{
  it('survives reflow and a move with the same exact surrounding text',()=>{
    const before='Left '.repeat(18), after=' Right'.repeat(18), quote='The measured passage.';
    const original=before+quote+after;
    const anchor=captureReadingQuote(original,before.length,before.length+quote.length)!;
    expect(resolveReadingQuote(original,anchor)).toEqual({kind:'resolved',from:before.length,to:before.length+quote.length});
    const moved='New scene. '+original;
    expect(resolveReadingQuote(moved,anchor)).toEqual({kind:'resolved',from:before.length+11,to:before.length+11+quote.length});
  });
  it('does not highlight changed text or guess between duplicated contexts',()=>{
    const sentence='A'.repeat(62)+'Quote'+'B'.repeat(62);
    const anchor=captureReadingQuote(sentence,62,67)!;
    expect(resolveReadingQuote(sentence.replace('Quote','Rewritten'),anchor)).toEqual({kind:'unresolved'});
    expect(resolveReadingQuote('prefix '+sentence+sentence,anchor)).toEqual({kind:'unresolved'});
    expect(resolveReadingQuote('Quote by another character',anchor)).toEqual({kind:'unresolved'});
  });
  it('validates bounded precise selection and rejects noisy schema',()=>{
    expect(captureReadingQuote('   ',0,3)).toBeUndefined();
    expect(captureReadingQuote('abc',3,2)).toBeUndefined();
    expect(captureReadingQuote('abc',1,4)).toBeUndefined();
    expect(isReadingQuote({from:0,text:'abc',before:'',after:'',url:'not allowed'})).toBe(false);
    expect(isReadingQuote({from:0,text:'x'.repeat(501),before:'',after:''})).toBe(false);
  });
});
