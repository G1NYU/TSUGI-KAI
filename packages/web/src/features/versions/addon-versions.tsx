import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import type { AddonOptions, AddonStreamGroup } from '@/lib/hosts/shell/stremio';
import { VersionFrame } from './version-frame';
import { DynamicActionLabel } from '@/components/dynamic-action-label';
import { AddonLogo } from '@/components/addon-logo';
import { Artwork } from '@/components/media/cards';
import { streamSelectionMatches,type StreamSelection } from '@/lib/hosts/shell/watch-stream-progress';
import { isWatchMovie } from '@/lib/hosts/shell/watch-identities';
import { FiSearch,FiPlay,FiList,FiGrid,FiChevronDown,FiCheck,FiStar,FiDownload,FiPlus,FiCircle,FiCheckCircle } from 'react-icons/fi';
import { reportedStreamBadges,reportedHdr,streamBadgeLabel,streamBadgeSize,readStreamSelectorPreferences,writeStreamSelectorPreferences,parseStreamBadgeManifest,fetchStreamBadgeManifest,ELITE_BADGES_MANIFEST,MAX_BADGE_MANIFEST_BYTES,type StreamBadgeId,type StreamBadgeImages,type StreamSelectorPreferences } from '@/lib/hosts/shell/watch-stream-badges';
import { addonAudioTags,reportedAddonStreamTags } from '@/lib/hosts/shell/watch-stream-tags';

import { qualities,codecs,editions,qualityOf,codecOf,editionOf,preferredFormat,matchesPreferred,readPreferredVersion,readRememberedVersion,rememberSelectedVersion,clearContinuityPreference,writePreferredVersion,type VersionScope } from '@/lib/hosts/shell/watch-version-preference';

/** The same reviewed addon choices appear on the title and inside the player.
 * Rows carry only native review handles, never playback URLs. */
