import { captureWorkspaceLight } from '@/lib/artwork/workspace-light';
import { WatchIcon } from '@/components/shell/watch-icons';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { TsugiRail } from '@/components/shell/tsugi-rail';
import { BrushBack } from '@/components/tsugi-icons';
import { useDesktopArea } from '@/lib/desktop-area';
import { appEngine } from '@/lib/hosts/shell/player';
import { usePlayer } from '@/lib/playback/use-player';
import { usePlayerPage, PageSubtitle, PlayerStats } from '@/app/player/page';
import { PlayerControls } from '@/features/player/controls';
import { leaveFullscreen } from '@/lib/playback/fullscreen';
import { usePlaybackPrefs } from '@/lib/jellyfin/user-config';
import type { BaseItemDto, SourceInfo } from '@/lib/jellyfin/types';
import type { PlayerController } from '@/lib/playback/controller';
import { settings, useSetting } from '@/lib/settings';
import { useLatest } from '@/hooks/use-latest';
import { storiesEnabledNow, useStoriesEnabled } from './story-preferences';
import { requestStoryCatalogue, requestStoryVideo } from './story-transport';
import { StoryCatalogue, MIN_STORY_SECONDS, MAX_STORY_SECONDS, parseStoryHistory, saveStoryCheckpoint, removeStoryHistory, STORIES_HISTORY_KEY, parseStoryLibrary, setStorySaved, STORIES_LIBRARY_KEY, type Story, type StoryCheckpoint } from './story-state';
import { StoriesHub } from './stories-hub';
import './yomi.css';

function storyUrl(id: string) {
  return 'https://www.youtube.com/watch?v=' + id;
}
function loadHistory(): {rows:StoryCheckpoint[]; failed:boolean} {
  try { return {rows:parseStoryHistory(localStorage.getItem(STORIES_HISTORY_KEY)),failed:false}; }
  catch { return {rows:[],failed:true}; }
}
function loadLibrary(): {rows:Story[]; failed:boolean} {
  try { return {rows:parseStoryLibrary(localStorage.getItem(STORIES_LIBRARY_KEY)),failed:false}; }
  catch { return {rows:[],failed:true}; }
}
type Playing = {story:Story; url:string; originalLanguage?:string; startMs:number};

