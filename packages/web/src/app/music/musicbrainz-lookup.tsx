import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { lookupMusicBrainz, lookupMusicBrainzCredits, MusicBrainzUnavailable, supportsMusicBrainzCredits } from '@/lib/hosts/shell/musicbrainz';
import { musicBrainzCoverCandidate, type MusicBrainzCredit, type MusicBrainzMatch, type MusicBrainzQuery } from '@/lib/music/musicbrainz';
import { MusicArtwork } from './music-artwork';
import { MusicBrainzEditionLookup } from './musicbrainz-editions';
import { MusicBrainzAppearanceLookup } from './musicbrainz-appearances';

type Status = 'idle' | 'pending' | 'empty' | 'error' | 'busy' | MusicBrainzMatch;

/** Supplementary metadata only. Never replaces an album, cover or playback ID. */
export function MusicBrainzLookup({ lookup, mayShowGroupCover = false }: { lookup: MusicBrainzQuery; mayShowGroupCover?: boolean }) {
  const [status, setStatus] = React.useState<Status>('idle');
  const [coverRequested, setCoverRequested] = React.useState(false);
  const [coverUnavailable, setCoverUnavailable] = React.useState(false);
  const album = lookup.kind === 'release-group';
  const artist = lookup.kind === 'artist';
  const prompt = album ? t`Look up album on MusicBrainz` : artist ? t`Look up artist on MusicBrainz` : t`Look up recording on MusicBrainz`;
  const resultLabel = album ? t`Open album group on MusicBrainz` : artist ? t`Open artist on MusicBrainz` : t`Open recording on MusicBrainz`;
  const noMatch = album ? t`No unambiguous album match found.` : artist ? t`No unambiguous artist match found.` : t`No unambiguous recording match found.`;
  const groupCover = typeof status === 'object' && mayShowGroupCover
    ? musicBrainzCoverCandidate({ hasProviderArtwork: false, view: 'release-group', group: status }) : undefined;
  React.useEffect(() => {
    if (!groupCover) { setCoverRequested(false); setCoverUnavailable(false); }
  }, [groupCover?.url]);
  const onCoverUnavailable = React.useCallback(() => setCoverUnavailable(true), []);
  const controller = React.useRef<AbortController | null>(null);
  const descriptionId = React.useId();
  React.useLayoutEffect(() => () => controller.current?.abort(), []);
  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    setStatus('idle');
  };
  async function search() {
    if (controller.current || typeof status === 'object') return;
    const active = new AbortController();
    controller.current = active;
    setStatus('pending');
    try {
      const match = await lookupMusicBrainz(lookup, active.signal);
      if (!active.signal.aborted) setStatus(match ?? 'empty');
    } catch (error) {
      if (!active.signal.aborted) setStatus(error instanceof MusicBrainzUnavailable && error.busy ? 'busy' : 'error');
    } finally {
      if (controller.current === active) controller.current = null;
    }
  }
  return <section className="mt-4" data-ui="musicbrainz-lookup">
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="tsugi-read-action" aria-describedby={descriptionId}
        aria-disabled={status === 'pending' || typeof status === 'object'} onClick={() => void search()}>
        {prompt}
      </button>
      {status === 'pending' && <button type="button" className="tsugi-read-action" onClick={cancel}><Trans>Cancel lookup</Trans></button>}
      {typeof status === 'object' && <a className="tsugi-read-action underline" href={'https://musicbrainz.org/' + status.kind + '/' + status.id}
        target="_blank" rel="noopener noreferrer">{resultLabel}</a>}
      {groupCover && !coverRequested && <button type="button" className="tsugi-read-action" onClick={() => setCoverRequested(true)}>
        <Trans>Show group cover</Trans>
      </button>}
    </div>
    <p id={descriptionId} className="oto-reference-collection-meta">
      {album ? <Trans>Sends this album’s title and artist only. Playback stays with your current source.</Trans>
        : artist ? <Trans>Sends only the artist’s name.</Trans>
          : lookup.kind === 'recording' && lookup.isrc ? <Trans>Sends only the recording code (ISRC).</Trans>
            : <Trans>Sends only the track title and credited artist.</Trans>}
    </p>
    <p role="status" className="oto-reference-collection-meta">
      {status === 'pending' && <Trans>Looking up metadata…</Trans>}
      {status === 'empty' && noMatch}
      {status === 'busy' && <Trans>MusicBrainz is busy. Try again in a moment.</Trans>}
      {status === 'error' && <Trans>MusicBrainz lookup is unavailable. Try again.</Trans>}
      {typeof status === 'object' && (album ? <Trans>Album group found. This does not identify a specific edition.</Trans> : <Trans>Exact catalogue match found.</Trans>)}
    </p>
    {typeof status === 'object' && status.kind === 'release-group' && <MusicBrainzEditionLookup key={status.id} group={status} />}
    {typeof status === 'object' && status.kind === 'artist' && <MusicBrainzAppearanceLookup key={status.id} artist={status} />}
    {typeof status === 'object' && status.kind === 'recording' && supportsMusicBrainzCredits() &&
      <RecordingCredits key={status.id} recording={status} />}
    {groupCover && coverRequested && <div className="mt-3" data-ui="musicbrainz-group-cover">
      {coverUnavailable ? <p role="status" className="oto-reference-collection-meta"><Trans>No group cover is available.</Trans></p>
        : <figure>
            <MusicArtwork source={groupCover.url} target={500} loading="lazy" onUnavailable={onCoverUnavailable}
              className="aspect-square size-32 object-cover tsugi-discovery-cover" />
            <figcaption className="mt-2 oto-reference-collection-meta"><Trans>Cover Art Archive · Album group, not a specific edition</Trans></figcaption>
          </figure>}
    </div>}
  </section>;
}