export function AddonVersionList({groups,sources,busy,resumeMs=0,switching=false,preferFor,context,cueTitle,loading=false,onPick,onRetry}:{
  groups:AddonStreamGroup[];sources:{sourceId:number;name:string;logo?:string}[];busy:boolean;resumeMs?:number;switching?:boolean;
  preferFor?:VersionScope;context?:React.ReactNode;cueTitle?:string;loading?:boolean;
  onPick(group:AddonStreamGroup,options:AddonOptions,index:number,resume:boolean):void;
  onRetry?(sourceId:number):void;
}){
  const [provider,setProvider]=React.useState('all');
  const [selection,setSelection]=React.useState<StreamSelection|null>(null);
  const selectorRef=React.useRef<HTMLDivElement>(null),searchRef=React.useRef<HTMLInputElement>(null);
  React.useEffect(()=>{
    const scope=selectorRef.current?.closest('[role="dialog"]')??selectorRef.current;
    if(!scope)return;
    const searchKey=(event:Event)=>{
      if(!(event instanceof KeyboardEvent)||event.key!=='/'||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.defaultPrevented)return;
      if(event.target instanceof HTMLElement&&(event.target.isContentEditable||event.target.closest('input,textarea,select,[contenteditable="true"]')))return;
      event.preventDefault();searchRef.current?.focus();
    };
    scope.addEventListener('keydown',searchKey);
    return ()=>scope.removeEventListener('keydown',searchKey);
  },[]);
  const [quality,setQuality]=React.useState('all');
  const [codec,setCodec]=React.useState('all'),[edition,setEdition]=React.useState('all'),[playable,setPlayable]=React.useState(false);
  const [audio,setAudio]=React.useState('all'),[size,setSize]=React.useState('all'),[cacheStatus,setCacheStatus]=React.useState('all');
  const [limits,setLimits]=React.useState<Record<number,number>>({});
  const [moreFilters,setMoreFilters]=React.useState(false);
  const [hdr,setHdr]=React.useState('all'),[transport,setTransport]=React.useState('all');
  const [search,setSearch]=React.useState(''),[sort,setSort]=React.useState('addon');
  const [appearance,setAppearance]=React.useState(()=>readStreamSelectorPreferences(preferFor?.profileId));
  const appearanceRef=React.useRef(appearance);
  const [appearanceError,setAppearanceError]=React.useState(false);
  function updateAppearance(next:Partial<StreamSelectorPreferences>){
    const value={...appearanceRef.current,...next};
    appearanceRef.current=value;setAppearance(value);
    setAppearanceError(!writeStreamSelectorPreferences(preferFor?.profileId,value));
  }
  function resetFilters(){
    setProvider('all');setQuality('all');setCodec('all');setEdition('all');setPlayable(false);
    setAudio('all');setSize('all');setCacheStatus('all');setHdr('all');setTransport('all');setSearch('');setSort('addon');setLimits({});
  }
  const [,refreshPreference]=React.useReducer((n:number)=>n+1,0);
  const [preferenceError,setPreferenceError]=React.useState(false);
  const preference=preferFor?readPreferredVersion(preferFor):null;
  const remembered=preferFor?readRememberedVersion(preferFor):null;
  const continuity=preference??remembered;
  function savePreference(value:ReturnType<typeof preferredFormat>){
    if(!preferFor)return;
    const saved=value?writePreferredVersion(preferFor,value):clearContinuityPreference(preferFor);
    setPreferenceError(!saved);
    if(saved)refreshPreference();
  }
  function pick(group:AddonStreamGroup,result:AddonOptions,index:number,resume:boolean){
    const row=result.rows[index];
    if(preferFor&&row?.supported)rememberSelectedVersion(preferFor,group.sourceId,row);
    onPick(group,result,index,resume);
  }
  const chosen=groups.some(group=>String(group.sourceId)===provider)?provider:'all';
  const count=(group:AddonStreamGroup)=>group.options?.rows.length??0;
  const total=groups.reduce((sum,group)=>sum+count(group),0);
  const visible=chosen==='all'?groups:groups.filter(group=>String(group.sourceId)===chosen);
  // Parse a provider snapshot once. Filtering never rewrites its native review index.
  const indexed=React.useMemo(()=>new Map(groups.map(group=>[group.sourceId,(group.options?.rows??[]).map((row,index)=>({row,index,quality:qualityOf(row),codec:codecOf(row),edition:editionOf(row),tags:reportedAddonStreamTags(row),badges:reportedStreamBadges(row)}))])),[groups]);
  const allEntries=React.useMemo(()=>Array.from(indexed.values()).flat(),[indexed]);
  const audioOptions=addonAudioTags.filter(tag=>allEntries.some(entry=>entry.tags.audio.includes(tag)));
  const hasSize=allEntries.some(entry=>entry.tags.size!==undefined),hasCache=allEntries.some(entry=>entry.tags.cache!==undefined);
  const selectedAudio=audioOptions.some(tag=>tag===audio)?audio:'all';
  const hdrOptions=Array.from(new Set(allEntries.flatMap(entry=>reportedHdr(entry.badges))));
  const selectedHdr=hdrOptions.some(tag=>tag===hdr)?hdr:'all';
  const activeExtraCount=[codec!=='all',selectedAudio!=='all',hasSize&&size!=='all',hasCache&&cacheStatus!=='all'].filter(Boolean).length;
  const query=search.trim().toLocaleLowerCase();
  const rowsFor=(group:AddonStreamGroup)=>{const rows=(indexed.get(group.sourceId)??[])
    .filter(entry=>(quality==='all'||(quality==='unknown'?!entry.quality:entry.quality===quality))&&(codec==='all'||entry.codec===codec)&&(edition==='all'||entry.edition===edition)&&(!playable||entry.row.supported)
      &&(selectedAudio==='all'||entry.tags.audio.some(tag=>tag===selectedAudio))&&(!hasSize||size==='all'||entry.tags.size===size)&&(!hasCache||cacheStatus==='all'||entry.tags.cache===cacheStatus)
      &&(selectedHdr==='all'||entry.badges.some(tag=>tag===selectedHdr))
      &&(transport==='all'||(transport==='direct'?entry.row.supported:!entry.row.supported))
      &&(!query||(entry.row.name+'\n'+(entry.row.detail??'')).toLocaleLowerCase().includes(query)));
    const rank=(value:typeof rows[number])=>value.quality?qualities.indexOf(value.quality):qualities.length;
    return sort==='quality'?rows.sort((a,b)=>rank(a)-rank(b)||a.index-b.index):sort==='size'?rows.sort((a,b)=>(b.tags.sizeBytes??-1)-(a.tags.sizeBytes??-1)||a.index-b.index):rows;
  };
  // Resolve the playback cue from the current filtered, immutable native review.
  // Never reuse a previous review handle after a source retry or refresh.
  const visibleRows=visible.map(group=>({group,rows:rowsFor(group)}));
  const shown=visibleRows.reduce((sum,{rows})=>sum+rows.length,0);
  const ready=allEntries.filter(entry=>entry.row.supported).length;
  const candidates=visibleRows.flatMap(({group,rows})=>rows.filter(entry=>entry.row.supported).map(entry=>({group,entry})));
  const playableCount=candidates.length,sourceCount=visible.length;
  const manual=selection?candidates.find(({group,entry})=>streamSelectionMatches(group,entry.index,selection)):undefined;
  const preferred=continuity?candidates.filter(({group,entry})=>matchesPreferred(continuity,group.sourceId,entry.row)):[];
  const featured=manual??(preferred.length===1?preferred[0]:candidates[0]);
  const featuredResult=featured?.group.options;
  const featuredSource=sources.find(source=>source.sourceId===featured?.group.sourceId);
  const featuredName=featured?.entry.row.name.split('\n')[0]??'';
  const primaryLabel=switching?t`Switch stream`:resumeMs>0?t`Resume`:t`Play`;
  const cueLabel=switching?t`Switch to highlighted stream`:resumeMs>0?t`Resume highlighted stream`:t`Play highlighted stream`;
  return <div ref={selectorRef} className="tsugi-addon-version-list tsugi-stream-selector" data-layout={appearance.layout}>
    {context}
    <div className="tsugi-stream-body">
    <aside className="tsugi-stream-filter-rail">
    <div className="tsugi-stream-filter-heading"><h4><Trans>Filters</Trans></h4><button type="button" className="tsugi-watch-text-action" onClick={resetFilters}><Trans>Reset all</Trans></button></div>
    <div className="tsugi-stream-availability"><span><strong>{total}</strong><Trans>Returned</Trans></span><span><strong>{ready}</strong><Trans>Playable</Trans></span></div>
    <div className="tsugi-stream-filters" data-ui="watch-version-filters" data-more-filters={moreFilters}>
      <StreamFilterChoices title={t`Resolution`} label={t`Quality filter`} value={quality} onChange={setQuality} choices={[{value:'all',label:t`All`},...qualities.map(value=>({value,label:value})),{value:'unknown',label:t`Unspecified`}]}/>
      {hdrOptions.length>0&&<StreamFilterChoices title={t`HDR format`} label={t`HDR filter`} value={selectedHdr} onChange={setHdr} choices={[{value:'all',label:t`All`},...hdrOptions.map(value=>({value,label:streamBadgeLabel(value)}))]}/>}
      <StreamFilterChoices title={t`Release`} label={t`Release filter`} value={edition} onChange={setEdition} choices={[{value:'all',label:t`All`},...editions.map(value=>({value,label:value}))]}/>
      <label className="min-w-0"><Trans>Transport</Trans><select aria-label={t`Transport filter`} className="tsugi-menu-select block w-full" value={transport} onChange={e=>setTransport(e.target.value)}><option value="all"><Trans>All transports</Trans></option><option value="direct"><Trans>Direct HTTPS</Trans></option><option value="other"><Trans>Other transport</Trans></option></select></label>
      <label data-extra-filter className="min-w-[8rem] flex-1"><Trans>Codec</Trans><select aria-label={t`Codec filter`} className="tsugi-menu-select block w-full" value={codec} onChange={e=>setCodec(e.target.value)}><option value="all"><Trans>All codecs</Trans></option>{codecs.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
      {audioOptions.length>0&&<label data-extra-filter className="min-w-[8rem] flex-1"><Trans>Audio format</Trans><select aria-label={t`Audio format filter`} className="tsugi-menu-select block w-full" value={selectedAudio} onChange={e=>setAudio(e.target.value)}><option value="all"><Trans>All audio formats</Trans></option>{audioOptions.map(value=><option key={value} value={value}>{value}</option>)}</select></label>}
      {hasSize&&<label data-extra-filter className="min-w-[8rem] flex-1"><Trans>Reported size</Trans><select aria-label={t`File size filter`} className="tsugi-menu-select block w-full" value={size} onChange={e=>setSize(e.target.value)}><option value="all"><Trans>Any size</Trans></option><option value="under-1"><Trans>Under 1 GB</Trans></option><option value="1-to-5"><Trans>1 GB to under 5 GB</Trans></option><option value="5-to-15"><Trans>5 GB to under 15 GB</Trans></option><option value="15-plus"><Trans>15 GB or more</Trans></option></select></label>}
      {hasCache&&<label data-extra-filter className="min-w-[8rem] flex-1"><Trans>Provider cache</Trans><select aria-label={t`Provider cache filter`} className="tsugi-menu-select block w-full" value={cacheStatus} onChange={e=>setCacheStatus(e.target.value)}><option value="all"><Trans>Any cache status</Trans></option><option value="cached"><Trans>Reported cached</Trans></option><option value="uncached"><Trans>Reported uncached</Trans></option></select></label>}
      <div className="tsugi-stream-playable"><label><input type="checkbox" checked={playable} onChange={e=>setPlayable(e.target.checked)}/><Trans>Playable only</Trans></label></div>
      <button type="button" className="tsugi-stream-more-filters" aria-expanded={moreFilters} onClick={()=>setMoreFilters(value=>!value)}>{moreFilters?<Trans>Fewer filters</Trans>:<Trans>More filters</Trans>}{activeExtraCount>0&&<span data-count-badge="compact">{activeExtraCount}</span>}<FiChevronDown aria-hidden/></button>
      {(audioOptions.length>0||hasSize||hasCache)&&<p data-extra-filter className="basis-full text-xs text-[--muted]"><Trans>Audio, sizes and cache status are provider-reported, not independently verified.</Trans></p>}
    </div>
    <StreamBadgePackControls preferences={appearance} onChange={updateAppearance} busy={busy}/>
    {appearanceError&&<p role="alert"><Trans>Could not save selector preferences.</Trans></p>}
    </aside>
    <div className="tsugi-stream-results">
      <div className="tsugi-stream-heading"><div><h3><Trans>Choose your stream</Trans></h3><p className="tsugi-watch-muted"><Trans>Original addon order by default</Trans></p></div>
      <div className="tsugi-stream-layout-switch" role="group" aria-label={t`Result layout`}><button type="button" className="tsugi-stream-mode-button" aria-pressed={appearance.layout==='formatter'} onClick={()=>updateAppearance({layout:'formatter'})}><FiList aria-hidden/><Trans>Original format</Trans></button><button type="button" className="tsugi-stream-mode-button" aria-pressed={appearance.layout==='details'} onClick={()=>updateAppearance({layout:'details'})}><FiGrid aria-hidden/><Trans>Details view</Trans></button></div></div>
    {continuity&&<div className="tsugi-stream-continuity" data-ui="watch-preferred-version">
      <FiStar aria-hidden/><div><span>{preference?<Trans>Preferred format</Trans>:<Trans>Last selected stream</Trans>}</span>
      <strong>{sources.find(s=>s.sourceId===continuity.sourceId)?.name??t`Unavailable addon`}{(continuity.quality||continuity.codec||continuity.edition)&&<> · {[continuity.quality,continuity.codec,continuity.edition].filter(Boolean).join(' · ')}</>}</strong></div>
      <button type="button" className="tsugi-watch-text-action" disabled={busy} onClick={()=>savePreference(null)}><Trans>Clear preference</Trans></button>
    </div>}
    {preferFor&&!isWatchMovie(preferFor.mediaType)&&<p className="sr-only"><Trans>Your last series stream is remembered. Prefer a format to override it. Playback asks you to choose if the match is unavailable or ambiguous.</Trans></p>}
    {preferenceError&&<p role="alert"><Trans>Could not save your preferred format.</Trans></p>}
      <div className="tsugi-stream-result-toolbar">
        <StreamProviderPicker value={chosen} onChange={setProvider} options={[{id:'all',name:t`All sources`,count:total},...groups.map(group=>{const source=sources.find(s=>s.sourceId===group.sourceId);return {id:String(group.sourceId),name:source?.name??t`Unknown addon`,logo:source?.logo,count:count(group)};})]}/>
        <label className="tsugi-stream-search" data-tsugi-search="compact"><FiSearch aria-hidden/><input ref={searchRef} type="search" aria-label={t`Search returned streams`} aria-keyshortcuts="/" placeholder={t`Search returned streams`} value={search} onChange={event=>setSearch(event.target.value)}/><kbd aria-hidden>/</kbd></label>
        <label className="tsugi-stream-badge-toggle"><input type="checkbox" checked={appearance.badges} onChange={event=>updateAppearance({badges:event.target.checked})}/><Trans>Show technical badges</Trans></label>
        <label className="tsugi-stream-sort"><span className="sr-only"><Trans>Sort results</Trans></span><select className="tsugi-menu-select" aria-label={t`Sort results`} value={sort} onChange={event=>setSort(event.target.value)}><option value="addon"><Trans>Addon order</Trans></option><option value="quality"><Trans>Resolution within addon</Trans></option><option value="size"><Trans>Size within addon</Trans></option></select></label>
      </div>
      <div className="tsugi-stream-result-status"><span role="status"><strong>{shown===1?<Trans>1 stream</Trans>:<Trans>{shown} streams</Trans>}</strong> · <Trans>{playableCount} playable</Trans></span><span><Trans>{sourceCount} sources</Trans></span></div>
      {groups.length===0&&!loading&&<p><Trans>No enabled addon declares support for this video.</Trans></p>}
    {visibleRows.map(({group,rows})=>{
      const result=group.options;
      const selectedPosition=featured&&featured.group.sourceId===group.sourceId?rows.findIndex(entry=>entry.index===featured.entry.index):-1;
      const limit=Math.max(limits[group.sourceId]??24,selectedPosition+1);
      const source=sources.find(s=>s.sourceId===group.sourceId);
      const filteredCount=rows.length,returnedCount=count(group);
      return <section key={group.sourceId} className="space-y-2" data-stream-source={group.sourceId}>
        <header className="tsugi-stream-provider-header flex flex-wrap items-center justify-between gap-3"><h5 className="font-medium flex items-center gap-3"><AddonLogo logo={source?.logo}/>{source?.name??t`Unknown addon`}</h5>{result&&<small className="text-[--muted] tabular-nums"><Trans>{filteredCount} of {returnedCount} streams</Trans></small>}</header>
        {!result||result.rows.length===0?<div className="space-y-2">
          {group.error==='unsupported-resource'?<p><Trans>This addon does not support this video identity.</Trans></p>:!result?<><p><Trans>This addon could not return streams. Other sources remain available.</Trans></p>
            {group.error==='network'?<small><Trans>Network request failed.</Trans></small>:group.error==='rate'?<small><Trans>Provider rate limit reached.</Trans></small>:group.error==='auth'?<small><Trans>Provider authorization failed.</Trans></small>:null}</>:<p><Trans>No streams returned.</Trans></p>}
          {onRetry&&group.error!=='unsupported-resource'&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>onRetry(group.sourceId)}><Trans>Retry provider</Trans></button>}
        </div>:rows.length===0?<p><Trans>No streams match these filters.</Trans></p>:<><ul className="space-y-2">{rows.slice(0,limit).map(({row,index,quality,codec,badges,tags})=>{const structured=appearance.layout==='details'&&!!(quality||codec||tags.sizeBytes!==undefined||tags.audio.length||reportedHdr(badges).length);
          const selected=!!featured&&featured.group.sourceId===group.sourceId&&featured.entry.index===index;
          const streamName=row.name.split('\n')[0];
          const name=<strong data-ui="version-name" className="block whitespace-pre-wrap [overflow-wrap:anywhere]">{row.name}</strong>;
          return <li key={index}>
          <VersionFrame className="tsugi-stream-row-frame" data-featured={selected||undefined} data-supported={row.supported}><div className="tsugi-addon-version-row" data-structured={structured||undefined}>
            {row.supported?<button type="button" className="tsugi-stream-select-row" data-ui="stream-select-row" aria-pressed={selected} aria-label={t`Select stream: ${streamName}`} disabled={busy} onClick={()=>setSelection({sourceId:group.sourceId,reviewId:result.reviewId,index,row})}>{selected?<FiCheckCircle aria-hidden/>:<FiCircle aria-hidden/>}{name}</button>:<div className="tsugi-stream-select-row"><span aria-hidden className="tsugi-stream-select-spacer"/>{name}</div>}
            <div className="tsugi-addon-version-copy">
              {row.detail&&<span data-ui="version-description" className="block whitespace-pre-wrap [overflow-wrap:anywhere]">{row.detail}</span>}
              <small className="tsugi-stream-transport" data-supported={row.supported}><span aria-hidden/>{row.supported?<Trans>Direct HTTPS</Trans>:row.reason==='proxy-headers'?<Trans>Proxy headers required</Trans>:row.reason==='invalid-media-url'?<Trans>Invalid media URL</Trans>:<Trans>Unsupported transport</Trans>}</small>
              {appearance.badges&&<StreamTechnicalBadges tags={badges} images={appearance.images}/>}
            </div>
            {structured&&<dl className="tsugi-stream-technical-columns"><div><dt><Trans>Video</Trans></dt><dd>{quality??'—'}</dd><dd>{[codec,...reportedHdr(badges).map(streamBadgeLabel)].filter(Boolean).join(' · ')}</dd></div><div><dt><Trans>Reported size</Trans></dt><dd>{streamBadgeSize(tags.sizeBytes)??'—'}</dd><dd>{tags.audio.join(' · ')||'—'}</dd></div></dl>}
            {row.supported&&<div className="tsugi-addon-version-actions">
              <button className={'tsugi-read-action tsugi-stream-play'+(selected?' tsugi-series-primary':'')} type="button" disabled={busy} onClick={()=>pick(group,result,index,switching||resumeMs>0)}><FiPlay aria-hidden/>{primaryLabel}</button>
              {resumeMs>0&&!switching&&<button className="tsugi-stream-restart" type="button" disabled={busy} onClick={()=>pick(group,result,index,false)}><Trans>Play from beginning</Trans></button>}
              {preferFor&&preferredFormat(group.sourceId,row)&&<button className="tsugi-stream-prefer" type="button" aria-pressed={!!preference&&matchesPreferred(preference,group.sourceId,row)} disabled={busy} onClick={()=>{setSelection({sourceId:group.sourceId,reviewId:result.reviewId,index,row});savePreference(preferredFormat(group.sourceId,row));}}><FiStar aria-hidden/><Trans>Prefer format</Trans></button>}
            </div>}
          </div></VersionFrame>
        </li>;})}</ul>{rows.length>limit&&<button type="button" className="tsugi-read-action" onClick={()=>setLimits(old=>({...old,[group.sourceId]:limit+24}))}><Trans>Show more streams</Trans> ({rows.length-limit})</button>}</>}
      </section>;
    })}
    </div>
    </div>
    <footer className="tsugi-stream-playback-cue" data-ui="stream-playback-cue">
      <div className="tsugi-stream-cue-label"><strong><Trans>Playback cue</Trans></strong><small>{manual?<Trans>Selected stream</Trans>:featured?(preferred.length===1?<Trans>Matching preferred stream</Trans>:<Trans>First supported stream</Trans>):<Trans>No playable selection</Trans>}</small></div>
      {featured&&featuredResult?<><div className="tsugi-stream-cue-copy" aria-live="polite"><strong>{featuredName}{cueTitle&&<> · {cueTitle}</>}</strong><small>{[featuredSource?.name??t`Unknown addon`,featured.entry.codec,streamBadgeSize(featured.entry.tags.sizeBytes),t`Direct HTTPS`].filter(Boolean).join(' · ')}</small></div>
      <div className="tsugi-stream-cue-actions">{resumeMs>0&&!switching&&<button type="button" className="tsugi-stream-restart" aria-label={t`Play highlighted stream from beginning`} disabled={busy} onClick={()=>pick(featured.group,featuredResult,featured.entry.index,false)}><Trans>Play from beginning</Trans></button>}
      <button type="button" className="tsugi-read-action tsugi-series-primary" aria-label={cueLabel} disabled={busy} onClick={()=>pick(featured.group,featuredResult,featured.entry.index,switching||resumeMs>0)}><FiPlay aria-hidden/>{primaryLabel}</button></div></>:<p className="tsugi-watch-muted">{loading?<Trans>Finding playable streams…</Trans>:<Trans>No playable streams match these filters.</Trans>}</p>}
    </footer>
  </div>;
}

