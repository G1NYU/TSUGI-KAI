import { kaiEdition } from '@/lib/edition';
import React from 'react';
import { useHomeBackground } from '@/lib/home-background';
import { UpNext } from './up-next';
import { t } from '@lingui/core/macro';
import { Plural, Trans } from '@lingui/react/macro';
import { FiArrowRight, FiCheck, FiClock, FiLayers, FiPlay, FiPlayCircle, FiUser } from 'react-icons/fi';
import { TsugiBrand, TsugiMediaIcon } from '@/components/tsugi-brand';
import { VideoText } from '@/components/video-text';
import { HubDock } from '@/components/hub-dock';
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import { TsugiAppSettingsIcon } from '@/components/tsugi-icons';
import { isStartupArea, readStartupArea, saveStartupArea, useDesktopArea } from '@/lib/desktop-area';
import { storage } from '@/lib/storage';
import { completeIntroduction, FirstBootAppearance, hasCompletedIntroduction } from './first-boot-appearance';
import './worlds.css';
import './home-desk.css';
import { deskOceanArt, deskOceanStyle } from '@/components/shell/ocean-desk';
import { TsugiReleaseShortcut } from '@/components/shell/tsugi-release-settings';
import { HomeMediaDesk } from './home-media-desk';
import { HomePointerLight } from './home-pointer-light';
import { HomePointerGlow } from './home-pointer-glow';
import { localGradientArtwork } from '@/components/local-gradient-art';
import { useHomeResumeLibrary } from './home-resume-library';
import { shellDownloads } from '@/lib/hosts/shell/downloads';

type World = 'video' | 'music' | 'read' | 'vault';
type Preferences = { name: string; favorites: World[]; stillArtwork: boolean };
const key = 'tsugi-home-personalization-v1';
const ids: World[] = ['video', 'music', 'read', 'vault'];
const worldArtwork:Record<World,string>={video:'/design/launch/world-video-redesign.webp',music:'/design/launch/world-music-redesign.webp',read:'/design/launch/world-read-redesign.webp',vault:'/design/launch/world-vault-redesign.webp'};
function readPreferences(): Preferences {
  const saved = storage.get<Partial<Preferences>>(key);
  const favorites = saved?.favorites;
  return { name: typeof saved?.name === 'string' ? saved.name.slice(0, 28) : '',
    favorites: Array.isArray(favorites) ? ids.filter(id => favorites.includes(id)) : [...ids],
    stillArtwork: saved?.stillArtwork === true };
}

