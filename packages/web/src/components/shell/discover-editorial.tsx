import { WatchRatingBadges } from './watch-rating-badges';
import { ProviderRating } from '@/components/provider-mark';
import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { Artwork, PosterArtworkOverlay } from '@/components/media/cards';
import { CardContextMenu,type CardContextAction } from '@/components/media/card-context-menu';
import { MovieGlyph } from '@/components/movie-icons';
import { watchLandscapeSources, watchPosterSources } from '@/lib/watch-poster-pattern';
import { watchImdbBackdrop } from '@/lib/hosts/shell/watch-artwork';
import { loadTmdbTitle,type TmdbTitle,type CatalogPage } from '@/lib/hosts/shell/stremio';
import type { TvmazeGenreInfo,TvmazeHighlight,SeriesCategory,TvmazeStatus } from '@/lib/hosts/shell/tvmaze';

type Item=CatalogPage['items'][number];
// Inspect the actual decoded image, so native landscape art remains full bleed
// and portrait-only providers get an uncropped cover without another request.
function DiscoverArtwork({sources,eager=false}:{sources:string[];eager?:boolean}) {
  return <div className="tsugi-discover-art" onLoadCapture={event=>{
    const image=event.target;
    if(image instanceof HTMLImageElement && image.naturalWidth>0)event.currentTarget.toggleAttribute('data-portrait',image.naturalHeight>image.naturalWidth);
  }}><Artwork nativeImage eager={eager} src={sources} alt=""/></div>;
}
type Shared={busy:boolean;posterPattern?:string;cardActions?(item:Item):CardContextAction[];openTitle(item:Item):void};
const statusLabel=(status:TvmazeStatus)=>({Running:t`Running`,Ended:t`Ended`,'To Be Determined':t`To be determined`,'In Development':t`In development`})[status];

