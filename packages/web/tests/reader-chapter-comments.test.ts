import { describe, expect, it } from 'vitest';
import { discussionChapterNumber, sharedChapterKey, sourceChapterKey } from '../src/app/read/chapter-comments';

describe('Reader comment identities', () => {
  it('uses the verified catalogue identity and exact chapter number', () => {
    expect(sharedChapterKey('mal:147438',23.5)).toBe('manga-chapter:mal:147438:23.5');
    expect(sharedChapterKey('mal:147438',24)).not.toBe(sharedChapterKey('mal:147438',23.5));
    expect(sharedChapterKey('anilist:147438',23.5)).not.toBe(sharedChapterKey('mal:147438',23.5));
  });
  it('never promotes a raw URL, unknown title, or guessed chapter to a public key', () => {
    for(const number of [undefined,0,-1,Infinity,NaN,1.00001,10_000_000]) expect(discussionChapterNumber(number)).toBeUndefined();
    expect(sharedChapterKey('unverified:chapter',1)).toBeUndefined();
    expect(sourceChapterKey('https://reader.example.org/issue/1')).toBeUndefined();
    expect(sourceChapterKey('ca'.repeat(32))).toBe('source-chapter:'+'ca'.repeat(32));
    expect(sourceChapterKey('ca'.repeat(32))).not.toBe(sourceChapterKey('cb'.repeat(32)));
  });
});
