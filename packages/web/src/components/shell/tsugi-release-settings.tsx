import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { FiX } from 'react-icons/fi';
import ReactMarkdown from 'react-markdown';
import { WatchIcon } from '@/components/shell/watch-icons';
import { useDesktopArea } from '@/lib/desktop-area';
import {
  checkTsugiRelease,downloadTsugiUpdate,getTsugiReleaseSnapshot,getTsugiUpdateSnapshot,installTsugiUpdate,
  readTsugiAutoCheck,readTsugiInstalledBuild,subscribeTsugiRelease,subscribeTsugiUpdate,supportsTsugiReleaseCheck,supportsTsugiReleaseInstall,
  tsugiReleasePage,TSUGI_RELEASES,type TsugiUpdate,writeTsugiAutoCheck,
} from '@/lib/hosts/shell/tsugi-release';
import './tsugi-release-settings.css';
import { StagedProgressBar } from './staged-progress';

function useLatestRelease() {
  return React.useSyncExternalStore(subscribeTsugiRelease,getTsugiReleaseSnapshot,getTsugiReleaseSnapshot);
}

export function TsugiReleaseShortcut({className='',disabled=false}:{className?:string;disabled?:boolean}){
  const area=useDesktopArea(), release=useLatestRelease(), updateId=React.useId();
  if(!supportsTsugiReleaseCheck()||!area?.openUpdates)return null;
  const available=release?.status==='newer-release';
  const latestTag=release?.latestTag??'';
  const label=t`Tsugi updates`;
  const update=available?t`Update available: ${latestTag}`:undefined;
  return <button type="button" className={'tsugi-release-shortcut '+className} data-ui="tsugi-release-shortcut" data-release-available={available||undefined} aria-label={label} aria-describedby={available?updateId:undefined} title={update??label} disabled={disabled} onClick={area.openUpdates}>
    <i className="tsugi-release-shortcut-icon" aria-hidden="true"><WatchIcon name="Update"/></i>
    <span><Trans>Updates</Trans></span>
    {available&&<span id={updateId} hidden>{update}</span>}
  </button>;
}

const mib=(bytes:number)=>new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(bytes/1048576);
function safeNotesLink(href:string){
  try {
    const url=new URL(href);
    if(url.origin==='https://github.com'&&!url.username&&!url.password&&url.pathname.startsWith('/G1NYU/TSUGI/'))return url.href;
  } catch{}
  return '';
}
function updateError(error:string){
  switch(error){
    case 'update-release-changed':return t`The release changed while downloading. Close this window and check for updates again.`;
    case 'update-integrity':return t`The download didn’t pass verification. Download it again.`;
    case 'update-storage':return t`The update couldn’t be saved. Check free disk space and try again.`;
    case 'update-shutdown-blocked':return t`TSUGI couldn’t close safely. Close the player or reader, or pause active downloads, then try again.`;
    case 'update-setup-unavailable':return t`The installer couldn’t start. Try again or open the release on GitHub.`;
    case 'update-not-ready':return t`The installer is no longer ready. Download the update again.`;
    case 'update-busy':return t`An update is already in progress. Try again in a moment.`;
    case 'update-rate-limit':return t`GitHub has limited update requests. Try again in a few minutes.`;
    default:return t`The update couldn’t finish. Check your connection and try again.`;
  }
}
function updateTitle(update:TsugiUpdate){
  switch(update.phase){
    case 'downloading':return t`Downloading update`;
    case 'verifying-hash':return t`Verifying download`;
    case 'ready-to-restart':return t`Ready to install`;
    case 'installing':return t`Installing update`;
    case 'error':return t`Update couldn’t finish`;
    case 'idle':return t`Update`;
  }
}

