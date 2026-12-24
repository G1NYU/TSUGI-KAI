import React from 'react';
import { providerFor, type MusicPageSession } from '@/lib/music/providers';
import { fetchDiscoverySuggestions, fetchEclipseRecommendations, fetchMusicSuggestions, type MusicSuggestions } from '@/lib/music/suggestions';
import { youtubeMusicConnection, type MusicConnection } from '@/lib/music/connections';
import { supportsYouTubeMusic } from '@/lib/hosts/shell/youtube-music';
import { deezerRadio, deezerSearchTracks } from '@/lib/music/deezer-radio';
import { readDeezerMetadata, supportsDeezerMetadata } from '@/lib/hosts/shell/deezer-metadata';
import type { EclipseTrack } from '@/lib/music/eclipse';

export type SuggestionState = MusicSuggestions & {
  sourceId:string; seedId:string; loading:boolean; error:boolean; metadata?:'deezer'|'youtube-music';
  more?:boolean; loadingMore?:boolean; pageError?:boolean; loadMore?:()=>void;
};
const blank=(source:MusicConnection,seed:EclipseTrack):SuggestionState=>({
  sourceId:source.id,seedId:seed.id,kind:source.kind==='youtube-music'?'radio':'artist',tracks:[],loading:true,error:false,
});

/** A response is usable only for its originating source and seed. Disable or
 * change either and the old response cannot extend another queue. */
export function useMusicSuggestions(source:MusicConnection|undefined,seed:EclipseTrack|null,enabled:boolean,scope?:number,addonMode:'artist'|'same'|'related'='artist',excluded?: (track:EclipseTrack)=>boolean,anime=false):SuggestionState|null{
  const [state,setState]=React.useState<{source:MusicConnection;seed:EclipseTrack;scope?:number;addonMode:typeof addonMode;value:SuggestionState}|null>(null);
  React.useEffect(()=>{
    if(!enabled||!source||!seed)return;
    const controller=new AbortController();
    const initial=blank(source,seed);
    let session: MusicPageSession<EclipseTrack[]> | null = null;
    let busy = false;
    const update=(change:(value:SuggestionState)=>SuggestionState)=>{
      if(!controller.signal.aborted)setState(previous=>previous?.source===source && previous.seed===seed && previous.scope===scope && previous.addonMode===addonMode
        ? {...previous,value:change(previous.value)}:previous);
    };
    const loadMore=()=>{
      if(controller.signal.aborted||busy||!session?.more)return;
      busy=true;
      update(value=>({...value,loadingMore:true,pageError:false}));
      void session.next().then(page=>{
        update(value=>({...value,tracks:[...value.tracks,...page.tracks],more:page.more,loadingMore:false}));
      }).catch(()=>{
        update(value=>({...value,loadingMore:false,pageError:true}));
      }).finally(()=>{busy=false;});
    };
    setState({source,seed,scope,addonMode,value:initial});
    void (async()=>{
      try{
        const provider=providerFor(source);
        if(provider.openRadio){
          session=await provider.openRadio(seed,controller.signal);
          if(controller.signal.aborted){session.close();return;}
          setState({source,seed,scope,addonMode,value:{...initial,kind:'radio',tracks:session.first,more:session.more,loadMore,loading:false}});
        }else{
          const result=provider.kind==='eclipse'
            ? await fetchEclipseRecommendations(provider,seed,addonMode==='related'&&supportsYouTubeMusic()?providerFor(youtubeMusicConnection()):undefined,controller.signal,source.id,
              (tracks,kind)=>update(value=>({...value,kind:kind??'related',tracks})),addonMode==='artist'?undefined:addonMode,addonMode==='related'?{excluded,anime,deezer:supportsDeezerMetadata()?(track,signal)=>deezerRadio(track,readDeezerMetadata,signal):undefined}:undefined)
            : await fetchMusicSuggestions(provider,seed,controller.signal);
          if(!controller.signal.aborted)setState({source,seed,scope,addonMode,value:{...initial,...result,loading:false}});
        }
      }catch{
        if(!controller.signal.aborted)setState({source,seed,scope,addonMode,value:{...initial,loading:false,error:true}});
      }
    })();
    return()=>{controller.abort();session?.close();};
  },[source,seed,enabled,scope,addonMode,excluded,anime]);
  if(!enabled||!source||!seed)return null;
  return state?.source===source&&state.seed===seed&&state.scope===scope&&state.addonMode===addonMode?state.value:blank(source,seed);
}

/** Keep metadata display-only, even when playback falls back on a later click. */
export function useDiscoverSuggestions(source:MusicConnection|undefined,seed:EclipseTrack|null,
  primary:SuggestionState|null,visible:boolean):SuggestionState|null{
  const fallback=visible&&!!source&&(!source.kind||source.kind==='eclipse')&&!!seed&&!!primary&&
    !primary.loading&&!primary.tracks.length&&(supportsDeezerMetadata()||supportsYouTubeMusic());
  const [result,setResult]=React.useState<{source:MusicConnection;seed:EclipseTrack;value:SuggestionState}>();
  React.useEffect(()=>{
    if(!fallback||!source||!seed)return;
    const controller=new AbortController();
    const {signal}=controller;
    const commit=(tracks:EclipseTrack[],metadata:SuggestionState['metadata'])=>{
      if(!signal.aborted)setResult({source,seed,value:{...blank(source,seed),kind:'related',tracks,metadata,loading:false}});
    };
    void (async()=>{
      if(supportsDeezerMetadata()){
        const tracks=await fetchDiscoverySuggestions(seed,(query,attempt,field)=>
          deezerSearchTracks(field+':"'+query.replace(/["\\]/g,' ')+'"',readDeezerMetadata,attempt),signal);
        if(tracks.length){commit(tracks,'deezer');return;}
      }
      if(supportsYouTubeMusic()){
        const provider=providerFor(youtubeMusicConnection());
        const tracks=await fetchDiscoverySuggestions(seed,async (query,attempt,field)=>{
          const results=await provider.search(query,attempt);
          if(field!=='album')return results.tracks;
          const albums=results.albums.filter(item=>item.title.trim().toLowerCase()===query.toLowerCase());
          const album=albums.length===1 ? await provider.detail(albums[0],attempt) : null;
          return album?.tracks.length?album.tracks:results.tracks;
        },signal);
        if(tracks.length){commit(tracks,'youtube-music');return;}
      }
      commit([],undefined);
    })().catch(()=>commit([],undefined));
    return ()=>controller.abort();
  },[fallback,source,seed]);
  if(!fallback||!source||!seed||!primary)return primary;
  if(result?.source!==source||result.seed!==seed)return {...primary,kind:'related',loading:true};
  return result.value.tracks.length?result.value:primary;
}
