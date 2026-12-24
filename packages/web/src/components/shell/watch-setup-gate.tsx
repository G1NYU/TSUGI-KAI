import { ProviderMark } from '@/components/provider-mark';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { TsugiBrand } from '@/components/tsugi-brand';
import { TmdbIcon } from '@/components/brand-icons';
import { FiArrowRight, FiBookOpen, FiBookmark, FiCheck, FiGrid, FiExternalLink, FiImage, FiKey, FiPlay, FiTag, FiThumbsUp } from 'react-icons/fi';
import { AddonError,connectTmdb,listAddonProfiles,loadWatchSetup,retryAddonImport,cancelAddonImport,listAddons,reviewAddon,mutateAddon,cancelAddonReview,type AddonReview,type AddonSource,type ImportProvider,type WatchSetupStatus,type ImportResult,type ProfileState } from '@/lib/hosts/shell/stremio';
import { StremioAccountImport,importFailureText,manifestFailureText,AddonLogo } from './stremio-account-import';
import './watch-setup-gate.css';

function errorText(reason:unknown){
  const code=reason instanceof AddonError?reason.code:'';
  if(code==='tmdb-auth')return t`Enter a valid TMDB v3 API key.`;
  if(code==='tmdb-rate')return t`TMDB is rate limiting requests. Try again shortly.`;
  if(code==='tmdb-network'||code==='network')return t`The service could not be reached. Check your connection and retry.`;
  const manifestError=manifestFailureText(code);if(manifestError)return manifestError;
  if(code==='invalid-endpoint'||code==='invalid-url')return t`Enter a valid configured addon manifest URL.`;
  if(code==='account-auth')return t`The account could not be authenticated. Check your credentials.`;
  return t`Setup could not be verified. Please retry.`;
}
export type WatchSetupCheck={profileId:number;status:WatchSetupStatus;directReady:boolean};
function hasConfiguredAddon(sources:AddonSource[]){
  return sources.some(source=>source.sourceId>0&&source.enabled&&!source.manifest.configurationRequired);
}

export async function inspectWatchSetup(profileId:number,sources?:Promise<AddonSource[]>):Promise<WatchSetupCheck>{
  const status=await loadWatchSetup(profileId);
  const directReady=status.accountProvider===null&&hasConfiguredAddon(await (sources??listAddons(profileId)));
  return {profileId,status,directReady};
}
export function watchConnectionsReady(check:WatchSetupCheck){
  return check.status.tmdbConnected&&(check.status.accountProvider!==null||check.directReady);
}

export type PreparedWatchEntry = {state:ProfileState; sources:AddonSource[]; check?:WatchSetupCheck}|{error:unknown};
// Read the current native state while the departing workspace is still painted.
// This is a one-use handoff, never a cached authorization or remembered credential.
export async function prepareWatchEntry(rememberedId:number):Promise<PreparedWatchEntry>{
  try{
    const state=await listAddonProfiles();
    const id=state.activeProfileId;
    const sourceRequest=listAddons(id);
    const [sources,check]=await Promise.all([sourceRequest,id===rememberedId?inspectWatchSetup(id,sourceRequest):undefined]);
    return {state,sources,check};
  }catch(error){return {error};}
}

/** Use the same protected native review/install flow as manual addon settings.
 * A configured URL is a credential; do not persist or echo it in the renderer. */
