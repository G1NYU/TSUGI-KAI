import React from 'react';
import type { AudioBadgePack } from '@/lib/music/audio-badge-pack';
import type { AudioBadge } from '@/lib/music/audio-format';
import { AudioBadgeRow } from './audio-badge-row';
import { AutoMixControl, type AutoMixState } from './automix-control';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { FiArrowRight, FiFolder, FiHeadphones, FiMusic, FiPlay, FiPlus, FiSearch, FiShuffle } from 'react-icons/fi';
import { CardContextMenu, type CardContextAction } from '@/components/media/card-context-menu';
import { AnimeCollectionMenu } from '@/components/media/anime-collection-menu';
import { largerDiscoverCover } from '@/lib/music/discover-artwork';
import { type EclipseCatalogItem } from '@/lib/music/eclipse';
import { moveCinematicCarousel, useCinematicDirections } from './cinematic-interaction';
import { MusicArtwork } from './music-artwork';
import './discover-entry.css';

export type LiveDiscoverPick={key:string;item:EclipseCatalogItem;open:()=>void;actions?:CardContextAction[]};
type DiscoverPlaybackFeature={title:string;byline?:string;providerLabel?:string;artwork?:string;paused:boolean;badges:readonly AudioBadge[];quality:string;
  action:'album'|'artist'|'player';actionLabel?:string;open:()=>void;actions?:CardContextAction[]};

