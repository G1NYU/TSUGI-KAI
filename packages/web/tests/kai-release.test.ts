import {describe,expect,it,vi} from 'vitest';
vi.mock('../src/lib/edition',()=>({kaiEdition:true}));
vi.mock('../src/lib/hosts/shell/bridge',()=>({appBridge:vi.fn(),ask:vi.fn()}));
import {parseTsugiRelease,tsugiReleasePage} from '../src/lib/hosts/shell/tsugi-release';

describe('Kai updater edition isolation',()=>{
  const row={latestTag:'v1.0.0',latestCommit:'a'.repeat(40),currentCommit:'c'.repeat(40),status:'newer-release',packageBytes:1000,sha256:'b'.repeat(64),notes:'Kai release',canDownload:true};
  it('accepts only Kai assets and points to the exact Kai tag',()=>{
    const valid=parseTsugiRelease({...row,packageName:'Tsugi-Kai-windows-x64-setup.exe'});
    expect(tsugiReleasePage(valid)).toBe('https://github.com/G1NYU/TSUGI-KAI/releases/tag/v1.0.0');
    expect(()=>parseTsugiRelease({...row,packageName:'Tsugi-windows-x64-setup.exe'})).toThrow('release-response');
    expect(()=>parseTsugiRelease({...row,packageName:'Tsugi-Kai-windows-x64.zip'})).toThrow('release-response');
    expect(parseTsugiRelease({...row,canDownload:false,packageName:'Tsugi-Kai-windows-x64.zip'}).packageName).toBe('Tsugi-Kai-windows-x64.zip');
  });
});
