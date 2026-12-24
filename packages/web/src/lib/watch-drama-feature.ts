import type { AsianDramaItem } from './hosts/shell/stremio';

const dayMs=86_400_000;

export function chooseDramaFeature(recent:AsianDramaItem[],catalogue:AsianDramaItem[],now=Date.now()){
  const today=Math.floor(now/dayMs);
  // Only a recent premiere can stand in for a current-episode shortlist.
  const premieres=()=>catalogue.filter(item=>{
    const date=item.releaseInfo;
    if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
    const day=Date.parse(date)/dayMs;
    return day<=today&&day>=today-365;
  });
  const ranked=recent.length?recent:premieres();
  const wide=ranked.filter(item=>item.background);
  const withPoster=wide.length?wide:ranked.filter(item=>item.poster);
  const shortlist=(withPoster.length?withPoster:ranked).slice(0,5);
  // One stable selection per UTC day; do not move a focused hero under the user.
  return shortlist.length?shortlist[today%shortlist.length]:undefined;
}
