import { SelectionGlide } from '@/components/shell/selection-glide';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { LuLayers,LuDownload,LuSearch,LuFilter,LuEllipsis,LuRefreshCw,LuSlidersHorizontal,LuTimer,LuCaptions,LuFileText,LuHeadphones,LuPin,LuLanguages,LuShieldCheck,LuPlay,LuPause,LuChevronLeft,LuChevronRight } from 'react-icons/lu';
import { Modal } from '@aiostreams/ui/modal';
import { SubtitleAppearance } from './subtitle-appearance';
import { inspectAddonSubtitle, type AddonOptions, type AddonStreamGroup, type WatchPlayback } from '@/lib/hosts/shell/stremio';
import { subtitleMatch, canAutoSelectSubtitle, rememberedSubtitleProvider, type SubtitleMatch } from '@/lib/subtitles/studio';
import { subtitleType, subtitleTypes } from '@/lib/subtitles/tracks';
import { subtitleCss } from '@/lib/subtitles/style';
import { tagName, sameLanguage } from '@/lib/languages';
import { subtitleLanguages, usePlaybackPrefs } from '@/lib/jellyfin/user-config';
import { settings, useSetting, type SubtitleStyle } from '@/lib/settings';
import type { PlayerController } from '@/lib/playback/controller';
import type { SubtitleCue } from '@/lib/subtitles/cues';
import type { Span } from '@/lib/subtitles/align';
import type { ThumbnailFeed } from '@/lib/playback/thumbnails';
import './subtitle-studio.css';