function UpdateDialog({update,onClose}:{update:TsugiUpdate;onClose:()=>void}){
  const dialog=React.useRef<HTMLDialogElement>(null), title=React.useId();
  React.useEffect(()=>{
    const node=dialog.current;
    if(node&&!node.open)node.showModal();
  },[]);
  const progress=update.phase==='downloading'||update.phase==='verifying-hash'?update:null;
  const ready=update.phase==='ready-to-restart'?update:null;
  const downloaded=progress?mib(progress.bytesDownloaded):'';
  const total=progress?mib(progress.totalBytes):'';
  const speed=progress?mib(progress.speed):'';
  const verifiedTag=ready?.tag??'';
  const label=updateTitle(update);
  const stages=[{id:'download',label:t`Download`},{id:'verify',label:t({id:'Verify',message:'Verify'})},{id:'install',label:t`Install`}];
  return <dialog ref={dialog} className="tsugi-update-dialog" data-ui="tsugi-update-dialog" aria-labelledby={title}
    onCancel={event=>{event.preventDefault();event.stopPropagation();onClose();}}>
    <header>
      <h3 id={title} aria-live="polite">{label}</h3>
      <button type="button" className="tsugi-update-close" data-focus="own" aria-label={t`Close update progress`} onClick={onClose}><FiX aria-hidden/></button>
    </header>
    {progress&&<>
      {progress.phase==='downloading'?<p><Trans>You can close this window. TSUGI will restart automatically when the update is ready and it’s safe to close.</Trans></p>:<p><Trans>Checking the installer against the published SHA-256 checksum.</Trans></p>}
      <StagedProgressBar stages={stages} current={progress.phase==='downloading'?0:1} label={label}
        value={progress.phase==='downloading'?progress.bytesDownloaded:undefined} max={progress.totalBytes}
        valueText={progress.phase==='downloading'?t`${downloaded} of ${total} MiB`:label}/>
      <div className="tsugi-update-transfer" aria-hidden="true">
        <span><Trans>{downloaded} of {total} MiB</Trans></span>
        {progress.phase==='downloading'&&progress.speed>0&&<span><Trans>{speed} MiB/s</Trans></span>}
      </div>
    </>}
    {ready&&<>
      <StagedProgressBar stages={stages} current={2} label={label} state={ready.retryError?'error':'queued'}/>
      <p className="tsugi-release-verified"><Trans>{verifiedTag} · SHA-256 verified</Trans></p>
      <p><Trans>TSUGI will close to run Windows Setup.</Trans></p>
      {ready.retryError&&<p role="alert">{updateError(ready.retryError)}</p>}
    </>}
    {update.phase==='installing'&&<><StagedProgressBar stages={stages} current={2} label={label}/><p role="status"><Trans>Preparing to close TSUGI safely.</Trans></p></>}
    {update.phase==='error'&&<p role="alert">{updateError(update.error)}</p>}
    {(ready?.retryError||(update.phase==='error'&&update.error!=='update-release-changed'))&&<footer>
      {ready?<button type="button" className="tsugi-read-action tsugi-update-primary" data-focus="own" onClick={()=>void installTsugiUpdate()}><Trans>Retry installation</Trans></button>:
        <button type="button" className="tsugi-read-action tsugi-update-primary" data-focus="own" onClick={()=>void downloadTsugiUpdate()}><Trans>Retry download</Trans></button>}
    </footer>}
  </dialog>;
}

