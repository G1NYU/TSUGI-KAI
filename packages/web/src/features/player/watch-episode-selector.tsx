import React from 'react';
import { plural, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { LuActivity, LuCheck, LuFilm, LuFilter, LuLayers, LuPlay, LuSearch, LuTarget } from 'react-icons/lu';
import { Modal } from '@aiostreams/ui/modal';
import { Artwork } from '@/components/media/cards';
import { listWatchHistory, type AddonVideo, type WatchPlayback, type WatchProgress } from '@/lib/hosts/shell/stremio';
import './subtitle-studio.css';
import './watch-episode-selector.css';

const seasonKey=(video:AddonVideo)=>video.season===null?'other':String(video.season);
const padded=(value:number)=>String(value).padStart(2,'0');
function seasonLabel(key:string){
  if(key==='0')return t`Specials`;
  if(key==='other')return t`Other episodes`;
  const season=Number(key);
  return t`Season ${season}`;
}
function episodeNumber(video:AddonVideo){
  if(video.episode===null)return null;
  const number=padded(video.episode);
  return t`E${number}`;
}
function episodeLine(video:AddonVideo){
  const season=seasonLabel(seasonKey(video)),episode=episodeNumber(video);
  return episode?t`${season} · ${episode}`:season;
}
function runtime(durationMs:number|undefined){
  if(!durationMs||durationMs<1000)return null;
  const minutes=Math.max(1,Math.round(durationMs/60_000));
  return t`${minutes} min`;
}

type WatchState='all'|'unwatched'|'watched';
type History={status:'loading'|'unavailable'}|{status:'ready';entries:Map<string,WatchProgress>};
const EpisodeArtwork=React.memo(function EpisodeArtwork({video,progress,preview=false}:{video:AddonVideo;progress?:number;preview?:boolean}){
  return <span aria-hidden className={'tsugi-episode-art'+(preview?' tsugi-episode-preview-art':'')}>
    <Artwork nativeImage eager={preview} src={video.thumbnail??null} alt="" standIn={<LuFilm/>}/>
    {progress!==undefined&&progress>0&&<span className="tsugi-episode-progress" style={{width:Math.min(100,progress)+'%'}}/>}
  </span>;
});

/** The native review/selection remains outside this sheet. Browsing does not
 * resolve streams, update history, or change the current video. */
export function WatchEpisodeSelector({playback,next,positionMs,durationMs,onClose,onPlay}:{
  playback:WatchPlayback;next?:AddonVideo;positionMs:number;durationMs:number;onClose:()=>void;onPlay:(video:AddonVideo)=>void;
}){
  const videos=React.useMemo(()=>{
    const ordered=Array.from(new Map(playback.videos.map(video=>[video.id,video])).values());
    return ordered.sort((a,b)=>(a.season??Number.MAX_SAFE_INTEGER)-(b.season??Number.MAX_SAFE_INTEGER)||(a.episode??Number.MAX_SAFE_INTEGER)-(b.episode??Number.MAX_SAFE_INTEGER));
  },[playback.videos]);
  const current=videos.find(video=>video.id===playback.videoId);
  const initialSeason=current?seasonKey(current):'all';
  const [season,setSeason]=React.useState(initialSeason);
  const [status,setStatus]=React.useState<WatchState>('all');
  const [query,setQuery]=React.useState('');
  const [selectedId,setSelectedId]=React.useState(next&&seasonKey(next)===initialSeason?next.id:current?.id);
  const [history,setHistory]=React.useState<History>({status:'loading'});
  const selected=videos.find(video=>video.id===selectedId);
  const rowList=React.useRef<HTMLDivElement>(null);
  const search=React.useRef<HTMLInputElement>(null);
  const initialFocus=React.useRef<HTMLButtonElement|null>(null);
  const committed=React.useRef(false);
  const focusCurrent=React.useRef(false);
  const {profileId,itemId,mediaType}=playback;
  React.useEffect(()=>{
    let active=true;
    void listWatchHistory(profileId).then(rows=>{
      if(!active)return;
      const entries=new Map(rows.filter(({progress})=>progress.itemId===itemId&&progress.mediaType===mediaType)
        .map(({progress})=>[progress.videoId,progress]));
      setHistory({status:'ready',entries});
    },()=>{if(active)setHistory({status:'unavailable'});});
    return()=>{active=false;};
  },[profileId,itemId,mediaType]);

  const needle=query.trim().toLocaleLowerCase();
  const seasonOptions=Array.from(new Set(videos.map(seasonKey)));
  const entries=history.status==='ready'?history.entries:undefined;
  const visible=videos.filter(video=>{
    if(season!=='all'&&seasonKey(video)!==season)return false;
    const watched=entries?.get(video.id)?.completed===true;
    if(status==='watched'&&!watched||status==='unwatched'&&watched)return false;
    return !needle||video.name.toLocaleLowerCase().includes(needle)||episodeLine(video).toLocaleLowerCase().includes(needle)
      ||(video.episode!==null&&(String(video.episode)===needle||padded(video.episode)===needle))
      ||(video.season!==null&&video.episode!==null&&('s'+padded(video.season)+'e'+padded(video.episode)===needle||'s'+video.season+'e'+video.episode===needle));
  });
  const selectedVisible=selected&&visible.some(video=>video.id===selected.id);
  const count=visible.length;
  const canPlay=!!selectedVisible&&selected.id!==playback.videoId;
  const savedProgress=(video:AddonVideo)=>entries?.get(video.id);
  const knownDuration=(video:AddonVideo)=>runtime(video.id===playback.videoId?durationMs:savedProgress(video)?.durationMs);
  function reset(){
    setSeason(initialSeason);setStatus('all');setQuery('');
  }
  React.useLayoutEffect(()=>{
    if(!focusCurrent.current)return;
    focusCurrent.current=false;
    const row=rowList.current?.querySelector<HTMLButtonElement>('[aria-current=true]');
    row?.focus({preventScroll:true});
    row?.scrollIntoView({block:'nearest'});
  });
  function focusRow(event:React.KeyboardEvent<HTMLDivElement>){
    if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
    const rows=Array.from(rowList.current?.querySelectorAll<HTMLButtonElement>('[data-ui=watch-episode-selector-row]')??[]);
    const current=rows.indexOf(document.activeElement as HTMLButtonElement);
    if(current<0)return;
    event.preventDefault();
    const next=event.key==='Home'?0:event.key==='End'?rows.length-1:Math.max(0,Math.min(rows.length-1,current+(event.key==='ArrowDown'?1:-1)));
    rows[next]?.focus();
  }
  function play(){
    if(!canPlay||!selected||committed.current)return;
    committed.current=true;
    onPlay(selected);
  }

  return <Modal open onOpenChange={open=>{if(!open)onClose();}}
    data-ui="watch-player-episodes" data-name="episodes" overlayClass="tsugi-subtitle-overlay" contentClass="tsugi-subtitle-modal tsugi-episode-modal"
    title={<span className="tsugi-subtitle-brand-header"><span className="tsugi-subtitle-wordmark"><Trans>TSUGI</Trans></span><span className="tsugi-subtitle-brand-copy"><span><Trans>Episode Selector</Trans></span><small>{playback.title}</small></span></span>}
    onOpenAutoFocus={event=>{
      event.preventDefault();
      const entry=initialFocus.current??search.current;
      entry?.focus({preventScroll:true});
      if(initialFocus.current)entry?.scrollIntoView({block:'nearest'});
    }}
    onCloseAutoFocus={event=>{
      event.preventDefault();
      if(!committed.current)document.querySelector<HTMLButtonElement>('[data-ui="player-button"][data-name="episodes"]')?.focus();
    }}>
    <div className="tsugi-subtitle-selector">
      <section className="tsugi-subtitle-filter-panel" aria-label={t`Episode filters`}>
        <div className="tsugi-subtitle-panel-heading"><span><LuFilter aria-hidden/><Trans>Filters</Trans></span><button type="button" className="tsugi-subtitle-link" onClick={reset}><Trans>Reset all</Trans></button></div>
        <div className="tsugi-subtitle-filters tsugi-episode-fields">
          <label><Trans>Season</Trans><select aria-label={t`Season`} className="tsugi-subtitle-filter" value={season} onChange={event=>setSeason(event.target.value)}>
            {seasonOptions.map(key=><option key={key} value={key}>{seasonLabel(key)}</option>)}<option value="all"><Trans>All seasons</Trans></option>
          </select></label>
          <label><Trans>Show</Trans><select aria-label={t`Show episodes`} className="tsugi-subtitle-filter" value={status} disabled={!entries} onChange={event=>{
            const value=event.target.value;setStatus(value==='watched'||value==='unwatched'?value:'all');
          }}>
            <option value="all"><Trans>All episodes</Trans></option><option value="unwatched"><Trans>Unwatched</Trans></option><option value="watched"><Trans>Watched</Trans></option>
          </select></label>
          <label className="tsugi-episode-search-field"><Trans>Search</Trans><span className="tsugi-episode-search" data-tsugi-search="compact"><LuSearch aria-hidden/><input ref={search} type="search" className="tsugi-subtitle-search" aria-label={t`Search episodes`} placeholder={t`Search by title or episode number`} value={query} onChange={event=>setQuery(event.target.value)}/></span></label>
        </div>
        {history.status==='unavailable'&&<small className="tsugi-episode-muted" role="status"><Trans>Watch history is unavailable.</Trans></small>}
      </section>
      <section className="tsugi-subtitle-result-panel" aria-label={t`Episodes`}>
        <div className="tsugi-subtitle-panel-heading"><span><LuLayers aria-hidden/><Trans>Episodes</Trans><small aria-live="polite">{plural(count,{one:'# episode',other:'# episodes'})}</small></span>
          {current&&<button type="button" className="tsugi-subtitle-text-button tsugi-episode-jump" onClick={()=>{
            const row=rowList.current?.querySelector<HTMLButtonElement>('[aria-current=true]');
            if(row){row.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});}
            else{focusCurrent.current=true;reset();}
          }}><LuTarget aria-hidden/><Trans>Jump to current</Trans></button>}
        </div>
        <div className="tsugi-subtitle-results" ref={rowList} role="group" aria-label={t`Episode results`} onKeyDown={focusRow}>
          {!visible.length&&<p className="tsugi-subtitle-status"><Trans>No matching episodes. Try a different search or reset your filters.</Trans></p>}
          {visible.map(video=>{
            const playing=video.id===playback.videoId,picked=video.id===selectedId;
            const saved=savedProgress(video);
            const progress=playing?(durationMs>0?100*positionMs/durationMs:undefined):saved?100*saved.positionMs/saved.durationMs:undefined;
            return <button key={video.id} type="button" ref={picked?initialFocus:undefined} data-ui="watch-episode-selector-row" data-episode-id={video.id}
              className="tsugi-subtitle-result tsugi-subtitle-result-main tsugi-episode-row" data-selected={picked||undefined} aria-current={playing||undefined} aria-pressed={picked}
              onClick={()=>setSelectedId(video.id)}>
              <span className="tsugi-subtitle-radio" aria-hidden/>
              <span className="tsugi-episode-art-cell"><EpisodeArtwork video={video} progress={progress}/></span>
              <span className="tsugi-subtitle-result-copy"><strong title={video.name}>{video.name}</strong><small>{episodeLine(video)}</small></span>
              <span className="tsugi-episode-state" data-state={playing?'playing':saved?.completed?'watched':undefined}>
                {playing?<><LuActivity aria-hidden/><Trans>Now playing</Trans></>:saved?.completed?<><LuCheck aria-hidden/><Trans>Watched</Trans></>:video.id===next?.id?<Trans>Up next</Trans>:null}
              </span>
              <span className="tsugi-episode-duration">{knownDuration(video)}</span>
            </button>;
          })}
        </div>
      </section>
      {selected&&<section className="tsugi-subtitle-live-preview tsugi-episode-preview" aria-label={t`Selected episode details`}>
        <EpisodeArtwork video={selected} preview/>
        <span className="tsugi-subtitle-result-copy"><small><Trans>Selected episode</Trans> · {episodeLine(selected)}</small><strong>{selected.name}</strong>
          <span className="tsugi-episode-description">{selected.description??(selected.id===playback.videoId?t`You’re already watching this episode.`:null)}</span>
        </span>
        <span className="tsugi-episode-duration">{knownDuration(selected)}</span>
      </section>}
      <footer className="tsugi-subtitle-modal-footer tsugi-episode-footer">
        {current&&<span className="tsugi-episode-current"><LuActivity aria-hidden/><span><Trans>Now playing:</Trans> {episodeLine(current)} · {current.name}</span></span>}
        <div className="tsugi-subtitle-footer-actions">
          <button type="button" className="tsugi-subtitle-cancel" onClick={onClose}><Trans>Cancel</Trans></button>
          <button type="button" className="tsugi-subtitle-apply" disabled={!canPlay} onClick={play}><LuPlay aria-hidden/><Trans>Play selected episode</Trans></button>
        </div>
      </footer>
    </div>
  </Modal>;
}
