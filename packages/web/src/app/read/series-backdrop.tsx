import { localGradientBackdrop } from '@/components/local-gradient-art';
import React from 'react';
import { Trans } from '@lingui/react/macro';
import { useExternalArtworkEnabled, setExternalArtworkEnabled } from '@/components/landscape-decoration';
import { lookupSeriesArtwork, type SeriesArtwork, type SeriesArtworkIdentity } from './series-artwork';

export type HeroCover={url:string;provider:'source'|'custom'|'catalogue';kind:'cover';page?:undefined};
type DisplayArtwork=SeriesArtwork|HeroCover;
type Lookup=(identity:SeriesArtworkIdentity,signal:AbortSignal)=>Promise<SeriesArtwork[]>;

export function SeriesBackdrop({identity,cover,active,featured=false,lookup=lookupSeriesArtwork}:{
  identity:SeriesArtworkIdentity;cover:HeroCover|null|undefined;active:boolean;featured?:boolean;lookup?:Lookup;
}){
  const external=useExternalArtworkEnabled();
  const [images,setImages]=React.useState<SeriesArtwork[]>([]);
  const [ready,setReady]=React.useState('');
  const [failed,setFailed]=React.useState<string[]>([]);
  const title=identity.title,author=identity.author,artist=identity.artist;
  React.useEffect(()=>{
    if(!active||!external||cover!==null)return;
    const controller=new AbortController();
    void lookup({title,author,artist},controller.signal).then(result=>{
      if(!controller.signal.aborted)setImages(result);
    },()=>undefined);
    return ()=>controller.abort();
  },[active,external,title,author,artist,cover,lookup]);
  const candidates:DisplayArtwork[]=cover?[cover]:external&&cover===null?images:[];
  const selected=candidates.find(item=>!failed.includes(item.url));
  const selectedUrl=selected?.url??'';
  const loaded=!!selectedUrl&&ready===selectedUrl;
  React.useEffect(()=>{
    if(!active||!selectedUrl||loaded)return;
    const timeout=setTimeout(()=>setFailed(previous=>previous.includes(selectedUrl)?previous:[...previous,selectedUrl]),6000);
    return ()=>clearTimeout(timeout);
  },[active,selectedUrl,loaded]);
  function reject(){if(selectedUrl)setFailed(previous=>previous.includes(selectedUrl)?previous:[...previous,selectedUrl]);}
  const providerName=selected?.provider==='mangabaka'?<Trans id="MangaBaka">MangaBaka</Trans>:selected?.provider==='anilist'?<Trans>AniList</Trans>:selected?.provider==='kitsu'?<Trans>Kitsu</Trans>:selected?.provider==='mal'?<Trans>MyAnimeList</Trans>:selected?.provider==='open-library'?<Trans>Open Library</Trans>:selected?.provider==='custom'?<Trans id="Custom cover">Custom cover</Trans>:selected?.provider==='catalogue'?<Trans id="Library cover">Library cover</Trans>:<Trans id="Source cover">Source cover</Trans>;
  return <>
    <div className={'tsugi-hero-artwork yomi-series-backdrop'+(featured?' tsugi-spotlight-backdrop':'')} aria-hidden="true" data-ui="series-backdrop"
      data-artwork-provider={loaded?selected?.provider:'local'} data-artwork-kind={loaded?selected?.kind:'fallback'} style={!loaded?localGradientBackdrop('/design/yomi/hero-torii.webp'):undefined}>
      {selected&&<img key={selected.url} className="yomi-series-matched-art" src={selected.url} alt="" referrerPolicy="no-referrer"
        data-artwork-kind={selected.kind} style={{opacity:loaded?1:0}} onError={reject} onLoad={event=>{
          const {naturalWidth:w,naturalHeight:h}=event.currentTarget;
          if(w<2||h<2||(selected.kind==='banner'&&(w<400||h<150||w/h<1.2))){reject();return;}
          setReady(selected.url);
        }}/>}
    </div>
    <div className="tsugi-landscape-credit" data-ui="series-artwork-controls">
      {loaded?selected?.page?<a href={selected.page} target="_blank" rel="noopener noreferrer">{providerName}</a>:<span>{providerName}</span>:<span><Trans id="Local fallback">Local fallback</Trans></span>}
      {external?<button type="button" onClick={()=>setExternalArtworkEnabled(false)}><Trans>Use source or local artwork</Trans></button>:<button type="button" onClick={()=>setExternalArtworkEnabled(true)}><Trans>Find title artwork</Trans></button>}
    </div>
  </>;
}
