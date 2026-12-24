import { kaiEdition } from '@/lib/edition';
import { WatchPosterCard, WatchRatingBadges } from './watch-rating-badges';
import { SelectionGlide } from '@/components/shell/selection-glide';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushHeading } from '@/components/brush-heading';
import { Artwork, PosterArtworkOverlay } from '@/components/media/cards';
import { CachedImage } from '@/components/cached-image';
import type { CardContextAction } from '@/components/media/card-context-menu';
import { RailGlyph } from '@/components/movie-icons';
import {
  AddonError, ASIAN_DRAMA_REGIONS, listWatchHistory, loadAsianDrama, loadAsianDramaFeatured, type AsianDramaItem,
  type AsianDramaPage, type AsianDramaRegion, type WatchCollectionItem, type WatchHistoryEntry, type WatchProgress,
} from '@/lib/hosts/shell/stremio';
import { watchPosterSources } from '@/lib/watch-poster-pattern';
import { chooseDramaFeature } from '@/lib/watch-drama-feature';
import './watch-asian-drama.css';

type Props = {
  profileId: number;
  editorialOnly?: boolean;
  editorialTools?: React.ReactNode;
  busy: boolean;
  detailOpen: boolean;
  posterPattern?: string;
  queue?: WatchCollectionItem[];
  openTitle: (item: AsianDramaItem) => void;
  openHistory: (entry: WatchProgress) => void;
  cardActions: (item: AsianDramaItem) => CardContextAction[];
  openTmdb: () => void;
  openQueue: () => void;
  viewHistory: () => void;
};

const screeningRooms = [
  { code: 'KR', language: 'ko', local: '대한민국' },
  { code: 'CN', language: 'zh', local: '中国' },
  { code: 'JP', language: 'ja', local: '日本' },
  { code: 'TH', language: 'th', local: 'ไทย' },
  { code: 'IN', language: 'hi', local: 'भारत' },
] as const;
const initialRegions: AsianDramaRegion[] = screeningRooms.map(room => room.code);
const normalized = (value: string) => value.normalize('NFKC').toLowerCase();
const yearOf = (item: AsianDramaItem) => item.releaseInfo?.match(/^\d{4}/)?.[0] ?? '';
const guideKey = (section: string) => 'tsugi-drama-' + section;
const scopeIds = (ids: AsianDramaRegion[]) => [...new Set(ids)];
const morePerClick = 12;
type RegionState = { result?: AsianDramaPage; pending: boolean; error?: string; attempted: number };
type LibraryTab = 'saved' | 'history' | 'completed';

