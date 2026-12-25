import { localGradientArtwork } from '@/components/local-gradient-art';
import { MorphingText } from '@/components/morphing-text';
import { ActionMorph } from '@/components/action-morph';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { useLingui } from '@lingui/react';
import { FiBookmark, FiCheck, FiSearch } from 'react-icons/fi';
import { useDesktopArea } from '@/lib/desktop-area';
import { readListenJournal, loadReadJournal, type JournalSource } from '@/lib/hosts/shell/taste-journal-media';
import { TsugiMediaIcon } from '@/components/tsugi-brand';
import { askMediaQuestion, supportsMediaPlanner, useMediaPlannerPreference } from '@/lib/media-planner';
import { MediaPlannerKeyMenu } from '@/components/media-planner-key';
import { readWatchArtworkCandidates } from '@/lib/hosts/shell/watch-artwork';
import { watchResumePresentation } from '@/lib/hosts/shell/watch-presentation';
import { Artwork } from '@/components/media/cards';
import { watchLandscapeSources, watchPosterSources } from '@/lib/watch-poster-pattern';
import { listWatchHistory, listMalAnime, loadAddonMetadata, loadTmdbTitle, type WatchCollectionItem, type WatchHistoryEntry } from '@/lib/hosts/shell/stremio';
import { tasteHistory, tasteJournalDays, tasteKind, tasteKinds, unseenTasteTitles, type TasteKind, type TasteSeed, type TasteTitle } from '@/lib/hosts/shell/watch-taste';
import { loadExactPublicAnime, loadPublicAnimeGenre } from './anime-public-discovery';
import { WatchHype } from './watch-hype';
import { SelectionGlide } from './selection-glide';
import { WatchTasteWave } from './watch-taste-wave';
import { TasteAnswer, TasteMission } from './watch-taste-mission';
import { TasteMonitor } from './watch-taste-monitor';
import { TasteClock, TasteGreeting, TasteWatchStats } from './watch-taste-instruments';
import { parseTasteCommand, type TasteCommandScope } from './watch-taste-command';
import { TasteTimeline, tasteMedia as media, tasteMediumLabel as mediumLabel, type TasteMedium as Medium } from './watch-taste-timeline';
import './watch-taste.css';
import './watch-taste-desk.css';
import './watch-taste-monitor.css';

type Shelf = { items: TasteTitle[]; seed?: string; failed?: boolean };
type Filter = TasteKind | 'all';
const deviceActivityKey = (profileId: number|string) => 'tsugi-taste-device-activity:' + profileId;
type LibraryView = 'library' | 'taste' | 'saved';
type Pick = { item: TasteTitle; kind: TasteKind; seed?: string };
const titleKey = (item: WatchCollectionItem) => JSON.stringify([item.mediaType, item.id]);
const label = (kind: Filter) => kind === 'anime' ? t`Anime` : kind === 'series' ? t`Series` : kind === 'movie' ? t`Movies` : t`All`;

function storedDismissals(profileId: number|string) {
  try {
    const state: unknown = JSON.parse(localStorage.getItem('tsugi-watch-taste-dismissed:' + profileId) ?? 'null');
    return Array.isArray(state) ? state.filter((key): key is string => typeof key === 'string' && key.length <= 512).slice(0, 100) : [];
  } catch { return []; }
}

async function readRelated(profileId: number, kind: TasteKind, seed: TasteSeed, signal: AbortSignal) {
  if (kind !== 'anime') return (await loadTmdbTitle(profileId, kind, seed.id)).related ?? [];
  const genres = seed.malId !== undefined
    ? (await loadExactPublicAnime('mal:' + seed.malId, signal))?.genres
    : (await loadAddonMetadata(profileId, 0, seed.mediaType, seed.id, true)).genres;
  for (const genre of genres?.slice(0, 3) ?? []) {
    if (signal.aborted) return [];
    const items = await loadPublicAnimeGenre(genre, signal);
    if (items.length) return items;
  }
  return [];
}

function JournalFilters({ value, choose, group }: { value: Filter; choose(value: Filter): void; group: string }) {
  return <div className="tsugi-taste-pills" role="group" aria-label={group} data-selection-glide="pill" data-glide-finish="cinematic">
    {(['all','movie','series','anime'] as const).map(kind => <button key={kind} type="button" aria-pressed={kind === value} onClick={() => choose(kind)}>{label(kind)}</button>)}
    <SelectionGlide kind="pill" selection={value} keyboard/>
  </div>;
}

export type ServerTasteSource = {scopeKey:string;history(signal:AbortSignal):Promise<WatchHistoryEntry[]>;related(kind:TasteKind,seed:TasteSeed,signal:AbortSignal):Promise<TasteTitle[]>;artwork(progress:WatchHistoryEntry['progress']):string[]};

