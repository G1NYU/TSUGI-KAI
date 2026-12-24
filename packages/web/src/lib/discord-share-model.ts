// Public identity only. Never copy provider URLs, stream grants, file paths,
// profile history, private collection ids or addon credentials into a share.
export type DiscordMediaKind='movie'|'series'|'anime'|'manga'|'book'|'music'|'story'|'vault';
export type DiscordCatalogue={kind:'imdb'|'tmdb-movie'|'tmdb-tv'|'mal-anime'|'mal-manga'|'anilist-anime'|'anilist-manga'|'kitsu'|'youtube'|'spotify';id:string}|{kind:'open-library';id:string;coverId?:number};
export type DiscordShareMedia={kind:DiscordMediaKind;title:string;subtitle?:string;catalogue?:DiscordCatalogue;rating?:number;comment?:string;includeArtwork?:boolean};
// eslint-disable-next-line lingui/no-unlocalized-strings -- Fixed wire-format labels must match native MediaKind::label exactly.
const names:Record<DiscordMediaKind,string>={movie:'Movie',series:'Series',anime:'Anime',manga:'Manga',book:'Book',music:'Music',story:'Story',vault:'Vault'};
const positive=(id:string)=>/^[1-9]\d{0,9}$/.test(id);
export function publicShareIdentity(catalogue:DiscordCatalogue|undefined,kind:DiscordMediaKind):{url:string;artwork?:string}|undefined{
  if(!catalogue)return undefined;
  const id=catalogue.id;
  switch(catalogue.kind){
    case 'imdb':return ['movie','series','anime'].includes(kind)&&/^tt\d{1,12}$/.test(id)?{url:'https://www.imdb.com/title/'+id+'/'}:undefined;
    case 'tmdb-movie':return (kind==='movie'||kind==='anime')&&positive(id)?{url:'https://www.themoviedb.org/movie/'+id}:undefined;
    case 'tmdb-tv':return (kind==='series'||kind==='anime')&&positive(id)?{url:'https://www.themoviedb.org/tv/'+id}:undefined;
    case 'mal-anime':return kind==='anime'&&positive(id)?{url:'https://myanimelist.net/anime/'+id}:undefined;
    case 'mal-manga':return kind==='manga'&&positive(id)?{url:'https://myanimelist.net/manga/'+id}:undefined;
    case 'anilist-anime':return kind==='anime'&&positive(id)?{url:'https://anilist.co/anime/'+id}:undefined;
    case 'anilist-manga':return kind==='manga'&&positive(id)?{url:'https://anilist.co/manga/'+id}:undefined;
    case 'kitsu':return kind==='anime'&&positive(id)?{url:'https://kitsu.app/anime/'+id}:undefined;
    case 'youtube':return (kind==='music'||kind==='story')&&/^[A-Za-z0-9_-]{11}$/.test(id)?{url:'https://www.youtube.com/watch?v='+id,artwork:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'}:undefined;
    case 'spotify':return kind==='music'&&/^[A-Za-z0-9]{22}$/.test(id)?{url:'https://open.spotify.com/track/'+id}:undefined;
    case 'open-library':return kind==='book'&&/^OL[1-9]\d{0,14}W$/.test(id)?{url:'https://openlibrary.org/works/'+id,artwork:catalogue.coverId&&Number.isInteger(catalogue.coverId)&&catalogue.coverId>0&&catalogue.coverId<=0xffffffff?'https://covers.openlibrary.org/b/id/'+catalogue.coverId+'-M.jpg':undefined}:undefined;
  }
}
export function shareDescription(media:DiscordShareMedia){
  // eslint-disable-next-line lingui/no-unlocalized-strings -- Native share description is verified byte-for-byte; only the surrounding UI is translated.
  return names[media.kind]+(media.subtitle?.trim()?' · '+media.subtitle.trim():'')+(media.rating===undefined?'':'\nRating: '+media.rating+'/10')+(media.comment?.trim()?'\n\n'+media.comment.trim():'');
}
function fitted(value:string|undefined,limit:number){return Array.from(value?.trim()??'').slice(0,limit).join('');}
function verified(catalogue:DiscordCatalogue|undefined,kind:DiscordMediaKind){return publicShareIdentity(catalogue,kind)?catalogue:undefined;}
export function watchShare(item:{mediaType:string;id:string;name:string;imdbId?:string;identities?:string[]},aliases:{mediaType:string;videoId:string}[]=[],anime=false):DiscordShareMedia{
  const kind:DiscordMediaKind=anime||item.mediaType.startsWith('anime')||item.id.startsWith('kitsu:')?'anime':item.mediaType==='movie'?'movie':'series';
  const ids=[item.imdbId,item.id,...(item.identities??[]),...aliases.map(route=>route.videoId)].filter((id):id is string=>typeof id==='string');
  let catalogue:DiscordCatalogue|undefined;
  for(const raw of ids){
    let candidate:DiscordCatalogue|undefined;
    const imdb=/^(?:imdb:)?(tt\d{1,12})$/.exec(raw);
    const tmdb=/^tmdb:(movie|tv):([1-9]\d{0,9})$/.exec(raw);
    const animeId=/^(mal|anilist|kitsu):([1-9]\d{0,9})$/.exec(raw);
    if(imdb)candidate={kind:'imdb',id:imdb[1]};
    else if(tmdb)candidate={kind:tmdb[1]==='movie'?'tmdb-movie':'tmdb-tv',id:tmdb[2]};
    else if(animeId&&kind==='anime')candidate={kind:animeId[1]==='mal'?'mal-anime':animeId[1]==='anilist'?'anilist-anime':'kitsu',id:animeId[2]};
    catalogue=verified(candidate,kind);if(catalogue)break;
  }
  return {kind,title:fitted(item.name,160),catalogue};
}
export function musicShare(track:{id:string;title:string;artist?:string},sourceId?:string,local=false,spotifyId?:string):DiscordShareMedia{
  // The built-in YouTube connection id is stable; an arbitrary 11-character
  // addon track id alone is not evidence that it is a YouTube video.
  const catalogue=sourceId==='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9'?verified({kind:'youtube',id:track.id},'music'):spotifyId?verified({kind:'spotify',id:spotifyId},'music'):undefined;
  return {kind:'music',title:local?'':fitted(track.title,160),subtitle:local?undefined:fitted(track.artist,120)||undefined,catalogue:local?undefined:catalogue};
}
export function mangaShare(title:string,identity?:{mal?:{malId:number};anilist?:{anilistId:number}},author?:string):DiscordShareMedia{
  const catalogue=identity?.mal?verified({kind:'mal-manga',id:String(identity.mal.malId)},'manga'):identity?.anilist?verified({kind:'anilist-manga',id:String(identity.anilist.anilistId)},'manga'):undefined;
  return {kind:'manga',title:fitted(title,160),subtitle:fitted(author,120)||undefined,catalogue};
}
export function bookShare(metadata?:{title:string;authors:string[];workId:string;coverId?:number}|null):DiscordShareMedia{
  return {kind:'book',title:metadata?fitted(metadata.title,160):'',subtitle:metadata?fitted(metadata.authors.join(', '),120)||undefined:undefined,catalogue:metadata?verified({kind:'open-library',id:metadata.workId,coverId:metadata.coverId},'book'):undefined};
}
export function storyShare(story:{id:string;title:string}):DiscordShareMedia{
  return {kind:'story',title:fitted(story.title,160),catalogue:verified({kind:'youtube',id:story.id},'story')};
}
