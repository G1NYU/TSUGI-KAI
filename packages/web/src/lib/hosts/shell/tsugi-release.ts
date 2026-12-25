import { kaiEdition } from '../../edition';
import { appBridge,ask } from './bridge';

export type TsugiRelease={
  latestTag:string; latestCommit:string; currentCommit:string|null; currentVersion?:string;
  status:'same-build'|'different-build'|'unknown-build'|'newer-release';
  packageBytes:number; sha256:string; notes:string; canDownload?:boolean;
  packageName?:'Tsugi-windows-x64-setup.exe'|'Tsugi-windows-x64.zip'|'Tsugi-Kai-windows-x64-setup.exe'|'Tsugi-Kai-windows-x64.zip';
};

type TransferProgress={bytesDownloaded:number; totalBytes:number; speed:number};
type ReadyUpdate={tag:string; sha256:string};
type UpdateFailure='update-release-changed'|'update-busy'|'update-not-ready'|'update-shutdown-blocked'|'update-setup-unavailable'|'update-integrity'|'update-storage'|'update-rate-limit'|'update-network';

export type TsugiUpdate =
  | { phase:'idle' }
  | ({ phase:'downloading'|'verifying-hash' } & TransferProgress)
  | ({ phase:'ready-to-restart'; retryError?:UpdateFailure } & ReadyUpdate)
  | { phase:'installing' }
  | { phase:'error'; error:UpdateFailure };

