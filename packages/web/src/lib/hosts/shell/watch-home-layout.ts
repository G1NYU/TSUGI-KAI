/* eslint-disable lingui/no-unlocalized-strings -- internal section identifiers and storage keys. */
export const homeProviders={
  netflix:'Netflix','apple-tv':'Apple TV',hulu:'Hulu','hbo-max':'HBO Max','prime-video':'Prime Video','disney-plus':'Disney+',
  crunchyroll:'Crunchyroll','mgm-plus':'MGM+','paramount-plus':'Paramount+',peacock:'Peacock',starz:'STARZ',shudder:'Shudder',
} as const;
export type HomeProvider=keyof typeof homeProviders;
export const homeProviderIds=Object.keys(homeProviders) as HomeProvider[];
export const isHomeProvider=(value:unknown):value is HomeProvider=>typeof value==='string'&&Object.hasOwn(homeProviders,value);
export const homeGenres=['action','adventure','animation','anime','comedy','crime','documentary','drama','family','fantasy'] as const;
export type HomeGenre=typeof homeGenres[number];
export type HomeDiscovery='new'|'trending'|'top'|HomeGenre;
export type HomeWatchFilter='all'|'movie'|'series';
export type HomeCollectionGroup='discover-collections'|'streaming-services'|'genre-collections';
export const homeCollectionGroups=['discover-collections','streaming-services','genre-collections'] as const;
export const isHomeCollectionGroup=(value:unknown):value is HomeCollectionGroup=>homeCollectionGroups.includes(value as HomeCollectionGroup);
export type HomeSection='resume'|'next'|'movie'|'series'|HomeCollectionGroup;
export type WatchHomeLayout={orderVersion:2;order:HomeSection[];hidden:HomeSection[];hero:boolean;controlsVisible:boolean;region?:string;unpinned?:HomeCollectionGroup[]};
const sections:readonly HomeSection[]=[...homeCollectionGroups,'resume','next','movie','series'];
const legacyDefaultOrder:readonly HomeSection[]=['resume','next',...homeCollectionGroups,'movie','series'];
const defaultOrder:readonly HomeSection[]=['resume','streaming-services','next','discover-collections','genre-collections','movie','series'];
const isSection=(value:unknown):value is HomeSection=>sections.includes(value as HomeSection);
export function normalizeWatchHomeLayout(value:unknown):WatchHomeLayout{
  const row=value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
  const order=Array.isArray(row.order)?[...new Set(row.order.filter(isSection))]:[];
  // Default only: don't hide a shelf on profiles that already saved their layout.
  const hidden:HomeSection[]=Array.isArray(row.hidden)?[...new Set(row.hidden.filter(isSection))]:order.length?[]:['next'];
  const unpinned=Array.isArray(row.unpinned)?[...new Set(row.unpinned.filter(isHomeCollectionGroup))]:[];
  const legacy=row.orderVersion!==2&&order.length>0;
  let restored=order.length?[...order,...sections.filter(section=>!order.includes(section))]:[...defaultOrder];
  if(legacy){
    // Reconstruct the old visible order once, including rows not yet in the
    // stored order. In new layouts, pinning never overrides a chosen order.
    restored=[...order,...legacyDefaultOrder.filter(section=>!order.includes(section))];
    for(const group of homeCollectionGroups){
      if(order.includes(group))continue;
      restored.splice(restored.indexOf(group),1);
      const firstFeed=restored.findIndex(section=>section==='movie'||section==='series');
      restored.splice(firstFeed,0,group);
    }
  }
  if(order.length&&!order.includes('next')){
    restored.splice(restored.indexOf('next'),1);
    restored.splice(restored.indexOf('resume')+1,0,'next');
  }
  if(legacy){
    const pinned=(section:HomeSection)=>isHomeCollectionGroup(section)&&!unpinned.includes(section);
    restored=[...restored.filter(pinned),...restored.filter(section=>!pinned(section))];
  }
  return {orderVersion:2,order:restored,hidden,hero:row.hero!==false,controlsVisible:row.controlsVisible!==false,...(unpinned.length?{unpinned}:{}),
    ...(typeof row.region==='string'&&/^[A-Z]{2}$/.test(row.region)?{region:row.region}:{})};
}
export function moveWatchHomeSection(layout:WatchHomeLayout,section:HomeSection,delta:-1|1):WatchHomeLayout{
  const order=[...layout.order],index=order.indexOf(section),target=index+delta;
  if(index<0||target<0||target>=order.length)return layout;
  [order[index],order[target]]=[order[target],order[index]];
  return {...layout,order};
}
export function placeWatchHomeSection(layout:WatchHomeLayout,section:HomeSection,anchor:HomeSection,edge:'before'|'after'):WatchHomeLayout{
  if(section===anchor||!layout.order.includes(section)||!layout.order.includes(anchor))return layout;
  const order=layout.order.filter(value=>value!==section);
  order.splice(order.indexOf(anchor)+(edge==='after'?1:0),0,section);
  return order.every((value,index)=>value===layout.order[index])?layout:{...layout,order};
}
export function toggleWatchHomePin(layout:WatchHomeLayout,group:HomeCollectionGroup):WatchHomeLayout{
  const {unpinned,...base}=layout;
  const next=unpinned?.includes(group)?unpinned.filter(value=>value!==group):[...(unpinned??[]),group];
  return next.length?{...base,unpinned:next}:base;
}
export function toggleWatchHomeSection(layout:WatchHomeLayout,section:HomeSection):WatchHomeLayout{
  return {...layout,hidden:layout.hidden.includes(section)?layout.hidden.filter(value=>value!==section):[...layout.hidden,section]};
}
function key(profileId:number){
  if(!Number.isSafeInteger(profileId)||profileId<1)throw new Error('invalid profile');
  return 'tsugi-watch-home-layout-v1:'+profileId;
}
export function readWatchHomeLayout(profileId:number):WatchHomeLayout{
  try{return normalizeWatchHomeLayout(JSON.parse(localStorage.getItem(key(profileId))??'null'));}catch{return normalizeWatchHomeLayout(null);}
}
export function writeWatchHomeLayout(profileId:number,value:WatchHomeLayout|null){
  const name=key(profileId);
  const serialized=value===null?null:JSON.stringify(normalizeWatchHomeLayout(value));
  if(serialized===null)localStorage.removeItem(name);
  else localStorage.setItem(name,serialized);
  if(localStorage.getItem(name)!==serialized)throw new Error('home layout not saved');
}
