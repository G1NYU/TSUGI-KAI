import { discordShareActions } from '@/components/media/discord-share';
import type { DiscordShareMedia } from '@/lib/discord-share-model';
import { BrushList } from '@/components/tsugi-icons';
import { t } from '@lingui/core/macro';
import type { QueueMode } from '@/lib/music/queue';
import type React from 'react';
import { safeCatalogueLinks, type EclipseTrack, type EclipseCatalogItem, type EclipseCatalogueScope } from '@/lib/music/eclipse';
import { CardContextMenu, CardActionDropdown, type CardContextAction } from '@/components/media/card-context-menu';

/** Only verified catalogue links are offered; playback source ownership is unchanged. */
export type OpenCatalogue = ((item: EclipseCatalogItem) => void) & { readonly catalogueScope?: EclipseCatalogueScope };

export const eclipseCatalogueOpener = (sourceId: string, open: OpenCatalogue): OpenCatalogue =>
  Object.assign(open, { catalogueScope: { provider: 'eclipse', sourceId } as const });

export function catalogueNavigationActions(track: EclipseTrack, open: OpenCatalogue): CardContextAction[] {
  const links = safeCatalogueLinks(track, open.catalogueScope);
  return [...(links.artistLinks ?? []), ...(links.albumLink ? [links.albumLink] : [])].map(link => {
    const title = link.title;
    return { id: 'open-' + link.kind + ':' + link.id,
      label: link.kind === 'artist' ? t`Go to artist: ${title}` : t`Go to album: ${title}`,
      run: () => open({ id: link.id, type: link.kind, title }) };
  });
}
export function QueueTrackMenu({onQueue,disabled=false,className='',share,navigation=[],cinematic}:{onQueue:(mode:QueueMode)=>void;disabled?:boolean;className?:string;share?:DiscordShareMedia;navigation?:CardContextAction[];cinematic?:boolean}){
  return <CardActionDropdown cinematic={cinematic} title={t`Queue actions`} ui="music-queue-menu" align="end" disabled={disabled} trigger={<button type="button" className={'tsugi-icon-action shrink-0 '+className} disabled={disabled} title={t`Queue actions`} aria-label={t`Queue actions`}><BrushList aria-hidden/></button>} actions={[
    {id:'next',label:t`Play next`,icon:'next',run:()=>onQueue('next')},
    {id:'queue',label:t`Add to queue`,icon:'list',run:()=>onQueue('append')},
    ...navigation,
    ...(share?discordShareActions(share):[]),
  ]}/>;
}

/** Same source-owned actions as the visible dropdown; native row remains the trigger. */
export function QueueTrackContext({title,onQueue,disabled=false,children,share,navigation=[]}:{
  title:string;onQueue?:(mode:QueueMode)=>void;disabled?:boolean;children:React.ReactElement;share?:DiscordShareMedia;navigation?:CardContextAction[];
}){
  if(disabled||(!onQueue&&!navigation.length&&!share))return children;
  return <CardContextMenu title={title} actions={[
    ...(onQueue?[{id:'next',label:t`Play next`,run:()=>onQueue('next')},
    {id:'queue',label:t`Add to queue`,run:()=>onQueue('append')}]:[]),
    ...navigation,
    ...(share?discordShareActions(share):[]),
  ]}>{children}</CardContextMenu>;
}

export type CatalogueOpener = (sourceId?: string) => OpenCatalogue | undefined;

/** Native text buttons preserve typography and keyboard access. Without a verified
 * provider link, retain the original display text rather than guessing a match. */
export function CatalogueByline({track,kind,open,className='',fallback,navKey}:{
  track:EclipseTrack;kind:'artist'|'album';open?: OpenCatalogue;className?:string;fallback?:string;navKey?:string;
}){
  const links=safeCatalogueLinks(track, open?.catalogueScope);
  const items=kind==='artist'?(links.artistLinks??[]):links.albumLink?[links.albumLink]:[];
  const label=kind==='artist'?track.artist:track.album;
  if(!open||!items.length)return <span className={className}>{label || fallback}</span>;
  return <span className={className}>{items.map((link,index)=>{
    const title=link.title;
    const action=kind==='artist'?t`Go to artist: ${title}`:t`Go to album: ${title}`;
    return <span key={link.id}>{index>0&&', '}<button type="button" className="tsugi-catalogue-link"
      title={action} aria-label={action} data-music-nav-key={navKey?navKey+':'+link.id:undefined}
      onClick={event=>{event.stopPropagation();open({id:link.id,type:link.kind,title});}}>{title}</button></span>;
  })}</span>;
}

export function CatalogueActionMenu({track,open}:{track:EclipseTrack;open?: OpenCatalogue}){
  const navigation=open?catalogueNavigationActions(track,open):[];
  if(!navigation.length)return null;
  return <CardActionDropdown title={track.title} actions={navigation} align="end" ui="music-catalogue-menu"
    trigger={<button type="button" className="tsugi-icon-action tsugi-catalogue-menu-trigger" title={t`Browse artist or album`} aria-label={t`Browse artist or album`}><BrushList aria-hidden/></button>}/>;
}