export function WatchTaste({ serverSource, profileId, active, hidden, busy, headingId, posterPattern, masthead, openTitle, resumeTitle, favorites, changeFavorite, openFavorites, openContinue, searchWatch, actions }: {
  serverSource?:ServerTasteSource;
  profileId: number;
  active: boolean;
  hidden: boolean;
  busy: boolean;
  headingId: string;
  posterPattern?: string;
  masthead?: {name?: string};
  openTitle(item: TasteTitle, opener?: HTMLElement): void;
  resumeTitle(progress: WatchHistoryEntry['progress'], opener: HTMLElement): void;
  favorites?: WatchCollectionItem[];
  changeFavorite(item: TasteTitle, enabled: boolean): Promise<boolean>;
  openFavorites(): void;
  openContinue(): void;
  searchWatch(kind: TasteKind, query: string): void;
  actions?: React.ReactNode;
}) {
  const scopeKey=serverSource?.scopeKey??profileId;
  const related=React.useCallback((kind:TasteKind,seed:TasteSeed,signal:AbortSignal)=>serverSource?serverSource.related(kind,seed,signal):readRelated(profileId,kind,seed,signal),[serverSource,profileId]);
  const { i18n } = useLingui();
  const desktop = useDesktopArea();
  const [shelves, setShelves] = React.useState<Partial<Record<TasteKind, Shelf>>>({});
  const [history, setHistory] = React.useState<WatchHistoryEntry[]>();
  const [historyFailed, setHistoryFailed] = React.useState(false);
  const [retry, setRetry] = React.useState(0);
  const [showHype, setShowHype] = React.useState(false);
  const hypeRef = React.useRef<HTMLElement>(null);
  const [view, setView] = React.useState<LibraryView>('library');
  const [libraryFilter, setLibraryFilter] = React.useState<Filter>('all');
  const [featuredKey, setFeaturedKey] = React.useState('');
  const [commandScope, setCommandScope] = React.useState<TasteCommandScope>('library');
  const [commandQuery, setCommandQuery] = React.useState('');
  const [terminalMode,setTerminalMode]=React.useState(false);
  const [terminalLog,setTerminalLog]=React.useState<string[]>([]);
  const [matrix,setMatrix]=React.useState(false);
  const preference = useMediaPlannerPreference();
  const [asking, setAsking] = React.useState(false);
  const [answer, setAnswer] = React.useState('');
  const [commandStatus, setCommandStatus] = React.useState('');
  const [commandShelf, setCommandShelf] = React.useState<Shelf & {kind:TasteKind}>();
  const commandFlight = React.useRef<AbortController|null>(null);
  const commandInput = React.useRef<HTMLInputElement>(null);
  const terminalLogRef=React.useRef<HTMLDivElement>(null);
  const focusCommandInput=React.useCallback(()=>commandInput.current?.focus({preventScroll:true}),[]);
  React.useLayoutEffect(()=>{const node=terminalLogRef.current;if(node)node.scrollTop=node.scrollHeight;},[terminalLog]);
  const plannerRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!active || hidden) commandFlight.current?.abort();
    return () => commandFlight.current?.abort();
  },[active,hidden]);
  const libraryRef = React.useRef<HTMLElement>(null);
  const [day, setDay] = React.useState(6);
  const [libraryDay, setLibraryDay] = React.useState<number>();
  const [activityFilter, setActivityFilter] = React.useState<Medium | 'all'>('all');
  const [activityExpanded, setActivityExpanded] = React.useState(false);
  const [deviceActivity, setDeviceActivity] = React.useState(() => {
    try { return localStorage.getItem(deviceActivityKey(scopeKey)) === 'on'; } catch { return false; }
  });
  const [deviceSources, setDeviceSources] = React.useState<Partial<Record<'music'|'books'|'manga',JournalSource>>>({});
  const [pickFilter, setPickFilter] = React.useState<Filter>('all');
  const [selected, setSelected] = React.useState('');
  const [dismissed, setDismissed] = React.useState(() => storedDismissals(scopeKey));
  const [feedback, setFeedback] = React.useState('');
  const builderRef = React.useRef<HTMLElement>(null);
  const language = i18n.locale;
  const artwork = React.useMemo(() => serverSource?serverSource.artwork:history ? readWatchArtworkCandidates(profileId) : () => [],[serverSource,profileId,history]);

  React.useEffect(() => {
    if (!active || hidden) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function refresh() {
      setHistoryFailed(false);
      try {
        const [entries, anime] = serverSource?[await serverSource.history(signal),undefined] as const:await Promise.all([listWatchHistory(profileId), listMalAnime(profileId).catch(() => undefined)]);
        if (signal.aborted) return;
        setHistory(entries);
        const seen = tasteHistory(entries, anime?.matches ?? [],!!serverSource);
        for (const kind of tasteKinds) {
          void (async () => {
            let shelf: Shelf = { items: [] };
            for (const seed of seen[kind].seeds) {
              if (signal.aborted) return;
              try {
                const results = await related(kind,seed,signal);
                const items = unseenTasteTitles(kind, results, seen[kind],!!serverSource);
                if (items.length) {
                  shelf = { items, seed: seed.title };
                  break;
                }
              } catch {
                shelf.failed = true;
              }
            }
            if (!signal.aborted) setShelves(previous => ({ ...previous, [kind]: shelf }));
          })();
        }
      } catch {
        if (!signal.aborted) setHistoryFailed(true);
      }
    }

    void refresh();
    return () => controller.abort();
  }, [profileId, active, hidden, retry,serverSource,related]);

  React.useEffect(() => {
    if (!active || hidden || !deviceActivity) return;
    let live = true;
    setDeviceSources({music:readListenJournal()});
    for (const source of ['books','manga'] as const) {
      void loadReadJournal(source).then(result => { if (live) setDeviceSources(previous => ({...previous,[source]:result})); });
    }
    return () => { live = false; };
  },[active,hidden,deviceActivity]);

  const now = new Date();
  const weekDays = tasteJournalDays(history ?? [], now);
  const enabledSources=Object.values(deviceSources);
  const localRows = deviceActivity ? enabledSources.flatMap(source => source.rows) : [];
  const days = weekDays.map(({date,entries}, i) => {
    const nextDate = weekDays[i + 1]?.date ?? new Date(now.getFullYear(),now.getMonth(),now.getDate() + 1);
    const watch = entries.map(({kind,entry}) => ({medium:'watch' as const,kind,at:entry.updatedAt,
      key:JSON.stringify([entry.progress.mediaType,entry.progress.itemId,entry.progress.videoId]),title:entry.progress.title,
      detail:entry.progress.episodeTitle, state:entry.progress.completed ? t`Finished` : t`In progress`,
      item:{id:entry.progress.itemId,mediaType:entry.progress.mediaType,name:entry.progress.title},art:artwork(entry.progress),
    }));
    const local = localRows.flatMap((row, index) => row.at !== null && row.at >= +date && row.at < +nextDate ? [{
      medium:row.kind === 'music' ? 'listen' as const : 'read' as const,
      at:row.at,key:'device:' + index,title:row.title,detail:row.subtitle,rowKind:row.kind,
    }] : []);
    return { date, entries:[...watch,...local].sort((a,b) => b.at - a.at) };
  });
  const currentDay = days[day], week = days.reduce((total, date) => total + date.entries.length, 0);
  const dateText = currentDay.date.toLocaleDateString(language,{day:'numeric',month:'long',weekday:'long'});
  const metricReady=(kind: Medium)=>kind==='watch' ? !!history : deviceActivity &&
    (kind==='listen' ? deviceSources.music?.status==='ready' :
      deviceSources.books?.status==='ready' || deviceSources.manga?.status==='ready');
  const activity = currentDay.entries.filter(row => activityFilter === 'all' || row.medium === activityFilter);
  const activityCount=activity.length;
  const allPicks: Pick[] = tasteKinds.flatMap(kind => {
    const shelf = commandShelf?.kind===kind ? commandShelf : shelves[kind];
    return shelf?.items.map(item => ({ kind, item, seed:shelf.seed })) ?? [];
  });
  const picks = allPicks.filter(({kind,item}) => (pickFilter === 'all' || pickFilter === kind) && !dismissed.includes(titleKey(item)));
  const index = Math.max(0, picks.findIndex(({item}) => titleKey(item) === selected));
  const pick = picks[index];
  const sameKind = pick ? allPicks.filter(({kind,item}) => kind === pick.kind && !dismissed.includes(titleKey(item))) : [];
  const seedTitle = pick?.seed;
  const saved = pick && favorites?.some(item => titleKey(item) === titleKey(pick.item));
  const pending = !historyFailed && tasteKinds.some(kind => !shelves[kind]);
  const recent = React.useMemo(() => {
    const seen = new Set<string>();
    return [...(history ?? [])].sort((a,b) => b.updatedAt-a.updatedAt).flatMap(({progress,updatedAt,importedStremio}) => {
      const kind = tasteKind(progress.mediaType,progress.itemId);
      const item = {id:progress.itemId,mediaType:progress.mediaType,name:progress.title};
      const key = titleKey(item);
      if (!kind || seen.has(key)) return [];
      seen.add(key);
      return [{item,kind,key,art:artwork(progress),detail:progress.episodeTitle,progress,updatedAt,importedStremio}];
    }).slice(0,12);
  },[history,artwork]);
  const featured = recent.find(({key})=>key===featuredKey) ?? recent[0];
  const featuredArt = featured?.art ?? [];
  const featuredResume=featured ? watchResumePresentation(featured.progress) : undefined;
  const featuredPercent=featured?.progress.completed ? 100 : featuredResume?.percent;
  const resumable = featured && !featured.progress.completed &&
    featured.progress.positionMs > 0 && featured.progress.positionMs < featured.progress.durationMs;
  const libraryRows = view==='saved'
    ? (favorites ?? []).flatMap(item=>{
        const kind=tasteKind(item.mediaType,item.id);
        return kind ? [{item,kind,key:titleKey(item),art:[],detail:undefined}] : [];
      }) : recent;
  const dayTitles = libraryDay === undefined || view !== 'library' ? undefined
    : new Set(days[libraryDay].entries.flatMap(row => 'item' in row ? [titleKey(row.item)] : []));
  const visibleLibrary = libraryRows.filter(({kind, key}) =>
    (libraryFilter==='all'||kind===libraryFilter) && (!dayTitles || dayTitles.has(key))).slice(0,view==='library'?9:6);
  function selectActivityDay(index: number) {
    setDay(index);
    setActivityExpanded(false);
    setLibraryDay(index);
    setView('library');
    const watch = days[index].entries.find(row => 'item' in row);
    if(watch && 'item' in watch) {
      const title = titleKey(watch.item);
      if(recent.some(row=>row.key===title)) setFeaturedKey(title);
    }
  }
  const scopeOptions: {scope:TasteCommandScope;title:string;ready:boolean}[] = [
    {scope:'library',title:t`My Library`,ready:!!desktop?.openLibrarySearch},
    {scope:'movie',title:t`Movies`,ready:true},
    {scope:'series',title:t`Series`,ready:true},
    {scope:'anime',title:t`Anime`,ready:true},
    {scope:'music',title:t`Music`,ready:!!desktop?.openMusicSearch},
    {scope:'manga',title:t`Manga`,ready:!!desktop?.openMangaSeriesSearch},
    {scope:'books',title:t`Books`,ready:!!desktop?.openBooks && !!desktop?.openLibrarySearch},
    {scope:'light-novels',title:t`Light Novels`,ready:!!desktop?.openNovelSeriesSearch},
  ];
  const commandIntent = parseTasteCommand(commandQuery,commandScope);
  const terminalCommand=terminalMode||commandQuery.trim().startsWith('/');
  const telemetry=media.map(kind=>({label:mediumLabel(kind),count:metricReady(kind)?days.reduce((sum,date)=>sum+date.entries.filter(row=>row.medium===kind).length,0):null}));
  function runTerminal(raw:string){
    const command=raw.trim().replace(/^\//,'').toLowerCase();
    const profile=masthead?.name?.trim()||t`Current profile`;
    if(command==='clear'){setTerminalLog([]);return;}
    let lines:string[];
    switch(command){
      // eslint-disable-next-line lingui/no-unlocalized-strings -- terminal command names are literal input.
      case 'help': lines=[t`Available commands`, 'help  ·  status  ·  whoami', 'scan  ·  matrix  ·  clear',t`Use / before a command when searching media.`];break;
      case 'status': lines=[t`TSUGI media terminal`,preference.key?t`AI provider configured for this session.`:t`AI questions require a key.`,...telemetry.map(metric=>`${metric.label}: ${metric.count??'–'}`)];break;
      case 'whoami': lines=[t`Active profile: ${profile}`];break;
      case 'matrix': setMatrix(value=>!value);lines=[matrix?t`Matrix effect off`:t`Matrix effect on`];break;
      // eslint-disable-next-line lingui/no-unlocalized-strings -- simulated protocol labels; no network I/O.
      case 'scan': lines=[t`Simulated port scan · No network access`, '22/TCP  SSH  [DEMO]', '80/TCP  HTTP [DEMO]', '443/TCP TLS  [DEMO]', t`Demonstration complete.`];break;
      default: lines=[t`Command not found. Type help.`];
    }
    setTerminalLog(previous=>[...previous,`> ${raw.trim()}`,...lines].slice(-30));
  }
  async function ask(question: string) {
    if (!supportsMediaPlanner()) { setCommandStatus(t`AI questions aren’t available in this build. You can still search for a title.`); return; }
    if (!preference.key) { setCommandStatus(t`Add an AI key in AI settings to answer questions. Title search doesn’t need a key.`); return; }
    const questionDomain = commandScope === 'library' ? 'media' : commandScope === 'movie' ? 'movies' : commandScope;
    commandFlight.current?.abort();
    const request = new AbortController();
    commandFlight.current = request;
    setAsking(true); setAnswer(''); setCommandStatus('');
    try {
      const result = await askMediaQuestion({domain:questionDomain,question,preference,signal:request.signal});
      if (request.signal.aborted) return;
      if (result.status === 'answered') setAnswer(result.answer);
      else setCommandStatus(result.status === 'out-of-scope' ? t`Ask about the selected media category.` : t`The AI provider could not answer. Check your key or try again.`);
    } catch { if (!request.signal.aborted) setCommandStatus(t`Could not get an answer. Try again.`); }
    finally { if(commandFlight.current===request) { commandFlight.current=null; setAsking(false); } }
  }
  async function runCommand(event: React.FormEvent) {
    event.preventDefault();
    if (!commandQuery.trim() || busy || asking) return;
    const intent = commandIntent;
    commandFlight.current?.abort();
    setCommandStatus(''); setAnswer('');
    if(terminalCommand){runTerminal(commandQuery);setCommandQuery('');return;}
    setTerminalLog([]);
    if (intent.kind==='question') { await ask(intent.question); return; }
    if (intent.kind==='continue') { openContinue(); return; }
    if (intent.kind==='library' && desktop?.openLibrarySearch) { desktop.openLibrarySearch(); return; }
    if (intent.kind==='mix' && desktop?.openMusicMix) { desktop.openMusicMix(intent.prompt); return; }
    if (intent.kind==='double-feature') {
      setView('taste');
      requestAnimationFrame(()=>{
        const panel = plannerRef.current?.querySelector('details');
        if (!panel) return;
        panel.open=true;
        panel.scrollIntoView({block:'nearest'});
        panel.querySelector('input')?.focus({preventScroll:true});
      });
      return;
    }
    if (intent.kind==='related-anime') {
      const match = history?.find(({progress,importedStremio})=>!importedStremio && progress.completed &&
        tasteKind(progress.mediaType,progress.itemId)==='anime' &&
        progress.title.normalize('NFKC').toLowerCase()===intent.title.toLowerCase());
      const seed = match && tasteHistory([match],[],!!serverSource).anime.seeds[0];
      if (!seed) {
        setCommandStatus(t`This works with a supported anime you finished in Watch. Search Anime by title to find something else.`);
        return;
      }
      const task=new AbortController();
      commandFlight.current=task;
      setCommandStatus(t`Looking for related anime…`);
      try {
        const results=unseenTasteTitles('anime',await related('anime',seed,task.signal),tasteHistory(history??[],[],!!serverSource).anime,!!serverSource);
        if(task.signal.aborted)return;
        if(!results.length){setCommandStatus(t`No related catalogue titles found.`);return;}
        setCommandShelf({items:results,seed:seed.title,kind:'anime'});
        setPickFilter('anime');setSelected('');setFeedback('');setCommandStatus('');
        showLibrary('taste');
      }catch{if(!task.signal.aborted)setCommandStatus(t`Couldn’t load related anime. Try again.`);}
      return;
    }
    if (intent.kind==='search') {
      const {scope,query}=intent;
      if (!scopeOptions.some(option=>option.scope===scope && option.ready)) {
        setCommandStatus(t`This search is not available in the current workspace.`);return;
      }
      if(scope==='music')desktop?.openMusicSearch?.(query);
      else if(scope==='manga')desktop?.openMangaSeriesSearch?.(query);
      else if(scope==='light-novels')desktop?.openNovelSeriesSearch?.(query);
      else if(scope==='books')desktop?.openLibrarySearch?.(query,'book');
      else if(scope==='library')desktop?.openLibrarySearch?.(query);
      else searchWatch(scope,query);
      return;
    }
    setCommandStatus(t`Try a title, a media question, or one of the example commands.`);
  }
  function jump(node: HTMLElement | null) {
    node?.focus({ preventScroll:true });
    node?.scrollIntoView({ block:'start' });
  }

  async function missionPicks(seed: TasteSeed, kind: TasteKind, signal: AbortSignal) {
    const seen = tasteHistory(history ?? [],[],!!serverSource)[kind];
    const candidates = unseenTasteTitles(kind,await related(kind,seed,signal),seen,!!serverSource);
    if (signal.aborted || !candidates.length) return false;
    setCommandShelf({items:candidates,seed:seed.title,kind});
    setPickFilter(kind); setSelected(''); setFeedback('');
    showLibrary('taste');
    return true;
  }



  function openHype() {
    setShowHype(true);
    requestAnimationFrame(() => jump(hypeRef.current));
  }
  function showLibrary(next: LibraryView) {
    setView(next);
    requestAnimationFrame(() => jump(next==='taste' ? builderRef.current : libraryRef.current));
  }

  function toggleDeviceActivity() {
    try { localStorage.setItem(deviceActivityKey(scopeKey),deviceActivity ? 'off' : 'on'); } catch { /* Session choice still applies. */ }
    if (deviceActivity && activityFilter !== 'watch') setActivityFilter('all');
    if (!deviceActivity) setDeviceSources({});
    setDeviceActivity(!deviceActivity);
  }

  function browse(step: number) {
    const next = picks[(index + step + picks.length) % picks.length];
    if (next) { setSelected(titleKey(next.item)); setFeedback(''); }
  }

  function storeDismissals(next: string[], message: string) {
    setDismissed(next);
    try {
      localStorage.setItem('tsugi-watch-taste-dismissed:' + scopeKey, JSON.stringify(next));
      setFeedback(message);
    } catch { setFeedback(t`This change applies until you close the journal.`); }
  }

  return <section className="tsugi-taste tsugi-taste-desk" data-ui="watch-taste" aria-labelledby={headingId} hidden={hidden} inert={hidden}>
    <section className="tsugi-taste-hero" aria-label={t`Daily watch journal`} data-has-feature={!!featured||undefined} data-taste-bleed={!!masthead||undefined}>
      {featured && <div className="tsugi-taste-hero-art" aria-hidden="true">
        <img src={localGradientArtwork("/design/watch/watch-taste-waterfront.webp")} alt="" draggable={false}/>
        {!!featuredArt.length && <Artwork key={featured?.key} src={featuredArt} alt="" eager highPriority className="tsugi-taste-featured-backdrop"/>}
      </div>}
      {masthead && <header className="tsugi-taste-hero-masthead">
        <h3 id={headingId}><TasteGreeting name={masthead.name} active={active}/></h3>
        <TasteClock active={active}/>
      </header>}
      <TasteMonitor active={active&&!hidden} matrix={matrix} telemetry={telemetry} focusPrompt={focusCommandInput}
        settings={<MediaPlannerKeyMenu disabled={busy} questions/>}
        output={<>{(asking || answer) ? <TasteAnswer key={answer} answer={answer}/> : terminalLog.length ? <div ref={terminalLogRef} className="tsugi-taste-crt-log" role="log" aria-label={t`Terminal output`} tabIndex={0}>{terminalLog.map((line,index)=><p key={index}>{line}</p>)}</div> : <div className="tsugi-taste-crt-idle">
          <span aria-hidden="true">&gt;_</span>
          <p><Trans>Search your library or ask a media question.</Trans></p>
          <small>{preference.key ? t`AI questions are enabled for this session.` : t`Title search works without an AI key.`}</small><small><Trans>Terminal: type /help for commands.</Trans></small>
        </div>}{commandStatus && <p className="tsugi-taste-crt-message" role="status">{commandStatus}</p>}</>}
        avatar={powered=><WatchTasteWave phosphor state={asking?'asking':answer?'answer':preference.key?'ready':'standby'} active={active&&!hidden&&powered} onOpen={focusCommandInput}/>}
        prompt={<form className="tsugi-taste-command-form" onSubmit={event=>void runCommand(event)}>
          <select aria-label={t`Search in`} value={terminalMode?"terminal":commandScope} onChange={event=>{const value=event.target.value;setTerminalMode(value==="terminal");if(value!=="terminal")setCommandScope(value as TasteCommandScope);}}>
            {scopeOptions.map(({scope,title,ready})=><option key={scope} value={scope} disabled={!ready}>{title}</option>)}
            <option value="terminal"><Trans>Terminal</Trans></option>
          </select>
          <input ref={commandInput} aria-label={t`Search or ask`} type="search" maxLength={200} value={commandQuery} placeholder={terminalMode?t`Type help…`:t`Search or ask`} onChange={event=>setCommandQuery(event.target.value)}/>
          <button type="submit" className="tsugi-taste-link" disabled={busy||asking||!commandQuery.trim()}><FiSearch aria-hidden/><MorphingText text={asking ? t`Asking…` : terminalCommand?t`Run`:commandIntent.kind==='question' ? t`Ask AI` : t`Search`}/></button>
        </form>}/>
      <div className="tsugi-taste-hero-copy" key={featured?.key ?? 'empty'} data-taste-stage>
        <p className="tsugi-taste-eyebrow"><Trans>Featured from your history</Trans></p>
        <h2 data-long-title={((featured?.item.name.length ?? 0) > 46)||undefined}>{featured?.item.name ?? t`Your viewing journal`}</h2>
        <p className="tsugi-taste-muted">{featured ? featured.detail ?? label(featured.kind) : historyFailed
          ? t`Watch activity could not be refreshed.` : history ? t`Titles appear here after you watch them.` : t`Loading watch activity…`}</p>
        <div className="tsugi-taste-actions">
          {resumable && <button type="button" data-primary disabled={busy} onClick={event=>resumeTitle(featured.progress,event.currentTarget)}><Trans>Resume watching</Trans></button>}
          {featured && <button type="button" data-primary={!resumable || undefined} disabled={busy} onClick={event=>openTitle(featured.item,event.currentTarget)}><Trans>Featured details</Trans></button>}
          {!featured && <button type="button" data-primary onClick={()=>showLibrary('library')}><Trans>Browse library</Trans></button>}
        </div>
        {featuredPercent!==undefined && <div className="tsugi-taste-signal">
          <span><Trans>Watch progress</Trans></span><progress aria-label={t`Watch progress`} value={featuredPercent} max={100}/>
        </div>}
      </div>
      {recent.length > 1 && <div className="tsugi-taste-hero-queue" role="group" aria-label={t`Select a featured title`}>
        {recent.slice(0,3).map(row=><button type="button" key={row.key} aria-label={row.item.name}
          aria-pressed={featured?.key===row.key} onClick={()=>setFeaturedKey(row.key)}>
          <span className="tsugi-taste-queue-art"><Artwork src={watchLandscapeSources(row.item,posterPattern,...row.art)} alt="" eager standIn={row.item.name}/></span>
        </button>)}
      </div>}
    </section>


    <section className="tsugi-taste-journal" aria-label={t`This week`}>
      <header className="tsugi-taste-section-head tsugi-taste-timeline-heading">
        <h2><Trans>Activity</Trans></h2>
        <span className="tsugi-taste-timeline-total">{history ? week.toLocaleString(language) : '–'} <Trans>recorded updates</Trans></span>
      </header>
      <TasteTimeline days={days} selected={day} locale={language} known={metricReady} onSelect={selectActivityDay}/>
      <section className="tsugi-taste-day-activity" aria-label={t`Activity`}>
        <header className="tsugi-taste-section-head"><h3>{day===6 ? t`Today` : dateText}</h3>
          <div className="tsugi-taste-pills" role="group" aria-label={t`Filter activity`}>
            {(['all',...media] as const).map(kind => <button key={kind} type="button" aria-pressed={kind===activityFilter} onClick={() => {setActivityFilter(kind);setActivityExpanded(false);}}>{kind==='all'?label('all'):mediumLabel(kind)}</button>)}
          </div>
        </header>
        <div className="tsugi-taste-device">
          <button type="button" className="tsugi-taste-link" aria-pressed={deviceActivity} onClick={toggleDeviceActivity}>
            <MorphingText text={deviceActivity ? t`Hide device activity` : t`Include Read & Listen`} reserve={t`Include Read & Listen`}/>
          </button>
          <p className="tsugi-taste-muted">{deviceActivity ? t`Read and Listen are from this device, not this Watch profile.` : t`Show local reading and listening activity from this device.`}</p>
          {deviceActivity && enabledSources.some(source=>source.status === 'unavailable') && <p className="tsugi-taste-muted" role="status"><Trans>Some device activity is unavailable.</Trans></p>}
          {deviceActivity && enabledSources.some(source=>source.status === 'disabled') && <p className="tsugi-taste-muted"><Trans>Listening history is off in Music settings.</Trans></p>}
        </div>
        {historyFailed && <p className="tsugi-taste-muted" role="status"><Trans>Watch activity could not be refreshed.</Trans></p>}
        {!history && !historyFailed && <p className="tsugi-taste-muted" role="status"><Trans>Loading watch activity…</Trans></p>}
        {(history || localRows.length > 0) && (activity.length === 0
          ? <p className="tsugi-taste-muted">{!deviceActivity && (activityFilter==='read'||activityFilter==='listen') ? t`Include device activity to see these updates.` : t`No recorded updates for this day.`}</p>
          : <ul className="tsugi-taste-activity">{(activityExpanded ? activity : activity.slice(0,6)).map(row => {
            const stamp = new Date(row.at);
            const open = 'item' in row ? (event: React.MouseEvent<HTMLButtonElement>) => openTitle(row.item,event.currentTarget)
              : row.rowKind==='music' ? desktop?.openMusic : row.rowKind==='book' ? desktop?.openBooks : desktop?.openManga;
            const content = <>
              <time dateTime={stamp.toISOString()}>{stamp.toLocaleTimeString(language,{hour:'numeric',minute:'2-digit'})}</time>
              <span className="tsugi-taste-row-art"><TsugiMediaIcon area={row.medium==='watch'?'video':row.medium==='listen'?'music':'read'}/>
                {'item' in row && <Artwork src={[...watchPosterSources(row.item,posterPattern),...row.art]} alt=""/>}</span>
              <span className="tsugi-taste-row-copy"><small>{'kind' in row ? label(row.kind) : mediumLabel(row.medium)}</small><b>{row.title}</b>{row.detail && <span>{row.detail}</span>}
                {'state' in row && <span>{row.state}</span>}</span>
            </>;
            return <li key={row.key}>{open ? <button type="button" data-kind={row.medium} className="tsugi-taste-row" disabled={busy} onClick={open}>{content}</button>
              : <div data-kind={row.medium} className="tsugi-taste-row">{content}</div>}</li>;
          })}</ul>)}
        {activityCount > 6 && <button type="button" className="tsugi-taste-link" aria-expanded={activityExpanded} onClick={()=>setActivityExpanded(value=>!value)}>
          {activityExpanded ? t`Show fewer updates` : t`Show all ${activityCount} updates`}
        </button>}
      </section>
      <details className="tsugi-taste-stats-disclosure">
        <summary><Trans>Technical stats</Trans></summary>
        <TasteWatchStats history={history}/>
      </details>
    </section>

    <div className="tsugi-taste-collection">
        <section className="tsugi-taste-media" ref={libraryRef} tabIndex={-1} aria-label={t`Media library`}>
          <header className="tsugi-taste-section-head"><h2><Trans>Media library</Trans></h2>
            {desktop?.openLibrarySearch && <button type="button" className="tsugi-taste-link" onClick={()=>desktop.openLibrarySearch?.()}><Trans>Search My Library</Trans></button>}
          </header>
          <div className="tsugi-taste-library-controls">
            <JournalFilters value={view==='taste'?pickFilter:libraryFilter} choose={kind=>{if(view==='taste'){setPickFilter(kind);setSelected('');setFeedback('');}else setLibraryFilter(kind);}} group={view==='taste'?t`Filter suggestions`:t`Filter media`}/>
            <div className="tsugi-taste-library-tabs" role="group" aria-label={t`Library views`} data-selection-glide="pill" data-glide-finish="cinematic">
              <button type="button" aria-pressed={view==='library'} onClick={()=>setView('library')}><Trans>Library</Trans></button>
              <button type="button" aria-pressed={view==='taste'} onClick={()=>setView('taste')}><Trans>Taste Builder</Trans></button>
              <button type="button" aria-pressed={view==='saved'} onClick={()=>setView('saved')}><Trans>Saved picks</Trans></button>
              <SelectionGlide kind="pill" selection={view} keyboard/>
            </div>
          </div>
          {view==='library' && libraryDay!==undefined && <div className="tsugi-taste-library-context">
            <span>{dateText}</span>
            <button type="button" className="tsugi-taste-link" onClick={()=>setLibraryDay(undefined)}><Trans>Show all days</Trans></button>
          </div>}
          {view!=='taste' && <>
            {visibleLibrary.length>0 ? <div className="tsugi-taste-library-grid" key={view+':'+libraryFilter} data-taste-results>
              {visibleLibrary.map(row=><button type="button" key={row.key} className="tsugi-taste-library-card" disabled={busy} onClick={event=>openTitle(row.item,event.currentTarget)}>
                <span className="tsugi-taste-library-art"><Artwork src={watchLandscapeSources(row.item,posterPattern,...row.art,...watchPosterSources(row.item,posterPattern))} alt="" standIn={<FiBookmark aria-hidden/>}/></span>
                <strong>{row.item.name}</strong><small>{row.detail ?? label(row.kind)}</small>
              </button>)}
            </div> : <p className="tsugi-taste-muted" role="status">{view==='saved' ? t`No saved picks in this view.` : libraryDay!==undefined ? t`No watched titles for this day and filter.` : t`No watched titles in this view yet.`}</p>}
            {view==='saved' && <button type="button" className="tsugi-taste-link" onClick={openFavorites}><Trans>Open Favorites</Trans></button>}
          </>}
          {view==='taste' && <section className="tsugi-taste-builder" data-taste-results ref={builderRef} tabIndex={-1} aria-label={t`Taste Builder`}>
      <header className="tsugi-taste-section-head"><h2><Trans>Taste Builder</Trans></h2>
        {picks.length > 1 && <div className="tsugi-taste-pagination">
          <span aria-live="polite">{index + 1} / {picks.length}</span>
          <button type="button" className="tsugi-taste-link" onClick={() => browse(1)}><Trans>Next pick</Trans></button>
        </div>}
      </header>
      {(historyFailed || tasteKinds.some(kind => shelves[kind]?.failed)) && <div className="tsugi-taste-loading">
        <p role="status" className="tsugi-taste-muted"><Trans>Some suggestions could not be refreshed.</Trans></p>
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={() => setRetry(value => value + 1)}><Trans>Try again</Trans></button>
      </div>}
      {pick ? <article className="tsugi-taste-pick" data-taste-shelf={pick.kind}>
        <div className="tsugi-taste-pick-art"><Artwork key={titleKey(pick.item)} src={watchLandscapeSources(pick.item,posterPattern,pick.item.background,...watchPosterSources(pick.item,posterPattern))} alt="" eager/></div>
        <div className="tsugi-taste-pick-copy">
          <p className="tsugi-taste-kicker" data-kind={pick.kind}>{label(pick.kind)}{pick.item.releaseInfo?.match(/^\d{4}/)?.[0] && ' · ' + pick.item.releaseInfo.slice(0,4)}</p>
          <h3 aria-live="polite"><button type="button" disabled={busy} onClick={event => openTitle(pick.item,event.currentTarget)}>{pick.item.name}</button></h3>
          {seedTitle && <p className="tsugi-taste-reason"><Trans>Because you watched {seedTitle}</Trans></p>}
          {pick.item.description && <p className="tsugi-taste-description">{pick.item.description}</p>}
          <div className="tsugi-taste-actions">
            <button type="button" data-primary disabled={busy} onClick={event => openTitle(pick.item,event.currentTarget)}><Trans>Open title</Trans></button>
            <button type="button" className="tsugi-taste-morph" aria-label={saved ? t`Saved` : t`Save`} aria-pressed={!!saved} disabled={busy || !favorites} onClick={() => {
              void changeFavorite(pick.item,!saved).then(ok => { if (ok) setFeedback(saved ? t`Removed from Favorites.` : t`Saved to Favorites.`); });
            }}><ActionMorph active={!!saved} idle={<><FiBookmark/><Trans>Save</Trans></>} selected={<><FiCheck/><Trans>Saved</Trans></>}/></button>
            <button type="button" disabled={busy || sameKind.length < 2} onClick={() => {
              const next = sameKind[(sameKind.findIndex(({item}) => titleKey(item) === titleKey(pick.item)) + 1) % sameKind.length];
              setPickFilter(pick.kind); setSelected(titleKey(next.item)); setFeedback('');
            }}><Trans>Another pick</Trans></button>
            <button type="button" disabled={busy} onClick={() => {
              storeDismissals([titleKey(pick.item),...dismissed].slice(0,100),t`Suggestion dismissed.`);
              if (picks.length === 1) jump(builderRef.current);
            }}><Trans>Dismiss</Trans></button>
          </div>
        </div>
      </article> : <p className="tsugi-taste-muted" role="status">{pending
        ? t`Finding suggestions from your watch history…`
        : allPicks.some(({kind}) => pickFilter === 'all' || pickFilter === kind) ? t`No more suggestions in this category.`
        : t`Suggestions appear when a title you’ve finished has matches in the catalogue.`}</p>}
      <p className="tsugi-taste-feedback" role="status">{feedback}</p>
      {!!dismissed.length && <button type="button" className="tsugi-taste-link" onClick={() => {
        storeDismissals([],t`Dismissed suggestions restored.`);
        jump(builderRef.current);
      }}><Trans>Restore dismissed</Trans></button>}
      <div className="tsugi-taste-planner" ref={plannerRef}>{actions}</div>
    </section>}
        </section>
        {active && !hidden && <TasteMission key={featured?.key} recent={recent} featured={featured?.key} posterPattern={posterPattern}
          busy={busy} onMix={desktop?.openMoodMix}
          onPicks={missionPicks} onHype={serverSource||showHype?undefined:openHype}/>}
    </div>

    {!serverSource&&showHype && <section className="tsugi-hype tsugi-taste-panel" ref={hypeRef} tabIndex={-1} aria-label={t`Hype`}>
      {active && !hidden && <WatchHype key={profileId} profileId={profileId} history={history} historyFailed={historyFailed} refresh={()=>setRetry(value=>value+1)} manga={localRows}/>}
    </section>}
  </section>;
}
