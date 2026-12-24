import { describe,expect,it } from 'vitest';
import { isTsundokuNovelRepository, novelRepositoryLabel, readNovelRepositories, saveNovelRepositories } from '../src/app/read/lnreader-repositories';
import { LNREADER_REPOSITORY_URL } from '../src/app/read/lnreader-source-directory';

const secondary='https://raw.githubusercontent.com/Owner/Project/refs/tags/v3/.dist/plugins.min.json';
const native='https://raw.githubusercontent.com/NovelSourcery/extensions/repo/index.pb';
const recent='tsugi-lnreader-repository-v1', history='tsugi-lnreader-repositories-v1';
const local=(values: [string,string][] = [])=>{
  const data=new Map(values);
  return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value)};
};

describe('saved LNReader repos',()=>{
  it('migrates the last successful repo, dedupes owner casing, and always offers the official catalogue',()=>{
    const storage=local([[recent,secondary],[history,JSON.stringify([secondary.replace('Owner/Project','owner/project'),native,'https://example.com/'])]]);
    expect(readNovelRepositories(storage)).toEqual([secondary,LNREADER_REPOSITORY_URL]);
    expect(novelRepositoryLabel(secondary)).toBe('Owner/Project · v3');
    expect(saveNovelRepositories(LNREADER_REPOSITORY_URL,readNovelRepositories(storage),storage)).toEqual([LNREADER_REPOSITORY_URL,secondary]);
    expect(readNovelRepositories(storage)).toEqual([LNREADER_REPOSITORY_URL,secondary]);
  });
  it('keeps bounded, validated history and classifies incompatible native indices without retrieving them',()=>{
    const storage=local();
    const recent=Array.from({length:15},(_,i)=>secondary.replace('/v3/',`/v${i}/`));
    const repos=saveNovelRepositories(secondary,recent,storage);
    expect(repos).toHaveLength(12);
    expect(repos.at(-1)).toBe(LNREADER_REPOSITORY_URL);
    expect(isTsundokuNovelRepository(native)).toBe(true);
    expect(isTsundokuNovelRepository(secondary)).toBe(false);
    expect(isTsundokuNovelRepository(native+'?x=1')).toBe(false);
  });
});
