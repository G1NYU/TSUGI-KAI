import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShellMessage } from '../src/lib/hosts/shell/bridge';

vi.mock('@lingui/core/macro', () => ({ t: (source: TemplateStringsArray) => source.join('') }));
vi.mock('../src/lib/hosts/shell/bridge', () => ({ appBridge: () => window.aiostreamsApp }));

import {
  connectMusicNetwork, disconnectMusicNetwork, musicNetworkStatus, prepareMusicNetworkTrack,
  searchMusicNetwork, supportsMusicNetwork,
} from '../src/lib/hosts/shell/music-network';

function shellMock() {
  const listeners = new Set<(message: ShellMessage) => void>();
  const send = vi.fn<(message:{type: string; request: string; action: unknown}) => void>();
  vi.stubGlobal('window', { aiostreamsApp: {
    platform: 'windows', nativeMusicAudio: true, musicNetwork: true, send,
    subscribe(listener: (message: ShellMessage) => void) { listeners.add(listener); return () => listeners.delete(listener); },
  } });
  function reply(data: unknown, error: string | null = null) {
    for (const listener of listeners) listener({ type: 'music-network-result', request: send.mock.lastCall![0].request, data, error });
  }
  return { send, reply, listeners };
}

afterEach(() => vi.unstubAllGlobals());

describe('explicit session-based music server bridge', () => {
  it('only reads status until connected and omits credentials from search, grants and disconnect', async () => {
    const { send, reply, listeners } = shellMock();
    const status = musicNetworkStatus(3);
    reply({ connected: false });
    expect(await status).toBe(false);
    const connect = connectMusicNetwork(3, 'https://music.test/location', 'private-key-fixture');
    reply(null);
    await connect;
    const search = searchMusicNetwork(3, 'Lakeside');
    reply({ tracks: [
      { id: 'one', title: 'Lakeside', artist: 'Rina', album: 'Water', duration: 195, streamURL: 'https://must-not-copy.test' },
      { id: 'one', title: 'Duplicate' }, { title: 'No ID' },
    ] });
    expect(await search).toEqual([{ id: 'one', title: 'Lakeside', artist: 'Rina', album: 'Water', duration: 195 }]);
    const play = prepareMusicNetworkTrack(3, 'one');
    const url = 'tsugi-network://' + 'be'.repeat(16);
    reply({ url });
    expect(await play).toEqual({ url });
    const disconnect = disconnectMusicNetwork(3);
    reply(null);
    await disconnect;

    expect(send.mock.calls.map(([message]) => message.action)).toEqual([
      {kind:'status'}, {kind:'connect', url:'https://music.test/location', apiKey:'private-key-fixture'},
      {kind:'search', query:'Lakeside'}, {kind:'prepare', id:'one'}, {kind:'disconnect'},
    ]);
    expect(listeners.size).toBe(0);
  });

  it('rejects raw stream URLs and ignores cancelled replies', async () => {
    const { reply, listeners } = shellMock();
    const prepare = prepareMusicNetworkTrack(3, 'one');
    reply({ url: 'https://music.test/stream?apiKey=private' });
    await expect(prepare).rejects.toThrow('Could not prepare');
    const controller = new AbortController();
    const search = searchMusicNetwork(3, 'old query', controller.signal);
    controller.abort();
    await expect(search).rejects.toHaveProperty('name', 'AbortError');
    reply({ tracks: [{ id:'another', title:'Stale' }] });
    expect(listeners.size).toBe(0);
  });

  it('fails closed outside the explicit Windows capability', async () => {
    expect(supportsMusicNetwork()).toBe(false);
    await expect(musicNetworkStatus(3)).rejects.toThrow('unavailable');
  });
});
