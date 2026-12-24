import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { listAddonProfiles, listWatchHistory, type WatchHistoryEntry } from '@/lib/hosts/shell/stremio';
import { readRememberedWatchProfile } from '@/lib/desktop-area';
import { watchResumePresentation } from '@/lib/hosts/shell/watch-presentation';

/** The Home shortcut uses real unfinished history from the confirmed Watch
 * profile. Never show sample titles or read a different profile implicitly. */
export function useWatchResume(profileId?:number,enabled=true,revision=0) {
  const confirmed=profileId??readRememberedWatchProfile();
  const [result,setResult]=React.useState<{profileId:number;row:WatchHistoryEntry|null}|null>(null);
  React.useEffect(()=>{
    setResult(null);
    if(!enabled||!appBridge()?.stremioAddons||confirmed===undefined)return;
    let live=true;
    void (async()=>{
      try{
        const profiles=await listAddonProfiles();
        if(profiles.activeProfileId!==confirmed)return;
        const rows=await listWatchHistory(confirmed);
        const row=rows.filter(({progress:p})=>!p.completed&&p.positionMs>0&&p.durationMs>p.positionMs).sort((a,b)=>b.updatedAt-a.updatedAt)[0]??null;
        if(live)setResult({profileId:confirmed,row});
      }catch{/* A disconnected history provider must not prevent Home navigation. */}
    })();
    return()=>{live=false;};
  },[confirmed,enabled,revision]);
  return {confirmed,row:enabled&&result&&result.profileId===confirmed?result.row:null};
}
export function ResumeProgress({row}:{row:WatchHistoryEntry}){
  const {numbers,percent,remainingMinutes}=watchResumePresentation(row.progress);
  const season=numbers?.season,episode=numbers?.episode;
  return <><small>{numbers?<Trans>S{season} E{episode}</Trans>:row.progress.episodeTitle}{remainingMinutes!==undefined&&<> · <Trans>{remainingMinutes} min left</Trans></>}</small>{percent!==undefined&&<progress value={percent} max={100} aria-label={t`Saved progress`}/>}</>;
}