export function TsugiReleaseSettings(){
  const release=useLatestRelease();
  const update=React.useSyncExternalStore(subscribeTsugiUpdate,getTsugiUpdateSnapshot,getTsugiUpdateSnapshot);
  const [busy,setBusy]=React.useState(false),[error,setError]=React.useState<'unavailable'|'rate-limit'|null>(null),[popup,setPopup]=React.useState(false);
  const [automatic,setAutomatic]=React.useState(readTsugiAutoCheck),[preferenceError,setPreferenceError]=React.useState(false);
  const launcher=React.useRef<HTMLButtonElement>(null);
  const installNote=React.useId();
  if(!supportsTsugiReleaseCheck())return null;
  const offered=release?.status==='newer-release';
  const latestTag=release?.latestTag??'';
  const packageSize=release?mib(release.packageBytes):'';
  const downloadable=offered&&release.canDownload===true&&supportsTsugiReleaseInstall();
  const active=update.phase!=='idle';
  const updating=update.phase==='downloading'||update.phase==='verifying-hash'||update.phase==='installing';
  const installed=readTsugiInstalledBuild();
  const version=installed.version??release?.currentVersion??(release?.status==='same-build'?release.latestTag.slice(1):null);
  const installedCommit=installed.commit??release?.currentCommit;
  const currentLabel=version?'v'+version:null;
  const title=busy?t`Checking for updates…`:error?t`Couldn’t check for updates`:offered?t`Update available`:
    release?.status==='same-build'?t`You’re up to date.`:release?t`Check this build on GitHub`:t`Check for a newer version`;
  function closePopup(){
    setPopup(false);
    window.requestAnimationFrame(()=>launcher.current?.focus({preventScroll:true}));
  }

  return <section className="tsugi-app-general" data-ui="tsugi-release-settings" aria-label={t`Tsugi updates`}>
    <h3><Trans>Updates</Trans></h3>
    <div className="tsugi-release-result">
      <div role={error?'alert':'status'} aria-atomic="true">
        <strong>{title}</strong>
        {error?<p>{error==='rate-limit'?<Trans>GitHub is limiting update checks. Try again later.</Trans>:<Trans>Check your connection and try again.</Trans>}</p>:
          offered?<p>{latestTag} · <Trans>{packageSize} MiB</Trans></p>:
          release&&release.status!=='same-build'?<p><Trans>Latest stable: {latestTag}. Automatic installation isn’t available for this build.</Trans></p>:null}
      </div>
      {currentLabel&&<p className="tsugi-release-version"><Trans>Installed {currentLabel}</Trans></p>}
    </div>
    <div className="tsugi-release-actions">
      {downloadable&&<button ref={launcher} type="button" className="tsugi-read-action tsugi-update-primary" disabled={busy} aria-describedby={active?undefined:installNote} onClick={()=>{
        setPopup(true);
        if(!active)void downloadTsugiUpdate();
      }}>{active?(update.phase==='ready-to-restart'?<Trans>View downloaded update</Trans>:<Trans>View update progress</Trans>):<Trans>Download and install</Trans>}</button>}
      <button type="button" className="tsugi-read-action" disabled={busy||updating} onClick={()=>{
        setBusy(true);setError(null);
        void checkTsugiRelease().catch((reason:unknown)=>setError(
          reason instanceof Error&&reason.message==='release-rate-limit'?'rate-limit':'unavailable',
        )).finally(()=>setBusy(false));
      }}><Trans>Check for updates</Trans></button>
      {release&&<a href={tsugiReleasePage(release)} target="_blank" rel="noopener noreferrer" className="tsugi-release-link"><Trans>View release on GitHub</Trans></a>}
      {!release&&<a href={TSUGI_RELEASES} target="_blank" rel="noopener noreferrer" className="tsugi-release-link"><Trans>Browse GitHub releases</Trans></a>}
    </div>
    {downloadable&&!active&&<p id={installNote}><Trans>TSUGI will close to install the verified update, then reopen automatically.</Trans></p>}
    {popup&&<UpdateDialog update={update} onClose={closePopup}/>}
    <label className="tsugi-reader-setting-toggle">
      <span><strong><Trans>Check for updates at startup</Trans></strong><small><Trans>Checks in the background. Nothing installs without your approval.</Trans></small></span>
      <input className="tsugi-settings-switch" type="checkbox" checked={automatic} onChange={event=>{
        setPreferenceError(false);
        try{writeTsugiAutoCheck(event.currentTarget.checked);setAutomatic(event.currentTarget.checked);}
        catch{setPreferenceError(true);}
      }}/>
    </label>
    {preferenceError&&<p role="alert"><Trans>Couldn’t save your update preference.</Trans></p>}
    {release&&<>
      <details className="tsugi-release-disclosure">
        <summary><Trans>Release notes</Trans></summary>
        <div className="tsugi-release-notes">
          {release.notes?<ReactMarkdown skipHtml disallowedElements={['img']} urlTransform={safeNotesLink}
            components={{a:({href,children})=>href?<a href={href} target="_blank" rel="noopener noreferrer">{children}</a>:<>{children}</>}}>
            {release.notes}
          </ReactMarkdown>:<p><Trans>No release notes provided.</Trans></p>}
        </div>
      </details>
    </>}
    {(currentLabel||installedCommit||release)&&<details className="tsugi-release-disclosure">
      <summary><Trans>Build details</Trans></summary>
      <dl className="tsugi-release-metadata">
        <dt><Trans>Installed version</Trans></dt><dd>{currentLabel??t`Unknown`}</dd>
        <dt><Trans>Installed build</Trans></dt><dd><code>{installedCommit??t`Unknown`}</code></dd>
        {release&&<>
          <dt><Trans>Latest stable build</Trans></dt><dd><code>{release.latestCommit}</code></dd>
          <dt><Trans>Published SHA-256</Trans></dt><dd><code>{release.sha256}</code></dd>
        </>}
      </dl>
    </details>}
  </section>;
}
