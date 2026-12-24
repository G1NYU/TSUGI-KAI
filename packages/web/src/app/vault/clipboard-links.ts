import { detectVaultSource, MAX_VAULT_BATCH, vaultBatch, vaultJob, youtubeVaultTrack } from './native-job';
import { vaultPlaylistLink } from './youtube-playlist';

/** Validate clipboard links as a whole; never queue them or insert arbitrary clipboard text. */
export function vaultClipboardLinks(text: string, allowVideo = false): { input: string; batch: boolean } {
  if (text.length > 40_000) throw Error('clipboard-size');
  const links = text.trim().split(/\s+/).filter(Boolean);
  if (!links.length || links.length > MAX_VAULT_BATCH) throw Error('clipboard-count');
  if (links.length === 1) {
    const link = links[0]!;
    if (vaultPlaylistLink(link)?.hasTrack === false) return {input:link,batch:false};
    if (detectVaultSource(link)==='youtube') youtubeVaultTrack(link);
    else vaultJob(link,'vault-clipboard',allowVideo);
    return {input:link,batch:false};
  }
  const input = links.join('\n');
  let iteration = 0;
  vaultBatch(input,()=>['vault-clipboard',++iteration].join('-'));
  return {input,batch:true};
}
