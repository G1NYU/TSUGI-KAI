import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { catalogTrack, type EclipseCatalogItem, type EclipseTrack } from '@/lib/music/eclipse';
import { musicMoodGroups, musicMoodShelves, type MusicMood, type MusicMoodGroup } from '@/lib/music/mood-discovery';
import { requestYouTubeMusic } from '@/lib/hosts/shell/youtube-music';
import { BiDisc } from 'react-icons/bi';
import { MusicArtwork } from './music-artwork';
import { DiscoverLane, DiscoverCoverTile } from './discover-lane';

const coverArt = [
  ['christmas', /\b(christmas|holiday)\b/i],
  ['commute', /\bcommut\w*\b/i],
  ['gaming', /\bgam(?:ing|es?)\b/i],
  ['african', /\b(africa\w*|afrobeats?|amapiano)\b/i],
  ['arabic', /\b(arab\w*|middle eastern)\b/i],
  ['autumn', /\b(autumn|fall)\b/i],
  ['blues', /\bblues\b/i],
  ['indian', /\b(bollywood|indian|hindi)\b/i],
  ['dance', /\b(dance|disco)\b/i],
  ['decades', /\b(decades|throwback|oldies)\b/i],
  ['latin', /\b(latin\w*|reggaeton|salsa|bachata)\b/i],
  ['world', /\b(world|global)\b/i],
  ['sad', /\b(sad|heartbreak|melanchol\w*)\b/i],
  ['chill', /\b(chill|relax\w*|unwind|ambient|lo.fi|acoustic|easy|meditation)\b/i],
  ['energy', /\b(energ\w*|workout|fitness|train\w*|running)\b/i],
  ['focus', /\b(focus|study|work|productivity)\b/i],
  ['feel-good', /\b(feel.good|happy|happiness|morning|upbeat)\b/i],
  ['romance', /\b(romance|romantic|love|r\s*(?:&|and)\s*b|soul)\b/i],
  ['party', /\b(party|celebrat\w*)\b/i],
  ['sleep', /\b(sleep|night|bedtime|dream\w*)\b/i],
  ['hip-hop', /\b(hip.hop|rap)\b/i],
  ['rock', /\b(rock|metal|punk|alternative|grunge|indie)\b/i],
  ['jazz', /\bjazz\b/i],
  ['classical', /\b(classical|piano|opera|orchestra\w*|soundtracks?)\b/i],
  ['electronic', /\b(electronic|edm|house|techno|dubstep)\b/i],
  ['country', /\b(country|folk|bluegrass|americana)\b/i],
  ['pop', /\b(pop|hits|k.pop|j.pop)\b/i],
] as const;

function CategoryArtwork({ title, cover }: { title: string; cover?: string }) {
  if (cover) return <img src={'/design/oto/categories/' + cover + '.webp'} alt="" loading="lazy" decoding="async" draggable={false}/>;
  // Unmapped provider labels get original, resolution-independent artwork,
  // not a repeated stock photo from an unrelated category.
  const hue = Array.from(title).reduce((sum, char) => (sum * 31 + (char.codePointAt(0) ?? 0)) % 360, 0);
  const words = title.match(/[\p{L}\p{N}]+/gu) ?? [];
  const initials = (words.length > 1 ? words.slice(0, 2).map(word => Array.from(word)[0]) : Array.from(words[0] ?? title).slice(0, 2)).join('').toLocaleUpperCase();
  return <span aria-hidden className="oto-category-label-art" style={{'--category-hue':hue} as React.CSSProperties}>{initials}</span>;
}

