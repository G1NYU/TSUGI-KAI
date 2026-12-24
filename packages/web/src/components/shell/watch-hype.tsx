import { Select } from '@aiostreams/ui/select';
import { useEffect, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Plural, Trans } from '@lingui/react/macro';
import { useLingui } from '@lingui/react';
import { Artwork } from '@/components/media/cards';
import { readWatchArtworkCandidates } from '@/lib/hosts/shell/watch-artwork';
import { TraktIcon } from '@/components/brand-icons';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { TsugiMediaIcon } from '@/components/tsugi-brand';
import { loadMangaDexDiscussion, type JournalActivity } from '@/lib/hosts/shell/taste-journal-media';
import { loadTmdbReviews, loadTraktThemes, type TmdbReview, type TraktThemes, type WatchHistoryEntry } from '@/lib/hosts/shell/stremio';
import { tasteKind } from '@/lib/hosts/shell/watch-taste';

type Source = { kind: 'movie' | 'series'; id: string } | { kind: 'manga' | 'anime'; id: string };
type Entry = { key: string; title: string; detail?: string | null; at: number; source: Source; art?: string[] };
type Result = { state: 'idle' | 'loading' | 'error' } | { state: 'reviews'; rows: TmdbReview[] } |
  { state: 'chapter'; discussion: Awaited<ReturnType<typeof loadMangaDexDiscussion>> };