function DirectAddonSetup({profileId,busy,run,onInstalled}:{profileId:number;busy:boolean;run(work:()=>Promise<void>):Promise<void>;onInstalled(sources:AddonSource[]):void|Promise<void>}){
  const [url,setUrl]=React.useState(''),[consent,setConsent]=React.useState(false);
  const [review,setReview]=React.useState<AddonReview|null>(null);
  const mounted=React.useRef(false),pending=React.useRef<number|null>(null);
  React.useEffect(()=>{mounted.current=true;return()=>{
    mounted.current=false;const id=pending.current;pending.current=null;
    if(id!==null)void cancelAddonReview(profileId,id).catch(()=>{});
  };},[profileId]);
  return <div className="tsugi-watch-key-form" data-ui="watch-direct-addon-setup">
    <h4><Trans>Connect AIOStreams directly</Trans></h4>
    <p><Trans>Configure AIOStreams on your chosen instance, then paste its configured manifest URL from Save &amp; Install. You do not need a Stremio or Nuvio account.</Trans></p>
    <form className="space-y-3" onSubmit={event=>{event.preventDefault();const candidate=url.trim();if(!candidate||!consent||busy||review)return;setUrl('');setConsent(false);void run(async()=>{
      const next=await reviewAddon(profileId,candidate);
      if(!mounted.current){void cancelAddonReview(profileId,next.reviewId).catch(()=>{});return;}
      pending.current=next.reviewId;setReview(next);
    });}}>
      <label><Trans>Configured manifest URL</Trans><input className="tsugi-read-input w-full min-w-0" type="password" autoComplete="off" spellCheck={false} required maxLength={16384} value={url} disabled={busy||!!review} onChange={event=>{setUrl(event.target.value);setConsent(false);}}/></label>
      <label className="flex items-start gap-2"><input type="checkbox" checked={consent} disabled={busy||!!review} onChange={event=>setConsent(event.target.checked)}/><Trans>I trust this addon host and want Tsugi to contact it.</Trans></label>
      <button type="submit" className="tsugi-read-action" disabled={busy||!!review||!url.trim()||!consent}><Trans>Review addon</Trans></button>
    </form>
    {review&&<div className="space-y-2" data-ui="watch-direct-addon-review">
      <h4 className="flex items-center gap-3 break-words"><AddonLogo logo={review.manifest.logo}/>{review.manifest.name}</h4>
      <p>{review.manifest.version} · {review.manifest.resources.join(', ')}</p>
      <p>{review.manifest.catalogs.length} <Trans>catalogues</Trans></p>
      {review.manifest.configurationRequired&&<p role="alert"><Trans>This addon needs configuration before installation.</Trans></p>}
      {review.manifest.p2p&&<p><Trans>This addon declares peer-to-peer support. Tsugi does not enable peer-to-peer playback here.</Trans></p>}
      {review.manifest.adult&&<p><Trans>This addon declares adult content.</Trans></p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="tsugi-read-action tsugi-series-primary" disabled={busy||review.manifest.configurationRequired} onClick={()=>void run(async()=>{
          const id=review.reviewId;
          try{const sources=await mutateAddon(profileId,{kind:'install',reviewId:id});if(mounted.current)await onInstalled(sources);}
          finally{pending.current=null;if(mounted.current)setReview(null);void cancelAddonReview(profileId,id).catch(()=>{});}
        })}><Trans>Install into profile</Trans></button>
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void run(async()=>{
          await cancelAddonReview(profileId,review.reviewId);pending.current=null;if(mounted.current)setReview(null);
        })}><Trans>Cancel review</Trans></button>
      </div>
    </div>}
  </div>;
}

export function TmdbKeyForm({profileId,busy,run,onVerified,connected=false,illustrated=false}:{
  profileId:number;busy:boolean;run(work:()=>Promise<void>):Promise<void>;onVerified(status:WatchSetupStatus):void;connected?:boolean;illustrated?:boolean;
}){
  const [key,setKey]=React.useState('');
  const keyId=React.useId();
  const input=<input id={keyId} type="password" autoComplete="off" spellCheck={false} className="tsugi-read-input w-full" required maxLength={128} disabled={busy} value={key} placeholder={illustrated?t`Enter your TMDB API key`:undefined} onChange={event=>setKey(event.target.value)}/>;
  return <form className="tsugi-watch-key-form" data-illustrated={illustrated||undefined} onSubmit={event=>{
    event.preventDefault();const candidate=key.trim();if(busy||!candidate)return;
    void run(async()=>{const status=await connectTmdb(profileId,candidate);setKey('');onVerified(status);});
  }}>
    {illustrated?<><div className="tsugi-setup-key-heading"><label htmlFor={keyId}><Trans>TMDB v3 API key</Trans></label><a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer" aria-label={t`Get a TMDB API key`}><Trans>Need a key?</Trans><FiExternalLink aria-hidden/></a></div>
      <div className="tsugi-setup-key-field"><FiKey aria-hidden/>{input}</div>
      <small className="tsugi-setup-key-privacy"><Trans>Your key is saved in the protected Windows profile.</Trans></small></>:<>
      <h4 className="flex items-center gap-2"><ProviderMark provider="tmdb"/>{connected?<Trans>Replace TMDB API key</Trans>:<Trans>Connect TMDB</Trans>}</h4>
      <p><Trans>TMDB supplies movie and series metadata and artwork. Your personal v3 key is saved in the protected Windows profile.</Trans></p>
      <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer"><Trans>Get a TMDB API key</Trans></a>
      <label htmlFor={keyId}><Trans>TMDB v3 API key</Trans>{input}</label></>}
    <button type="submit" className="tsugi-read-action tsugi-series-primary" disabled={busy||!key.trim()}><Trans>Validate and save key</Trans>{illustrated&&<FiArrowRight aria-hidden/>}</button>
  </form>;
}
export function TmdbSettings({profileId,onVerified}:{profileId:number;onVerified?():void}){
  const [status,setStatus]=React.useState<WatchSetupStatus|null>(null);
  const [busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
  React.useEffect(()=>{let active=true;loadWatchSetup(profileId).then(next=>{if(active)setStatus(next);},reason=>{if(active)setError(errorText(reason));});return()=>{active=false;};},[profileId]);
  async function run(work:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await work();}catch(reason){setError(errorText(reason));}finally{setBusy(false);}}
  return <section className="tsugi-watch-key-form" data-ui="watch-tmdb-settings">
    {status?.tmdbConnected&&<p role="status"><Trans>TMDB connected</Trans></p>}
    <TmdbKeyForm profileId={profileId} busy={busy} run={run} onVerified={next=>{setStatus(next);if(next.tmdbConnected)onVerified?.();}} connected={status?.tmdbConnected}/>
    {error&&<p role="alert">{error}</p>}
  </section>;
}