export function MoodExplorer({ onOpen, onPlay, needsMatch = false }: {
  needsMatch?: boolean;
  onOpen(item: EclipseCatalogItem): void;
  onPlay(track: EclipseTrack): void;
}) {
  const titleId = React.useId();
  const controller = React.useRef<AbortController | null>(null);
  const browseButton = React.useRef<HTMLButtonElement>(null);
  const browseFocus = React.useRef<HTMLButtonElement | null>(null);
  const topicButtons = React.useRef(new Map<string, HTMLButtonElement>());
  const resultTitle = React.useRef<HTMLHeadingElement>(null);
  const [groups, setGroups] = React.useState<MusicMoodGroup[]>();
  const [selected, setSelected] = React.useState<MusicMood>();
  const [shelves, setShelves] = React.useState<ReturnType<typeof musicMoodShelves>>([]);
  const [status, setStatus] = React.useState<'idle' | 'pending' | 'error'>('idle');
  React.useLayoutEffect(() => {
    const launcher = browseFocus.current;
    browseFocus.current = null;
    // The launcher only unmounts if there are categories. Leave focus alone
    // if the listener moved to another control while loading.
    if (!launcher || (document.activeElement !== launcher && document.activeElement !== document.body)) return;
    const first = groups?.[0]?.items[0];
    if (first) topicButtons.current.get(first.token)?.focus();
  }, [groups]);
  function back() {
    controller.current?.abort();
    controller.current = null;
    setStatus('idle');
    setSelected(undefined);
    setShelves([]);
    const previous = selected?.token;
    if (previous) {
      requestAnimationFrame(() => topicButtons.current.get(previous)?.focus());
    }
  }
  const load = React.useCallback(async (topic?: MusicMood) => {
    if (controller.current && !topic) return;
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setStatus('pending');
    setSelected(topic);
    setShelves([]);
    try {
      const result = await requestYouTubeMusic(topic ? 'mood-page' : 'mood-list', topic?.token ?? '', active.signal);
      if (active.signal.aborted) return;
      if (topic) {
        setShelves(musicMoodShelves(result));
        requestAnimationFrame(() => { if (!active.signal.aborted) resultTitle.current?.focus(); });
      } else {
        const categories = musicMoodGroups(result);
        const launcher = browseButton.current;
        if (categories.length && launcher === document.activeElement) browseFocus.current = launcher;
        setGroups(categories);
      }
      setStatus('idle');
    } catch {
      if (!active.signal.aborted) {
        if (!topic) setGroups([]);
        setStatus('error');
      }
    } finally {
      if (controller.current === active) controller.current = null;
    }
  }, []);
  React.useEffect(() => {
    void load();
    return () => { controller.current?.abort(); controller.current = null; };
  }, [load]);

  const usedCovers = new Set<string>();
  return <section aria-labelledby={titleId} className="oto-mood-explorer">
    <div className="oto-discover-lane-header">
      <h3 id={titleId} className="text-xl font-semibold"><Trans>Moods &amp; genres</Trans></h3>
      {!groups?.length && (status==='error'||groups!==undefined) && <button ref={browseButton} type="button" className="oto-discover-text-action" aria-disabled={status === 'pending'} onClick={() => void load()}><Trans>Try again</Trans></button>}
      {selected && <button type="button" className="oto-discover-text-action" onClick={back}><Trans>Back to moods &amp; genres</Trans></button>}
    </div>
    <p className="text-sm text-[--tsugi-muted]"><Trans>Categories from YouTube Music. Browsing won’t change what’s playing.</Trans></p>
    {status === 'pending' && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Loading categories…</Trans></p>}
    {status === 'error' && <p role="alert" className="text-sm text-[--tsugi-muted]"><Trans>YouTube Music couldn’t load this view.</Trans>
      {selected && <button type="button" className="oto-discover-text-action" onClick={() => void load(selected)}><Trans>Try again</Trans></button>}
    </p>}
    {groups && (groups.length ? groups.map((group, index) => {
      const key = group.title + ':' + index;
      return <section key={key} aria-label={group.title} className="oto-mood-group">
        <DiscoverLane heading={group.title} level="h4">
          {group.items.map(topic => {
            const name = topic.title.normalize('NFKC');
            const cover = coverArt.find(([, pattern]) => pattern.test(name))?.[0];
            const artwork = cover && !usedCovers.has(cover) ? cover : undefined;
            if (artwork) usedCovers.add(artwork);
            return <button key={topic.token} type="button" title={topic.title}
              data-music-nav-key={'mood-topic:' + topic.token}
              ref={node => { if (node) topicButtons.current.set(topic.token, node); else topicButtons.current.delete(topic.token); }}
              className="oto-discover-tile oto-mood-topic" aria-pressed={selected?.token === topic.token}
              onClick={() => { if (selected?.token !== topic.token || status === 'error') void load(topic); }}>
              <DiscoverCoverTile playable={false}>
                <CategoryArtwork title={topic.title} cover={artwork}/>
              </DiscoverCoverTile>
              <strong className="oto-discover-tile-caption">{topic.title}</strong>
            </button>;
          })}
        </DiscoverLane>
      </section>;
    }) : status === 'idle' && <p className="text-sm text-[--tsugi-muted]"><Trans>No categories are available right now.</Trans></p>)}
    {selected && <div className="oto-mood-results">
      <h4 ref={resultTitle} tabIndex={-1} className="text-lg font-semibold">{selected.title}</h4>
      {status === 'idle' && !shelves.length && <p className="text-sm text-[--tsugi-muted]"><Trans>No tracks or collections are available for this category.</Trans></p>}
      {shelves.map(({ definition, items }) => <section key={definition.id} className="mt-4" aria-label={definition.name}>
        <DiscoverLane heading={definition.name} level="h5">
          {items.map(item => {
            const name = item.title;
            return <button key={item.id} className="oto-discover-tile scroll-mb-40" type="button"
              data-music-nav-key={'mood-result:' + definition.id + ':' + item.id}
              aria-label={item.type === 'track' ? (needsMatch ? t`Find playable match for ${name}` : t`Play ${name}`) : t`Open ${name}`}
              onClick={() => item.type === 'track' ? onPlay(catalogTrack(item)) : onOpen(item)}>
              <DiscoverCoverTile playable={item.type === 'track' && !needsMatch}><span className="tsugi-library-cover">
                {item.artworkURL ? <MusicArtwork source={item.artworkURL} target={384} loading="lazy" className="size-full object-cover" /> : <BiDisc aria-hidden />}
              </span></DiscoverCoverTile>
              <strong className="oto-discover-tile-caption">{item.title}</strong>{item.artist && <small className="oto-discover-tile-caption">{item.artist}</small>}
            </button>;
          })}
        </DiscoverLane>
      </section>)}
    </div>}
  </section>;
}
