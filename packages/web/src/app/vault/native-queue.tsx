import { GlassFolderDeck, type GlassFolderGroup } from '@/components/shell/glass-folder';
import { kaiEdition } from '@/lib/edition';
import { TaskProgress } from '@/components/shell/staged-progress';
import { motion } from 'motion/react';
import { useAnimatedList } from '@/components/animated-list';
import { MorphingText } from '@/components/morphing-text';
import { DynamicActionLabel } from '@/components/dynamic-action-label';
import { ActionMorph } from '@/components/action-morph';
import { WatchIcon } from '@/components/shell/watch-icons';
import emptyFileRoom from '@/assets/design/resume/vault-empty-file-room.webp';
import vaultGradient from '@/assets/design/resume/vault-gradient.webp';
import { CardContextMenu } from '@/components/media/card-context-menu';
import { discordShareActions } from '@/components/media/discord-share';
import { FaDiscord } from 'react-icons/fa';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Plural, Trans } from '@lingui/react/macro';
import { plural, t } from '@lingui/core/macro';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { appBridge, ask } from '@/lib/hosts/shell/bridge';
import { TsugiRail } from '@/components/shell/tsugi-rail';
import { shellDownloads } from '@/lib/hosts/shell/downloads';
import type { HostJob } from '@/lib/downloads/types';
import { vaultJob, youtubeVaultJob, youtubeVaultTrackJob, detectVaultSource, vaultBatch } from './native-job';
import { isVaultPlaylistOnly, vaultPlaylistLink, type VaultPlaylistTrack } from './youtube-playlist';
import { VaultYouTubePlaylistPreview } from './youtube-playlist-preview';
import { vaultClipboardLinks } from './clipboard-links';
import { settings, useSetting } from '@/lib/settings';
import { BrushBook, BrushDisc, BrushFolder, BrushPause, BrushPlay, BrushDownload, BrushRefresh, BrushTrash, BrushSliders, BrushList, BrushCheck, BrushPlug, BrushPlus, BrushSearch, BrushFile, TsugiIcon } from '@/components/tsugi-icons';
import { TorBoxPanel } from './torbox-panel';
import { nativeTorBox, supportsNativeTorBox } from './native-torbox';
import { vaultTransferRate, vaultEta, reconcileVaultRows, type VaultQueueCompletion, type VaultQueueRow as Row } from './queue-model';
import { importBook, listBooks, type BookEntry } from '@/app/read/book-library';
import { useDesktopArea } from '@/lib/desktop-area';
import { readCompletedVaultFile } from './completed-file';
import { isVaultVideo, vaultTarget } from './transfer';
import { vaultVideoResume } from './local-video-progress';
import { VaultAudioImportReview, type AudioImportReview } from './audio-import-review';
import { listVaultAudio, prepareVaultAudio, commitVaultAudio, vaultAudioImportPlan, vaultAudioType, VAULT_AUDIO_CHANGED, type VaultAudioEntry } from '@/lib/music/vault-audio';
import { VaultBookImportReview, type BookImportReview } from './book-import-review';
import { YouTubeDownloadSessionDialog } from './youtube-download-session';

type Filter = 'all'|'active'|'queued'|'done';
const ARCHIVE_COLLAPSE_COUNT = 50;
const ARCHIVE_PAGE_SIZE = 30;
type BookImportResult = 'imported'|'existing'|'failed';
const bookFile = (name: string) => /\.(pdf|epub)$/i.test(name);
const comicFile = (name: string) => /\.cbz$/i.test(name);
const readingFile = (name: string) => bookFile(name) || comicFile(name);
const matchingBooks = (books: BookEntry[], name: string) => books.filter(book => book.name.toLowerCase() === name.toLowerCase());
const newId = () => ['vault',Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')].join('-');
const youtubeAccessIssue = (row: Row) => row.vault_direct === false && row.state === 'failed' &&
  /^(?:YouTube (?:requires verification|still requires verification)|This YouTube track requires (?:age verification|sign-in)|Could not read the Firefox YouTube session|Vault YouTube session changed)\b/u.test(row.error || '');

function VaultEmptyIcon({empty}:{empty:boolean}) {
  const [unavailable,setUnavailable]=useState(false);
  return empty&&!unavailable
    ? <img className="kura-empty-art" data-ui="vault-empty-art" src={kaiEdition?vaultGradient:emptyFileRoom} alt=""
        width={80} height={80} decoding="async" onError={()=>setUnavailable(true)}/>
    : <div className="kura-empty-icon"><BrushFolder aria-hidden/></div>;
}

function DiscardTransferDialog({row,onClose,onConfirm}:{row:Row;onClose:()=>void;onConfirm:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const node=dialog.current;
    if(node&&!node.open)node.showModal();
    return ()=>{if(node?.open)node.close();};
  },[]);
  return <dialog ref={dialog} className="tsugi-global-settings kura-import-review" aria-label={t`Discard download`} onCancel={event=>{event.preventDefault();onClose();}}>
    <header><div><h2><Trans>Discard download?</Trans></h2><p className="break-words">{row.vault_title}</p></div></header>
    {row.state==='done'?<p role="status"><Trans>This download has completed. Close this dialog to keep the file.</Trans></p>:<p className="kura-import-description"><Trans>This removes the transfer and deletes any files it has written. Pause instead if you want to resume later. This cannot be undone.</Trans></p>}
    <div className="flex flex-wrap gap-3">
      <button type="button" className="tsugi-read-action" onClick={onClose}><Trans>Keep download</Trans></button>
      <button type="button" className="tsugi-read-action" disabled={row.state==='done'} onClick={onConfirm}><Trans>Discard files</Trans></button>
    </div>
  </dialog>;
}
function ClearCompletedDialog({count,onClose,onConfirm}:{count:number;onClose:()=>void;onConfirm:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const node=dialog.current;
    if(node&&!node.open)node.showModal();
    return ()=>{if(node?.open)node.close();};
  },[]);
  return <dialog ref={dialog} className="tsugi-global-settings kura-import-review" aria-labelledby="kura-clear-completed-title"
    onCancel={event=>{event.preventDefault();onClose();}}>
    <header><div><h2 id="kura-clear-completed-title"><Trans>Clear completed downloads?</Trans></h2></div></header>
    <p className="kura-import-description">
      <Plural value={count} one="Remove # completed entry from this list." other="Remove # completed entries from this list."/>
      {' '}<Trans>Your downloaded files will stay on this PC.</Trans>
    </p>
    <div className="flex flex-wrap gap-3">
      <button type="button" className="tsugi-read-action" onClick={onClose}><Trans>Keep entries</Trans></button>
      <button type="button" className="tsugi-read-action" onClick={onConfirm}><Trans>Remove entries</Trans></button>
    </div>
  </dialog>;
}
const retryTransfer = (id: string, review?: string) => {
  const request = newId();
  return ask({type:'vault-retry',request,id,review},'vault-retry-result',{matches:answer=>answer.request===request,timeoutMs:8000});
};

type RetryResult = Awaited<ReturnType<typeof retryTransfer>>;

function retryProblem(outcome: RetryResult['outcome']) {
  switch (outcome) {
    case 'missing-destination': return t`The original download folder is unavailable. Reconnect or restore that folder, then review again. Changing the folder for new downloads will not move this transfer.`;
    case 'unsafe-destination': return t`TSUGI cannot safely use the original folder. Restore access to it, then review again.`;
    case 'existing-file': return t`A file already exists at the original destination. TSUGI will not overwrite it. Move the file yourself before reviewing again.`;
    case 'unverified-partial': return t`The partial file could not be verified and was left untouched. If you want to start over, explicitly discard the transfer before adding it again.`;
    case 'changed': return t`This transfer or its files changed. Close this review and check the queue again.`;
    default: return t`The queue could not confirm this transfer. Refresh the queue before retrying.`;
  }
}