export function DiscoverEditorialHero({featured,byline,providerLabel,slides,current,onSelect,hasPlayback,playback,onPlaying,hasSource,loading,findAndPlay,onOpen,onLibrary,onConfigure,onBuildMix,more,badgePack,automix}:{
  badgePack:AudioBadgePack;
  automix?:AutoMixState;
  featured?:EclipseCatalogItem;byline?:string;providerLabel?:React.ReactNode;slides:readonly {key:string;title:string}[];
  current:number;onSelect:(index:number)=>void;hasPlayback:boolean;playback?:DiscoverPlaybackFeature;onPlaying:()=>void;
  hasSource:boolean;loading:boolean;findAndPlay:boolean;onOpen:()=>void;onLibrary:()=>void;onConfigure:()=>void;onBuildMix?:()=>void;more?:React.ReactNode;
}) {
  const dots=useCinematicDirections<HTMLDivElement>();
  const [unavailable,setUnavailable]=React.useState<string>(),[preferOriginal,setPreferOriginal]=React.useState<string>();
  const art=featured?.artworkURL;
  const showArt=!!art&&art!==unavailable;
  const heroArt=art&&(preferOriginal===art?art:largerDiscoverCover(art));
  const [unavailablePlaybackArt,setUnavailablePlaybackArt]=React.useState<string>();
  const playbackArt=playback?.artwork===unavailablePlaybackArt?undefined:playback?.artwork;
  const starting=!hasSource&&!playback&&!featured;
  const isPlayingAction=featured?.type==='track';
  const action=isPlayingAction
    ? <><FiPlay aria-hidden/>{findAndPlay?<Trans>Find &amp; play</Trans>:<Trans>Play</Trans>}</>
    : featured
      ? <><FiHeadphones aria-hidden/>{featured.type==='album'?<Trans>Explore album</Trans>:<Trans>Explore</Trans>}</>
      : hasSource?<><FiSearch aria-hidden/><Trans>Search music</Trans></>:<><FiPlus aria-hidden/><Trans>Connect a music source</Trans></>;
  const kind=featured?.type==='album'?t`Album`:featured?.type==='track'?t`Track`:featured?.type==='playlist'?t`Playlist`:featured?.type==='artist'?t`Artist`:undefined;
  const displayedByline=playback?playback.byline:byline;
  const displayedSource=playback?playback.providerLabel:providerLabel;
  const displayedKind=playback?undefined:kind;
  const displayedYear=playback?undefined:featured?.year;
  return <section className="oto-discover-editorial" aria-label={t`Featured music`} data-ui="discover-editorial-hero"
    data-start-state={starting||undefined} data-spotlight={playback?'playing':'editorial'} data-playback-paused={playback?.paused} data-artwork={playback?!!playbackArt:showArt}>
    {playbackArt&&<div className="oto-discover-hero-art oto-discover-hero-atmosphere" aria-hidden="true">
      <MusicArtwork source={playbackArt} responsive target={1024} className="oto-discover-playing-art"
        onUnavailable={()=>setUnavailablePlaybackArt(playbackArt)}/>
    </div>}
    {!playback&&showArt&&heroArt&&<div className="oto-discover-hero-art" aria-hidden="true">
      <MusicArtwork source={heroArt} responsive target={1280} className="oto-discover-banner-img"
        onUnavailable={()=>{if(heroArt!==art)setPreferOriginal(art);else setUnavailable(art);}}/>
    </div>}
    <div className="oto-discover-hero-copy">
      <p className="oto-discover-kicker">{playback?<Trans>Now playing</Trans>:featured?.type==='album'?<Trans>Featured album</Trans>:featured?<Trans>Featured music</Trans>:<Trans>Music discovery</Trans>}</p>
      <h2>{playback?.title??featured?.title??(!hasSource?t`Start listening`:loading?t`Loading music…`:t`Search your music source`)}</h2>
      <div className="oto-discover-byline">
        {displayedKind&&<span className="oto-discover-kind">{displayedKind}</span>}
        {displayedByline&&<strong>{displayedByline}</strong>}
        {displayedYear&&<><i aria-hidden>·</i><span>{displayedYear}</span></>}
        {displayedSource&&<>{(displayedByline||displayedKind||displayedYear)&&<i aria-hidden>·</i>}<span className="oto-discover-provenance">{displayedSource}</span></>}
      </div>
      {starting?<div className="oto-discover-start-actions">
        <div className="oto-discover-start-row">
          <FiMusic aria-hidden/>
          <div className="oto-discover-start-copy"><h3><Trans>Music sources</Trans></h3><p><Trans>Connect a music source to browse albums, playlists and tracks.</Trans></p></div>
          <div className="oto-discover-hero-actions"><button type="button" className="oto-discover-primary" onClick={onConfigure}><FiPlus aria-hidden/><Trans>Connect a music source</Trans></button></div>
        </div>
        <div className="oto-discover-start-row">
          <FiFolder aria-hidden/>
          <div className="oto-discover-start-copy"><h3><Trans>Local library</Trans></h3><p><Trans>Open local audio, import playlists and keep your favourite music close.</Trans></p></div>
          <div className="oto-discover-hero-actions"><button type="button" className="oto-discover-secondary" data-surface-finish="glass-pill" onClick={onLibrary}><Trans>Open library</Trans><FiArrowRight aria-hidden/></button></div>
        </div>
        {onBuildMix&&<div className="oto-discover-start-row">
          <FiShuffle aria-hidden/>
          <div className="oto-discover-start-copy"><h3><Trans>Mix builder</Trans></h3><p><Trans>Pick from your library and connected Eclipse sources. Previewing a mix won’t touch your queue.</Trans></p></div>
          <div className="oto-discover-hero-actions"><button type="button" className="oto-discover-secondary" data-surface-finish="glass-pill" onClick={onBuildMix}><Trans>Make me a mix</Trans><FiArrowRight aria-hidden/></button></div>
        </div>}
      </div>:<div className="oto-discover-hero-actions">
        {playback?<button type="button" className="oto-discover-primary" onClick={playback.open} aria-label={playback.actionLabel} title={playback.actionLabel}>
          <FiMusic aria-hidden/><span>{playback.action==='album'?<Trans>Open album</Trans>:playback.action==='artist'?<Trans>Open artist</Trans>:<Trans>Open player</Trans>}</span>
        </button>:<button type="button" className="oto-discover-primary" onClick={onOpen}>{action}</button>}
        {!playback&&more}
        <button type="button" className="oto-discover-secondary oto-discover-library-action" data-surface-finish="glass-pill" onClick={onLibrary} title={t`Open library`}><FiFolder aria-hidden/><span><Trans>Open library</Trans></span></button>
        {!hasSource&&<button type="button" className="oto-discover-secondary" data-surface-finish="glass-pill" onClick={onConfigure}><FiPlus aria-hidden/><Trans>Connect a music source</Trans></button>}
        {!hasSource&&onBuildMix&&<button type="button" className="oto-discover-secondary" data-surface-finish="glass-pill" onClick={onBuildMix}><Trans>Make me a mix</Trans></button>}
        {playback&&automix&&<AutoMixControl state={automix} variant="hero"/>}
        {playback?.actions?.map(action=><button key={action.id} type="button" className="oto-discover-secondary oto-discover-catalogue-action" data-surface-finish="glass-pill" aria-label={action.label} title={action.label}
          onClick={event=>action.runWithOpener?action.runWithOpener(event.currentTarget):action.run()}>
          {action.id==='add-to-playlist'?<FiPlus aria-hidden/>:<FiMusic aria-hidden/>}<span>{action.label}</span>
        </button>)}
      </div>}
    </div>
    {playbackArt&&<div className="oto-discover-playing-cover" aria-hidden="true">
      <MusicArtwork source={playbackArt} target={768} className="size-full object-cover"/>
    </div>}
    {playbackArt&&playback&&(playback.badges.length>0||playback.quality&&playback.quality!==playback.providerLabel)&&
      <div className="oto-discover-playing-badges">
        <AudioBadgeRow pack={badgePack} badges={playback.badges} quality={playback.quality} ui="discover-audio-badges"/>
      </div>}
    {(slides.length>1||(hasPlayback&&slides.length>0))&&<div ref={dots} className="oto-discover-feature-dots" role="group" aria-label={t`Featured music slides`} onKeyDown={moveCinematicCarousel}>
      {hasPlayback&&<button type="button" data-focus="own" aria-label={t`Now playing slide`} aria-pressed={!!playback} onClick={onPlaying}><i aria-hidden/></button>}
      {slides.map(({key,title},index)=><button type="button" key={key} data-focus="own" aria-label={t`Feature ${title}`}
        aria-pressed={!playback&&index===current} onClick={()=>onSelect(index)}><i aria-hidden/></button>)}
    </div>}
  </section>;
}

