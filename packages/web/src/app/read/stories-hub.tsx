import { localGradientArtwork } from '@/components/local-gradient-art';
import { ActionMorph } from '@/components/action-morph';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { discordShareActions } from '@/components/media/discord-share';
import { storyShare } from '@/lib/discord-share-model';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushBookmark, BrushCheck, BrushGrid, BrushList, BrushPlay, BrushRefresh, BrushSearch } from '@/components/tsugi-icons';
import { STORY_CATEGORIES, storySearchQuery, storyVideoId, filterStoryRows, type Story, type StoryCategory, type StoryCheckpoint, type StorySnapshot, type StoryDurationFilter, type StorySort } from './story-state';
import { CardContextMenu, type CardContextAction } from '@/components/media/card-context-menu';
import { StoryPartsDialog } from './story-parts-dialog';
import { SearchAction } from '@/components/shell/search-controls';
import { WatchIcon } from '@/components/shell/watch-icons';
import '@/components/shell/watch-appearance.css';
import './stories-hub.css';

const categoryLabel = (category: StoryCategory) => {
  switch (category) {
    case 'all-stories': return t({ id: 'All stories', message: 'All stories' });
    case 'reincarnation': return t({ id: 'Reincarnation', message: 'Reincarnation' });
    case 'kingdom-building': return t({ id: 'Kingdom building', message: 'Kingdom building' });
    case 'stone-age': return t({ id: 'Stone age', message: 'Stone age' });
    case 'apocalypse': return t({ id: 'Apocalypse & survival', message: 'Apocalypse & survival' });
    case 'system-progression': return t({ id: 'Systems & progression', message: 'Systems & progression' });
    case 'visual-stories': return t({ id: 'Visual stories & recaps', message: 'Visual stories & recaps' });
  }
};
const storyThemeArtwork = (category: Exclude<StoryCategory,'all-stories'>) => '/design/stories/themes/' + category + '.webp';
const storyTime = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60]
  .map((part, index) => index ? String(part).padStart(2, '0') : String(part)).join(':');
function isResume(row: StoryCheckpoint) { return row.positionMs >= 1000 && row.positionMs < row.durationMs - 2000; }
function resumePosition(row: StoryCheckpoint | undefined) { return row && isResume(row) ? row.positionMs : 0; }

