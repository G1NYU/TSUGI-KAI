import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { lookupMusicBrainzEditions, MusicBrainzUnavailable, supportsMusicBrainzEditions } from '@/lib/hosts/shell/musicbrainz';
import { musicBrainzCoverCandidate, type MusicBrainzEdition, type MusicBrainzEditions, type MusicBrainzMatch } from '@/lib/music/musicbrainz';
import { MusicArtwork } from './music-artwork';

export function MusicBrainzEditionLookup({ group }: { group: MusicBrainzMatch }) {
  const titleId = React.useId();
  const controller = React.useRef<AbortController | null>(null);
  const [status, setStatus] = React.useState<'idle' | 'pending' | 'busy' | 'error' | MusicBrainzEditions>('idle');
  const [selected, setSelected] = React.useState<MusicBrainzEdition>();
  const [missingCover, setMissingCover] = React.useState(false);
  const cannotLoad = React.useCallback(() => setMissingCover(true), []);
  React.useLayoutEffect(() => () => controller.current?.abort(), []);
  function cancel() {
    controller.current?.abort();
    controller.current = null;
    setStatus('idle');
  }
  async function load() {
    if (controller.current || typeof status === 'object') return;
    const active = new AbortController();
    controller.current = active;
    setStatus('pending');
    try {
      const result = await lookupMusicBrainzEditions(group, active.signal);
      if (!active.signal.aborted) setStatus(result);
    } catch (error) {
      if (!active.signal.aborted) setStatus(error instanceof MusicBrainzUnavailable && error.busy ? 'busy' : 'error');
    } finally {
      if (controller.current === active) controller.current = null;
    }
  }
  if (!supportsMusicBrainzEditions()) return null;
  const cover = selected && musicBrainzCoverCandidate({
    hasProviderArtwork: false, view: 'release', group, exactEdition: { releaseId: selected.id, releaseGroupId: group.id },
  });
  return <section className="mt-3" aria-labelledby={titleId}>
    <h3 id={titleId} className="oto-reference-collection-meta"><Trans>MusicBrainz editions</Trans></h3>
    {typeof status !== 'object' && <div className="flex flex-wrap gap-2">
      <button type="button" className="tsugi-read-action" aria-disabled={status === 'pending'} onClick={() => void load()}><Trans>Browse MusicBrainz editions</Trans></button>
      {status === 'pending' && <button type="button" className="tsugi-read-action" onClick={cancel}><Trans>Cancel editions lookup</Trans></button>}
    </div>}
    <p role="status" className="oto-reference-collection-meta">
      {status === 'pending' && <Trans>Looking up editions…</Trans>}
      {status === 'busy' && <Trans>MusicBrainz is busy. Try again in a moment.</Trans>}
      {status === 'error' && <Trans>MusicBrainz editions could not be loaded.</Trans>}
      {typeof status === 'object' && (status.editions.length === 0 ? <Trans>No editions are available from this lookup.</Trans>
        : <Trans>These are editions in this MusicBrainz group, not a match to your playback source.</Trans>)}
    </p>
    {typeof status === 'object' && status.limited && <p className="oto-reference-collection-meta"><Trans>More editions may be listed on MusicBrainz.</Trans></p>}
    {typeof status === 'object' && status.editions.length > 0 && <ul className="my-2 max-h-[34vh] space-y-2 overflow-y-auto">
      {status.editions.map((row, index) => {
        const ordinal = index + 1;
        return <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 break-words"><a className="underline" href={'https://musicbrainz.org/release/' + row.id} target="_blank" rel="noopener noreferrer">{row.title}</a>
            {(row.date || row.country || row.description) && <small className="block oto-reference-collection-meta">{[row.date, row.country, row.description].filter(Boolean).join(' · ')}</small>}
          </div>
          <button type="button" className="tsugi-read-action" aria-label={t`Preview artwork for edition ${ordinal}`}
            aria-pressed={selected?.id === row.id} onClick={() => { setMissingCover(false); setSelected(selected?.id === row.id ? undefined : row); }}><Trans>Preview cover</Trans></button>
        </li>;
      })}
    </ul>}
    {selected && cover && <div key={selected.id} data-ui="musicbrainz-edition-cover">
      {missingCover ? <p role="status" className="oto-reference-collection-meta"><Trans>No artwork is available for this edition.</Trans></p> : <figure>
        <MusicArtwork source={cover.url} target={500} loading="lazy" onUnavailable={cannotLoad}
          className="aspect-square size-32 object-cover tsugi-discovery-cover" />
        <figcaption className="mt-2 oto-reference-collection-meta"><Trans>Cover Art Archive · Selected MusicBrainz edition</Trans></figcaption>
      </figure>}
    </div>}
  </section>;
}
