import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { useDesktopArea } from '@/lib/desktop-area';
import { fetchAnimeSeriesLinks, fetchWrittenEditions, relatedMalUrl, writtenEditionUrl, type AnimeSeriesIntent, type RelatedAnimeWork, type VerifiedWrittenEdition } from '@/lib/anime-series-links';
import { myAnimeListSearchUrl } from '@/lib/anime-collection-links';
import './anime-series-links.css';

const labels: Record<RelatedAnimeWork['relation'], React.ReactNode> = {
  source: <Trans>Source material</Trans>,
  prequel: <Trans>Prequel</Trans>,
  sequel: <Trans>Sequel</Trans>,
  'side-story': <Trans>Side story</Trans>,
  alternative: <Trans>Alternative version</Trans>,
};

function WrittenWorkActions({ work, active }: { work: RelatedAnimeWork; active: boolean }) {
  const desktop = useDesktopArea();
  const request = React.useRef<AbortController | null>(null);
  const [status,setStatus] = React.useState<'idle'|'loading'|'ready'|'failed'>('idle');
  const [editions,setEditions] = React.useState<VerifiedWrittenEdition[]>([]);
  React.useEffect(() => {
    if (!active) setStatus(value => value === 'loading' ? 'idle' : value);
    return () => { request.current?.abort();request.current=null; };
  },[active]);
  async function check() {
    if (!active || request.current) return;
    const controller = new AbortController();
    request.current=controller;setStatus('loading');
    try {
      const entries=await fetchWrittenEditions(work.id,AbortSignal.any([controller.signal,AbortSignal.timeout(8000)]));
      if(request.current===controller){setEditions(entries);setStatus('ready');}
    } catch { if(request.current===controller)setStatus('failed'); }
    finally { if(request.current===controller)request.current=null; }
  }
  return <div className="tsugi-series-links-written">
    {status!=='ready' && <button className="tsugi-read-action" type="button" disabled={status==='loading'} onClick={()=>void check()}>
      {status==='loading' ? <Trans>Checking editions…</Trans> : status==='failed' ? <Trans>Retry edition lookup</Trans> : <Trans>Find reading editions</Trans>}
    </button>}
    {status==='failed' && <p role="status"><Trans>Could not reach MangaBaka. The MyAnimeList link still identifies this work.</Trans></p>}
    {status==='ready' && !editions.length && <p role="status"><Trans>No verified reading editions were found.</Trans></p>}
    {editions.map(edition=><div key={edition.id} className="tsugi-series-links-line">
      <span className="tsugi-series-links-copy"><span>{edition.title}</span><small>{edition.format==='novel'?<Trans>Light novel</Trans>:<Trans>Manga</Trans>}</small></span>
      <div className="tsugi-series-links-actions">{edition.format==='novel'&&desktop?.openNovelSeriesSearch&&<button type="button" className="tsugi-read-action" onClick={()=>desktop.openNovelSeriesSearch?.(edition.title)}><Trans>Search Light Novels</Trans></button>}
      {edition.format==='manga'&&desktop?.openMangaSeriesSearch&&<button type="button" className="tsugi-read-action" onClick={()=>desktop.openMangaSeriesSearch?.(edition.title)}><Trans>Search manga</Trans></button>}
      <a className="tsugi-watch-text-action" href={writtenEditionUrl(edition)} target="_blank" rel="noopener noreferrer"><Trans>View on MangaBaka</Trans></a></div>
    </div>)}
  </div>;
}

export function AnimeSeriesLinks({ title, malId, active }: AnimeSeriesIntent & { active: boolean }) {
  const desktop = useDesktopArea();
  const heading = React.useId();
  const current = React.useRef<AbortController | null>(null);
  const [results, setResults] = React.useState<RelatedAnimeWork[] | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    if (!active) setLoading(false);
    return () => { current.current?.abort(); current.current = null; };
  }, [active]);
  async function load() {
    if (!active || !malId || current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setLoading(true);
    setFailed(false);
    try {
      const result = await fetchAnimeSeriesLinks(malId, AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]));
      if (current.current === controller) setResults(result);
    } catch {
      if (current.current === controller) setFailed(true);
    } finally {
      if (current.current === controller) { current.current = null; setLoading(false); }
    }
  }
  return <section className="tsugi-watch-availability tsugi-series-links" data-ui="watch-series-links" aria-labelledby={heading}>
    <div className="tsugi-watch-availability-heading"><h4 id={heading}><Trans>Series Links</Trans></h4></div>
    <p className="tsugi-watch-muted"><Trans>Find this anime’s music and the works it’s related to.</Trans></p>
    <div className="tsugi-series-links-actions">
      {desktop?.openAnimeMusicFor && <button className="tsugi-read-action" type="button" onClick={() => desktop.openAnimeMusicFor?.({ title, malId })}>
        {malId ? <Trans>Openings and endings</Trans> : <Trans>Search Anime Music</Trans>}
      </button>}
      {malId && <button className="tsugi-read-action" type="button" disabled={loading} onClick={() => void load()}>
        {results || failed ? <Trans>Refresh links</Trans> : <Trans>Find related works</Trans>}
      </button>}
      <a className="tsugi-watch-text-action" href={malId ? relatedMalUrl({ id: malId, medium: 'anime' }) : myAnimeListSearchUrl(title)} target="_blank" rel="noopener noreferrer">
        {malId ? <Trans>View on MyAnimeList</Trans> : <Trans>Search MyAnimeList</Trans>}
      </a>
    </div>
    {!malId && <p className="tsugi-watch-muted"><Trans>This title has no verified season ID here. Search by title instead.</Trans></p>}
    {loading && <p role="status"><Trans>Checking related works…</Trans></p>}
    {failed && <p role="status"><Trans>Could not check related works. You can still open the original catalogue entry.</Trans></p>}
    {!loading && !failed && results?.length === 0 && <p role="status"><Trans>No verified relationships were returned for this entry.</Trans></p>}
    {!!results?.length && <ul className="tsugi-series-links-list" aria-label={t`Related works`}>
      {results.map(work => <li key={work.medium + ':' + work.id}>
        <div className="tsugi-series-links-line">
          <span className="tsugi-series-links-copy"><strong>{work.title}</strong><small>{labels[work.relation]}</small></span>
          <div className="tsugi-series-links-actions">
            {work.medium==='anime'&&desktop?.openAnimeSearch&&<button type="button" className="tsugi-read-action" onClick={()=>desktop.openAnimeSearch?.(work.title)}><Trans>Search Watch</Trans></button>}
            <a className="tsugi-watch-text-action" href={relatedMalUrl(work)} target="_blank" rel="noopener noreferrer"><Trans>View on MyAnimeList</Trans></a>
          </div>
        </div>
        {work.medium==='manga'&&<WrittenWorkActions work={work} active={active}/>}
      </li>)}
    </ul>}
  </section>;
}