function RecordingCredits({ recording }: { recording: MusicBrainzMatch }) {
  const [result, setResult] = React.useState<'idle' | 'pending' | 'busy' | 'error' | MusicBrainzCredit[]>('idle');
  const current = React.useRef<AbortController | null>(null);
  const titleId = React.useId();
  React.useLayoutEffect(() => () => current.current?.abort(), []);
  function cancel() {
    current.current?.abort();
    current.current = null;
    setResult('idle');
  }
  async function load() {
    if (current.current || Array.isArray(result)) return;
    const controller = new AbortController();
    current.current = controller;
    setResult('pending');
    try {
      const credits = await lookupMusicBrainzCredits(recording, controller.signal);
      if (!controller.signal.aborted) setResult(credits);
    } catch (error) {
      if (!controller.signal.aborted) setResult(error instanceof MusicBrainzUnavailable && error.busy ? 'busy' : 'error');
    } finally {
      if (current.current === controller) current.current = null;
    }
  }
  const role = (value: MusicBrainzCredit['role']) => value === 'production' ? t`Production`
    : value === 'featured' ? t`Featured artist` : value === 'composer' ? t`Composer` : value === 'lyricist' ? t`Lyricist` : t`Writer`;
  return <section className="mt-3" aria-labelledby={titleId}>
    <h3 id={titleId} className="oto-reference-collection-meta"><Trans>MusicBrainz credits</Trans></h3>
    {!Array.isArray(result) && <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="tsugi-read-action" aria-disabled={result === 'pending'} onClick={() => void load()}>
        <Trans>Show MusicBrainz credits</Trans>
      </button>
      {result === 'pending' && <button type="button" className="tsugi-read-action" onClick={cancel}><Trans>Cancel credits lookup</Trans></button>}
    </div>}
    <p role="status" className="oto-reference-collection-meta">
      {result === 'pending' && <Trans>Looking up credits…</Trans>}
      {result === 'busy' && <Trans>MusicBrainz is busy. Try again in a moment.</Trans>}
      {result === 'error' && <Trans>MusicBrainz credits could not be loaded.</Trans>}
      {Array.isArray(result) && !result.length && <Trans>No production, writing or featured artist credits are listed for this recording.</Trans>}
    </p>
    {Array.isArray(result) && result.length > 0 && <ul className="space-y-2">
      {result.map(credit => <li key={credit.role + ':' + credit.artistId + ':' + (credit.work?.id ?? '')} className="oto-reference-collection-meta">
        <a className="underline" href={'https://musicbrainz.org/artist/' + credit.artistId} target="_blank" rel="noopener noreferrer">{credit.name}</a>
        {' · '}{role(credit.role)}{credit.work && <>{' · '}<a className="underline" href={'https://musicbrainz.org/work/' + credit.work.id}
          target="_blank" rel="noopener noreferrer">{credit.work.title}</a></>}
      </li>)}
    </ul>}
  </section>;
}
