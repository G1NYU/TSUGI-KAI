import { describe, expect, it } from 'vitest';
import { parseTasteCommand } from '../src/components/shell/watch-taste-command';

describe('Taste command intent',()=>{
  it('routes known questions without sending their text to search',()=>{
    expect(parseTasteCommand('What did I leave unfinished?', 'manga')).toEqual({kind:'continue'});
    expect(parseTasteCommand('What’s in my library?', 'movie')).toEqual({kind:'library'});
    expect(parseTasteCommand('Make me a mix', 'books')).toEqual({kind:'mix'});
    expect(parseTasteCommand('Make a late-night mix from my music sources', 'library')).toEqual({kind:'mix',prompt:'late-night'});
    expect(parseTasteCommand('Make a late-night mix', 'library')).toEqual({kind:'mix',prompt:'late-night'});
    expect(parseTasteCommand('Plan a double feature', 'anime')).toEqual({kind:'double-feature'});
    expect(parseTasteCommand('Find anime like "The Last Train Home"', 'movie')).toEqual({kind:'related-anime',title:'The Last Train Home'});
  });
  it('passes only real search queries to the selected source',()=>{
    expect(parseTasteCommand('Search movies for Dusk on the Coast', 'books')).toEqual({kind:'search',scope:'movie',query:'Dusk on the Coast'});
    expect(parseTasteCommand('Manga: Dungeon Reset', 'anime')).toEqual({kind:'search',scope:'manga',query:'Dungeon Reset'});
    expect(parseTasteCommand('Piranesi', 'books')).toEqual({kind:'search',scope:'books',query:'Piranesi'});
    expect(parseTasteCommand('Light novels: Eighty-Six', 'library')).toEqual({kind:'search',scope:'light-novels',query:'Eighty-Six'});
    expect(parseTasteCommand('What We Do in the Shadows', 'series')).toEqual({kind:'search',scope:'series',query:'What We Do in the Shadows'});
    expect(parseTasteCommand('How to Train Your Dragon', 'movie')).toEqual({kind:'search',scope:'movie',query:'How to Train Your Dragon'});
    expect(parseTasteCommand('Who Framed Roger Rabbit?', 'library')).toEqual({kind:'search',scope:'library',query:'Who Framed Roger Rabbit?'});
    expect(parseTasteCommand('What If...?', 'library')).toEqual({kind:'search',scope:'library',query:'What If...?'});
    expect(parseTasteCommand('Series: What If...?', 'movie')).toEqual({kind:'search',scope:'series',query:'What If...?'});
  });
  it('routes recognizable media questions to the answer path, not title search',()=>{
    for (const question of ['Who directed Inception?', 'Who directed Inception', 'What’s a score?', 'Is Inception science fiction?', 'Recommend a rainy anime', 'Find series like Dark']) {
      expect(parseTasteCommand(question, 'library')).toEqual({kind:'question',question});
    }
    expect(parseTasteCommand('   ', 'library')).toEqual({kind:'unsupported'});
  });
});
