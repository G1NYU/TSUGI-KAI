import { ActionMorph } from '@/components/action-morph';
import { useEffect, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiArrowUpRight } from 'react-icons/fi';
import { BrushBookmark, BrushCheck, BrushSearch } from '@/components/tsugi-icons';
import {
  fetchPopularNovelCatalogue, MANGABAKA_NOVEL_LICENSE, novelCatalogueQuery, novelCatalogueUrl, searchNovelCatalogue,
  type NovelCatalogueResult,
} from './light-novel-catalogue';
import { NovelCover } from './light-novel-cover';
import './light-novel-catalogue.css';

type SearchState =
  | { kind: 'idle' }
  | { kind: 'loading'; query: string }
  | { kind: 'error'; query: string; message: string }
  | { kind: 'done'; query: string; results: NovelCatalogueResult[]; hasMore: boolean };

type DiscoveryState = { kind: 'idle' | 'error' } | { kind: 'done'; results: NovelCatalogueResult[] };

/** Official publisher samples, independent of catalogue or extension IDs.
 * Link to their reader only. Never fetch, embed or store the preview text. */
function OfficialNovelPreviews() {
  return <section className="tsugi-novel-previews" aria-label={t`Free publisher previews`}>
    <h3><Trans>Free previews</Trans></h3>
    <p><Trans>Read a sample on J-Novel Club. No extension needed.</Trans></p>
    <ul>
      <li><a href="https://j-novel.club/read/the-apothecary-diaries-volume-1-part-1" target="_blank" rel="noopener noreferrer"><Trans>The Apothecary Diaries</Trans><FiArrowUpRight aria-hidden/></a></li>
      <li><a href="https://j-novel.club/read/ascendance-of-a-bookworm" target="_blank" rel="noopener noreferrer"><Trans>Ascendance of a Bookworm</Trans><FiArrowUpRight aria-hidden/></a></li>
      <li><a href="https://j-novel.club/read/slayers-volume-1-part-1" target="_blank" rel="noopener noreferrer"><Trans>Slayers</Trans><FiArrowUpRight aria-hidden/></a></li>
      <li><a href="https://j-novel.club/read/campfire-cooking-in-another-world-with-my-absurd-skill-volume-1-part-1" target="_blank" rel="noopener noreferrer"><Trans>Campfire Cooking in Another World with My Absurd Skill</Trans><FiArrowUpRight aria-hidden/></a></li>
    </ul>
  </section>;
}

function CatalogueCards({ results, label, canSave, savedIds, onSave }: {
  results: NovelCatalogueResult[]; label: string; canSave: boolean; savedIds: ReadonlySet<number>;
  onSave(result: NovelCatalogueResult): void;
}) {
  return <ul className="tsugi-manga-grid tsugi-novel-covers-grid" aria-label={label}>
    {results.map((result) => {
      const saved = savedIds.has(result.identity.id);
      const { title } = result;
      return <li key={result.identity.id} className="tsugi-novel-catalogue-card">
        <div>
          <NovelCover cover={result.cover}/>
          <div className="tsugi-novel-result-title">
            <h4><a href={novelCatalogueUrl(result.identity)} target="_blank" rel="noopener noreferrer" title={title}><bdi>{title}</bdi></a></h4>
            {result.alternate && <p>{result.alternate}</p>}
            {(result.author || result.year) && <p>{[result.author, result.year].filter(Boolean).join(' · ')}</p>}
          </div>
        </div>
        <button className="tsugi-read-action tsugi-novel-result-save" type="button" aria-disabled={saved || !canSave}
          aria-label={saved ? t`${title} is on your shelf` : t`Save ${title} to shelf`}
          onClick={() => { if (!saved && canSave) onSave(result); }}>
          <ActionMorph active={saved} idle={<><BrushBookmark/><Trans>Save to shelf</Trans></>} selected={<><BrushCheck/><Trans>Saved</Trans></>}/>
        </button>
      </li>;
    })}
  </ul>;
}