function regionName(region: AsianDramaRegion) {
  switch (region) {
    case 'KR': return t`South Korea`;
    case 'CN': return t`China`;
    case 'JP': return t`Japan`;
    case 'TH': return t`Thailand`;
    case 'IN': return t`India`;
    case 'TW': return t`Taiwan`;
    case 'HK': return t`Hong Kong`;
  }
}
function languageName(code: string) {
  try { return new Intl.DisplayNames(navigator.languages, {type: 'language'}).of(code) ?? code; }
  catch { return code; }
}
function genres() {
  return [
    { id: 35, name: t`Comedy` }, { id: 9648, name: t`Mystery` },
    { id: 80, name: t`Crime` }, { id: 10765, name: t`Sci-fi & fantasy` },
    { id: 10759, name: t`Action & adventure` }, { id: 10751, name: t`Family` },
    { id: 10768, name: t`War & politics` }, { id: 10766, name: t`Soap` },
  ];
}
function DramaBookmark({item, action}: {item: AsianDramaItem; action?: CardContextAction}) {
  if (!action) return null;
  const name = item.name;
  const label = kaiEdition ? action.label : action.selected ? t`Remove ${name} from drama watchlist` : t`Save ${name} to drama watchlist`;
  return <button type="button" className="tsugi-drama-bookmark" aria-label={label} title={label} aria-pressed={!!action.selected} disabled={action.disabled} onClick={action.run}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill={action.selected ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M6 4h12v17l-6-4-6 4z"/></svg>
  </button>;
}
function DramaSpotlightArtwork({backdrop, poster}: {backdrop?: string; poster?: string}) {
  const sources = [...new Set([backdrop, poster].filter((source): source is string => !!source))];
  const [attempt, setAttempt] = React.useState(0);
  const source = sources[attempt];
  // The screening-room thumbnail and this lead may use the same URL. Keep the
  // full backdrop here, not a crop already downsampled for that tiny thumbnail.
  return source ? <CachedImage key={source} src={source} loading="lazy" decoding="async" draggable={false} alt=""
    className="tsugi-drama-spotlight-image" onError={() => setAttempt(value => value + 1)}/> : null;
}
function DramaCard({item, posterPattern, busy, cardActions, openTitle, explore}: Pick<Props, 'posterPattern'|'busy'|'cardActions'|'openTitle'> & {item: AsianDramaItem; explore?: boolean}) {
  const actions = cardActions(item);
  const original = item.originalName && item.originalName !== item.name ? item.originalName : undefined;
  const year = yearOf(item);
  const extraGenre = genres().find(genre => item.genreIds.includes(genre.id))?.name;
  const subtitle = [year, explore ? regionName(item.originCountry) : extraGenre].filter(Boolean).join(' · ');
  const language = languageName(item.originalLanguage);
  return <article className="tsugi-drama-card" data-tmdb-id={item.id}>
    <WatchPosterCard ratingItem={item} title={item.name} image={watchPosterSources(item, posterPattern)} subtitle={subtitle}
      contextActions={actions} disabled={busy} onClick={() => openTitle(item)}/>
    <DramaBookmark item={item} action={actions.find(action => action.id === 'queue')}/>
    {original && <p className="tsugi-drama-original" lang={item.originalLanguage} title={original}>{original}</p>}
    {explore && <span className="tsugi-drama-language"><Trans>Original language: {language}</Trans></span>}
  </article>;
}

export function WatchAsianDrama({profileId, editorialOnly=false, editorialTools, busy, detailOpen, posterPattern, queue, openTitle, openHistory, cardActions, openTmdb, openQueue, viewHistory}: Props) {
  const titleId = React.useId();
  const [activeSection, setActiveSection] = React.useState('featured');
  const [featured, setFeatured] = React.useState<AsianDramaRegion>('KR');
  const [featureResult, setFeatureResult] = React.useState<{ region:AsianDramaRegion; items:AsianDramaItem[]; error?:string }>();
  const [featureRetry, retryFeatured] = React.useReducer((revision:number)=>revision+1,0);
  const [states, setStates] = React.useState<Partial<Record<AsianDramaRegion, RegionState>>>({});
  const [country, setCountry] = React.useState<AsianDramaRegion | ''>('');
  const [genre, setGenre] = React.useState('');
  const [year, setYear] = React.useState('');
  const [sort, setSort] = React.useState('popular');
  const [query, setQuery] = React.useState('');
  const [limit, setLimit] = React.useState(morePerClick);
  const [libraryTab, setLibraryTab] = React.useState<LibraryTab>('saved');
  const [history, setHistory] = React.useState<WatchHistoryEntry[] | null>(null);
  const [historyError, setHistoryError] = React.useState(false);
  const [historyRevision, refreshHistory] = React.useReducer((revision: number) => revision + 1, 0);
  const root = React.useRef<HTMLElement>(null);
  const alive = React.useRef(false);
  const inFlight = React.useRef(new Set<AsianDramaRegion>());
  React.useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const fetchRegion = React.useCallback((region: AsianDramaRegion, page = 1) => {
    if (inFlight.current.has(region)) return;
    inFlight.current.add(region);
    setStates(old => ({ ...old, [region]: { result: old[region]?.result, pending: true, attempted: page } }));
    void loadAsianDrama(profileId, region, page).then(result => {
      inFlight.current.delete(region);
      if (!alive.current) return;
      setStates(old => {
        const previous = page > 1 ? old[region]?.result?.items ?? [] : [];
        const seen = new Set(previous.map(item => item.id));
        return { ...old, [region]: { result: { ...result, items: [...previous, ...result.items.filter(item => !seen.has(item.id))] }, pending: false, attempted: page } };
      });
    }, reason => {
      inFlight.current.delete(region);
      if (alive.current) setStates(old => ({ ...old, [region]: { ...old[region], pending: false, attempted: page, error: reason instanceof AddonError ? reason.code : 'request' } }));
    });
  }, [profileId]);

  React.useEffect(() => {
    if (busy || detailOpen) return;
    let live=true;
    void loadAsianDramaFeatured(profileId,featured).then(items=>{
      if(live)setFeatureResult({region:featured,items});
    },reason=>{
      if(live)setFeatureResult({region:featured,items:[],error:reason instanceof AddonError?reason.code:'request'});
    });
    return ()=>{live=false;};
  }, [busy,detailOpen,featured,featureRetry,profileId]);

  const catalogueReady = Object.values(states).some(state => state?.result);
  React.useEffect(() => {
    if (detailOpen || busy) return;
    const requested = scopeIds([featured, ...(country ? [country] : []), ...(catalogueReady ? initialRegions : [])]);
    const capacity = Math.max(0, 2 - inFlight.current.size);
    requested.filter(region => !states[region]).slice(0, capacity).forEach(region => fetchRegion(region));
  }, [busy, detailOpen, featured, country, catalogueReady, states, fetchRegion]);

  React.useEffect(() => {
    if (editorialOnly || detailOpen || !catalogueReady) return;
    let live = true;
    void listWatchHistory(profileId).then(result => {
      if (live) { setHistory(result); setHistoryError(false); }
    }, () => { if (live) setHistoryError(true); });
    return () => { live = false; };
  }, [profileId, editorialOnly, detailOpen, catalogueReady, historyRevision]);

  const regionItems = (region: AsianDramaRegion) => states[region]?.result?.items ?? [];
  const active = states[featured];
  const leadFor = (region: AsianDramaRegion) => {
    const items = regionItems(region);
    return items.find(item => item.background) ?? items.find(item => item.poster) ?? items[0];
  };
  const currentFeature = featureResult?.region === featured ? featureResult : undefined;
  const lead = currentFeature && chooseDramaFeature(currentFeature.items,regionItems(featured));
  const allItems = new Map<string, AsianDramaItem>();
  for (const region of ASIAN_DRAMA_REGIONS) {
    for (const item of regionItems(region)) if (!allItems.has(item.id)) allItems.set(item.id, item);
  }
  if(lead&&!allItems.has(lead.id))allItems.set(lead.id,lead);
  const dramaHistory = [...(history ?? [])].sort((a, b) => b.updatedAt - a.updatedAt).flatMap(({progress}) => {
    const item = progress.mediaType === 'series' ? allItems.get(progress.itemId) : undefined;
    return item ? [{item, progress}] : [];
  });
  const resumeByTitle = new Map<string, typeof dramaHistory[number]>();
  for (const row of dramaHistory) {
    const p = row.progress;
    if (!p.completed && p.positionMs > 0 && p.positionMs < p.durationMs && !resumeByTitle.has(row.item.id)) resumeByTitle.set(row.item.id, row);
  }
  const resumable = [...resumeByTitle.values()].slice(0, 3);
  const resumeLead = lead && resumeByTitle.get(lead.id)?.progress;

  const regionScope = country ? [country] : scopeIds([...initialRegions, ...ASIAN_DRAMA_REGIONS.filter(region => states[region]?.result)]);
  // Interleave regions in the provider's own order so the mixed view doesn't
  // show the entire first country before the others. Deduplicate coproductions.
  const scopedItems: AsianDramaItem[] = [];
  const seen = new Set<string>();
  const regionalLists = regionScope.map(regionItems);
  const longest = Math.max(0, ...regionalLists.map(items => items.length));
  for (let i = 0; i < longest; i++) {
    for (const list of regionalLists) {
      const row = list[i];
      if (row && !seen.has(row.id)) { seen.add(row.id); scopedItems.push(row); }
    }
  }
  const availableYears = [...new Set(scopedItems.map(yearOf).filter(Boolean))].sort().reverse();
  const dramaGenres = genres();
  const filter = normalized(query.trim());
  const shown = scopedItems.filter(item =>
    (!genre || item.genreIds.includes(Number(genre))) && (!year || yearOf(item) === year) &&
    (!filter || [item.name, item.originalName].some(name => name && normalized(name).includes(filter))));
  if (sort === 'new') shown.sort((a, b) => (b.releaseInfo ?? '').localeCompare(a.releaseInfo ?? ''));
  if (sort === 'az') shown.sort((a, b) => a.name.localeCompare(b.name));
  const pages = regionScope.flatMap((region) => {
    const next = states[region]?.result?.nextPage;
    return next && !states[region]?.error ? [{region, next}] : [];
  });
  const explorePending = regionScope.some(region => states[region]?.pending || (!states[region] && (catalogueReady || !!country)));
  const exploreErrors = regionScope.filter(region => states[region]?.error);
  const saved = (queue ?? []).flatMap(row => {
    const item = row.mediaType === 'series' ? allItems.get(row.id) : undefined;
    return item ? [item] : [];
  });
  const displayedHistory = dramaHistory.filter(({progress}) => libraryTab !== 'completed' || progress.completed);
  const cardProps = {posterPattern, busy, cardActions, openTitle};
  function jump(section: string) {
    const heading = document.getElementById(guideKey(section));
    const board = root.current;
    if (!heading || !board?.contains(heading)) return;
    setActiveSection(section);
    heading.focus({ preventScroll: true });
    const workspace = section === 'featured' ? board.closest('.tsugi-direct-watch') : null;
    if (workspace) workspace.scrollTo({ top: 0, behavior: 'instant' });
    else heading.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  function browse(region: AsianDramaRegion | '', genre = '') {
    setCountry(region); setGenre(genre); setYear(''); setQuery(''); setLimit(morePerClick);
    jump('explore');
  }
  function showLibrary(tab: LibraryTab) { setLibraryTab(tab); jump('library'); }
  function retry(region: AsianDramaRegion) {
    fetchRegion(region, states[region]?.attempted ?? 1);
    if(region===featured)retryFeatured();
  }
  const status = (state: RegionState | undefined, region: AsianDramaRegion) =>
    state?.error === 'tmdb-auth' ? <div className="tsugi-drama-status">
      <p role="status">{editorialOnly ? <Trans>Drama metadata credentials have not been configured for this installation.</Trans> : <Trans>Connect TMDB in Watch settings to browse Asian Drama.</Trans>}</p>
      <button type="button" className="tsugi-drama-button" onClick={openTmdb} disabled={busy}><Trans>Open TMDB settings</Trans></button>
    </div> : state?.error ? <div className="tsugi-drama-status">
      <p role="status">{state.error === 'tmdb-rate' ? <Trans>TMDB has reached its request limit. Try again shortly.</Trans> : <Trans>TMDB couldn’t load this page.</Trans>}</p>
      <button type="button" className="tsugi-drama-button" onClick={() => retry(region)} disabled={busy}><Trans>Retry</Trans></button>
    </div> : <p role="status" className="tsugi-drama-status">{state?.result && !state.pending ? <Trans>No dramas on this page.</Trans> : <Trans>Loading dramas…</Trans>}</p>;

  return <section ref={root} className="tsugi-watch-board tsugi-asian-drama" data-ui="watch-asian-drama" data-origin-country={featured} aria-labelledby={titleId} hidden={detailOpen} inert={detailOpen}>
    <header className="tsugi-drama-mast" id={guideKey('featured')} tabIndex={-1}>
      <h1 id={titleId} className="sr-only"><Trans>Asian Drama</Trans></h1>
      <nav className="tsugi-drama-jump" aria-label={t`Drama page sections`}>
        <button type="button" aria-current={activeSection === 'featured' ? 'location' : undefined} onClick={() => jump('featured')}><Trans>Featured</Trans></button>
        <div className="tsugi-drama-country-jump">
          <select aria-label={t`Jump to country shelf`} value={screeningRooms.some(({code}) => code === activeSection) ? activeSection : ''}
            onChange={event => jump(event.currentTarget.value === 'all' ? initialRegions[0] : event.currentTarget.value)}>
            <option value="" disabled><Trans>Countries</Trans></option>
            <option value="all"><Trans>All countries</Trans></option>
            {screeningRooms.map(({code}) => <option key={code} value={code}>{regionName(code)}</option>)}
          </select>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </div>
        <button type="button" aria-current={activeSection === 'genres' ? 'location' : undefined} onClick={() => jump('genres')}><Trans>Genres</Trans></button>
        <button type="button" aria-current={activeSection === 'explore' ? 'location' : undefined} onClick={() => jump('explore')}><Trans>Explore all</Trans></button>
      </nav>
      {editorialTools}
      {!editorialOnly&&<button type="button" className="tsugi-drama-button" aria-label={t`My drama list`} title={t`My drama list`} onClick={() => showLibrary('saved')}><RailGlyph name="list"/><span><Trans>My drama list</Trans></span></button>}
    </header>

    <div className="tsugi-drama-premiere">
      <article className="tsugi-drama-hero" data-region={featured}>
        {lead && (lead.background || lead.poster) && <div className="tsugi-drama-hero-art" data-portrait={!lead.background}><Artwork src={[lead.background, lead.poster].filter((source): source is string => !!source)} alt="" eager/></div>}
        <div className="tsugi-drama-hero-copy">
          {lead ? <>
            <div className="tsugi-drama-hero-meta"><span>{regionName(featured)}</span>{yearOf(lead) && <span>{yearOf(lead)}</span>}</div>
            <h2 title={lead.name}>{lead.name}</h2>
            {lead.originalName && lead.originalName !== lead.name && <span className="tsugi-drama-hero-original" lang={lead.originalLanguage}>{lead.originalName}</span>}
            {lead.description && <p>{lead.description}</p>}
            <div className="tsugi-drama-actions">
              {resumeLead
                ? <button type="button" className="tsugi-drama-button tsugi-drama-primary" disabled={busy} onClick={() => openHistory(resumeLead)}><RailGlyph name="tv"/><Trans>Resume</Trans></button>
                : <button type="button" className="tsugi-drama-button tsugi-drama-primary" disabled={busy} onClick={() => openTitle(lead)}><RailGlyph name="tv"/><Trans>View episodes</Trans></button>}
              {resumeLead && <button type="button" className="tsugi-drama-button" disabled={busy} onClick={() => openTitle(lead)}><Trans>Details</Trans></button>}
              <DramaBookmark item={lead} action={cardActions(lead).find(action => action.id === 'queue')}/>
            </div>
          </> : <><h2>{regionName(featured)}</h2>{active?.error ? status(active, featured) : currentFeature?.error && active?.result ?
            status({ error:currentFeature.error,pending:false,attempted:1 },featured) :
            <p role="status" className="tsugi-drama-status">{currentFeature && active?.result ? <Trans>No recent dramas to feature.</Trans> : <Trans>Loading dramas…</Trans>}</p>}</>}
        </div>
      </article>
      <div className="tsugi-drama-program" role="group" aria-label={t`Production region`}
        data-selection-glide="border">
        {screeningRooms.map(({code}) =>
          <button key={code} type="button" className="tsugi-drama-program-row" aria-pressed={code === featured} onClick={() => setFeatured(code)}>
            {regionName(code)}
          </button>)}
        <SelectionGlide kind="border" selection={featured} keyboard/>
      </div>
    </div>

    {!editorialOnly&&<section className="tsugi-drama-section" aria-labelledby={guideKey('continue')}>
      <header className="tsugi-drama-section-head"><h2 id={guideKey('continue')} tabIndex={-1} className={!resumable.length&&!historyError?'sr-only':undefined}><Trans>Continue watching</Trans></h2>
        <button type="button" className="tsugi-drama-text" onClick={() => showLibrary('history')}><Trans>Viewing history</Trans><span aria-hidden="true">›</span></button>
      </header>
      {resumable.length ? <div className="tsugi-drama-resume-grid">{resumable.map(({item, progress}) => {
        const percentage = Math.round(progress.positionMs * 100 / progress.durationMs);
        return <button key={item.id} type="button" className="tsugi-drama-resume" disabled={busy} onClick={() => openHistory(progress)}>
          <span className="tsugi-drama-resume-art"><Artwork src={item.background ?? item.poster ?? ''} alt=""/><span style={{width: percentage + '%'}}/></span>
          <span><strong>{item.name}</strong><small>{progress.episodeTitle || regionName(item.originCountry)}</small><small><Trans>{percentage}% watched</Trans></small></span>
        </button>;
      })}</div> : historyError && <p className="tsugi-drama-empty" role="status"><Trans>Watch history is unavailable.</Trans></p>}
    </section>}

    {screeningRooms.map(({code, language, local}, i) => {
      const feature = leadFor(code);
      const others = regionItems(code).filter(item => item.id !== feature?.id).slice(0, 4);
      const name = regionName(code);
      const featureName = feature?.name;
      return <section key={code} className="tsugi-drama-section tsugi-drama-country" aria-labelledby={guideKey(code)}>
        <header className="tsugi-drama-section-head">
          <BrushHeading as="h2" id={guideKey(code)} tabIndex={-1} minLineHeight={1.18}>{name} <span lang={language}>{local}</span></BrushHeading>
          <button type="button" className="tsugi-drama-text" aria-label={t`Browse dramas from ${name}`} onClick={() => browse(code)}><Trans>Browse all</Trans><span aria-hidden="true">›</span></button>
        </header>
        {feature ? <div className="tsugi-drama-country-grid" data-reverse={i % 2 === 1}>
          <article className="tsugi-drama-spotlight" data-tmdb-id={feature.id}>
            <div className="tsugi-drama-spotlight-art">
              <button type="button" className="tsugi-drama-landscape" disabled={busy} title={featureName} aria-label={t`Details for ${featureName}`} onClick={() => openTitle(feature)}>
                <DramaSpotlightArtwork key={JSON.stringify([feature.background, feature.poster])} backdrop={feature.background} poster={feature.poster}/>
                <PosterArtworkOverlay caption={<span className="tsugi-drama-spotlight-copy"><strong>{feature.name}</strong></span>}
                  badges={<WatchRatingBadges item={feature} onArtwork/>}/>
              </button>
              <DramaBookmark item={feature} action={cardActions(feature).find(action => action.id === 'queue')}/>
            </div>
            <small className="tsugi-drama-spotlight-meta">{[yearOf(feature), genres().find(g => feature.genreIds.includes(g.id))?.name].filter(Boolean).join(' · ')}</small>
          </article>
          {others.map(item => <DramaCard key={item.id} item={item} {...cardProps}/>)}
        </div> : <p className="tsugi-drama-empty">{states[code]?.error ? <Trans>Couldn’t load this country’s catalogue.</Trans> :
          states[code]?.result ? <Trans>No titles from this country were returned.</Trans> : <Trans>Loading dramas…</Trans>}</p>}
      </section>;
    })}

    <section className="tsugi-drama-section" aria-labelledby={guideKey('genres')}>
      <header className="tsugi-drama-section-head"><h2 id={guideKey('genres')} tabIndex={-1}><Trans>Genres</Trans></h2></header>
      <div className="tsugi-drama-genres">{dramaGenres.slice(0, 4).map(({id, name}) => {
        const art = [...allItems.values()].find(item => initialRegions.includes(item.originCountry) && item.background && item.genreIds.includes(id))?.background;
        return <button type="button" key={id} onClick={() => browse('', String(id))}>{art && <Artwork src={art} alt=""/>}<strong>{name}</strong></button>;
      })}</div>
    </section>

    <section className="tsugi-drama-section" aria-labelledby={guideKey('explore')}>
      <header className="tsugi-drama-section-head">
        <div><h2 id={guideKey('explore')} tabIndex={-1}><Trans>Explore all dramas</Trans></h2><p><Trans>Filter the titles loaded from TMDB.</Trans></p></div>
        <button type="button" className="tsugi-drama-text" onClick={() => { setSort('popular'); browse(''); }}><Trans>Reset filters</Trans></button>
      </header>
      <div className="tsugi-drama-filters">
        <label className="tsugi-drama-search" data-tsugi-search="compact"><span className="sr-only"><Trans>Filter loaded titles</Trans></span><RailGlyph name="search"/><input type="search" maxLength={120} placeholder={t`Filter loaded titles`} value={query} onChange={event => { setQuery(event.currentTarget.value); setLimit(morePerClick); }}/></label>
        <label><span><Trans>Country</Trans></span><select value={country} onChange={event => { setCountry(event.currentTarget.value as AsianDramaRegion | ''); setYear(''); setLimit(morePerClick); }}>
          <option value=""><Trans>All countries</Trans></option>{ASIAN_DRAMA_REGIONS.map(code => <option key={code} value={code}>{regionName(code)}</option>)}
        </select></label>
        <label><span><Trans>Genre</Trans></span><select value={genre} onChange={event => { setGenre(event.currentTarget.value); setLimit(morePerClick); }}>
          <option value=""><Trans>All genres</Trans></option>{dramaGenres.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select></label>
        <label><span><Trans>Year</Trans></span><select value={year} onChange={event => { setYear(event.currentTarget.value); setLimit(morePerClick); }}>
          <option value=""><Trans>All years</Trans></option>{availableYears.map(y => <option key={y}>{y}</option>)}
        </select></label>
        <label><span><Trans>Sort</Trans></span><select value={sort} onChange={event => { setSort(event.currentTarget.value); setLimit(morePerClick); }}>
          <option value="popular"><Trans>Popular</Trans></option><option value="new"><Trans>Newest first</Trans></option><option value="az"><Trans>A to Z</Trans></option>
        </select></label>
      </div>
      {shown.length > 0 ? <div className="tsugi-drama-catalogue" data-ui="watch-asian-drama-grid">
        {shown.slice(0, limit).map(item => <DramaCard key={item.id} item={item} explore {...cardProps}/>)}</div>
        : !explorePending && exploreErrors.length === 0 && <p role="status" className="tsugi-drama-empty"><Trans>No loaded dramas match these filters.</Trans></p>}
      {explorePending && <p role="status" className="tsugi-drama-empty"><Trans>Loading dramas…</Trans></p>}
      {!!exploreErrors.length && (country ? status(states[country], country) :
        <p className="tsugi-drama-empty"><Trans>Some catalogues didn’t load. Select a country to retry.</Trans></p>)}
      {(shown.length > limit || pages.length > 0) && <div className="tsugi-drama-more">
        <button type="button" className="tsugi-drama-button" disabled={busy || (shown.length <= limit && explorePending)} onClick={() => {
          setLimit(limit + morePerClick);
          if (shown.length <= limit) { for (const {region, next} of pages.slice(0, 2)) fetchRegion(region, next); }
        }}><Trans>Load more dramas</Trans></button>
      </div>}
    </section>

    {!editorialOnly&&<section className="tsugi-drama-section" aria-labelledby={guideKey('library')}>
      <header className="tsugi-drama-section-head"><div><h2 id={guideKey('library')} tabIndex={-1}><Trans>My drama list</Trans></h2><p><Trans>Watch queue and episode history for dramas in this catalogue.</Trans></p></div>
        <button type="button" className="tsugi-drama-text" onClick={libraryTab === 'saved' ? openQueue : viewHistory}>{libraryTab === 'saved' ? <Trans>Open Watch queue</Trans> : <Trans>Open Watch history</Trans>}<span aria-hidden="true">›</span></button>
      </header>
      <div className="tsugi-drama-library-tabs" role="group" data-selection-glide="pill" data-glide-finish="cinematic" aria-label={t`Drama library views`}>
        <button type="button" className="tsugi-drama-button" aria-pressed={libraryTab === 'saved'} onClick={() => setLibraryTab('saved')}><Trans>Watchlist</Trans></button>
        <button type="button" className="tsugi-drama-button" aria-pressed={libraryTab === 'history'} onClick={() => setLibraryTab('history')}><Trans>History</Trans></button>
        <button type="button" className="tsugi-drama-button" aria-pressed={libraryTab === 'completed'} onClick={() => setLibraryTab('completed')}><Trans>Completed episodes</Trans></button>
      <SelectionGlide kind="pill" selection={libraryTab} keyboard/></div>
      {libraryTab === 'saved' ? (saved.length > 0 ? <div className="tsugi-drama-catalogue">
        {saved.map(item => <DramaCard key={item.id} item={item} {...cardProps}/>)}</div> :
        <p className="tsugi-drama-empty">{queue ? <Trans>Save a drama to add it to your Watch queue.</Trans> : <Trans>Loading your Watch queue…</Trans>}</p>
      ) : historyError ? <div className="tsugi-drama-status"><p role="status"><Trans>Watch history is unavailable.</Trans></p>
        <button type="button" className="tsugi-drama-button" onClick={refreshHistory}><Trans>Retry history</Trans></button></div>
      : displayedHistory.length > 0 ? <ul className="tsugi-drama-history">{displayedHistory.map(({item, progress}) =>
          <li key={JSON.stringify([item.id, progress.videoId])}><button type="button" className="tsugi-drama-text" disabled={busy} onClick={() => openHistory(progress)}>
            <strong>{item.name}</strong><span>{progress.episodeTitle || regionName(item.originCountry)}</span>{progress.completed && <small><Trans>Watched</Trans></small>}
          </button></li>)}</ul> : <p className="tsugi-drama-empty"><Trans>No matching episodes in your Watch history.</Trans></p>}
    </section>}
    <footer className="tsugi-drama-footer"><Trans>Catalogue by <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">TMDB</a>. Stream availability depends on your connected addons.</Trans></footer>
  </section>;
}
