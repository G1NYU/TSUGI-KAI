import { useEffect, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Plural, Trans } from '@lingui/react/macro';
import { BrushSearch } from '@/components/tsugi-icons';
import {
  fetchLNReaderSources, filterLNReaderSources, LNREADER_PROJECT_URL, type LNReaderSource,
} from './lnreader-source-directory';

const PAGE_SIZE = 24;
export function LightNovelSources({ active }: { active: boolean }) {
  const [entries, setEntries] = useState<LNReaderSource[] | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!active && request.current) {
      request.current.abort();
      request.current = null;
      setPending(false);
    }
    return () => { request.current?.abort(); };
  }, [active]);

  async function load() {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setPending(true);
    setFailed(false);
    try {
      const data = await fetchLNReaderSources(current.signal);
      if (current.signal.aborted) return;
      setEntries(data);
      if (!data.some(row => row.language === language)) setLanguage('');
      setLimit(PAGE_SIZE);
    } catch { if (!current.signal.aborted) setFailed(true); }
    finally {
      if (request.current === current && !current.signal.aborted) {
        request.current = null;
        setPending(false);
      }
    }
  }

  const languages = [...new Set(entries?.map(row => row.language))].sort((a, b) => a.localeCompare(b));
  const results = entries && filterLNReaderSources(entries, query, language);
  const count = results?.length ?? 0;
  return <section hidden={!active} className="tsugi-novel-discovery" data-ui="lnreader-sources" aria-labelledby="tsugi-lnreader-sources-title">
    <div className="tsugi-novel-discovery-heading">
      <h2 id="tsugi-lnreader-sources-title"><Trans>LNReader sources</Trans></h2>
      <p><Trans>Browse the LNReader v3 directory. Sources open in your browser; plugins do not run in TSUGI.</Trans></p>
    </div>
    <div className="tsugi-lnreader-toolbar">
      <button type="button" className={'tsugi-read-action' + (!entries ? ' tsugi-series-primary' : '')} aria-disabled={pending}
        onClick={() => { if (!pending) void load(); }}>
        {entries ? <Trans>Refresh directory</Trans> : failed ? <Trans>Retry directory</Trans> : <Trans>Load directory</Trans>}
      </button>
      <a href={LNREADER_PROJECT_URL} target="_blank" rel="noopener noreferrer"><Trans>LNReader plugin repository</Trans></a>
    </div>
    {pending && <p className="tsugi-novel-feedback" role="status"><Trans>Loading the directory…</Trans></p>}
    {failed && <p className="tsugi-novel-feedback" role="alert">
      {entries ? <Trans>The directory could not refresh. The previous results are still shown.</Trans> : <Trans>The directory is unavailable. Try again shortly.</Trans>}
    </p>}
    {entries && <>
      <div className="tsugi-lnreader-filters">
        <label className="tsugi-reading-global" data-tsugi-search="compact"><BrushSearch aria-hidden/>
          <input type="search" aria-label={t`Filter LNReader sources`} placeholder={t`Find a source`} maxLength={120} value={query} onChange={event => {
            setQuery(event.currentTarget.value); setLimit(PAGE_SIZE);
          }}/>
        </label>
        <select className="tsugi-read-input" aria-label={t`Source language`} value={language} onChange={event => {
          setLanguage(event.currentTarget.value); setLimit(PAGE_SIZE);
        }}>
          <option value=""><Trans>All languages</Trans></option>
          {languages.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </div>
      <p className="tsugi-novel-feedback" role="status"><Plural value={count} one="# source" other="# sources"/></p>
      {!!count && <ul className="tsugi-novel-results" aria-label={t`Matching sources`}>
        {results?.slice(0, limit).map(row => {
          const { name } = row;
          return <li key={row.id}>
            <div className="tsugi-novel-result-title">
              <h4><bdi>{name}</bdi></h4>
              <p><bdi>{row.language}</bdi>{row.site && <> · <bdi>{new URL(row.site).hostname}</bdi></>}</p>
            </div>
            {row.site ? <a className="tsugi-read-action tsugi-novel-result-save" aria-label={t`Open website: ${name}`}
              href={row.site} target="_blank" rel="noopener noreferrer"><Trans>Open website</Trans></a> :
              <span className="tsugi-novel-source"><Trans>No public HTTPS website</Trans></span>}
          </li>;
        })}
      </ul>}
      {!count && <p className="tsugi-novel-feedback"><Trans>No sources match these filters.</Trans></p>}
      {count > limit && <button className="tsugi-read-action tsugi-lnreader-more" type="button" onClick={() => setLimit(value => value + PAGE_SIZE)}><Trans>Show more sources</Trans></button>}
    </>}
  </section>;
}