export function DiscoverEditorialEntry({picks,onCatalogue}:{
  picks:readonly LiveDiscoverPick[];onCatalogue:()=>void;
}) {
  const title=!picks.length?t`Explore music`:picks.every(pick=>pick.item.type==='album')?t`Featured albums`
    :picks.every(pick=>pick.item.type==='track')?t`Featured tracks`:t`Featured collections`;
  return <section className="oto-discover-entry" aria-labelledby="oto-discover-entry-title">
    <div className="oto-discover-row-head">
      <h3 id="oto-discover-entry-title" className="oto-discover-section-title">{title}</h3>
      <button type="button" className="oto-discover-row-link" onClick={onCatalogue}><Trans>Browse catalogue</Trans><FiArrowRight aria-hidden/></button>
    </div>
    {picks.length>0&&<>
      <div className="oto-discover-pick-grid" style={{'--discover-pick-count':picks.length} as React.CSSProperties}>{picks.map(({key,item,open,actions})=>{
        const title=item.title;
        return <CardContextMenu key={key} title={title} actions={actions} cinematic>
          <div className="oto-discover-pick">
            <button type="button" className="oto-discover-pick-target" onClick={open}>
              {item.artworkURL&&<MusicArtwork source={item.artworkURL} loading="lazy" target={768} className="oto-discover-pick-art"/>}
              <span className="oto-discover-pick-copy">
                <small>{item.type==='album'?<Trans>Album</Trans>:item.type==='track'?<Trans>Track</Trans>:<Trans>Playlist</Trans>}</small>
                <strong>{title}</strong>
              </span>
            </button>
            {!!actions?.length&&<AnimeCollectionMenu title={title} actions={actions} className="oto-discover-pick-more" cinematic/>}
          </div>
        </CardContextMenu>;
      })}</div>
    </>}
  </section>;
}