export function StoriesPage() {
  const actions = useDesktopArea();
  const enabled = useStoriesEnabled();
  const [catalogue] = React.useState(()=>new StoryCatalogue(requestStoryCatalogue));
  const state = React.useSyncExternalStore(catalogue.subscribe,catalogue.getSnapshot,catalogue.getSnapshot);
  const [history,setHistory] = React.useState(loadHistory);
  const [library,setLibrary] = React.useState(loadLibrary);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [playing,setPlaying] = React.useState<Playing|null>(null);
  const [pending,setPending] = React.useState<Story|null>(null);
  const [failed,setFailed] = React.useState<Story|null>(null);
  const generation = React.useRef(0);
  const resolving = React.useRef<AbortController|null>(null);
  React.useEffect(()=>{
    catalogue.setEnabled(enabled);
    return ()=>{catalogue.setEnabled(false);generation.current++;resolving.current?.abort();resolving.current=null;};
  },[catalogue,enabled]);
  async function play(story:Story, startMs:number) {
    if (!storiesEnabledNow()) return;
    const request = ++generation.current;
    resolving.current?.abort();
    const controller = new AbortController();
    resolving.current = controller;
    catalogue.cancel();
    setPending(story);setFailed(null);
    try {
      const found = await requestStoryVideo(story.id,controller.signal);
      if (request !== generation.current || !storiesEnabledNow()) return;
      if (!found) {setFailed(story);return;}
      setPlaying({story,url:found.url,originalLanguage:found.originalLanguage,startMs});
    } catch {
      if (request===generation.current && storiesEnabledNow()) setFailed(story);
    } finally {
      if (request===generation.current) {resolving.current=null;setPending(null);}
    }
  }
  function cancelPlayback() {generation.current++;resolving.current?.abort();resolving.current=null;setPending(null);}
  function closePlayer() {setPlaying(null);}
  function openStorySearch() {
    const trigger=contentRef.current?.querySelector<HTMLButtonElement>('[data-ui="story-search-trigger"]');
    if(trigger?.getAttribute('aria-expanded')==='true'){
      trigger.form?.querySelector<HTMLInputElement>('input')?.focus({preventScroll:true});
    }else trigger?.click();
  }
  function saveStory(story:Story,saved:boolean) {
    if (!storiesEnabledNow()) return;
    try { setLibrary({rows:setStorySaved(localStorage,story,saved),failed:false}); }
    catch { setLibrary(previous=>({...previous,failed:true})); }
  }
  function forgetStory(id:string) {
    if(!storiesEnabledNow()||playing||pending)return;
    try{setHistory({rows:removeStoryHistory(localStorage,id),failed:false});}
    catch{setHistory(previous=>({...previous,failed:true}));}
  }
  async function importStory(id: string) {
    const imported = await catalogue.importVideo(id);
    const current = catalogue.getSnapshot();
    if (imported && storiesEnabledNow() && current.request === `import:${id}` && current.status === 'ready' && current.rows[0]?.id === id) {
      saveStory(current.rows[0],true);
    }
  }
  if (!enabled) return null;
  if (playing) return <StoryNativePlayer key={playing.story.id} playing={playing} close={closePlayer} onSaved={rows=>setHistory({rows,failed:false})} onSaveError={()=>setHistory(previous=>({...previous,failed:true}))}/>;
  return <main onLoadCapture={captureWorkspaceLight} data-page="stories" data-read-view="stories" className="tsugi-read-root tsugi-read-workspace yomi-workspace">
    <TsugiRail area="read" className="tsugi-reading-rail" mediaClassName="tsugi-read-media-header">
      <nav className="tsugi-rail-local" aria-label={t({ id: "Reading sections", message: "Reading sections" })}>
        <button type="button" data-rail-primary="search" aria-keyshortcuts="Control+k Meta+k" title={t({ id: "Search YouTube stories", message: "Search YouTube stories" })} aria-label={t({ id: "Search YouTube stories", message: "Search YouTube stories" })} disabled={!!pending} onClick={openStorySearch}><WatchIcon name="Search"/><span><Trans id="Search">Search</Trans></span><kbd aria-hidden="true"><Trans id="Ctrl K">Ctrl K</Trans></kbd></button>
        <span className="tsugi-rail-label"><Trans id="Read">Read</Trans></span>
        {actions?.openManga && <button type="button" onClick={actions.openManga}><WatchIcon name="Manga"/><span><Trans id="Manga">Manga</Trans></span></button>}
        {actions?.openBooks && <button type="button" onClick={actions.openBooks}><WatchIcon name="BookOpen"/><span><Trans id="Books">Books</Trans></span></button>}
        <button type="button" aria-current="page"><WatchIcon name="Stories"/><span><Trans id="AI Slop Stories">AI Slop Stories</Trans></span></button>
      </nav>
    </TsugiRail>
    <div ref={contentRef} className="tsugi-reading-content">
      <StoriesHub state={state} history={history.rows} saved={library.rows} pending={pending} failed={failed}
        historyFailed={history.failed} libraryFailed={library.failed}
        onRefresh={category=>void catalogue.refresh(category)} onSearch={query=>void catalogue.search(query)} onImport={id=>void importStory(id)} onLoadMore={()=>void catalogue.loadMore()} onCancelDiscovery={()=>catalogue.cancel()}
        onCancelPlayback={cancelPlayback} onPlay={(story,startMs)=>void play(story,startMs)}
        onSave={saveStory} onRemoveHistory={forgetStory} onOpenSettings={()=>actions?.openSettings()}/>
    </div>
  </main>;
}

