import type { SyntheticEvent } from 'react';
import { sampleArtworkHue } from '../music/artwork-accent';

/** Only the existing lead artwork contributes light, never every catalogue tile. */
const leadArt=[
  '.tsugi-watch-featured-art img:not([data-hero-frame="back"])',
  '.tsugi-watch-title-art-primary img',
  '.tsugi-discover-hero .tsugi-discover-art img',
  '.tsugi-anime-hero img[data-ui="artwork"]',
  '.tsugi-drama-hero-art img',
  'img.tsugi-taste-featured-backdrop',
  '.oto-discover-hero-art img',
  '[data-ui="music-workspace-backdrop"] img',
  '[data-ui="landscape-decoration"] > img',
  '[data-ui="series-backdrop"] img',
  '[data-ui="book-spotlight-backdrop"] img'
].join(',');

export function workspaceLightColor(hue:number|null):string|undefined {
  if(hue===null||!Number.isFinite(hue)||hue<0||hue>=360)return undefined;
  // Restrained, desaturated illumination; the user's actual theme is unchanged.
  return `hsl(${Math.round(hue)%360} 29% 42%)`;
}

const sampled=new WeakMap<HTMLImageElement,{src:string;color?:string}>();
const pending=new WeakMap<HTMLElement,HTMLImageElement>();

/** Sample at most the visible lead already decoded by the renderer. No new
 * request, polling, pixel sampling during scroll, or native playback changes. */
export function captureWorkspaceLight(event:SyntheticEvent<HTMLElement>) {
  const root=event.currentTarget,image=event.target;
  if(!(image instanceof HTMLImageElement)||!image.matches(leadArt)||image.closest('[hidden]')||root.style.display==='none')return;
  if(root.dataset.watchPlaying||root.dataset.trailerCover||root.dataset.readView==='book-reader')return;
  if(!image.complete||!image.naturalWidth)return;
  const scheduled=pending.has(root);
  pending.set(root,image);
  if(scheduled)return;
  const apply=()=>{
    const image=pending.get(root);
    pending.delete(root);
    if(!image)return;
    if(!root.isConnected||!image.isConnected||image.closest('[hidden]')||root.style.display==='none'||document.hidden)return;
    if(image.dataset.heroFrame&&image.dataset.heroFrame!=='front')return;
    if(root.dataset.watchPlaying||root.dataset.trailerCover||root.dataset.readView==='book-reader')return;
    const source=image.currentSrc;
    const cached=sampled.get(image);
    const color=cached?.src===source?cached.color:workspaceLightColor(sampleArtworkHue(image));
    sampled.set(image,{src:source,color});
    if(color){
      root.style.setProperty('--tsugi-workspace-art-light',color);
      root.dataset.workspaceLight='artwork';
    }else{
      // Cross-origin art may not permit canvas reads. Keep the approved theme.
      root.style.removeProperty('--tsugi-workspace-art-light');
      delete root.dataset.workspaceLight;
    }
  };
  if(typeof requestIdleCallback==='function')requestIdleCallback(apply,{timeout:350});
  else window.setTimeout(apply,0);
}