type View = 'overview' | 'discover' | 'library' | 'history';
type Layout = 'cards' | 'list' | 'compact';
type Props = {
  state: StorySnapshot; history: StoryCheckpoint[]; saved: Story[]; pending: Story | null;
  historyFailed: boolean; libraryFailed: boolean; failed: Story | null;
  onRefresh(category: StoryCategory): void; onSearch(query: string): void; onImport(id: string): void; onLoadMore():void; onCancelDiscovery(): void; onCancelPlayback(): void;
  onPlay(story: Story, startMs: number): void; onSave(story: Story, saved: boolean): void; onRemoveHistory(id: string): void;
  onOpenSettings(): void;
};
function StoryThumbnail({ story }: {story: Story}) {
  const [failed, setFailed] = React.useState(false);
  return <span className="tsugi-story-art" aria-hidden="true"><BrushPlay/>{!failed && <img loading="lazy" referrerPolicy="no-referrer" src={'https://i.ytimg.com/vi/' + story.id + '/hqdefault.jpg'} alt="" onError={() => setFailed(true)}/>}</span>;
}
function StoryProgress({ checkpoint }: {checkpoint: StoryCheckpoint}) {
  return <progress className="tsugi-story-progress" aria-label={t({ id: 'Story progress', message: 'Story progress' })} max={checkpoint.durationMs} value={checkpoint.positionMs}/>;
}
function StoryCard({ story, checkpoint, saved, disabled, onPlay, onSave, onParts, actions }: {story: Story; checkpoint?: StoryCheckpoint; saved: boolean; disabled: boolean; onPlay(): void; onSave(): void; onParts(): void; actions: CardContextAction[]}) {
  const headingId = React.useId();
  const resume = resumePosition(checkpoint) > 0;
  return <CardContextMenu title={story.title} actions={actions} disabled={disabled}><article className="tsugi-story-card" data-ui="story-result" data-story-id={story.id}>
    <div className="tsugi-story-poster">
      <button type="button" className="tsugi-story-poster-play" disabled={disabled} onClick={onPlay} aria-label={resume ? t({ id: 'Resume', message: 'Resume' }) : t({ id: 'Play', message: 'Play' })} aria-describedby={headingId}>
        <StoryThumbnail key={story.id} story={story}/><span className="tsugi-story-poster-shade" aria-hidden="true"/><span className="tsugi-story-play-mark" aria-hidden="true"><BrushPlay/></span><span className="tsugi-story-duration">{storyTime(story.duration)}</span>
      </button>
      <button type="button" className="tsugi-story-save" disabled={disabled} aria-pressed={saved} aria-label={t({ id: 'Save story', message: 'Save story' })} aria-describedby={headingId} title={saved ? t({ id: 'Remove from library', message: 'Remove from library' }) : t({ id: 'Save to library', message: 'Save to library' })} onClick={onSave}><ActionMorph active={saved} idle={<BrushBookmark/>} selected={<BrushCheck/>}/></button>
      {checkpoint && <StoryProgress checkpoint={checkpoint}/>}
    </div>
    <div className="tsugi-story-card-copy"><h3 id={headingId} title={story.title}>{story.title}</h3><p>{story.creator} · <Trans id="YouTube">YouTube</Trans></p><button type="button" className="tsugi-story-parts-trigger" aria-haspopup="dialog" aria-describedby={headingId} disabled={disabled} onClick={onParts}><BrushList aria-hidden/><Trans id="Parts">Parts</Trans></button></div>
  </article></CardContextMenu>;
}
function ResumeCard({ story, disabled, onPlay, actions }: {story: StoryCheckpoint; disabled: boolean; onPlay(): void; actions: CardContextAction[]}) {
  const headingId = React.useId();
  return <CardContextMenu title={story.title} actions={actions} disabled={disabled}><article className="tsugi-story-resume-card" data-story-id={story.id}>
    <div className="tsugi-story-resume-poster">
      <button className="tsugi-story-poster-play" type="button" disabled={disabled} onClick={onPlay} aria-label={t({ id: 'Resume', message: 'Resume' })} aria-describedby={headingId}>
        <StoryThumbnail key={story.id} story={story}/><span className="tsugi-story-play-mark" aria-hidden="true"><BrushPlay/></span>
      </button>
      <StoryProgress checkpoint={story}/>
    </div>
    <div className="tsugi-story-resume-copy"><span className="yomi-eyebrow"><Trans id="YouTube">YouTube</Trans></span><h3 id={headingId} title={story.title}>{story.title}</h3><small>{storyTime((story.durationMs-story.positionMs)/1000)} <Trans id="remaining">remaining</Trans></small></div>
  </article></CardContextMenu>;
}
export function StoriesHub({state, history, saved, pending, failed, historyFailed, libraryFailed, onRefresh, onSearch, onImport, onLoadMore, onCancelDiscovery, onCancelPlayback, onPlay, onSave, onRemoveHistory, onOpenSettings}: Props) {
  const [view, setView] = React.useState<View>('overview');
  const [query, setQuery] = React.useState('');
  const [quickMode,setQuickMode] = React.useState<'search'|'import'|null>(null);
  const searchInput = React.useRef<HTMLInputElement>(null);
  const opener = React.useRef<HTMLButtonElement>(null);
  const inputId = React.useId();
  React.useLayoutEffect(()=>{if(quickMode)searchInput.current?.focus({preventScroll:true});},[quickMode]);
  const [inputError, setInputError] = React.useState<'link' | 'query' | null>(null);
  const [layout, setLayout] = React.useState<Layout>('cards');
  const [duration, setDuration] = React.useState<StoryDurationFilter>('all');
  const [sort, setSort] = React.useState<StorySort>('source');
  const [loadedFilter,setLoadedFilter]=React.useState('');
  const [parts,setParts]=React.useState<Story|null>(null);
  function showParts(story:Story) { onCancelDiscovery(); setParts(story); }
  const resetFilters=()=>{setDuration('all');setSort('source');setLoadedFilter('');};
  const disabled = !!pending;
  const resumes = history.filter(isResume);
  const byId = new Map(history.map(row => [row.id,row]));
  const savedIds = new Set(saved.map(row => row.id));
  function closeQuick(focus = false) {
    setQuickMode(null);setInputError(null);
    if(focus)opener.current?.focus({preventScroll:true});
  }
  function openQuick(mode:'search'|'import',from:HTMLButtonElement) {
    if(disabled)return;
    const active=document.activeElement;
    opener.current=active instanceof HTMLButtonElement&&active.matches('[data-rail-primary=search]')?active:from;
    setInputError(null);setQuickMode(mode);
    if(quickMode===mode)searchInput.current?.focus({preventScroll:true});
  }
  function navigate(next: View) {
    if (next !== 'discover') onCancelDiscovery();
    setView(next); setQuery(''); closeQuick();
    if(next!=='discover')resetFilters();
    else if(state.status==='idle'&&state.rows.length===0)onRefresh('all-stories');
  }
  function discover(category: StoryCategory) { setView('discover'); setQuery(''); closeQuick(); setLoadedFilter(''); onRefresh(category); }
  function importLink() {
    if (disabled) return;
    const id = storyVideoId(query);
    if (!id) { setInputError('link'); return; }
    closeQuick(true); setQuery(''); setView('discover'); resetFilters(); onImport(id);
  }
  function searchYouTube(event: React.FormEvent) {
    event.preventDefault();
    if (disabled) return;
    if (quickMode==='import' || storyVideoId(query) || /^(?:[a-z][a-z0-9+.-]*:\/\/|(?:www\.|m\.)?youtube\.com\/|youtu\.be\/)/i.test(query.trim())) { importLink(); return; }
    const value = storySearchQuery(query);
    if (!value) { setInputError('query'); return; }
    closeQuick(true); setView('discover'); setLoadedFilter(''); onSearch(value);
  }
  function refreshCurrent() {
    closeQuick(); setView('discover');
    if (state.request.startsWith('search:')) { setQuery(state.request.slice(7)); onSearch(state.request.slice(7)); }
    else if (state.request.startsWith('import:')) { setQuery(''); onImport(state.request.slice(7)); }
    else { setQuery(''); onRefresh(state.category); }
  }
  function play(story: Story) { onPlay(story,resumePosition(byId.get(story.id))); }
  function storyActions(story: Story): CardContextAction[] {
    const checkpoint=byId.get(story.id);
    const isSaved=savedIds.has(story.id);
    const result: CardContextAction[]=[
      {id:'play',label:resumePosition(checkpoint)>0?t({id:'Resume',message:'Resume'}):t({id:'Play',message:'Play'}),run:()=>play(story)},
    ];
    if(checkpoint&&checkpoint.positionMs>0)result.push({id:'restart',label:t({id:'Restart story',message:'Restart story'}),run:()=>onPlay(story,0)});
    result.push({id:'save',icon:isSaved?'trash':'heart',destructive:isSaved,group:t({id:"Library",message:"Library"}),label:isSaved?t({id:'Remove from library',message:'Remove from library'}):t({id:'Save to library',message:'Save to library'}),disabled:libraryFailed,run:()=>onSave(story,!isSaved)});
    if(checkpoint)result.push({id:'remove-history',icon:'history',destructive:true,group:t({id:"Library",message:"Library"}),label:t({id:'Remove from story history',message:'Remove from history'}),confirmLabel:t({id:'Confirm remove story history',message:'Confirm removal from history'}),disabled:historyFailed,run:()=>onRemoveHistory(story.id)});
    result.push({id:'story-parts',icon:'expand',group:t({id:'Source',message:'Source'}),label:t({id:'Parts & chapters',message:'Parts & chapters'}),run:()=>showParts(story)});
    result.push({id:'youtube',icon:'expand',group:t({id:"Source",message:"Source"}),label:t({id:'Open on YouTube',message:'Open on YouTube'}),run:()=>window.open('https://www.youtube.com/watch?v='+story.id,'_blank','noopener')});
    result.push(...discordShareActions(storyShare(story)));
    return result;
  }
  const base = view === 'library' ? saved : view === 'history' ? history : state.rows;
  const term = loadedFilter;
  const filtersActive=!!term.trim()||duration!=='all'||sort!=='source';
  const explicitSearch = state.request.startsWith('search:');
  const importing = state.request.startsWith('import:');
  const searchedTitle = explicitSearch ? state.request.slice(7) : '';
  const rows=filterStoryRows(base,term,duration,sort);
  const shown=rows.length,loaded=base.length;
  const longStories = state.rows.filter(story=>story.duration>=10800);
  const featuredRows = (longStories.length ? longStories : state.rows).slice(0,3);
  const cardGrid = (items: Story[], style: Layout | 'editorial' = layout) => <div className="tsugi-story-grid" data-layout={style}>{items.map(story => <StoryCard key={story.id} story={story} checkpoint={byId.get(story.id)} saved={savedIds.has(story.id)} disabled={disabled} actions={storyActions(story)} onPlay={()=>play(story)} onSave={()=>onSave(story,!savedIds.has(story.id))} onParts={()=>showParts(story)}/>)}</div>;
  const tabs: {id: View; label: string}[] = [
    {id:'overview', label:t({ id: 'Overview', message: 'Overview' })},
    {id:'discover', label:t({ id: 'Discover', message: 'Discover' })},
    {id:'library', label:t({ id: 'Library', message: 'Library' })},
    {id:'history', label:t({ id: 'History', message: 'History' })},
  ];
  return <div className="tsugi-stories-hub" data-story-view={view}>
    {parts&&<StoryPartsDialog key={parts.id} story={parts} loaded={[...state.rows,...saved,...history]}
      onClose={()=>setParts(null)} onPlay={onPlay} onPlayUpload={play}/>}
    <div className="tsugi-story-stage" data-ui={view==='overview'?'story-overview-hero':undefined} style={view==='overview'?{'--story-overview-art':`url(${localGradientArtwork('/design/stories/night-train.webp')})`} as React.CSSProperties:undefined}>
    <header className="tsugi-reading-header tsugi-story-top">
      <div className="tsugi-story-heading"><h1><Trans id="AI Slop Stories">AI Slop Stories</Trans></h1></div>
      <nav className="tsugi-story-tabs" data-selection-glide="border" aria-label={t({ id: 'Story sections', message: 'Story sections' })}>{tabs.map(tab=><button type="button" key={tab.id} aria-current={view===tab.id?'page':undefined} disabled={disabled} onClick={()=>navigate(tab.id)}>{tab.label}</button>)}<button type="button" data-glide-action="" disabled={disabled} onClick={onOpenSettings}><Trans id="Settings">Settings</Trans></button><SelectionGlide kind="border" selection={view} keyboard/></nav>
      <div className="tsugi-story-top-actions">
        <form className="watch-quick tsugi-story-quick" data-open={!!quickMode} onSubmit={searchYouTube} onKeyDown={event=>{if(quickMode&&event.key==='Escape'){event.preventDefault();closeQuick(true);}}}>
          <button type="button" className="tsugi-story-quick-trigger" data-ui="story-search-trigger" aria-expanded={quickMode==='search'} aria-controls={inputId} title={t({id:'Search YouTube stories',message:'Search YouTube stories'})} aria-label={t({id:'Search YouTube stories',message:'Search YouTube stories'})} disabled={disabled}
            onClick={event=>quickMode==='search'?closeQuick(true):openQuick('search',event.currentTarget)}><WatchIcon name="Search"/></button>
          <div id={inputId} className="tsugi-story-quick-field" inert={!quickMode} aria-hidden={!quickMode}>
            <input ref={searchInput} type="search" value={query} maxLength={2048} disabled={disabled} onChange={event=>{setQuery(event.target.value);setInputError(null);}} placeholder={quickMode==='import'?t({id:'Paste a YouTube video link',message:'Paste a YouTube video link'}):t({id:'Title or YouTube link',message:'Title or YouTube link'})}
              aria-label={quickMode==='import'?t({id:'YouTube video link',message:'YouTube video link'}):t({id:'Search YouTube stories',message:'Search YouTube stories'})} aria-invalid={!!inputError} aria-describedby={inputError?inputId+'-error':undefined}/>
            {quickMode&&<SearchAction label={quickMode==='import'?t({id:'Confirm video link',message:'Confirm video link'}):t({id:'Search YouTube',message:'Search YouTube'})} disabled={disabled||!query.trim()}/>}
          </div>
        </form>
        <button type="button" className="tsugi-read-action" data-ui="story-import-trigger" disabled={disabled} aria-expanded={quickMode==='import'} aria-controls={inputId} onClick={event=>{if(quickMode&&query.trim())importLink();else openQuick('import',event.currentTarget);}}><Trans id="Import video">Import video</Trans></button>
        <button type="button" className="tsugi-read-action" disabled={disabled} onClick={refreshCurrent}><BrushRefresh aria-hidden/><Trans id="Refresh">Refresh</Trans></button>
      </div>
    </header>
    {inputError && <p id={inputId+'-error'} role="alert" className="tsugi-read-error">{inputError==='link'?<Trans id="Paste a valid HTTPS YouTube video link.">Paste a valid HTTPS YouTube video link.</Trans>:<Trans id="Enter a story title or creator (up to 240 characters).">Enter a story title or creator (up to 240 characters).</Trans>}</p>}
    {historyFailed && <p role="alert" className="tsugi-read-error"><Trans id="Story history could not be confirmed. Existing saved data has not been replaced.">Story history could not be confirmed. Existing saved data has not been replaced.</Trans></p>}
    {libraryFailed && <p role="alert" className="tsugi-read-error"><Trans id="Story library could not be confirmed. Try again.">Story library could not be confirmed. Try again.</Trans></p>}
    {pending && <div className="tsugi-story-notice" role="status"><Trans id="Opening story…">Opening story…</Trans> <strong>{pending.title}</strong><button type="button" className="tsugi-read-action" onClick={onCancelPlayback}><Trans id="Cancel">Cancel</Trans></button></div>}
    {failed && <div className="tsugi-story-notice" role="alert"><p><Trans id="A playable video with picture and sound was not available.">A playable video with picture and sound was not available.</Trans> {failed.title}</p><button type="button" className="tsugi-read-action" onClick={()=>window.open('https://www.youtube.com/watch?v='+failed.id,'_blank','noopener')}><Trans id="Open on YouTube">Open on YouTube</Trans></button></div>}
    {view==='overview'&&<section className="tsugi-story-hero">
      <div className="tsugi-story-hero-copy">
        <span className="tsugi-story-art-kicker"><Trans id="The story collection">The story collection</Trans></span>
        <h2><Trans id="One more chapter.">One more chapter.</Trans></h2>
        <p><Trans id="Long-form illustrated stories, recaps and animated adventures from YouTube.">Long-form illustrated stories, recaps and animated adventures from YouTube.</Trans></p>
        <div className="tsugi-story-actions">
          {resumes[0]&&<button type="button" className="tsugi-read-action tsugi-series-primary" disabled={disabled} onClick={()=>play(resumes[0])}><BrushPlay aria-hidden/><Trans id="Resume story">Resume story</Trans></button>}
          <button type="button" className={'tsugi-read-action'+(!resumes.length?' tsugi-series-primary':'')} disabled={disabled} onClick={()=>navigate('discover')}><Trans id="Explore stories">Explore stories</Trans></button>
          <button type="button" className="tsugi-read-action" data-ui="story-saved-shortcut" disabled={disabled} onClick={()=>navigate('library')}><BrushBookmark aria-hidden/><Trans id="Saved stories">Saved stories</Trans><span data-count-badge="compact" aria-hidden="true">{saved.length}</span></button>
        </div>
      </div>
    </section>}
    </div>
    {view==='overview' ? <>
      <section className="tsugi-story-section" data-ui="story-continue"><header><div><h2><Trans id="Continue watching">Continue watching</Trans></h2><p><Trans id="Pick up where you left off.">Pick up where you left off.</Trans></p></div><button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>navigate('history')}><Trans id="View history">View history</Trans></button></header>{resumes.length ? <div className="tsugi-story-resume-grid" data-ui="story-resume">{resumes.slice(0,3).map(story=><ResumeCard key={story.id} story={story} disabled={disabled} actions={storyActions(story)} onPlay={()=>play(story)}/>)}</div> : <p className="tsugi-story-empty"><Trans id="No stories in progress.">No stories in progress.</Trans></p>}</section>
      <section className="tsugi-story-section">
        <header><div><h2><Trans id="Discover by theme">Discover by theme</Trans></h2>
          <p><Trans id="Choose a theme to find one-to-fourteen-hour videos.">Choose a theme to find one-to-fourteen-hour videos.</Trans></p></div>
          <button className="tsugi-read-action" type="button" disabled={disabled} onClick={()=>discover('all-stories')}><Trans id="Explore all">Explore all</Trans></button>
        </header>
        <div className="tsugi-story-moods" data-ui="story-theme-tiles">
          {STORY_CATEGORIES.filter((category):category is Exclude<StoryCategory,'all-stories'>=>category!=='all-stories').map(category=>
            <button type="button" key={category} data-story-theme={category} disabled={disabled} onClick={()=>discover(category)}>
              <img className="tsugi-story-mood-art" src={storyThemeArtwork(category)} alt="" decoding="async" draggable={false}/>
              <span className="tsugi-story-mood-label">{categoryLabel(category)}</span>
            </button>)}
        </div>
      </section>
      {featuredRows.length>0 && <section className="tsugi-story-section"><header><div><h2>{longStories.length ? <Trans id="For the long haul">For the long haul</Trans> : <Trans id="Discover stories">Discover stories</Trans>}</h2><p>{explicitSearch?searchedTitle:importing?t({id:"Imported video",message:"Imported video"}):categoryLabel(state.category)} · <Trans id="YouTube">YouTube</Trans></p></div><button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>navigate('discover')}><Trans id="View all">View all</Trans></button></header>{cardGrid(featuredRows,'editorial')}</section>}
      {saved.length>0 && <section className="tsugi-story-section"><header><h2><Trans id="Your saved stories">Your saved stories</Trans></h2><button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>navigate('library')}><Trans id="Open library">Open library</Trans></button></header>{cardGrid(saved.slice(0,4),'cards')}</section>}
    </> : <section className="tsugi-story-section tsugi-story-results" data-ui={view==='discover'?'story-discover':view==='library'?'story-library':'story-history'}>
      <header><div><h2>{tabs.find(tab=>tab.id===view)?.label}</h2><p>{view==='discover'?<Trans id="Long-form YouTube videos. Theme matches are suggestions, not verified AI authorship.">Long-form YouTube videos. Theme matches are suggestions, not verified AI authorship.</Trans>:view==='library'?<Trans id="Stories saved to your local library.">Stories saved to your local library.</Trans>:<Trans id="Your measured video playback history.">Your measured video playback history.</Trans>}</p></div></header>
      {view==='discover' && <nav className="tsugi-story-themes" data-selection-glide="border" aria-label={t({ id: 'Story themes', message: 'Story themes' })}>{STORY_CATEGORIES.map(category=><button type="button" key={category} aria-current={!explicitSearch&&!importing&&state.category===category?'page':undefined} disabled={disabled} onClick={()=>discover(category)}>{categoryLabel(category)}</button>)}<SelectionGlide kind="border" selection={state.category} keyboard/></nav>}
      <div className="tsugi-story-toolbar"><label className="tsugi-story-loaded-filter" data-tsugi-search="compact"><BrushSearch aria-hidden/><input className="tsugi-read-input" type="text" aria-label={t({id:'Filter loaded stories',message:'Filter loaded stories'})} placeholder={t({id:'Filter loaded stories',message:'Filter loaded stories'})} value={loadedFilter} maxLength={240} disabled={disabled} onChange={event=>setLoadedFilter(event.target.value)}/></label><select className="tsugi-read-input" disabled={disabled} aria-label={t({ id: 'Duration', message: 'Duration' })} value={duration} onChange={event=>setDuration(event.target.value as typeof duration)}><option value="all"><Trans id="All durations">All durations</Trans></option><option value="short"><Trans id="1–3 hours">1–3 hours</Trans></option><option value="medium"><Trans id="3–6 hours">3–6 hours</Trans></option><option value="long"><Trans id="6–14 hours">6–14 hours</Trans></option></select><select className="tsugi-read-input" disabled={disabled} aria-label={t({ id: 'Sort stories', message: 'Sort stories' })} value={sort} onChange={event=>setSort(event.target.value as typeof sort)}><option value="source"><Trans id="Original order">Original order</Trans></option><option value="title"><Trans id="Title">Title</Trans></option><option value="duration"><Trans id="Longest first">Longest first</Trans></option><option value="shortest"><Trans id="Shortest first">Shortest first</Trans></option><option value="creator"><Trans id="Creator A–Z">Creator A–Z</Trans></option></select>{filtersActive&&<button type="button" className="tsugi-read-action" disabled={disabled} onClick={resetFilters}><Trans id="Clear filters">Clear filters</Trans></button>}<div className="tsugi-story-layout" data-selection-glide="pill" role="group" aria-label={t({ id: 'Story layout', message: 'Story layout' })}><button type="button" disabled={disabled} aria-pressed={layout==='cards'} onClick={()=>setLayout('cards')}><BrushGrid aria-hidden/><Trans id="Cards">Cards</Trans></button><button type="button" disabled={disabled} aria-pressed={layout==='list'} onClick={()=>setLayout('list')}><BrushList aria-hidden/><Trans id="List">List</Trans></button><button type="button" disabled={disabled} aria-pressed={layout==='compact'} onClick={()=>setLayout('compact')}><Trans id="Compact">Compact</Trans></button><SelectionGlide kind="pill" selection={layout} keyboard/></div></div>
      {(view!=='discover'||state.page>0)&&<p className="tsugi-story-query" role="status" data-ui="story-result-count"><Trans id="{shown} shown · {loaded} loaded">{shown} shown · {loaded} loaded</Trans></p>}
      {view==='discover' && explicitSearch && <p className="tsugi-story-query"><Trans id="YouTube search: {searchedTitle}">YouTube search: {searchedTitle}</Trans></p>}
      {view==='discover' && importing && state.status==='ready' && state.rows[0] && savedIds.has(state.rows[0].id) && <p role="status" className="tsugi-story-query"><Trans id="Video added to your library.">Video added to your library.</Trans></p>}
      {view==='discover' && state.status==='loading' && <div className="tsugi-story-notice" role="status">{importing?<Trans id="Checking video details…">Checking video details…</Trans>:state.loadingMore?<Trans id="Finding more stories…">Finding more stories…</Trans>:<Trans id="Finding stories…">Finding stories…</Trans>}<button type="button" className="tsugi-read-action" onClick={onCancelDiscovery}><Trans id="Cancel">Cancel</Trans></button></div>}
      {view==='discover' && state.status==='error' && <p role="alert" className="tsugi-read-error">{importing?<Trans id="Could not import this video. It must be an accessible YouTube video lasting 1–14 hours.">Could not import this video. It must be an accessible YouTube video lasting 1–14 hours.</Trans>:state.hasMore?<Trans id="The search did not complete. Existing results are kept. Try loading more again.">The search did not complete. Existing results are kept. Try loading more again.</Trans>:<Trans id="YouTube could not complete this search. Refresh to try again.">YouTube could not complete this search. Refresh to try again.</Trans>}</p>}
      {rows.length ? cardGrid(rows) : <p className="tsugi-story-empty" role="status">{view==='discover' && state.status==='idle' ? <Trans id="Search YouTube by title or creator, choose a theme, or import a video link.">Search YouTube by title or creator, choose a theme, or import a video link.</Trans> : view==='discover' && state.status==='loading' ? <Trans id="Waiting for YouTube results.">Waiting for YouTube results.</Trans> : view==='discover' && state.status==='error' ? <Trans id="No stories available.">No stories available.</Trans> : view==='library' && !saved.length ? <Trans id="Save a story to add it to your library.">Save a story to add it to your library.</Trans> : view==='history' && !history.length ? <Trans id="No playback history yet.">No playback history yet.</Trans> : view==='discover' && state.hasMore ? <Trans id="No matches in the loaded results. Change filters or load more stories.">No matches in the loaded results. Change filters or load more stories.</Trans> : view==='discover' && filtersActive && base.length ? <Trans id="No matches for these filters. Clear filters to see loaded stories.">No matches for these filters. Clear filters to see loaded stories.</Trans> : view==='discover' && explicitSearch ? <Trans id="No matching 1–14 hour videos in the retrieved results. Try a different title or paste a video link.">No matching 1–14 hour videos in the retrieved results. Try a different title or paste a video link.</Trans> : <Trans id="No matching stories.">No matching stories.</Trans>}</p>}
      {view==='discover'&&!importing&&state.hasMore&&<div className="tsugi-story-more"><button type="button" className="tsugi-read-action tsugi-series-primary" disabled={disabled||state.status==='loading'} onClick={onLoadMore}>{state.loadingMore?<Trans id="Loading more…">Loading more…</Trans>:<Trans id="Load more stories">Load more stories</Trans>}</button><p><Trans id="Search more YouTube candidates while keeping your results and filters.">Search more YouTube candidates while keeping your results and filters.</Trans></p></div>}
      {view==='discover'&&!importing&&state.page>0&&!state.hasMore&&state.status==='ready'&&<p className="tsugi-story-query tsugi-story-end"><Trans id="End of this search batch. Try another theme or search for a different title or creator.">End of this search batch. Try another theme or search for a different title or creator.</Trans></p>}
    </section>}
  </div>;
}
