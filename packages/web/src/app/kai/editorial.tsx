import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { MalAnimeLibrary } from '@/components/shell/mal-anime-library';
import { SeriesDiscovery } from '@/components/shell/series-discovery';
import { WatchAsianDrama } from '@/components/shell/watch-asian-drama';
import { TmdbSettings } from '@/components/shell/watch-setup-gate';
import { listAddonProfiles,loadWatchSetup } from '@/lib/hosts/shell/stremio';
import { navigate,to,versionsPath } from '@/lib/paths';
import { kaiEdition } from '@/lib/edition';
import { PageBody } from '@/components/shell/page';
import { usePageShown } from '@/lib/page-shown';
import { useSession } from '@/lib/jellyfin/session';
import { mergeRows,useResume,useNextUp } from '@/lib/jellyfin/queries';
import { Artwork } from '@/components/media/cards';
import { landscapeUrls } from '@/lib/artwork/urls';
import { itemTitle,itemSubtitle,progressOf,remainingMs } from '@/lib/format';
import { MovieGlyph } from '@/components/movie-icons';
import { TsugiIcon, TsugiWorkspaceSettingsIcon } from '@/components/tsugi-icons';
import { useKaiEditorialActions } from './editorial-actions';
import { KaiTaste } from './taste';
import '@/components/shell/watch-catalogue-board.css';
import './editorial.css';
import '@/components/shell/anime-hub.css';

const noSources:never[]=[];
const noOp=()=>{};

function KaiAnimeResume(){
  const {client}=useSession();
  const resume=useResume(),next=useNextUp();
  const items=mergeRows(resume.data?.Items,next.data?.Items).filter(item=>
    // eslint-disable-next-line lingui/no-unlocalized-strings -- Exact provider keys.
    ['AniList','Kitsu','MyAnimeList','AniDB'].some(key=>!!item.ProviderIds?.[key])||
    [...(item.Genres??[]),...(item.Tags??[])].some(name=>name.toLowerCase()==='anime')
  ).slice(0,4);
  return <section className="tsugi-anime-shelf tsugi-anime-resume-zone" data-ui="kai-anime-resume">
    <header className="tsugi-discover-section-head"><h2><Trans>Continue watching</Trans></h2>
      <button type="button" className="tsugi-watch-text-action" onClick={()=>navigate(to.history)}><Trans>AIO history</Trans><MovieGlyph name="forward"/></button>
    </header>
    {resume.isLoading||next.isLoading?<p role="status" className="tsugi-anime-empty"><Trans>Loading AIO watch state…</Trans></p>
      :resume.isError||next.isError?<p role="status" className="tsugi-anime-empty"><Trans>Some AIO watch state is unavailable.</Trans></p>:null}
    {items.length?<div className="tsugi-anime-resume-list">{items.map(item=>{
      const progress=progressOf(item),subtitle=itemSubtitle(item),minutesLeft=Math.ceil(remainingMs(item)/60000);
      const artwork=(width:number)=>landscapeUrls(client,item,{maxWidth:width});
      return <button key={item.Id} type="button" className="tsugi-anime-resume-row" onClick={()=>navigate(versionsPath(item))}>
        <span className="tsugi-anime-resume-art"><Artwork src={artwork} alt=""/><span className="tsugi-anime-play-float"><MovieGlyph name="tv"/></span></span>
        <span className="tsugi-anime-row-copy"><strong>{itemTitle(item)}</strong>{subtitle&&<small>{subtitle}</small>}
          {progress!==null&&<progress aria-label={t`Playback progress`} max={100} value={progress}/>}</span>
        <span className="tsugi-anime-air-strip" aria-hidden="true"><Artwork src={artwork} alt=""/></span>
        <span className="tsugi-anime-resume-time">{progress!==null?<Trans>{minutesLeft} min left</Trans>:<Trans>Up next</Trans>}</span>
      </button>;
    })}</div>:!resume.isLoading&&!next.isLoading&&<p className="tsugi-anime-empty"><Trans>No anime watch state was identified in AIO. Your other titles remain in AIO Home.</Trans></p>}
  </section>;
}

