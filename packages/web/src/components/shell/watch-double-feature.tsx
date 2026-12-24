import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { FiChevronDown, FiFilm } from 'react-icons/fi';
import { Artwork } from '@/components/media/cards';
import { mediaPlannerPreference, planMedia, type MediaPlan } from '@/lib/media-planner';
import { listWatchHistory, loadTmdbFilmCatalog, loadTmdbTitle, type TmdbTitle, type WatchCollectionItem } from '@/lib/hosts/shell/stremio';
import { doubleFeatureCandidates, doubleFeatureFilters, type TimedFilm } from '@/lib/watch-double-feature';
import './watch-double-feature.css';

type Result = {films: [TimedFilm, TimedFilm]; reason?: string; provider: MediaPlan['provider']};
type AddResult = {queued: number; complete: boolean};
type Props = {
  profileId: number;
  disabled: boolean;
  queue?: WatchCollectionItem[];
  onAdd(films: readonly TimedFilm[]): Promise<AddResult>;
};
const minutes = (runtime: number) => t`${runtime} min`;
export function WatchDoubleFeature({profileId, disabled, queue, onAdd}: Props) {
  const [prompt, setPrompt] = React.useState('');
  const [preview, setPreview] = React.useState<Result>();
  const [message, setMessage] = React.useState('');
  const [error, setError] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const active = React.useRef<AbortController | null>(null);
  const adding = React.useRef(false);
  const inputId = React.useId();
  React.useEffect(() => () => active.current?.abort(), []);
  const blocked = disabled || !queue || saving;
  const filters = doubleFeatureFilters(prompt), limit = filters.minutes;
  async function pick(event: React.FormEvent) {
    event.preventDefault();
    if (blocked || !queue || loading || !prompt.trim()) return;
    const preference = mediaPlannerPreference();
    const controller = new AbortController();
    active.current?.abort();
    active.current = controller;
    setPreview(undefined); setSaved(false); setMessage(''); setError(false); setLoading(true);
    try {
      const [catalog, history] = await Promise.all([
        loadTmdbFilmCatalog(profileId, filters.genreId, filters.originCountry),
        listWatchHistory(profileId),
      ]);
      const details: TmdbTitle[] = [];
      for (let offset = 0; offset < Math.min(catalog.length, 12); offset += 4) {
        if (controller.signal.aborted) return;
        const batch = await Promise.allSettled(catalog.slice(offset, offset + 4)
          .map(item => loadTmdbTitle(profileId, 'movie', item.id)));
        for (const [index, response] of batch.entries()) {
          if (response.status === 'fulfilled' && response.value.id === catalog[offset + index].id) details.push(response.value);
        }
      }
      if (controller.signal.aborted) return;
      const {films, pairs} = doubleFeatureCandidates(details, filters, history, queue);
      if (!pairs.length) {
        setMessage(t`No matching pair in these catalogue results. Try a longer runtime or a broader prompt.`);
        return;
      }
      const result = await planMedia({
        kind: 'double-feature', prompt, signal: controller.signal, eligiblePairs: pairs,
        preference: mediaPlannerPreference() === preference ? preference : undefined,
        candidates: films.map(film => ({id: film.id, title: film.name,
          detail: [minutes(film.runtime), film.genres?.join(', '), film.description?.slice(0, 180)].filter(Boolean).join(' · ')})),
      });
      if (controller.signal.aborted) return;
      const [first, second] = result.ids;
      if (result.ids.length !== 2 || !pairs.some(([a,b]) => (a === first && b === second) || (a === second && b === first))) {
        setError(true); setMessage(t`Couldn’t confirm those picks. Try again.`); return;
      }
      const opening = films.find(film => film.id === first), closing = films.find(film => film.id === second);
      if (opening && closing) setPreview({films: [opening, closing], reason: result.reason, provider: result.provider});
    } catch {
      if (!controller.signal.aborted) {
        setError(true); setMessage(t`Couldn’t load the film catalogue. Check your TMDB connection and try again.`);
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  async function add() {
    if (!preview || saved || adding.current || blocked) return;
    adding.current = true;
    setSaving(true); setMessage(''); setError(false);
    try {
      const result = await onAdd(preview.films);
      setSaved(result.complete);
      if (result.complete) setMessage(t`Both films are in your Queue.`);
      else {
        setError(true); setMessage(result.queued === 1
          ? t`Only one film is in your Queue. Try adding the pair again to save the other one.`
          : t`Couldn’t save the films. Try again.`);
      }
    } catch {
      setError(true); setMessage(t`Couldn’t save the films. Try again.`);
    } finally {
      adding.current = false; setSaving(false);
    }
  }
  const total = preview?.films.reduce((sum, film) => sum + film.runtime, 0) ?? 0;
  const regions = new Intl.DisplayNames(undefined, {type: 'region'});
  const country = filters.originCountry ? regions.of(filters.originCountry) : undefined;
  const [opening, closing] = preview?.films ?? [];
  const commonCountry = opening?.productionCountries?.find(code => closing?.productionCountries?.includes(code));
  const commonGenre = opening?.genres?.find(genre => closing?.genres?.includes(genre));
  const common = [commonGenre, commonCountry ? regions.of(commonCountry) : undefined].filter(Boolean).join(' · ');
  return <details className="tsugi-double-feature" data-ui="watch-double-feature">
    <summary><FiFilm aria-hidden/><span><Trans>Plan a double feature</Trans></span><FiChevronDown aria-hidden/></summary>
    <div className="tsugi-double-content">
      <form aria-busy={loading} onSubmit={event => void pick(event)}>
        <label htmlFor={inputId}><Trans>What are you in the mood for?</Trans></label>
        <div className="tsugi-double-input">
          <input id={inputId} className="tsugi-read-input" type="text" maxLength={240} value={prompt} disabled={loading || saving}
            placeholder={t`Korean thrillers under four hours`} onChange={event => {
              setPrompt(event.currentTarget.value); setPreview(undefined); setMessage(''); setSaved(false);
            }}/>
          <button type="submit" className="tsugi-read-action" disabled={blocked || loading || !prompt.trim()}>
            {loading ? <Trans>Finding films…</Trans> : <Trans>Find two films</Trans>}
          </button>
        </div>
        <p className="tsugi-double-filters">
          {country && <span>{country}</span>}{filters.genre && <span>{filters.genre}</span>}
          <span>{filters.exclusive ? <Trans>Under {limit} min</Trans> : <Trans>Up to {limit} min</Trans>}</span>
          <span><Trans>Not in your Watch history</Trans></span>
        </p>
      </form>
      {preview && <section className="tsugi-double-preview" aria-label={t`Your double feature`}>
        <header><h4><Trans>Tonight’s pairing</Trans></h4><span><Trans>{total} min total</Trans></span></header>
        <ol>{preview.films.map((film, index) => <li key={film.id}>
          <div className="tsugi-double-poster"><Artwork src={film.poster ?? film.background ?? null} alt="" eager/></div>
          <div><small>{index === 0 ? <Trans>First film</Trans> : <Trans>Second film</Trans>}</small>
            <strong>{film.name}</strong><p>{[film.releaseInfo?.match(/^\d{4}/)?.[0], minutes(film.runtime)].filter(Boolean).join(' · ')}</p></div>
        </li>)}</ol>
        {preview.reason
          ? <p className="tsugi-double-note">{preview.reason}</p>
          : <p className="tsugi-double-note">{common && <>{common}. </>}<Trans>Both films fit your {limit}-minute limit.</Trans></p>}
        {preview.provider === 'provider-unavailable' && <p className="tsugi-double-note"><Trans>AI ranking was unavailable. These picks were made on this device.</Trans></p>}
        <button type="button" className="tsugi-read-action" disabled={blocked || saved} onClick={() => void add()}>
          {saving ? <Trans>Adding films…</Trans> : saved ? <Trans>In your Queue</Trans> : <Trans>Add both to Queue</Trans>}
        </button>
        <p className="tsugi-double-note"><Trans>Catalogue picks are not a guarantee of playback availability.</Trans></p>
      </section>}
      {message && <p className="tsugi-double-note" role={error ? 'alert' : 'status'}>{message}</p>}
    </div>
  </details>;
}
