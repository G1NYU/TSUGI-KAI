import { parseAmvCollection, readWatchAmvs, type WatchAmv } from '../amv-collection';
import { decodeSavedStarterThemes } from '../music/anime-starters';
import { ANIME_THEMES_SAVED_KEY, ANIME_THEME_CREDIT_SAVED_KEY, animeThemeKey, decodeSavedAnimeThemes, encodeSavedAnimeThemes, type SavedAnimeTheme } from '../music/anime-themes';

export const ANIME_MUSIC_PORTABLE_LIMIT = 520 * 1024;
export const AMV_PORTABLE_LIMIT = 520 * 1024;
type Store = Pick<Storage,'getItem'|'setItem'|'removeItem'>;
type PortableTheme = Omit<SavedAnimeTheme,'artwork'>;
export type AnimeMusicPortable = { format:'tsugi-anime-music-saves'; version:1; themes:PortableTheme[]; starterCredits:string[] };
export type AmvPortable = { format:'tsugi-amv-bookmarks'; version:1; rows:WatchAmv[] };

function object(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('portable-catalogue-format');
  return value as Record<string,unknown>;
}
function closed(value:Record<string,unknown>,keys:string[]){
  if(Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))throw Error('portable-catalogue-fields');
}
function read(text:string, max:number){
  if (text.length>max || new TextEncoder().encode(text).length>max)throw Error('portable-catalogue-size');
  return object(JSON.parse(text));
}
function themeRows(value:unknown, portable:boolean):PortableTheme[]{
  if(!Array.isArray(value)||value.length>250)throw Error('portable-theme-rows');
  const ids=new Set<string>();
  for(const entry of value){
    const row=object(entry);
    closed(row,['animeId','anime','theme',...(Object.hasOwn(row,'provider')?['provider']:[]),...(!portable&&Object.hasOwn(row,'artwork')?['artwork']:[])]);
    const theme=object(row.theme);closed(theme,['id','kind','number','title','artists']);
    const key=String(row.provider??'')+':'+String(row.animeId)+':'+String(theme.id);
    if(ids.has(key))throw Error('portable-theme-duplicate');
    ids.add(key);
  }
  const normalized=decodeSavedAnimeThemes(JSON.stringify({version:1,themes:value}));
  if(normalized.length!==value.length)throw Error('portable-theme-invalid');
  return normalized.map(({animeId,anime,theme,provider})=>({animeId,anime,theme,...(provider?{provider}:{})}));
}
function starterKeys(value:unknown){
  if(!Array.isArray(value))throw Error('portable-theme-credits');
  const known=[...decodeSavedStarterThemes(JSON.stringify(value))];
  if(known.length!==value.length)throw Error('portable-theme-credits');
  return known;
}
export function parseAnimeMusicPortable(text:string):AnimeMusicPortable{
  const row=read(text,ANIME_MUSIC_PORTABLE_LIMIT);
  closed(row,['format','version','themes','starterCredits']);
  if(row.format!=='tsugi-anime-music-saves'||row.version!==1)throw Error('portable-theme-version');
  return {format:'tsugi-anime-music-saves',version:1,themes:themeRows(row.themes,true),starterCredits:starterKeys(row.starterCredits)};
}
export function parseAmvPortable(text:string):AmvPortable{
  const row=read(text,AMV_PORTABLE_LIMIT);
  closed(row,['format','version','rows']);
  if(row.format!=='tsugi-amv-bookmarks'||row.version!==1||!Array.isArray(row.rows)||row.rows.length>256)throw Error('portable-amv-version');
  for(const entry of row.rows){
    const item=object(entry);
    closed(item,Object.hasOwn(item,'song')?['id','title','creator','anime','song']:['id','title','creator','anime']);
  }
  return {format:'tsugi-amv-bookmarks',version:1,rows:parseAmvCollection(JSON.stringify({version:1,rows:row.rows}))};
}
function liveAnimeMusic(storage: Pick<Storage,'getItem'>){
  const themesRaw=storage.getItem(ANIME_THEMES_SAVED_KEY),creditsRaw=storage.getItem(ANIME_THEME_CREDIT_SAVED_KEY);
  const local=themesRaw===null?{version:1,themes:[]}:read(themesRaw,ANIME_MUSIC_PORTABLE_LIMIT);
  closed(local,['version','themes']);
  if(local.version!==1)throw Error('portable-theme-local-version');
  const themes=themeRows(local.themes,false);
  const liveThemes=decodeSavedAnimeThemes(themesRaw);
  return {themesRaw,creditsRaw,themes,liveThemes,credits:starterKeys(creditsRaw===null?[]:JSON.parse(creditsRaw))};
}
export function captureAnimeMusicPortable(storage: Pick<Storage,'getItem'>):AnimeMusicPortable{
  const {themes,credits}=liveAnimeMusic(storage);
  return parseAnimeMusicPortable(JSON.stringify({format:'tsugi-anime-music-saves',version:1,themes,starterCredits:credits}));
}
export function captureAmvPortable(storage: Store,profileId:number):AmvPortable{
  if(!Number.isSafeInteger(profileId)||profileId<1||profileId>0xffffffff)throw Error('portable-amv-profile');
  return parseAmvPortable(JSON.stringify({format:'tsugi-amv-bookmarks',version:1,rows:readWatchAmvs(storage,profileId)}));
}
export function reviewAnimeMusicPortable(text:string,storage:Pick<Storage,'getItem'>){
  const incoming=parseAnimeMusicPortable(text),local=liveAnimeMusic(storage);
  const themes=new Map(local.liveThemes.map(entry=>[animeThemeKey(entry.animeId,entry.theme.id,entry.provider),entry]));
  for(const entry of incoming.themes){
    const key=animeThemeKey(entry.animeId,entry.theme.id,entry.provider);
    if(!themes.has(key))themes.set(key,entry);
  }
  const credits=[...new Set([...local.credits,...incoming.starterCredits])];
  return {text,previous:[local.themesRaw,local.creditsRaw] as const,
    added:themes.size-local.themes.length+credits.length-local.credits.length,
    themes:encodeSavedAnimeThemes([...themes.values()]),credits:JSON.stringify(credits)};
}
export function reviewAmvPortable(text:string,storage:Store,profileId:number){
  const source=parseAmvPortable(text),local=captureAmvPortable(storage,profileId);
  const current=new Map(local.rows.map(row=>[row.id,row]));
  for(const row of source.rows)if(!current.has(row.id))current.set(row.id,row);
  const key='tsugi-watch-amvs-v1:profile-'+profileId;
  const raw=JSON.stringify({version:1,rows:[...current.values()]});
  parseAmvCollection(raw);
  return {text,profileId,key,previous:storage.getItem(key),added:current.size-local.rows.length,raw};
}