/** Native, per-profile status is authoritative. Never use a localStorage flag
 * to decide whether the required account import and TMDB validation passed. */
export function WatchSetupGate({profileId,initialCheck,onReady,onBack,onReaderEntry}:{
  profileId?:number;initialCheck?:WatchSetupCheck;onReady(profileId:number):void|Promise<void>;onBack?:()=>void;onReaderEntry?:()=>void;
}){
  const [readerEntry,setReaderEntry]=React.useState(false);
  const [state,setState]=React.useState<WatchSetupCheck|null>(initialCheck??null),[loading,setLoading]=React.useState(!initialCheck);
  const [busy,setBusy]=React.useState(false),[error,setError]=React.useState(''),[revision,setRevision]=React.useState(0);
  const [report,setReport]=React.useState<ImportResult|null>(null),[accepted,setAccepted]=React.useState(false);
  const [provider,setProvider]=React.useState<ImportProvider|'aiostreams'>('stremio'),[importActive,setImportActive]=React.useState(false);
  const mounted=React.useRef(false),flight=React.useRef(false),delivered=React.useRef(false);
  const heading=React.useId();
  React.useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  React.useEffect(()=>{
    if(revision===0&&initialCheck&&initialCheck.profileId===profileId)return;
    let active=true;delivered.current=false;setState(null);setLoading(true);setError('');setReport(null);setAccepted(false);
    void(async()=>{try{
      const id=profileId??(await listAddonProfiles()).activeProfileId;
      const check=await inspectWatchSetup(id);
      if(active)setState(check);
    }catch(reason){if(active)setError(errorText(reason));}finally{if(active)setLoading(false);}})();
    return()=>{active=false;};
  },[profileId,initialCheck,revision]);
  const run=React.useCallback(async(work:()=>Promise<void>)=>{
    if(flight.current)return;flight.current=true;setBusy(true);setError('');
    try{await work();}catch(reason){if(mounted.current)setError(errorText(reason));}
    finally{flight.current=false;if(mounted.current)setBusy(false);}
  },[]);
  async function imported(result:ImportResult){
    if(!state)return;
    const id=state.profileId,status=await loadWatchSetup(id);
    if(mounted.current){setState({profileId:id,status,directReady:status.accountProvider===null&&hasConfiguredAddon(result.sources)});setReport(old=>({...result,historyImport:result.historyImport??old?.historyImport}));setAccepted(false);}
  }
  const importedCount=report?.historyImport?.imported??0;
  const ready=!readerEntry&&!loading&&!!state&&(profileId===undefined||state.profileId===profileId)&&watchConnectionsReady(state)&&((!report?.rejected.length&&!report?.historyImport?.unavailable)||accepted);
  React.useEffect(()=>{
    if(!ready||busy||!state||delivered.current)return;
    delivered.current=true;
    void Promise.resolve().then(()=>onReady(state.profileId)).catch(reason=>{if(mounted.current)setError(errorText(reason));});
  },[ready,busy,state,onReady]);
  const tmdbConnected=!!state?.status.tmdbConnected;
  const sourceConnected=!!state&&(state.status.accountProvider!==null||state.directReady);
  return <section className="tsugi-required-setup" data-ui="watch-required-setup" data-setup-stage={readerEntry?'reader':tmdbConnected?'sources':'tmdb'} aria-labelledby={heading}>
    <div className="tsugi-required-art" style={{'--tsugi-setup-art':"url('/design/launch/launch-purple.jpg')"} as React.CSSProperties} aria-hidden="true"/>
    <div className="tsugi-required-masthead"><TsugiBrand/><span><Trans>Setup &amp; configuration</Trans></span></div>
    <div className="tsugi-required-panel">
      <div className="tsugi-required-provider" data-reader-choice={!!onReaderEntry||undefined}>{readerEntry?<FiBookOpen aria-hidden/>:tmdbConnected?<FiPlay aria-hidden/>:<TmdbIcon className="tsugi-setup-provider-mark"/>}<span>{readerEntry?<Trans>Reader</Trans>:tmdbConnected?<Trans>Streaming sources</Trans>:<Trans>TMDB</Trans>}</span>
        {onReaderEntry&&<label className="tsugi-setup-purpose-field"><span><Trans>Use Tsugi for</Trans></span><select aria-label={t`Use Tsugi for`} className="tsugi-menu-select tsugi-setup-purpose" value={readerEntry?'read':'watch'} disabled={busy||importActive||!!(report?.retryImportId!==null&&report?.retryImportId!==undefined)} onChange={event=>setReaderEntry(event.target.value==='read')}>
          <option value="watch"><Trans>Movies &amp; TV</Trans></option><option value="read"><Trans>Manga &amp; Books</Trans></option>
        </select></label>}
      </div>
      <h2 id={heading}>{readerEntry?<Trans>Manga &amp; <em>Books</em></Trans>:tmdbConnected?<Trans>Choose your <em>streaming sources.</em></Trans>:<Trans>Connect your <em>TMDB</em> account.</Trans>}</h2>
      <p className="tsugi-required-summary">{readerEntry?<Trans>Read manga and books without a TMDB key or streaming account. Set up Movies &amp; TV later whenever you want.</Trans>:tmdbConnected?<Trans>Import a Stremio or Nuvio account or install your configured AIOStreams addon directly.</Trans>:<Trans>Unlock rich metadata, artwork and recommendations for your movies and series.</Trans>}</p>
      {readerEntry?<><ul className="tsugi-setup-benefits">
          <li><span className="tsugi-setup-benefit-icon"><FiBookOpen aria-hidden/></span><div><strong><Trans>Manga and books</Trans></strong><p><Trans>Keep your reading library in one place.</Trans></p></div></li>
          <li><span className="tsugi-setup-benefit-icon"><FiGrid aria-hidden/></span><div><strong><Trans>Choose your reading sources</Trans></strong><p><Trans>Add extensions and import local files when you are ready.</Trans></p></div></li>
          <li><span className="tsugi-setup-benefit-icon"><FiBookmark aria-hidden/></span><div><strong><Trans>Optional tracking</Trans></strong><p><Trans>Connect MyAnimeList or AniList later.</Trans></p></div></li>
        </ul><div className="tsugi-watch-key-form" data-illustrated={true}><small className="tsugi-setup-key-privacy"><Trans>No streaming account or TMDB key is required.</Trans></small><button className="tsugi-read-action tsugi-series-primary tsugi-reader-entry" type="button" data-ui="reader-first-entry" onClick={onReaderEntry}><Trans>Enter Manga &amp; Books</Trans><FiArrowRight aria-hidden/></button></div></>:<>
      {loading?<p role="status"><Trans>Checking your connections…</Trans></p>:state&&<>
        <ol className="tsugi-required-steps" aria-label={t`Setup progress`}>
          <li aria-current={!tmdbConnected?'step':undefined} data-complete={tmdbConnected||undefined}>{tmdbConnected?<FiCheck aria-hidden/>:<TmdbIcon className="tsugi-setup-provider-mark"/>}<span>01 · <Trans>TMDB</Trans></span></li>
          <li aria-current={tmdbConnected&&!ready?'step':undefined} data-complete={sourceConnected||undefined}>{sourceConnected?<FiCheck aria-hidden/>:<FiPlay aria-hidden/>}<span>02 · <Trans>Streaming sources</Trans></span></li>
        </ol>
        {!tmdbConnected?<><ul className="tsugi-setup-benefits">
          <li><span className="tsugi-setup-benefit-icon"><FiTag aria-hidden/></span><div><strong><Trans>Full metadata</Trans></strong><p><Trans>Titles, overviews, release info and more.</Trans></p></div></li>
          <li><span className="tsugi-setup-benefit-icon"><FiImage aria-hidden/></span><div><strong><Trans>High-quality artwork</Trans></strong><p><Trans>Posters, backdrops and collections.</Trans></p></div></li>
          <li><span className="tsugi-setup-benefit-icon"><FiThumbsUp aria-hidden/></span><div><strong><Trans>Better recommendations</Trans></strong><p><Trans>Discover new movies and series you’ll love.</Trans></p></div></li>
        </ul><TmdbKeyForm illustrated profileId={state.profileId} busy={busy} run={run} onVerified={status=>{if(mounted.current)setState({...state,status});}}/></>:!ready&&<div className="space-y-3" data-ui="watch-required-account">
          <label><Trans>Import provider</Trans><select aria-label={t`Import provider`} className="tsugi-menu-select w-full" value={provider} disabled={busy||importActive||!!(report?.retryImportId!==null&&report?.retryImportId!==undefined)} onChange={event=>{const value=event.target.value;if(value==='stremio'||value==='nuvio'||value==='aiostreams'){setProvider(value);setReport(null);setAccepted(false);}}}>
            <option value="stremio"><Trans>Stremio</Trans></option><option value="nuvio"><Trans>Nuvio</Trans></option><option value="aiostreams"><Trans>AIOStreams</Trans></option>
          </select></label>
          {provider==='aiostreams'?<DirectAddonSetup key={state.profileId} profileId={state.profileId} busy={busy} run={run} onInstalled={sources=>{
            if(!hasConfiguredAddon(sources))throw new AddonError('invalid-manifest');
            if(mounted.current)setState({...state,directReady:true});
          }}/>:<StremioAccountImport key={state.profileId+':'+provider} fixedProvider={provider} profileId={state.profileId} busy={busy} run={run} onConnect={()=>{setReport(null);setAccepted(false);}} onSources={imported} onActive={setImportActive}/>}

          {report?.historyImport&&<p role="status">{report.historyImport.unavailable?<Trans>Stremio watch history is unavailable. Reconnect later to retry, or continue with your imported addons.</Trans>:<Trans>{importedCount} Continue watching entries imported from Stremio.</Trans>}</p>}
          {report&&(report.rejected.length>0||report.historyImport?.unavailable)&&<div className="space-y-2" role="status">
            {!!report.rejected.length&&<><p>{report.rejected.length} <Trans>addons could not be imported.</Trans></p>
            <ul>{report.rejected.map(row=><li key={row.candidateId}>{importFailureText(row)}</li>)}</ul></>}
            {report.retryImportId!==null&&<button className="tsugi-read-action" type="button" disabled={busy} onClick={()=>void run(async()=>{await imported(await retryAddonImport(state.profileId,report.retryImportId!));})}><Trans>Retry failed addons</Trans></button>}
            {state.status.accountProvider!==null&&<button className="tsugi-read-action tsugi-series-primary" type="button" disabled={busy} onClick={()=>void run(async()=>{if(report.retryImportId!==null)await cancelAddonImport(state.profileId,report.retryImportId);if(mounted.current)setAccepted(true);})}><Trans>Continue with imported addons</Trans></button>}
          </div>}
          {report&&!state.status.accountProvider&&!report.rejected.length&&<p role="alert"><Trans>No account addons were imported. Connect an account with configured addons.</Trans></p>}
        </div>}
        {ready&&<p role="status"><Trans>Streaming connections verified.</Trans></p>}
      </>}
      {error&&<p role="alert">{error}</p>}
      {error&&!busy&&<button className="tsugi-read-action" type="button" onClick={()=>setRevision(n=>n+1)}><Trans>Check saved connections again</Trans></button>}
      {onBack&&<button type="button" className="tsugi-read-action" disabled={busy||loading} onClick={onBack}><Trans>Back</Trans></button>}
      </>}
    </div>
  </section>;
}