function StoryNativePlayer({playing,close,onSaved,onSaveError}:{playing:Playing;close():void;onSaved(rows:StoryCheckpoint[]):void;onSaveError():void}) {
  const {story,url,originalLanguage,startMs}=playing;
  const latest=React.useRef<PlayerController|null>(null);
  const closing=React.useRef(false);
  const last=React.useRef('');
  const advanced=React.useRef(false);
  const [subtitleStyle]=useSetting(settings.subtitle.style);
  const {prefs}=usePlaybackPrefs();
  const item=React.useMemo<BaseItemDto>(()=>({Id:'story:'+story.id,Type:'Movie',Name:story.title}),[story]);
  const source=React.useMemo<SourceInfo>(()=>({Id:'story:'+story.id,MediaStreams:originalLanguage?[{Type:'Audio',Index:0,Language:originalLanguage}]:[],DefaultAudioStreamIndex:originalLanguage?0:undefined}),[story.id,originalLanguage]);
  function checkpoint(ended=false) {
    const p=latest.current;
    if (!p?.state.loaded||!p.state.started||!storiesEnabledNow()) return;
    const durationMs=Math.floor(p.state.durationMs);
    const positionMs=ended?durationMs:Math.min(durationMs,Math.max(0,Math.floor(p.playhead.positionMs)));
    if(!Number.isSafeInteger(durationMs)||durationMs<MIN_STORY_SECONDS*1000||durationMs>MAX_STORY_SECONDS*1000||!Number.isSafeInteger(positionMs)) {
      if (durationMs>0) onSaveError();
      return;
    }
    // A zero during startup must not erase an existing resume position.
    // Once a real position has been saved, a backward seek can replace it.
    if (positionMs>=1000) advanced.current=true;
    if (!ended && !advanced.current) return;
    const fingerprint=positionMs+':'+durationMs;
    if(fingerprint===last.current)return;
    try {
      onSaved(saveStoryCheckpoint(localStorage,story,{id:story.id,positionMs,durationMs,updatedAt:Date.now()}));
      last.current=fingerprint;
    } catch {onSaveError();}
  }
  function leave(ended=false) {
    if(closing.current)return;
    closing.current=true;
    latest.current?.setPaused(true);
    checkpoint(ended);leaveFullscreen();close();
  }
  const player=usePlayer([appEngine],{item,source,url,startMs,prefs,subtitleStyle,chapters:story.chapters,thumbnails:false,onEnded:()=>leave(true)});
  latest.current=player;
  const save=useLatest(checkpoint);
  usePlayerPage();
  React.useEffect(()=>{
    const timer=setInterval(()=>save.current(),15_000);
    return ()=>{clearInterval(timer);if(!closing.current)save.current();};
  },[save]);
  const [timedOut,setTimedOut]=React.useState(false);
  React.useEffect(()=>{
    if(player.state.started||player.state.error)return;
    const timer=setTimeout(()=>setTimedOut(true),45_000);
    return ()=>clearTimeout(timer);
  },[player.state.started,player.state.error]);
  return <section className="fixed inset-0 text-white" data-page="player" data-ui="story-player" aria-label={story.title}>
    <PageSubtitle text={player.subtitleText} lift={player.subtitleLift} style={subtitleStyle}/>
    {player.stats&&<PlayerStats rows={player.stats.rows}/>}
    {player.state.error||(timedOut&&!player.state.started)?<div className="fixed inset-0 z-20 grid place-items-center bg-black/80 p-6">
      <div className="max-w-md space-y-4 text-center"><p role="alert"><Trans id="This story did not play. Try another result or open it on YouTube.">This story did not play. Try another result or open it on YouTube.</Trans></p>
      <button type="button" className="tsugi-read-action" onClick={()=>leave()}><BrushBack aria-hidden/><Trans id="Back">Back</Trans></button>
      <button type="button" className="tsugi-read-action" onClick={()=>{window.open(storyUrl(story.id),'_blank','noopener');leave();}}><Trans id="Open on YouTube">Open on YouTube</Trans></button>
      </div></div>:<PlayerControls item={item} player={player} caption={story.creator} onBack={()=>leave()} showAtOpen/>}
  </section>;
}