export function applyAnimeMusicPortable(review:ReturnType<typeof reviewAnimeMusicPortable>,storage:Store) {
  const validated=reviewAnimeMusicPortable(review.text,storage);
  if(JSON.stringify(validated)!==JSON.stringify(review))throw Error('portable-theme-changed');
  if(!validated.added)return;
  const changes=[
    {key:ANIME_THEMES_SAVED_KEY,previous:validated.previous[0],value:validated.themes},
    {key:ANIME_THEME_CREDIT_SAVED_KEY,previous:validated.previous[1],value:validated.credits},
  ].filter(change=>change.previous!==change.value);
  const started:typeof changes=[];
  try {
    for(const change of changes){
      if(storage.getItem(change.key)!==change.previous)throw Error('portable-theme-changed');
      started.push(change);
      storage.setItem(change.key,change.value);
      if(storage.getItem(change.key)!==change.value)throw Error('portable-theme-write');
    }
  } catch(reason) {
    for(const change of started.reverse()){
      // Never undo a concurrent write from another view.
      if(storage.getItem(change.key)!==change.value)continue;
      if(change.previous===null)storage.removeItem(change.key);
      else storage.setItem(change.key,change.previous);
      if(storage.getItem(change.key)!==change.previous)throw Error('portable-theme-unconfirmed');
    }
    throw reason;
  }
}
export function applyAmvPortable(review:ReturnType<typeof reviewAmvPortable>,storage:Store,currentProfileId:number) {
  if(review.profileId!==currentProfileId)throw Error('portable-amv-profile-changed');
  const validated=reviewAmvPortable(review.text,storage,currentProfileId);
  if(JSON.stringify(validated)!==JSON.stringify(review))throw Error('portable-amv-changed');
  if(!validated.added)return;
  storage.setItem(validated.key,validated.raw);
  if(storage.getItem(validated.key)!==validated.raw)throw Error('portable-amv-write');
}
