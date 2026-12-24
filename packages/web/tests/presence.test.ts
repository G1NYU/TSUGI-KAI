import { describe, expect, it } from 'vitest';
import { musicPresenceArtwork, publicPresenceArtwork, watchPresenceArtwork } from '../src/lib/presence-artwork';
import {
  defaultPresencePreferences, parsePresencePreferences, PRESENCE_MEDIA, publicPresence, TSUGI_DISCORD_APPLICATION_ID,
  publicPresenceText, selectMediaPresence, sharesPresence, validApplicationId,
  type MediaPresence,
} from '../src/lib/presence-model';

const sample = (media: MediaPresence['media']): MediaPresence => ({
  media, title: 'Original fixture title', subtitle: 'Chapter or artist', imdb: 'tt1234567',
  position: 1000, duration: 90000, paused: false, browsing: false,
});

describe('Discord artwork is a public playback-only projection', () => {
  const backdrop = 'https://image.tmdb.org/t/p/w1280/Title_A.jpg';
  const episode = 'https://image.tmdb.org/t/p/w300/Episode_A.jpg';
  const anime = 'https://cdn.myanimelist.net/images/anime/1524/episode-b.webp';
  const thumb = 'https://i.ytimg.com/vi/ls2JK6x6ycs/hqdefault.jpg';
  const webP = 'https://i.ytimg.com/vi_webp/ls2JK6x6ycs/maxresdefault.webp';
  const album = 'https://lh3.googleusercontent.com/AB_c-z9=w544-h544-l90-rj';
  const soundcloud = 'https://i1.sndcdn.com/artworks-fixture-t500x500.jpg';
  const spotify = 'https://i.scdn.co/image/ab67616d0000b2730123456789abcdef01234567';
  const deezer = 'https://e-cdns-images.dzcdn.net/images/cover/0123456789abcdef0123456789abcdef/500x500-000000-80-0-0.jpg';
  const archive = 'https://coverartarchive.org/release/4339a21f-e1ad-4538-a36e-6cab33f30b45/front-500';

  it('accepts known image paths, restricted by media and selected privacy state', () => {
    for (const artwork of [backdrop, anime, 'https://media.kitsu.io/anime/poster_images/293/Fx.webp',
      'https://images.metahub.space/poster/large/tt1234567/img']) {
      expect(selectMediaPresence(enabled(), [{ ...sample('video'), artwork }])?.artwork).toBe(artwork);
      expect(publicPresence({ ...sample('music'), artwork })).not.toHaveProperty('artwork');
    }
    for (const artwork of [thumb, webP, album, 'https://yt3.ggpht.com/AB_c-z9',
      'https://yt3.googleusercontent.com/AB_c-z9', soundcloud, spotify, deezer, archive]) {
      expect(publicPresence({ ...sample('music'), artwork }).artwork).toBe(artwork);
      expect(publicPresence({ ...sample('video'), artwork })).not.toHaveProperty('artwork');
    }
    for (const media of ['manga', 'books'] as const)
      expect(publicPresence({ ...sample(media), artwork: backdrop })).not.toHaveProperty('artwork');
    expect(publicPresence({ ...sample('video'), artwork: backdrop, browsing: true })).not.toHaveProperty('artwork');
    expect(selectMediaPresence({ ...enabled(), privateMode: true }, [{ ...sample('video'), artwork: backdrop }])).toBeNull();
  });

  it('does not send credentials, signatures, arbitrary hosts, serialized files or unrecognized paths', () => {
    for (const value of [
      backdrop + '?token=private', backdrop + '#private', backdrop + '\n', backdrop.replace('.jpg', '%2Ejpg'),
      backdrop.replace('tmdb.org', 'tmdb.org:443'), backdrop.replace('image.', 'user:secret@image.'),
      backdrop.replace('/t/p/', '/t/./p/'), backdrop.replace('/t/p/', '/t/../t/p/'),
      backdrop.replace('/t/p/', '/t//p/'), backdrop.replace('/t/p/', '/t\\p/'),
      backdrop.replace('https://', 'http://'), backdrop.replace('https://', 'HTTPS://'),
      backdrop.replace('tmdb.org', 'tmdb.org.example'), 'https://127.0.0.1/art.jpg',
      'file:///home/will/private-cover.jpg', 'blob:https://example.invalid/art', 'data:image/png;base64,private',
      'https://image.tmdb.org/t/p/w666/title.jpg', 'https://cdn.myanimelist.net/images/anime/42/title.svg',
      archive + '/redirect', spotify + '?token=private', deezer.replace('500x500', 'original'),
      thumb + '?sqp=signed&rs=private', thumb.replace('ls2JK6x6ycs', 'wrong'), thumb.replace('hqdefault', 'redirect'),
      album.replace('/AB_', '/redirect/AB_'), album.replace('/AB_', '/éB_'), album + 'a'.repeat(512),
      soundcloud.replace('/artworks', '/oauth'), soundcloud.replace('artworks-', 'avatar-'),
      'https://i1.sndcdn.com./artworks-fixture.jpg', undefined, false,
    ]) {
      expect(publicPresenceArtwork('video', value)).toBeUndefined();
      expect(publicPresenceArtwork('music', value)).toBeUndefined();
    }
  });

  it('uses the exact playing episode still and falls back without carrying prior episode art', () => {
    const playback = { videoId: 'episode-a', episodeArtwork: { videoId: 'episode-a', url: episode }, titleArtwork: backdrop,
      videos: [{ id: 'episode-a', thumbnail: backdrop }, { id: 'episode-b', thumbnail: anime }, { id: 'episode-c', thumbnail: anime + '?token=private' }] };
    expect(watchPresenceArtwork(playback)).toBe(episode);
    expect(watchPresenceArtwork({ ...playback, videoId: 'episode-b' })).toBe(anime);
    expect(watchPresenceArtwork({ ...playback, videoId: 'episode-c' })).toBe(backdrop);
    expect(watchPresenceArtwork({ videoId: 'movie', videos: [], titleArtwork: 'https://addon.invalid/title.jpg', fallback: backdrop })).toBe(backdrop);
  });

  it('uses catalogue covers, canonicalizes YouTube resize thumbnails, and derives exact YouTube art when needed', () => {
    const pick = (provider: Parameters<typeof musicPresenceArtwork>[0]['provider'], trackId: string, ...artworks: string[]) =>
      musicPresenceArtwork({ provider, trackId, artworks });
    expect(pick('youtube-music', 'ls2JK6x6ycs', album, thumb)).toBe(album);
    expect(pick('youtube-music', 'ls2JK6x6ycs', archive, thumb)).toBe(archive);
    expect(pick('youtube-music', 'ls2JK6x6ycs', album + '?private=1')).toBe(thumb);
    expect(pick('youtube-music', 'not-an-id', soundcloud)).toBeUndefined();
    expect(pick('soundcloud', 'fixture:id', thumb, soundcloud)).toBe(soundcloud);
    const resized = thumb.replace('hqdefault', 'mqdefault') + '?sqp=-oaymwEc&rs=ABcDeF9';
    for (const cover of [spotify, deezer, archive, soundcloud, album])
      expect(pick('eclipse', 'addon:1', 'https://private.addon.test/image.jpg', cover)).toBe(cover);
    expect(pick('eclipse', 'addon:1', resized)).toBe(thumb);
    expect(pick('eclipse', 'addon:1', resized + '&token=private', spotify + '?private=1',
      'https://private.addon.test/image.jpg')).toBeUndefined();
    expect(pick('eclipse', 'ls2JK6x6ycs')).toBeUndefined();
    expect(pick(undefined, 'ls2JK6x6ycs', spotify, archive, thumb)).toBeUndefined();
  });
});
const enabled = () => defaultPresencePreferences();

