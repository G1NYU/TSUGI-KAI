import { SelectionGlide } from '@/components/shell/selection-glide';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiArrowUpRight, FiMoreHorizontal, FiSearch } from 'react-icons/fi';
import { Artwork } from '@/components/media/cards';
import { CardActionDropdown, CardContextMenu, CardContextMenuHost, type CardContextAction } from '@/components/media/card-context-menu';
import { type WatchCollection, type WatchCollectionItem, type TmdbTitle, loadTmdbTitle } from '@/lib/hosts/shell/stremio';
import { watchImdbBackdrop } from '@/lib/hosts/shell/watch-artwork';
import { isWatchMovie } from '@/lib/hosts/shell/watch-identities';
import { watchLandscapeSources, watchPosterSources } from '@/lib/watch-poster-pattern';
import './watch-saved.css';

const key=(item:WatchCollectionItem)=>JSON.stringify([item.mediaType,item.id]);
const number=(value:number)=>String(value).padStart(2,'0');
const typeName=(type:string)=>isWatchMovie(type)?t`Movie`:type.startsWith('anime')?t`Anime`:t`Series`;
type Props={
  pane:WatchCollection; rows:WatchCollectionItem[]|undefined; headingId:string; profileId:number|undefined;
  hidden:boolean; disabled:boolean; posterPattern?:string;
  onOpen(item:WatchCollectionItem,opener?:HTMLElement):void;
  onChange(item:WatchCollectionItem,enabled:boolean,position?:number):Promise<boolean>;
  actions(item:WatchCollectionItem):CardContextAction[];
};

function SavedStage({item,profileId,posterPattern,disabled,onOpen}:{
  item:WatchCollectionItem;profileId:number|undefined;
  posterPattern?:string;disabled:boolean;onOpen:Props['onOpen'];
}){
  const [detail,setDetail]=React.useState<TmdbTitle>();
  React.useEffect(()=>{
    if(profileId===undefined||!['movie','series'].includes(item.mediaType)||!/^(tt[0-9]{1,12}|tmdb:(movie|tv):[1-9][0-9]{0,9})$/.test(item.id))return;
    let live=true;
    void loadTmdbTitle(profileId,item.mediaType,item.id).then(result=>{if(live)setDetail(result);},()=>{});
    return ()=>{live=false;};
  },[profileId,item.id,item.mediaType]);
  const backdrop=watchLandscapeSources(item,posterPattern,item.background,detail?.background,watchImdbBackdrop(item.id),...watchPosterSources(item,posterPattern,detail?.poster));
  const year=detail?.releaseInfo?.match(/^\d{4}/)?.[0];
  return <section className="tsugi-saved-stage" data-ui="watch-saved-stage" aria-label={t`Selected title`}>
    <div className="tsugi-saved-projection" aria-hidden="true"><Artwork src={backdrop} alt="" eager/></div>
    <div className="tsugi-saved-feature-copy">
      <h4 aria-live="polite">{item.name}</h4>
      <p className="tsugi-saved-feature-meta">{[typeName(item.mediaType),year].filter(Boolean).join(' · ')}</p>
      {detail?.description&&<p className="tsugi-saved-synopsis">{detail.description}</p>}
      <button type="button" className="tsugi-saved-open" data-ui="watch-saved-open" disabled={disabled} onClick={event=>onOpen(item,event.currentTarget)}><Trans>Open title</Trans><span className="tsugi-saved-open-glyph" aria-hidden="true"><FiArrowUpRight/><FiArrowUpRight/></span></button>
    </div>
  </section>;
}