function DiscoverMeta({item,info,showRating=true}:{item:Item;info?:TvmazeGenreInfo;showRating?:boolean}){
  return <div className="tsugi-discover-meta">
    {showRating&&!!info?.rating&&<span className="tsugi-discover-rating"><ProviderRating provider="tvmaze" label={t`TVmaze`} value={info.rating.toFixed(1)}/></span>}
    {item.releaseInfo&&<span>{item.releaseInfo.slice(0,4)}</span>}
    {!!info?.genres.length&&<span>{info.genres.slice(0,2).join(' · ')}</span>}
  </div>;
}
function QueueButton({item,cardActions}:{item:Item;cardActions?:Shared['cardActions']}){
  const action=cardActions?.(item).find(entry=>entry.id==='queue');
  if(!action)return null;
  return <button type="button" className="tsugi-discover-icon tsugi-discover-save" aria-pressed={action.selected} disabled={action.disabled} onClick={action.run} aria-label={action.label} title={action.label}><MovieGlyph name={action.selected?'list':'add'}/></button>;
}
export function DiscoverEditorial({features,info,profileId,active,busy,posterPattern,cardActions,openTitle,moods,onMood,showEditorial,controls,intro,notice,children}:{children:React.ReactNode;intro:React.ReactNode;notice?:React.ReactNode;features:TvmazeHighlight[];info:Record<string,TvmazeGenreInfo>;profileId:number;active:boolean;showEditorial:boolean;controls:React.ReactNode;moods:{genre:SeriesCategory;item?:Item;artItem?:Item}[];onMood(genre:SeriesCategory):void}&Shared){
  const [metadata,setMetadata]=React.useState<Record<string,TmdbTitle>>({});
  React.useEffect(()=>{
    if(!active||profileId<=0)return;
    let current=true;
    // Existing profile-scoped route, bounded to the three editorial titles.
    void (async()=>{for(const {item} of features){
      if(!current)return;
      try{const title=await loadTmdbTitle(profileId,item.mediaType,item.id);if(current)setMetadata(old=>({...old,[item.id]:title}));}catch{/* Provider artwork remains the fallback. */}
    }})();
    return()=>{current=false;};
  },[active,features,profileId]);
  const labels:Record<TvmazeHighlight['kind'],string>={spotlight:t`The spotlight`,new:t`New & noteworthy`,late:t`The late night pick`};
  const moodLabels:Partial<Record<SeriesCategory,{title:string;subtitle:string}>>={
    action:{title:t`Adrenaline`,subtitle:t`Action & adventure`},
    mystery:{title:t`After hours`,subtitle:t`Mystery`},
    drama:{title:t`A quiet moment`,subtitle:t`Drama`},
    fantasy:{title:t`Other worlds`,subtitle:t`Fantasy`}
  };
  const renderFeature=({kind,item}:TvmazeHighlight,lead=false)=>{
    const details=metadata[item.id],name=item.name;
    return <article key={item.id} className="tsugi-discover-feature" data-lead={lead||undefined}>
      <DiscoverArtwork eager sources={[details?.background,item.background,watchImdbBackdrop(item.id),...watchPosterSources(item,posterPattern,details?.poster)].filter((value):value is string=>!!value)}/>
      <CardContextMenu title={name} actions={cardActions?.(item)} disabled={busy}><button type="button" className="tsugi-discover-feature-hit" aria-label={t`Explore ${name}`} disabled={busy} onClick={()=>openTitle(item)}/></CardContextMenu>
      {!lead&&<span className="tsugi-discover-edition">{labels[kind]}</span>}
      <div className="tsugi-discover-feature-copy">
        {lead&&<span className="tsugi-discover-edition">{labels[kind]}</span>}
        <DiscoverMeta item={item} info={info[item.id]}/><h2>{name}</h2>
        {lead&&<>{(details?.description||item.description)&&<p>{details?.description??item.description}</p>}<div className="tsugi-discover-actions">
          <button type="button" className="tsugi-discover-button tsugi-discover-primary" disabled={busy} onClick={()=>openTitle(item)}><MovieGlyph name="tv"/><Trans>Explore series</Trans></button>
          <QueueButton item={item} cardActions={cardActions}/>
        </div></>}
      </div>
    </article>;
  };
  return <>
    {showEditorial&&features.length>0?<section className="tsugi-discover-hero" data-ui="watch-discover-hero" aria-label={labels.spotlight}>
      {intro}
      {renderFeature(features[0],true)}
    </section>:intro}
    {notice}
    <section className="tsugi-discover-moods" data-has-moods={showEditorial||undefined}>
      <header className="tsugi-discover-section-head tsugi-discover-browse-head">{showEditorial&&<h2><Trans>Browse by mood</Trans></h2>}{controls}</header>
      {showEditorial&&<div className="tsugi-discover-mood-grid" data-ui="watch-discover-moods">
        {moods.map(({genre,item,artItem})=>{
          const label=moodLabels[genre];if(!label)return null;
          return <button key={genre} type="button" data-mood={genre} className="tsugi-discover-mood" disabled={busy||!item} onClick={()=>onMood(genre)}>
            {artItem&&<DiscoverArtwork sources={watchLandscapeSources(artItem,posterPattern,artItem.background,watchImdbBackdrop(artItem.id),...watchPosterSources(artItem))}/>}
            <MovieGlyph name="forward"/><strong>{label.title}</strong><small>{label.subtitle}</small>
          </button>;
        })}
      </div>}
    </section>
    {children}
    {showEditorial&&features.length>1&&<section className="tsugi-discover-highlights" data-ui="watch-discover-bento" aria-label={t`Featured discoveries`}>
      {features.slice(1).map(feature=>renderFeature(feature))}
    </section>}
  </>;
}
export function DiscoverTile({item,info,rank,busy,posterPattern,cardActions,openTitle}:{item:Item;info?:TvmazeGenreInfo;rank?:number}&Shared){
  return <article className="tsugi-discover-tile" data-ui="watch-discover-tile">
    <CardContextMenu title={item.name} actions={cardActions?.(item)} disabled={busy}>
      <button type="button" className="tsugi-discover-tile-main" aria-label={item.name} disabled={busy} onClick={()=>openTitle(item)}>
        <div className="tsugi-discover-tile-art"><DiscoverArtwork sources={watchLandscapeSources(item,posterPattern,item.background,watchImdbBackdrop(item.id),...watchPosterSources(item))}/>
          {info?.status&&<span className="tsugi-discover-edition">{statusLabel(info.status)}</span>}
          {rank!==undefined&&<span className="tsugi-discover-rank" aria-hidden="true">{String(rank).padStart(2,'0')}</span>}
          <PosterArtworkOverlay badges={<WatchRatingBadges item={{...item,tvmazeRating:info?.rating}} onArtwork/>}/>
        </div>
        <div className="tsugi-discover-tile-copy"><h3>{item.name}</h3><DiscoverMeta item={item} info={info} showRating={false}/>{item.description&&<p>{item.description}</p>}</div>
      </button>
    </CardContextMenu>
    <QueueButton item={item} cardActions={cardActions}/>
  </article>;
}
