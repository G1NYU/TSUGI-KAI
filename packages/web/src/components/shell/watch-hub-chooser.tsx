import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiArrowLeft, FiArrowRight, FiCheck, FiMoreHorizontal, FiServer } from 'react-icons/fi';
import { VideoText } from '@/components/video-text';
import { BentoGrid, BentoCard } from './streaming-bento';
import { RailGlyph } from '@/components/movie-icons';
import { ownDirectionalKeys } from '@/lib/input/dispatch';
import { WatchProfileAvatar } from './watch-profile-avatar';
import { StreamingMasthead } from './streaming-masthead';
import { navigationIcon, WatchIcon } from './watch-icons';
import './watch-hub-chooser.css';
import { deskOceanStyle } from './ocean-desk';

const destinations = ['standalone', 'anime', 'aio'] as const;
const directionKeys = ['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'];
export type StreamingHubChoice = (typeof destinations)[number];

export function WatchHubChooser({titleId,profile,choice,canOpenServer,busy,onChoose,onConfirm,onBack,onSettings,onHome}:{
  titleId:string;
  profile?:{profileId:number;name:string};
  choice:StreamingHubChoice;
  canOpenServer:boolean;
  busy:boolean;
  onChoose(choice:StreamingHubChoice):void;
  onConfirm(choice:StreamingHubChoice):void;
  onBack():void;
  onSettings():void;
  onHome?:()=>void;
}){
  const cards={
    standalone:{
      label:t`Movies & TV`,
      description:t`Explore films and TV. Use Stremio, Nuvio or individual addons for playback.`,
      art:'/design/watch/desk-movies.webp', icon:<RailGlyph name="tv"/>,
    },
    anime:{
      label:t`Anime Hub`,
      description:t`Explore anime series and films. You don’t need an account or addon to browse.`,
      art:'/design/watch/desk-anime.webp', icon:<WatchIcon name={navigationIcon('anime',false)} rail="anime"/>,
    },
    aio:{
      label:t`AIOStreams`,
      description:canOpenServer?t`Use your configured AIOStreams or media server.`:t`Connect a server in Watch settings first.`,
      art:'/design/watch/desk-aio.webp', icon:<FiServer aria-hidden/>,
    },
  };
  const selection=choice==='aio'&&!canOpenServer?'standalone':choice;
  const profileName=profile?.name??'';
  const previewId=React.useId();
  const options=React.useRef<Partial<Record<StreamingHubChoice,HTMLButtonElement|null>>>({});
  const choiceGroup=React.useRef<HTMLDivElement>(null);
  // The host normally owns directional keys for spatial navigation. Within
  // these three choices only, an arrow changes the selection as well as focus.
  React.useEffect(()=>ownDirectionalKeys(event=>!busy&&!event.shiftKey&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&
    directionKeys.includes(event.key)&&event.target instanceof Node&&!!choiceGroup.current?.contains(event.target)),[busy]);
  const available=(key:StreamingHubChoice)=>key!=='aio'||canOpenServer;
  function onKeyDown(event:React.KeyboardEvent<HTMLButtonElement>, currentKey:StreamingHubChoice){
    if(busy||event.shiftKey||event.altKey||event.ctrlKey||event.metaKey||!([...directionKeys,'Home','End'].includes(event.key)))return;
    const enabled=destinations.filter(available);
    const current=enabled.indexOf(currentKey);
    if(current<0)return;
    const rtl=getComputedStyle(event.currentTarget).direction==='rtl';
    const direction=event.key==='ArrowDown'||event.key===(rtl?'ArrowLeft':'ArrowRight')?1:-1;
    const next=event.key==='Home'?enabled[0]:event.key==='End'?enabled.at(-1):enabled[(current+direction+enabled.length)%enabled.length];
    if(!next)return;
    event.preventDefault();onChoose(next);options.current[next]?.focus();
  }
  return <section className="tsugi-watch-destinations tsugi-streaming-desk tsugi-ocean-desk" data-desk-wallpaper="ocean" style={deskOceanStyle} data-ui="watch-hub-picker" aria-labelledby={titleId}>
    <StreamingMasthead current={t`Streaming hubs`} onHome={onHome} disabled={busy} onSettings={onSettings}/>
    <div className="tsugi-streaming-shell">
      <div className="tsugi-streaming-titlebar">
        <h1 id={titleId}><VideoText scene="streaming"><Trans>Streaming hubs</Trans><span className="tsugi-streaming-period" data-video-text-static aria-hidden>.</span></VideoText></h1>
        {profile&&<button className="tsugi-streaming-profile" type="button" aria-label={t`Watch profile: ${profileName}`} disabled={busy} onClick={onBack}>
          <WatchProfileAvatar profileId={profile.profileId} name={profile.name}/>
          <span className="tsugi-streaming-profile-copy"><strong>{profile.name}</strong></span>
          <FiMoreHorizontal aria-hidden/>
        </button>}
      </div>
      <div className="tsugi-streaming-panel tsugi-desk-glass">
        <BentoGrid ref={choiceGroup} role="group" aria-label={t`Streaming hubs`}>
          {destinations.map((key,index)=>{
            const card=cards[key],selectedNow=key===selection;
            return <BentoCard key={key} headingId={previewId+'-'+index} name={card.label} description={card.description}
              icon={card.icon} selected={selectedNow} buttonRef={node=>{options.current[key]=node;}}
              background={<img src={card.art} data-preview-art={key} alt="" decoding="async" draggable={false}/>}
              indicator={<span className="tsugi-watch-destination-check" aria-hidden><FiCheck/></span>}
              button={{'data-watch-destination':key,'data-focus':'own',tabIndex:selectedNow?0:-1,disabled:busy||!available(key),
                onKeyDown:event=>onKeyDown(event,key),onClick:()=>onChoose(key),onDoubleClick:()=>onConfirm(key)}}/>;
          })}
        </BentoGrid>
        <footer className="tsugi-watch-chooser-footer">
          <button className="tsugi-watch-chooser-back" type="button" disabled={busy} onClick={onBack}><FiArrowLeft aria-hidden/><Trans>Back</Trans></button>
          <button className="tsugi-watch-chooser-continue" type="button" disabled={busy} onClick={()=>onConfirm(selection)}><Trans>Continue</Trans><FiArrowRight aria-hidden/></button>
        </footer>
      </div>
    </div>
  </section>;
}