function cueTime(ms:number){
  const seconds=Math.max(0,Math.floor(ms/1000)),minutes=Math.floor(seconds/60),hours=Math.floor(minutes/60);
  const two=(n:number)=>String(n).padStart(2,'0');
  return hours>0?`${hours}:${two(minutes%60)}:${two(seconds%60)}`:`${minutes}:${two(seconds%60)}`;
}

/** One decorative backdrop per selector, using the same actual artwork
 * candidates as the title strip. The layer is inert and inherits the palette. */
export function StreamBackdrop({artwork}:{artwork:string[]}){
  return <div className="tsugi-watch-stream-background" aria-hidden="true"><div className="tsugi-watch-stream-background-art"><Artwork eager src={artwork} alt=""/></div></div>;
}

/** Shared full-width programme strip; actual title, episode and saved position
 * only, never inferred episode numbers, release years or playback duration. */
export function StreamTitleStrip({title,episodeTitle,season,number,artwork,description,releaseInfo,resumeMs=0,durationMs=0,switching=false}:{
  title:string;episodeTitle?:string|null;season?:number|null;number?:number|null;artwork:string[];description?:string|null;releaseInfo?:string;resumeMs?:number;durationMs?:number;switching?:boolean;
}){
  const [expanded,setExpanded]=React.useState(false),synopsisId=React.useId();
  const year=releaseInfo?.match(/^\d{4}(?=\b|$)/)?.[0];
  const resumeTime=cueTime(resumeMs);
  const progress=durationMs>0?Math.max(0,Math.min(100,resumeMs/durationMs*100)):null;
  return <section className="tsugi-watch-stream-intro" data-ui="stream-title-strip">
    <div className="tsugi-stream-context-art" aria-hidden="true"><Artwork eager src={artwork} alt=""/>{year&&<span className="tsugi-stream-context-year">{year}</span>}</div>
    <div className="tsugi-stream-programme">
      {episodeTitle!=null&&<p className="tsugi-stream-series" data-ui="watch-stream-context"><span>{title}</span>{season!=null&&number!=null&&<span><Trans>Season {season} · Episode {number}</Trans></span>}</p>}
      <h2>{episodeTitle??title}</h2>
      {resumeMs>0&&<div className="tsugi-stream-resume-line">{progress!==null&&<span className="tsugi-stream-progress" aria-hidden><i style={{width:progress+'%'}}/></span>}<span>{switching?<Trans>Continue at {resumeTime}</Trans>:<Trans>Resume at {resumeTime}</Trans>}</span></div>}
    </div>
    {description&&<div className="tsugi-stream-synopsis" data-expanded={expanded}><p id={synopsisId}>{description}</p><button type="button" aria-controls={synopsisId} aria-expanded={expanded} aria-label={expanded?t`Close synopsis`:t`Read synopsis`} className="relative max-w-full" onClick={()=>setExpanded(value=>!value)}><DynamicActionLabel label={expanded?t`Close synopsis`:t`Read synopsis`} className="block"/><FiChevronDown aria-hidden/></button></div>}
  </section>;
}