function recent(watch: readonly WatchHistoryEntry[], manga: readonly JournalActivity[], art: ReturnType<typeof readWatchArtworkCandidates>) {
  const entries = watch.flatMap(({ progress, updatedAt, importedStremio }): Entry[] => {
    if (!progress.completed || importedStremio) return [];
    const { itemId: id, title, videoId, episodeTitle: detail } = progress;
    const kind = tasteKind(progress.mediaType, id);
    if (!kind) return [];
    const supported = kind === 'anime' ? /^(?:anilist|mal):[1-9]\d{0,9}$/.test(id)
      : /^(?:tt\d{1,12}|tmdb:(?:(?:movie|tv):)?[1-9]\d{0,9})$/.test(id);
    if (!supported) return [];
    return [{ key: JSON.stringify([kind, id, videoId]), title, detail, at: updatedAt, source: { kind, id }, art: art(progress) }];
  });
  for (const row of manga) {
    if (row.at && row.mangaDexChapterId) entries.push({ key: row.mangaDexChapterId, title: row.title, detail: row.subtitle,
      at: row.at, source: { kind: 'manga', id: row.mangaDexChapterId } });
  }
  const seen = new Set<string>();
  return entries.sort((a, b) => b.at - a.at).filter(({key}) => {
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 6);
}

const kindLabel = (kind: Source['kind']) => ({
  movie: t`Film`, series: t`Series`, anime: t`Anime`, manga: t`Manga`,
})[kind];

export function WatchHype({profileId, history, historyFailed, refresh, manga}: {
  profileId: number;
  history?: readonly WatchHistoryEntry[];
  historyFailed: boolean;
  refresh(): void;
  manga: readonly JournalActivity[];
}) {
  const entries = recent(history ?? [], manga, readWatchArtworkCandidates(profileId));
  const [picked, setPicked] = useState('');
  const selected = entries.find(entry => entry.key === picked) ?? entries[0];

  return <>
    {historyFailed && <div className="tsugi-taste-actions">
      <p className="tsugi-taste-muted" role="status"><Trans>Watch activity couldn’t be loaded.</Trans></p>
      <button type="button" onClick={refresh}><Trans>Try again</Trans></button>
    </div>}
    {!selected && !historyFailed ? <p className="tsugi-taste-muted" role="status">{history
      ? t`No recent finishes with a supported community source. For MangaDex chapters, turn on Read & Listen in Daily.`
      : t`Loading your recent activity…`}</p> : selected && <>
      <div className="tsugi-hype-hero">
        {!!selected.art?.length && <div className="tsugi-hype-scene" aria-hidden="true">
          <Artwork src={selected.art} alt="" eager highPriority />
          <Artwork src={selected.art} alt="" eager className="tsugi-hype-scene-blur"/>
        </div>}
        <header className="tsugi-hype-title">
          <p className="tsugi-taste-kicker" data-kind={selected.source.kind}>{kindLabel(selected.source.kind)}{selected.detail ? ' · ' + selected.detail : ''}</p>
          <h2 aria-live="polite">{selected.title}</h2>
        </header>
        <section aria-label={t`Recently finished`}>
        <h3><Trans>Recently finished</Trans></h3>
        <Select fieldClass="tsugi-hype-select" className="tsugi-read-input" aria-label={t`Recently finished title`}
          value={selected.key} onValueChange={setPicked} menuPosition="popper" nativeMenuScroll
          contentClass="tsugi-scroll-fade-picker" viewportClass="tsugi-scroll-fade-viewport"
          options={entries.map(entry=>({value:entry.key,label:entry.title+' · '+(entry.detail||kindLabel(entry.source.kind))}))}/>
        <ul className="tsugi-hype-recent">{entries.map(entry => <li key={entry.key}>
          <button type="button" aria-pressed={entry.key === selected.key} onClick={() => setPicked(entry.key)}>
            <TsugiMediaIcon area={entry.source.kind === 'manga' ? 'read' : 'video'}/>
            <span><b>{entry.title}</b><small>{entry.detail || kindLabel(entry.source.kind)}</small></span>
          </button>
        </li>)}</ul>
        </section>
      </div>
      <Discussion key={selected.key} profileId={profileId} entry={selected}/>
    </>}
  </>;
}

function Discussion({profileId, entry}: {profileId: number; entry: Entry}) {
  const { i18n } = useLingui();
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<Result>({state: 'idle'});
  const { kind, id } = entry.source;
  useEffect(() => {
    if (!request || kind === 'anime') return;
    const controller = new AbortController();
    const pending: Promise<Result> = kind === 'manga'
      ? loadMangaDexDiscussion(id, controller.signal).then(discussion => ({ state: 'chapter', discussion }))
      : loadTmdbReviews(profileId, kind, id).then(rows => ({ state: 'reviews', rows }));
    void pending.then(value => { if (!controller.signal.aborted) setResult(value); },
      () => { if (!controller.signal.aborted) setResult({state: 'error'}); });
    return () => controller.abort();
  }, [request, kind, id, profileId]);

  function load() {
    setResult({state: 'loading'});
    setRequest(value => value + 1);
  }

  const replies = result.state === 'chapter' ? result.discussion?.replies ?? 0 : 0;
  return <section className="tsugi-hype-discussion" aria-label={t`Community`}>
    <h3><Trans>In the conversation</Trans></h3>
    {(kind === 'movie' || kind === 'series') && appBridge()?.traktHype &&
      <TraktBrief profileId={profileId} kind={kind} id={id}/>}
    {kind === 'anime' ? <p className="tsugi-taste-muted"><Trans>No public discussion sources for this title.</Trans></p> : <>
      <p className="tsugi-taste-muted">{kind === 'manga' ? t`MangaDex provides the reply count for this exact chapter, but not the replies.`
        : kind === 'series' ? t`TMDB reviews cover the entire series, not just this episode, and may include spoilers.`
        : t`See the review authors and ratings on TMDB. Full review text isn’t available in TSUGI.`}</p>
      {result.state === 'idle' && <div className="tsugi-taste-actions">
        <button type="button" data-primary onClick={load}>{kind === 'manga' ? t`Check chapter reply count` : t`Show community reviews`}</button>
      </div>}
      {result.state === 'loading' && <p className="tsugi-taste-muted" role="status"><Trans>Checking the source…</Trans></p>}
      {result.state === 'error' && <div className="tsugi-taste-actions">
        <p className="tsugi-taste-muted" role="status"><Trans>The source couldn’t be reached.</Trans></p><button type="button" onClick={load}><Trans>Try again</Trans></button>
      </div>}
      {result.state === 'chapter' && (result.discussion ?
        <p className="tsugi-taste-muted"><Plural value={replies} one="# reply on MangaDex" other="# replies on MangaDex"/></p>
        : <p className="tsugi-taste-muted" role="status"><Trans>No discussion thread for this chapter.</Trans></p>)}
      {result.state === 'reviews' && (result.rows.length ? <ul className="tsugi-hype-reviews" aria-label={t`TMDB community reviews`}>
        {result.rows.map(({id, author, rating, createdAt}) => <li key={id}><b><Trans>Review by {author}</Trans></b><span className="tsugi-taste-muted">
          {rating !== undefined && i18n.number(rating) + ' / 10'}
          {createdAt && Number.isFinite(Date.parse(createdAt)) && <time dateTime={createdAt}>{new Date(createdAt).toLocaleDateString(i18n.locale, { dateStyle: 'medium' })}</time>}
        </span></li>)}
      </ul> : <p className="tsugi-taste-muted" role="status"><Trans>No community reviews for this title on TMDB.</Trans></p>)}
    </>}
  </section>;
}

function TraktBrief({profileId, kind, id}: {profileId: number; kind: 'movie' | 'series'; id: string}) {
  const [result, setResult] = useState<TraktThemes | 'idle' | 'loading' | 'error' | null>('idle');
  async function load() {
    setResult('loading');
    try { setResult(await loadTraktThemes(profileId, kind, id)); }
    catch { setResult('error'); }
  }

  return <section className="tsugi-hype-trakt" aria-label={t`Trakt community brief`}>
    <h4><TraktIcon/><Trans>What viewers are saying</Trans></h4>
    <p className="tsugi-taste-muted"><Trans>Summarized by Trakt from public comments about the whole title. May contain spoilers.</Trans></p>
    {(result === 'idle' || result === 'error') && <div className="tsugi-taste-actions">
      <button type="button" onClick={load}>{result === 'idle' ? t`Show Trakt brief` : t`Try again`}</button>
    </div>}
    {result === 'loading' && <p className="tsugi-taste-muted" role="status"><Trans>Loading the Trakt brief…</Trans></p>}
    {result === 'error' && <p className="tsugi-taste-muted" role="status"><Trans>Trakt’s brief couldn’t be loaded.</Trans></p>}
    {result !== null && typeof result === 'object' && result.commentCount > 0 && (result.good.length > 0 || result.bad.length > 0) ?
      <><p className="tsugi-taste-muted" role="status"><Plural value={result.commentCount} one="Based on # Trakt comment" other="Based on # Trakt comments"/></p>
      <div className="tsugi-hype-trakt-grid">
        {result.good.length > 0 && <div><h5><Trans>What worked</Trans></h5><ul>{result.good.map((line, i) => <li key={i}>{line}</li>)}</ul></div>}
        {result.bad.length > 0 && <div><h5><Trans>What didn’t</Trans></h5><ul>{result.bad.map((line, i) => <li key={i}>{line}</li>)}</ul></div>}
      </div></> : typeof result === 'object' &&
      <p className="tsugi-taste-muted" role="status"><Trans>No Trakt brief is available for this title.</Trans></p>}
  </section>;
}