const TAG=/^v(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/;
const SHA=/^[a-f\d]{40}$/;
const DIGEST=/^[a-f\d]{64}$/;
const AUTO_CHECK='tsugi-update-auto-check-v1';
const RELEASE_FIELDS=new Set(['latestTag','latestCommit','currentCommit','status','packageBytes','sha256','notes','currentVersion','canDownload','packageName']);
const UPDATE_ERRORS=new Set<UpdateFailure>(['update-busy','update-not-ready','update-shutdown-blocked','update-setup-unavailable','update-integrity','update-storage','update-rate-limit','update-network']);
export const TSUGI_RELEASES=kaiEdition?'https://github.com/G1NYU/TSUGI-KAI/releases':'https://github.com/G1NYU/TSUGI/releases';
const SETUP_PACKAGE=kaiEdition?'Tsugi-Kai-windows-x64-setup.exe':'Tsugi-windows-x64-setup.exe';
const PORTABLE_PACKAGE=kaiEdition?'Tsugi-Kai-windows-x64.zip':'Tsugi-windows-x64.zip';

export function parseTsugiRelease(value:unknown):TsugiRelease {
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('release-response');
  const row=value as Record<string,unknown>;
  if(Object.keys(row).some(key=>!RELEASE_FIELDS.has(key))||
    typeof row.latestTag!=='string'||!TAG.test(row.latestTag)||
    typeof row.latestCommit!=='string'||!SHA.test(row.latestCommit)||
    !(row.currentCommit===null||(typeof row.currentCommit==='string'&&SHA.test(row.currentCommit)))||
    (row.status!==(row.currentCommit===null?'unknown-build':row.currentCommit===row.latestCommit?'same-build':'different-build')&&!(row.status==='newer-release'&&row.currentCommit!==null&&row.currentCommit!==row.latestCommit))||
    typeof row.packageBytes!=='number'||!Number.isSafeInteger(row.packageBytes)||row.packageBytes<1||row.packageBytes>2*1024*1024*1024||
    typeof row.sha256!=='string'||!DIGEST.test(row.sha256)||typeof row.notes!=='string'||[...row.notes].length>12000||
    (row.currentVersion!==undefined&&(typeof row.currentVersion!=='string'||!TAG.test('v'+row.currentVersion)))||
    (row.canDownload!==undefined&&typeof row.canDownload!=='boolean')||
    (row.packageName!==undefined&&row.packageName!==PORTABLE_PACKAGE&&row.packageName!==SETUP_PACKAGE)||
    (row.canDownload===true&&(row.packageName!==SETUP_PACKAGE||row.status!=='newer-release')))throw Error('release-response');
  return row as TsugiRelease;
}

/** Release notes may link only to this edition's own GitHub repository. */
export function safeTsugiReleaseNotesLink(href:string){
  try{
    const url=new URL(href);
    const repository=new URL(TSUGI_RELEASES);
    const repoPrefix=repository.pathname.slice(0, -'releases'.length);
    if(url.origin===repository.origin&&!url.username&&!url.password&&url.pathname.startsWith(repoPrefix))return url.href;
  }catch{}
  return '';
}

export function tsugiReleasePage(release:TsugiRelease){
  if(!TAG.test(release.latestTag))throw Error('release-tag');
  return TSUGI_RELEASES+'/tag/'+release.latestTag;
}
export function supportsTsugiReleaseCheck(){return appBridge()?.platform==='windows'&&appBridge()?.tsugiReleaseCheck===true;}
export function supportsTsugiReleaseInstall(){return supportsTsugiReleaseCheck()&&appBridge()?.tsugiReleaseInstall===true;}
export function readTsugiInstalledBuild(){
  const bridge=appBridge();
  if(!supportsTsugiReleaseCheck()||!bridge)return {};
  const rawTag=bridge.tsugiInstalledVersion;
  const tag=typeof rawTag==='string'?(rawTag.startsWith('v')?rawTag:'v'+rawTag):'';
  const commit=bridge.tsugiInstalledCommit;
  return {version:TAG.test(tag)?tag.slice(1):undefined,commit:typeof commit==='string'&&SHA.test(commit)?commit:undefined};
}

export function readTsugiAutoCheck(){
  try{return localStorage.getItem(AUTO_CHECK)!=='off';}
  catch{return false;}
}
export function writeTsugiAutoCheck(enabled:boolean){
  localStorage.setItem(AUTO_CHECK,enabled?'on':'off');
}

let seq=0;
function requestId(){return 'tsugi-release-'+Date.now()+'-'+(++seq);}
let checkFlight:Promise<TsugiRelease>|null=null;
let lastRelease:TsugiRelease|null=null;
const releaseListeners=new Set<()=>void>();
export const getTsugiReleaseSnapshot=()=>lastRelease;
export function subscribeTsugiRelease(listener:()=>void){
  releaseListeners.add(listener);
  return ()=>{releaseListeners.delete(listener);};
}

export async function checkTsugiRelease():Promise<TsugiRelease>{
  if(!supportsTsugiReleaseCheck())throw Error('unsupported');
  if(checkFlight)return checkFlight;
  const request=requestId();
  checkFlight=ask({type:'tsugi-release-check',request},'tsugi-release-result',{timeoutMs:75000,matches:message=>message.request===request})
    .then(reply=>{
      if(reply.error==='release-rate-limit'||reply.error==='GitHub is limiting update checks. Try again later.')throw Error('release-rate-limit');
      if(reply.error||!reply.data)throw Error('release-unavailable');
      const release=parseTsugiRelease(reply.data);
      if((update.phase==='ready-to-restart'&&!matchesUpdate(release,update))||(update.phase==='error'&&update.error==='update-release-changed'))setUpdate({phase:'idle'});
      lastRelease=release;
      releaseListeners.forEach(listener=>listener());
      return release;
    })
    .finally(()=>{checkFlight=null;});
  return checkFlight;
}

let update:TsugiUpdate={phase:'idle'};
const updateListeners=new Set<()=>void>();
export const getTsugiUpdateSnapshot=()=>update;
export function subscribeTsugiUpdate(listener:()=>void){
  updateListeners.add(listener);
  return ()=>{updateListeners.delete(listener);};
}
function setUpdate(next:TsugiUpdate){
  update=next;
  updateListeners.forEach(listener=>listener());
}
function matchesUpdate(release:TsugiRelease|null,proof:ReadyUpdate){
  return release?.canDownload===true&&proof.tag===release.latestTag&&proof.sha256===release.sha256;
}
function failure(value:unknown):UpdateFailure{
  return typeof value==='string'&&UPDATE_ERRORS.has(value as UpdateFailure)?value as UpdateFailure:'update-network';
}

export async function downloadTsugiUpdate(){
  const release=lastRelease, bridge=appBridge();
  if(!bridge||!supportsTsugiReleaseInstall()||!release?.canDownload||(update.phase!=='idle'&&update.phase!=='error'))return;
  const request=requestId(), totalBytes=release.packageBytes;
  setUpdate({phase:'downloading',bytesDownloaded:0,totalBytes,speed:0});
  const stop=bridge.subscribe(event=>{
    if(event.type!=='tsugi-update-progress'||event.request!==request||event.totalBytes!==totalBytes)return;
    const {bytesDownloaded,speed,phase}=event;
    if(!Number.isSafeInteger(bytesDownloaded)||bytesDownloaded<0||bytesDownloaded>totalBytes||!Number.isFinite(speed)||speed<0)return;
    if(phase==='verifying-hash'&&bytesDownloaded===totalBytes)setUpdate({phase,bytesDownloaded,totalBytes,speed:0});
    if(phase==='downloading'&&update.phase==='downloading')setUpdate({phase,bytesDownloaded,totalBytes,speed});
  });
  try {
    const reply=await ask({type:'tsugi-update-download',request},'tsugi-update-result',{timeoutMs:45*60*1000,matches:message=>message.request===request});
    if(reply.error){setUpdate({phase:'error',error:failure(reply.error)});return;}
    const proof=reply.data;
    if(proof&&typeof proof==='object'&&'stage' in proof&&proof.stage==='ready-to-restart'&&'tag' in proof&&
      typeof proof.tag==='string'&&TAG.test(proof.tag)&&proof.tag!==release.latestTag){
      setUpdate({phase:'error',error:'update-release-changed'});return;
    }
    const verified=proof&&typeof proof==='object'&&'stage' in proof&&proof.stage==='ready-to-restart'&&
      'tag' in proof&&proof.tag===release.latestTag&&'sha256' in proof&&proof.sha256===release.sha256&&matchesUpdate(lastRelease,{tag:release.latestTag,sha256:release.sha256});
    if(!verified){setUpdate({phase:'error',error:'update-integrity'});return;}
    setUpdate({phase:'ready-to-restart',tag:release.latestTag,sha256:release.sha256});
    await installTsugiUpdate();
  } catch {
    setUpdate({phase:'error',error:'update-network'});
  } finally {stop();}
}

export async function installTsugiUpdate(){
  if(!supportsTsugiReleaseInstall()||update.phase!=='ready-to-restart'||!matchesUpdate(lastRelease,update))return;
  const {tag,sha256}=update;
  const request=requestId();
  setUpdate({phase:'installing'});
  try {
    const reply=await ask({type:'tsugi-update-install',request},'tsugi-update-result',{timeoutMs:60000,matches:message=>message.request===request});
    if(reply.error){
      const error=failure(reply.error);
      if(error==='update-shutdown-blocked'||error==='update-setup-unavailable'||error==='update-busy'){
        setUpdate({phase:'ready-to-restart',tag,sha256,retryError:error});return;
      }
      setUpdate({phase:'error',error});return;
    }
    const result=reply.data;
    if(!result||typeof result!=='object'||!('stage' in result)||result.stage!=='installing')setUpdate({phase:'error',error:'update-not-ready'});
  } catch {setUpdate({phase:'error',error:'update-setup-unavailable'});}
}
