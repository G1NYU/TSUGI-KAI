import React from 'react';
import { Trans } from '@lingui/react/macro';
import { lookupMusicBrainzAppearances, MusicBrainzUnavailable, supportsMusicBrainzAppearances } from '@/lib/hosts/shell/musicbrainz';
import type { MusicBrainzEdition, MusicBrainzMatch } from '@/lib/music/musicbrainz';

export function MusicBrainzAppearanceLookup({ artist }: { artist: MusicBrainzMatch }) {
  const titleId = React.useId();
  const controller = React.useRef<AbortController | null>(null);
  const [offset, setOffset] = React.useState<number | null>(0);
  const [results, setResults] = React.useState<MusicBrainzEdition[]>([]);
  const [phase, setPhase] = React.useState<'idle' | 'pending' | 'busy' | 'error'>('idle');
  const [limited, setLimited] = React.useState(false);
  React.useLayoutEffect(() => () => controller.current?.abort(), []);
  function cancel() {
    controller.current?.abort();
    controller.current = null;
    setPhase('idle');
  }
  async function load() {
    if (controller.current || offset === null) return;
    const active = new AbortController();
    controller.current = active;
    setPhase('pending');
    try {
      const page = await lookupMusicBrainzAppearances(artist, offset, active.signal);
      if (active.signal.aborted) return;
      setResults(old => [...new Map([...old, ...page.releases].map(item => [item.id, item])).values()]);
      setOffset(page.next);
      setLimited(page.limited);
      setPhase('idle');
    } catch (error) {
      if (!active.signal.aborted) setPhase(error instanceof MusicBrainzUnavailable && error.busy ? 'busy' : 'error');
    } finally {
      if (controller.current === active) controller.current = null;
    }
  }
  if (!supportsMusicBrainzAppearances()) return null;

  return <section className="mt-3" aria-labelledby={titleId}>
    <h3 id={titleId} className="oto-reference-collection-meta"><Trans>MusicBrainz appearances</Trans></h3>
    {(offset !== 0 || results.length > 0) && <p className="oto-reference-collection-meta">
      <Trans>Releases with a track credit for this artist, but not a whole-release credit.</Trans>
    </p>}
    {!!results.length && <ul className="my-2 max-h-[34vh] space-y-2 overflow-y-auto">
      {results.map(row => <li key={row.id} className="break-words">
        <a className="underline" href={'https://musicbrainz.org/release/' + row.id} target="_blank" rel="noopener noreferrer">{row.title}</a>
        {(row.date || row.country || row.description) && <small className="block oto-reference-collection-meta">
          {[row.date, row.country, row.description].filter(Boolean).join(' · ')}
        </small>}
      </li>)}
    </ul>}
    {offset !== null && <div className="flex flex-wrap gap-2">
      <button type="button" className="tsugi-read-action" aria-disabled={phase === 'pending'} onClick={() => void load()}>
        {offset === 0 ? <Trans>Browse MusicBrainz appearances</Trans> : <Trans>Load more appearances</Trans>}
      </button>
      {phase === 'pending' && <button type="button" className="tsugi-read-action" onClick={cancel}><Trans>Cancel appearances lookup</Trans></button>}
    </div>}
    <p role="status" className="oto-reference-collection-meta">
      {phase === 'pending' && <Trans>Looking up appearances…</Trans>}
      {phase === 'error' && <Trans>MusicBrainz appearances could not be loaded.</Trans>}
      {phase === 'busy' && <Trans>MusicBrainz is busy. Try again in a moment.</Trans>}
      {phase === 'idle' && offset === null && !results.length && <Trans>No track appearances are listed.</Trans>}
      {limited && <Trans>Showing a limited set. More appearances may be listed on MusicBrainz.</Trans>}
    </p>
  </section>;
}