/** Primary filters follow the approved rail; active accents retain
 * the user's theme and expose the same filter values as the former selects. */
function StreamFilterChoices({title,label,value,onChange,choices}:{title:string;label:string;value:string;onChange(value:string):void;choices:{value:string;label:string}[]}){
  return <fieldset className="tsugi-stream-filter-choices" aria-label={label}><legend>{title}</legend><div>{choices.map(choice=><button key={choice.value} type="button" aria-pressed={value===choice.value} onClick={()=>onChange(choice.value)}>{choice.label}</button>)}</div></fieldset>;
}
type StreamProviderChoice={id:string;name:string;logo?:string;count:number};
function StreamProviderPicker({value,onChange,options}:{value:string;onChange(value:string):void;options:StreamProviderChoice[]}){
  const [open,setOpen]=React.useState(false),[query,setQuery]=React.useState('');
  const root=React.useRef<HTMLDivElement>(null),trigger=React.useRef<HTMLButtonElement>(null),search=React.useRef<HTMLInputElement>(null);
  const popupId=React.useId();
  const selected=options.find(option=>option.id===value)??{id:'all',name:t`All sources`,count:0,logo:undefined};
  const matches=options.filter(option=>option.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function close(restore=false){setOpen(false);setQuery('');if(restore)trigger.current?.focus();}
  React.useEffect(()=>{if(!open)return;search.current?.focus();const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node)){setOpen(false);setQuery('');}};document.addEventListener('pointerdown',outside);return ()=>document.removeEventListener('pointerdown',outside);},[open]);
  function keys(event:React.KeyboardEvent<HTMLDivElement>){
    if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close(true);return;}
    if(!open||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    if(event.target===search.current&&(event.key==='Home'||event.key==='End'))return;
    const items=Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[data-ui="stream-provider-option"]')??[]);
    if(!items.length)return;
    const index=items.indexOf(document.activeElement as HTMLButtonElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:event.key==='ArrowDown'?(index+1)%items.length:index<=0?items.length-1:index-1;
    event.preventDefault();items[next].focus();
  }
  return <div ref={root} className="tsugi-stream-provider-picker" data-ui="stream-provider-picker" onKeyDown={keys} onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget as Node))close();}}>
    <button ref={trigger} type="button" data-ui="stream-provider-trigger" aria-label={t`Source provider`} aria-expanded={open} aria-controls={open?popupId:undefined} onClick={()=>open?close(true):setOpen(true)}>
      {selected.id==='all'?<FiList aria-hidden/>:<AddonLogo logo={selected.logo}/>}<span>{selected.name}</span><small data-count-badge="compact">{selected.count}</small><svg aria-hidden className="tsugi-dropdown-marker" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.2" fill="currentColor"/></svg>
    </button>
    {open&&<div id={popupId} className="tsugi-stream-provider-popover" role="group" aria-label={t`Source providers`}>
      <label className="tsugi-stream-provider-search"><FiSearch aria-hidden/><input ref={search} type="search" aria-label={t`Search providers`} placeholder={t`Search providers`} value={query} onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&matches.length===1){event.preventDefault();onChange(matches[0].id);close(true);}}}/></label>
      <div className="tsugi-stream-provider-options">{matches.map(option=><button key={option.id} type="button" data-ui="stream-provider-option" data-source-id={option.id} aria-pressed={value===option.id} onClick={()=>{onChange(option.id);close(true);}}>
        {option.id==='all'?<FiList aria-hidden/>:<AddonLogo logo={option.logo}/>}<span>{option.name}</span><small data-count-badge="compact">{option.count}</small>{value===option.id?<FiCheck aria-hidden/>:<span className="tsugi-stream-provider-check-space" aria-hidden/>}
      </button>)}{!matches.length&&<p role="status"><Trans>No matching providers.</Trans></p>}</div>
    </div>}
  </div>;
}
function StreamTechnicalBadges({tags,images}:{tags:StreamBadgeId[];images:StreamBadgeImages}){
  if(!tags.length)return null;
  return <span className="tsugi-stream-tech-badges" data-ui="stream-technical-badges">{tags.map(tag=><StreamTechnicalBadge key={tag} label={streamBadgeLabel(tag)} url={images[tag]}/>)}</span>;
}
function StreamTechnicalBadge({label,url}:{label:string;url?:string}){
  const [failed,setFailed]=React.useState<string>();
  const [loaded,setLoaded]=React.useState<string>();
  const hasImage=!!url&&loaded===url&&failed!==url;
  return <span className="tsugi-stream-tech-badge" data-image-loaded={hasImage||undefined} title={label}>{url&&failed!==url&&<img src={url} alt={label} aria-hidden={!hasImage||undefined} decoding="async" loading="lazy" crossOrigin="anonymous" referrerPolicy="no-referrer" onLoad={()=>setLoaded(url)} onError={()=>setFailed(url)}/>} {!hasImage&&<span>{label}</span>}</span>;
}
function StreamBadgePackControls({preferences,onChange,busy}:{preferences:StreamSelectorPreferences;onChange:(value:Partial<StreamSelectorPreferences>)=>void;busy:boolean}){
  const [url,setUrl]=React.useState(ELITE_BADGES_MANIFEST);
  const [working,setWorking]=React.useState(false),[error,setError]=React.useState(false);
  const [notice,setNotice]=React.useState(false);
  const controller=React.useRef<AbortController|null>(null);
  const mounted=React.useRef(false);
  React.useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort();};},[]);
  const count=Object.keys(preferences.images).length;
  async function importPack(file?:File){
    if(working||busy)return;
    const abort=new AbortController();controller.current=abort;
    setWorking(true);setError(false);setNotice(false);
    const timeout=setTimeout(()=>abort.abort(),12000);
    try{
      const images=file?file.size<=MAX_BADGE_MANIFEST_BYTES?parseStreamBadgeManifest(await file.text()):null:await fetchStreamBadgeManifest(url,abort.signal);
      if(!images)throw new Error('badge-manifest');
      if(!abort.signal.aborted&&mounted.current){onChange({images,badges:true});setNotice(true);}
    }catch{if(mounted.current)setError(true);}
    finally{clearTimeout(timeout);if(controller.current===abort)controller.current=null;if(mounted.current)setWorking(false);}
  }
  return <details className="tsugi-stream-badge-settings">
    <summary><span><Trans>Badge packs</Trans>{count>0&&<> <small data-count-badge="compact">{count}</small></>}</span><FiPlus aria-hidden/></summary>
    <div className="tsugi-stream-badge-body">
    <p className="tsugi-watch-muted"><Trans>Optional badges use explicit provider-reported tags. Original formatter text is always preserved.</Trans></p>
    <label className="tsugi-stream-manifest-label"><Trans>Badge pack URL</Trans><input type="url" aria-label={t`Badge pack URL`} value={url} disabled={working} onChange={event=>setUrl(event.target.value)}/></label>
    <button className="tsugi-read-action" type="button" disabled={working||busy} onClick={()=>void importPack()}><FiDownload aria-hidden/><Trans>Import badge pack</Trans></button>
    <label className="tsugi-stream-manifest-label"><span className="tsugi-stream-file-action tsugi-file-action"><FiPlus aria-hidden/><Trans>Import JSON file</Trans></span><input className="sr-only" type="file" aria-label={t`Import badge JSON file`} accept=".json,application/json" disabled={working||busy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void importPack(file);}}/></label>
    <p className="tsugi-watch-muted"><Trans>Known technical tags and public GitHub raster images only. Other rules are ignored. Images are requested only when badges are enabled.</Trans></p>
    {count>0&&<div><p><Trans>{count} imported badge images</Trans></p><button type="button" className="tsugi-read-action" disabled={working} onClick={()=>{onChange({images:{}});setNotice(false);}}><Trans>Remove imported images</Trans></button></div>}
    {notice&&<p role="status"><Trans>Badge pack imported.</Trans></p>}{error&&<p role="alert"><Trans>Could not import a compatible badge pack. Try a local JSON file.</Trans></p>}
    <a href="https://github.com/leonevz/Elite-Badges" target="_blank" rel="noreferrer"><Trans>Elite Badges by LeoneVZ</Trans></a>
    </div>
  </details>;
}
