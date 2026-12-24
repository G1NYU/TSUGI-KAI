import { describe, expect, it, vi } from 'vitest';
import { canFetchNovelURL, loadNovelRepository, readSourceChapter, readSourceEdition, readSourceNovels } from '../src/app/read/lnreader-actions';
import { readNovelSourceLinks, writeNovelSourceLink } from '../src/app/read/lnreader-links';

vi.mock('../src/app/read/lnreader-native',()=>({novelNative:vi.fn()}));

const source={ sourceOrigin:'https://fiction.example.org',artworkOrigin:'https://cdn.example.org' };

describe('LNReader repository references',()=>{
  const raw='https://raw.githubusercontent.com/reader/project/';
  const git='https://api.github.com/repos/reader/project/git/';
  const suffix='/.dist/plugins.min.json';
  const revision='a'.repeat(40), tagObject='b'.repeat(40);
  const branch='plugins/v3.0.0', tag='v3.0.0';
  const entry=(ref:string)=>[{id:'source',name:'A source',version:'1.0.0',lang:'English',site:source.sourceOrigin,url:raw+ref+'/.js/source.js'}];
  const signal=new AbortController().signal;
  async function run(ref:string,replies:Record<string,unknown>){
    const fetcher=vi.fn(async (url:string)=>{
      expect(Object.hasOwn(replies,url),`Unexpected request ${url}`).toBe(true);
      const body=replies[url];
      return typeof body==='number'?new Response(null,{status:body}):Response.json(body);
    });
    vi.stubGlobal('fetch',fetcher);
    try { return await loadNovelRepository(raw+ref+suffix,signal); }
    finally { vi.unstubAllGlobals(); }
  }
  it('pins the upstream slash branch and an explicit heads URL with the same manifest',async()=>{
    for (const ref of [branch,`refs/heads/${branch}`]) {
      const rows=await run(ref,{
        [git+'ref/heads/'+branch]:{ref:'refs/heads/'+branch,object:{type:'commit',sha:revision}},
        [raw+revision+suffix]:entry('refs/heads/'+branch),
      });
      expect(rows).toHaveLength(1);
      expect(rows[0].bundle).toBe(raw+revision+'/.js/source.js');
      expect(rows[0].repository.refKind).toBe('heads');
    }
  });
  it('resolves a lightweight or annotated tag without using a mutable bundle URL',async()=>{
    expect(await run('refs/tags/'+tag,{
      [git+'ref/tags/'+tag]:{ref:'refs/tags/'+tag,object:{type:'commit',sha:revision}},
      [raw+revision+suffix]:entry('refs/tags/'+tag),
    })).toMatchObject([{bundle:raw+revision+'/.js/source.js'}]);
    expect(await run(tag,{
      [git+'ref/heads/'+tag]:404,
      [git+'ref/tags/'+tag]:{ref:'refs/tags/'+tag,object:{type:'tag',sha:tagObject}},
      [git+'tags/'+tagObject]:{sha:tagObject,object:{type:'commit',sha:revision}},
      [raw+revision+suffix]:entry(tag),
    })).toMatchObject([{bundle:raw+revision+'/.js/source.js'}]);
  });
  it('loads a commit permalink even when its published bundle still names the original branch',async()=>{
    expect(await run(revision,{[raw+revision+suffix]:entry(branch)})).toMatchObject([{bundle:raw+revision+'/.js/source.js'}]);
  });
  it('does not fall back on force-push ambiguity, rate limits, or non-commit objects',async()=>{
    await expect(run(tag,{[git+'ref/heads/'+tag]:429})).rejects.toThrow('lnreader-repository');
    await expect(run('refs/tags/'+tag,{
      [git+'ref/tags/'+tag]:{ref:'refs/tags/'+tag,object:{type:'tag',sha:tagObject}},
      [git+'tags/'+tagObject]:{sha:tagObject,object:{type:'blob',sha:revision}},
    })).rejects.toThrow('lnreader-repository');
    await expect(run(branch,{[git+'ref/heads/'+branch]:{ref:'refs/heads/'+branch+ '-other',object:{type:'commit',sha:revision}}})).rejects.toThrow('lnreader-repository');
  });
});

describe('LNReader result and shelf boundaries',()=>{
  it('only admits the agreed origin and never treats content paths as executable markup',()=>{
    for(const url of ['https://elsewhere.example.org/1','//evil.example.org/1','https://fiction.example.org@evil.example.org/1',
      '/secret?token=hidden','javascript:alert(1)','https://fiction.example.org:8333/1','/chapter#unknown']) {
      expect(canFetchNovelURL(url,source.sourceOrigin)).toBeUndefined();
    }
    expect(canFetchNovelURL('/novel?id=2',source.sourceOrigin)).toBe('https://fiction.example.org/novel?id=2');
    expect(()=>readSourceChapter({html:'<script>...</script>'})).toThrow();
  });
  it('preserves same-title source editions and distinguishes a missing cover from a missing book',()=>{
    const rows=readSourceNovels([
      {name:'Pride and Prejudice',author:'Jane Austen',path:'/novel/1342',cover:'https://cdn.example.org/1342.jpg'},
      {name:'Pride and Prejudice',author:'Jane Austen',path:'/novel/42671',cover:'https://evil.example.org/tracker.gif'},
    ],source);
    expect(rows.map(row=>[row.path,Boolean(row.cover)])).toEqual([['/novel/1342',true],['/novel/42671',false]]);
    expect(readSourceEdition({chapters:[{name:'Chapter 2',path:'/42671/2'}]},rows[1],source).chapters[0].path).toBe('/42671/2');
    expect(()=>readSourceNovels([{name:'Unknown',path:'https://evil.example.org/novel'}],source)).toThrow();
    expect(readSourceNovels([],source)).toEqual([]);
  });
  it('persists chapter and paragraph by shelf id without touching normal ebook data',()=>{
    const map=new Map<string,string>([['tsugi-light-novels-v1','existing novel record'],['existing-ebook','saved epub position']]);
    const storage={getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value);}};
    const id='9'.repeat(32);
    writeNovelSourceLink(id,{sourceKey:'example/repository:fiction',novel:{name:'Pride and Prejudice',path:'/novel/42671'},chapter:'/42671/2',chapterName:'Chapter 2',paragraph:29},storage);
    expect(readNovelSourceLinks(storage).get(id)?.paragraph).toBe(29);
    expect(map.get('tsugi-light-novels-v1')).toBe('existing novel record');
    expect(map.get('existing-ebook')).toBe('saved epub position');
  });
});
