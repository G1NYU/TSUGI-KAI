import { describe,expect,it,vi } from 'vitest';
const bridge=vi.hoisted(()=>({appBridge:vi.fn(),ask:vi.fn()}));
vi.mock('../src/lib/hosts/shell/bridge',()=>bridge);
import { parseTsugiRelease,tsugiReleasePage,safeTsugiReleaseNotesLink,checkTsugiRelease,getTsugiReleaseSnapshot,subscribeTsugiRelease } from '../src/lib/hosts/shell/tsugi-release';
const row={latestTag:'v0.1.0',latestCommit:'a'.repeat(40),currentCommit:'a'.repeat(40),status:'same-build',packageBytes:1000,sha256:'b'.repeat(64),notes:'Official release'};
describe('Tsugi release discovery',()=>{
  it('shares confirmed metadata with subscribers and preserves it when a later check fails',async()=>{
    bridge.appBridge.mockReturnValue({platform:'windows',tsugiReleaseCheck:true});
    const newer={...row,currentCommit:'c'.repeat(40),status:'newer-release'};
    bridge.ask.mockResolvedValueOnce({data:newer});
    const listener=vi.fn();
    const unsubscribe=subscribeTsugiRelease(listener);
    try{
      const [first,second]=await Promise.all([checkTsugiRelease(),checkTsugiRelease()]);
      expect(first).toBe(second);
      expect(getTsugiReleaseSnapshot()).toBe(first);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(bridge.ask).toHaveBeenCalledTimes(1);
      bridge.ask.mockRejectedValueOnce(Error('offline'));
      await expect(checkTsugiRelease()).rejects.toThrow('offline');
      expect(getTsugiReleaseSnapshot()).toBe(first);
      expect(listener).toHaveBeenCalledTimes(1);
    }finally{unsubscribe();}
  });
  it('accepts only canonical release pages and exact build identity',()=>{
    expect(tsugiReleasePage(parseTsugiRelease(row))).toBe('https://github.com/G1NYU/TSUGI/releases/tag/v0.1.0');
    expect(parseTsugiRelease({...row,currentCommit:null,status:'unknown-build'}).status).toBe('unknown-build');
    expect(parseTsugiRelease({...row,currentCommit:'c'.repeat(40),status:'different-build'}).status).toBe('different-build');
    expect(parseTsugiRelease({...row,currentCommit:'c'.repeat(40),status:'newer-release'}).status).toBe('newer-release');
    expect(()=>parseTsugiRelease({...row,status:'newer-release'})).toThrow();
    expect(()=>parseTsugiRelease({...row,currentCommit:null,status:'newer-release'})).toThrow();
  });
  it('rejects invalid URLs, prerelease tags and inconsistent status',()=>{
    for(const invalid of [{...row,latestTag:'../evil'},{...row,latestTag:'v0.01.0'},{...row,latestTag:'v0.1.0-beta'},{...row,sha256:'bad'},{...row,packageBytes:-1},{...row,status:'different-build'},{...row,downloadUrl:'https://example.test/evil.zip'},{...row,notes:'x'.repeat(12001)}])
      expect(()=>parseTsugiRelease(invalid)).toThrow();
  });
});

describe('Tsugi installer session',()=>{
  it('accepts additive native metadata but only advertises a canonical installer for a proven upgrade',()=>{
    const newer={...row,currentCommit:'c'.repeat(40),status:'newer-release',currentVersion:'0.0.9',canDownload:true,packageName:'Tsugi-windows-x64-setup.exe'};
    expect(parseTsugiRelease(newer).currentVersion).toBe('0.0.9');
    expect(parseTsugiRelease(newer).canDownload).toBe(true);
    for(const invalid of [{...newer,status:'different-build'},{...newer,packageName:'Tsugi-windows-x64.zip'},{...newer,currentVersion:'0.0.9-preview'},{...newer,canDownload:'true'}])
      expect(()=>parseTsugiRelease(invalid)).toThrow('release-response');
  });
});

it('allows release notes links only in the current edition repository',()=>{
  const base='https://github.com/G1NYU/TSUGI';
  expect(safeTsugiReleaseNotesLink(base+'/releases/tag/v1.0.0')).toBe(base+'/releases/tag/v1.0.0');
  expect(safeTsugiReleaseNotesLink(base+'/commit/abc')).toBe(base+'/commit/abc');
  for(const unsafe of [
    'https://github.com/G1NYU/TSUGI-KAI/releases/tag/v1.0.0',
    base+'-lookalike/releases/tag/v1.0.0',
    base+'/../unrelated/releases/tag/v1.0.0',
    'https://github.com.example.test/G1NYU/TSUGI/releases',
    base.replace('github.com','someone@github.com')+'/releases',
    base.replace('https:','http:')+'/releases',
    '/G1NYU/TSUGI/releases',
    'javascript:alert(1)',
    'data:text/html,test',
  ])expect(safeTsugiReleaseNotesLink(unsafe)).toBe('');
});