describe('automatic Discord sharing with explicit privacy controls', () => {
  it('enables fresh setup but fails closed on malformed stored consent', () => {
    for (const value of [null, undefined, true, { playing: true }, { enabled: true }, { enabled: 'true' }]) {
      const p = parsePresencePreferences(value);
      for (const media of PRESENCE_MEDIA) expect(sharesPresence(p, media)).toBe(false);
    }
    expect(defaultPresencePreferences().enabled).toBe(true);
    expect(selectMediaPresence(defaultPresencePreferences(), [sample('music')])?.media).toBe('music');
  });
  it('uses the registered identity and preserves stored opt-out and media choices', () => {
    const defaults = defaultPresencePreferences();
    expect(defaults.applicationId).toBe('1575822403211362365');
    expect(validApplicationId(TSUGI_DISCORD_APPLICATION_ID)).toBe(true);
    expect(parsePresencePreferences({ ...defaults, applicationId: '', enabled: true, privateMode: true })).toMatchObject({
      applicationId: TSUGI_DISCORD_APPLICATION_ID, enabled: false, privateMode: true,
    });
    expect(parsePresencePreferences(enabled())).toEqual(enabled());
    expect(parsePresencePreferences({ ...defaults, applicationId: '123456789012345678', enabled: false, media: { ...defaults.media, manga: false } })).toMatchObject({
      applicationId: TSUGI_DISCORD_APPLICATION_ID, enabled: false, media: { manga: false },
    });
    expect(parsePresencePreferences({ ...defaults, applicationId: '123456789012345678' })).toEqual(defaults);
  });
  it('watching outranks background music but video browsing does not', () => {
    const music = sample('music'), video = sample('video'), manga = sample('manga');
    for (const candidates of [[music, video, manga], [video, manga, music]]) {
      expect(selectMediaPresence(enabled(), candidates)?.media).toBe('video');
    }
    expect(selectMediaPresence(enabled(), [music, { ...video, browsing: true }])?.media).toBe('music');
    expect(selectMediaPresence(enabled(), [music, video])?.media).toBe('video');
    expect(selectMediaPresence(enabled(), [music])?.media).toBe('music');
  });
  it('requires a valid application identity without rounding snowflakes', () => {
    for (const id of ['', '123', '123456789012345678x', '123456789012345678 ', '00000000000000000', '18446744073709551616']) expect(validApplicationId(id)).toBe(false);
    expect(validApplicationId('123456789012345678')).toBe(true);
    expect(validApplicationId('18446744073709551615')).toBe(true);
    expect(parsePresencePreferences({ ...enabled(), applicationId: 'bad' }).enabled).toBe(false);
    expect(parsePresencePreferences({ ...enabled(), accessToken: 'secret' })).toEqual(enabled());
  });
  it('private mode blocks every media and per-media controls are independent', () => {
    for (const media of PRESENCE_MEDIA) {
      expect(sharesPresence(enabled(), media)).toBe(true);
      expect(sharesPresence({ ...enabled(), privateMode: true }, media)).toBe(false);
      const p = enabled(); p.media[media] = false;
      expect(sharesPresence(p, media)).toBe(false);
      for (const other of PRESENCE_MEDIA.filter(value => value !== media)) expect(sharesPresence(p, other)).toBe(true);
    }
  });
  it('visible reading outranks background music and closing it restores music', () => {
    const candidates = new Map([['music', sample('music')], ['manga', sample('manga')]]);
    expect(selectMediaPresence(enabled(), candidates.values())?.media).toBe('manga');
    candidates.delete('manga');
    expect(selectMediaPresence(enabled(), candidates.values())?.media).toBe('music');
    candidates.set('books', sample('books'));
    const p = enabled(); p.media.books = false;
    expect(selectMediaPresence(p, candidates.values())?.media).toBe('music');
    candidates.clear(); expect(selectMediaPresence(enabled(), candidates.values())).toBeNull();
  });
  it('projects the fixed light-novel selector only for active Books presence', () => {
    const novel: MediaPresence = { ...sample('books'), lightNovel: true, artwork: 'https://private.invalid/cover.png' };
    const projected = publicPresence(novel);
    expect(projected.lightNovel).toBe(true);
    expect(projected).not.toHaveProperty('artwork');
    expect(publicPresence(sample('books'))).not.toHaveProperty('lightNovel');
    expect(publicPresence({ ...novel, browsing: true })).not.toHaveProperty('lightNovel');
    for (const media of ['video', 'music', 'manga'] as const)
      expect(publicPresence({ ...novel, media })).not.toHaveProperty('lightNovel');
    expect(selectMediaPresence(enabled(), [sample('music'), novel])?.lightNovel).toBe(true);
    expect(selectMediaPresence({ ...enabled(), privateMode: true }, [novel])).toBeNull();
    const disabled = enabled(); disabled.media.books = false;
    expect(selectMediaPresence(disabled, [novel])).toBeNull();
  });
  it('projects only public metadata, bounds fields and removes URLs or paths in titles', () => {
    const p = publicPresence({ ...sample('music'), artwork: 'https://secret.invalid', sourceId: 'private', file: 'private' } as MediaPresence);
    expect(Object.keys(p).sort()).toEqual(['media','title','subtitle','imdb','position','duration','paused','browsing'].sort());
    expect(p.imdb).toBeNull();
    for (const value of ['https://private.invalid?token=secret', 'C:\\Users\\private\\file.mp3', 'C:/Users/private/file.mp3',
      '  c:/Users/private/file.mp3  ', '/Users/private/book.pdf', '  /Users/private/book.pdf', '\t/Users/private/book.pdf\n',
      '\u0001/Users/private/book.pdf', 'C\u0001:/Users/private/file.mp3', '\\Users\\private', '\\\\private\\share', 'password=secret']) expect(publicPresenceText(value)).toBe('Private title');
    expect(publicPresenceText('Title\nwith\tcontrols')).toBe('Titlewithcontrols');
    expect(publicPresenceText('  AC/DC  ')).toBe('AC/DC');
    expect(publicPresenceText('  Chapter 1: Opening  ')).toBe('Chapter 1: Opening');
    expect(Array.from(publicPresenceText('🎵'.repeat(200)))).toHaveLength(128);
    expect(publicPresence({ ...sample('music'), position: NaN, duration: Infinity })).toMatchObject({ position: 0, duration: null });
    expect(publicPresence({ ...sample('video'), position: 100000, duration: 90000 })).toMatchObject({ position: 90000, duration: 90000 });
    expect(publicPresence({ ...sample('video'), imdb: 'tt?token=secret' }).imdb).toBeNull();
  });
});