function RetryTransferDialog({row,onClose,onQueued}:{row:Row;onClose:()=>void;onQueued:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [result,setResult]=useState<RetryResult|null>(null);
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState('');
  useEffect(()=>{
    const node=dialog.current;
    if(node&&!node.open)node.showModal();
    let live=true;
    void retryTransfer(row.id).then(answer=>{if(live)setResult(answer);}).catch(()=>{
      if(live)setProblem(retryProblem('unavailable'));
    });
    return ()=>{live=false;if(node?.open)node.close();};
  },[row.id]);
  const originalFolder = result?.destination;
  const keptBytes = new Intl.NumberFormat(undefined,{notation:'compact'}).format(result?.bytes??0);
  const canRetry = !!result?.review && (result.outcome==='resume'||result.outcome==='fresh') && !problem && !busy;
  async function confirm(){
    if(!canRetry || !result?.review)return;
    setBusy(true);
    try {
      const answer=await retryTransfer(row.id,result.review);
      if(answer.outcome==='queued'){onQueued();return;}
      setProblem(retryProblem(answer.outcome));
    } catch {setProblem(retryProblem('unavailable'));}
    setBusy(false);
  }
  return <dialog ref={dialog} className="tsugi-global-settings kura-import-review" aria-label={t`Review download retry`}
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <header><div><h2><Trans>Review download retry</Trans></h2><p className="break-words">{row.vault_title}</p></div></header>
    {originalFolder&&<p className="kura-import-description break-words"><Trans>Original folder: {originalFolder}</Trans></p>}
    {problem?<p role="alert">{problem}</p>:!result?<p role="status"><Trans>Checking the original folder and partial file…</Trans></p>
      :result.outcome==='resume'?<p className="kura-import-description"><Trans>Continue from {keptBytes} bytes using the verified checkpoint. If the server file changed, TSUGI will stop rather than replace the partial file.</Trans></p>
      :result.outcome==='fresh'?<p className="kura-import-description"><Trans>No partial file was found. This will start the download from the beginning in its original folder.</Trans></p>
      :<p role="alert">{retryProblem(result.outcome)}</p>}
    <div className="flex flex-wrap gap-3">
      <button type="button" className="tsugi-read-action" onClick={onClose} disabled={busy}><Trans>Close</Trans></button>
      {canRetry||busy?<button type="button" className="tsugi-read-action" onClick={()=>void confirm()} disabled={!canRetry}>
        {busy?<Trans>Adding to queue…</Trans>:result?.outcome==='resume'?<Trans>Queue resume</Trans>:<Trans>Queue retry</Trans>}</button>:null}
    </div>
  </dialog>;
}

function status(row: Row) {
  switch(row.state) {
    case 'queued': return t`Queued`;
    case 'downloading': return t`Downloading`;
    case 'paused': return t`Paused`;
    case 'failed': return t`Failed`;
    case 'done': return t`Complete`;
  }
}

function VaultCompletionCheck({completion,claim}:{completion?:VaultQueueCompletion;claim:(completion:VaultQueueCompletion)=>boolean}){
  const path=useRef<SVGPathElement>(null);
  const draw=useRef<{node:SVGPathElement;completion:VaultQueueCompletion;animation:Animation}>(null);
  useLayoutEffect(()=>{
    const node=path.current;
    if(!completion||!node?.animate)return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const duration=240;
    const elapsed=performance.now()-completion.observedAt;
    const previous=draw.current;
    let animation:Animation;
    if(previous?.node===node&&previous.completion===completion){
      // StrictMode replays the effect on the same path. Keep its real draw.
      animation=previous.animation;
    }else{
      previous?.animation.cancel();
      if(elapsed>=duration||!claim(completion)||reduced.matches)return;
      animation=node.animate([{strokeDashoffset:'1'},{strokeDashoffset:'0'}],{duration,easing:'ease-out'});
      animation.currentTime=Math.max(0,elapsed);
      draw.current={node,completion,animation};
    }
    const stopWhenReduced=()=>{if(reduced.matches)animation.cancel();};
    stopWhenReduced();
    const stopListening=()=>reduced.removeEventListener('change',stopWhenReduced);
    reduced.addEventListener('change',stopWhenReduced);
    animation.addEventListener('finish',stopListening,{once:true});
    animation.addEventListener('cancel',stopListening,{once:true});
    return ()=>{
      stopListening();
      animation.removeEventListener('finish',stopListening);
      animation.removeEventListener('cancel',stopListening);
      // A real unmount detaches the path by the end of the synchronous commit.
      queueMicrotask(()=>{if(!node.isConnected)animation.cancel();});
    };
  },[completion,claim]);
  return <svg className="kura-completion-check" viewBox="0 0 16 16" aria-hidden="true">
    <path ref={path} d="M3.3 8.3 6.3 11.3 12.8 4.8" pathLength="1" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1" strokeDashoffset="0"/>
  </svg>;
}

export function NativeVaultQueue({track=null,captureRef,transfersRef,navigationDisabled=false,onPlayVideo}:{track?:{id:string;title:string}|null;captureRef?:RefObject<HTMLElement|null>;transfersRef?:RefObject<HTMLElement|null>;navigationDisabled?:boolean;onPlayVideo?:(file:{id:string;name:string},trigger:HTMLButtonElement)=>void}) {
  const localCapture=useRef<HTMLElement|null>(null);
  const capturePanel=captureRef||localCapture;
  function focusCapture(){
    capturePanel.current?.scrollIntoView({block:'start'});
    const field=capturePanel.current?.querySelector<HTMLInputElement|HTMLTextAreaElement>('input:not([type="checkbox"]),textarea');
    (field||capturePanel.current)?.focus({preventScroll:true});
  }
  const actions=useDesktopArea();
  const activeImport=useRef<AbortController|null>(null);
  const [importing,setImporting]=useState('');
  useEffect(()=>()=>activeImport.current?.abort(),[]);
  const supported = appBridge()?.platform === 'windows';
  const youtubeAvailable = appBridge()?.youtubeMusic === true;
  const videoAvailable = supported && appBridge()?.vaultVideo === true;
  const playlistsAvailable = appBridge()?.vaultYouTubePlaylists === true;
  const [youtubeSessionOpen,setYoutubeSessionOpen] = useState(false);
  const [ready,setReady] = useState(false);
  const [persistenceError,setPersistenceError] = useState<'read'|'write'|undefined>();
  const [input,setInput] = useState(()=>{
    if(!track)return '';
    const url=new URL('https://www.youtube.com/watch');url.searchParams.set('v',track.id);return url.href;
  });
  const [trackTitle,setTrackTitle] = useState(track?.title || '');
  const mode = detectVaultSource(input);
  const playlist = vaultPlaylistLink(input);
  const playlistOnly = isVaultPlaylistOnly(input);
  const [previewId,setPreviewId] = useState('');
  const [intakeError,setIntakeError] = useState('');
  const [clipboardBusy,setClipboardBusy]=useState(false);
  const clipboardIntent=useRef(0);
  const [downloadSearch,setDownloadSearch]=useState('');
  const [openFolder,setOpenFolder]=useState<string|null>(null);
  const [folderTarget,setFolderTarget]=useState<string|null>(null);
  const queueHeading=useRef<HTMLElement|null>(null);
  const headingRef=transfersRef||queueHeading;
  const [archiveView,setArchiveView]=useState<{scope:string;open:boolean;page:number}|null>(null);
  const searchInput=useRef<HTMLInputElement>(null);
  const reviewTrigger=useRef<HTMLElement|null>(null);
  function restoreReviewFocus(){
    const trigger=reviewTrigger.current;
    reviewTrigger.current=null;
    requestAnimationFrame(()=>{
      if(trigger?.isConnected&&!trigger.matches(':disabled')&&trigger.getClientRects().length)trigger.focus({preventScroll:true});
      else searchInput.current?.focus({preventScroll:true});
    });
  }
  const [clearIds,setClearIds]=useState<string[]|null>(null);
  const transferSettings=useRef<HTMLDetailsElement>(null);
  useEffect(()=>()=>{clipboardIntent.current++;},[]);
  function closePlaylist() {
    setPreviewId('');
    capturePanel.current?.querySelector<HTMLInputElement>('input[type="url"]')?.focus({preventScroll:true});
  }
  const [rows,setRows] = useState<Row[]>([]);
  const drawnCompletions=useRef(new WeakSet<VaultQueueCompletion>());
  const claimCompletionDraw=useCallback((completion:VaultQueueCompletion)=>{
    if(drawnCompletions.current.has(completion))return false;
    drawnCompletions.current.add(completion);
    return true;
  },[]);
  const [discardId,setDiscardId]=useState<string|null>(null);
  const [retryRow,setRetryRow]=useState<Row|null>(null);
  const [prioritizing,setPrioritizing]=useState('');
  const [queueNotice,setQueueNotice]=useState('');
  const discardRow=rows.find(row=>row.id===discardId);
  const [bookEntries,setBookEntries] = useState<BookEntry[]>([]);
  const importedBookIds=useMemo(()=>new Set(bookEntries.flatMap(book=>book.vaultJobId?[book.vaultJobId]:[])),[bookEntries]);
  const bookLookup=useRef(0);
  const [bookImports,setBookImports] = useState<Record<string,BookImportResult>>({});
  const [bookReview,setBookReview] = useState<BookImportReview|null>(null);
  const bookWriting=useRef(false);
  const [savingBook,setSavingBook]=useState(false);
  const [anotherBookCopy,setAnotherBookCopy] = useState(false);
  const completedBookIds = rows.filter(row=>row.state==='done'&&bookFile(row.vault_title||'')).map(row=>row.id).sort().join(',');
  useEffect(()=>{
    if(!completedBookIds)return;
    let alive=true;const lookup=++bookLookup.current;
    void listBooks().then(books=>{if(alive&&lookup===bookLookup.current)setBookEntries(books);}).catch(()=>{/* Explicit review retries a failed library lookup before any write. */});
    return()=>{alive=false;};
  },[completedBookIds]);
  const [audioEntries,setAudioEntries]=useState<VaultAudioEntry[]>([]);
  const [audioImports,setAudioImports]=useState<Record<string,BookImportResult>>({});
  const [audioReview,setAudioReview]=useState<AudioImportReview|null>(null);
  const audioWriting=useRef(false);
  const savedAudioJobs=useMemo(()=>new Set(audioEntries.flatMap(entry=>entry.jobs)),[audioEntries]);
  const completedAudioIds=rows.filter(row=>row.state==='done'&&vaultAudioType(row.vault_title)).map(row=>row.id).sort().join(',');
  useEffect(()=>{
    if(!completedAudioIds)return;
    let alive=true,revision=0;
    const refresh=()=>{const request=++revision;void listVaultAudio().then(entries=>{if(alive&&request===revision)setAudioEntries(entries);}).catch(()=>{});};
    refresh();
    window.addEventListener(VAULT_AUDIO_CHANGED,refresh);
    return()=>{alive=false;window.removeEventListener(VAULT_AUDIO_CHANGED,refresh);};
  },[completedAudioIds]);
  const [folder,setFolder] = useState('');
  const [error,setError] = useState('');
  const [pending,setPending] = useState<string[]>([]);
  const [batch,setBatch] = useState(false);
  const [allowedVideoLink,setAllowedVideoLink]=useState('');
  let videoInput=false;
  if(videoAvailable&&!batch&&mode==='file'){
    try{videoInput=vaultTarget(input,true).extension==='mp4';}catch{/* Unrecognized inputs get the normal validation error on submit. */}
  }
  const videoAllowed=videoInput&&input===allowedVideoLink;
  const [filter,setFilter] = useState<Filter>('all');
  const [destination,setDestination]=useState<'local'|'torbox'>('local');
  const [torboxConnected,setTorboxConnected]=useState<boolean|null>(null);
  const [samples,setSamples]=useState<number[]>([]);
  const [kind,setKind]=useState<'all'|'audio'|'books'>('all');
  useEffect(()=>{let alive=true;if(supportsNativeTorBox())void nativeTorBox('status').then(result=>{if(alive)setTorboxConnected(result.connected);}).catch(()=>{});return()=>{alive=false;};},[]);
  const [showHelp,setShowHelp]=useState(()=>{try{return localStorage.getItem('tsugi.vault.intro')!=='seen';}catch{return true;}});
  function dismissHelp(){setShowHelp(false);try{localStorage.setItem('tsugi.vault.intro','seen');}catch{/* session only */}}
  const [concurrent,setConcurrent] = useSetting(settings.downloads.concurrent);
  const [rate,setRate] = useState<number|undefined>();
  const [engineAvailable,setEngineAvailable] = useState<boolean|undefined>();
  const [wifiOnly] = useSetting(settings.downloads.wifiOnly);
  const pendingCount=pending.length;
  useEffect(()=>{
    if(!supported)return;
    const stop = shellDownloads.subscribe(event=>{
      if(event.type==='state') {
        setPersistenceError(event.persistence_error);
        if(event.persistence_error!=='read'){
          const observedAt=performance.now();
          setRows(old=>reconcileVaultRows(old,event.jobs.filter(job=>job.id.startsWith('vault-') && typeof job.vault_title==='string'),observedAt));
        }
        setFolder(event.folder);setRate(event.vault_rate_mib);setEngineAvailable(event.aria2_available);setReady(true);
      } else if(event.id.startsWith('vault-')) setRows(old=>old.map(row=>row.id===event.id?{...row,bytes:event.bytes,total:event.total,speed:row.state==='downloading'?event.speed:0}:row));
    });
    shellDownloads.list();
    return stop;
  },[supported]);
  useEffect(()=>{
    if(!pending.length||persistenceError)return;
    const acknowledged=new Set(rows.map(row=>row.id));
    if(pending.every(id=>acknowledged.has(id))) {
      setPending([]);setInput('');setAllowedVideoLink('');setTrackTitle('');setPreviewId('');
    }
  },[rows,pending,persistenceError]);
  useEffect(()=>{
    if(!pending.length||persistenceError)return;
    const timer=window.setTimeout(()=>{setPending([]);setError(t`Not all downloads were acknowledged. Check the queue before retrying any missing links.`);shellDownloads.list();},8000);
    return ()=>window.clearTimeout(timer);
  },[pending,persistenceError]);
  function addJobs(jobs: HostJob[]) {
    setPending(jobs.map(job=>job.id));setFilter('all');shellDownloads.add(jobs);
  }
  function queuePlaylist(tracks: VaultPlaylistTrack[]) {
    if(!ready||persistenceError||pendingCount||batch||!previewId||!tracks.length||playlist?.id!==previewId)return;
    cancelClipboard();setIntakeError('');
    try {
      addJobs(tracks.map(track=>youtubeVaultTrackJob(track.id,newId(),track.title)));
      setKind('all');
    } catch { setPending([]);setIntakeError(t`The selected tracks couldn’t be queued.`); }
  }
  function enqueue() {
    if(!ready||persistenceError||pendingCount||!input.trim())return;
    cancelClipboard();setIntakeError('');
    if(videoInput&&!videoAllowed){setIntakeError(t`Confirm you have permission to save this MP4.`);return;}
    if(!batch&&playlistOnly) {
      if(!playlist) {setIntakeError(t`Use a regular YouTube playlist link. Mixes and Watch Later aren’t supported.`);return;}
      if(!playlistsAvailable) {setIntakeError(t`Update the desktop app to load YouTube playlists.`);return;}
      setPreviewId(playlist.id);
      return;
    }
    try {
      if(videoAllowed)setKind('all');
      addJobs(batch?vaultBatch(input,newId):[mode==='youtube'?youtubeVaultJob(input,newId(),trackTitle):vaultJob(input,newId(),videoAllowed)]);
    } catch { setPending([]);setIntakeError(batch?t`Use one supported HTTPS file or single YouTube video per line (up to 20). Load a playlist by itself. No downloads were added.`:mode==='youtube'?t`Use a valid YouTube video or playlist link.`:videoAvailable?t`Use a direct public HTTPS MP4, book, comic or audio file, or a supported YouTube link. Stream playlists and signed video links aren’t supported.`:t`This link isn’t supported in Vault. Use a YouTube link or a direct HTTPS book, comic or audio file.`); }
  }
  function cancelClipboard(){
    clipboardIntent.current++;
    setClipboardBusy(false);
  }
  function showIntake(openBatch=false){
    cancelClipboard();
    setDestination('local');setIntakeError('');
    if(openBatch){setBatch(true);setPreviewId('');}
    requestAnimationFrame(focusCapture);
  }
  async function pasteLinks(){
    if(!ready||persistenceError||pendingCount||clipboardBusy||navigationDisabled)return;
    const intent=++clipboardIntent.current;
    setClipboardBusy(true);setIntakeError('');setDestination('local');
    try {
      const clipboard=await navigator.clipboard.readText().catch(()=>{throw Error('clipboard-access');});
      if(intent!==clipboardIntent.current)return;
      const parsed=vaultClipboardLinks(clipboard,videoAvailable);
      setInput(parsed.input);setAllowedVideoLink('');setBatch(parsed.batch);setTrackTitle('');setPreviewId('');
    } catch (error) {
      if(intent!==clipboardIntent.current)return;
      setIntakeError(!navigator.clipboard||error instanceof Error&&error.message==='clipboard-access'
        ?t`Clipboard access is unavailable. Paste into the download field instead.`
        :t`Copy a supported download link or up to 20 links for a batch. No links were added.`);
    } finally {
      if(intent===clipboardIntent.current){setClipboardBusy(false);requestAnimationFrame(focusCapture);}
    }
  }
  function openTransferSettings(){
    const settingsPanel=transferSettings.current;
    if(!settingsPanel)return;
    settingsPanel.open=true;
    settingsPanel.scrollIntoView({block:'nearest'});
    settingsPanel.querySelector('summary')?.focus({preventScroll:true});
  }
  async function prioritize(row:Row) {
    if(prioritizing||persistenceError)return;
    const request=newId();
    setPrioritizing(row.id);
    setQueueNotice('');
    setError('');
    try {
      const answer=await ask({type:'vault-prioritize',request,id:row.id},'vault-prioritize-result',{matches:message=>message.request===request,timeoutMs:8000});
      if(answer.outcome==='prioritized')setQueueNotice(t`Moved to the front of the local Vault queue.`);
      else setError(answer.outcome==='changed'?t`Only waiting transfers can be moved. Check the queue again.`:t`TSUGI could not save the queue order.`);
    } catch {setError(t`TSUGI could not confirm the queue order. Refresh the queue before trying again.`);}
    finally {setPrioritizing('');}
  }
  async function openCompleted(row:Row,trigger:HTMLElement) {
    if(activeImport.current||row.state!=='done'||!row.vault_title)return;
    const controller=new AbortController();activeImport.current=controller;setImporting(row.id);setError('');
    try {
      if(bookFile(row.vault_title)){
        const books=await listBooks();controller.signal.throwIfAborted();bookLookup.current++;setBookEntries(books);
        if(books.some(book=>book.vaultJobId===row.id))setBookImports(old=>({...old,[row.id]:'existing'}));
        else{reviewTrigger.current=trigger;setAnotherBookCopy(false);setBookReview({id:row.id,name:row.vault_title,bytes:row.bytes,duplicates:matchingBooks(books,row.vault_title)});}
        return;
      }
      const file=await readCompletedVaultFile(row.id,row.vault_title,controller.signal);
      controller.signal.throwIfAborted();
      actions?.openLocalAudio?.(file);
    }catch{if(!controller.signal.aborted){
      if(bookFile(row.vault_title))setBookImports(old=>({...old,[row.id]:'failed'}));
      else setError(t`Could not import the completed file. It may have been moved, removed or exceeded 128 MiB.`);
    }}
    finally{activeImport.current=null;setImporting('');}
  }
  async function reviewAudioImport(row:Row,trigger:HTMLElement){
    if(activeImport.current||row.state!=='done'||!row.vault_title||!vaultAudioType(row.vault_title))return;
    const controller=new AbortController();activeImport.current=controller;setImporting(row.id);setError('');
    try{
      const file=await readCompletedVaultFile(row.id,row.vault_title,controller.signal);
      if(file.size!==row.bytes)throw Error('vault-audio-size-changed');
      const prepared=await prepareVaultAudio(file,controller.signal);
      const entries=await listVaultAudio();controller.signal.throwIfAborted();
      setAudioEntries(entries);
      const plan=vaultAudioImportPlan(entries,row.id,{id:prepared.id,size:prepared.file.size});
      if(plan.kind==='existing'){setAudioImports(old=>({...old,[row.id]:'existing'}));return;}
      reviewTrigger.current=trigger;setAudioReview({jobId:row.id,name:row.vault_title,bytes:row.bytes,prepared,duplicate:plan.entry});
    }catch{if(!controller.signal.aborted)setAudioImports(old=>({...old,[row.id]:'failed'}));}
    finally{activeImport.current=null;setImporting('');}
  }
  async function confirmAudioImport(){
    if(activeImport.current||!audioReview)return;
    const review=audioReview,row=rows.find(item=>item.id===review.jobId);
    if(!row||row.state!=='done'||row.vault_title!==review.name||row.bytes!==review.bytes){
      setAudioImports(old=>({...old,[review.jobId]:'failed'}));setAudioReview(null);restoreReviewFocus();return;
    }
    const controller=new AbortController();activeImport.current=controller;setImporting(row.id);audioWriting.current=true;
    try{
      const {entry,kind}=await commitVaultAudio(row.id,review.prepared,controller.signal,review.duplicate?'duplicate':'new');
      controller.signal.throwIfAborted();
      setAudioEntries(old=>[...old.filter(item=>item.id!==entry.id),entry]);
      setAudioImports(old=>({...old,[row.id]:kind==='new'?'imported':'existing'}));
    }catch{if(!controller.signal.aborted)setAudioImports(old=>({...old,[row.id]:'failed'}));}
    finally{audioWriting.current=false;activeImport.current=null;setImporting('');setAudioReview(null);restoreReviewFocus();}
  }
  async function confirmBookImport() {
    if(activeImport.current||!bookReview||bookReview.duplicates.length>0&&!anotherBookCopy)return;
    const review=bookReview,row=rows.find(row=>row.id===review.id);
    if(!row||row.state!=='done'||row.vault_title!==review.name||row.bytes!==review.bytes){
      setBookImports(old=>({...old,[review.id]:'failed'}));setBookReview(null);restoreReviewFocus();return;
    }
    const controller=new AbortController();activeImport.current=controller;setImporting(row.id);
    try{
      const books=await listBooks();controller.signal.throwIfAborted();bookLookup.current++;setBookEntries(books);
      if(books.some(book=>book.vaultJobId===row.id)){
        setBookImports(old=>({...old,[row.id]:'existing'}));setBookReview(null);restoreReviewFocus();return;
      }
      const duplicates=matchingBooks(books,review.name);
      if(duplicates.map(book=>book.id).sort().join(',')!==review.duplicates.map(book=>book.id).sort().join(',')){
        setBookReview({...review,duplicates});setAnotherBookCopy(false);return;
      }
      const file=await readCompletedVaultFile(row.id,review.name,controller.signal);
      controller.signal.throwIfAborted();
      bookWriting.current=true;setSavingBook(true);
      const entry=await importBook(file,row.id);controller.signal.throwIfAborted();
      bookLookup.current++;
      setBookEntries(old=>[...old.filter(book=>book.id!==entry.id),entry]);
      setBookImports(old=>({...old,[row.id]:'imported'}));setBookReview(null);restoreReviewFocus();
    }catch{if(!controller.signal.aborted){setBookImports(old=>({...old,[row.id]:'failed'}));setBookReview(null);restoreReviewFocus();}}
    finally{bookWriting.current=false;setSavingBook(false);activeImport.current=null;setImporting('');}
  }
  function cancelBookImport(){
    if(bookWriting.current)return;
    activeImport.current?.abort();setBookReview(null);restoreReviewFocus();
  }
  const active=rows.filter(row=>row.state==='downloading');
  const queued=rows.filter(row=>row.state==='queued');
  const paused=rows.filter(row=>row.state==='paused');
  const failed=rows.filter(row=>row.state==='failed');
  const done=rows.filter(row=>row.state==='done');
  const speed=active.reduce((sum,row)=>sum+(row.speed||0),0);
  const currentSpeed=useRef(speed);currentSpeed.current=speed;
  useEffect(()=>{const timer=window.setInterval(()=>setSamples(old=>[...old.slice(-29),currentSpeed.current]),2000);return()=>window.clearInterval(timer);},[]);
  const search=downloadSearch.trim().normalize('NFC').toLocaleLowerCase();
  const scopedRows=useMemo(()=>rows.filter(row=>(kind==='all'||(readingFile(row.vault_title||'')?kind==='books':!isVaultVideo(row.vault_title)&&kind==='audio'))
    &&(!search||(row.vault_title||'').normalize('NFC').toLocaleLowerCase().includes(search))),[rows,kind,search]);
  const visible=useMemo(()=>scopedRows.filter(row=>filter==='all'||(filter==='active'&&row.state==='downloading')||(filter==='queued'&&['queued','paused','failed'].includes(row.state))||(filter==='done'&&row.state==='done')),[scopedRows,filter]);
  const completedMatches=useMemo(()=>visible.filter(row=>row.state==='done'),[visible]);
  const archiveScope=JSON.stringify([filter,kind,search]);
  const archiveChoice=archiveView?.scope===archiveScope?archiveView:null;
  const archiveOpen=archiveChoice?.open??(!!search||filter==='done'||completedMatches.length<ARCHIVE_COLLAPSE_COUNT);
  const archivePageCount=Math.max(1,Math.ceil(completedMatches.length/ARCHIVE_PAGE_SIZE));
  const archivePage=Math.min(archiveChoice?.page??0,archivePageCount-1);
  const archiveStart=archivePage*ARCHIVE_PAGE_SIZE;
  const archiveFirst=archiveStart+1;
  const archiveTotal=completedMatches.length;
  const archiveEnd=Math.min(archiveTotal,archiveStart+ARCHIVE_PAGE_SIZE);
  useEffect(()=>{
    const target=actions?.libraryTarget;
    if(target?.kind!=='vault'||!rows.some(row=>row.id===target.jobId))return;
    if(filter!=='all'||destination!=='local'||kind!=='all'||downloadSearch){
      setFilter('all');setDestination('local');setKind('all');setDownloadSearch('');return;
    }
    const completedIndex=completedMatches.findIndex(row=>row.id===target.jobId);
    if(completedIndex>=0){
      const page=Math.floor(completedIndex/ARCHIVE_PAGE_SIZE);
      if(!archiveOpen||page!==archivePage){setArchiveView({scope:archiveScope,open:true,page});return;}
    }
    actions?.consumeLibraryTarget?.(target);
    requestAnimationFrame(()=>{
      const row=Array.from(document.querySelectorAll<HTMLElement>('[data-vault-job-id]')).find(node=>node.dataset.vaultJobId===target.jobId);
      row?.scrollIntoView({block:'center'});
      row?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});
    });
  },[actions,rows,filter,destination,kind,downloadSearch,completedMatches,archiveOpen,archivePage,archiveScope]);
  useEffect(()=>{
    if(!folderTarget)return;
    const target=visible.find(row=>row.id===folderTarget);
    if(!target){setFolderTarget(null);return;}
    const completedIndex=completedMatches.findIndex(row=>row.id===folderTarget);
    if(completedIndex>=0){
      const page=Math.floor(completedIndex/ARCHIVE_PAGE_SIZE);
      if(!archiveOpen||page!==archivePage){setArchiveView({scope:archiveScope,open:true,page});return;}
    }
    const node=Array.from(document.querySelectorAll<HTMLElement>('[data-vault-job-id]')).find(row=>row.dataset.vaultJobId===folderTarget);
    if(node){node.scrollIntoView({block:'center'}); node.focus({preventScroll:true});}
    setFolderTarget(null);
  },[folderTarget,visible,completedMatches,archiveOpen,archivePage,archiveScope]);
  const controlsDisabled=!ready||!!persistenceError||navigationDisabled;
  const folderGroups:GlassFolderGroup[] = ([
    {id:'active',title:t`Active`,items:scopedRows.filter(row=>row.state==='downloading')},
    {id:'queued',title:t`Pending & failed`,items:scopedRows.filter(row=>['queued','paused','failed'].includes(row.state))},
    {id:'done',title:t`Completed`,items:scopedRows.filter(row=>row.state==='done')}
  ] as const).filter(group=>group.items.length).map(({id,title,items})=>{const count=items.length;return {
    id,title,count,summary:plural(count,{one:'# file',other:'# files'}),
    entries:items.slice(0,4).map(row=>({id:row.id,title:row.vault_title||t`Download`,meta:status(row),
      icon:isVaultVideo(row.vault_title)?<WatchIcon name="Clapperboard"/>:readingFile(row.vault_title||'')?<BrushBook aria-hidden/>:<BrushDisc aria-hidden/>})),
    action:{label:t`View all ${title}`,icon:<BrushList aria-hidden/>,run:()=>{
      setFilter(id);
      if(id==='done')setArchiveView({scope:JSON.stringify(['done',kind,search]),open:true,page:0});
      headingRef.current?.scrollIntoView({block:'start'});headingRef.current?.focus({preventScroll:true});
    }}
  };});
  if(!rows.length&&ready&&!persistenceError)folderGroups.push({id:'empty',title:t`Downloads`,summary:t`No downloads yet`,count:0,entries:[],
    action:!controlsDisabled&&supported?{label:t`Add download link`,icon:<BrushPlus aria-hidden/>,run:focusCapture}:undefined});

  const completedBytes=done.reduce((sum,row)=>sum+row.bytes,0);
  const maximum=Math.max(1,...samples);
  const tabs:{id:Filter;label:string;count?:number}[]=[
    {id:'all',label:t`All downloads`,count:rows.length},{id:'active',label:t`Active`,count:active.length},
    {id:'queued',label:t`Pending & failed`,count:queued.length+paused.length+failed.length},{id:'done',label:t`Completed`,count:done.length}
  ];
  const entrance=useAnimatedList();
  function renderTransfer(row:Row,index:number){
    const shareActions=row.state==='done'&&row.vault_title&&(readingFile(row.vault_title)||vaultAudioType(row.vault_title))?discordShareActions({kind:'vault',title:''}):[];
    const localOnly = row.state==='done';
    const videoFile = isVaultVideo(row.vault_title);
    const totalBytes = row.total??0;
    const showTotal = !localOnly&&totalBytes>0;
    const showProgress = !localOnly && (row.state==='downloading'||totalBytes>0);
    const title = row.vault_title;
    const byteText = (bytes: number) => {
      if (bytes < 1024) return t`${bytes} B`;
      if (bytes < 1048576) {
        const kib = (bytes / 1024).toFixed(1);
        return t`${kib} KiB`;
      }
      const mib = (bytes / 1048576).toFixed(1);
      return t`${mib} MiB`;
    };
    return <CardContextMenu key={row.id} title={t`Completed media`} actions={shareActions}><motion.div {...entrance(index,!localOnly&&filter==='all'&&kind==='all'&&!search)} className="tsugi-vault-file-row tsugi-vault-task tsugi-dashboard-transfer" tabIndex={-1} data-vault-job-id={row.id} data-state={row.state} data-transfer-kind={videoFile?'video':undefined}>
      <div className="tsugi-vault-task-main"><div className="kura-file-icon" data-kind={videoFile?'video':readingFile(row.vault_title||'')?'book':'audio'}>{videoFile?<WatchIcon name="Clapperboard"/>:readingFile(row.vault_title||'')?<BrushBook aria-hidden/>:<BrushDisc aria-hidden/>}</div><div className="tsugi-vault-task-text"><strong title={row.vault_title}>{row.vault_title}</strong><p className="kura-task-meta">{!showProgress&&<span className="tsugi-vault-task-state" data-state={row.state}>{localOnly&&<VaultCompletionCheck completion={row.completion} claim={claimCompletionDraw}/>}<span>{status(row)}</span></span>}{(row.bytes>0||showTotal)&&<span>{byteText(row.bytes)}{showTotal&&<> / {byteText(totalBytes)}</>}</span>}{localOnly&&<span className="tsugi-dashboard-destination" title={row.vault_path||folder}><BrushFolder aria-hidden/><Trans>Local</Trans></span>}</p>
        {row.error&&<p role="alert">{youtubeAccessIssue(row)&&/^YouTube (?:requires|still requires) verification\b/u.test(row.error)
          ?<Trans>YouTube asked for verification. No file was saved.</Trans>:row.error}</p>}
        {youtubeAvailable&&youtubeAccessIssue(row)&&<button type="button" className="tsugi-read-action" onClick={event=>{reviewTrigger.current=event.currentTarget;setYoutubeSessionOpen(true);}}><Trans>YouTube download session</Trans></button>}
        {row.state==='done'&&bookFile(row.vault_title||'')&&(importedBookIds.has(row.id)?<p role="status" data-vault-import-state={bookImports[row.id]==='imported'?'imported':'existing'}>{bookImports[row.id]==='imported'?<Trans>Imported</Trans>:<Trans>Already in Books</Trans>}</p>:bookImports[row.id]==='failed'&&<p role="alert" data-vault-import-state="failed"><Trans>Import failed. Check that the file is a valid EPUB or PDF of at most 128 MiB and that Books storage is available. Retry import does not restart the download.</Trans></p>)}
        {row.state==='done'&&vaultAudioType(row.vault_title)&&(savedAudioJobs.has(row.id)?<p role="status" data-vault-audio-import-state={audioImports[row.id]==='imported'?'imported':'existing'}>{audioImports[row.id]==='imported'?<Trans>Audio saved</Trans>:<Trans>Already in Music</Trans>}</p>:audioImports[row.id]==='failed'&&<p role="alert" data-vault-audio-import-state="failed"><Trans>Audio import failed. Check the completed file, local audio support and available storage. Retry import does not restart the download.</Trans></p>)}
      </div></div>
      {row.state!=='done'&&<div className="tsugi-dashboard-progress">
        <div className="kura-progress-meta"><span className="tsugi-dashboard-destination" title={row.vault_path||folder}><BrushFolder aria-hidden/><Trans>Local</Trans></span></div>
        {showProgress&&<TaskProgress label={title?t`Download progress for ${title}`:t`Download progress`} stage={status(row)} max={row.total||undefined} value={row.total?Math.min(row.bytes,row.total):undefined} state={row.state==='failed'?'error':row.state==='downloading'?'running':row.state}/>}
        {row.state==='downloading'&&<p className="tsugi-vault-task-rate">{row.speed?<>{vaultTransferRate(row.speed)}{vaultEta(row.bytes,row.total,row.speed)!==null&&<> · {vaultEta(row.bytes,row.total,row.speed)} <Trans>sec remaining</Trans></>}</>:<Trans>Preparing or waiting for data…</Trans>}</p>}
      </div>}
      <div className="tsugi-vault-actions">
        {(row.state==='queued'||row.state==='downloading')&&<button className="tsugi-read-action tsugi-vault-icon-action" aria-label={t`Pause`} title={t`Pause`} onClick={()=>shellDownloads.control(row.id,'pause')}><BrushPause aria-hidden/></button>}
        {row.state==='paused'&&<button className="tsugi-read-action tsugi-vault-icon-action" aria-label={t`Resume`} title={t`Resume`} disabled={!!persistenceError} onClick={()=>shellDownloads.control(row.id,'resume')}><BrushPlay aria-hidden/></button>}
        {row.state==='queued'&&row.vault_direct!==undefined&&rows.find(job=>job.state==='queued'&&job.vault_direct!==undefined)?.id!==row.id&&
          <button type="button" className="tsugi-read-action tsugi-vault-icon-action" aria-label={t`Move to front of queue`} title={t`Move to front of queue`} disabled={!!persistenceError||!!prioritizing} onClick={()=>void prioritize(row)}><TsugiIcon name="up" aria-hidden/></button>}
        {row.state==='failed'&&<button className="tsugi-read-action tsugi-vault-icon-action" aria-label={row.vault_direct===true?t`Review retry`:t`Retry`} title={row.vault_direct===true?t`Review retry`:t`Retry`} disabled={!!persistenceError}
          onClick={event=>{setQueueNotice('');if(row.vault_direct===true){reviewTrigger.current=event.currentTarget;setRetryRow(row);}else shellDownloads.control(row.id,'retry');}}><BrushRefresh aria-hidden/></button>}
        {row.state!=='done'&&<button className="tsugi-read-action tsugi-vault-icon-action" aria-label={t`Discard download`} title={t`Discard download and files`} onClick={event=>{reviewTrigger.current=event.currentTarget;setDiscardId(row.id);}}><BrushTrash aria-hidden/></button>}
        {localOnly&&videoFile&&row.vault_title&&videoAvailable&&onPlayVideo&&<button type="button" className="tsugi-read-action kura-handoff-action"
          disabled={navigationDisabled} onClick={event=>onPlayVideo({id:row.id,name:row.vault_title!},event.currentTarget)}>
          <BrushPlay aria-hidden/>{vaultVideoResume(row.id)>0?<Trans>Resume offline</Trans>:<Trans>Play offline</Trans>}
        </button>}
        {localOnly&&!videoFile&&<button className="tsugi-read-action tsugi-vault-icon-action" aria-label={t`Remove from list`} title={t`Remove from list`} onClick={()=>shellDownloads.remove(row.id,false)}><BrushTrash aria-hidden/></button>}
        {row.state==='done'&&row.vault_title&&comicFile(row.vault_title)&&<button type="button" className="tsugi-read-action kura-handoff-action" disabled={!!importing||!actions?.openVaultComic} onClick={()=>actions?.openVaultComic?.(row.id)}><Trans>Import into Read</Trans></button>}
        {row.state==='done'&&row.vault_title&&!videoFile&&!comicFile(row.vault_title)&&(bookFile(row.vault_title)&&importedBookIds.has(row.id)?<button className="tsugi-read-action kura-handoff-action" disabled={!!importing||!actions?.openBooks} onClick={()=>actions?.openBooks?.()}><Trans>Open Books</Trans></button>:<button className="tsugi-read-action kura-handoff-action" disabled={!!importing||(bookFile(row.vault_title)?!actions?.openBooks:!actions?.openLocalAudio)} onClick={event=>void openCompleted(row,event.currentTarget)}>{bookFile(row.vault_title)?bookImports[row.id]==='failed'?<Trans>Retry import</Trans>:<Trans>Import into Books</Trans>:<Trans>Open in Music</Trans>}</button>)}
        {row.state==='done'&&vaultAudioType(row.vault_title)&&<button type="button" className="tsugi-read-action kura-handoff-action" disabled={!!importing||!actions?.openLocalMusic} onClick={event=>savedAudioJobs.has(row.id)?actions?.openLocalMusic?.():void reviewAudioImport(row,event.currentTarget)}>{savedAudioJobs.has(row.id)?<Trans>Open saved Music</Trans>:audioImports[row.id]==='failed'?<Trans>Retry audio import</Trans>:<Trans>Import into Music</Trans>}</button>}
        {shareActions.map(action=><button type="button" className="tsugi-read-action tsugi-vault-icon-action" key={action.id} aria-label={action.label} title={action.label} onClick={action.run}><FaDiscord aria-hidden/></button>)}
        {row.state==='done'&&shellDownloads.folder?.open&&<button className="tsugi-read-action tsugi-vault-icon-action" aria-label={t`Show in folder`} title={t`Show in folder`} onClick={()=>shellDownloads.folder?.open?.(row.id)}><BrushFolder aria-hidden/></button>}
        {localOnly&&videoFile&&videoAvailable&&<button type="button" className="tsugi-read-action tsugi-vault-icon-action" aria-label={t`Remove from list`} title={t`Remove from list`} disabled={controlsDisabled} onClick={event=>{reviewTrigger.current=event.currentTarget;setClearIds([row.id]);}}><TsugiIcon name="close" aria-hidden/></button>}
      </div>
    </motion.div></CardContextMenu>;
  }
  const pasteLabel=clipboardBusy?t`Loading…`:t`Paste links`;
  return <section data-ui="tsugi-native-vault-queue" className="tsugi-vault-manager tsugi-vault-workspace">
    <TsugiRail area="vault" disabled={navigationDisabled} className="kura-rail" utilities={supported&&shellDownloads.folder?.open&&<nav className="tsugi-rail-local" aria-label={t`Vault tools`}><button type="button" title={t`Open folder`} aria-label={t`Open folder`} disabled={!ready||!folder||navigationDisabled} onClick={()=>shellDownloads.folder?.open?.()}><WatchIcon name="FolderOpen"/><span><Trans>Open folder</Trans></span></button></nav>}>
      <div className="kura-rail-content">
        <button type="button" className="tsugi-read-action kura-rail-add" disabled={!supported||navigationDisabled} aria-label={t`Add links`} title={t`Add links`} data-surface-finish="glass-pill" onClick={focusCapture}><WatchIcon name="Plus"/><span><Trans>Add links</Trans></span></button>
        <nav className="tsugi-rail-local kura-vault-navigation" aria-label={t`Download views`} data-ui="kura-download-navigation">
          <p className="tsugi-rail-label"><Trans>Downloads</Trans></p>
          {tabs.map(tab=><button type="button" key={tab.id} className="tsugi-dashboard-nav" disabled={!supported||navigationDisabled} aria-label={tab.label} title={tab.label} aria-pressed={filter===tab.id} onClick={()=>setFilter(tab.id)}>
            {tab.id==='done'?<WatchIcon name="Completed"/>:tab.id==='active'?<WatchIcon name="Download"/>:tab.id==='queued'?<WatchIcon name="Pending"/>:<WatchIcon name="List"/>}<span>{tab.label}</span><small data-count-badge="compact">{tab.count}</small>
          </button>)}
          <p className="tsugi-rail-label"><Trans>Media</Trans></p>
          <button type="button" className="tsugi-dashboard-nav" disabled={!supported||navigationDisabled} aria-label={t`Music downloads`} title={t`Music downloads`} aria-pressed={kind==='audio'} onClick={()=>{setDestination('local');setKind('audio');}}><WatchIcon name="Disc"/><span><Trans>Music</Trans></span></button>
          <button type="button" className="tsugi-dashboard-nav" disabled={!supported||navigationDisabled} aria-label={t`Books in downloads`} title={t`Books in downloads`} aria-pressed={kind==='books'} onClick={()=>{setDestination('local');setKind('books');}}><WatchIcon name="BookOpen"/><span><Trans>Books</Trans></span></button>
          {supportsNativeTorBox()&&<><p className="tsugi-rail-label"><Trans>Connections</Trans></p><button type="button" className="tsugi-dashboard-nav" disabled={navigationDisabled} aria-label={t`TorBox downloads`} title={t`TorBox downloads`} aria-pressed={destination==='torbox'} onClick={()=>{cancelClipboard();setPreviewId('');setDestination('torbox');}}><WatchIcon name="Plug"/><span>TorBox</span><span className="kura-connection-dot" data-connected={torboxConnected===true} aria-hidden="true"/></button></>}
        </nav>
      </div>
    </TsugiRail>
    {!supported ? <div className="kura-unavailable"><BrushFolder aria-hidden/><h2><Trans>Your downloads, together.</Trans></h2><p><Trans>Native Vault downloads require the Windows desktop application.</Trans></p></div> : <>
      <div className="kura-controls" role="group" aria-label={t`Vault controls`}>
        <div className="kura-control-group kura-add-controls" role="group" aria-label={t`Add downloads`}>
          <button type="button" className="tsugi-read-action" disabled={controlsDisabled||!!pendingCount} onClick={()=>showIntake()}><BrushPlus aria-hidden/><span><Trans>New download</Trans></span></button>
          <button type="button" data-ui="vault-paste-links" className="tsugi-read-action relative max-w-full" aria-label={pasteLabel} aria-busy={clipboardBusy||undefined} aria-disabled={clipboardBusy||undefined} disabled={controlsDisabled||!!pendingCount} onClick={()=>void pasteLinks()}><BrushFile aria-hidden/><DynamicActionLabel label={pasteLabel} className="block"/></button>
          <button type="button" className="tsugi-read-action" disabled={controlsDisabled||!!pendingCount} onClick={()=>showIntake(true)}><BrushList aria-hidden/><span><Trans>Batch download</Trans></span></button>
        </div>
        <div className="kura-control-group kura-queue-controls" role="group" aria-label={t`Local download queue`}>
          <button type="button" className="tsugi-read-action" disabled={controlsDisabled||!paused.length} onClick={()=>paused.forEach(row=>shellDownloads.control(row.id,'resume'))}><BrushPlay aria-hidden/><Trans>Resume all</Trans></button>
          <button type="button" className="tsugi-read-action" disabled={controlsDisabled||!active.length&&!queued.length} onClick={()=>[...active,...queued].forEach(row=>shellDownloads.control(row.id,'pause'))}><BrushPause aria-hidden/><Trans>Pause all</Trans></button>
          <button type="button" className="tsugi-read-action" disabled={controlsDisabled||!done.length} onClick={event=>{reviewTrigger.current=event.currentTarget;setClearIds(done.map(row=>row.id));}}><BrushTrash aria-hidden/><Trans>Clear completed</Trans></button>
          <button type="button" className="tsugi-read-action" aria-label={t`Open transfer settings`} onClick={openTransferSettings}><BrushSliders aria-hidden/><Trans>Settings</Trans></button>
        </div>
      </div>
      <div className="tsugi-dashboard-center">
        <div className="tsugi-dashboard-metrics">
          <div className="kura-speed-metric"><small><Trans>Total speed</Trans></small><strong>{ready?vaultTransferRate(speed):'—'}</strong><span><Trans>Local transfers</Trans></span></div>
          <div><small><Trans>Active</Trans></small><strong>{ready?active.length:'—'}</strong><span>{queued.length} <Trans>queued</Trans></span></div>
          <div><small><Trans>Downloaded</Trans></small><strong>{ready?(completedBytes/1048576).toFixed(1)+' MiB':'—'}</strong><span>{done.length} <Trans>completed files</Trans></span></div>
          <div><small>TorBox</small><strong className="tsugi-dashboard-status-value">{!supportsNativeTorBox()?<Trans>Unavailable</Trans>:torboxConnected===true?<Trans>Connected</Trans>:torboxConnected===false?<Trans>Not connected</Trans>:<Trans>Unknown</Trans>}</strong><span><Trans>Cloud destination</Trans></span></div>
        </div>

        <section ref={headingRef} tabIndex={-1} className="tsugi-vault-queue-heading" aria-labelledby="kura-transfers-heading" id="kura-transfers">
          <header className="tsugi-vault-commandbar"><div><p className="kura-eyebrow"><Trans>Transfers</Trans></p><h2 id="kura-transfers-heading"><Trans>Downloads</Trans></h2><p className="tsugi-vault-hint">{active.length} <Trans>active</Trans> · {queued.length} <Trans>queued</Trans> · {paused.length} <Trans>paused</Trans> · {failed.length} <Trans>failed</Trans> · {vaultTransferRate(speed)}</p></div>
            <div className="kura-download-command-actions">
              {completedMatches.length>0&&<button type="button" className="tsugi-read-action kura-archive-toggle"
                aria-expanded={archiveOpen} aria-controls="kura-completed-downloads"
                aria-label={archiveOpen?t`Hide completed`:t`Show completed`}
                onClick={()=>setArchiveView({scope:archiveScope,open:!archiveOpen,page:archivePage})}>
                <TsugiIcon name={archiveOpen?'up':'down'} aria-hidden/>
                <MorphingText className="kura-archive-label" text={archiveOpen?t`Hide completed`:t`Show completed`} reserve={t`Show completed`}/>
              </button>}
              <div className="kura-search-downloads">
                <label data-tsugi-search="compact">
                  <BrushSearch aria-hidden/>
                  <input ref={searchInput} type="search" maxLength={200} value={downloadSearch} onChange={event=>setDownloadSearch(event.target.value)}
                    aria-label={t`Search downloads`} placeholder={t`Search downloads`}/>
                </label>
                <button type="button" className="tsugi-read-action tsugi-vault-icon-action" aria-label={t`Refresh local downloads`} title={t`Refresh local downloads`} onClick={()=>shellDownloads.list()}><BrushRefresh aria-hidden/></button>
              </div>
            </div>
          </header>
            <div className="tsugi-dashboard-filters" role="group" aria-label={t`Download type`} data-selection-glide="pill">
              {([{id:'all',label:t`All`},{id:'audio',label:t`Music`},{id:'books',label:t`Books`}] as const).map(item=><button type="button" key={item.id} aria-pressed={kind===item.id} onClick={()=>setKind(item.id)}>
                {item.label}
              </button>)}
              <SelectionGlide kind="pill" selection={kind} keyboard/>
            </div>
        </section>

        {!ready&&<p role="status" className="kura-notice"><Trans>Waiting for the desktop download manager.</Trans></p>}
        {persistenceError&&<div role="alert" className="kura-notice" data-ui="vault-persistence-error">
          <p>{persistenceError==='read'?<Trans>The saved download queue could not be read. Existing data was preserved. Restore access and restart TSUGI before adding downloads.</Trans>:<Trans>Download queue changes are not confirmed saved. Refresh to retry before restarting TSUGI.</Trans>}</p>
          {persistenceError==='write'&&<button type="button" className="tsugi-read-action" onClick={()=>shellDownloads.list()}><Trans>Retry saving queue</Trans></button>}
        </div>}
        {!!pendingCount&&!persistenceError&&<p role="status" className="kura-notice"><Trans>Adding download…</Trans></p>}
        {importing&&<p role="status" className="kura-notice"><Trans>Importing completed file…</Trans></p>}
        {queueNotice&&<p role="status" className="kura-notice">{queueNotice}</p>}
        {error&&<p role="alert" className="kura-notice">{error}</p>}
        {kaiEdition&&!!folderGroups.length&&<GlassFolderDeck groups={folderGroups} open={openFolder} onOpen={setOpenFolder} onEntry={(id,group)=>{
          if(group==='active'||group==='queued'||group==='done'){setFilter(group);setFolderTarget(id);}
        }}/>}
        {ready&&!persistenceError&&visible.length===0&&kaiEdition&&rows.length===0&&<p className="tsugi-vault-hint gf-empty-guidance" role="status"><Trans>Add a file or track link above. Your transfers and completed files will appear here.</Trans></p>}
        {ready&&!persistenceError&&visible.length===0&&(!kaiEdition||rows.length>0)&&<div className="tsugi-vault-empty">
          <VaultEmptyIcon empty={rows.length===0}/>
          <h3>{rows.length===0?<Trans>No downloads yet</Trans>:<Trans>No matching downloads</Trans>}</h3>
          {rows.length===0?<><p className="tsugi-vault-hint" role="status"><Trans>Add a file or track link above. Your transfers and completed files will appear here.</Trans></p>
            <button type="button" className="tsugi-read-action" data-surface-finish="glass-pill" onClick={focusCapture}><BrushPlus aria-hidden/><Trans>Add your first link</Trans></button></>:
            <><p role="status">{search?<Trans>No downloads match your search in this view.</Trans>:<Trans>No downloads in this view.</Trans>}</p>
            <button type="button" className="tsugi-read-action" onClick={()=>{
              setDownloadSearch('');
              if(!search){setFilter('all');setKind('all');}
              searchInput.current?.focus();
            }}>{search?<Trans>Clear search</Trans>:<Trans>Show all downloads</Trans>}</button></>}
        </div>}

        {([{id:'active',title:t`Active downloads`,items:visible.filter(row=>row.state==='downloading')},{id:'queued',title:t`Queued`,items:visible.filter(row=>row.state==='queued')},{id:'paused',title:t`Paused`,items:visible.filter(row=>row.state==='paused')},{id:'failed',title:t`Failed`,items:visible.filter(row=>row.state==='failed')},{id:'done',title:t`Completed`,items:completedMatches}]).filter(section=>section.items.length>0).map(section=><section key={section.id} className="tsugi-dashboard-list">
          <header><h3>{section.title}</h3><span data-count-badge="compact">{section.items.length}</span></header>
          {section.id==='done'&&<div id="kura-completed-downloads" hidden={!archiveOpen} className="kura-archive-page">
            {archiveOpen&&archivePageCount>1&&<div className="kura-archive-pagination" role="group" aria-label={t`Completed download pages`}>
              <p role="status"><Trans>{archiveFirst}–{archiveEnd} of {archiveTotal} completed</Trans></p>
              <button type="button" className="tsugi-read-action" aria-disabled={archivePage===0}
                onClick={()=>{if(archivePage>0)setArchiveView({scope:archiveScope,open:true,page:archivePage-1});}}><Trans>Previous</Trans></button>
              <button type="button" className="tsugi-read-action" aria-disabled={archivePage>=archivePageCount-1}
                onClick={()=>{if(archivePage<archivePageCount-1)setArchiveView({scope:archiveScope,open:true,page:archivePage+1});}}><Trans>Next</Trans></button>
            </div>}
            {archiveOpen&&<div className="kura-archive-rows">{section.items.slice(archiveStart,archiveEnd).map(renderTransfer)}</div>}
          </div>}
          {section.id!=='done'&&section.items.map(renderTransfer)}
        </section>)}

        {showHelp&&<section className="tsugi-vault-onboarding" aria-label={t`Getting started with Vault`}>
          <div><p className="tsugi-vault-overline"><Trans>Get started</Trans></p><h2><Trans>From a link to your library</Trans></h2><p><Trans>Paste an authorized media or file link, choose where it goes, and start the download. You can also use Download on the music player.</Trans></p></div>
          <div className="tsugi-vault-onboarding-steps"><span><strong>01</strong><Trans>Paste a link</Trans></span><span><strong>02</strong><Trans>Choose a destination</Trans></span><span><strong>03</strong><Trans>Download</Trans></span></div>
          <button type="button" className="tsugi-read-action" onClick={dismissHelp}><Trans>Got it</Trans><BrushCheck aria-hidden/></button>
        </section>}

        <section ref={capturePanel} tabIndex={-1} className="tsugi-vault-composer" aria-labelledby="kura-capture-heading" id="kura-link-capture">
          <header className="tsugi-vault-commandbar"><div><p className="kura-eyebrow"><Trans>Link capture</Trans></p><h2 id="kura-capture-heading"><Trans>New download</Trans></h2></div><button type="button" className="tsugi-vault-quiet" data-surface-finish="glass-pill" aria-expanded={showHelp} onClick={()=>setShowHelp(v=>!v)}><Trans>How it works</Trans></button></header>
          {destination==='torbox'?<TorBoxPanel initialLink={batch?'':input} onConnectionChange={setTorboxConnected}/>:<form className="tsugi-vault-form tsugi-vault-intake" onSubmit={event=>{event.preventDefault();enqueue();}}>
            <div className="tsugi-vault-input-header"><span className="kura-intake-destination"><BrushFolder aria-hidden/><Trans>Save to this PC</Trans></span><button type="button" className="tsugi-vault-quiet" aria-pressed={batch} aria-label={batch?t`Single link`:t`Batch links`} disabled={!!pendingCount} onClick={()=>{cancelClipboard();setBatch(v=>!v);setAllowedVideoLink('');setTrackTitle('');setInput('');setPreviewId('');setIntakeError('');}}><ActionMorph active={batch} idle={<Trans>Batch links</Trans>} selected={<Trans>Single link</Trans>}/></button></div>
            {batch?<label><Trans>Download links (one per line)</Trans><textarea rows={4} maxLength={40000} value={input} disabled={!!pendingCount} onChange={event=>{cancelClipboard();setInput(event.target.value);setIntakeError('');}} placeholder={t`Up to 20 links`}/></label>:<>
              <label><span><Trans>Download link</Trans></span><input type="url" required value={input} disabled={!!pendingCount} placeholder={t`Paste a YouTube or direct file link`} onChange={event=>{cancelClipboard();setInput(event.target.value);setAllowedVideoLink('');setTrackTitle('');setPreviewId('');setIntakeError('');}}/></label>
              {input.trim()&&<div className="tsugi-vault-source-info flex-wrap">{videoInput?<WatchIcon name="Clapperboard"/>:mode==='youtube'?<BrushDisc aria-hidden/>:<BrushFolder aria-hidden/>}<span className="min-w-0 break-words">{trackTitle||(playlistOnly?t`YouTube playlist · M4A audio`:mode==='youtube'?t`YouTube · M4A audio`:videoInput?t`MP4 video · up to 256 MiB`:t`Direct file · PDF, EPUB, CBZ or audio`)}</span></div>}
            </>}
            {videoInput&&<label className="kura-video-permission"><input type="checkbox" data-focus="own" checked={videoAllowed} disabled={!!pendingCount}
              onChange={event=>setAllowedVideoLink(event.target.checked?input:'')}/><span><Trans>I have permission to save this video for offline viewing.</Trans></span></label>}
            <div className="kura-local-folder" role="group" aria-labelledby="kura-local-folder-title">
              <div className="kura-local-folder-copy">
                <strong id="kura-local-folder-title"><Trans>Download folder</Trans></strong>
                <span className="tsugi-vault-saved-path" title={folder || undefined} aria-live="polite">
                  {folder || (ready ? <Trans>Folder unavailable</Trans> : <Trans>Loading download folder…</Trans>)}
                </span>
              </div>
              {shellDownloads.folder && <button type="button" className="tsugi-read-action" disabled={!ready || !!pendingCount || !!persistenceError || navigationDisabled}
                data-surface-finish="glass-pill" onClick={()=>shellDownloads.folder?.choose()}><BrushFolder aria-hidden/><Trans>Choose download folder</Trans></button>}
            </div>
            <p className="tsugi-vault-hint"><Trans>New Vault and Watch downloads use this folder. Existing jobs keep their folders.</Trans></p>
            <div className="tsugi-vault-submit-row">
              {!(playlistOnly&&previewId&&!batch)&&<button type="submit" className="tsugi-read-action tsugi-series-primary" disabled={!ready||!!persistenceError||!input.trim()||!!pendingCount||(videoInput&&!videoAllowed)}>
                {playlistOnly&&!batch?<><BrushList aria-hidden/><Trans>Load playlist</Trans></>:<><BrushDownload aria-hidden/>{batch?<Trans>Download batch</Trans>:<Trans>Download</Trans>}</>}
              </button>}
              {!batch&&playlistsAvailable&&playlist?.hasTrack&&!previewId&&<button type="button" className="tsugi-read-action" disabled={!ready||!!persistenceError||!!pendingCount} onClick={()=>{setIntakeError('');setPreviewId(playlist.id);}}><BrushList aria-hidden/><Trans>Open playlist</Trans></button>}
            </div>
            {!batch&&previewId&&<VaultYouTubePlaylistPreview key={previewId} id={previewId} disabled={!ready||!!persistenceError||!!pendingCount} onClose={closePlaylist} onDownload={queuePlaylist}/>}
            {intakeError&&<p role="alert" className="tsugi-vault-hint">{intakeError}</p>}
            {!videoInput&&<p className="tsugi-vault-hint"><Trans>Only download content you have permission to save. YouTube audio is limited to 64 MiB per track.</Trans></p>}
          </form>}
        </section>


      </div>

      <aside className="tsugi-dashboard-right" aria-label={t`Download inspector`}>
        <section className="tsugi-dashboard-panel kura-destination-panel"><p className="kura-eyebrow"><Trans>Destination</Trans></p><h3><Trans>Save to</Trans></h3>
          <div className="tsugi-vault-destinations" role="group" aria-label={t`Download destination`}>
            <button type="button" aria-pressed={destination==='local'} disabled={!!pendingCount} onClick={()=>setDestination('local')}><BrushFolder aria-hidden/><span><strong><Trans>This PC</Trans></strong><small><Trans>Use the folder shown under New download</Trans></small></span>{destination==='local'&&<BrushCheck aria-hidden/>}</button>
            {supportsNativeTorBox()&&<button type="button" aria-pressed={destination==='torbox'} disabled={!!pendingCount} onClick={()=>{cancelClipboard();setPreviewId('');setDestination('torbox');}}><BrushPlug aria-hidden/><span><strong><Trans>TorBox</Trans></strong><small><Trans>Send a link to your cloud</Trans></small></span>{destination==='torbox'&&<BrushCheck aria-hidden/>}</button>}
          </div>
          <p className="tsugi-vault-hint">{destination==='local'?<Trans>Finished books, comics and audio can open in your local libraries.</Trans>:<Trans>Cloud submissions stay in TorBox. Follow their progress in your TorBox dashboard.</Trans>}</p>
        </section>

        <section className="tsugi-dashboard-panel kura-bandwidth-panel"><header><h3><Trans>Bandwidth</Trans></h3><small><span className="kura-connection-dot" data-connected={ready} aria-hidden="true"/><Trans>Local</Trans></small></header>
          <strong className="tsugi-dashboard-rate">{ready?vaultTransferRate(speed):'—'}</strong>
          {samples.length>1?<svg viewBox="0 0 280 76" role="img" aria-label={t`Recent local transfer speed`} className="tsugi-dashboard-sparkline"><path d={samples.map((n,i)=>(i?'L':'M')+(i/(samples.length-1)*280).toFixed(1)+' '+(72-n/maximum*68).toFixed(1)).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/></svg>:<p className="tsugi-vault-hint"><Trans>Waiting for transfer samples</Trans></p>}
          <div className="kura-bandwidth-caption"><span><Trans>Recent transfer speed</Trans></span><span><Trans>Now</Trans></span></div>
          <details ref={transferSettings} className="tsugi-vault-transfer-settings tsugi-settings-surface tsugi-hub-settings"><summary data-focus="own"><BrushSliders aria-hidden/><Trans>Transfer settings</Trans></summary><div className="tsugi-vault-queue-tools">
            <label><span><Trans>Simultaneous local downloads</Trans></span><select className="tsugi-read-input tsugi-menu-select" value={Math.min(4,Math.max(1,concurrent))} onChange={event=>{const value=Number(event.target.value);setConcurrent(value);shellDownloads.configure({concurrent:value,wifiOnly});}}>{[1,2,3,4].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
            {rate!==undefined&&<label><span><Trans>Local transfer speed limit (MiB/s)</Trans></span><select aria-describedby="tsugi-vault-rate-scope" className="tsugi-read-input tsugi-menu-select" value={rate} onChange={event=>appBridge()?.send({type:'vault-rate',mib:Number(event.target.value)})}><option value={0}><Trans>Unlimited</Trans></option>{[1,2,4,8,16].map(n=><option value={n} key={n}>{n}</option>)}</select><small id="tsugi-vault-rate-scope"><Trans>Applies to direct files and managed music transfers.</Trans></small></label>}
          </div>{engineAvailable!==undefined&&<p className="tsugi-vault-hint">{engineAvailable?<Trans>Managed engine ready</Trans>:<Trans>Built-in fallback active</Trans>}</p>}</details>
        </section>

        <section className="tsugi-dashboard-panel kura-services-panel"><h3><Trans>Connected services</Trans></h3>
          <div className="tsugi-dashboard-service" data-ready={ready}><span><Trans>Direct files</Trans></span><small>{persistenceError?<Trans>Needs recovery</Trans>:ready?<Trans>Ready</Trans>:<Trans>Waiting</Trans>}</small></div>
          <div className="tsugi-dashboard-service" data-ready={youtubeAvailable}><span><Trans>YouTube engine</Trans></span><small>{youtubeAvailable?<Trans>Available</Trans>:<Trans>Unavailable</Trans>}</small></div>
          <div className="tsugi-dashboard-service" data-ready={engineAvailable===true}><span><Trans>Aria2 Next</Trans></span><small>{engineAvailable===undefined?<Trans>Waiting</Trans>:engineAvailable?<Trans>Ready</Trans>:<Trans>Fallback</Trans>}</small></div>
          {supportsNativeTorBox()&&<button type="button" className="tsugi-dashboard-service" data-ready={torboxConnected===true} onClick={()=>{cancelClipboard();setPreviewId('');setDestination('torbox');capturePanel.current?.scrollIntoView({block:'start'});capturePanel.current?.focus({preventScroll:true});}}><span>TorBox</span><small>{torboxConnected===true?<Trans>Connected</Trans>:torboxConnected===false?<Trans>Connect</Trans>:<Trans>Unknown</Trans>}</small></button>}
        </section>
      </aside>
      {clearIds&&<ClearCompletedDialog count={clearIds.length} onClose={()=>{setClearIds(null);restoreReviewFocus();}} onConfirm={()=>{
        if(!controlsDisabled){
          const complete=new Set(done.map(row=>row.id));
          clearIds.filter(id=>complete.has(id)).forEach(id=>shellDownloads.remove(id,false));
        }
        setClearIds(null);
        reviewTrigger.current=null;requestAnimationFrame(()=>searchInput.current?.focus({preventScroll:true}));
      }}/>}
      {retryRow&&<RetryTransferDialog row={retryRow} onClose={()=>{setRetryRow(null);restoreReviewFocus();}} onQueued={()=>{setRetryRow(null);restoreReviewFocus();setQueueNotice(t`Download retry added to the local queue.`);}}/>}
      {youtubeSessionOpen&&<YouTubeDownloadSessionDialog onClose={()=>{setYoutubeSessionOpen(false);restoreReviewFocus();}}/>}
      {discardRow&&<DiscardTransferDialog row={discardRow} onClose={()=>{setDiscardId(null);restoreReviewFocus();}} onConfirm={()=>{if(discardRow.state!=='done')shellDownloads.remove(discardRow.id,true);setDiscardId(null);restoreReviewFocus();}}/>}
      {audioReview&&<VaultAudioImportReview review={audioReview} busy={!!importing} onApply={()=>void confirmAudioImport()} onClose={()=>{if(!audioWriting.current){setAudioReview(null);restoreReviewFocus();}}}/>}
      {bookReview&&<VaultBookImportReview review={bookReview} busy={!!importing} saving={savingBook} anotherCopy={anotherBookCopy} onAnotherCopy={setAnotherBookCopy} onApply={()=>void confirmBookImport()} onClose={cancelBookImport}/>}
    </>}
  </section>;
}