type EditorialActions=ReturnType<typeof useKaiEditorialActions>;
function KaiDrama({active,actions}:{active:boolean;actions:EditorialActions}){
  const [profile,setProfile]=React.useState<number>();
  const [configured,setConfigured]=React.useState<boolean>();
  const [configure,setConfigure]=React.useState(false);
  const [failed,setFailed]=React.useState(false);
  const [revision,retry]=React.useReducer(n=>n+1,0);
  React.useEffect(()=>{
    if(!active)return;
    let live=true;
    setFailed(false);
    void (async()=>{
      try{
        const {activeProfileId}=await listAddonProfiles();
        const status=await loadWatchSetup(activeProfileId);
        if(live){setProfile(activeProfileId);setConfigured(status.tmdbConnected);}
      }catch{if(live)setFailed(true);}
    })();
    return()=>{live=false;};
  },[active,revision]);
  if(failed)return <section data-ui="kai-drama-metadata-error"><p role="status"><Trans>Local TMDB metadata is unavailable in this installation.</Trans></p><button type="button" className="tsugi-discover-button" onClick={retry}><Trans>Retry</Trans></button></section>;
  if(!profile||configured===undefined)return <p role="status"><Trans>Loading drama metadata…</Trans></p>;
  // Metadata access only. No account import, addon install or direct Watch setup.
  if(!configured||configure)return <section data-ui="kai-drama-metadata">
    <header className="tsugi-discover-intro"><h1><Trans>Asian Drama metadata</Trans></h1>
      {configured&&<button type="button" className="tsugi-discover-button" onClick={()=>setConfigure(false)}><Trans>Back to Asian Drama</Trans></button>}
    </header>
    <p className="tsugi-watch-muted"><Trans>TMDB metadata and artwork are optional and separate from your AIO playback sources.</Trans></p>
    <TmdbSettings profileId={profile} onVerified={()=>{setConfigured(true);setConfigure(false);}}/>
  </section>;
  return <WatchAsianDrama profileId={profile} busy={actions.pending} detailOpen={!active} editorialTools={<div className="kai-drama-tools">
    <button className="tsugi-watch-text-action" type="button" aria-label={t`AIO favourites`} title={t`AIO favourites`} data-no-liquid-glass="" onClick={()=>navigate(to.favourites('Series'))}><TsugiIcon name="heart" aria-hidden="true"/></button>
    <button className="tsugi-watch-text-action" type="button" aria-label={t`TMDB metadata settings`} title={t`TMDB metadata settings`} data-no-liquid-glass="" onClick={()=>setConfigure(true)}><TsugiWorkspaceSettingsIcon aria-hidden="true"/></button>
  </div>}
    editorialOnly openTitle={actions.openTitle} cardActions={actions.cardActions}
    openHistory={()=>navigate(to.history)} openTmdb={()=>setConfigure(true)}
    // eslint-disable-next-line lingui/no-unlocalized-strings -- Jellyfin item type.
    openQueue={()=>navigate(to.favourites('Series'))} viewHistory={()=>navigate(to.history)}/>;
}
export function KaiEditorialPage({pane}:{pane:string}){
  const active=usePageShown();
  const actions=useKaiEditorialActions(active&&pane!=='taste');
  if(!kaiEdition)return null;
  return <PageBody className="min-w-0"><section data-ui="kai-editorial" data-kai-pane={pane} className="tsugi-watch-board min-w-0">
    {actions.notice&&<p role="status">{actions.notice}</p>}
    {pane==='anime'?<MalAnimeLibrary editorialOnly editorialResume={<KaiAnimeResume/>} editorialOpenLibrary={()=>navigate(to.favourites())}
      profileId={0} sources={noSources} busy={actions.pending} historyActive={active}
      run={work=>work()} openTitle={actions.openTitle} cardActions={actions.cardActions}
      openHistory={()=>navigate(to.history)} clearTitle={noOp} openAddons={()=>navigate(to.settings())}/>
      :pane==='discover'?<SeriesDiscovery active={active} busy={actions.pending} profileId={0} sources={noSources} following={noSources} openTitle={actions.openTitle} cardActions={actions.cardActions}/>
      :pane==='drama'?<KaiDrama active={active} actions={actions}/>
      :pane==='taste'?<KaiTaste active={active}/>
      :<p role="status"><Trans>Page unavailable.</Trans></p>}
  </section></PageBody>;
}
