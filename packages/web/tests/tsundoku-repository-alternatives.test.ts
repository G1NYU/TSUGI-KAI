import { describe,expect,it,vi } from 'vitest';
import { findNovelSourceryAlternatives,isNovelSourceryIndex,matchNovelSourcerySites,NOVELSOURCERY_INDEX } from '../src/app/read/tsundoku-repository-alternatives';
import { LNREADER_REPOSITORY_URL } from '../src/app/read/lnreader-source-directory';
import { compatibleNovelPackages,parseNovelRepositoryRevision } from '../src/app/read/lnreader-extension-package';

vi.mock('../src/app/read/lnreader-native',()=>({novelNative:vi.fn()}));
const officialBranch='plugins/v3.0.0';
const alpha='a'.repeat(40), beta='b'.repeat(40);
const jsBase='https://raw.githubusercontent.com/LNReader/lnreader-plugins/';
const repo=parseNovelRepositoryRevision(LNREADER_REPOSITORY_URL,alpha);
const descriptor=(site:string,id:string)=>({id,name:id,site,lang:'English',version:'1.0.0',url:jsBase+officialBranch+'/.js/'+id+'.js'});
const ref=(exact:string,sha:string)=>({ref:exact,object:{type:'commit',sha}});
const manifest=(...extensions:unknown[])=>({extensionList:{extensions}});
const item=(urls:string[],patch={})=>({isNovel:true,contentWarning:'CONTENT_WARNING_SAFE',resources:{jarUrl:'https://bad.example.org/download.jar'},
  sources:urls.map(homeUrl=>({homeUrl,mirrorUrls:['https://mirror.example.org/']})),...patch});

describe('NovelSourcery alternatives',()=>{
  it('only recognizes the known publisher’s precise index URL',()=>{
    expect(isNovelSourceryIndex(NOVELSOURCERY_INDEX)).toBe(true);
    for (const other of [NOVELSOURCERY_INDEX+'?download=1',NOVELSOURCERY_INDEX.replace('/repo/','/fork/'),NOVELSOURCERY_INDEX.replace('NovelSourcery','Unknown')])
      expect(isNovelSourceryIndex(other)).toBe(false);
  });
  it('uses only safe novels with a one-to-one exact HTTPS origin; never guesses mirrors, names, or editions',()=>{
    const meta=manifest(item(['https://match.example.org/novels/','https://foreign.example.org/','https://two.example.org/','https://two.example.org/path',
      'https://other.example.org/','https://127.0.0.1/','http://match.example.org/','https://token@https.example.org/']),
      item(['https://hidden.example.org/'],{contentWarning:'CONTENT_WARNING_MIXED'}),item(['https://manga.example.org/'],{isNovel:false}));
    const rows=compatibleNovelPackages([
      descriptor('https://match.example.org/','first'),descriptor('https://two.example.org/','dup1'),
      descriptor('https://other.example.org/','dup2'),descriptor('https://other.example.org/','dup3'),
      descriptor('https://www.foreign.example.org/','otherhost'),descriptor('https://hidden.example.org/','excluded'),
      descriptor('https://mirror.example.org/','mirror'),descriptor('https://manga.example.org/','manga'),
    ],repo);
    expect(matchNovelSourcerySites(meta,rows)).toMatchObject({total:4,ambiguous:2,missing:1,rows:[{id:'first'}]});
  });
  it('reads only exact GitHub metadata without retrieving binary packages, source sites, or icons',async()=>{
    const mock=vi.fn(async (url:string,init:RequestInit)=> {
      expect(init).toMatchObject({credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
      const responses:Record<string,unknown>={
        'https://api.github.com/repos/NovelSourcery/extensions/git/ref/heads/repo':ref('refs/heads/repo',beta),
        ['https://raw.githubusercontent.com/NovelSourcery/extensions/'+beta+'/index.json']:manifest(item(['https://match.example.org/'])),
        ['https://api.github.com/repos/LNReader/lnreader-plugins/git/ref/heads/'+officialBranch]:ref('refs/heads/'+officialBranch,alpha),
        [repo.index]:[descriptor('https://match.example.org/','first')],
      };
      expect(Object.hasOwn(responses,url),url).toBe(true);
      return Response.json(responses[url]);
    });
    vi.stubGlobal('fetch',mock);
    try { expect(await findNovelSourceryAlternatives(new AbortController().signal)).toMatchObject({total:1,ambiguous:0,missing:0,rows:[{id:'first',bundle:jsBase+alpha+'/.js/first.js'}]}); }
    finally { vi.unstubAllGlobals(); }
    expect(mock).toHaveBeenCalledTimes(4);
  });
});