export function LightNovelDiscovery({ activate, canSave, savedIds, onSave, seriesSearch, onSeriesSearchOpened }: {
  activate: boolean; canSave: boolean; savedIds: ReadonlySet<number>; onSave(result: NovelCatalogueResult): void;
  seriesSearch?: {title:string}|null; onSeriesSearchOpened?: (intent:{title:string}) => void;
}) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<SearchState>({ kind: 'idle' });
  const [discovery, setDiscovery] = useState<DiscoveryState>({ kind: 'idle' });
  const [discoveryRetry, setDiscoveryRetry] = useState(0);
  const activeRequest = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const validQuery = novelCatalogueQuery(query);
  const handledIntent = useRef<unknown>(null);
  useEffect(() => {
    if (!activate || !seriesSearch || handledIntent.current === seriesSearch) return;
    handledIntent.current = seriesSearch;
    activeRequest.current?.abort();activeRequest.current=null;
    setState({kind:'idle'});setQuery(seriesSearch.title);
    onSeriesSearchOpened?.(seriesSearch);
  }, [activate, seriesSearch, onSeriesSearchOpened]);

  useEffect(() => {
    if (activate) input.current?.focus();
    else {
      activeRequest.current?.abort();
      activeRequest.current = null;
      setState(current => current.kind === 'loading' ? { kind: 'idle' } : current);
    }
    return () => { activeRequest.current?.abort(); activeRequest.current = null; };
  }, [activate]);

  useEffect(() => {
    if (!activate) return;
    const request = new AbortController();
    void fetchPopularNovelCatalogue(request.signal).then(results => {
      if (!request.signal.aborted) setDiscovery({ kind: 'done', results });
    }, () => {
      if (!request.signal.aborted) setDiscovery({ kind: 'error' });
    });
    return () => request.abort();
  }, [activate, discoveryRetry]);

  async function search() {
    if (!validQuery || activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setState({ kind: 'loading', query: validQuery });
    try {
      const result = await searchNovelCatalogue(validQuery, controller.signal);
      if (activeRequest.current === controller) setState({ kind: 'done', query: validQuery, ...result });
    } catch (reason) {
      if (activeRequest.current !== controller || controller.signal.aborted) return;
      const rate = reason instanceof Error && reason.message === 'novel-catalogue-rate';
      const timeout = reason instanceof Error && reason.name === 'TimeoutError';
      setState({
        kind: 'error', query: validQuery,
        message: rate ? t`MangaBaka is limiting searches right now. Wait a little and try again.`
          : timeout ? t`MangaBaka took too long to respond. Try again when you’re ready.`
            : t`Couldn’t reach the MangaBaka catalogue. Try again, or add the title manually from Your shelf.`,
      });
    } finally { if (activeRequest.current === controller) activeRequest.current = null; }
  }

  return <section hidden={!activate} className="tsugi-novel-discovery tsugi-novel-catalogue-view" aria-label={t`Find light novels`}>
    <div className="tsugi-novel-discovery-heading">
      <h2><Trans>Find a light novel</Trans></h2>
      <p><Trans>Save titles from MangaBaka to your shelf, even without a reading source.</Trans></p>
    </div>
    <form aria-label={t`Search the light novel catalogue`} onSubmit={event => { event.preventDefault(); void search(); }}>
      <label className="tsugi-reading-global">
        <BrushSearch aria-hidden/>
        <input ref={input} value={query} maxLength={220} minLength={2} required aria-label={t`Catalogue title`}
          placeholder={t`Enter a light novel title`}
          onChange={event => {
            if (activeRequest.current) {
              activeRequest.current.abort();
              activeRequest.current = null;
              setState({ kind: 'idle' });
            }
            if (!event.target.value.trim()) setState({ kind: 'idle' });
            setQuery(event.target.value);
          }}/>
      </label>
      <button className="tsugi-read-action tsugi-series-primary" type="submit"
        disabled={!validQuery || state.kind === 'loading'}><Trans>Search catalogue</Trans></button>
    </form>
    <div className="tsugi-novel-credit">
      <span><Trans>Browsing is not personalized. Search text is sent only when you search.</Trans></span>
      <a href={MANGABAKA_NOVEL_LICENSE} target="_blank" rel="noopener noreferrer"><Trans>MangaBaka data and license</Trans></a>
    </div>
    {activate && state.kind === 'idle' && <>
      <OfficialNovelPreviews/>
      <h3 className="tsugi-novel-results-heading"><Trans>Popular on MangaBaka</Trans></h3>
      {discovery.kind === 'idle' && <p className="tsugi-novel-browse-feedback" role="status"><Trans>Loading popular light novels…</Trans></p>}
      {(discovery.kind === 'error' || discovery.kind === 'done' && !discovery.results.length) &&
        <div className="tsugi-novel-browse-feedback tsugi-novel-browse-unavailable">
          <p role="status"><Trans>Popular titles are unavailable right now. You can still search by title.</Trans></p>
          <button type="button" className="tsugi-read-action" onClick={() => {
            input.current?.focus();
            setDiscovery({ kind: 'idle' }); setDiscoveryRetry(current => current + 1);
          }}><Trans>Retry popular titles</Trans></button>
        </div>}
      {discovery.kind === 'done' && discovery.results.length > 0 && <CatalogueCards results={discovery.results}
        label={t`Popular light novels`} {...{ canSave, savedIds, onSave }}/>}
    </>}
    {state.kind === 'loading' && <p className="tsugi-novel-feedback" role="status"><Trans>Searching MangaBaka…</Trans></p>}
    {state.kind === 'error' && <p className="tsugi-novel-feedback tsugi-read-error" role="alert">{state.message}</p>}
    {state.kind === 'done' && (() => {
      const resultQuery = state.query;
      return state.results.length ? <>
        <div role="status"><h3 className="tsugi-novel-results-heading"><Trans>Results for “{resultQuery}”</Trans></h3></div>
        <CatalogueCards results={state.results} label={t`Catalogue results`} {...{ canSave, savedIds, onSave }}/>
        {state.hasMore && <p className="tsugi-novel-feedback"><Trans>Try a more specific title to narrow these results.</Trans></p>}
      </> : <p className="tsugi-novel-feedback" role="status"><Trans>No light novels matched “{resultQuery}”. Try another title or spelling.</Trans></p>;
    })()}
  </section>;
}
