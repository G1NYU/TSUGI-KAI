import { describe, expect, it, vi } from 'vitest';
import { compatibleNovelPackages, inspectNovelPackage, parseNovelRepositoryRevision } from '../src/app/read/lnreader-extension-package';
import { LNREADER_REPOSITORY_URL } from '../src/app/read/lnreader-source-directory';

const revision = 'a'.repeat(40);
const repo = parseNovelRepositoryRevision(LNREADER_REPOSITORY_URL, revision);
const published = 'https://raw.githubusercontent.com/lnreader/lnreader-plugins/plugins/v3.0.0/.js/src/plugins/english';
const fixture = { id:'booksource', name:'Book Source', version:'1.2.3', lang:'English', site:'https://fiction.example.com/', url:published + '/Books[fiction].js' };

describe('LNReader package intake', () => {
  it('pins mutable manifest pointers and bundles to the same verified repository revision', () => {
    expect(repo.ref).toBe('plugins/v3.0.0');
    expect(repo.index).toBe('https://raw.githubusercontent.com/LNReader/lnreader-plugins/' + revision + '/.dist/plugins.min.json');
    const [pkg] = compatibleNovelPackages([fixture],repo);
    expect(pkg).toMatchObject({name:'Book Source',sourceOrigin:'https://fiction.example.com',version:'1.2.3'});
    expect(pkg.bundle).toBe('https://raw.githubusercontent.com/LNReader/lnreader-plugins/' + revision + '/.js/src/plugins/english/Books[fiction].js');
    expect(() => parseNovelRepositoryRevision(LNREADER_REPOSITORY_URL,'main')).toThrow();
  });
  it('supports valid ampersand and Unicode filenames without allowing new origins or routes',()=>{
    for(const name of ['TC&Sega[lightnovelwp].js','СвободныйМирРанобэ[ifreedom].js']){
      const [bundle]=compatibleNovelPackages([{...fixture,url:published+'/'+name}],repo);
      expect(bundle).toBeDefined();
      expect(decodeURIComponent(new URL(bundle.bundle).pathname)).toContain('/'+revision+'/.js/src/plugins/english/'+name);
    }
    expect(compatibleNovelPackages([{...fixture,url:published+'/nested%2F..%2Fsecret.js'}],repo)).toEqual([]);
  });
  it('discards ambiguous ids, unrelated repos and unapproved URLs', () => {
    expect(compatibleNovelPackages([fixture, {...fixture,id:'BookSource',url:published+'/Other.js'}],repo)).toEqual([]);
    expect(compatibleNovelPackages([
      {...fixture,url:fixture.url.replace('lnreader/lnreader-plugins','Elsewhere/elsewhere')},
      {...fixture,url:fixture.url.replace('/.js/','/elsewhere/')},
      {...fixture,url:published+'/%2E%2E/ref.js'},
      {...fixture,site:'https://127.0.0.1/'}, {...fixture,site:'https://localhost.local/'},
    ],repo)).toEqual([]);
  });
  it('hashes bytes without running code, omits credentials, refuses HTML and bounds the stream', async () => {
    const [pkg] = compatibleNovelPackages([fixture],repo);
    const code = 'throw new Error("never execute at intake");';
    const fetcher = vi.fn(async () => new Response(code, {headers:{'Content-Type':'text/plain'}}));
    const signal = new AbortController().signal;
    expect(await inspectNovelPackage(pkg,signal,fetcher)).toMatchObject({script:code,byteLength:code.length,sha256:expect.stringMatching(/^[a-f0-9]{64}$/)});
    expect(fetcher).toHaveBeenCalledWith(new URL(pkg.bundle),expect.objectContaining({credentials:'omit',redirect:'error'}));
    await expect(inspectNovelPackage(pkg,signal,async()=>new Response('<html>',{headers:{'Content-Type':'text/html'}}))).rejects.toThrow();
    await expect(inspectNovelPackage(pkg,signal,async()=>new Response('x'.repeat(1024*1024+1)))).rejects.toThrow();
  });
});