export function WatchSaved({pane,rows,headingId,profileId,hidden,disabled,posterPattern,onOpen,onChange,actions}:Props){
  const [focusTitle,setFocusTitle]=React.useState('');
  const [filter,setFilter]=React.useState<'all'|'movies'|'series'>('all');
  const [query,setQuery]=React.useState('');
  const [removed,setRemoved]=React.useState<{item:WatchCollectionItem;position:number}>();
  const root=React.useRef<HTMLElement>(null);
  const processing=React.useRef(false);
  const needle=query.trim().toLocaleLowerCase();
  const shown=rows?.filter(item=>(filter==='all'||isWatchMovie(item.mediaType)===(filter==='movies'))&&item.name.toLocaleLowerCase().includes(needle))??[];
  const item=shown.find(row=>key(row)===focusTitle)??(pane==='favorites'&&!focusTitle?shown.at(-1):shown[0]);
  const selection=item?key(item):null;
  const order=new Map(rows?.map((row,position)=>[key(row),position]));
  function focusRow(row?:WatchCollectionItem){
    requestAnimationFrame(()=>{
      if(!root.current||root.current.hidden)return;
      const target=row?Array.from(root.current.querySelectorAll<HTMLButtonElement>('[data-ui="watch-saved-select"]')).find(control=>control.dataset.savedKey===key(row)):null;
      (target??document.getElementById(headingId))?.focus();
    });
  }
  function selectTile(rowKey:string,event:React.MouseEvent<HTMLButtonElement>){
    setFocusTitle(rowKey);
    if(!event.detail||!matchMedia('(max-width:820px)').matches)return;
    requestAnimationFrame(()=>{
      const stage=root.current?.querySelector<HTMLElement>('[data-ui="watch-saved-stage"]');
      const control=stage?.querySelector<HTMLButtonElement>('[data-ui="watch-saved-open"]');
      control?.focus({preventScroll:true});
      stage?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    });
  }
  async function change(row:WatchCollectionItem,enabled:boolean){
    if(processing.current)return;
    const position=enabled?removed?.position:order.get(key(row));
    if(position===undefined)return;
    processing.current=true;
    const index=shown.indexOf(row);
    try{
      if(await onChange(row,enabled,enabled?position:undefined)){
        setRemoved(enabled?undefined:{item:row,position});
        focusRow(enabled?row:shown[index+1]??shown[index-1]);
      }
    }finally{processing.current=false;}
  }
  const filters=<div className="tsugi-saved-tools">
    <div className="tsugi-saved-filters" data-selection-glide="pill" role="group" aria-label={t`Filter by title type`}>{([
      ['all',t`All titles`],['movies',t`Movies`],['series',t`Series`],
    ] as const).map(([id,label])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}<SelectionGlide kind="pill" selection={filter} keyboard/></div>
    <label className="tsugi-saved-search"><FiSearch aria-hidden/><input type="search" value={query} onChange={event=>setQuery(event.target.value)} aria-label={t`Search saved titles`} placeholder={t`Find a title`}/></label>
  </div>;
  const stage=item&&<SavedStage key={selection} item={item} profileId={profileId} posterPattern={posterPattern} disabled={disabled} onOpen={onOpen}/>;
  const List=pane==='queue'?'ol':'ul';
  const entries=<CardContextMenuHost><List className="tsugi-saved-entries" role="list">{shown.map(row=>{
    const rowKey=key(row),position=(order.get(rowKey)??0)+1,name=row.name;
    const rowActions:CardContextAction[]=[
      {id:'open',label:t`Open title`,run:()=>onOpen(row),runWithOpener:opener=>onOpen(row,opener)},
      ...actions(row).filter(action=>action.id!==pane),
      {id:'remove',label:pane==='favorites'?t`Remove from favorites`:t`Remove from queue`,destructive:true,run:()=>void change(row,false)},
    ];
    const artwork=pane==='favorites'?watchPosterSources(row,posterPattern):watchLandscapeSources(row,posterPattern,row.background,...watchPosterSources(row,posterPattern));
    return <li key={rowKey} value={pane==='queue'?position:undefined} className="tsugi-saved-entry" data-selected={selection===rowKey||undefined}>
      <CardContextMenu title={row.name} actions={rowActions} disabled={disabled} cinematic>
        <button type="button" data-ui="watch-saved-select" data-saved-key={rowKey} className="tsugi-saved-tile" disabled={disabled} aria-pressed={selection===rowKey} aria-label={t`Preview ${name}`} onClick={event=>selectTile(rowKey,event)}>
          {pane==='queue'&&<span className="tsugi-saved-ordinal" aria-hidden="true">{number(position)}</span>}
          <span className="tsugi-saved-art" data-ui="watch-saved-art"><Artwork src={artwork} alt=""/></span>
          <span className="tsugi-saved-caption"><strong>{row.name}</strong><small>{typeName(row.mediaType)}</small></span>
        </button>
      </CardContextMenu>
      <CardActionDropdown title={row.name} actions={rowActions} disabled={disabled} align="end" cinematic ui="watch-saved-menu" trigger={<button type="button" className="tsugi-saved-options" data-ui="watch-saved-options" aria-label={t`Options for ${name}`} disabled={disabled}><FiMoreHorizontal aria-hidden/></button>}/>
    </li>;
  })}</List></CardContextMenuHost>;
  const empty=!rows?<p role="status"><Trans>Loading your library…</Trans></p>:!rows.length?
    <p>{pane==='favorites'?t`Save the titles you love from their details page.`:t`Add movies and series to watch next from their details page.`}</p>:
    !shown.length?<p role="status"><Trans>No titles match your filters.</Trans></p>:null;
  const count=rows?.length??0,removedName=removed?.item.name;
  const toolbar=count>0&&<div className="tsugi-saved-toolbar">
    <span className="tsugi-saved-count">{count===1?<Trans>1 title</Trans>:<Trans>{count} titles</Trans>}</span>{filters}
  </div>;
  return <section ref={root} hidden={hidden} className="tsugi-watch-saved" data-ui="watch-collection" data-saved-layout={pane} aria-labelledby={headingId}>
    {pane==='favorites'?<>
      {stage}
      {toolbar}
      {empty??entries}
    </>:<>
      {toolbar}
      {empty??<div className="tsugi-saved-board">{stage}<div className="tsugi-saved-program" data-ui="watch-saved-program">
        <h4><Trans>Watch order</Trans></h4>{entries}
      </div></div>}
    </>}
    {removed&&<div className="tsugi-saved-undo"><span role="status"><Trans>Removed: {removedName}</Trans></span><button type="button" disabled={disabled} onClick={()=>void change(removed.item,true)}><Trans>Undo</Trans></button></div>}
  </section>;
}