/** Distinct first launch, optional personalization, and returning home. */
export function DesktopLandingPage({ openVideo, openWatch, openMusic, openRead, openVault }: {
  openVideo(): void; openWatch?: (profileId?: number) => void; openMusic(): void; openRead?: () => void; openVault?: () => void;
}) {
  const desktopArea = useDesktopArea();
  const compact = useMediaQuery('(max-width: 780px)');
  // Home's compact cards may scroll the shared document a long way. Clear
  // that outgoing offset on unmount; each workspace still
  // owns its own content scroll and in-workspace history.
  React.useLayoutEffect(() => () => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, []);
  const [upNextOpen, setUpNextOpen] = React.useState(false);
  const [introRevisit,setIntroRevisit]=React.useState(0);
  const [introProfile,setIntroProfile]=React.useState<number>();
  const [welcome,setWelcome]=React.useState(()=>!!openVault&&!hasCompletedIntroduction());
  const background = useHomeBackground(!welcome);
  const [preferences,setPreferences]=React.useState(readPreferences);
  const [startup,setStartup]=React.useState(readStartupArea);
  const [downloadCount,setDownloadCount]=React.useState<number>();
  const hubsNav=React.useRef<HTMLElement>(null);
  const desk=React.useRef<HTMLElement>(null);
  const library=useHomeResumeLibrary(!welcome||upNextOpen,introProfile);
  const openUpNext=()=>{library.refresh();setUpNextOpen(true);};
  React.useEffect(()=>{
    if(welcome||!openVault)return;
    const unsubscribe=shellDownloads.subscribe(event=>{
      if(event.type==='state')setDownloadCount(event.persistence_error===undefined?event.jobs.filter(row=>row.state==='done'&&!!row.vault_title).length:undefined);
    });
    shellDownloads.list();
    return unsubscribe;
  },[welcome,openVault]);
  const sections = [
    { id: 'video' as const, label: kaiEdition ? t`AIOStreams` : t({ id: 'Movies & TV', message: 'Movies & TV' }), detail: t`Movies, series & anime`, open: () => openWatch ? openWatch(introProfile) : openVideo() },
    { id: 'music' as const, label: t({ id: 'Music', message: 'Music' }), detail: t`Albums, playlists & radio`, open: openMusic },
    ...(openRead ? [{ id: 'read' as const, label: t({ id: 'Read', message: 'Read' }), detail: t`Manga, ebooks & novels`, open: openRead }] : []),
    ...(openVault ? [{ id: 'vault' as const, label: t({ id: 'Vault', message: 'Vault' }), detail: t`Downloads & local files`, open: openVault }] : []),
  ];
  const worlds = welcome ? sections : [...sections].sort((a, b) => Number(preferences.favorites.includes(b.id)) - Number(preferences.favorites.includes(a.id)));
  const displayName = preferences.name.trim();
  const personalize = () => { setStartup(readStartupArea()); setIntroRevisit(value => value + 1); };
  const explore = () => { completeIntroduction(); setWelcome(false); };
  const enter = (open: () => void) => { if (welcome) explore(); open(); };
  function update(next: Preferences) { setPreferences(next); storage.set(key, next); }
  const personalization = <section className="tsugi-world-personalization" aria-label={t`Personalize your home`}>
    <label htmlFor="tsugi-home-name"><FiUser aria-hidden/><span><Trans>What should we call you?</Trans> <small><Trans>Optional</Trans></small></span></label>
    <input id="tsugi-home-name" className="tsugi-read-input" value={preferences.name} maxLength={28} placeholder={t`Your name`} onChange={event => update({ ...preferences, name: event.target.value })}/>
    <strong><FiLayers aria-hidden/><Trans>What would you like to see first?</Trans></strong>
    <div className="tsugi-world-choices">{sections.map(({ id, label }) => {
      const selected = preferences.favorites.includes(id);
      return <button key={id} type="button" aria-label={label} aria-pressed={selected} onClick={() => update({ ...preferences, favorites: selected ? preferences.favorites.filter(value => value !== id) : [...preferences.favorites, id] })}>
        <img src={worldArtwork[id]} alt="" decoding="async"/><TsugiMediaIcon area={id}/><span>{label}</span>{selected && <span className="tsugi-world-choice-check"><FiCheck aria-hidden/></span>}
      </button>;
    })}</div>
    <p><Trans>Favorites appear first in your home. Every available world stays accessible.</Trans></p>
    <label htmlFor="tsugi-home-start"><FiPlayCircle aria-hidden/><Trans>Start each visit in</Trans></label>
    <select id="tsugi-home-start" className="tsugi-read-input" value={startup} onChange={event => {
      const value = event.target.value;
      if (isStartupArea(value)) { saveStartupArea(value); setStartup(value); }
    }}>
      <option value="auto"><Trans>Automatic</Trans></option><option value="welcome"><Trans>Home hub</Trans></option>
      {sections.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select>
    <label className="tsugi-world-motion"><input type="checkbox" checked={preferences.stillArtwork} onChange={event => update({ ...preferences, stillArtwork: event.target.checked })}/><Trans>Keep welcome artwork still</Trans></label>
    <p><Trans>Set up your streaming connections to watch movies and anime. Other services can be configured whenever you are ready.</Trans></p>
  </section>;
  const dock = <nav ref={hubsNav} className="dock" aria-label={t({id:'Media sections',message:'Media sections'})}>
        {!welcome&&<HomePointerLight desk={desk} still={preferences.stillArtwork}/>}
        <HubDock still={preferences.stillArtwork} destinations={worlds.map(world => ({...world, open: () => enter(world.open)}))}/>
      </nav>;
  const enterMovies=()=>enter(()=>openWatch?openWatch(introProfile):openVideo());
  return <main ref={desk} data-page="desktop-landing" data-view={welcome?'welcome':'home'} data-motion={preferences.stillArtwork?'still':undefined} className="tsugi-home-desk tsugi-ocean-desk"
    data-desk-wallpaper={welcome?undefined:background?'custom':'ocean'}
    style={welcome?undefined:background?{'--home-ocean-art':`url("${background}")`} as React.CSSProperties:deskOceanStyle}>
    {!welcome&&<HomePointerGlow desk={desk} still={preferences.stillArtwork}/>}
    {openVault&&<FirstBootAppearance manual revisit={introRevisit} onProfileSelected={setIntroProfile} onFinished={()=>setWelcome(false)} appearanceExtra={personalization} stillArtwork={preferences.stillArtwork}/>}
    {desktopArea?.openResume&&<UpNext open={upNextOpen} onClose={()=>setUpNextOpen(false)} library={library}/>}
    <header className="mast"><div className="mast-inner tsugi-world-topbar">
      <div className="identity"><button type="button" className="tsugi" aria-label={t`Tsugi Home`} onClick={()=>window.scrollTo({top:0,behavior:'instant'})}><TsugiBrand/></button><span className="crumb"><Trans>Home</Trans></span></div>
      <nav className="tools tsugi-world-toolbar" aria-label={t`App utilities`}>
        {openVault&&<button type="button" className="tool" onClick={personalize}><FiPlay aria-hidden/><Trans id="Introduction">Introduction</Trans></button>}
        {desktopArea?.openResume&&<button type="button" className="tool" onClick={openUpNext}><FiClock aria-hidden/><Trans>Up next</Trans></button>}
        <TsugiReleaseShortcut className="tool"/>
        {desktopArea&&<button type="button" className="tool" onClick={desktopArea.openSettings}><TsugiAppSettingsIcon/><Trans id="App settings">App settings</Trans></button>}
      </nav>
    </div></header>
    <div className="shell">
      <div className="titlebar"><div><h1><Trans>Home</Trans><span className="dot" aria-hidden>.</span></h1>
        <p>{welcome?<Trans>Start with the media you came for.</Trans>:displayName?<Trans>Welcome back, {displayName}.</Trans>:<Trans>Your library, right where you left it.</Trans>}</p></div></div>
      {!welcome&&compact&&dock}
      {welcome?<section className="firstrun tsugi-world-hero" data-ui="tsugi-world-hero" aria-labelledby="home-welcome-title">
        <img src={deskOceanArt} alt="" decoding="async" className="home-welcome-art"/>
        <div><span className="kicker"><Trans>Welcome to Tsugi.</Trans></span><h2 id="home-welcome-title"><VideoText scene="welcome" still={preferences.stillArtwork}><Trans>Make yourself at home.</Trans></VideoText></h2>
          <p><Trans>Start in Movies &amp; TV, Music, Read or Vault. What you play or open will appear here next time.</Trans></p>
          <div className="actions"><button type="button" className="primary" onClick={personalize}><Trans>Make it yours</Trans><FiArrowRight aria-hidden/></button>
            <button type="button" className="secondary" onClick={()=>{explore();requestAnimationFrame(()=>hubsNav.current?.querySelector('button')?.focus());}}><Trans>Explore first</Trans></button></div></div>
      </section>:<HomeMediaDesk still={preferences.stillArtwork} library={library} onMovies={enterMovies} onOpen={desktopArea?.openResume} onUpNext={openUpNext}/>}
      {(welcome||!compact)&&dock}
      {!welcome&&openVault&&<section className="vault tsugi-world-discovery" style={{'--vault':`url('${localGradientArtwork('/design/launch/vault-archive.webp')}')`} as React.CSSProperties} aria-labelledby="home-vault-title">
        <div className="vault-copy"><span className="hub-icon"><TsugiMediaIcon area="vault" aria-hidden/></span><div><h2 id="home-vault-title"><Trans>Vault downloads</Trans></h2>
          <p>{downloadCount?<Plural value={downloadCount} one="# file saved locally. Open your download queue." other="# files saved locally. Open your download queue."/>:<Trans>Open your download queue and local files.</Trans>}</p></div></div>
        <button type="button" className="secondary" data-surface-finish="glass-pill" onClick={()=>enter(openVault)}><Trans>Manage downloads</Trans><FiArrowRight aria-hidden/></button>
      </section>}
    </div>
  </main>;
}