export interface AddonSubtitleBrowser {
  playback:WatchPlayback;open:boolean;groups:AddonStreamGroup[]|null;loading:boolean;busy:boolean;error:boolean;
  run:(work:()=>Promise<void>)=>Promise<void>;onOpen:()=>void;onRefresh:()=>void;
  onApply:(result:AddonOptions,index:number,sourceId:number)=>Promise<void>;onClose:()=>void;
}
type Row={
  key:string;providerId:string;provider:string;name:string;detail?:string;language:string;kind:ReturnType<typeof subtitleType>;
  supported:boolean;origin:'addon'|'embedded'|'server'|'external';trackId?:string;
  addon?:{result:AddonOptions;index:number;sourceId:number};
};
type Inspection={match:SubtitleMatch|null;cues:SubtitleCue[];failed?:boolean};
const kindLabel=(value:string):string=>(({normal:t`Full`,sdh:t`SDH / CC`,forced:t`Forced`,signs:t`Signs and songs`,commentary:t`Commentary`} as Record<string,string>)[value]??value);
const langLabel=(code:string)=>code?(tagName(code)??code):t`Unknown language`;
const isTranslated=(row:Row)=>/\btranslated\b/i.test([row.name,row.detail].join(' '));
const isOptimized=(row:Row)=>/\b(?:4k|hdr)\s*[- ]?\s*optimi[sz]ed\b/i.test([row.name,row.detail].join(' '));
const isForced=(row:Row)=>row.kind==='forced'||row.kind==='signs';
const isHI=(row:Row)=>row.kind==='sdh'||/\b(?:hi|sdh|cc|hearing[ -]impaired)\b/i.test([row.name,row.detail].join(' '));
const initials=(name:string)=>Array.from(name.replace(/[^\p{L}\p{N}]/gu,'')).slice(0,2).join('').toUpperCase();
function timestamp(ms:number){const seconds=Math.max(0,Math.floor(ms/1000));const clock=[Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');return seconds>=3600?String(Math.floor(seconds/3600))+':'+clock:clock;}
function MatchRing({match}:{match:SubtitleMatch}){
  const circumference=2*Math.PI*12;
  return <div className="tsugi-subtitle-match" data-confidence={match.confident?'high':'low'}>
    <svg className="tsugi-subtitle-match-ring" viewBox="0 0 30 30" aria-hidden="true">
      <circle cx="15" cy="15" r="12" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="3.5"/>
      <circle cx="15" cy="15" r="12" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={String(circumference)} strokeDashoffset={circumference*(1-match.percent/100)} transform="rotate(-90 15 15)"/>
    </svg>
    <span><strong>{match.percent}%</strong><small>{match.confident?t`Match`:t`Low confidence`}</small></span>
  </div>;
}
const noSubscribe=()=>()=>{};
function CuePreview({cues,position,feed,style}:{cues:SubtitleCue[];position:number;feed?:ThumbnailFeed;style:SubtitleStyle}){
  const nearest=React.useMemo(()=>cues.reduce((best,c,i)=>Math.abs(c.startMs-position)<Math.abs((cues[best]?.startMs??Infinity)-position)?i:best,0),[cues,position]);
  const [at,setAt]=React.useState(nearest),[playing,setPlaying]=React.useState(false);
  React.useEffect(()=>{setAt(nearest);setPlaying(false);},[cues,nearest]);
  const cue=cues[Math.min(at,Math.max(0,cues.length-1))];
  const target=cue?.startMs??null;
  const frame=React.useSyncExternalStore(feed?.subscribe??noSubscribe,()=>feed?.current()??null);
  React.useEffect(()=>{if(!feed||target===null)return;feed.want(target);return()=>feed.want(null);},[feed,target]);
  React.useEffect(()=>{
    if(!playing||!cue)return;
    const next=cues[at+1];
    if(!next){setPlaying(false);return;}
    const timer=setTimeout(()=>setAt(v=>v+1),Math.max(300,Math.min(6000,next.startMs-cue.startMs)));
    return()=>clearTimeout(timer);
  },[playing,at,cue,cues]);
  const hasFrame=frame&&target!==null&&frame.positionMs<=target+1000&&target-frame.positionMs<=15000;
  return <div className="tsugi-subtitle-live-preview" data-ui="subtitle-live-preview">
    <div className="tsugi-subtitle-preview-label"><button type="button" className="tsugi-subtitle-preview-play" aria-label={playing?t`Pause subtitle preview`:t`Play subtitle preview`} disabled={cues.length<2} onClick={()=>{if(at===cues.length-1)setAt(0);setPlaying(v=>!v);}}>{playing?<LuPause aria-hidden/>:<LuPlay aria-hidden/>}</button><span><strong><Trans>Live Preview</Trans></strong><small><Trans>Selected subtitle</Trans></small></span></div>
    <div className="tsugi-subtitle-cue-frame">{hasFrame&&<img src={frame.src} alt=""/>}{cue?.text?<span style={subtitleCss(style)}>{cue.text}</span>:<small>{cue?t`No readable dialogue at this cue`:t({id:"Choose Check timing from a subtitle’s actions to preview",message:"Choose Check timing from a subtitle’s actions to preview"})}</small>}</div>
    <div className="tsugi-subtitle-preview-nav"><time>{cue?timestamp(cue.startMs):t`--:--`}</time><button type="button" className="tsugi-subtitle-icon" aria-label={t`Previous subtitle cue`} disabled={!cue||at===0} onClick={()=>{setPlaying(false);setAt(v=>v-1);}}><LuChevronLeft aria-hidden/></button><button type="button" className="tsugi-subtitle-icon" aria-label={t`Next subtitle cue`} disabled={!cue||at>=cues.length-1} onClick={()=>{setPlaying(false);setAt(v=>v+1);}}><LuChevronRight aria-hidden/></button></div>
  </div>;
}
const EMPTY_CUES:SubtitleCue[]=[];
export function SubtitleSelectorDialog({player,addon,onClose,onAddFile,onSyncByEar,onSyncToLine}:{
  player:PlayerController;addon?:AddonSubtitleBrowser;onClose:()=>void;onAddFile:()=>void;onSyncByEar:()=>void;onSyncToLine:()=>void;
}){
  const [tab,setTab]=React.useState<'available'|'downloaded'|'search'>('available');
  const [panel,setPanel]=React.useState<'results'|'appearance'|'timing'>('results');
  const [query,setQuery]=React.useState(''),[lang,setLang]=React.useState(''),[provider,setProvider]=React.useState(''),[type,setType]=React.useState('');
  const [filters,setFilters]=React.useState({hi:false,translated:false,forced:false,optimized:false,verified:false});
  const [prefer,setPrefer]=useSetting(settings.subtitle.preferBestSync);
  const [sort,setSort]=React.useState<'best'|'provider'|'name'>(prefer?'best':'provider');
  const [auto]=useSetting(settings.subtitle.autoSelectVerified);
  const [style]=useSetting(settings.subtitle.style);
  const {prefs}=usePlaybackPrefs();
  const [checked,setChecked]=React.useState<Record<string,Inspection>>({});
  const [previewKey,setPreviewKey]=React.useState<string|null>(null);
  const [expanded,setExpanded]=React.useState<string|null>(null);
  const [checking,setChecking]=React.useState<string|null>(null),[localBusy,setLocalBusy]=React.useState(false),[status,setStatus]=React.useState('');
  const [applying,setApplying]=React.useState<string|null>(null);
  const [previewPosition,setPreviewPosition]=React.useState(()=>player.playhead.positionMs);
  const busy=localBusy||!!addon?.busy;
  const reference=React.useRef<Span[]|null|undefined>(undefined),alive=React.useRef(true),flight=React.useRef(false);
  React.useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const groups=addon?.groups;
  const freshLookup=groups===null;
  React.useEffect(()=>{if(freshLookup){setChecked({});setPreviewKey(null);setExpanded(null);setStatus('');reference.current=undefined;}},[freshLookup]);
  const preferred=subtitleLanguages(prefs);
  const preferredProvider=addon&&prefs.RememberSubtitleSelections!==false?rememberedSubtitleProvider(addon.playback.profileId,addon.playback.itemId):undefined;
  const loaded=player.subtitleTracks.map<Row>(track=>{
    const origin=track.subtitleOrigin??(track.file?'embedded':'external');
    return {key:'track:'+track.id,providerId:origin,provider:origin==='embedded'?t`Embedded`:origin==='server'?t`Server`:t`External file`,name:track.label,detail:track.detail,language:track.lang??'',kind:subtitleType(track.facts??{title:track.label}),origin,supported:true,trackId:track.id};
  });
  const external=(groups??[]).flatMap<Row>(group=>group.options?group.options.rows.map((row,index)=>({key:'addon:'+group.options!.reviewId+':'+index,providerId:'addon:'+group.sourceId,provider:addon?.playback.subtitleSources.find(s=>s.sourceId===group.sourceId)?.name??t`Subtitle provider`,name:row.name,detail:row.detail,language:row.language??'',kind:subtitleType({title:[row.name,row.detail].join(' ')}),origin:'addon',supported:row.supported,addon:{result:group.options!,index,sourceId:group.sourceId}})):[]);
  const rows=[...loaded,...external];
  const downloaded=loaded.filter(row=>row.origin==='external');
  const basis=tab==='downloaded'?downloaded:rows;
  const languages=Array.from(new Set(basis.map(r=>r.language).filter(Boolean)));
  const providers=Array.from(new Map(basis.map(r=>[r.providerId,r.provider])));
  const types=Array.from(new Set(basis.map(r=>r.kind)));
  const languageRank=(row:Row)=>{const index=preferred.findIndex(l=>sameLanguage(l,row.language));return index<0?preferred.length:index;};
  const order=subtitleTypes(prefs);
  const typeRank=(r:Row)=>{const i=order.findIndex(v=>v===r.kind);return i<0?order.length:i;};
  const visible=basis.filter(r=>(!lang||sameLanguage(lang,r.language))&&(!provider||r.providerId===provider)&&(!type||r.kind===type)&&(!filters.hi||isHI(r))&&(!filters.translated||isTranslated(r))&&(!filters.forced||isForced(r))&&(!filters.optimized||isOptimized(r))&&(!filters.verified||checked[r.key]?.match?.confident)&&(!query||[r.name,r.detail,r.provider,langLabel(r.language)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))).sort((a,b)=>Number(b.supported)-Number(a.supported)||(sort==='best'?(checked[b.key]?.match?.percent??-1)-(checked[a.key]?.match?.percent??-1):sort==='name'?a.name.localeCompare(b.name):0)||languageRank(a)-languageRank(b)||typeRank(a)-typeRank(b)||Number(b.addon?.sourceId===preferredProvider)-Number(a.addon?.sourceId===preferredProvider));
  const count=visible.length,preview=rows.find(r=>r.key===previewKey);
  const reset=()=>{setLang('');setProvider('');setType('');setQuery('');setFilters({hi:false,translated:false,forced:false,optimized:false,verified:false});};
  const changeTab=(next:typeof tab)=>{setTab(next);setPanel('results');reset();};
  const readable=(row:Row)=>row.supported&&(!!row.addon||!!(row.trackId&&player.subtitleCues&&(player.canReadSubtitle?.(row.trackId)??true)));
  async function apply(row:Row){
    if(!row.supported||flight.current)return;
    if(row.addon&&addon){
      setApplying(row.key);
      try{await addon.onApply(row.addon.result,row.addon.index,row.addon.sourceId);}
      finally{if(alive.current)setApplying(null);}
    }
    else if(row.trackId){player.setSubtitle(row.trackId);onClose();}
  }
  async function compare(candidates:Row[],automatic=false){
    if(busy||flight.current||!candidates.length)return;
    flight.current=true;setLocalBusy(true);setStatus(t`Checking subtitle timing…`);
    let best:Row|undefined;
    try{
      const work=async()=>{
        if(reference.current===undefined)reference.current=await player.subtitleReference?.(preferred[0])?.catch(()=>null)??null;
        const next={...checked};
        for(const row of candidates){
          if(!alive.current)break;
          setChecking(row.key);
          try{
            const cues=row.addon&&addon?await inspectAddonSubtitle(addon.playback.profileId,row.addon.result.reviewId,row.addon.index):row.trackId?await player.subtitleCues?.(row.trackId)??null:null;
            next[row.key]={cues:cues??[],match:row.origin==='embedded'||!cues?null:subtitleMatch(reference.current??null,cues),failed:!cues};
          }catch{next[row.key]={cues:[],match:null,failed:true};}
          if(alive.current)setChecked({...next});
        }
        if(!alive.current)return;
        setStatus(reference.current?t`Scores measure timing overlap against the embedded reference, not translation quality.`:t`No readable embedded timing reference. Scores remain unverified.`);
        if(automatic&&auto&&prefs.SubtitleMode!=='None'){
          const eligible=candidates.filter(r=>r.origin!=='embedded'&&canAutoSelectSubtitle(next[r.key]?.match)&&(!preferred.length||preferred.some(l=>sameLanguage(l,r.language)))&&(prefs.SubtitleMode!=='OnlyForced'||isForced(r))&&r.kind!=='commentary');
          eligible.sort((a,b)=>next[b.key].match!.percent-next[a.key].match!.percent||languageRank(a)-languageRank(b)||typeRank(a)-typeRank(b));best=eligible[0];
        }
      };
      if(addon)await addon.run(work);else await work();
    }finally{flight.current=false;if(alive.current){setChecking(null);setLocalBusy(false);}}
    if(best&&alive.current)await apply(best);
  }
  const comparable=visible.filter(r=>r.origin!=='embedded'&&readable(r)&&!checked[r.key]).slice(0,8);
  const canSync=!!player.state.subtitle&&!!player.setSubtitleDelay;
  const checkLabels=[{key:'hi' as const,label:t`Hearing-impaired (HI)`},{key:'translated' as const,label:t`Translated`},{key:'forced' as const,label:t`Forced only`},{key:'optimized' as const,label:t`4K / HDR optimized`},{key:'verified' as const,label:t`Verified`}];
  return <Modal open data-no-liquid-glass="" data-subtitle-applying={applying!==null||undefined} onOpenChange={open=>{if(!open&&!busy)onClose();}} data-ui="subtitle-selector-modal" data-settings-view={panel}
    overlayClass="tsugi-subtitle-overlay" contentClass="tsugi-subtitle-modal tsugi-settings-surface"
    title={panel==='results'?t`Subtitle Selector`:t`Subtitle settings`}
    description={panel==='results'?t`Find, compare, and choose the best subtitles for this title.`:panel==='appearance'?t`Preview changes as you make them.`:t`Adjust when subtitles appear.`}
    onEscapeKeyDown={event=>{if(busy)event.preventDefault();}} onInteractOutside={event=>{if(busy)event.preventDefault();}}
    onCloseAutoFocus={event=>{
      event.preventDefault();
      const trigger=[...document.querySelectorAll<HTMLButtonElement>('[data-ui="player-button"][data-name="subtitles"]')]
        .find(node=>node.getClientRects().length&&!node.closest('[inert],[hidden]'));
      if(trigger?.isConnected)trigger.focus({preventScroll:true});
    }}>
    <div className="tsugi-subtitle-header-tools">
      {!player.external&&<button type="button" className="tsugi-subtitle-icon" aria-label={t`Appearance`} title={t`Appearance`} aria-pressed={panel==='appearance'} onClick={()=>setPanel(v=>v==='appearance'?'results':'appearance')}><LuSlidersHorizontal aria-hidden/></button>}
      {canSync&&<button type="button" className="tsugi-subtitle-icon" aria-label={t`Timing`} title={t`Timing`} aria-pressed={panel==='timing'} onClick={()=>setPanel(v=>v==='timing'?'results':'timing')}><LuTimer aria-hidden/></button>}
    </div>
    <div className="tsugi-subtitle-selector" data-ui="watch-player-subtitles">
      <div className="tsugi-subtitle-modal-tabs" data-selection-glide="pill" data-glide-finish="cinematic" role="tablist" aria-label={t`Subtitle selector`}>
        <button type="button" role="tab" aria-selected={panel==='results'&&tab==='available'} onClick={()=>changeTab('available')}><LuLayers aria-hidden/><Trans>Available</Trans><span data-count-badge="compact" className="tsugi-subtitle-tab-count">{rows.length}</span></button>
        <button type="button" role="tab" aria-selected={panel==='results'&&tab==='downloaded'} onClick={()=>changeTab('downloaded')}><LuDownload aria-hidden/><Trans>Downloaded</Trans><span data-count-badge="compact" className="tsugi-subtitle-tab-count">{downloaded.length}</span></button>
        <button type="button" role="tab" aria-selected={panel==='results'&&tab==='search'} onClick={()=>changeTab('search')}><LuSearch aria-hidden/><Trans>Search</Trans></button>
        <SelectionGlide kind="pill" selection={panel==='results'?tab:panel} keyboard/>
      </div>
      {panel==='appearance'?<div className="tsugi-subtitle-extra"><SubtitleAppearance/></div>:panel==='timing'?<div className="tsugi-subtitle-extra">
        <section className="tsugi-settings-section tsugi-subtitle-timing-group" aria-label={t`Subtitle timing`}>
          <h3 className="tsugi-settings-section-header tsugi-subtitle-panel-heading"><LuTimer aria-hidden/><Trans>Subtitle timing</Trans></h3>
        <div className="tsugi-subtitle-timing-controls"><span><Trans>Timing adjustment</Trans><strong>{player.state.subtitleDelayMs>0?'+':''}{player.state.subtitleDelayMs} {t`ms`}</strong></span><button type="button" onClick={()=>player.setSubtitleDelay?.(player.state.subtitleDelayMs-100)}>{t`−100 ms`}</button><button type="button" onClick={()=>player.setSubtitleDelay?.(0)}><Trans>Reset</Trans></button><button type="button" onClick={()=>player.setSubtitleDelay?.(player.state.subtitleDelayMs+100)}>{t`+100 ms`}</button></div>
        {player.autoSync&&<button type="button" className="tsugi-subtitle-text-button" disabled={player.autoSync.waiting||!player.state.subtitle} onClick={()=>player.autoSync?.run()}>{player.autoSync.waiting?t`Synchronizing…`:t`Sync automatically`}</button>}
        </section>
        <section className="tsugi-settings-section tsugi-subtitle-timing-group" aria-label={t`Timing tools`}>
        <h3 className="tsugi-settings-section-header tsugi-subtitle-panel-heading"><LuCaptions aria-hidden/><Trans>Timing tools</Trans></h3>
        <div className="tsugi-subtitle-timing-controls"><button type="button" onClick={onSyncByEar}><Trans>Sync by ear…</Trans></button>{player.state.subtitle&&player.subtitleLines&&(player.canReadSubtitle?.(player.state.subtitle)??true)&&<button type="button" onClick={onSyncToLine}><Trans>Sync to a line…</Trans></button>}</div>
        </section>
      </div>:<>
        <div className="tsugi-subtitle-filter-panel tsugi-settings-section">
          <div className="tsugi-subtitle-panel-heading"><span className="tsugi-settings-section-header"><LuFilter aria-hidden/><Trans>Filters</Trans></span><button type="button" className="tsugi-subtitle-link" onClick={reset}><Trans>Reset all</Trans></button></div>
          {tab==='search'&&<div className="tsugi-subtitle-search-wrap" data-tsugi-search="compact"><LuSearch aria-hidden/><input className="tsugi-subtitle-search" aria-label={t`Search subtitles`} placeholder={t`Search subtitles, releases or providers`} value={query} onChange={event=>setQuery(event.target.value)}/></div>}
          <div className="tsugi-subtitle-filters">
            <label><Trans>Language</Trans><select aria-label={t`Language`} className="tsugi-subtitle-filter tsugi-menu-select" value={lang} onChange={e=>setLang(e.target.value)}><option value=""><Trans>All languages</Trans></option>{languages.map(code=><option key={code} value={code}>{langLabel(code)}</option>)}</select></label>
            <label><Trans>Source (Provider)</Trans><select aria-label={t`Provider`} className="tsugi-subtitle-filter tsugi-menu-select" value={provider} onChange={e=>setProvider(e.target.value)}><option value=""><Trans>All providers</Trans></option>{providers.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
            <label><Trans>Type</Trans><select aria-label={t`Subtitle type`} className="tsugi-subtitle-filter tsugi-menu-select" value={type} onChange={e=>setType(e.target.value)}><option value=""><Trans>All types</Trans></option>{types.map(value=><option key={value} value={value}>{kindLabel(value)}</option>)}</select></label>
            <label><Trans>Sort by</Trans><select aria-label={t`Sort by`} className="tsugi-subtitle-filter tsugi-menu-select" value={sort} onChange={e=>{const value=e.target.value as typeof sort;setSort(value);setPrefer(value==='best');}}><option value="best"><Trans>Best match</Trans></option><option value="provider"><Trans>Provider priority</Trans></option><option value="name"><Trans>Name</Trans></option></select></label>
          </div>
          <div className="tsugi-subtitle-checks">{checkLabels.map(({key,label})=><label key={key}><input type="checkbox" checked={filters[key]} onChange={e=>setFilters(v=>({...v,[key]:e.target.checked}))}/>{label}{key==='verified'&&<LuShieldCheck aria-hidden/>}</label>)}</div>
        </div>
        <div className="tsugi-subtitle-result-panel tsugi-settings-section" data-ui="subtitle-result-table">
          <div className="tsugi-subtitle-panel-heading"><span className="tsugi-settings-section-header"><LuLayers aria-hidden/><Trans>Subtitle Results</Trans><small><Trans>{count} matches</Trans></small></span>
            <div className="tsugi-subtitle-result-heading-actions">{tab==='downloaded'&&player.subtitleFiles&&<button type="button" className="tsugi-subtitle-compare tsugi-file-action" disabled={busy} onClick={onAddFile}><Trans>Add a file…</Trans></button>}{addon&&<button type="button" className="tsugi-subtitle-icon" disabled={busy} aria-label={t`Refresh subtitles`} onClick={addon.onRefresh}><LuRefreshCw aria-hidden/></button>}<button type="button" className="tsugi-subtitle-compare" disabled={busy||!comparable.length} onClick={()=>void compare(comparable,true)}><Trans>Compare timing</Trans></button></div>
          </div>
          {tab==='downloaded'&&<p className="tsugi-subtitle-status"><Trans>External subtitle files already loaded for this playback session.</Trans></p>}
          {(applying||addon?.loading)&&<p role="status" className="tsugi-subtitle-status">{applying?t`Applying subtitles…`:t`Finding subtitles from enabled providers…`}</p>}
          {addon?.error&&<p role="alert" className="tsugi-subtitle-status"><Trans>Subtitle request failed. Refresh to try again.</Trans></p>}
          {!!groups?.some(g=>g.error)&&<p className="tsugi-subtitle-status"><Trans>Some providers did not return results.</Trans></p>}
          {!addon?.loading&&!visible.length&&<p className="tsugi-subtitle-status"><Trans>No matching subtitles. Change your filters or add a file.</Trans></p>}
          <div className="tsugi-subtitle-results" role="list" aria-label={t`Subtitle results`}>
            {visible.map(row=>{const active=!!row.trackId&&row.trackId===player.state.subtitle,entry=checked[row.key],offset=entry?.match?.delayMs??0,signedOffset=offset>0?'+'+offset:String(offset);return <div role="listitem" className="tsugi-subtitle-result" data-ui="subtitle-result-row" data-selected={active||undefined} key={row.key}>
              <button type="button" className="tsugi-subtitle-result-main" aria-pressed={active} aria-busy={applying===row.key||undefined} data-supported={row.supported||undefined} disabled={busy||!row.supported} onClick={()=>void apply(row)}>
                <span className="tsugi-subtitle-radio" aria-hidden="true"/>
                <span className="tsugi-subtitle-provider"><span className="tsugi-subtitle-provider-mark" aria-hidden="true">{row.origin==='embedded'?<LuCaptions/>:row.origin==='external'?<LuFileText/>:initials(row.provider)}</span><span className="tsugi-subtitle-provider-name" title={row.provider}>{row.provider}</span></span>
                <span className="tsugi-subtitle-result-copy"><strong title={row.name}>{row.name}</strong><small title={row.detail}>{[langLabel(row.language),row.detail].filter(Boolean).join(' · ')}</small></span>
                <span className="tsugi-subtitle-tags">{isHI(row)&&<span className="tsugi-subtitle-tag"><LuHeadphones aria-hidden/><Trans>HI</Trans></span>}{isTranslated(row)&&<span className="tsugi-subtitle-tag" data-type="translated"><LuLanguages aria-hidden/><Trans>Translated</Trans></span>}{isForced(row)&&<span className="tsugi-subtitle-tag" data-type="forced"><LuPin aria-hidden/>{kindLabel(row.kind)}</span>}{row.kind==='commentary'&&<span className="tsugi-subtitle-tag">{kindLabel(row.kind)}</span>}{isOptimized(row)&&<span className="tsugi-subtitle-tag"><Trans>4K / HDR</Trans></span>}</span>
                {entry?.match?<MatchRing match={entry.match}/>:<span className="tsugi-subtitle-match"><small>{checking===row.key?t`Checking…`:!row.supported?t`Unsupported`:entry?.failed?t`Unavailable`:row.origin==='embedded'?t`Embedded`:entry?t`Not verified`:t`Unchecked`}</small></span>}
              </button>
              <button type="button" className="tsugi-subtitle-result-more" aria-label={t`Subtitle actions`} aria-expanded={expanded===row.key} disabled={busy} onClick={()=>setExpanded(v=>v===row.key?null:row.key)}><LuEllipsis aria-hidden/></button>
              {expanded===row.key&&<div className="tsugi-subtitle-result-actions">{entry?.match&&Math.abs(offset)>150&&<span><Trans>{signedOffset} ms · Estimated correction</Trans></span>}{entry?.match&&Math.abs(entry.match.ratio-1)>=0.001&&<span><Trans>Speed mismatch</Trans></span>}{readable(row)&&<button type="button" disabled={busy} onClick={()=>{setPreviewKey(row.key);setPreviewPosition(player.playhead.positionMs);void compare([row]);}}>{entry?t`Recheck`:t`Check timing`}</button>}</div>}
            </div>;})}
          </div>
          {status&&<p role="status" className="tsugi-subtitle-status">{status}</p>}
        </div>
        <CuePreview key={preview?.key??'none'} cues={preview?checked[preview.key]?.cues??EMPTY_CUES:EMPTY_CUES} position={previewPosition} feed={player.thumbnails} style={style}/>
      </>}
      {panel==='results'?<div className="tsugi-subtitle-modal-footer"><label className="tsugi-subtitle-off"><input type="checkbox" checked={!player.state.subtitle} disabled={busy||!player.state.subtitle} onChange={()=>{player.setSubtitle(null);onClose();}}/><Trans>Disable subtitles</Trans></label><div className="tsugi-subtitle-footer-actions">{tab!=='downloaded'&&player.subtitleFiles&&<button type="button" className="tsugi-subtitle-text-button tsugi-file-action" disabled={busy} onClick={onAddFile}><Trans>Add a file…</Trans></button>}<button type="button" className="tsugi-subtitle-cancel" disabled={busy} onClick={onClose}><Trans>Close</Trans></button></div></div>:<div className="tsugi-subtitle-settings-footer"><button type="button" className="tsugi-subtitle-cancel" disabled={busy} onClick={onClose}><Trans>Done</Trans></button></div>}
    </div>
  </Modal>;
}
