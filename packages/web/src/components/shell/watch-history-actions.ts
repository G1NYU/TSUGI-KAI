import { discordShareActions } from '@/components/media/discord-share';
import { watchShare } from '@/lib/discord-share-model';
import { t } from '@lingui/core/macro';
import type { CardContextAction } from '@/components/media/card-context-menu';
import { completeWatch,removeWatchHistory,type WatchHistoryEntry } from '@/lib/hosts/shell/stremio';

/** Commands are scoped by the exact profile and episode identity. Retain
 * timestamp verification for explicit completion and clear only one entry. */
export function historyCardActions(profileId:number,row:WatchHistoryEntry,busy:boolean,run:(work:()=>Promise<void>)=>Promise<void>,update:(rows:WatchHistoryEntry[])=>void,full=false):CardContextAction[]{
  return [
    ...discordShareActions(watchShare({mediaType:row.progress.mediaType,id:row.progress.itemId,name:row.progress.title}),profileId),
    ...(!row.progress.completed?[{id:'complete',label:t`Mark watched`,disabled:busy,run:()=>void run(async()=>update(await completeWatch(profileId,row)))}]:[]),
    {id:'remove',label:full?t`Remove from history`:t`Remove from Continue watching`,confirmLabel:t`Confirm removal of saved progress`,disabled:busy,run:()=>void run(async()=>update(await removeWatchHistory(profileId,row.progress)))}
  ];
}
