import { afterEach, describe, expect, it, vi } from 'vitest';
import { vaultBatch, vaultJob } from '../src/app/vault/native-job';
import { vaultClipboardLinks } from '../src/app/vault/clipboard-links';
import { forgetVaultVideoResume, rememberVaultVideoResume, vaultVideoResume } from '../src/app/vault/local-video-progress';

const media = 'https://media.example.org/my%20original%20video.mp4';
describe('Vault MP4 intake and exact offline resume', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('only enables direct, public HTTPS MP4 files for the explicit single-link path', () => {
    expect(() => vaultJob(media, 'vault-example')).toThrow();
    expect(() => vaultBatch(media, () => 'vault-example')).toThrow();
    expect(() => vaultClipboardLinks(media)).toThrow();
    expect(vaultClipboardLinks(media, true)).toEqual({input: media, batch: false});
    expect(vaultJob(media, 'vault-example', true).files).toEqual([
      { url: media, path: 'Vault/vault-example/my original video.mp4', kind: 'vault' },
    ]);
    for (const invalid of [
      'https://127.0.0.1/sample.mp4', 'https://[::1]/sample.mp4',
      'https://media.internal/sample.mp4', 'https://media.example.org:444/sample.mp4',
      'http://media.example.org/sample.mp4', 'https://a:b@media.example.org/sample.mp4',
      'https://media.example.org/sample.mp4?', 'https://media.example.org/sample.mp4#',
      'https://media.example.org/sample.mp4?token=fixture', 'https://media.example.org/live.m3u8',
    ]) expect(() => vaultJob(invalid, 'vault-example', true), invalid).toThrow();
  });

  it('saves only a bounded position for one job, never a URL, and clears on delete or finish', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value); },
    });
    rememberVaultVideoResume('vault-example', 8289.9, 60_000);
    rememberVaultVideoResume('vault-same-title', 9250, 60_000);
    rememberVaultVideoResume(media, 1000, 60_000);
    rememberVaultVideoResume('vault-example', 828, Infinity);
    expect(vaultVideoResume('vault-example')).toBe(8289);
    expect(vaultVideoResume('vault-same-title')).toBe(9250);
    expect(vaultVideoResume(media)).toBe(0);
    rememberVaultVideoResume('vault-example', 59_800, 60_000);
    expect(vaultVideoResume('vault-example')).toBe(0);
    forgetVaultVideoResume('vault-same-title');
    expect(vaultVideoResume('vault-same-title')).toBe(0);
    expect([...data.values()]).toEqual(['{}']);
  });
});
