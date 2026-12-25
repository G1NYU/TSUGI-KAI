import { describe, expect, it } from 'vitest';
import { defaults, kaiAppearanceProfile, normalizeAppearance, appearanceStyle } from '../src/components/shell/watch-preferences';

describe('Kai Home appearance profiles', () => {
  it('scopes a stable preference to the exact server and account without exposing either identifier in the storage key', () => {
    const first=kaiAppearanceProfile('https://fixture.invalid/private-config','account-a');
    expect(first).toMatch(/^kai:[a-f0-9]{64}$/);
    expect(kaiAppearanceProfile('https://fixture.invalid/private-config','account-a')).toBe(first);
    expect(kaiAppearanceProfile('https://fixture.invalid/private-config','account-b')).not.toBe(first);
    expect(kaiAppearanceProfile('https://other.invalid/private-config','account-a')).not.toBe(first);
    expect(first).not.toContain('private-config');
    expect(first).not.toContain('account-a');
  });
  it('keeps bounded, validated appearance geometry and ignores corrupted stored fields', () => {
    expect(normalizeAppearance(null)).toEqual(defaults);
    expect(normalizeAppearance({tv:true,size:4,radius:40,effect:1,quality:2,focus:true,dock:true,heading:32,player:40,series:false})).toMatchObject({tv:true,size:4,radius:40,effect:1,quality:2,focus:true,dock:true,heading:32,player:40,series:false});
    expect(normalizeAppearance({size:100,radius:-1,quality:9,player:0,series:'false',tv:'true'})).toEqual(defaults);
    expect(appearanceStyle(normalizeAppearance({size:4,radius:40,heading:32}))).toMatchObject({'--watch-radius':'40px','--watch-heading':'32px'});
  });
});
