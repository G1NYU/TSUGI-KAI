import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShellMessage } from '../src/lib/hosts/shell/bridge';

vi.mock('@lingui/core/macro', () => ({ t: (source: TemplateStringsArray) => source.join('') }));
vi.mock('../src/lib/hosts/shell/bridge', () => ({ appBridge: () => window.aiostreamsApp }));

import { prepareMusicNetworkTrack } from '../src/lib/hosts/shell/music-network';
import { browseWebDavMusic, connectWebDavMusic, disconnectWebDavMusic, webDavMusicStatus } from '../src/lib/hosts/shell/music-webdav';

function fixture() {
  let subscribed: ((message: ShellMessage) => void) | null = null;
  const send = vi.fn<(message:{type: string; request: string; action: unknown}) => void>();
  vi.stubGlobal('window', { aiostreamsApp: {
    platform: 'windows', nativeMusicAudio: true, musicNetwork: true, send,
    subscribe(listener: (message: ShellMessage) => void) {
      subscribed = listener;
      return () => { subscribed = null; };
    },
  } });
  function reply(data: unknown, error: string | null = null) {
    subscribed?.({ type: 'music-network-result', request: send.mock.lastCall![0].request, data, error });
  }
  return { send, reply, subscribed: () => subscribed };
}

afterEach(() => vi.unstubAllGlobals());

describe('read-only WebDAV sources in Music', () => {
  it('only carries caller credentials on explicit Connect; browses, prepares, and disconnects by opaque handle', async () => {
    const { send, reply } = fixture();
    const status = webDavMusicStatus(3);
    reply({ connected: false });
    expect(await status).toBe(false);

    const connect = connectWebDavMusic(3, 'https://nas.invalid/music/', 'fixture-user', 'fixture-private');
    reply({ entries: [{ id:'12', name:'Night Records', folder:true, href: 'https://unrelated.invalid/never-leave-native' }], truncated:false });
    expect(await connect).toEqual({ entries: [{ id:'12', name:'Night Records', folder:true }], truncated:false });
    const nested = browseWebDavMusic(3, '12');
    reply({ entries:[
      { id:'13', name:'Night Walk.m4a', folder:false, token:'never-trusted' },
      { id:'13', name:'Duplicate.m4a', folder:false },
      { id:'https://nas.invalid/music/file.m4a', name:'Not a capability.m4a', folder:false },
    ], truncated:false });
    expect(await nested).toEqual({ entries: [{ id:'13', name:'Night Walk.m4a', folder:false }], truncated:false });

    const play = prepareMusicNetworkTrack(3,'13',undefined,'webdav-prepare');
    const url = 'tsugi-network://' + 'fe'.repeat(16);
    reply({ url });
    expect(await play).toEqual({ url });
    const disconnect = disconnectWebDavMusic(3);
    reply(null);
    await disconnect;

    expect(send.mock.calls.map(([message]) => message.action)).toEqual([
      {kind:'webdav-status'},
      {kind:'webdav-connect', url:'https://nas.invalid/music/', username:'fixture-user', password:'fixture-private'},
      {kind:'webdav-browse', folder:'12'},
      {kind:'webdav-prepare', id:'13'},
      {kind:'webdav-disconnect'},
    ]);
  });

  it('does not trust an invalid list or a raw stream, and unsubscribes cancelled navigation', async () => {
    const { reply, subscribed } = fixture();
    const list = browseWebDavMusic(3, null);
    reply({ entries:[{ id:'1', name:'x', folder:false }], truncated:'false' });
    await expect(list).rejects.toThrow('invalid WebDAV listing');

    const play=prepareMusicNetworkTrack(3,'1',undefined,'webdav-prepare');
    reply({ url:'https://nas.invalid/private/token/never-trusted' });
    await expect(play).rejects.toThrow('Could not prepare');

    const cancel=new AbortController();
    const old=browseWebDavMusic(3,'1',cancel.signal);
    cancel.abort();
    await expect(old).rejects.toHaveProperty('name','AbortError');
    expect(subscribed()).toBeNull();
  });
});
