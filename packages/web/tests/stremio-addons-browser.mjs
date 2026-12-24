import { assertFlatHeroIcons } from './flat-hero-icon-check.mjs';
import { chooseAnimeSection, assertAnimeMoreMenu } from './anime-navigation-browser.mjs';
import { watchHomeAppearance } from './watch-home-appearance-test.mjs';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdir,readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertSettingsGlyph } from './shared-layout-browser.mjs';

// The command header is outside the results scroller. Its position style is
// not the contract: it must stay available without shrinking the input.
export async function assertCompactWatchSearchCommands(dialog) {
  const commands = await dialog.evaluate(modal => {
    const row = modal.querySelector('.tsugi-watch-search-bar');
    const viewport = modal.querySelector('[data-ui="watch-search-viewport"]');
    const field = row.querySelector('.tsugi-watch-search-field');
    const rect = element => {
      const r = element.getBoundingClientRect();
      return { left:r.left, right:r.right, top:r.top, bottom:r.bottom,
        width:r.width, height:r.height, center:r.top+r.height/2 };
    };
    return {
      row:rect(row), field:rect(field), input:rect(field.querySelector('input')),
      clear:rect(row.querySelector('.tsugi-watch-search-clear')),
      close:rect(row.querySelector('.tsugi-watch-search-close')),
      viewport:rect(viewport), separate:!viewport.contains(row),
      viewportScrolls:['auto','scroll'].includes(getComputedStyle(viewport).overflowY),
    };
  });
  const { row,field,input,clear,close,viewport,separate,viewportScrolls } = commands;
  assert.ok(separate && viewportScrolls && row.bottom <= viewport.top + .5 &&
    row.height <= 68 && field.height >= 48 && input.width >= 120 &&
    clear.width >= 40 && close.width >= 44 && Math.abs(clear.center-close.center) <= 1 &&
    clear.right <= field.right && field.right < close.left,
    'compact search keeps all commands on one usable row above the results scroller: '+JSON.stringify(commands));
}

export function installStremioFixture(initializeStartup=true){
  if(window.top!==window)return;
  // Existing catalogue tests exercise the explicit opt-in path.
  if(initializeStartup&&!localStorage.getItem('tsugi-watch-appearance-v1:1')){
    localStorage.setItem('tsugi-watch-appearance-v1:1',JSON.stringify({addons:true}));
  }
  if(initializeStartup){
    localStorage.setItem('tsugi-onboarding-complete-v1','true');
    localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('welcome'));
  }
  const host=window.aiostreamsApp;
  host.stremioAddons=true;
  host.simkl=true;
  const send=host.send.bind(host),subscribe=host.subscribe.bind(host),listeners=new Set();
  const fixtureLogo='https://raw.githubusercontent.com/example/fixture/main/logo.svg';
  const manifest={id:'org.fixture',name:'Original addon fixture',version:'1.0.0',resources:['catalog','meta','stream','subtitles'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[{id:'search',mediaType:'movie',name:'Original films',extras:[{name:'search',required:true,options:[],optionsLimit:null},{name:'skip',required:false,options:[],optionsLimit:null}]}]};
  const emptySimkl=()=>({connected:false,username:null,pin:null,retryAfter:0,error:null,autoEnabled:false,autoPending:0,autoReview:0,autoAcknowledged:0,autoOverflow:false});
  const emptySimklLibrary=()=>({ready:false,rows:[]});
  const simklFixtureLibrary=()=>({ready:true,rows:[{simklId:101,mediaType:'movie',itemId:'tt123',name:'MDBList fixture film',status:'completed',watchedEpisodes:0,recordedEpisodes:0},{simklId:102,mediaType:'series',itemId:'tmdb:tv:99',name:'SIMKL fixture series',status:'watching',watchedEpisodes:2,recordedEpisodes:1}]});
  const emptyRefract=()=>({connected:false,username:null,enabled:false,pending:0,sent:0,skipped:0,retryAt:0,lastError:null});
  const f=window.__stremioFixture={calls:[],profiles:[{profileId:1,name:'Default',sources:[],history:[],mdblistConnected:false,refract:emptyRefract()}],active:1,pending:null,import:null,sequence:1,mediaReview:null,streamReviews:[],mediaGrant:null,mediaCalls:[],presenceMessages:[],refractSyncAttempts:0,trailerCalls:[]};
  f.emitPlayer=message=>{for(const listener of listeners)listener(message);};
  // Controlled native delivery notification. No real provider traffic and
  // no renderer-side registry request is needed to advance this fixture.
  f.tickRefract=()=>{
    const profile=f.profiles.find(p=>p.profileId===f.active);
    if(!profile.refract.enabled||!profile.refract.pending||profile.refract.retryAt>Date.now())return false;
    if(++f.refractSyncAttempts===1){
      profile.refract.retryAt=Date.now()+60000;profile.refract.lastError='refract-network';
    }else{
      profile.refract.pending--;profile.refract.sent++;profile.refract.retryAt=0;profile.refract.lastError=null;
    }
    f.emitPlayer({type:'refract-status-changed',profileId:profile.profileId,data:structuredClone(profile.refract),error:null});
    return true;
  };
  host.subscribe=listener=>{listeners.add(listener);const remove=subscribe(listener);return()=>{listeners.delete(listener);remove();};};
  let fullscreen=false;
  host.subtitleFontFiles=true;
  const subtitleFonts=new Map();
  host.send=message=>{
    if(message.type==='subtitle-font-request'){
      const {kind,id,data}=message.action;
      async function act(){
        if(kind==='list')return [...subtitleFonts.values()].map(({id,family})=>({id,family}));
        if(kind==='import'){
          const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
          const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
          const font={id,family:'Tsugi Fixture Block',data};
          subtitleFonts.set(id,font);
          return {id,family:font.family};
        }
        if(kind==='preview'&&subtitleFonts.has(id))return subtitleFonts.get(id);
        if(kind==='remove'&&subtitleFonts.delete(id))return {id};
        throw Error('font-missing');
      }
      void act().then(data=>f.emitPlayer({type:'subtitle-font-result',request:message.request,data,error:null}),
        ()=>f.emitPlayer({type:'subtitle-font-result',request:message.request,data:null,error:'font-missing'}));
      return;
    }
    if(message.type==='fullscreen'){
      fullscreen=message.value??!fullscreen;
      queueMicrotask(()=>f.emitPlayer({type:'fullscreen',value:fullscreen}));
      return;
    }
    if(message.type==='presence'||message.type==='discord-configure')f.presenceMessages.push(structuredClone(message));
    if(message.type==='youtube-resolve'&&message.id==='fixture0001'){
      f.trailerCalls.push(message.id);
      queueMicrotask(()=>f.emitPlayer({type:'youtube-resolved',request:message.request,url:'https://fixture.googlevideo.com/trailer.mp4',originalLanguage:'eng'}));
      return;
    }
    if(message.type==='player-load'&&message.url==='https://fixture.googlevideo.com/trailer.mp4'){
      f.mediaCalls.push(structuredClone(message));
      queueMicrotask(()=>{
        f.emitPlayer({type:'player-event',name:'start'});
        f.emitPlayer({type:'player-state',paused:false,positionMs:1000,durationMs:120000,volume:1,maxVolume:1,speed:1});
        f.emitPlayer({type:'player-event',name:'loaded'});
        f.emitPlayer({type:'player-event',name:'restart'});
      });return;
    }
    if(message.type==='stremio-consume-grant'){
      const grant=f.mediaGrant;f.mediaGrant=null;f.mediaCalls.push({type:message.type,grantId:message.grantId,subtitles:grant?.subtitles});
      const consume=()=>{
        const result=grant?.id===message.grantId?{grantId:grant.id,accepted:true,subtitles:grant.subtitles}:null;
        for(const l of listeners)l({type:'stremio-result',request:message.request,data:result,error:result?null:'expired-review'});
        if(result&&!grant.subtitles){
          const track=(id,type,title,language)=>({id,type,title,language,...(type==='subtitle'?{codec:'subrip'}:{}),default:id==='1',forced:false,hearingImpaired:false,visualImpaired:false,external:false});
          f.emitPlayer({type:'player-event',name:'start'});
          f.emitPlayer({type:'player-tracks',tracks:[track('1','audio','English audio','eng'),track('2','audio','Japanese audio','jpn'),
            ...(f.hideEnglishEmbedded?[]:[track('3','subtitle','English subtitles','eng')]),
            ...(f.spanishDefault? [track('4','subtitle','Spanish subtitles','spa')]:[])]});
          f.emitPlayer({type:'player-state',paused:false,positionMs:grant.startMs,durationMs:120000,volume:1,maxVolume:1,muted:false,speed:1,audio:'1',subtitle:f.spanishDefault?'4':null});
          f.emitPlayer({type:'player-event',name:'loaded'});f.emitPlayer({type:'player-event',name:'restart'});
        }
      };
      if(grant?.subtitles&&f.holdSubtitleApply)f.releaseSubtitleApply=consume;
      else queueMicrotask(consume);
      return;
    }
    if(message.type==='player-subtitle-index'){
      queueMicrotask(()=>f.emitPlayer({type:'player-subtitle-index',tracks:{'3':Array.from({length:36},(_,i)=>({startMs:i*2900+(i%7)*51,endMs:i*2900+(i%7)*51+900+(i%5)*93}))}}));return;
    }
    if(['player-stop','player-set','player-seek','player-frame','player-style','player-sync','player-stats-overlay','player-controls'].includes(message.type)){
      f.mediaCalls.push(structuredClone(message));
      if(message.type==='player-stop')f.mediaGrant=null; // same invalidation as Windows
      if(message.type==='player-set')queueMicrotask(()=>f.emitPlayer({...message,type:'player-state'}));
      if(message.type==='player-seek')queueMicrotask(()=>f.emitPlayer({type:'player-state',positionMs:message.positionMs}));
      return;
    }
    if(message.type!=='stremio-request')return send(message);
    const raw=message.action;f.calls.push(structuredClone(raw));
    const emit=(data,error=null)=>{
      const sendResult=()=>{for(const l of listeners)l({type:'stremio-result',request:message.request,data,error});};
      if(f.boardFixture&&raw.action?.kind==='browse-catalog'){
        f.catalogPending=(f.catalogPending??0)+1;f.catalogPeak=Math.max(f.catalogPeak??0,f.catalogPending);
        setTimeout(()=>{f.catalogPending--;sendResult();},raw.action.catalogId==='broken'?350:25);
      }else if(raw.action?.kind==='tmdb-title'&&f.holdTitleIds?.includes(raw.action.itemId))f.heldTitleResults.push(sendResult);
      else if(raw.action?.kind==='browse-metadata'&&f.holdMetadataIds?.includes(raw.action.itemId))f.heldMetadataResults.push(sendResult);
      else if(raw.action?.kind==='import-apply')setTimeout(sendResult,150);
      else queueMicrotask(sendResult);
    };
    const profileState=()=>({activeProfileId:f.active,profiles:f.profiles.map(p=>({profileId:p.profileId,name:p.name,sourceCount:p.sources.length}))});
    switch(raw.kind){
      case 'profile-list':return emit(profileState());
      case 'profile-create':f.profiles.push({profileId:++f.sequence,name:raw.name,sources:[],history:[],mdblistConnected:false,refract:emptyRefract()});return emit(profileState());
      case 'profile-rename':{
        const target=f.profiles.find(p=>p.profileId===raw.profileId),name=raw.name.trim();
        if(!target)return emit(null,'profile-changed');
        if(!name||Array.from(name).length>64||/[\x00-\x1f\x7f]/.test(name))return emit(null,'invalid-profile-name');
        if(f.profiles.some(p=>p!==target&&p.name.toLowerCase()===name.toLowerCase()))return emit(null,'duplicate-profile');
        target.name=name;return emit(profileState());
      }
      case 'profile-switch':for(const p of f.profiles){if(p.simkl?.pin)p.simkl=emptySimkl();p.simklReview=null;}f.active=raw.profileId;f.pending=null;f.import=null;f.mediaReview=null;f.streamReviews=[];f.mediaGrant=null;return emit(profileState());
      case 'profile-remove':{
        const target=f.profiles.find(p=>p.profileId===raw.profileId);
        if(!target||target.profileId===f.active||target.name!==raw.confirmedName)return emit(null,'profile-confirmation');
        f.profiles=f.profiles.filter(p=>p!==target);return emit(profileState());
      }
    }
    if(raw.kind!=='profile-request'||raw.profileId!==f.active)return emit(null,'profile-changed');
    const a=raw.action,profile=f.profiles.find(p=>p.profileId===f.active);
    const reply=data=>emit({...data,profileId:raw.profileId});
    if(['catalog','metadata','item-options','all-stream-options','all-subtitle-options','begin-subtitle-options','begin-stream-options','install','remove','move','set-enabled','import-apply','import-retry'].includes(a.kind)){f.mediaReview=null;f.streamReviews=[];f.streamQuery=null;}
    switch(a.kind){
      case 'list':return reply({sources:profile.sources});
      case 'mal-anime-list':return reply({entries:profile.malAnime??[],matches:profile.malMatches??[]});
      case 'mal-anime-import':{
        const entries=new Map((profile.malAnime??[]).map(row=>[row.malId,row]));
        for(const row of a.entries)if(!entries.has(row.malId))entries.set(row.malId,row);
        profile.malAnime=[...entries.values()];return reply({entries:profile.malAnime,matches:profile.malMatches??[]});
      }
      case 'mal-anime-remove':
        profile.malAnime=(profile.malAnime??[]).filter(row=>row.malId!==a.malId);
        profile.malMatches=(profile.malMatches??[]).filter(row=>row.malId!==a.malId);
        return reply({entries:profile.malAnime,matches:profile.malMatches});
      case 'mal-anime-match':{
        const reviewed=profile.malReview;profile.malReview=null;
        if(!reviewed||reviewed.sourceId!==a.sourceId||!profile.sources.some(s=>s.sourceId===a.sourceId&&s.enabled))return emit(null,'expired-review');
        const item=reviewed.items.find(i=>i.mediaType===a.mediaType&&i.id===a.itemId);
        if(!item||!profile.malAnime?.some(row=>row.malId===a.malId))return emit(null,'mal-invalid');
        profile.malMatches=[...(profile.malMatches??[]).filter(row=>row.malId!==a.malId),{malId:a.malId,sourceId:a.sourceId,mediaType:a.mediaType,itemId:a.itemId,name:item.name}];
        return reply({entries:profile.malAnime,matches:profile.malMatches});
      }
      case 'mal-anime-unmatch':profile.malMatches=(profile.malMatches??[]).filter(row=>row.malId!==a.malId);return reply({entries:profile.malAnime??[],matches:profile.malMatches});
      case 'watch-setup-status':return reply(profile.watchSetup??{tmdbConnected:true,accountProvider:'stremio'});
      case 'poster-pattern-status':return reply({capability:profile.posterPattern?'http://tsugi-addon-art.localhost/poster/b'+String(profile.profileId).padStart(15,'0')+String(profile.posterRevision??0).padStart(16,'0'):null});
      case 'poster-pattern-save':
        if(a.pattern!==null&&(typeof a.pattern!=='string'||!a.pattern.startsWith('https://')||!a.pattern.includes('{imdb_id}')))return emit(null,'invalid-poster-pattern');
        profile.posterPattern=a.pattern;profile.posterRevision=(profile.posterRevision??0)+1;
        return reply({configured:!!profile.posterPattern});
      case 'tmdb-connect':{
        if(a.key!=='00000000000000000000000000000000')return emit(null,'tmdb-auth');
        profile.watchSetup={...(profile.watchSetup??{accountProvider:null}),tmdbConnected:true};
        return reply(profile.watchSetup);
      }
      case 'mdblist-status':return reply({connected:profile.mdblistConnected});
      case 'mdblist-connect':{
        if(a.key!=='fixture-mdblist-key')return emit(null,'mdblist-auth');
        profile.mdblistConnected=true;return reply({connected:true});
      }
      case 'mdblist-disconnect':profile.mdblistConnected=false;return reply({connected:false});
      case 'mdblist-lists':
        return profile.mdblistConnected?reply({lists:[{id:42,name:'Fixture list',count:3}]}):emit(null,'mdblist-disconnected');
      case 'mdblist-page':{
        if(!profile.mdblistConnected)return emit(null,'mdblist-disconnected');
        if(a.listId===43)return emit(null,'mdblist-rate');
        if(a.listId!==42)return emit(null,'mdblist-not-found');
        const film={id:'tt123',mediaType:'movie',name:'MDBList fixture film',ratings:{imdb:85,unknown:100}};
        const series={id:'tmdb:tv:99',mediaType:'series',name:'MDBList fixture series',ratings:{}};
        const second={id:'tt456',mediaType:'movie',name:'MDBList second film',ratings:{tmdb:70}};
        return reply(a.offset===0?{items:[film,series],nextOffset:2}:{items:[film,second,second],nextOffset:a.offset+3});
      }
      case 'simkl-status':return reply(profile.simkl??emptySimkl());
      case 'simkl-auto-enable':
        if(!profile.simkl?.connected)return emit(null,'simkl-disconnected');
        if(a.enabled&&(profile.simkl.autoReview||profile.simkl.autoOverflow))return emit(null,'simkl-auto-review');
        profile.simkl.autoEnabled=a.enabled;return reply(profile.simkl);
      case 'simkl-auto-clear-review':
        if(!profile.simkl?.connected)return emit(null,'simkl-disconnected');
        profile.simkl.autoReview=0;profile.simkl.autoOverflow=false;return reply(profile.simkl);
      case 'simkl-pin-start':{
        if(profile.simkl?.connected)return emit(null,'simkl-connected');
        if(a.clientId!=='fixture-simkl-client')return emit(null,'simkl-auth');
        profile.simkl={...emptySimkl(),pin:{code:'AB123',expiresIn:900,retryAfter:3}};
        return reply(profile.simkl);
      }
      case 'simkl-pin-poll':{
        if(!profile.simkl?.pin)return emit(null,'simkl-expired');
        profile.simkl={...emptySimkl(),connected:true,username:'SIMKL fixture member'};
        return reply(profile.simkl);
      }
      case 'simkl-pin-cancel':profile.simkl=emptySimkl();profile.simklReview=null;return reply(profile.simkl);
      case 'simkl-disconnect':profile.simkl=emptySimkl();profile.simklLibrary=emptySimklLibrary();profile.simklReview=null;return reply(profile.simkl);
      case 'simkl-library':
        if(!profile.simkl?.connected)return emit(null,'simkl-disconnected');
        return reply({library:profile.simklLibrary??emptySimklLibrary()});
      case 'simkl-library-review':{
        if(!profile.simkl?.connected)return emit(null,'simkl-disconnected');
        const library=profile.simklLibrary??emptySimklLibrary();
        if(library.ready)return reply({reviewId:null,library,changed:0,removed:0});
        const review={reviewId:(profile.simklReviewSeq??0)+1,library:simklFixtureLibrary(),changed:2,removed:0};
        profile.simklReviewSeq=review.reviewId;
        profile.simklReview=review;return reply(review);
      }
      case 'simkl-library-apply':
        if(profile.simklReview?.reviewId!==a.reviewId)return emit(null,'simkl-review-expired');
        profile.simklLibrary=profile.simklReview.library;profile.simklReview=null;
        return reply({library:profile.simklLibrary});
      case 'simkl-library-cancel':
        if(profile.simklReview?.reviewId===a.reviewId)profile.simklReview=null;
        return reply({cancelled:true});
      case 'simkl-title-state':{
        const row=profile.simkl?.connected&&profile.simklLibrary?.rows.find(r=>r.mediaType===a.mediaType&&r.itemId===a.itemId);
        return reply({entry:row?{status:row.status,watchedEpisodes:row.watchedEpisodes,episodes:row.mediaType==='series'?[{season:1,episode:2,watchedAt:'2026-01-02T03:04:05Z'}]:[]}:null});
      }
      case 'simkl-list-set':{
        if(!profile.simkl?.connected)return emit(null,'simkl-disconnected');
        if(a.mediaType!=='movie'||a.itemId!=='tt123')return emit(null,'simkl-unmatched');
        if(!['plantowatch','completed','dropped'].includes(a.status))return emit(null,'simkl-invalid-status');
        return reply({status:a.status});
      }
      case 'refract-status':return reply(profile.refract);
      case 'refract-server-status':return reply({...profile.refract,bindingId:null});
      case 'refract-connect':{
        if(a.key==='rfk_other_account'&&profile.refract.connected)return emit(null,'refract-account-changed');
        if(a.key!=='rfk_fixture-only')return emit(null,'refract-auth');
        profile.refract={...profile.refract,connected:true,username:'Fixture member'};return reply(profile.refract);
      }
      case 'refract-enable':
        if(!profile.refract.connected)return emit(null,'refract-disconnected');
        profile.refract.enabled=a.enabled;return reply(profile.refract);
      case 'refract-threshold':profile.refract.threshold=a.percent;return reply(profile.refract);
      case 'refract-disconnect':
        if(profile.refract.pending&&!a.discardPending)return emit(null,'refract-pending');
        profile.refract=emptyRefract();return reply(profile.refract);
      case 'refract-sync':
        return profile.refract.enabled?reply(profile.refract):emit(null,'refract-paused');
      case 'refract-watchlist':
        if(!profile.refract.connected)return emit(null,'refract-disconnected');
        if(a.mediaType!=='movie'||a.itemId!=='tt123')return emit(null,'refract-unmatched');
        return reply({result:a.add?'queued':'protected'});
      case 'watch-collections':return reply(profile.collections??{favorites:[],queue:[]});
      case 'watch-collection-set':{
        const collections=profile.collections??{favorites:[],queue:[]};
        const rows=collections[a.collection],matches=row=>row.id===a.item.id&&row.mediaType===a.item.mediaType;
        if(a.enabled&&!rows.some(matches))rows.splice(a.position??rows.length,0,a.item);
        if(!a.enabled)collections[a.collection]=rows.filter(row=>!matches(row));
        profile.collections=collections;return reply(collections);
      }
      case 'watch-history':return reply({history:profile.history});
      case 'watch-record':{
        const p=a.progress;
        const completed=profile.history.some(({progress:q,viewingId})=>q.completed&&q.mediaType===p.mediaType&&q.itemId===p.itemId&&q.videoId===p.videoId&&(!a.viewingId||a.viewingId===viewingId));
        if(p.completed&&!completed&&profile.refract.enabled)profile.refract.pending++;
        if(p.completed&&!completed&&a.viewingId&&profile.simkl?.autoEnabled&&((p.mediaType==='movie'&&p.videoId===p.itemId)||p.mediaType==='series'))profile.simkl.autoPending++;
        profile.history=profile.history.filter(({progress:q})=>q.mediaType!==p.mediaType||q.itemId!==p.itemId||q.videoId!==p.videoId);
        profile.history.unshift({progress:p,updatedAt:Date.now(),viewingId:a.viewingId});
        return reply({saved:true});
      }
      case 'watch-remove':{
        profile.history=profile.history.filter(({progress:q})=>q.mediaType!==a.mediaType||q.itemId!==a.itemId||q.videoId!==a.videoId);
        return reply({history:profile.history});
      }
      case 'move':{
        const index=profile.sources.findIndex(s=>s.sourceId===a.sourceId);
        if(index<0||a.position<0||a.position>=profile.sources.length)return emit(null,'invalid-position');
        const [source]=profile.sources.splice(index,1);profile.sources.splice(a.position,0,source);return reply({sources:profile.sources});
      }
      case 'import-connect':{
        if(a.email!=='fixture@example.org'||a.password!=='synthetic-password')return emit(null,'account-auth');
        const id=++f.sequence;f.import={id,provider:a.provider,phase:a.provider==='nuvio'?'profiles':'candidates'};
        if(a.provider==='nuvio')return reply({importId:id,provider:'nuvio',phase:'profiles',remoteProfiles:[
          {profileIndex:1,name:'Protected main',usesPrimaryAddons:false,locked:true},
          {profileIndex:2,name:'Shared protected',usesPrimaryAddons:true,locked:true},
          {profileIndex:3,name:'Independent',usesPrimaryAddons:false,locked:false},
          ...(f.nuvioMultipleProfiles?[{profileIndex:4,name:'Second accessible',usesPrimaryAddons:false,locked:false}]:[])
        ]});
        return reply({importId:id,provider:'stremio',phase:'candidates',availableSlots:128-profile.sources.length,skipped:1,candidates:[
          {candidateId:1,name:'Account film addon',host:'films.example.invalid',enabled:true,alreadyInstalled:false,logo:fixtureLogo},
          {candidateId:2,name:'Unavailable fixture',host:'offline.example.invalid',enabled:true,alreadyInstalled:false}
        ]});
      }
      case 'import-nuvio-profile':{
        if(f.import?.id!==a.importId||f.import.phase!=='profiles'||a.remoteProfile!==3)return emit(null,'locked-remote-profile');
        f.import.phase='candidates';
        return reply({importId:a.importId,provider:'nuvio',phase:'candidates',availableSlots:128-profile.sources.length,skipped:0,remoteProfile:3,effectiveProfile:3,candidates:[
          {candidateId:1,name:'Nuvio audio fixture',host:'nuvio-addon.example.invalid',enabled:false,alreadyInstalled:false}
        ]});
      }
      case 'import-review':{
        if(f.import?.id!==a.importId||f.import.phase!=='candidates'||!a.selected.includes(1))return emit(null,'import-selection');
        const nuvio=f.import.provider==='nuvio';f.import.phase='review';
        const ready={candidateId:1,name:nuvio?'Nuvio audio fixture':'Account film addon',host:nuvio?'nuvio-addon.example.invalid':'films.example.invalid',enabled:!nuvio,manifest:{...manifest,logo:fixtureLogo,name:nuvio?'Nuvio audio fixture':'Account film addon'}};
        f.import.ready=[ready];
        return reply({importId:a.importId,provider:f.import.provider,phase:'review',ready:[ready],rejected:nuvio?[]:[{candidateId:2,name:'Unavailable fixture',reason:'network'}]});
      }
      case 'import-apply':{
        if(f.import?.id!==a.importId||f.import.phase!=='review')return emit(null,'expired-review');
        profile.sources.unshift(...f.import.ready.map(ready=>({sourceId:++f.sequence,enabled:ready.enabled,manifest:ready.manifest})));
        if(profile.watchSetup&&f.import.ready.length)profile.watchSetup.accountProvider=f.import.provider;
        const rejected=f.import.provider==='nuvio'?[]:[{candidateId:2,name:'Unavailable fixture',reason:'network'}];
        const retryImportId=rejected.length?f.import.id:null;
        const historyImport=f.import.provider==='stremio'?{imported:1,unavailable:false}:undefined;
        if(historyImport&&!profile.history.some(row=>row.progress.itemId==='tt90123'))profile.history.push({
          progress:{mediaType:'series',itemId:'tt90123',videoId:'tt90123:2:3',title:'Imported continue watching fixture',episodeTitle:null,positionMs:45000,durationMs:120000,completed:false},
          updatedAt:1704164645000,importedStremio:true
        });
        if(retryImportId!==null)f.import.phase='retry';else f.import=null;
        return reply({sources:profile.sources,rejected,retryImportId,historyImport});
      }
      case 'import-retry':{
        if(f.import?.id!==a.importId||f.import.phase!=='retry')return emit(null,'expired-review');
        profile.sources.splice(1,0,{sourceId:++f.sequence,enabled:true,manifest:{...manifest,name:'Recovered fixture'}});
        f.import=null;return reply({sources:profile.sources,rejected:[],retryImportId:null});
      }
      case 'import-cancel':f.import=null;return reply({cancelled:true});
      case 'configure-source':{
        const owner=profile.sources.find(s=>s.sourceId===a.sourceId);
        return owner?.manifest.configurable?reply({opened:true}):emit(null,'not-configurable');
      }
      case 'review-replacement':{
        f.pendingReplacement=null;
        const owner=profile.sources.find(s=>s.sourceId===a.sourceId);
        if(!owner)return emit(null,'unknown-source');
        if(!a.url.startsWith('https://example.invalid/'))return emit(null,'replacement-origin');
        f.pendingReplacement={sourceId:a.sourceId,reviewId:++f.sequence,manifest:f.identicalSearchFixture&&owner.sourceId===109?{...owner.manifest,version:'4.2.0',catalogs:owner.manifest.catalogs.map(c=>({...c,id:'instance-b-replaced.search.series'}))}:{...owner.manifest,version:'2.0.0'}};
        return reply(f.pendingReplacement);
      }
      case 'replace-source':{
        const pending=f.pendingReplacement;
        if(!pending||pending.sourceId!==a.sourceId||pending.reviewId!==a.reviewId)return emit(null,'expired-review');
        profile.sources=profile.sources.map(s=>s.sourceId===a.sourceId?{...s,manifest:pending.manifest}:s);
        f.pendingReplacement=null;return reply({sources:profile.sources});
      }
      case 'refresh-source':
        profile.sources=profile.sources.map(s=>s.sourceId===a.sourceId?{...s,manifest:f.identicalSearchFixture&&s.sourceId===109?{...s.manifest,version:'4.1.0',catalogs:s.manifest.catalogs.map(c=>({...c,id:'instance-b-refreshed.search.series'}))}:{...s.manifest,version:'2.1.0'}}:s);
        return reply({sources:profile.sources});
      case 'review':
        assertFixtureUrl(a.url);
        if(f.manifestMode==='bad-extras'){f.pending=null;return emit(null,'manifest-extras');}
        if(f.manifestMode==='nuvio-repo'){f.pending=null;return emit(null,'nuvio-runtime-required');}
        if(f.manifestMode==='cloudstream-repo'){f.pending=null;return emit(null,'cloudstream-runtime-required');}
        f.pending=++f.sequence;
        return reply({reviewId:f.pending,manifest:f.identicalSearchFixture?f.identicalCopyManifest:f.manifestMode==='large'?{...manifest,catalogs:[...manifest.catalogs,...Array.from({length:199},(_,index)=>({id:'fixture-'+index,mediaType:'movie',name:'Catalogue '+index,extras:[]}))]}:manifest});
      case 'cancel-review':if(f.pending===a.reviewId)f.pending=null;if(f.pendingReplacement?.reviewId===a.reviewId)f.pendingReplacement=null;return reply({cancelled:true});
      case 'install':
        if(f.pending!==a.reviewId)return emit(null,'expired-review');
        profile.sources.push({sourceId:f.pending,enabled:true,manifest:f.identicalSearchFixture?f.identicalCopyManifest:manifest});f.pending=null;return reply({sources:profile.sources});
      case 'set-enabled':profile.sources=profile.sources.map(s=>s.sourceId===a.sourceId?{...s,enabled:a.enabled}:s);return reply({sources:profile.sources});
      case 'remove':profile.sources=profile.sources.filter(s=>s.sourceId!==a.sourceId);return reply({sources:profile.sources});
      case 'browse-metadata':
      case 'metadata':{
        const source=profile.sources.find(s=>s.sourceId===a.sourceId&&s.enabled&&s.manifest.resources.includes('meta'));
        if((f.federatedSearchFixture&&source?.sourceId===103||f.exclusiveSearchFixture&&source?.sourceId===107)&&a.itemId==='tmdb:68702')return reply({sourceId:source.sourceId,metadata:{id:a.itemId,mediaType:'series',name:'Les Anges de la Téléréalité',description:'Synthetic metadata-only reality show fixture.',videos:[{id:'tmdb:68702:1:1',name:'Episode fixture',season:1,episode:1}]}});
        if(f.releaseCalendarMetadata?.[a.itemId]&&a.sourceId===0){
          const metadata=f.releaseCalendarMetadata[a.itemId];
          return reply({sourceId:0,metadata:{...metadata,id:a.itemId,mediaType:a.mediaType}});
        }
        if(a.sourceId===0&&f.boardFixture&&a.itemId==='tt90007')return reply({sourceId:0,metadata:{id:a.itemId,mediaType:'movie',name:'Fixture alias movie',description:null,videos:[{id:a.itemId,name:'Fixture alias movie',season:null,episode:null}]}});
        if(f.detailControlsFixture&&a.sourceId!==0&&/^(mal|kitsu):/.test(a.itemId))return emit(null,'unsupported-resource');
        if(f.boardFixture&&source?.sourceId===103&&a.itemId==='tmdb:90007')return reply({sourceId:103,metadata:{id:a.itemId,mediaType:'movie',name:'Fixture alias movie',description:null,videos:[{id:a.itemId,name:'Fixture alias movie',season:null,episode:null}],identities:['tt90007','tmdb:90007']}});
        if(f.boardFixture&&a.itemId==='tmdb:tv:90021')return emit(null,'unsupported-resource');
        if(f.boardFixture&&a.itemId==='tt90021'){
          if(a.sourceId!==0)return emit(null,'unsupported-resource');
          return reply({sourceId:0,metadata:{id:a.itemId,mediaType:'series',name:'Family Guy',description:'Synthetic ordinary TV series.',videos:[{id:'tt90021:1:1',name:'TV fixture pilot',season:1,episode:1,thumbnail:'https://image.tmdb.org/t/p/w300/episode.jpg'}]}});
        }
        if(a.sourceId===0&&f.boardFixture&&a.itemId==='kitsu:90005'&&a.mediaType==='movie')return reply({sourceId:0,metadata:{id:a.itemId,mediaType:'movie',name:'Public anime film fixture',description:'Public mapped anime film metadata.',videos:[{id:a.itemId,name:'Public anime film fixture',season:null,episode:null}]}});
        if(a.sourceId===0&&f.boardFixture&&a.itemId==='tt90003')return reply({sourceId:0,metadata:{id:a.itemId,mediaType:'movie',name:'Public movie fixture',description:'Public metadata without a catalogue addon.',videos:[]}});
        if(a.sourceId===0&&f.boardFixture&&a.itemId==='kitsu:90004'&&a.mediaType==='series')return reply({sourceId:0,metadata:{id:a.itemId,mediaType:'series',name:'Public anime discovery fixture',description:'Public mapped anime metadata.',identities:['kitsu:90004','tt90004'],videos:[{id:'kitsu:90004:1',name:'Episode one',season:1,episode:1,imdbSeason:2,imdbEpisode:13},{id:'kitsu:90004:2',name:'Episode two',season:1,episode:2,imdbSeason:2,imdbEpisode:14}]}});
        if(f.boardFixture&&a.itemId==='tmdb:movie:90008')return emit(null,'unsupported-resource');
        if(f.boardFixture&&a.itemId==='tt90008'){
          if(a.sourceId!==0)return emit(null,'unsupported-resource');
          return reply({sourceId:0,metadata:{id:a.itemId,mediaType:'movie',name:'Fixture franchise sequel',description:'A separate franchise movie.',videos:[{id:a.itemId,name:'Fixture franchise sequel',season:null,episode:null}]}});
        }
        if(f.boardFixture&&a.itemId==='tmdb:tv:90025')return emit(null,'unsupported-resource');
        if(f.boardFixture&&a.itemId==='tmdb:tv:90062'){
          if(source?.sourceId!==103)return emit(null,'unsupported-resource');
          return reply({sourceId:a.sourceId,metadata:{id:a.itemId,mediaType:'series',name:'Spotlight series three',description:null,videos:[{id:'tmdb:tv:90062:1:1',name:'Slow alternate episode',season:1,episode:1}]}});
        }
        if(f.boardFixture&&a.itemId==='tt90062'){
          if(a.sourceId!==0)return emit(null,'unsupported-resource');
          return reply({sourceId:0,metadata:{id:a.itemId,mediaType:'series',name:'Spotlight series three',description:null,videos:[{id:'tt90062:1:1',name:'Verified fast episode',season:1,episode:1}]}});
        }
        if(f.boardFixture&&a.itemId==='tt90025'){
          if(a.sourceId!==0)return emit(null,'unsupported-resource');
          return reply({sourceId:0,metadata:{id:a.itemId,mediaType:'series',name:'Related fixture series',description:'A separate related title.',videos:[{id:'tt90025:1:1',name:'Related first episode',season:1,episode:1}]}});
        }
        if(!f.boardFixture&&source?.manifest.id==='org.fixture'&&a.mediaType==='movie'&&['tt123','tt456'].includes(a.itemId)){
          const name=a.itemId==='tt123'?'First original film':'Second original film';
          return reply({sourceId:a.sourceId,metadata:{id:a.itemId,name,mediaType:'movie',description:null,videos:[{id:a.itemId,name,season:null,episode:null}]}});
        }
        if(!f.boardFixture||!source||source.sourceId!==103)return emit(null,'unsupported-resource');
        if(f.failMetadata)return emit(null,'request');
        const videos=!f.emptyMetadata&&a.mediaType==='series'?[{id:'tt90002:1:1',name:'Episode one',season:1,episode:1,thumbnail:'https://image.tmdb.org/t/p/w300/episode.jpg',description:'Episode overview from the provider.'},{id:'tt90002:1:2',name:'Episode two',season:1,episode:2},{id:'tt90002:0:1',name:'Special',season:0,episode:1},{id:'tt90002:2:1',name:'Second season',season:2,episode:1},{id:'tt90002:extra',name:'Unnumbered episode',season:null,episode:null}]:[];
        if(f.episodePerfFixture&&a.itemId==='tt90002')for(let episode=3;episode<=120;episode++)videos.push({
          id:'tt90002:1:'+episode,name:'Fixture episode '+episode,season:1,episode,
          thumbnail:'https://image.tmdb.org/t/p/w300/perf-episode-'+episode+'.jpg',description:'Long season fixture, with the original episode synopsis layout preserved.',
        });
        if(f.directNextFixture&&a.itemId==='tt90002'){
          const second=videos.find(video=>video.id==='tt90002:1:2');
          if(second){second.thumbnail='https://image.tmdb.org/t/p/w300/episode-two.jpg';second.description='A second episode description supplied by the metadata source.';}
          videos.push({id:'tt90002:1:3',name:'Episode three',season:1,episode:3,thumbnail:'https://image.tmdb.org/t/p/w300/episode-three.jpg'});
        }
        return reply({sourceId:a.sourceId,mediaType:a.mediaType,itemId:a.itemId,metadata:{id:a.itemId,name:a.mediaType==='series'?'Fixture anime series':'Fixture cinema film',mediaType:a.mediaType,description:'Metadata from the separate metadata addon.',poster:'https://image.tmdb.org/t/p/w500/detail.jpg',background:'https://images.metahub.space/background/medium/tt90001/img',imdbRating:8.6,releaseInfo:'2024',runtime:'57 min',genres:['Drama'],cast:['Fixture Actor'],directors:['Fixture Director'],videos}});
      }
      case 'tmdb-discovery-catalog':{
        const {collection,mediaType}=a,movie=mediaType==='movie';
        if(f.collectionFail===collection)return emit(null,'tmdb-network');
        const items=f.homeProviderFixture?Array.from({length:6},(_,index)=>({
          name:collection+' '+(movie?'movie':'series')+' '+(index+1),mediaType,
          id:'tmdb:'+(movie?'movie':'tv')+':'+(99000+index),poster:'https://image.tmdb.org/t/p/w500/discovery-'+index+'.jpg',
          background:'https://image.tmdb.org/t/p/w1280/discovery-'+index+'.jpg',releaseInfo:'2025',
        })):[];
        return reply({mediaType,collection,items});
      }
      case 'tmdb-provider-catalog':{
        const {region,provider,mediaType}=a,movie=mediaType==='movie';
        const providers=['netflix','hbo-max','disney-plus','prime-video','apple-tv','paramount-plus','hulu','peacock','crunchyroll','mgm-plus','starz','shudder'];
        const regionProviders=region==='BE'?providers.slice(0,5):providers;
        const films=['Fixture franchise sequel','Festival film','Midnight cinema','Lost station','The Crossing','Last light'];
        const shows=['Spotlight series fixture','Harbour patrol','City archive','Northern line','Evening news','Paper lanterns'];
        const base=(movie?97000:98000)+Math.max(providers.indexOf(provider),0)*30+(region==='BE'?200:0);
        const items=f.homeProviderFixture&&regionProviders.includes(provider)?(movie?films:shows).map((name,index)=>({
          name:provider==='prime-video'&&movie&&index===1?'Prime Video exclusive fixture':index===0?name:name+' '+region,mediaType,id:'tmdb:'+(movie?'movie':'tv')+':'+(index===0?(movie?90008:90021):base+index),
          poster:'https://image.tmdb.org/t/p/w500/provider-'+(base+index)+'.jpg',
          background:index===5?undefined:'https://image.tmdb.org/t/p/w1280/provider-'+(base+index)+'.jpg',releaseInfo:'2025',
        })):[];
        if(f.collectionDelay?.provider===provider&&f.collectionDelay?.region===region){
          return setTimeout(()=>{f.collectionDelayArrived=true;reply({region,provider,mediaType,items});},850);
        }
        return reply({region,provider,mediaType,items});
      }
      case 'tmdb-popular':{
        if(f.tmdbPopularUnavailable)return emit(null,'tmdb-network');
        const movie=a.mediaType==='movie';
        const ids=movie?[90008,90022,90060,90061]:[90025,90021,90062,90063];
        const names=movie?['Fixture franchise sequel','Spotlight movie fixture','Spotlight movie three','Spotlight movie four']:['Related fixture series','Spotlight series fixture','Spotlight series three','Spotlight series four'];
        return reply({mediaType:a.mediaType,items:f.boardFixture?ids.map((id,index)=>({id:'tmdb:'+(movie?'movie':'tv')+':'+id,mediaType:a.mediaType,name:names[index],background:'https://image.tmdb.org/t/p/w1280/spotlight-'+id+'.jpg',releaseInfo:'2025',...(f.homePerfFixture?{tmdbRating:7.8}:{})})):[]});
      }
      case 'tmdb-search':return reply({items:f.boardFixture&&f.paletteOverflowFixture&&a.query.toLowerCase()==='collection fixture'?Array.from({length:42},(_,i)=>({
        id:'tmdb:'+(i<21?'tv':'movie')+':'+(91000+i),mediaType:i<21?'series':'movie',name:'Collection fixture '+String(i+1).padStart(2,'0'),
        description:'A collection result shown in a scrollable catalogue.',releaseInfo:String(1984+i),poster:'https://image.tmdb.org/t/p/w500/series-fixture.jpg',
        background:'https://image.tmdb.org/t/p/w1280/series-fixture.jpg',
      })):f.boardFixture&&a.query.toLowerCase()==='family guy'?[
        {id:'tmdb:movie:90022',mediaType:'movie',name:'Family Guy Presents: Blue Harvest',poster:'https://image.tmdb.org/t/p/w500/film-fixture.jpg',description:'Synthetic movie result.',releaseInfo:'2007'},
        {id:'tmdb:tv:90021',mediaType:'series',name:'Family Guy',poster:'https://image.tmdb.org/t/p/w500/series-fixture.jpg',background:'https://image.tmdb.org/t/p/w1280/series-fixture.jpg',description:'Synthetic series result.',releaseInfo:'1999'},
        {id:'tmdb:movie:90023',mediaType:'movie',name:'Family Guy Presents: Something, Something, Something, Dark Side',poster:'https://image.tmdb.org/t/p/w500/second-film-fixture.jpg',releaseInfo:'2009'},
        {id:'tmdb:tv:90024',mediaType:'series',name:'Unrelated series',poster:'https://image.tmdb.org/t/p/w500/unrelated.jpg'}
      ]:[]});
      case 'tmdb-identity':{
        const match=/^tmdb:(movie|tv):([1-9][0-9]*)$/.exec(a.itemId);
        if(!f.boardFixture||!match||a.mediaType!==(match[1]==='movie'?'movie':'series'))return emit(null,'tmdb-not-found');
        return reply({itemId:a.itemId,mediaType:a.mediaType,imdbId:'tt'+match[2]});
      }
      case 'tmdb-title':
        if(f.boardFixture&&a.itemId==='tmdb:movie:90060')return reply({item:{id:a.itemId,tmdbId:90060,mediaType:'movie',name:'Spotlight movie three',imdbId:'tt90060',logo:f.heroTitleLogos?.[a.itemId],description:f.heroTitleLogos?.[a.itemId]?'Late details received.':undefined,castMembers:[{id:99,name:'Slow optional cast'}]}});
        if(f.boardFixture&&a.itemId==='tmdb:tv:90062')return reply({item:{id:a.itemId,tmdbId:90062,mediaType:'series',name:'Spotlight series three',imdbId:'tt90062'}});
        if(f.boardFixture&&['tmdb:tv:90021','tt90021'].includes(a.itemId))return reply({item:{id:'tmdb:tv:90021',tmdbId:90021,mediaType:'series',name:'Family Guy',imdbId:'tt90021',poster:'https://image.tmdb.org/t/p/w500/series-fixture.jpg',background:'https://image.tmdb.org/t/p/w1280/series-fixture.jpg',releaseInfo:'1999'}});
        if(f.boardFixture&&['tt90001','tmdb:movie:90001','tmdb:90001'].includes(a.itemId))return reply({item:{id:'tmdb:movie:90001',tmdbId:90001,mediaType:'movie',name:'Fixture cinema film',imdbId:'tt90001',collectionId:99001,trailers:[{id:'fixture0001',name:'Fixture trailer'},{id:'invalid/id1',name:'Rejected trailer'},{id:'fixture0001',name:'Duplicate trailer'}],castMembers:Array.from({length:24},(_,i)=>({id:i+1,name:i===0?'Fixture Actor':'Movie cast '+i,character:'Role '+i,portrait:'https://image.tmdb.org/t/p/w185/person.jpg'})),poster:'https://image.tmdb.org/t/p/w500/cinema.jpg',background:'https://image.tmdb.org/t/p/w1280/cinema.jpg',tmdbRating:8.1,releaseInfo:'2024'}});
        if(f.boardFixture&&['tt90008','tmdb:movie:90008'].includes(a.itemId))return reply({item:{id:'tmdb:movie:90008',tmdbId:90008,mediaType:'movie',name:'Fixture franchise sequel',imdbId:'tt90008',poster:'https://image.tmdb.org/t/p/w500/sequel.jpg',releaseInfo:'2025'}});
        if(f.boardFixture&&a.itemId==='tt90002')return reply({item:{id:'tmdb:tv:90002',tmdbId:90002,mediaType:'series',name:'Fixture anime series',imdbId:'tt90002',genres:['Drama','Animation'],tagline:'A fixture tagline',castMembers:[{id:1,name:'Fixture Actor',character:'Lead role',portrait:'https://image.tmdb.org/t/p/w185/person.jpg'},{id:2,name:'Another actor'}],crewCredits:[{role:'director',names:['Fixture Director']},{role:'writer',names:['Fixture Writer']}],related:[{id:'tmdb:tv:90002',mediaType:'series',name:'Current title',poster:'https://image.tmdb.org/t/p/w500/anime.jpg'},{id:'tmdb:tv:90025',mediaType:'series',name:'Related fixture series',poster:'https://image.tmdb.org/t/p/w500/related.jpg',tmdbRating:7.7,releaseInfo:'2023'},{id:'tmdb:tv:90025',mediaType:'series',name:'Duplicate fixture',poster:'https://image.tmdb.org/t/p/w500/related.jpg'},{id:'invalid',mediaType:'series',name:'Malformed fixture'},{id:'tmdb:movie:90026',mediaType:'movie',name:'Wrong-kind fixture',poster:'https://image.tmdb.org/t/p/w500/wrong.jpg'}],poster:'https://image.tmdb.org/t/p/w500/anime.jpg',background:'https://image.tmdb.org/t/p/w1280/anime.jpg',description:'A synthetic series used for layout verification.',releaseInfo:'2024',tmdbRating:8.4}});
        if(f.boardFixture&&['tmdb:tv:90025','tt90025'].includes(a.itemId))return reply({item:{id:'tmdb:tv:90025',tmdbId:90025,mediaType:'series',name:'Related fixture series',imdbId:'tt90025',identities:['tmdb:tv:90025','tt90025'],poster:'https://image.tmdb.org/t/p/w500/related.jpg',description:'A separate related title.',tmdbRating:7.7,logo:f.heroTitleLogos?.[a.itemId]}});
        return emit(null,'tmdb-not-found');
      case 'tmdb-watch-providers':return reply({mediaType:a.mediaType,tmdbId:a.tmdbId,regions:f.boardFixture&&a.tmdbId===90001?[{country:'BE',providers:{flatrate:[{id:11,name:'Fixture Plus',logo:'https://image.tmdb.org/t/p/w92/provider.png'}],rent:[{id:12,name:'Fixture Rental'}]}},{country:'US',providers:{buy:[{id:13,name:'Fixture Store'}]}}]:[]});
      case 'tmdb-collection':return reply({collectionId:a.collectionId,tmdbId:a.tmdbId,name:'Fixture franchise',items:f.boardFixture&&a.collectionId===99001&&a.tmdbId===90001?[{id:'tmdb:movie:90008',mediaType:'movie',name:'Fixture franchise sequel',poster:'https://image.tmdb.org/t/p/w500/sequel.jpg',releaseInfo:'2025'},{id:'tmdb:movie:90008',mediaType:'movie',name:'Duplicate'},{id:'tmdb:movie:90001',mediaType:'movie',name:'Current'},{id:'tmdb:tv:90009',mediaType:'series',name:'Wrong type'}]:[]});
      case 'tmdb-season':return reply({tmdbId:a.tmdbId,season:a.season,episodes:a.tmdbId===90002&&a.season===1&&f.episodePerfFixture?[{episode:1,name:'Reviewed TMDB fixture title',thumbnail:'https://image.tmdb.org/t/p/w500/episode-one.jpg'},{episode:2,name:'Ambiguous first TMDB title'},{episode:2,name:'Ambiguous second TMDB title'}]:a.tmdbId===90002&&a.season===1?[{episode:1,thumbnail:'https://image.tmdb.org/t/p/w500/episode-one.jpg',runtime:24,tmdbRating:8.5},{episode:2,thumbnail:'https://image.tmdb.org/t/p/w500/episode-two.jpg',description:'A synopsis supplied by TMDB.',runtime:25,tmdbRating:8.2}]:[]});
      case 'begin-stream-options':
      case 'all-stream-options':{
        f.streamQuery={mediaType:a.mediaType,videoId:a.videoId,sourceIds:profile.sources.filter(s=>s.enabled&&s.manifest.resources.includes('stream')).map(s=>s.sourceId)};
        const groups=profile.sources.filter(s=>s.enabled&&s.manifest.resources.includes('stream')).map(source=>{
          if(f.boardFixture&&source.sourceId===104)return {sourceId:source.sourceId,reviewId:null,options:[],error:'request'};
          const id=++f.sequence;f.streamReviews.push({id,sourceId:source.sourceId,subtitles:false});
          if(f.directNextFixture&&source.sourceId===102){
            const detail=a.videoId==='tt90002:1:2'&&f.directNextFixture==='close'?'1080p AVC WEB-DL':'1080p HEVC WEB-DL';
            const preferred={name:'Matching fixture',detail,supported:true,reason:'direct-https',language:null};
            const alternate={...preferred,name:'Alternate fixture',detail:'720p AVC WEB-DL'};
            const options=[preferred,f.directNextFixture==='ambiguous'&&a.videoId==='tt90002:1:2'?{...preferred,name:'Another equally good fixture'}:alternate];
            return {sourceId:source.sourceId,reviewId:id,error:null,options};
          }
          return {sourceId:source.sourceId,reviewId:id,error:null,options:[{name:'HD fixture',...(f.boardFixture&&source.sourceId===102?{detail:'720p AAC\n700 MB · uncached'}:{}),supported:true,reason:'direct-https',language:null},...(f.boardFixture&&source.sourceId===102?[{name:'Alternate HD fixture\n⚡  Provider',detail:'1080p HEVC\nTrueHD Atmos · 8.5 GB · cached\n\n'+'LongFixtureReleaseName.'.repeat(30)+'mkv',supported:true,reason:'direct-https',language:null}]:[]),{name:'Unsupported fixture',supported:false,reason:'unsupported-transport',language:null}]};
        });
        if(a.kind==='begin-stream-options'){
          const queryId=++f.sequence;f.progressive={queryId,mediaType:a.mediaType,videoId:a.videoId,groups};
          const holdPreferred=f.holdPreferredNext&&a.videoId==='tt90002:1:2';
          const pending=holdPreferred?groups:groups.slice(1);
          return reply({queryId,mediaType:a.mediaType,videoId:a.videoId,groups:holdPreferred?[]:groups.slice(0,1),pendingSourceIds:pending.map(g=>g.sourceId),done:pending.length===0});
        }
        return reply({mediaType:a.mediaType,videoId:a.videoId,groups});
      }
      case 'poll-stream-options':{
        if(!f.progressive||f.progressive.queryId!==a.queryId||!f.streamQuery)return emit(null,'expired-review');
        if(f.progressive.subtitles){
          const {queryId,mediaType,videoId,groups}=f.progressive;
          const ready=f.holdSubtitleCompletion?groups.slice(0,1):groups;
          return reply({queryId,mediaType,videoId,groups:ready,pendingSourceIds:groups.slice(ready.length).map(g=>g.sourceId),done:ready.length===groups.length});
        }
        if(f.holdPreferredNext&&f.progressive.videoId==='tt90002:1:2')return reply({...f.progressive,groups:[],pendingSourceIds:f.progressive.groups.map(g=>g.sourceId),done:false});
        const pending=f.progressive.groups.slice(1);
        if(f.holdStreamCompletion&&pending.length)return reply({...f.progressive,groups:f.progressive.groups.slice(0,1),pendingSourceIds:pending.map(g=>g.sourceId),done:false});
        return reply({...f.progressive,pendingSourceIds:[],done:true});
      }
      case 'cancel-stream-options':{
        if(f.progressive?.queryId===a.queryId){f.progressive=null;f.streamQuery=null;f.streamReviews=[];}
        return reply({cancelled:true});
      }
      case 'retry-stream-options':{
        if(!f.streamQuery||f.streamQuery.mediaType!==a.mediaType||f.streamQuery.videoId!==a.videoId)return emit(null,'expired-review');
        if(!f.streamQuery.sourceIds.includes(a.sourceId))return emit(null,'unsupported-resource');
        f.streamReviews=f.streamReviews.filter(r=>r.sourceId!==a.sourceId);
        const id=++f.sequence;f.streamReviews.push({id,sourceId:a.sourceId,subtitles:false});
        return reply({mediaType:a.mediaType,videoId:a.videoId,group:{sourceId:a.sourceId,reviewId:id,error:null,options:[{name:'Recovered fixture',detail:'720p',supported:true,reason:'direct-https',language:null}]}});
      }
      case 'begin-subtitle-options':
      case 'all-subtitle-options':{
        const groups=a.sourceIds.map(sourceId=>{
          if(!profile.sources.some(s=>s.sourceId===sourceId&&s.enabled&&s.manifest.resources.includes('subtitles')))return {sourceId,reviewId:null,options:[],error:'unsupported-resource'};
          const id=++f.sequence;f.streamReviews.push({id,sourceId,subtitles:true});
          return {sourceId,reviewId:id,error:null,options:[{name:sourceId===44?'Second provider fixture':'English fixture',supported:true,reason:'direct-https',language:'eng'}]};
        });
        if(a.kind==='begin-subtitle-options'){
          const queryId=++f.sequence;
          f.streamQuery={mediaType:a.mediaType,videoId:a.videoId,sourceIds:a.sourceIds};
          f.progressive={queryId,mediaType:a.mediaType,videoId:a.videoId,groups,subtitles:true};
          return reply({queryId,mediaType:a.mediaType,videoId:a.videoId,groups:[],pendingSourceIds:a.sourceIds,done:a.sourceIds.length===0});
        }
        return reply({mediaType:a.mediaType,videoId:a.videoId,groups});
      }
      case 'inspect-subtitle':{
        if(!f.streamReviews.some(r=>r.id===a.reviewId&&r.subtitles)||a.optionIndex!==0)return emit(null,'expired-review');
        return reply({reviewId:a.reviewId,optionIndex:a.optionIndex,cues:Array.from({length:36},(_,i)=>({startMs:i*2900+(i%7)*51,endMs:i*2900+(i%7)*51+900+(i%5)*93,text:'Fixture subtitle '+i}))});
      }
      case 'item-options':{
        if(!profile.sources.some(s=>s.sourceId===a.sourceId&&s.enabled)||a.videoId!=='tt123')return emit(null,'unsupported-resource');
        const id=++f.sequence;
        f.mediaReview={id,subtitles:a.subtitles};
        return reply({sourceId:a.sourceId,mediaType:a.mediaType,videoId:a.videoId,subtitles:a.subtitles,reviewId:id,options:a.subtitles?
          [{name:'English fixture',supported:true,reason:'direct-https',language:'eng'}]:
          [{name:'HD fixture',supported:true,reason:'direct-https',language:null},{name:'Unsupported fixture',supported:false,reason:'unsupported-transport',language:null}]});
      }
      case 'prepare-media':{
        const review=f.mediaReview?.id===a.reviewId?f.mediaReview:f.streamReviews.find(r=>r.id===a.reviewId);
        if(f.holdStreamCompletion&&f.progressive&&f.streamQuery&&review?.id===a.reviewId){
          f.preparedWhilePending={videoId:f.streamQuery.videoId,sourceId:review.sourceId,pendingSourceIds:f.progressive.groups.slice(1).map(g=>g.sourceId)};
        }
        f.mediaReview=null;f.streamReviews=[];f.streamQuery=null;
        if(review?.id!==a.reviewId||(a.optionIndex!==0&&!(f.boardFixture&&a.optionIndex===1&&!review.subtitles)))return emit(null,'expired-review');
        f.mediaCalls.push({type:'prepare-media',optionIndex:a.optionIndex,startMs:a.startMs});
        f.mediaGrant={id:++f.sequence,subtitles:review.subtitles,startMs:a.startMs};
        return reply({grantId:f.mediaGrant.id,subtitles:review.subtitles});
      }
      case 'browse-catalog':
      case 'catalog':{
        if(a.sourceId===0){
          const items=f.boardFixture&&a.mediaType==='movie'&&a.catalogId==='top'?[{id:'tt90003',mediaType:'movie',name:'Public movie fixture',poster:'https://image.tmdb.org/t/p/w342/public.jpg'}]:[];
          return reply({sourceId:0,mediaType:a.mediaType,catalogId:a.catalogId,items,sourceCount:items.length,nextSkip:null});
        }
        if(f.boardFixture){
          const source=profile.sources.find(s=>s.sourceId===a.sourceId&&s.enabled);
          const catalogue=source?.manifest.catalogs.find(c=>c.id===a.catalogId&&c.mediaType===a.mediaType);
          if(!catalogue)return emit(null,'unsupported-resource');
          if(f.identicalSearchFixture&&a.catalogId.startsWith('instance-')){
            const labels={'instance-a.search.series':'Wrapper A fixture','instance-b.search.series':'Wrapper B fixture','instance-b-refreshed.search.series':'Wrapper B refreshed fixture','instance-b-replaced.search.series':'Wrapper B replaced fixture','instance-new.search.series':'Wrapper new fixture'};
            const items=a.extras.search&&labels[a.catalogId]?[{id:'tmdb:'+(91000+a.sourceId),name:labels[a.catalogId],mediaType:'series'}]:[];
            return reply({sourceId:a.sourceId,mediaType:a.mediaType,catalogId:a.catalogId,items,sourceCount:items.length,nextSkip:null});
          }
          if(f.exclusiveSearchFixture&&['search.series','people_search.people_search_series','wrapped42.search.series','wrapped42.people_search.people_search_series'].includes(a.catalogId)){
            const items=a.extras.search?.toLowerCase()==='raphael pepin'&&a.catalogId.endsWith('people_search.people_search_series')?[{id:'tmdb:68702',mediaType:'series',name:'Les Anges de la Téléréalité',poster:'https://image.tmdb.org/t/p/w500/series-fixture.jpg'},{id:'tt90123',mediaType:'series',name:'Other cast appearance fixture'}]:[];
            return reply({sourceId:a.sourceId,mediaType:a.mediaType,catalogId:a.catalogId,items,sourceCount:items.length,nextSkip:null});
          }
          if(f.federatedSearchFixture&&a.catalogId.startsWith('metadata-search-')){
            const query=a.extras.search?.toLowerCase();
            if(a.catalogId==='metadata-search-0'&&f.metadataSearchUnavailable)return emit(null,'request');
            const items=query==='les anges'&&['metadata-search-25','metadata-search-26'].includes(a.catalogId)?[{id:'tmdb:68702',mediaType:'series',name:'Les Anges de la Téléréalité',poster:'https://image.tmdb.org/t/p/w500/series-fixture.jpg',releaseInfo:'2011'}]:[];
            return reply({sourceId:a.sourceId,mediaType:a.mediaType,catalogId:a.catalogId,items,sourceCount:items.length,nextSkip:null});
          }
          if(f.homePerfFixture&&a.catalogId.startsWith('perf-')){
            const shelf=Number(a.catalogId.slice(5));
            const items=Array.from({length:18},(_,index)=>({id:'tt'+(981000+shelf*100+index),mediaType:a.mediaType,name:'Movie '+shelf+' / '+(index+1),poster:'https://image.tmdb.org/t/p/w342/perf-'+shelf+'-'+index+'.jpg'}));
            return reply({sourceId:a.sourceId,mediaType:a.mediaType,catalogId:a.catalogId,items,sourceCount:items.length,nextSkip:null});
          }
          if(a.catalogId==='broken')return emit(null,'request');
          if(a.catalogId==='empty')return reply({sourceId:a.sourceId,mediaType:a.mediaType,catalogId:a.catalogId,items:[],sourceCount:0,nextSkip:null});
          if(a.catalogId==='mal.airing')return reply({sourceId:a.sourceId,mediaType:a.mediaType,catalogId:a.catalogId,items:[
            {id:'mal:123',mediaType:'anime.series',name:'MAL airing series fixture',poster:'https://image.tmdb.org/t/p/w342/anime.jpg'},
            {id:'mal:456',mediaType:'anime.movie',name:'MAL airing film fixture',poster:'https://image.tmdb.org/t/p/w342/anime.jpg'}
          ],sourceCount:2,nextSkip:null});
          const items=a.extras.search?(a.catalogId==='films'?[
            {id:'tmdb:90001',imdbId:'tt90001',mediaType:'movie',name:'Fixture cinema film',poster:'https://image.tmdb.org/t/p/w342/cinema.jpg'},
            {id:'local:9',mediaType:'movie',name:'Another film'},
            {id:'tmdb:90007',imdbId:'tt90007',mediaType:'movie',name:'Fixture alias movie'}
          ]:a.catalogId==='duplicate-search'?[
            {id:'tt90001',mediaType:'movie',name:'Fixture cinema film'},
            {id:'tt90005',mediaType:'movie',name:'Fixture cinema film sequel'}
          ]:a.catalogId==='anime'&&a.extras.search.toLowerCase()==='fixture anime series'?[{id:'tt90002',mediaType:'series',name:'Fixture anime series',poster:'https://image.tmdb.org/t/p/w342/anime.jpg'}]:[]):a.mediaType==='series'?[{id:'tt90002',mediaType:'series',name:'Fixture anime series',poster:'https://image.tmdb.org/t/p/w342/anime.jpg'}]:[{id:'tt90001',mediaType:'movie',name:'Fixture cinema film',poster:'https://image.tmdb.org/t/p/w342/cinema.jpg',addonPoster:'http://tsugi-addon-art.localhost/poster/'+'a'.repeat(32),background:'https://image.tmdb.org/t/p/w780/cinema.jpg'}];
          return reply({sourceId:a.sourceId,mediaType:a.mediaType,catalogId:a.catalogId,items,sourceCount:items.length,nextSkip:null});
        }
        if(!profile.sources.some(s=>s.sourceId===a.sourceId&&s.enabled)||a.catalogId!=='search'||a.mediaType!=='movie'||a.extras.search!=='original')return emit(null,'invalid-extras');
        const skip=Number(a.extras.skip??0);
        const items=[{id:skip===0?'tt123':'tt456',name:skip===0?'First original film':'Second original film',mediaType:'movie'}];
        if(a.kind==='catalog')profile.malReview={sourceId:a.sourceId,items};
        return reply({sourceId:a.sourceId,mediaType:'movie',catalogId:'search',items,sourceCount:1,nextSkip:skip+1});
      }
      default:return emit(null,'request');
    }
  };
  function assertFixtureUrl(url){if(url!=='https://example.invalid/private-fixture/manifest.json?token=fixture')throw Error('unexpected fixture endpoint');}
}

export async function verifyContentFirstWatch({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:1600,height:900}});
  try{
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.route('https://raw.githubusercontent.com/example/fixture/main/logo.svg',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72"><rect x="5" y="5" width="62" height="62" rx="14" fill="#b3624e"/><path d="M24 20L52 36 24 52Z" fill="white"/></svg>'}));
    await page.route('https://relations.yuna.moe/api/ids?**',route=>route.fulfill({json:{kitsu:new URL(route.request().url()).searchParams.get('id')==='90005'?90005:90004},headers:{'access-control-allow-origin':'*'}}));
    const posterImage=await readFile(new URL('../public/design/anime/art-torii.webp',import.meta.url));
    const heroImage=await readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url));
    const episodeImage=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
    const movieImage=await readFile(new URL('../public/design/shared/hero-train.webp',import.meta.url));
    const spotlightImages=[heroImage,movieImage,await readFile(new URL('../public/design/watch/watch-hero.webp',import.meta.url)),await readFile(new URL('../public/design/watch/watch-movies.webp',import.meta.url))];
    const spotlightImageIndex=new Map([[90008,0],[90022,1],[90060,2],[90061,3],[90025,1],[90021,2],[90062,3],[90063,0]]);
    // Protected addon images taint the canvas. Observe successful draws in
    // this fixture without requesting pixel access or changing image origins.
    await page.addInitScript(()=>{
      const draws=new WeakMap();
      window.__catalogueDraws=draws;
      const draw=CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
        const result=draw.call(this,source,...args);
        if(this.canvas.hasAttribute?.('data-catalogue-preview')&&source instanceof ImageBitmap){
          const image=this.canvas.previousElementSibling;
          draws.set(this.canvas,{source:image,url:image.src,width:this.canvas.width,height:this.canvas.height});
          window.__posterReuses=(window.__posterReuses??0)+1;
        }
        if(this.canvas.hasAttribute?.('data-catalogue-preview')&&source instanceof HTMLImageElement){
          draws.set(this.canvas,{source,url:source.currentSrc,width:this.canvas.width,height:this.canvas.height});
        }
        return result;
      };
    });
    async function assertArtwork(card){
      await card.scrollIntoViewIfNeeded();
      // The shared Artwork worker can leave the rendered pixels in a canvas
      // or swap to an image. Provider marks and empty stand-ins are not media art.
      const deadline=Date.now()+30_000;
      do{
        const painted=await card.evaluate(async node=>{
          const visible=el=>{
            const bounds=el.getBoundingClientRect(),style=getComputedStyle(el);
            return el.isConnected&&bounds.width>0&&bounds.height>0&&style.visibility==='visible'&&Number(style.opacity)>=.95;
          };
          const candidates=node.querySelectorAll('img[src]:not([src=""]):not([data-provider-mark] img):not([data-ui="provider-artwork"] img),canvas[data-ui="artwork"]');
          for(const el of candidates){
            if(!visible(el))continue;
            if(el instanceof HTMLImageElement){
              const src=el.currentSrc;
              if(!src||!el.complete||!el.naturalWidth||!el.naturalHeight)continue;
              try{await el.decode();if(el.currentSrc===src&&visible(el)&&el.complete&&el.naturalWidth>0)return true;}catch{}
            }else if(el instanceof HTMLCanvasElement&&el.width>0&&el.height>0){
              if(el.hasAttribute('data-catalogue-preview')){
                const draw=window.__catalogueDraws.get(el);
                if(draw&&draw.source===el.previousElementSibling&&draw.url&&draw.url===draw.source.currentSrc&&
                  draw.source.complete&&draw.source.naturalWidth>0&&draw.source.naturalHeight>0&&
                  draw.width===el.width&&draw.height===el.height&&getComputedStyle(draw.source).visibility==='hidden')return true;
                continue;
              }
              const ctx=el.getContext('2d');
              if(ctx&&[.25,.5,.75].some(f=>ctx.getImageData(Math.floor((el.width-1)*f),Math.floor((el.height-1)*f),1,1).data[3]>0))return true;
            }
          }
          return false;
        });
        if(painted)return;
        await page.waitForTimeout(50);
      }while(Date.now()<deadline);
      assert.fail('Expected visible decoded or painted artwork: '+card);
    }
    const discoveryPoster='https://cdn.myanimelist.net/images/anime/1/90004.jpg';
    const missingDiscoveryPoster='https://cdn.myanimelist.net/images/anime/1/90004l.webp';
    let missingDiscoveryArtRequests=0,discoveryArtRequests=0;
    await page.route(missingDiscoveryPoster,route=>{missingDiscoveryArtRequests++;return route.fulfill({status:404,headers:{'access-control-allow-origin':'*'},body:''});});
    await page.route(discoveryPoster,route=>{discoveryArtRequests++;return route.fulfill({contentType:'image/webp',body:posterImage,headers:{'access-control-allow-origin':'*'}});});
    const missingResumePoster='https://image.tmdb.org/t/p/w500/resume-missing.jpg';
    const availableResumePoster='https://image.tmdb.org/t/p/w500/resume-present.jpg';
    let missingResumeRequests=0,availableResumeRequests=0;
    await page.route('https://image.tmdb.org/t/p/**',route=>{
      const url=route.request().url();
      if(url===missingResumePoster){missingResumeRequests++;return route.fulfill({status:404,headers:{'access-control-allow-origin':'*'},body:''});}
      if(url===availableResumePoster)availableResumeRequests++;
      const spotlightId=/spotlight-([0-9]+)\.jpg$/.exec(url)?.[1];
      const body=spotlightId?spotlightImages[spotlightImageIndex.get(Number(spotlightId))??0]:url.includes('episode')?episodeImage:url.includes('/w1280/')||url.includes('/w780/')?heroImage:url.includes('film')||url.includes('cinema')?movieImage:posterImage;
      return route.fulfill({contentType:'image/webp',body,headers:{'access-control-allow-origin':'*'}});
    });
    await page.route('https://images.metahub.space/background/**',route=>{
      const url=route.request().url();
      const body=url.includes('/tt90023/')?movieImage:url.includes('/tt90024/')?episodeImage:url.includes('/tt901')?posterImage:heroImage;
      return route.fulfill({contentType:'image/webp',body,headers:{'access-control-allow-origin':'*'}});
    });
    let addonArtRequests=0;
    await page.route('http://tsugi-addon-art.localhost/poster/**',route=>{
      addonArtRequests++;return route.fulfill({contentType:'image/webp',body:posterImage,headers:{'access-control-allow-origin':'*','cache-control':'no-store'}});
    });
    const tvmazeRequests=[];
    let tvmazeSearchUnavailable=false;
    const tvmazePoster='https://static.tvmaze.com/uploads/images/medium_portrait/1/90021.jpg';
    await page.route('https://static.tvmaze.com/uploads/images/medium_portrait/1/**',route=>{
      const url=route.request().url();
      const body=url.endsWith('/90022.jpg')?heroImage:url.endsWith('/90023.jpg')?movieImage:url.endsWith('/90024.jpg')?episodeImage:posterImage;
      return route.fulfill({contentType:'image/webp',body,headers:{'access-control-allow-origin':'*'}});
    });
    await page.route('https://api.tvmaze.com/**',route=>{
      const url=new URL(route.request().url());
      tvmazeRequests.push(url.pathname);
      if(tvmazeSearchUnavailable&&url.pathname==='/search/shows')return route.fulfill({status:503,body:'unavailable',headers:{'access-control-allow-origin':'*'}});
      const show={id:21,name:'Family Guy',type:'Animation',status:'Running',rating:{average:8.2},genres:['Comedy'],externals:{imdb:'tt90021'},image:{medium:tvmazePoster},premiered:'1999-01-31'};
      // Populate long, real-shaped rows; a single-poster fixture cannot
      // reproduce grid intrinsic-width expansion or test navigation arrows.
      const fillers=Array.from({length:24},(_,i)=>({...show,id:100+i,name:'TVmaze drama fixture '+String(i+1).padStart(2,'0'),type:'Scripted',status:i%2===0?'Ended':'Running',rating:{average:5+i/10},language:'Korean',genres:['Drama','Romance'],network:{country:{code:'KR'}},externals:{imdb:'tt'+(90100+i)}}));
      if(url.pathname==='/shows')return route.fulfill({json:[show,
        {...show,id:22,name:'Korean drama fixture',type:'Scripted',language:'Korean',genres:['Drama','Romance'],network:{country:{code:'KR'}},rating:{average:9.2},summary:'<p>A synthetic drama synopsis for the editorial layout.</p>',image:{medium:tvmazePoster.replace('90021','90022')},externals:{imdb:'tt90022'}},
        {...show,id:23,name:'Crime and thriller fixture',type:'Scripted',genres:['Crime','Thriller','Mystery','Action'],image:{medium:tvmazePoster.replace('90021','90023')},externals:{imdb:'tt90023'}},
        {...show,id:24,name:'Fantasy fixture',type:'Scripted',genres:['Fantasy'],premiered:'2025-03-01',image:{medium:tvmazePoster.replace('90021','90024')},externals:{imdb:'tt90024'}},
        ...fillers
      ],headers:{'access-control-allow-origin':'*'}});
      const web=url.pathname==='/schedule/web';
      const row=web?{_embedded:{show}}:{show};
      return route.fulfill({json:[row,row,{show:{...show,name:'Unmapped series',externals:{imdb:null}}},...(web?fillers.map(show=>({_embedded:{show}})):[])],headers:{'access-control-allow-origin':'*'}});
    });
    const animeGenreRequests=[],animeScheduleRequests=[];
    await page.route('https://api.tenrai.org/v1/**',route=>{
      const url=new URL(route.request().url()),films=url.searchParams.get('type')==='movie';
      const base={mal_id:films?90005:90004,title:films?'Public anime film fixture':'Public anime discovery fixture',type:films?'Movie':'TV',rating:'PG-13 - Teens 13 or older',score:8.6,images:{webp:{large_image_url:missingDiscoveryPoster},jpg:{image_url:discoveryPoster}},synopsis:'Independent discovery without addon installation.',year:2026,season:'fall',airing:!films,genres:[{name:'Action'},{name:'Drama'}],broadcast:{day:'Sundays',time:'23:00',timezone:'Asia/Tokyo'}};
      const extra=(id,title,genre)=>({...base,mal_id:id,title,genres:[{name:genre}],airing:false});
      if(url.pathname.endsWith('/schedules')){
        const day=url.searchParams.get('filter'),pageNumber=Number(url.searchParams.get('page')||'1');
        assert.ok(['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].includes(day));
        assert.equal(url.searchParams.get('sfw'),'true');
        animeScheduleRequests.push({day,page:pageNumber});
        const sourceDay=day[0].toUpperCase()+day.slice(1)+'s';
        const scheduled=(id,title,time)=>({...base,mal_id:id,title,broadcast:{day:sourceDay,time,timezone:'Asia/Tokyo'},airing:true});
        const first=scheduled(90004,base.title,'23:00');
        const early=scheduled(90101,'Morning schedule fixture','08:00');
        const midday=scheduled(90102,'Midday schedule fixture','12:00');
        const late=scheduled(90103,'Late schedule fixture','23:30');
        const wrong=scheduled(90104,'Wrong weekday fixture','09:00');
        wrong.broadcast.day=day==='monday'?'Tuesdays':'Mondays';
        const data=pageNumber===1?[first,early,{...midday,airing:false,title:'Completed seasonal fixture'},wrong]:[midday,first,late];
        return route.fulfill({json:{data,pagination:{has_next_page:pageNumber===1}},headers:{'access-control-allow-origin':'*'}});
      }
      const genreId=url.searchParams.get('genres');
      const genreNames={'1':'Action','2':'Adventure','4':'Comedy','8':'Drama','10':'Fantasy','14':'Horror','7':'Mystery','22':'Romance','24':'Sci-Fi','36':'Slice of Life','30':'Sports','37':'Supernatural'};
      if(genreId)animeGenreRequests.push(genreId);
      const data=genreId&&genreNames[genreId]?[extra(91000+Number(genreId),genreNames[genreId]+' genre fixture',genreNames[genreId]),extra(91999,'Mismatched genre fixture','Drama')]:
        url.searchParams.get('filter')==='bypopularity'?[base,...['Fantasy','Mystery','Drama','Action'].map((genre,i)=>extra(90040+i,'Popular anime fixture '+(i+2),genre))]:
        url.pathname.endsWith('/seasons/upcoming')?[extra(90044,'Upcoming anime fixture','Fantasy')]:
        url.pathname.endsWith('/seasons/now')?[base,extra(90046,'Completed seasonal fixture','Action')]:[base];
      return route.fulfill({json:{data},headers:{'access-control-allow-origin':'*'}});
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture;f.boardFixture=true;f.sequence=110;
      // Match the real Windows bridge: framed native previews require miniPlayer.
      window.aiostreamsApp.miniPlayer=true;
      localStorage.setItem('tsugi.landscape.local-only','true');
      const addon=(sourceId,name,resources,catalogs=[],enabled=true)=>({sourceId,enabled,manifest:{id:'fixture.'+sourceId,name,version:'1.0.0',resources,configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs}});
      const catalog=(id,mediaType,name,extras=[])=>({id,mediaType,name,extras});
      const searchExtra={name:'search',required:false,options:[],optionsLimit:null};
      f.profiles[0].sources=[
        addon(101,'Catalogue only',['catalog','meta'],[catalog('films','movie','Popular films',[searchExtra]),catalog('anime','series','Trending anime',[searchExtra]),catalog('mal.airing','anime','MAL Airing Now'),catalog('broken','movie','Unavailable catalogue'),catalog('empty','movie','Empty catalogue'),catalog('duplicate-search','movie','More films',[{...searchExtra,required:true}])]),
        addon(102,'Streaming only',['stream']),
        addon(103,'Metadata only',['meta']),
        addon(104,'Failed stream addon',['stream']),
        addon(105,'Disabled addon',['catalog','stream'],[catalog('disabled','movie','Disabled films')],false)
      ];
      f.profiles.push({...structuredClone(f.profiles[0]),profileId:2,name:'Stream only',sources:[addon(106,'Independent stream',['stream'])]});
      f.profiles.push({...structuredClone(f.profiles[0]),profileId:3,name:'Browse only',sources:[]});
      // Model persisted native history and local artwork at a fresh renderer startup.
      const history=(id,title)=>({progress:{mediaType:'movie',itemId:id,videoId:id,title,episodeTitle:null,positionMs:45000,durationMs:120000,completed:false},updatedAt:Date.now()});
      f.profiles[0].history=[history('tt90031','Saved fallback fixture'),history('tt90033','Context removal fixture')];
      const key=id=>JSON.stringify(['movie',id,id]);
      localStorage.setItem('tsugi-watch-artwork-v2:1',JSON.stringify({[key('tt90031')]:['https://image.tmdb.org/t/p/w500/resume-missing.jpg','https://image.tmdb.org/t/p/w500/resume-present.jpg','https://example.invalid/private-fixture/manifest.json?token=fixture']}));
      localStorage.setItem('tsugi-watch-artwork-v1:2',JSON.stringify({[key('tt90032')]:'https://image.tmdb.org/t/p/w500/resume-present.jpg'}));
      f.profiles[1].history=[history('tt90032','Legacy artwork fixture')];
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    const profilePicker=watch.locator('[data-ui="watch-profile-picker"]');
    await profilePicker.getByRole('button',{name:'Default 5 addons',exact:true}).waitFor();
    async function assertProfileFits(label){
      await page.waitForFunction(()=>document.fonts.status==='loaded');
      const size=await watch.evaluate(root=>{
        const p=root.querySelector('[data-ui="watch-profile-picker"]'),r=root.getBoundingClientRect();
        const controls=Array.from(p.querySelectorAll('button,input')).filter(node=>node.getBoundingClientRect().width>0);
        return {height:root.clientHeight,scrollHeight:root.scrollHeight,width:root.clientWidth,scrollWidth:root.scrollWidth,
          allVisible:controls.every(node=>{const b=node.getBoundingClientRect();return b.top>=r.top&&b.bottom<=r.bottom+1&&b.left>=r.left&&b.right<=r.right+1;})};
      });
      assert.ok(size.scrollHeight<=size.height+1&&size.scrollWidth<=size.width+1&&size.allVisible,label+' profile chooser fits: '+JSON.stringify(size));
    }
    await assertProfileFits('1600x900');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-profile-desktop-fit.png'),animations:'disabled'});
    await page.setViewportSize({width:1024,height:640});
    await assertProfileFits('1024x640');
    await profilePicker.getByRole('button',{name:'Create profile',exact:true}).click();
    await profilePicker.getByLabel('Profile name',{exact:true}).fill('New profile fixture');
    await assertProfileFits('1024x640 create form');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-profile-create-fit.png'),animations:'disabled'});
    await profilePicker.getByRole('button',{name:'Cancel',exact:true}).click();
    await page.setViewportSize({width:1600,height:900});
    await profilePicker.getByRole('button',{name:'Default 5 addons',exact:true}).click();
    const hubPicker=watch.locator('[data-ui="watch-hub-picker"]');
    await hubPicker.waitFor();
    await page.setViewportSize({width:2560,height:1200});
    assert.ok(await hubPicker.evaluate(hub=>{
      const bounds=hub.getBoundingClientRect();
      const title=hub.querySelector('.tsugi-streaming-titlebar').getBoundingClientRect();
      return title.left-bounds.left<=65&&bounds.right-title.right<=65&&title.width>2300;
    }),'Streaming Hub uses its normal edge padding at 2560px');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-streaming-wide-insets.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    const preview=hubPicker.locator('.tsugi-streaming-feature[data-selected="true"]');
    const featureHeading=preview.getByRole('heading');
    const choice=destination=>hubPicker.locator('[data-watch-destination="'+destination+'"]');
    for(const [destination,asset,title] of [['standalone','movies','Movies & TV'],['anime','anime','Anime Hub'],['aio','aio','AIOStreams']]){
      await choice(destination).click();
      assert.equal(await choice(destination).getAttribute('aria-pressed'),'true');
      assert.equal(await featureHeading.innerText(),title);
      const img=preview.locator('img');
      assert.equal(await img.getAttribute('src'),'/design/watch/desk-'+asset+'.webp');
      await img.evaluate(node=>node.decode());
      assert.ok(await img.evaluate(node=>node.naturalWidth===1817&&node.naturalHeight===866&&getComputedStyle(node).filter==='none'),'sharp bundled preview artwork');
      assert.equal(await img.getAttribute('data-preview-art'),destination);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-streaming-'+asset+'.png')});
    }
    await choice('aio').press('ArrowUp');
    await hubPicker.locator('[data-watch-destination="anime"][aria-pressed="true"]').waitFor();
    assert.ok(await choice('anime').evaluate(node=>node===document.activeElement),'arrow navigation selects and focuses the exact row');
    assert.equal(await featureHeading.innerText(),'Anime Hub');
    assert.ok(await hubPicker.isVisible(),'previewing a choice does not enter the hub');
    assert.equal(await hubPicker.locator('[data-watch-destination][aria-pressed="true"]').count(),1);
    const chooserActions=hubPicker.locator('footer > button,.tsugi-watch-chooser-settings button');
    assert.equal(await chooserActions.count(),4,'Back, Continue, Watch settings and Updates remain available');
    for(const name of ['Back','Continue','Watch settings','Tsugi updates']){
      assert.equal(await hubPicker.getByRole('button',{name,exact:true}).count(),1,name+' is present');
    }
    assert.ok(await chooserActions.evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().height>=44)),'chooser keeps 44px action targets');
    const updateShortcut=hubPicker.getByRole('button',{name:'Tsugi updates',exact:true});
    assert.equal(await updateShortcut.getAttribute('data-ui'),'tsugi-release-shortcut');
    await updateShortcut.click();
    const updateDialog=page.getByRole('dialog',{name:'App settings',exact:true});
    const updateRegion=updateDialog.getByRole('region',{name:'Tsugi updates',exact:true});
    await updateDialog.waitFor({state:'visible'});
    await updateRegion.waitFor({state:'visible'});
    await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="tsugi-release-settings"] h3'));
    await updateDialog.getByRole('button',{name:'Close',exact:true}).click();
    await updateDialog.waitFor({state:'hidden'});
    assert.ok(await hubPicker.isVisible(),'checking updates does not leave the hub chooser');
    await hubPicker.getByRole('button',{name:'Watch settings',exact:true}).click();
    await hubPicker.waitFor({state:'hidden'});
    await watch.getByRole('button',{name:'Back to streaming hub',exact:true}).click();
    await hubPicker.waitFor();
    assert.equal(await featureHeading.innerText(),'Anime Hub','returning from Watch settings retains the selection');
    await hubPicker.getByRole('button',{name:'Watch profile: Default',exact:true}).click();
    await profilePicker.getByRole('button',{name:'Default 5 addons',exact:true}).click();
    await choice('standalone').click();
    for(const [width,height] of [[1600,900],[1440,900],[1040,850],[768,950],[390,844]]){
      await page.setViewportSize({width,height});
      const geometry=await hubPicker.evaluate(node=>{
        const mid=el=>{const b=el.getBoundingClientRect();return (b.top+b.bottom)/2;};
        const root=node.closest('.tsugi-direct-watch');
        const grid=node.querySelector('.tsugi-streaming-bento').getBoundingClientRect();
        const footer=node.querySelector('footer');
        const rect=footer.getBoundingClientRect();
        return {fits:root.scrollWidth<=root.clientWidth+1,rows:[...node.querySelectorAll('[data-watch-destination]')].map(e=>e.getBoundingClientRect().toJSON()),
          footerBelowGrid:rect.top>=grid.bottom-1,footer:rect.bottom,sticky:getComputedStyle(footer).position==='sticky',
          baseline:Math.abs(mid(node.querySelector('.tsugi-brand-wordmark'))-mid(node.querySelector('.tsugi-streaming-crumbs'))),
          mastY:node.querySelector('.tsugi-streaming-mast-inner').getBoundingClientRect().top};
      });
      assert.ok(geometry.fits&&geometry.baseline<=1&&geometry.mastY>=39,'chooser fits beneath native title strip: '+JSON.stringify(geometry));
      assert.ok(geometry.rows.every((a,i)=>geometry.rows.slice(i+1).every(b=>a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top)),'cards do not overlap');
      if(width<=755&&height<=850){
        assert.ok(geometry.sticky&&geometry.footer<=height+1,'compact actions stay reachable below the viewport content');
        const lastCard=choice('aio');
        const continueButton=hubPicker.getByRole('button',{name:'Continue',exact:true});
        await lastCard.evaluate(button=>button.scrollIntoView({block:'center',behavior:'instant'}));
        assert.ok(await lastCard.evaluate(button=>{
          const card=button.getBoundingClientRect();
          const footer=button.closest('.tsugi-streaming-panel').querySelector('footer').getBoundingClientRect();
          const center=document.elementFromPoint(card.left+card.width/2,card.top+card.height/2);
          return button.contains(center)&&card.bottom<=footer.top+1;
        }),'the last Bento card can scroll entirely above the compact footer');
        await continueButton.click({trial:true});
      }else{
        assert.ok(geometry.footerBelowGrid,'actions stay below the Bento cards');
      }
      if(width>755)assert.ok(geometry.footer<=height+1,'desktop actions fit in the first viewport');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-streaming-fit-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1600,height:900});
    await choice('standalone').dblclick();
    await hubPicker.waitFor({state:'hidden'});
    const board=watch.locator('[data-ui="watch-catalogue-board"]');
    const film=board.locator('[data-ui="poster-card"][aria-label="Fixture cinema film"]');
    await film.waitFor();
    assert.equal(await board.locator('[data-ui="media-row"]').count()>0,true);
    assert.equal(await film.getAttribute('data-ui'),'poster-card');
    await assertArtwork(film);
    assert.ok(await film.locator('img').evaluateAll(nodes=>nodes.length>0&&nodes.every(node=>getComputedStyle(node).filter==='none')),'addon poster remains sharp');
    assert.ok(addonArtRequests>0,'the imported addon poster is requested without an override');
    const malRow=board.locator('[data-ui="watch-catalogue-shelf"]').filter({hasText:'MAL Airing Now'});
    await malRow.getByRole('button',{name:'MAL airing series fixture',exact:true}).waitFor();
    assert.equal(await malRow.getByRole('button',{name:'MAL airing film fixture',exact:true}).count(),1);
    assert.equal(await malRow.locator('[data-ui="poster-card"]').first().getAttribute('aria-label'),'MAL airing series fixture');
    const customTemplate='https://postersplus.cc/poster?imdb_id={imdb_id}&access_key=fixture-poster-key';
    let customRequests=0;
    await page.route(/^http:\/\/tsugi-addon-art\.localhost\/poster\/b[a-f0-9]{31}\//,route=>{if(route.request().url().includes('/tt90001/'))customRequests++;return route.fulfill({status:404});});
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Settings',exact:true}).click();
    await watch.locator('[data-ui="watch-settings-navigation"]').getByRole('button',{name:'Artwork',exact:true}).click();
    const posterSettings=watch.locator('[data-ui="watch-poster-settings"]');
    assert.equal(await posterSettings.getByRole('button',{name:/^(PostersPlus|BetterPosters)$/}).count(),0,'no generic poster preset substitutes for the user configuration');
    const posterInput=posterSettings.getByLabel('Custom poster URL pattern',{exact:true});
    assert.equal(await posterInput.getAttribute('type'),'password','personal URL is masked while editing');
    await posterInput.fill(customTemplate);
    assert.ok(await posterInput.evaluate(node=>{const s=getComputedStyle(node);const b=node.getBoundingClientRect();return b.width<=561&&b.height>=42&&s.backgroundColor!=='rgb(255, 255, 255)'&&s.backgroundColor!=='transparent';}),'poster field uses the shared dark bounded settings control');
    await posterSettings.getByRole('button',{name:'Save poster preference',exact:true}).click();
    await posterSettings.getByText('Custom posters enabled for this profile.',{exact:true}).waitFor();
    assert.equal(await posterInput.inputValue(),'','saved private configuration is not echoed');
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('fixture-poster-key')),false,'configured poster key never enters browser storage');
    assert.ok(await page.evaluate(template=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.profileId===1&&a.action.kind==='poster-pattern-save'&&a.action.pattern===template),customTemplate),'personal URL is saved by the scoped native bridge');
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Home',exact:true}).click();
    await film.waitFor();
    await film.scrollIntoViewIfNeeded();
    await assertArtwork(film);
    assert.ok(customRequests>0,'native custom poster capability was requested');
    console.log('PASS: opt-in custom poster requests fall back to original catalogue art on provider failure.');
    const cachedResume=board.locator('[data-ui="watch-continue-shelf"] [data-ui="wide-card"]').filter({hasText:'Saved fallback fixture'});
    await cachedResume.waitFor();
    await cachedResume.scrollIntoViewIfNeeded();
    await cachedResume.locator('[data-ui="wide-card-time"]').filter({hasText:'2 min left'}).waitFor();
    await assertArtwork(cachedResume);
    assert.ok(missingResumeRequests>0&&availableResumeRequests>0,'persisted resume artwork falls back after a failed first URL');
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='tmdb-title'&&a.action.itemId==='tt90031')),false);
    const homeRequests=()=>page.evaluate(()=>window.__stremioFixture.calls.filter(call=>
      call.kind==='profile-request'&&call.action.kind==='browse-catalog'&&
      ['films','mal.airing'].includes(call.action.catalogId)&&!call.action.extras.search).length);
    if(process.env.TSUGI_HOME_RETURN==='1'){
      await film.scrollIntoViewIfNeeded();
      await film.locator('canvas[data-catalogue-preview]').waitFor({state:'visible',timeout:8000});
      await page.evaluate(()=>{window.__posterReuses=0;});
    }
    const beforeReturn=await homeRequests(),failedBeforeReturn=missingResumeRequests;
    assert.ok(beforeReturn>=2);
    const returnNav=watch.locator('.tsugi-watch-nav');
    await returnNav.getByRole('button',{name:'Continue watching',exact:true}).click();
    await film.waitFor({state:'detached'});
    if(process.env.TSUGI_HOME_RETURN==='1'){
      await page.evaluate(()=>{
        window.__scrollBurst=setInterval(()=>document.dispatchEvent(new Event('scroll')),16);
      });
    }
    await returnNav.getByRole('button',{name:'Home',exact:true}).click();
    await film.waitFor();
    await malRow.waitFor();
    if(process.env.TSUGI_HOME_RETURN==='1'){
      await film.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await page.evaluate(()=>clearInterval(window.__scrollBurst));
      assert.equal(await film.locator('img[data-ui="artwork"]').count(),0,'catalogue arrives during scrolling without poster work');
      console.log('PASS: Home cards arrive while artwork waits for scrolling to settle.');
    }
    await assertArtwork(cachedResume);
    const leadImage=cachedResume.locator('img[fetchpriority="high"]');
    assert.equal(await leadImage.evaluate(img=>getComputedStyle(img).transitionProperty.includes('opacity')),false);
    assert.equal(missingResumeRequests,failedBeforeReturn,'lead uses the last successful image first');
    assert.equal(await homeRequests(),beforeReturn,'populated addon rows survive a trip away from Home');
    console.log('PASS: returning Home restores populated rows and the successful lead artwork without a fade.');
    if(process.env.TSUGI_HOME_RETURN==='1'){
      await film.scrollIntoViewIfNeeded();
      await page.waitForFunction(()=>window.__posterReuses>0,null,{timeout:8000});
      await assertArtwork(film);
      console.log('PASS: a reduced catalogue preview was reused after navigation.');
      await watchHomeAppearance(watch).refresh();
      await page.waitForFunction(count=>window.__stremioFixture.calls.filter(call=>
        call.kind==='profile-request'&&call.action.kind==='browse-catalog'&&
        ['films','mal.airing'].includes(call.action.catalogId)&&!call.action.extras.search).length>count,beforeReturn);
      await film.waitFor();
      console.log('PASS: explicit refresh bypasses the Home snapshot.');
      return;
    }
    const resumeImages=board.locator('[data-home-resume] [data-ui="wide-card-image"]');
    await page.waitForFunction(()=>document.querySelectorAll('[data-home-resume] [data-ui="wide-card-image"]').length>=2);
    assert.ok(await resumeImages.evaluateAll(images=>{const tops=images.map(el=>el.getBoundingClientRect().top);return Math.max(...tops)-Math.min(...tops)<=1;}),'Continue watching images share one top edge despite different card sizes');
    const cardMenu=page.locator('[data-ui="watch-card-menu"]');
    // The test double only handles explicit, profile-scoped webhook requests.
    // Nothing goes to Discord; the native unit tests cover payload validation.
    await page.evaluate(()=>{
      const host=window.aiostreamsApp,f=window.__stremioFixture,send=host.send.bind(host);
      const fixture=window.__discordShareFixture={posts:[],reviews:0,review:null,privateMode:false};
      host.send=message=>{
        const raw=message.action;
        if(message.type!=='stremio-request'||raw?.kind!=='profile-request'||raw.action?.kind!=='discord-webhook')return send(message);
        const a=raw.action.action,id=raw.profileId;
        const reply=(data,error=null)=>queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,data:data===null?null:{...data,profileId:id},error}));
        if(id!==f.active)return reply(null,'profile-changed');
        if(a.kind==='status')return reply({privateMode:fixture.privateMode,destinations:[{destinationId:1,label:'Film club',enabled:true,configured:true},{destinationId:2,label:'Disabled club',enabled:false,configured:true}]});
        if(a.kind==='discard-share'){
          if(fixture.review?.reviewId===a.reviewId)fixture.review=null;
          return reply({state:'discarded'});
        }
        if(fixture.privateMode)return reply(null,'discord-webhook-private');
        if(a.destinationId!==1)return reply(null,'discord-webhook-disabled');
        if(a.kind==='review-share'){
          const m=a.media;
          if(m.kind!=='movie'||m.catalogue?.kind!=='imdb'||m.catalogue?.id!=='tt90001')return reply(null,'discord-webhook-media');
          const embed={title:m.title,description:'Movie'+(m.subtitle?' · '+m.subtitle:'')+(m.rating===undefined?'':'\nRating: '+m.rating+'/10')+(m.comment?'\n\n'+m.comment:''),color:0xF17960,url:'https://www.imdb.com/title/tt90001/'};
          fixture.review={reviewId:(++fixture.reviews).toString(16).padStart(32,'0'),destinationId:1,destinationLabel:'Film club',preview:{username:'TSUGI',allowed_mentions:{parse:[],users:[],roles:[],replied_user:false},embeds:[embed]}};
          return reply(fixture.review);
        }
        if(a.kind==='send-share'){
          if(a.confirm!==true||fixture.review?.reviewId!==a.reviewId)return reply(null,'discord-webhook-review');
          fixture.posts.push(fixture.review);fixture.review=null;return reply({state:'sent'});
        }
        return reply(null,'unsupported');
      };
    });
    const shareDialog=page.getByRole('dialog',{name:'Share to Discord',exact:true});
    const openShare=async()=>{await film.click({button:'right'});await cardMenu.getByRole('menuitem',{name:'Share to Discord',exact:true}).click();await shareDialog.waitFor();};
    await openShare();
    const destination=shareDialog.getByRole('combobox',{name:'Destination',exact:true});
    await destination.getByRole('option',{name:'Film club',exact:true}).waitFor({state:'attached'});
    assert.equal(await destination.getByRole('option',{name:'Disabled club',exact:true}).count(),0);
    assert.equal(await shareDialog.getByRole('textbox',{name:'Display title',exact:true}).inputValue(),'Fixture cinema film');
    await destination.selectOption('1');
    await shareDialog.getByRole('combobox',{name:'Rating (optional)',exact:true}).selectOption('8');
    await shareDialog.getByRole('textbox',{name:'Comment (optional)',exact:true}).fill('Enjoyed it');
    await shareDialog.getByRole('button',{name:'Preview message',exact:true}).click();
    const sharePreview=shareDialog.locator('[data-ui="discord-share-preview"]');
    await sharePreview.waitFor();
    assert.equal(await page.evaluate(()=>window.__discordShareFixture.posts.length),0,'review never posts');
    assert.match(await sharePreview.innerText(),/https:\/\/www\.imdb\.com\/title\/tt90001\//);
    assert.match(await sharePreview.innerText(),/Rating: 8\/10/);
    await shareDialog.getByRole('button',{name:'Edit message',exact:true}).click();
    await page.waitForFunction(()=>window.__discordShareFixture.review===null);
    await shareDialog.getByRole('button',{name:'Preview message',exact:true}).click();
    await sharePreview.waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'discord-share-preview.png'),animations:'disabled'});
    await shareDialog.getByRole('button',{name:'Send message',exact:true}).click();
    await shareDialog.getByText('Message delivered to Discord.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__discordShareFixture.posts.length),1);
    await shareDialog.getByRole('button',{name:'Done',exact:true}).click();
    await shareDialog.waitFor({state:'hidden'});
    await page.evaluate(()=>{window.__discordShareFixture.privateMode=true;});
    await openShare();
    await shareDialog.getByText('Webhook Private mode is on. Manage destinations in App settings.',{exact:true}).waitFor();
    assert.equal(await shareDialog.getByRole('button',{name:'Send message',exact:true}).count(),0);
    await shareDialog.getByRole('button',{name:'Close',exact:true}).click();
    await shareDialog.waitFor({state:'hidden'});
    console.log('PASS: reviewed Discord media sharing, enabled destination selection, edit/discard, explicit confirmation and Private mode');
    await film.click({button:'right'});
    await cardMenu.getByRole('menuitem',{name:'Add to favorites',exact:true}).click();
    await film.click({button:'right'});
    await cardMenu.getByRole('menuitem',{name:'Remove from favorites',exact:true}).click();
    await film.click({button:'right'});
    await cardMenu.getByRole('menuitem',{name:'Add to queue',exact:true}).click();
    await film.click({button:'right'});
    await cardMenu.getByRole('menuitem',{name:'Remove from queue',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.__stremioFixture.profiles[0].collections.favorites.length+window.__stremioFixture.profiles[0].collections.queue.length),0,'right-click collection mutations use the active profile');
    await film.click({button:'right'});
    await cardMenu.waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    await cardMenu.waitFor({state:'hidden'});
    const removeCard=board.locator('[data-ui="watch-continue-shelf"] [data-ui="wide-card"]').filter({hasText:'Context removal fixture'});
    await removeCard.locator('button').click({button:'right'});
    await cardMenu.getByRole('menuitem',{name:'Remove from Continue watching',exact:true}).click();
    await cardMenu.getByRole('menuitem',{name:'Confirm removal of saved progress',exact:true}).click();
    await removeCard.waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>window.__stremioFixture.profiles[0].history.some(row=>row.progress.itemId==='tt90033')),false);
    assert.equal(await cachedResume.count(),1,'other resume entry preserved');
    console.log('PASS: scoped Watch card collection and confirmed history actions');
    const shelfFont=await board.locator('[data-ui="media-row-title"]').first().evaluate(el=>({family:getComputedStyle(el).fontFamily,weight:Number(getComputedStyle(el).fontWeight)}));
    assert.match(shelfFont.family,/^Onest(?:,|$)/);
    assert.ok(await page.evaluate(async()=>{const faces=await document.fonts.load('600 18px Onest','Popular films');return faces.some(face=>face.family==='Onest'&&face.status==='loaded');}));
    assert.ok(shelfFont.weight>=600&&shelfFont.weight<=750);
    const heroFont=await board.locator('[data-ui="hero"] h2').evaluate(el=>({
      logo:!!el.querySelector('.tsugi-watch-featured-logo'),family:getComputedStyle(el).fontFamily,
      weight:Number(getComputedStyle(el).fontWeight),style:getComputedStyle(el).fontStyle,
    }));
    if(heroFont.logo){
      assert.match(heroFont.family,/^Onest(?:,|$)/);
      assert.ok(heroFont.weight>=600&&heroFont.weight<=750);
    }else{
      assert.match(heroFont.family,/^Arial/);
      assert.equal(heroFont.style,'italic');
      assert.equal(heroFont.weight,1000);
    }
    await watch.evaluate(node=>node.scrollTo({top:0}));
    const hero=board.locator('[data-ui="hero"]');
    assert.equal(await hero.evaluate(node=>getComputedStyle(node).borderRadius),'0px');
    assert.ok(await hero.evaluate(node=>{
      const r=node.getBoundingClientRect(),root=node.closest('.tsugi-direct-watch'),rail=root.querySelector('.tsugi-watch-shared-rail');
      const bounds=root.getBoundingClientRect(),side=rail.getBoundingClientRect();
      const header=root.querySelector('.tsugi-watch-hub>header').getBoundingClientRect();
      return Math.abs(r.left-side.right)<=3&&Math.abs(r.right-(bounds.left+root.clientLeft+root.clientWidth))<=3&&Math.abs(r.top)<=3&&header.top>=40&&parseFloat(getComputedStyle(root).borderTopWidth)===0;
    }),'Home hero reaches the actual window top, rail and content edges while masthead controls clear native drag');
    assert.equal(await watch.locator('[data-ui="tsugi-workspace-titlebar"]').isVisible(),false,'cinematic Home has no opaque generic titlebar');
    assert.equal(await board.locator('[data-ui="watch-catalogue-shelf"]>small').count(),0);
    async function assertWatchRailChrome(searchLabel, refreshLabel) {
      const rail=watch.locator('.tsugi-watch-shared-rail');
      const header=watch.locator('.tsugi-watch-hub>header');
      assert.equal(await rail.getAttribute('data-expanded'),'false');
      assert.ok(await rail.evaluate(node=>{
        const buttons=[...node.querySelectorAll('.tsugi-rail-media button')];
        return Math.abs(node.getBoundingClientRect().width-72)<1&&buttons.length===4&&
          buttons.every(button=>button.getBoundingClientRect().height>=34&&button.getAttribute('aria-label'));
      }),'collapsed Watch rail retains all four media destinations');
      const selected=rail.locator('[data-ui="watch-hub-navigation"] button[aria-current="page"]');
      await selected.waitFor();
      assert.equal(await selected.getAttribute('aria-pressed'),'true','active rail navigation retains selection semantics');
      assert.ok(await selected.evaluate(node=>{const style=getComputedStyle(node);return ['borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth'].every(key=>style[key]==='0px');}),'selected sidebar item has no accent stripe on any edge');
      assert.equal(await header.locator('.tsugi-watch-heading-copy>p').count(),1,'masthead retains only the profile context, not helper copy');
      assert.equal(await header.locator('button:not(.watch-tools button),.tsugi-watch-header-search').count(),0,'header actions are limited to appearance and motion');
      const slot=rail.locator('[data-ui="watch-rail-search"]');
      const search=slot.getByRole('button',{name:searchLabel,exact:true});
      await search.waitFor();
      assert.equal(await search.count(),1);
      assert.equal(await search.getAttribute('aria-haspopup'),'dialog');
      assert.equal(await search.locator('[data-rail-glyph="search"]').count(),1);
      assert.equal(await slot.locator('button').count(),1,'one scoped search action');
      assert.equal(await search.getAttribute('aria-keyshortcuts'),'Control+k Meta+k');
      assert.equal(await search.locator('kbd').isVisible(),false,'compact search keeps only the icon');
      assert.deepEqual(await rail.locator('[data-ui="watch-hub-navigation"] .tsugi-rail-label').allTextContents(),['Explore','Your library']);
      const utility=rail.locator('[data-ui="watch-rail-actions"]');
      if(refreshLabel){
        if(refreshLabel==='Refresh catalogues'){
          const settings=watchHomeAppearance(watch);
          await settings.open();
          await settings.layout.getByRole('button',{name:refreshLabel,exact:true}).waitFor();
          await settings.close();
        }else await watch.locator('[data-ui="watch-catalogue-board"]').getByRole('button',{name:refreshLabel,exact:true}).waitFor();
        assert.equal(await rail.getByRole('button',{name:refreshLabel,exact:true}).count(),0,'refresh is not duplicated on the rail');
      }
      assert.deepEqual(await utility.locator('button').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['Streaming hubs','Settings'],'utilities are separate from browsing');
      assert.ok(await utility.locator('button').evaluateAll(nodes=>nodes.every((node,index)=>index===0||node.getBoundingClientRect().top-nodes[index-1].getBoundingClientRect().bottom<=12)),'utility rows have ordinary rail spacing');
      assert.equal(await utility.getByRole('button',{name:'Streaming hubs',exact:true}).count(),1);
      assert.equal(await utility.locator('[data-rail-glyph=settings]').getAttribute('stroke-width'),'1.75');
      assert.equal(await utility.locator('[data-settings-scope=workspace]').getAttribute('data-tsugi-icon'),'SlidersHorizontal','workspace settings are not another app gear');
      assert.equal(await rail.locator('[data-rail-glyph=home]').getAttribute('data-tsugi-icon'),'WelcomeMat');
      assert.equal(await rail.locator('.tsugi-rail-media [data-name=music] svg').getAttribute('data-tsugi-icon'),'MusicNotes');
      await assertSettingsGlyph(rail.getByRole('button',{name:'App settings',exact:true}), 'app', 'Watch rail');
      assert.equal(await rail.locator('.tsugi-rail-profile').getByRole('button',{name:'Switch profile',exact:true}).count(),1);
      for(const label of ['Streaming hubs','Switch profile'])assert.equal(await watch.getByRole('button',{name:label,exact:true}).count(),1,'single desktop action: '+label);
      await search.scrollIntoViewIfNeeded();
      assert.ok(await search.evaluate(node=>{
        const a=node.getBoundingClientRect(),b=node.closest('.tsugi-watch-shared-rail').getBoundingClientRect();
        return a.left>=b.left-1&&a.right<=b.right+1&&a.width>0&&a.height>=40&&a.height<=50&&getComputedStyle(node).borderTopWidth==='0px'&&getComputedStyle(node.closest('.tsugi-watch-shared-rail')).borderRadius==='0px'&&getComputedStyle(node.closest('.tsugi-watch-shared-rail'),'::before').content==='none';
      }),'search is a flat, contained sidebar control');
      return search;
    }
    await assertWatchRailChrome('Search movies & series','Refresh catalogues');
    assert.ok(await hero.evaluate(node=>{
      const r=node.getBoundingClientRect(),root=node.closest('.tsugi-direct-watch'),rail=root.querySelector('.tsugi-watch-shared-rail').getBoundingClientRect();
      return getComputedStyle(node).borderRadius==='0px'&&Math.abs(r.left-rail.right)<=3&&Math.abs(r.right-(root.getBoundingClientRect().left+root.clientWidth))<=3;
    }),'Movies Home hero is square and flush against the sidebar and right edge');
    assert.equal(await hero.locator('.tsugi-watch-featured-copy>small,.tsugi-watch-featured-index').count(),0,'Home hero removes duplicate source label and carousel counter');
    const heroActions=hero.locator('.tsugi-watch-featured-actions>button');
    assert.equal(await heroActions.count(),3,'Home hero includes the favorite action');
    assert.ok(await heroActions.evaluateAll(nodes=>nodes.every(node=>{const b=node.getBoundingClientRect(),first=nodes[0].getBoundingClientRect();return Math.abs(b.height-first.height)<=1&&Math.abs(b.top-first.top)<=1&&(node===nodes[0]||(getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(node).borderTopWidth==='0px'&&getComputedStyle(node).backdropFilter==='none'));})),'Home hero actions align vertically; icon-only actions are flat');
    assert.equal(await watch.locator('.tsugi-watch-home-topbar .tsugi-watch-heading-copy h3').innerText(),'Movies & TV / Home');
    const leadResume=board.locator('[data-home-resume] .tsugi-home-resume-lead');
    await leadResume.waitFor();
    assert.equal(await leadResume.count(),1,'only the first genuine resume item receives the lead treatment');
    if(screenshotDir){await page.screenshot({path:join(screenshotDir,'watch-edge-to-edge-hero.png'),animations:'disabled'});await leadResume.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,'watch-home-resume-lead.png'),animations:'disabled'});}
    const movieSpotlight=board.locator('[data-home-spotlight="movie"]');
    const seriesSpotlight=board.locator('[data-home-spotlight="series"]');
    // Navigation, filtering and refresh can remount a shelf while it is offscreen.
    const spotlightCard=async(shelf,name)=>{
      await shelf.scrollIntoViewIfNeeded();
      const card=shelf.getByRole('button',{name,exact:true});
      await card.waitFor();
      return card;
    };
    await spotlightCard(movieSpotlight,'Fixture franchise sequel');
    await spotlightCard(seriesSpotlight,'Related fixture series');
    assert.equal(await movieSpotlight.locator('[data-ui="poster-card"][data-shape="poster"]').count(),4);
    assert.equal(await film.getAttribute('data-shape'),'poster','addon catalogue artwork retains portrait shape');
    assert.ok(await movieSpotlight.evaluate(node=>{
      const cards=node.querySelectorAll('[data-ui="media-row-item"]');
      const first=cards[0].getBoundingClientRect(),second=cards[1].getBoundingClientRect();
      return first.width>=143&&Math.abs(first.width-second.width)<1;
    }),'TMDB poster widths match across the row');
    assert.ok(await board.evaluate(node=>node.querySelector('[data-home-spotlight="series"]').compareDocumentPosition(node.querySelector('[data-home-catalogue]'))&Node.DOCUMENT_POSITION_FOLLOWING),'regular addon shelves follow the default TMDB sections');
    const homeAppearance=watchHomeAppearance(watch);
    const customization=homeAppearance.layout;
    assert.equal(await board.getByRole('button',{name:'Customize',exact:true}).count(),0,'Appearance is the only customization entry');
    assert.equal(await board.locator('[data-ui="watch-hub-tabs"]').count(),0,'the redundant Home filter strip is absent');
    await page.setViewportSize({width:390,height:780});
    const resumeHeading=board.locator('[data-home-resume] [data-ui="media-row-title"]');
    assert.ok(await resumeHeading.evaluate(node=>getComputedStyle(node).whiteSpace==='normal'&&node.scrollWidth<=node.clientWidth+1),'the compact resume heading is never truncated by row controls');
    await page.setViewportSize({width:1600,height:900});
    await homeAppearance.open();
    await customization.getByRole('button',{name:'Move Popular series up',exact:true}).click();
    assert.deepEqual(await board.locator('[data-home-spotlight]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-home-spotlight'))),['series','movie']);
    await customization.getByRole('checkbox',{name:'Popular movies',exact:true}).uncheck();
    await movieSpotlight.waitFor({state:'detached'});
    await film.waitFor();
    await customization.getByRole('checkbox',{name:'Cinematic hero',exact:true}).uncheck();
    await hero.waitFor({state:'detached'});
    await watch.locator('[data-ui="tsugi-workspace-titlebar"]').waitFor({state:'visible'});
    assert.ok(await watch.evaluate(root=>parseFloat(getComputedStyle(root).borderTopWidth)>=40),'disabling the cinematic hero restores normal window clearance');
    await customization.getByRole('button',{name:'Refresh catalogues',exact:true}).click();
    await homeAppearance.close();
    await spotlightCard(seriesSpotlight,'Related fixture series');
    assert.equal(await movieSpotlight.count(),0,'hidden Home sections survive refresh');
    assert.equal(await hero.count(),0);
    await film.waitFor();
    await homeAppearance.open();
    await page.setViewportSize({width:720,height:900});
    await customization.scrollIntoViewIfNeeded();
    assert.ok(await customization.evaluate(node=>{
      const r=node.getBoundingClientRect();
      return r.left>=0&&r.right<=window.innerWidth+1&&node.scrollWidth<=node.clientWidth+2;
    }),'Home layout controls fit a compact window');
    const movieToggle=customization.getByRole('checkbox',{name:'Popular movies',exact:true});
    const heroToggle=customization.getByRole('checkbox',{name:'Cinematic hero',exact:true});
    const heroCheck=await heroToggle.boundingBox(),movieCheck=await movieToggle.boundingBox();
    assert.ok(heroCheck&&movieCheck&&Math.abs(heroCheck.x-movieCheck.x)<2,'Home toggle checkboxes share one visual alignment');
    await movieToggle.focus();
    await movieToggle.press('Space');
    assert.equal(await movieToggle.isChecked(),true,'Home customization is keyboard operable');
    await movieToggle.press('Space');
    assert.equal(await movieToggle.isChecked(),false);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-home-customize-compact.png'),animations:'disabled'});
    await customization.getByRole('button',{name:'Restore default layout',exact:true}).click();
    await homeAppearance.close();
    await page.setViewportSize({width:1600,height:900});
    await spotlightCard(movieSpotlight,'Fixture franchise sequel');
    await spotlightCard(seriesSpotlight,'Related fixture series');
    await hero.waitFor();
    const tools=watch.locator('.watch-tools');
    assert.equal(await tools.getByRole('button',{name:'Motion',exact:true}).count(),0,'no production Motion entry');
    await tools.getByRole('button',{name:'Appearance',exact:true}).click();
    const appearance=tools.getByRole('dialog');
    await appearance.getByRole('button',{name:'TV',exact:true}).click();
    await appearance.getByRole('slider',{name:'Poster size'}).press('End');
    await appearance.getByRole('button',{name:'Close settings'}).click();
    await movieSpotlight.scrollIntoViewIfNeeded();
    await movieSpotlight.locator('[data-shape=landscape]').first().waitFor();
    assert.ok(await movieSpotlight.locator('[data-ui="poster-card"][data-shape="landscape"]').evaluateAll(cards=>cards.every(card=>{
      const image=card.querySelector('[data-ui="poster-card-image"]');
      const caption=card.querySelector('[data-ui="poster-card-text"]');
      return caption&&caption.getBoundingClientRect().top>=image.getBoundingClientRect().bottom-.5&&
        !image.querySelector('.watch-tv-caption,[data-ui="poster-card-text"]');
    })),'TV tiles keep their only title and year below the art');
    for(const width of [1600,1024,720]){
      await page.setViewportSize({width,height:900});
      const nav=movieSpotlight.locator('[data-ui="media-row-nav"]');
      const previous=nav.getByRole('button',{name:'Previous',exact:true});
      const next=nav.getByRole('button',{name:'Next',exact:true});
      await nav.waitFor({state:'visible'});
      await nav.scrollIntoViewIfNeeded();
      // The preceding width returns to the fully settled start. A resize can
      // momentarily retain the old enabled state while Embla reinitializes.
      // Wait for actual position + disabled Previous rather than racing a click.
      const settleStart=async()=>{
        await page.waitForFunction(el=>{
          const track=el.querySelector('.UI-Carousel__innerContent');
          const previous=el.querySelector('[data-ui="media-row-nav"] button[aria-label="Previous"]');
          if(!track||!previous?.disabled)return false;
          if(el.getAnimations({subtree:true}).some(a=>a.transitionProperty==='flex-basis'&&a.playState==='running'))return false;
          const transform=getComputedStyle(track).transform;
          return transform==='none'||Math.abs(new DOMMatrixReadOnly(transform).m41)<.5;
        },await movieSpotlight.elementHandle(),{timeout:5000}).catch(async error=>{
          const state=await movieSpotlight.evaluate(el=>{
            const track=el.querySelector('.UI-Carousel__innerContent');
            return {width:window.innerWidth,transform:track?getComputedStyle(track).transform:null,
              buttons:[...el.querySelectorAll('[data-ui="media-row-nav"] button')].map(b=>({label:b.getAttribute('aria-label'),disabled:b.disabled}))};
          });
          throw new Error('TMDB spotlight did not settle at its start: '+JSON.stringify(state),{cause:error});
        });
      };
      await settleStart();
      assert.equal(await next.isEnabled(),true,'overflowing TMDB row exposes Next at '+width);
      const geometry=await movieSpotlight.evaluate(el=>{
        const row=el.querySelector('[data-ui="media-row"]').getBoundingClientRect(),nav=el.querySelector('[data-ui="media-row-nav"]').getBoundingClientRect();
        return {left:row.left,right:row.right,navLeft:nav.left,navRight:nav.right,screen:window.innerWidth};
      });
      assert.ok(geometry.left>=0&&geometry.right<=geometry.screen+2&&geometry.navLeft>=geometry.left-2&&geometry.navRight<=geometry.right+2,'TMDB row navigation stays inside the workspace: '+JSON.stringify(geometry));
      const first=movieSpotlight.locator('[data-ui="media-row-item"]').first();
      const start=await first.evaluate(node=>node.getBoundingClientRect().left);
      const slide=await first.elementHandle();
      await next.click();
      await page.waitForFunction(({node,start})=>node.getBoundingClientRect().left<start-20,{node:slide,start}).catch(async cause=>{
        const state=await movieSpotlight.evaluate(el=>({
          viewport:innerWidth,
          cards:[...el.querySelectorAll('[data-ui="media-row-item"]')].map(card=>{
            const {left,width}=card.getBoundingClientRect();
            return {left,width};
          }),
          transform:getComputedStyle(el.querySelector('.UI-Carousel__innerContent')).transform
        }));
        throw new Error('Next failed to advance TMDB spotlight: '+JSON.stringify({start,...state}),{cause});
      });
      await page.waitForFunction(el=>!el.disabled,await previous.elementHandle());
      await previous.click();
      await settleStart();
      await page.waitForFunction(({node,start})=>Math.abs(node.getBoundingClientRect().left-start)<2,{node:await first.elementHandle(),start});
      if(screenshotDir){await movieSpotlight.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,width===1600?'watch-home-tmdb-spotlight.png':'watch-home-tmdb-'+width+'.png'),animations:'disabled'});}
      console.log('PASS: TMDB spotlight navigation at '+width+'px');
    }
    await page.setViewportSize({width:1600,height:900});
    assert.equal(await tools.getByRole('button',{name:'Motion',exact:true}).count(),0,'no production Motion entry');
    await tools.getByRole('button',{name:'Appearance',exact:true}).click();
    await appearance.getByRole('button',{name:'Reset appearance',exact:true}).click();
    await appearance.getByRole('button',{name:'Close settings'}).click();
    await movieSpotlight.scrollIntoViewIfNeeded();
    await movieSpotlight.locator('[data-shape=poster]').first().waitFor();
    console.log('PASS: independent TMDB landscape spotlights, profile layout reorder/hide/restore and ordinary addon posters.');
    await homeAppearance.filter('Movies');
    await film.waitFor();
    assert.equal(await seriesSpotlight.count(),0);
    await movieSpotlight.waitFor();
    assert.equal(await malRow.getByRole('button',{name:'MAL airing series fixture',exact:true}).count(),0);
    await malRow.getByRole('button',{name:'MAL airing film fixture',exact:true}).waitFor();
    assert.equal(await board.locator('[data-ui="watch-continue-shelf"]').count(),0);
    await homeAppearance.filter('Series');
    assert.equal(await movieSpotlight.count(),0);
    await seriesSpotlight.waitFor();
    await malRow.getByRole('button',{name:'MAL airing series fixture',exact:true}).waitFor();
    assert.equal(await film.count(),0);
    assert.equal(await malRow.getByRole('button',{name:'MAL airing film fixture',exact:true}).count(),0);
    await homeAppearance.filter('All titles');
    await film.waitFor();
    await cachedResume.waitFor();
    await watch.evaluate(node=>node.scrollTo({top:0,behavior:'instant'}));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-home-reference.png'),animations:'disabled'});
    await homeAppearance.open();
    assert.equal(await customization.getByRole('button',{name:'All titles',exact:true}).getAttribute('aria-pressed'),'true');
    await homeAppearance.close();
    await board.locator('[data-ui="watch-continue-shelf"]').getByRole('button',{name:'View all',exact:true}).click();
    await watch.locator('[data-watch-pane="continue"]').waitFor();
    await cachedResume.waitFor();
    assert.equal(await board.locator('[data-ui="hero"],[data-ui="watch-catalogue-shelf"]').count(),0,'dedicated Continue watching view has no unrelated catalogues');
    const resumeGrid=board.locator('[data-resume-grid] > [data-ui="card-grid"]');
    assert.ok(await board.getByRole('button',{name:'Refresh history',exact:true}).isVisible(),'Continue watching retains its refresh action');
    assert.equal(await watch.getByRole('heading',{name:'Continue watching',exact:true}).count(),1,'the full-list header is not repeated inside the grid');
    const expectedResumeCount=await page.evaluate(()=>{
      const fixture=window.__stremioFixture;
      return fixture.profiles.find(profile=>profile.profileId===fixture.active).history.filter(({progress})=>!progress.completed&&progress.positionMs>0).length;
    });
    const desktopViewport=page.viewportSize();
    for(const viewport of [desktopViewport,{width:480,height:720},{width:390,height:720}]){
      await page.setViewportSize(viewport);
      const geometry=await resumeGrid.evaluate(grid=>{
        const area=grid.getBoundingClientRect(),style=getComputedStyle(grid);
        const tracks=style.gridTemplateColumns.split(' ').map(parseFloat).filter(width=>width>1);
        const art=[...grid.querySelectorAll('[data-ui="wide-card-image"]')].map(frame=>frame.getBoundingClientRect());
        const balanced=style.display==='grid'&&tracks.length>0&&art.every(frame=>
          frame.left>=area.left-1&&frame.right<=area.right+1&&Math.abs(frame.width-tracks[0])<1&&Math.abs(frame.width/frame.height-16/9)<.02);
        return {count:art.length,balanced,columns:tracks.length};
      });
      assert.equal(geometry.count,expectedResumeCount,'every remaining unfinished title is present');
      assert.ok(geometry.balanced&&(viewport.width<1000||geometry.columns>=2),'dedicated resume cards keep equal landscape crops in their own tracks (including a singleton) at '+viewport.width+'px: '+JSON.stringify(geometry));
    }
    await page.setViewportSize(desktopViewport);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-redesign-continue.png'),animations:'disabled'});
    const watchNavigation=watch.getByRole('navigation',{name:'Watch navigation',exact:true});
    await watchNavigation.getByRole('button',{name:'Release calendar',exact:true}).click();
    await watch.locator('[data-watch-pane="calendar"]').waitFor();
    const calendar=board.locator('[data-ui="series-discovery"][data-calendar]');
    await calendar.locator('[data-feed="streaming-today"]').getByRole('button',{name:/View series: Family Guy/}).waitFor();
    assert.equal(await calendar.locator('[data-ui="series-discovery-category"]').count(),0);
    await page.mouse.move(0,0);
    const calendarSizes=await calendar.locator('[data-feed="streaming-today"] [data-ui="release-calendar-card"]').first().evaluate(card=>{
      const c=card.getBoundingClientRect(),p=card.querySelector('.tsugi-watch-calendar-art').getBoundingClientRect();
      return {landscape:c.width>c.height,portrait:Math.abs(p.width/p.height-2/3)<0.02};
    });
    assert.ok(calendarSizes.landscape&&calendarSizes.portrait,'release shelf cards use the compact landscape/portrait composition');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-redesign-calendar.png'),animations:'disabled'});
    await watchNavigation.getByRole('button',{name:'Home',exact:true}).click();
    await film.waitFor();
    await watch.evaluate(node=>node.scrollTo({top:0,behavior:'instant'}));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-redesign-home.png'),animations:'disabled'});
    await page.setViewportSize({width:720,height:720});
    const compactSearch=await assertWatchRailChrome('Search movies & series','Refresh catalogues');
    const compactProfile=watch.locator('[data-ui="watch-profile-badge"]');
    assert.ok(await compactProfile.isVisible(),'compact rail retains the accessible profile action');
    assert.equal(await compactProfile.locator(':scope > span:last-child').evaluate(el=>getComputedStyle(el).display),'none','compact rail does not show a clipped profile name');
    await compactSearch.click();
    const compactDialog=page.getByRole('dialog',{name:'Search titles',exact:true});
    await compactDialog.waitFor();
    assert.ok(await compactDialog.getByRole('searchbox',{name:'Search across addons',exact:true}).evaluate(node=>node===document.activeElement),'sidebar opens focused search on compact rail');
    await page.keyboard.press('Escape');
    await compactDialog.waitFor({state:'hidden'});
    assert.equal(await compactSearch.getAttribute('aria-expanded'),'false','Escape clears the dialog trigger state');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-rail-search-compact.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    console.log('PASS: compact and full-width Watch rail own search and profile/hub actions without obstructing the hero.');
    assert.equal(await watch.locator('.tsugi-watch-nav').getByRole('button',{name:/Stremio|Nuvio|Add addon/}).count(),0);
    await page.waitForFunction(()=>{const f=window.__stremioFixture;return f.catalogPending===0&&['broken','empty'].every(id=>f.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='browse-catalog'&&a.action.catalogId===id));});
    assert.equal(await board.getByText('This catalogue is unavailable.',{exact:true}).count(),0);
    assert.equal(await board.getByText('No titles returned by this catalogue.',{exact:true}).count(),0);
    assert.equal(await board.getByText('Empty catalogue',{exact:true}).count(),0);
    assert.equal(await board.getByText('Unavailable catalogue',{exact:true}).count(),0);
    await board.getByRole('button',{name:'Retry Unavailable catalogue',exact:true}).waitFor();
    assert.equal(await board.getByText(/^\d+ catalogues$/).count(),0,'provider counts and empty shelves do not appear in browsing');
    assert.ok(await page.evaluate(()=>window.__stremioFixture.catalogPeak>=2));
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='browse-catalog')));
    assert.equal(await board.getByText('Disabled films',{exact:true}).count(),0);
    assert.equal(await watch.getByRole('heading',{name:'Installed addons',exact:true}).count(),0);
    async function assertDetailHero(label){
      const hero=watch.locator('[data-ui="watch-detail-hero"][data-has-backdrop]');
      await hero.waitFor();
      const close=watch.locator('.tsugi-watch-hub>header').getByRole('button',{name:'Close title',exact:true});
      await close.waitFor({state:'visible'});
      await page.waitForFunction(()=>{const node=document.querySelector(' .tsugi-watch-hub>header .tsugi-watch-close-title');return node&&!node.disabled;});
      assert.equal(await watch.locator('.tsugi-watch-shared-rail .tsugi-watch-close-title').count(),0,label+' no sidebar close control');
      assert.equal(await close.evaluate(el=>el.parentElement.firstElementChild===el&&!['absolute','fixed'].includes(getComputedStyle(el).position)),true,label+' back leads the detail masthead in normal flow');
      assert.equal(await watch.getByRole('button',{name:'Close title',exact:true}).count(),1,label+' one close action');
      await close.scrollIntoViewIfNeeded();
      await hero.evaluate(async node=>{
        node.closest('.tsugi-direct-watch').scrollTo({top:0,behavior:'instant'});
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      });
      const layout=await hero.evaluate(node=>{
        const r=node.getBoundingClientRect(),root=node.closest('.tsugi-direct-watch'),rail=root.querySelector('.tsugi-watch-shared-rail');
        const bounds=root.getBoundingClientRect(),side=rail.getBoundingClientRect(),header=root.querySelector('.tsugi-watch-hub>header');
        const close=header.querySelector('.tsugi-watch-close-title'),copy=node.querySelector('.tsugi-watch-title-copy');
        const c=close.getBoundingClientRect(),h=header.getBoundingClientRect(),b=copy.getBoundingClientRect();
        const hit=document.elementFromPoint(c.x+c.width/2,c.y+c.height/2);
        return {left:r.left,railRight:side.right,right:r.right,rootRight:bounds.left+root.clientLeft+root.clientWidth,
          top:r.top,rootTop:bounds.top+root.clientTop,rootScroll:root.scrollTop,headerTop:h.top,headerBottom:h.bottom,strip:parseFloat(getComputedStyle(root).borderTopWidth),closeTop:c.top,closeBottom:c.bottom,
          copyTop:b.top,hit:hit?.outerHTML.slice(0,200),closeReachable:close.contains(hit),
          closeLeft:c.left,closeRight:c.right,closeInHeader:header.contains(close),closeWidth:c.width,closeHeight:c.height,flat:getComputedStyle(close).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(close).backgroundImage==='none'&&getComputedStyle(close).boxShadow==='none'&&getComputedStyle(close).borderTopWidth==='0px',iconOnly:close.textContent.trim()===''&&close.querySelector('svg path')?.getAttribute('d')==='m15 5-7 7 7 7',
          radius:getComputedStyle(node).borderRadius,blur:getComputedStyle(node.querySelector('.tsugi-watch-title-blur-layer img')).filter,backdropBlur:getComputedStyle(node.querySelector('.tsugi-watch-title-backdrop'),'::before').backdropFilter};
      });
      console.log('DETAIL HERO '+label+' '+JSON.stringify(layout));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-detail-'+label+'.png'),animations:'disabled'});
      assert.equal(layout.radius,'0px',label+' square full-bleed art');
      assert.ok(Math.abs(layout.left-layout.railRight)<=3,label+' hero begins at rail edge: '+JSON.stringify(layout));
      assert.ok(Math.abs(layout.right-layout.rootRight)<=3,label+' hero reaches right edge: '+JSON.stringify(layout));
      assert.ok(Math.abs(layout.top)<=3&&layout.strip===0&&layout.headerTop>=40,label+' cinematic hero begins at actual window top, with masthead below the drag strip: '+JSON.stringify(layout));
      assert.equal(await watch.locator('[data-ui="tsugi-workspace-titlebar"]').isVisible(),false,label+' detail artwork is not covered by the generic titlebar');
      assert.ok(layout.headerBottom<=layout.copyTop,label+' masthead and title copy remain separate: '+JSON.stringify(layout));
      assert.ok(layout.closeInHeader&&layout.closeWidth>=44&&layout.closeHeight>=44&&layout.closeLeft>=layout.left&&layout.closeRight<=layout.right+1&&layout.closeReachable&&layout.flat&&layout.iconOnly&&layout.closeBottom<=layout.copyTop,label+' flat back chevron is reachable above title copy: '+JSON.stringify(layout));
      assert.equal(layout.blur,'blur(12px)',label+' bottom blur is applied directly to the art');
      assert.equal(layout.backdropBlur,'none',label+' no live backdrop sampling at scroll seam');
      const header=watch.locator('.tsugi-watch-hub>header');
      assert.equal(await header.locator('button,.tsugi-watch-header-search').count(),1,label+' detail masthead has only the back chevron');
      assert.equal(await header.locator('.tsugi-watch-heading-copy>p').count(),1,label+' only profile context remains');
      const actions=watch.locator('.tsugi-watch-shared-rail [data-ui="watch-rail-actions"]');
      assert.equal(await actions.getByRole('button',{name:'Streaming hubs',exact:true}).count(),1);
      assert.equal(await watch.locator('.tsugi-rail-profile').getByRole('button',{name:'Switch profile',exact:true}).count(),1);
      if(label==='movie'){
        await page.setViewportSize({width:720,height:720});
        await close.scrollIntoViewIfNeeded();
        assert.ok(await close.evaluate(button=>{const r=button.getBoundingClientRect(),actions=button.closest('.tsugi-watch-title-actions').getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.width>0&&r.height>=32&&r.left>=actions.left-1&&r.right<=actions.right+1&&button.contains(hit);}), 'compact close remains reachable in the wrapping title action row');
        await page.setViewportSize({width:1600,height:900});
      }
    }
    const discoverCallsStart=await page.evaluate(()=>window.__stremioFixture.calls.length);
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Discover',exact:true}).click();
    await watch.getByRole('heading',{name:'Discover',exact:true}).waitFor();
    assert.equal(await board.getAttribute('data-discovery-provider'),'tvmaze');
    const discoverSelected=watch.locator('[data-ui="watch-hub-navigation"] button[aria-current="page"]');
    assert.equal(await discoverSelected.getAttribute('aria-label'),'Discover');
    assert.ok(await discoverSelected.evaluate(node=>{const style=getComputedStyle(node);return ['borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth'].every(key=>style[key]==='0px');}),'Discover selection has no accent edge');
    const discoverSearch=watch.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search movies & series',exact:true});
    await discoverSearch.waitFor();
    assert.equal(await discoverSearch.getAttribute('aria-haspopup'),'dialog');
    assert.equal(await watch.locator('[data-ui="watch-rail-search"] button').count(),1,'Discover uses the shared primary search');
    await watch.locator('[data-ui="watch-catalogue-board"]').getByRole('button',{name:'Refresh schedules',exact:true}).waitFor();
    const discovery=board.locator('[data-ui="series-discovery"]');
    const bento=discovery.locator('[data-ui="watch-discover-bento"]');
    await bento.locator('[data-lead]').waitFor();
    const featureNames=await bento.locator('.tsugi-discover-feature h2').allTextContents();
    assert.equal(featureNames.length,3,'three actual editorial discoveries');
    assert.equal(new Set(featureNames).size,3);
    const moods=discovery.locator('[data-ui="watch-discover-moods"]');
    await moods.waitFor();
    assert.equal(await moods.getByRole('button').count(),4);
    const catalogue=discovery.locator('[data-ui="watch-discover-catalogue"]');
    const landscape=catalogue.locator('[data-ui="watch-discover-tile"]');
    const catalogueHeader=catalogue.locator('[data-ui="watch-catalogue-heading"]');
    const discoverFilters=catalogue.locator('.tsugi-watch-discover-tools');
    const discoverControls=discovery.locator('[data-ui="watch-discover-controls"]');
    await discoverControls.waitFor();
    assert.ok(await discoverControls.evaluate(node=>{const grid=document.querySelector('[data-ui="watch-discover-moods"]');return !!grid&&node.getBoundingClientRect().bottom<=grid.getBoundingClientRect().top+1;}),'catalogue layout and sort controls appear above the mood artwork');
    assert.equal(await catalogue.locator('[data-ui="watch-discover-controls"]').count(),0,'controls are not duplicated below the mood cards');
    await catalogueHeader.getByRole('heading',{name:'Series catalogue',exact:true}).waitFor();
    assert.doesNotMatch(await discovery.innerText(),/Every story is a door|A little curiosity goes a long way|Choose a feeling, not just a genre|Worlds to explore/,'Discover uses functional labels, not decorative slogans');
    assert.ok(await discoverFilters.evaluate(node=>{
      const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.paddingLeft==='0px'&&style.paddingRight==='0px';
    }),'catalogue filters are integrated into the canvas, without a surrounding panel');
    assert.notEqual(await watch.locator('.tsugi-discover-topbar').evaluate(node=>getComputedStyle(node).position),'sticky','Discover toolbar cannot obscure catalogue headings');
    await landscape.first().waitFor();
    assert.equal(await catalogue.locator('[data-layout="wide"]').count(),1);
    for(const feature of await bento.locator('.tsugi-discover-feature').all())await assertArtwork(feature);
    const tvmazeMark=bento.locator('[data-rating-provider="tvmaze"] [data-provider-mark="tvmaze"] img').first();
    await tvmazeMark.waitFor({state:'visible'});
    assert.ok(await tvmazeMark.evaluate(async img=>{await img.decode();return new URL(img.currentSrc).pathname==='/design/providers/tvmaze.webp'&&img.naturalWidth>0&&img.naturalHeight>0;}),'TVmaze identity separately decodes the bundled provider image');
    await watch.evaluate(node=>node.scrollTo({top:0,behavior:'instant'}));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-discover-editorial.png'),animations:'disabled'});
    await catalogue.scrollIntoViewIfNeeded();
    // The shared Artwork worker can paint a canvas while it encodes a cached image.
    await assertArtwork(landscape.first());
    const savedTile=landscape.first().getByRole('button',{name:'Add to queue',exact:true});
    await savedTile.click();
    await landscape.first().getByRole('button',{name:'Remove from queue',exact:true}).click();
    await savedTile.waitFor();
    await catalogueHeader.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
    assert.ok(await catalogueHeader.evaluate(node=>{
      const scroll=node.closest('.tsugi-direct-watch');if(!scroll)return false;
      const rect=node.getBoundingClientRect(),frame=scroll.getBoundingClientRect();
      return rect.top>=frame.top+scroll.clientTop-1&&rect.bottom<=frame.bottom+1;
    }),'the complete catalogue header is visible after scrolling to it');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-discover-landscape.png'),animations:'disabled'});
    await moods.getByRole('button',{name:/A quiet moment/}).click();
    await catalogue.getByRole('button',{name:'Drama',exact:true}).waitFor();
    assert.equal(await catalogue.getByRole('button',{name:'Drama',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await bento.count(),0,'mood opens its real filtered catalogue');
    await catalogue.getByRole('button',{name:'Clear filters',exact:true}).click();
    await bento.waitFor();
    await discoverControls.getByRole('button',{name:'Posters',exact:true}).click();
    await catalogue.locator('[data-ui="poster-card"]').first().waitFor();
    const firstCount=await catalogue.locator('[data-ui="poster-card"]').count();
    await catalogue.getByRole('button',{name:'Load more series',exact:true}).click();
    assert.ok(await catalogue.locator('[data-ui="poster-card"]').count()>firstCount,'more entries available beyond the initial grid');
    await assertArtwork(catalogue.locator('[data-ui="poster-card"]').first());
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-discover-posters.png'),animations:'disabled'});
    await page.setViewportSize({width:720,height:900});
    await discoverControls.getByRole('button',{name:'Landscape',exact:true}).click();
    await bento.scrollIntoViewIfNeeded();
    assert.ok(await bento.evaluate(node=>node.getBoundingClientRect().right<=window.innerWidth+1),'editorial grid fits compact viewport');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-discover-editorial-compact.png'),animations:'disabled'});
    await catalogueHeader.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
    assert.ok(await discoverFilters.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'catalogue genre controls wrap without horizontal overflow at 720px');
    assert.ok(await discoverControls.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.getBoundingClientRect().right<=window.innerWidth+1),'relocated controls fit the compact viewport');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-discover-catalogue-compact.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    const genreShelves=discoverControls.getByRole('button',{name:'Genre shelves',exact:true});
    // Resizing from the compact scroller can leave the control at its edge.
    // Center it with a real scroll, then still exercise an ordinary pointer click.
    await genreShelves.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
    await genreShelves.click();
    await genreShelves.and(page.locator('[aria-pressed="true"]')).waitFor();
    const feeds=discovery.locator('[data-ui="series-discovery-feed"]');
    for(const feed of ['streaming-today','streaming-tomorrow','broadcast-us','broadcast-kr','broadcast-jp','broadcast-fr','broadcast-gb']){
      const row=discovery.locator('[data-ui="series-discovery-feed"][data-feed="'+feed+'"]');
      await row.getByRole('button',{name:'Family Guy',exact:true}).waitFor();
      assert.equal(await row.getByRole('button',{name:'Family Guy',exact:true}).count(),1);
    }
    assert.equal(await board.locator('[data-ui="watch-catalogue-shelf"]').count(),0);
    assert.equal(await board.locator('[data-ui="watch-continue-shelf"]').count(),0);
    assert.equal(await discovery.getByRole('button',{name:'Unmapped series',exact:true}).count(),0);
    await assertArtwork(feeds.first().getByRole('button',{name:'Family Guy',exact:true}));
    const korean=discovery.locator('[data-ui="series-discovery-category"][data-category="korean-dramas"]');
    await korean.getByRole('button',{name:'Korean drama fixture',exact:true}).waitFor();
    const drama=discovery.locator('[data-category="drama"]');
    const streaming=discovery.locator('[data-feed="streaming-today"]');
    const shortSchedule=discovery.locator('[data-feed="broadcast-us"]');
    const firstSlideX=row=>row.locator('[data-ui="media-row-item"]').first().evaluate(el=>el.getBoundingClientRect().left);
    for(const width of [1600,1024,720]){
      await page.setViewportSize({width,height:900});
      for(const [row,other] of [[korean,drama],[streaming,korean]]){
        const nav=row.locator('[data-ui="media-row-nav"]');
        const previous=nav.getByRole('button',{name:'Previous',exact:true});
        const next=nav.getByRole('button',{name:'Next',exact:true});
        await nav.waitFor({state:'visible'});
        await nav.scrollIntoViewIfNeeded();
        const rowLabel=await row.getAttribute('data-category')??await row.getAttribute('data-feed');
        const navState=()=>row.evaluate(el=>{
          const viewport=el.querySelector('.UI-Carousel__content'),track=viewport?.querySelector('.UI-Carousel__innerContent');
          const first=track?.firstElementChild;
          return {buttons:[...el.querySelectorAll('[data-ui="media-row-nav"] button')].map(button=>({label:button.getAttribute('aria-label'),disabled:button.disabled})),
            viewWidth:viewport?.clientWidth,trackWidth:track?.scrollWidth,scrollLeft:viewport?.scrollLeft,
            firstLeft:first?.getBoundingClientRect().left,trackTransform:track?getComputedStyle(track).transform:null,
            slides:track?.children.length,windowWidth:window.innerWidth};
        });
        console.log('TVMAZE NAV '+rowLabel+' '+width+' '+JSON.stringify(await navState()));
        // A resize preserves the current free-scroll position, not necessarily
        // an exact snap. Drive the actual Previous action to the beginning
        // rather than waiting for a state that may never change on its own.
        for(let step=0;step<41&&await previous.isEnabled();step++){
          const before=await firstSlideX(row);
          await previous.click();
          await page.waitForFunction(({el,x})=>{
            const first=el.querySelector('[data-ui="media-row-item"]');
            const previous=el.querySelector('[data-ui="media-row-nav"] button');
            return previous?.disabled||first.getBoundingClientRect().left>x+.25;
          },{el:await row.elementHandle(),x:before},{timeout:5000}).catch(async error=>{
            throw new Error('TVmaze Previous could not move toward start: '+rowLabel+' '+width+' '+JSON.stringify(await navState()),{cause:error});
          });
        }
        assert.equal(await previous.isDisabled(),true,'Previous is disabled at the start: '+rowLabel+' '+width+' '+JSON.stringify(await navState()));
        assert.equal(await next.isEnabled(),true,'Next is enabled for overflowing row: '+rowLabel+' '+width+' '+JSON.stringify(await navState()));
        const geometry=await row.evaluate(el=>{
          const rect=el.getBoundingClientRect(),parent=el.closest('[data-ui="series-discovery"]').getBoundingClientRect();
          const board=el.closest('[data-ui="watch-catalogue-board"]').getBoundingClientRect();
          const nav=el.querySelector('[data-ui="media-row-nav"]').getBoundingClientRect();
          const viewport=el.querySelector('.UI-Carousel__content'),track=viewport.querySelector('.UI-Carousel__innerContent');
          return {rowLeft:rect.left,rowRight:rect.right,parentRight:parent.right,boardRight:board.right,navLeft:nav.left,navRight:nav.right,viewWidth:viewport.clientWidth,trackWidth:track.scrollWidth,screen:window.innerWidth};
        });
        assert.ok(geometry.parentRight<=geometry.boardRight+2&&geometry.rowRight<=geometry.boardRight+2,'TVmaze shelf remains inside its board: '+JSON.stringify(geometry));
        assert.ok(geometry.navLeft>=geometry.rowLeft-2&&geometry.navRight<=Math.min(geometry.rowRight+2,geometry.screen),'both arrows are on screen: '+JSON.stringify(geometry));
        assert.ok(geometry.trackWidth>geometry.viewWidth,'overflow belongs inside the carousel');
        const x=await firstSlideX(row),otherX=await firstSlideX(other);
        const first=row.locator('[data-ui="media-row-item"]').first();
        await next.click();
        await page.waitForFunction(({el,x})=>el.getBoundingClientRect().left<x-30,{el:await first.elementHandle(),x});
        assert.equal(await previous.isEnabled(),true,'previous becomes available');
        assert.ok(Math.abs(await firstSlideX(other)-otherX)<2,'only the selected shelf moves');
        await previous.click();
        await page.waitForFunction(({el,x})=>Math.abs(el.getBoundingClientRect().left-x)<2,{el:await first.elementHandle(),x});
        await page.waitForFunction(el=>el.disabled,await previous.elementHandle());
        // Let the actual translation settle at the edge before testing the
        // next viewport; disabled reflects Embla's target, not its animation.
        await page.waitForFunction(el=>{
          const matrix=getComputedStyle(el).transform;
          return matrix==='none'||Math.abs(new DOMMatrixReadOnly(matrix).m41)<.1;
        },await row.locator('.UI-Carousel__innerContent').elementHandle(),{timeout:5000}).catch(async error=>{
          throw new Error('TVmaze return animation did not reach start: '+rowLabel+' '+width+' '+JSON.stringify(await navState()),{cause:error});
        });
        assert.equal(await next.isEnabled(),true,'next available again at start');
        console.log('PASS: TVmaze '+rowLabel+' arrows at '+width+'px');
      }
      assert.equal(await shortSchedule.locator('[data-ui="media-row-nav"]').count(),0,'short schedule does not need arrows');
    }
    await page.setViewportSize({width:1600,height:900});
    await korean.locator('[data-ui="media-row-nav"]').scrollIntoViewIfNeeded();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-tvmaze-discovery.png'),animations:'disabled'});
    const genres=discovery.locator('[data-ui="watch-genre-tabs"]');
    await genres.getByRole('button',{name:'Korean dramas',exact:true}).click();
    const filtered=discovery.locator('[data-ui="watch-filtered-series"]');
    await filtered.getByRole('button',{name:'Korean drama fixture',exact:true}).waitFor();
    await discovery.getByRole('combobox',{name:'Sort series',exact:true}).selectOption('name');
    const sorted=await filtered.locator('[data-ui="poster-card"]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')));
    assert.deepEqual(sorted,[...sorted].sort((a,b)=>a.localeCompare(b)),'genre grid sorts actual titles');
    await discovery.getByRole('combobox',{name:'Series status',exact:true}).selectOption('Ended');
    await filtered.getByRole('button',{name:'TVmaze drama fixture 01',exact:true}).waitFor();
    assert.equal(await filtered.getByRole('button',{name:'TVmaze drama fixture 02',exact:true}).count(),0,'status filter does not show running series in ended selection');
    await discovery.getByRole('combobox',{name:'Series status',exact:true}).selectOption('all');
    await assertArtwork(filtered.getByRole('button',{name:'Korean drama fixture',exact:true}));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-redesign-genre-grid.png'),animations:'disabled'});
    await discovery.getByRole('combobox',{name:'Sort series',exact:true}).selectOption('provider');
    await genres.getByRole('button',{name:'All genres',exact:true}).click();
    await korean.getByRole('button',{name:'Korean drama fixture',exact:true}).waitFor();
    await discovery.locator('[data-category="crime"]').getByRole('button',{name:'Crime and thriller fixture',exact:true}).waitFor();
    await discovery.locator('[data-category="thriller"]').getByRole('button',{name:'Crime and thriller fixture',exact:true}).waitFor();
    assert.ok(tvmazeRequests.includes('/schedule')&&tvmazeRequests.includes('/schedule/web')&&tvmazeRequests.includes('/shows'));
    await discoverSearch.click();
    const tvmazeSearch=board.getByRole('searchbox',{name:'Search across addons',exact:true});
    await tvmazeSearch.waitFor();
    await page.keyboard.press('Escape');
    await tvmazeSearch.waitFor({state:'hidden'});
    await page.keyboard.press('Control+k');
    await tvmazeSearch.waitFor();
    tvmazeSearchUnavailable=true;
    await tvmazeSearch.fill('provider unavailable fixture');
    await board.locator('[data-ui="tvmaze-search-unavailable"]').waitFor();
    assert.equal(await board.locator('[data-ui="watch-search-result"]').count(),0);
    tvmazeSearchUnavailable=false;
    await tvmazeSearch.fill('family guy');
    const mazeResult=board.locator('[data-ui="watch-search-results"]').getByRole('button',{name:'Family Guy',exact:true});
    await page.waitForFunction(start=>{
      const calls=window.__stremioFixture.calls.slice(start);
      const results=document.querySelector('[data-ui="watch-search-results"]');
      return calls.some(a=>a.action?.kind==='tmdb-search'&&a.action.query==='family guy')&&
        calls.some(a=>a.action?.kind==='browse-catalog'&&a.action.extras?.search==='family guy')&&
        results?.querySelectorAll('button[data-ui="watch-search-result"][aria-label="Family Guy"]').length===1;
    },discoverCallsStart);
    assert.ok(tvmazeRequests.includes('/search/shows'),'Discover combines TVmaze with TMDB and installed catalogue search');
    await mazeResult.click();
    const mazeDetail=watch.locator('[data-ui="watch-item-details"]');
    await mazeDetail.locator('[data-video-id="tt90021:1:1"]').waitFor();
    await assertDetailHero('discover');
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Home',exact:true}).click();
    await film.waitFor();
    const watchCarouselHero=board.locator('[data-ui="hero"]');
    // Healthy Home discovery uses TMDB, not addon catalogue candidates.
    await spotlightCard(movieSpotlight,'Fixture franchise sequel');
    await spotlightCard(seriesSpotlight,'Related fixture series');
    // Exercise the actual automatic rotation before the existing manual carousel flow.
    await watchCarouselHero.scrollIntoViewIfNeeded();
    await page.mouse.move(0,0);
    await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();});
    const activePip=watchCarouselHero.locator('.tsugi-watch-featured-pips button[aria-current="true"]');
    const initialSlide=await activePip.getAttribute('aria-label');
    await page.waitForFunction(label=>{
      const selected=document.querySelector('[data-ui="hero"] .tsugi-watch-featured-pips button[aria-current="true"]');
      return !!selected&&selected.getAttribute('aria-label')!==label;
    },initialSlide,{timeout:16000});
    const rotation=watchCarouselHero.getByRole('button',{name:'Pause featured rotation',exact:true});
    await rotation.click();
    assert.equal(await rotation.getAttribute('aria-pressed'),'true');
    const heldSlide=await activePip.getAttribute('aria-label');
    await page.mouse.move(0,0);
    await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();});
    await page.waitForTimeout(6200);
    assert.equal(await activePip.getAttribute('aria-label'),heldSlide,'explicit pause holds the selected hero');
    await rotation.click();
    assert.equal(await rotation.getAttribute('aria-pressed'),'false');
    // Manual focus holds the slide while checking its loaded metadata and artwork.
    const tmdbSeriesSlide=watchCarouselHero.getByRole('button',{name:'Show Related fixture series',exact:true});
    await tmdbSeriesSlide.click();
    await watchCarouselHero.getByRole('heading',{name:'Related fixture series',exact:true}).waitFor();
    assert.equal(await tmdbSeriesSlide.getAttribute('aria-current'),'true');
    await assertArtwork(watchCarouselHero.locator('[data-ui="backdrop-frame"]'));
    assert.equal(await watchCarouselHero.getByRole('button',{name:'Show Fixture anime series',exact:true}).count(),0,'healthy TMDB hero does not substitute addon slides');
    const tmdbFilmSlide=watchCarouselHero.getByRole('button',{name:'Show Fixture franchise sequel',exact:true});
    await tmdbFilmSlide.click();
    await watchCarouselHero.getByRole('heading',{name:'Fixture franchise sequel',exact:true}).waitFor();
    assert.equal(await tmdbFilmSlide.getAttribute('aria-current'),'true');
    await assertArtwork(watchCarouselHero.locator('[data-ui="backdrop-frame"]'));
    if(screenshotDir){await watchCarouselHero.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,'watch-tmdb-hero.png'),animations:'disabled'});}
    // Preserve the original exact addon carousel coverage under a TMDB outage.
    await page.evaluate(()=>{window.__stremioFixture.tmdbPopularUnavailable=true;});
    await watchHomeAppearance(watch).refresh();
    await movieSpotlight.getByText('Discovery unavailable.',{exact:true}).waitFor();
    await seriesSpotlight.getByText('Discovery unavailable.',{exact:true}).waitFor();
    await film.waitFor();
    const seriesSlide=watchCarouselHero.getByRole('button',{name:'Show Fixture anime series',exact:true});
    await seriesSlide.waitFor();
    await seriesSlide.click();
    await watchCarouselHero.getByRole('heading',{name:'Fixture anime series',exact:true}).waitFor();
    assert.equal(await seriesSlide.getAttribute('aria-current'),'true');
    await assertArtwork(watchCarouselHero.locator('[data-ui="backdrop-frame"]'));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-tv-carousel.png'),animations:'disabled'});
    const filmSlide=watchCarouselHero.getByRole('button',{name:'Show Fixture cinema film',exact:true});
    await filmSlide.click();
    await watchCarouselHero.getByRole('heading',{name:'Fixture cinema film',exact:true}).waitFor();
    if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await board.locator('[data-ui="hero"]').scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,'watch-content-board.png'),animations:'disabled'});}
    await page.evaluate(()=>{window.__stremioFixture.tmdbPopularUnavailable=false;});
    await movieSpotlight.getByRole('button',{name:'Retry',exact:true}).click();
    await seriesSpotlight.getByRole('button',{name:'Retry',exact:true}).click();
    await tmdbFilmSlide.waitFor();
    await tmdbSeriesSlide.waitFor();
    assert.equal(await filmSlide.count(),0,'recovery restores the independent TMDB hero');
    await film.waitFor();
    console.log('PASS: healthy TMDB hero movie/series navigation, exact addon fallback and recovery.');
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Settings',exact:true}).click();
    await watch.locator('[data-ui="watch-settings-navigation"]').getByRole('button',{name:'Interface',exact:true}).click();
    const autoplayToggle=watch.getByRole('switch',{name:'Autoplay trailers in the title hero',exact:true});
    const delaySelect=watch.getByRole('combobox',{name:'Autoplay delay',exact:true});
    await autoplayToggle.waitFor();
    assert.equal(await autoplayToggle.getAttribute('aria-checked'),'false','manual playback is the default');
    assert.equal(await delaySelect.isDisabled(),true);
    assert.equal((await delaySelect.innerText()).trim(),'7 seconds');
    await autoplayToggle.click();
    assert.equal(await delaySelect.isEnabled(),true,'enabling autoplay activates the delay control');
    await delaySelect.click();
    const delayOptions=page.getByRole('listbox').getByRole('option');
    await delayOptions.first().waitFor();
    assert.deepEqual((await delayOptions.allTextContents()).map(text=>text.trim()),['3 seconds','5 seconds','7 seconds','10 seconds','15 seconds','20 seconds','30 seconds']);
    await page.getByRole('option',{name:'10 seconds',exact:true}).click();
    assert.equal((await delaySelect.innerText()).trim(),'10 seconds');
    await autoplayToggle.click();
    assert.equal(await delaySelect.isDisabled(),true);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-watch-title-trailer-seconds-v1'))),10,'disabling autoplay preserves the selected delay');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-trailer-settings.png'),animations:'disabled'});
    await watch.locator('[data-ui="watch-settings-navigation"]').getByRole('button',{name:'Back to streaming hub',exact:true}).click();
    await film.waitFor();
    await film.click();
    const item=watch.locator('[data-ui="watch-item-details"]');
    const groups=page.locator('[data-ui="watch-stream-groups"]');
    await item.locator('[data-ui="watch-play-title"]').waitFor();
    const moreTitle=item.getByRole('button',{name:'More title actions',exact:true});
    await assertFlatHeroIcons(moreTitle,'Watch title detail');
    await moreTitle.focus();await page.keyboard.press('Enter');
    const titleActions=page.locator('[data-ui="watch-title-menu"]');
    await titleActions.getByRole('menuitem',{name:'Add to favorites',exact:true}).waitFor();
    await titleActions.getByRole('menuitem',{name:'Add to queue',exact:true}).waitFor();
    await titleActions.getByRole('menuitem',{name:'Connect Refract',exact:true}).waitFor();
    await titleActions.getByRole('menuitem',{name:'Connect SIMKL',exact:true}).waitFor();
    await titleActions.getByRole('menuitem',{name:'Watch trailer',exact:true}).waitFor();
    await titleActions.getByRole('menuitem',{name:'Open on YouTube',exact:true}).waitFor();
    await titleActions.getByRole('menuitem',{name:'Enable automatic trailers',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__stremioFixture.trailerCalls.length),0,'opening a title or its menu does not resolve a trailer by default');
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.filter(a=>['refract-watchlist','simkl-list-set'].includes(a.action?.kind)).length),0,'disconnected tracker affordances never write to providers');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-title-tracker-trailer-menu.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    await titleActions.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='More title actions');
    await page.bringToFront();
    await page.setViewportSize({width:1920,height:1080});
    const trailerSlot=item.locator('[data-ui="watch-title-trailer-slot"]');
    const browseLayer=watch.locator('[data-ui="watch-browse-layer"]');
    const trailerPlayer=page.locator('[data-page="player"][data-name="trailer"]');
    const status=item.locator('[data-ui="watch-title-trailer-status"]');
    const assertNativeHeroFrame=async(from=0)=>{
      await status.getByRole('slider',{name:'Volume',exact:true}).waitFor();
      const result=await trailerSlot.evaluate((node,from)=>{
        const slot=node.getBoundingClientRect(),hero=node.parentElement.getBoundingClientRect(),copy=node.parentElement.querySelector('.tsugi-watch-title-copy').getBoundingClientRect();
        const frame=window.__stremioFixture.mediaCalls.slice(from).filter(m=>m.type==='player-frame'&&m.frame&&!m.frame.hidden).at(-1)?.frame;
        const controls=node.parentElement.querySelector('[data-ui="watch-title-trailer-status"]')?.getBoundingClientRect();
        const strip=Math.max(40,parseFloat(getComputedStyle(node).getPropertyValue('--tsugi-window-strip'))||40);
        const header=node.closest('.tsugi-watch-hub')?.querySelector(':scope > .tsugi-watch-hub-header')?.getBoundingClientRect();
        const hits=[...node.parentElement.querySelectorAll('[data-ui="watch-title-trailer-status"] :is(button,input)')].map(control=>{
          const r=control.getBoundingClientRect();
          return {label:control.getAttribute('aria-label')||control.textContent,hit:control.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};
        });
        return {slot:slot.toJSON(),hero:hero.toJSON(),copy:copy.toJSON(),controls:controls?.toJSON(),frame,strip,header:header?.toJSON(),hits};
      },from);
      const {slot,hero,copy,controls,frame}=result;
      assert.ok(frame&&Math.abs(frame.x-slot.left)<=2&&Math.abs(frame.y-slot.top)<=2&&Math.abs(frame.width-slot.width)<=3&&Math.abs(frame.height-slot.height)<=3,'native frame matches its actual hero slot: '+JSON.stringify(result));
      assert.ok(frame.x>=copy.right-2&&frame.x+frame.width<=hero.right+2&&frame.y>=hero.top-2&&frame.y+frame.height<=hero.bottom+2&&(!controls||controls.bottom<=frame.y),'native video cannot overlap copy, controls or episode rows: '+JSON.stringify(result));
      assert.ok(controls&&Math.abs(controls.left-slot.left)<=2&&Math.abs(controls.right-slot.right)<=2,'inline control rail aligns with native frame: '+JSON.stringify(result));
      assert.ok(controls.top>=Math.max(result.strip,result.header?.bottom??0)+7&&controls.bottom<=slot.top-4,'inline control rail clears native window controls, the hub masthead and framed video: '+JSON.stringify(result));
      assert.ok(result.hits.length>=4&&result.hits.every(control=>control.hit),'inline trailer controls accept real pointer hits without masthead interception: '+JSON.stringify(result));
      assert.equal(await trailerPlayer.count(),0,'inline previews do not mount full-window controls');
      assert.equal(await browseLayer.evaluate(el=>getComputedStyle(el).opacity),'1','inline preview keeps the Watch page visible');
    };
    const exerciseInlineTransport=async(automatic)=>{
      const rail=status.locator('[data-ui="watch-title-trailer-controls"]');
      const pause=rail.getByRole('button',{name:'Pause',exact:true});
      const play=rail.getByRole('button',{name:'Play',exact:true});
      const mute=rail.getByRole('button',{name:'Mute',exact:true});
      const unmute=rail.getByRole('button',{name:'Unmute',exact:true});
      const slider=rail.getByRole('slider',{name:'Volume',exact:true});
      await pause.waitFor();
      const before=await page.evaluate(()=>window.__stremioFixture.mediaCalls.length);
      const sendAndExpect=async(action,expected)=>{
        const from=await page.evaluate(()=>window.__stremioFixture.mediaCalls.length);
        await action();
        await page.waitForFunction(({from,expected})=>window.__stremioFixture.mediaCalls.slice(from).some(m=>m.type==='player-set'&&Object.entries(expected).every(([key,value])=>m[key]===value)),{from,expected});
      };
      await (automatic?unmute:mute).waitFor();
      await sendAndExpect(()=>pause.click(),{paused:true});await play.waitFor();
      await sendAndExpect(()=>play.click(),{paused:false});await pause.waitFor();
      if(automatic){await sendAndExpect(()=>unmute.click(),{muted:false});}
      await sendAndExpect(()=>mute.click(),{muted:true});await unmute.waitFor();
      await sendAndExpect(()=>unmute.click(),{muted:false});await mute.waitFor();
      await sendAndExpect(()=>slider.press('Home'),{volume:0,muted:true});
      await sendAndExpect(()=>slider.press('ArrowRight'),{volume:0.01,muted:false});
      await sendAndExpect(()=>slider.press('End'),{volume:1,muted:false});
      assert.equal(await slider.inputValue(),'100','inline volume slider reflects native controller state');
      assert.equal(await page.evaluate(from=>window.__stremioFixture.mediaCalls.slice(from).filter(m=>m.type==='player-stop'||m.type==='player-load').length,before),0,'inline controls never stop or reload the active trailer');
      await assertNativeHeroFrame();
    };
    await page.waitForFunction(()=>{const slot=document.querySelector('[data-ui="watch-title-trailer-slot"]');return slot&&slot.getBoundingClientRect().width>=320;});
    await moreTitle.click();
    await titleActions.getByRole('menuitem',{name:'Enable automatic trailers',exact:true}).click();
    await titleActions.waitFor({state:'hidden'});
    await page.waitForTimeout(8000);
    assert.equal(await page.evaluate(()=>window.__stremioFixture.trailerCalls.length),0,'the selected ten-second idle delay replaces the seven-second default');
    try{
      await page.waitForFunction(()=>window.__stremioFixture.trailerCalls.length===1);
    }catch(error){
      console.error('Trailer idle diagnostic',await trailerSlot.evaluate(node=>({rect:node.getBoundingClientRect().toJSON(),viewport:[innerWidth,innerHeight],visible:document.visibilityState,miniPlayer:window.aiostreamsApp.miniPlayer,autoplay:localStorage.getItem('tsugi-watch-title-trailer-autoplay-v1'),delay:localStorage.getItem('tsugi-watch-title-trailer-seconds-v1'),hidden:!!node.closest('[hidden],[inert]'),menu:!!document.querySelector('[role="menu"][data-state="open"]'),modal:!!document.querySelector('[role="dialog"][aria-modal="true"]'),calls:window.__stremioFixture.trailerCalls})));
      throw error;
    }
    await page.waitForFunction(()=>window.__stremioFixture.mediaCalls.some(m=>m.type==='player-frame'&&m.frame&&!m.frame.hidden));
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.trailerCalls),['fixture0001']);
    assert.ok(await page.evaluate(()=>window.__stremioFixture.mediaCalls.some(m=>m.type==='player-set'&&m.muted===true)),'automatic native preview is muted');
    await assertNativeHeroFrame();
    await exerciseInlineTransport(true);
    const beforeStop=await page.evaluate(()=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='player-stop').length);
    await moreTitle.click();
    await page.waitForFunction(n=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='player-stop').length>n,beforeStop);
    await titleActions.getByRole('menuitem',{name:'Disable automatic trailers',exact:true}).click();
    const beforeManual=await page.evaluate(()=>window.__stremioFixture.mediaCalls.length);
    await moreTitle.click();
    await titleActions.getByRole('menuitem',{name:'Watch trailer',exact:true}).click();
    await status.getByRole('button',{name:'Stop trailer',exact:true}).waitFor();
    await page.waitForFunction(from=>window.__stremioFixture.mediaCalls.slice(from).some(m=>m.type==='player-frame'&&m.frame&&!m.frame.hidden),beforeManual);
    await assertNativeHeroFrame(beforeManual);
    assert.ok(await page.evaluate(from=>window.__stremioFixture.mediaCalls.slice(from).some(m=>m.type==='player-set'&&m.muted===false),beforeManual),'manual inline trailer has sound');
    await exerciseInlineTransport(false);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-title-inline-trailer-controls.png'),animations:'disabled'});
    await status.getByRole('button',{name:'Full player',exact:true}).click();
    await trailerPlayer.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    await page.waitForFunction(()=>{const el=document.querySelector('[data-ui="watch-browse-layer"]');return el?.inert&&getComputedStyle(el).opacity==='0';});
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-title-full-trailer-isolation.png'),animations:'disabled'});
    await trailerPlayer.getByRole('button',{name:'Back',exact:true}).click();
    await trailerPlayer.waitFor({state:'detached'});
    await page.waitForFunction(()=>{const el=document.querySelector('[data-ui="watch-browse-layer"]');return el&&!el.inert&&getComputedStyle(el).opacity==='1';});
    await moreTitle.waitFor();
    await page.setViewportSize({width:900,height:900});
    await page.waitForFunction(()=>{const slot=document.querySelector('[data-ui="watch-title-trailer-slot"]');return slot&&slot.getBoundingClientRect().width<320;});
    await moreTitle.click();
    await titleActions.getByRole('menuitem',{name:'Watch trailer',exact:true}).click();
    await trailerPlayer.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    await page.waitForFunction(()=>{const el=document.querySelector('[data-ui="watch-browse-layer"]');return el?.inert&&getComputedStyle(el).opacity==='0';});
    await trailerPlayer.getByRole('button',{name:'Back',exact:true}).click();
    await trailerPlayer.waitFor({state:'detached'});
    await page.waitForFunction(()=>{const el=document.querySelector('[data-ui="watch-browse-layer"]');return el&&!el.inert&&getComputedStyle(el).opacity==='1';});
    assert.equal(await page.evaluate(()=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='stremio-consume-grant').length),0,'trailers never consume a Watch playback grant');
    await page.setViewportSize({width:1600,height:900});
    console.log('PASS: exact trailer metadata, manual default, timing, actual native hero frame, audible inline manual playback, full-player isolation and restoration, narrow fallback, cancellation and tracker setup.');
    assert.equal(await item.locator('[data-ui="watch-refract-watchlist"]').count(),0,'disconnected optional tracker is hidden');
    await item.locator('[data-rating-provider="imdb"]').filter({hasText:'8.6/10'}).waitFor();
    await item.locator('[data-rating-provider="imdb"] svg').first().waitFor();
    const detailTabs=item.locator('[data-ui="watch-detail-tabs"]');
    assert.equal(await detailTabs.getByRole('button',{name:'Cast & crew',exact:true}).getAttribute('aria-pressed'),'true','movies open on Cast & crew');
    await detailTabs.locator('[data-ready].tsugi-selection-glide:not([hidden])').waitFor();
    assert.equal(await item.getByRole('button',{name:'Add to favorites',exact:true}).locator('.tsugi-heart-fill').count(),1,'Watch title favorite uses the same fill as the hero');
    await item.getByText('Fixture Director',{exact:true}).waitFor();
    await item.getByText('Fixture Actor',{exact:true}).waitFor();
    const movieCast=item.locator('[data-ui="watch-detail-cast"] [data-ui="media-row"]');
    await movieCast.waitFor();
    await movieCast.scrollIntoViewIfNeeded();
    const castBounds=await movieCast.evaluate(row=>{
      const grid=row.closest('.tsugi-watch-detail-grid'),root=row.closest('.tsugi-direct-watch');
      const main=grid.querySelector('.tsugi-watch-detail-main').getBoundingClientRect(),aside=grid.querySelector('.tsugi-watch-detail-aside').getBoundingClientRect(),r=row.getBoundingClientRect();
      return {rowRight:r.right,mainRight:main.right,asideLeft:aside.left,scrollWidth:root.scrollWidth,clientWidth:root.clientWidth};
    });
    assert.ok(castBounds.rowRight<=castBounds.mainRight+1&&castBounds.rowRight<castBounds.asideLeft&&castBounds.scrollWidth<=castBounds.clientWidth+2,'long cast row stays inside its column: '+JSON.stringify(castBounds));
    const castNext=movieCast.getByRole('button',{name:'Next',exact:true});
    await page.waitForFunction(el=>!el.disabled,await castNext.elementHandle());
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-movie-cast-contained.png'),animations:'disabled'});
    await detailTabs.getByRole('button',{name:'Details',exact:true}).click();
    assert.equal(await item.locator('.tsugi-watch-title-backdrop').count(),1);
    await assertArtwork(item.locator('.tsugi-watch-title-art-primary'));
    await assertDetailHero('movie');
    await page.setViewportSize({width:390,height:844});
    const narrowHero=item.locator('[data-ui="watch-detail-hero"]');
    assert.ok(await narrowHero.evaluate(node=>{const r=node.getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth+1&&node.scrollWidth<=node.clientWidth+1;}),'narrow title hero does not overflow');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-detail-movie-narrow.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    assert.ok(await watch.evaluate(root=>parseFloat(getComputedStyle(root).borderTopWidth)===0),'restoring the wide cinematic detail restores the artwork overlap');
    assert.equal(await watch.locator('[data-ui="tsugi-workspace-titlebar"]').isVisible(),false,'detail keeps the full-bleed exception after resizing');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-movie-details.png'),animations:'disabled'});
    assert.equal(await groups.count(),0);
    const availability=item.locator('[data-ui="watch-availability"]');
    const region=availability.getByRole('combobox',{name:'Availability region',exact:true});
    await region.selectOption('BE');
    await availability.getByText('Fixture Plus',{exact:true}).waitFor();
    await availability.getByText('Fixture Rental',{exact:true}).waitFor();
    assert.ok(await availability.evaluate(el=>{
      const box=el.getBoundingClientRect(),heading=el.querySelector('h4').getBoundingClientRect(),region=el.querySelector('select').getBoundingClientRect();
      return box.width<=781&&region.left-heading.right<=20&&region.right<=box.right+1;
    }),'availability region sits beside its heading in a compact block');
    await region.selectOption('US');
    await availability.getByText('Fixture Store',{exact:true}).waitFor();
    assert.equal(await availability.getByText('Fixture Plus',{exact:true}).count(),0);
    await region.selectOption('BE');
    const franchise=item.locator('[data-ui="watch-franchise"]');
    const sequel=franchise.getByRole('button',{name:'Fixture franchise sequel',exact:true});
    await sequel.waitFor();
    assert.equal(await franchise.locator('[data-ui="poster-card"]').count(),1);
    await assertArtwork(sequel);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-franchise.png'),animations:'disabled'});
    await sequel.click();
    await item.getByRole('heading',{name:'Fixture franchise sequel',exact:true}).waitFor();
    assert.equal(await detailTabs.getByRole('button',{name:'Cast & crew',exact:true}).getAttribute('aria-pressed'),'true','opening another movie resets its default section');
    assert.equal(await groups.count(),0);
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await film.click();
    await item.locator('[data-ui="watch-play-title"]').waitFor();
    await item.getByRole('button',{name:'Add to favorites',exact:true}).click();
    await item.getByRole('button',{name:'Favorited',exact:true}).waitFor();
    await item.getByRole('button',{name:'Add to queue',exact:true}).click();
    await item.getByRole('button',{name:'In queue',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&['all-stream-options','begin-stream-options'].includes(a.action.kind))),false);
    await item.locator('[data-ui="watch-play-title"]').click();
    await groups.getByRole('heading',{name:'Streaming only',exact:true}).waitFor();
    await groups.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    await assertArtwork(page.locator('.tsugi-watch-stream-background'));
    assert.equal(await page.locator('.tsugi-watch-stream-background-art').evaluate(node=>getComputedStyle(node).filter),'blur(32px)','only stream backdrop artwork is blurred');
    assert.equal(await groups.evaluate(node=>getComputedStyle(node).filter),'none','stream names, filters and actions remain sharp');
    const streamPage=page.getByRole('dialog',{name:'Choose your stream',exact:true});
    const streamBounds=await streamPage.boundingBox();
    const streamHeader=await streamPage.locator('.tsugi-watch-stream-header').boundingBox();
    const windowBounds=await page.locator('[data-ui="window-controls"]').boundingBox();
    assert.ok(streamBounds&&streamHeader&&windowBounds&&streamBounds.y===0&&streamHeader.y>=windowBounds.y+windowBounds.height+8,'stream selector covers the viewport and clears native controls: '+JSON.stringify({streamBounds,streamHeader,windowBounds}));
    assert.ok(await page.evaluate(()=>!!document.elementFromPoint(Math.floor(window.innerWidth/2),20)?.closest('.tsugi-watch-stream-page')),'previous page cannot show through the title-bar strip');
    assert.equal(await streamPage.locator('.tsugi-watch-stream-background').count(),1,'one shared decorative atmosphere');
    assert.ok(await streamPage.evaluate(node=>{
      const backdrop=node.querySelector('.tsugi-watch-stream-background'),hero=node.querySelector('[data-ui="stream-title-strip"]'),header=node.querySelector('.tsugi-watch-stream-header'),refresh=header.querySelector('.tsugi-stream-refresh'),page=node.getBoundingClientRect(),art=backdrop.getBoundingClientRect(),strip=hero.getBoundingClientRect();
      const transparent=element=>getComputedStyle(element).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(element).backgroundImage==='none';
      return Math.abs(art.left-page.left)<=1&&Math.abs(art.top-page.top)<=1&&Math.abs(art.width-node.clientWidth)<=1&&art.bottom>strip.bottom&&transparent(hero)&&transparent(header)&&transparent(refresh)&&parseFloat(getComputedStyle(refresh).borderTopWidth)===0&&getComputedStyle(header,'::before').opacity==='0'&&getComputedStyle(backdrop,'::after').backgroundImage.startsWith('linear-gradient');
    }),'edge-to-edge artwork fades below the title strip without a header or hero rectangle');
    assert.ok(await groups.locator('.tsugi-stream-filter-choices').evaluateAll(nodes=>nodes.length>=2&&nodes.every(node=>getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)'&&parseFloat(getComputedStyle(node).borderTopWidth)===0)),'filter groups are unboxed');
    assert.equal(await groups.locator('[data-ui="watch-version-filters"]').evaluate(node=>getComputedStyle(node).rowGap),'20px','consistent desktop section spacing');
    const cue=groups.locator('[data-ui="stream-playback-cue"]');
    const strip=groups.locator('[data-ui="stream-title-strip"]');
    const hierarchy=await groups.evaluate(node=>{const title=getComputedStyle(node.querySelector('.tsugi-watch-stream-intro h2')),heading=getComputedStyle(node.querySelector('.tsugi-stream-heading h3'));return {title:parseFloat(title.fontSize),heading:parseFloat(heading.fontSize),weight:Number(title.fontWeight),family:title.fontFamily};});
    assert.ok(hierarchy.title>hierarchy.heading&&hierarchy.heading<=22&&hierarchy.weight===800&&hierarchy.family.includes('Outfit'),'programme title dominates the stream section heading');
    await cue.getByRole('button',{name:'Play highlighted stream',exact:true}).waitFor();
    assert.ok(await groups.evaluate(node=>{
      const rail=node.querySelector('.tsugi-stream-filter-rail').getBoundingClientRect(),results=node.querySelector('.tsugi-stream-results').getBoundingClientRect(),strip=node.querySelector('[data-ui="stream-title-strip"]').getBoundingClientRect(),footer=node.querySelector('[data-ui="stream-playback-cue"]').getBoundingClientRect();
      return strip.top<rail.top&&strip.bottom<=results.top+1&&strip.left<=rail.left+1&&strip.right>=results.right-1&&footer.bottom<=innerHeight+1&&footer.top<innerHeight;
    }),'approved programme strip spans both columns and the playback cue is visible');
    await strip.getByRole('button',{name:'Read synopsis',exact:true}).click();
    assert.equal(await strip.getByRole('button',{name:'Close synopsis',exact:true}).getAttribute('aria-expanded'),'true');
    await strip.getByRole('button',{name:'Close synopsis',exact:true}).click();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-before-filters.png'),animations:'disabled'});
    const contextArt=groups.locator('.tsugi-stream-context-art');
    await assertArtwork(contextArt);
    assert.ok(await contextArt.evaluate(box=>{
      const image=box.querySelector('[data-ui="artwork"],canvas');
      if(!image)return false;
      const a=box.getBoundingClientRect(),b=image.getBoundingClientRect();
      return a.width>0&&a.height>0&&b.left>=a.left-1&&b.right<=a.right+1&&b.top>=a.top-1&&b.bottom<=a.bottom+1&&getComputedStyle(box).position==='relative'&&getComputedStyle(box).pointerEvents==='none';
    }),'absolute artwork stays inside its thumbnail and cannot intercept filters');
    await groups.getByRole('button',{name:/More filters/}).click();
    const filterWidths=await groups.locator('[data-ui="watch-version-filters"] > label > select:visible').evaluateAll(nodes=>nodes.map(node=>({width:node.getBoundingClientRect().width,available:node.closest('[data-ui="watch-version-filters"]').clientWidth})));
    assert.ok(filterWidths.length>=4&&filterWidths.every(({width,available})=>width>=Math.min(192,available)-1),'desktop stream filters reserve enough room for the option label');
    assert.ok(Math.max(...filterWidths.map(f=>f.width))-Math.min(...filterWidths.map(f=>f.width))<=1,'stream filter columns retain equal widths on the final row');
    assert.ok(await groups.locator('[data-ui="watch-version-filters"] > label > select:visible').evaluateAll(nodes=>nodes.every(node=>{const s=getComputedStyle(node);return ['base-select','none'].includes(s.appearance)&&s.backgroundImage.startsWith('radial-gradient')&&s.backgroundPositionX==='calc(100% - 13px)'&&parseFloat(s.borderTopWidth)>=1&&node.getBoundingClientRect().height>=42;})),'stream filters retain native selectors with inset dots and control boundaries');
    assert.equal(await streamPage.locator('[data-ui="watch-stream-context"]').count(),0,'movie selector does not repeat the movie title as an eyebrow');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-selector.png'),animations:'disabled'});
    await groups.getByText('This addon could not return streams. Other sources remain available.',{exact:true}).waitFor();
    assert.equal(await groups.getByRole('button',{name:'Play',exact:true}).count(),2);
    const provider=groups.getByRole('button',{name:'Source provider',exact:true});
    assert.equal(await provider.count(),1,'one source selector replaces both duplicate controls');
    const providerName=(await groups.locator('[data-stream-source="102"] h5').innerText()).trim();
    assert.ok(await provider.evaluate(node=>{
      const dot=node.querySelector('.tsugi-dropdown-marker > circle');
      if(!dot)return false;
      const b=dot.getBoundingClientRect(),r=node.getBoundingClientRect();
      return b.width>=5&&b.width<=7&&r.right-b.right>=14&&getComputedStyle(dot).fill===getComputedStyle(node).color;
    }),'the custom stream provider dropdown follows the shared inset filled dot');
    await provider.click();
    const providerSearch=groups.getByRole('searchbox',{name:'Search providers',exact:true});
    await providerSearch.fill(providerName);
    await groups.locator('[data-ui="stream-provider-option"][data-source-id="102"]').click();
    assert.equal(await groups.locator('[data-stream-source]').count(),1);
    assert.equal(await groups.locator('[data-stream-source="102"]').count(),1);
    await provider.click();
    await groups.locator('[data-ui="stream-provider-option"][data-source-id="all"]').click();
    await provider.click();
    await providerSearch.press('Escape');
    assert.equal(await provider.getAttribute('aria-expanded'),'false');
    assert.ok(await groups.isVisible(),'Escape dismisses the picker, not the stream page');
    assert.equal(await groups.getByRole('button',{name:'Play',exact:true}).count(),2);
    const audioFilter=groups.getByRole('combobox',{name:'Audio format filter',exact:true});
    const sizeFilter=groups.getByRole('combobox',{name:'File size filter',exact:true});
    const cacheFilter=groups.getByRole('combobox',{name:'Provider cache filter',exact:true});
    await audioFilter.selectOption('AAC');
    assert.equal(await groups.getByRole('button',{name:'Play',exact:true}).count(),1);
    await sizeFilter.selectOption('under-1');
    await cacheFilter.selectOption('uncached');
    assert.equal(await groups.getByRole('button',{name:'Play',exact:true}).count(),1);
    await cacheFilter.selectOption('cached');
    assert.equal(await groups.getByRole('button',{name:'Play',exact:true}).count(),0);
    await audioFilter.selectOption('Atmos');
    await sizeFilter.selectOption('5-to-15');
    assert.equal(await groups.locator('[data-ui="version"]').filter({hasText:'Alternate HD fixture'}).getByRole('button',{name:'Play',exact:true}).count(),1);
    const formattedRow=groups.locator('[data-ui="version"]').filter({hasText:'Alternate HD fixture'});
    await formattedRow.getByRole('button',{name:'Prefer format',exact:true}).click();
    const preference=groups.locator('[data-ui="watch-preferred-version"]');
    await preference.waitFor();
    assert.match(await preference.innerText(),/1080p · HEVC/);
    assert.equal(await formattedRow.getByRole('button',{name:'Prefer format',exact:true}).getAttribute('aria-pressed'),'true');
    await preference.getByRole('button',{name:'Clear preference',exact:true}).click();
    await preference.waitFor({state:'detached'});
    const selection=formattedRow.locator('[data-ui="stream-select-row"]');
    await selection.click();
    assert.equal(await selection.getAttribute('aria-pressed'),'true');
    assert.match(await cue.innerText(),/Alternate HD fixture/);
    assert.ok(await formattedRow.evaluate(node=>parseFloat(getComputedStyle(node).borderBottomWidth)===0),'selected formatter rows use tonal separation instead of divider lines');
    const indicators=await groups.evaluate(node=>{
      const tab=node.querySelector('.tsugi-stream-layout-switch button[aria-pressed="true"]'),row=node.querySelector('.tsugi-stream-row-frame[data-featured]'),name=row?.querySelector('[data-ui="version-name"]');
      if(!tab||!row||!name)return null;
      const t=getComputedStyle(tab),r=getComputedStyle(row);
      const sample=document.createElement('span');
      sample.style.color='var(--tsugi-accent)';tab.append(sample);
      const accent=getComputedStyle(sample).color;sample.remove();
      return {tabText:t.color,streamText:getComputedStyle(name).color,tabRim:t.boxShadow,streamEdge:r.boxShadow,accent};
    });
    assert.ok(indicators&&indicators.tabText===indicators.streamText
      &&indicators.tabRim===`${indicators.accent} 0px 0px 0px 1px inset`
      &&indicators.streamEdge.includes(' 1px 0px 0px 0px inset'),
    'the approved one-pixel full tab rim and selected stream edge stay distinct: '+JSON.stringify(indicators));
    await groups.getByRole('searchbox',{name:'Search returned streams',exact:true}).fill('no matching fixture');
    assert.equal(await cue.getByRole('button',{name:'Play highlighted stream',exact:true}).count(),0,'no stale playback cue after filtering away all streams');
    await groups.getByRole('searchbox',{name:'Search returned streams',exact:true}).fill('');
    assert.equal(await selection.getAttribute('aria-pressed'),'true','selection is restored only for the same native review');
    const formattedName=formattedRow.locator('[data-ui="version-name"]');
    const formattedDetail=formattedRow.locator('[data-ui="version-description"]');
    async function assertFormatterLayout(narrow){
      await formattedRow.scrollIntoViewIfNeeded();
      assert.equal(await formattedName.textContent(),'Alternate HD fixture\n⚡  Provider');
      assert.equal(await formattedDetail.textContent(),'1080p HEVC\nTrueHD Atmos · 8.5 GB · cached\n\n'+'LongFixtureReleaseName.'.repeat(30)+'mkv');
      for(const label of [formattedName,formattedDetail]){
        assert.ok(await label.evaluate(node=>getComputedStyle(node).whiteSpace==='pre-wrap'&&node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1),'provider text retains line breaks and spaces without clipping');
      }
      const textBounds=await formattedDetail.boundingBox();
      const playBounds=await formattedRow.getByRole('button',{name:'Play',exact:true}).boundingBox();
      assert.ok(textBounds&&playBounds&&(narrow?playBounds.y>=textBounds.y+textBounds.height:playBounds.x>=textBounds.x+textBounds.width-1),'play action does not consume formatter text space on narrow layouts');
    }
    await assertFormatterLayout(false);
    await groups.getByRole('button',{name:'Details view',exact:true}).click();
    await formattedRow.locator('.tsugi-stream-technical-columns').waitFor();
    assert.equal(await formattedName.textContent(),'Alternate HD fixture\n⚡  Provider');
    assert.equal(await formattedDetail.textContent(),'1080p HEVC\nTrueHD Atmos · 8.5 GB · cached\n\n'+'LongFixtureReleaseName.'.repeat(30)+'mkv');
    await groups.getByRole('button',{name:'Original format',exact:true}).click();
    await formattedRow.locator('.tsugi-stream-technical-columns').waitFor({state:'detached'});
    const badges=groups.getByRole('checkbox',{name:'Show technical badges',exact:true});
    await badges.check();
    await formattedRow.locator('[data-ui="stream-technical-badges"]').getByText('Dolby Atmos',{exact:true}).waitFor();
    const badgeUrl='https://raw.githubusercontent.com/example/fixtures/main/atmos.png';
    const badgePng=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=48;canvas.height=20;const ctx=canvas.getContext('2d');ctx.fillStyle='#496d77';ctx.fillRect(0,0,48,20);return canvas.toDataURL('image/png').split(',')[1];});
    await page.route(badgeUrl,route=>route.fulfill({status:200,contentType:'image/png',headers:{'access-control-allow-origin':'*'},body:Buffer.from(badgePng,'base64')}));
    const badgePack=groups.locator('.tsugi-stream-badge-settings');
    await badgePack.locator('summary').click();
    await badgePack.getByLabel('Import badge JSON file',{exact:true}).setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({filters:[{id:'dolby-atmos',type:'filter',isEnabled:true,imageURL:badgeUrl}]}))});
    await badgePack.getByText('Badge pack imported.',{exact:true}).waitFor();
    const loadedBadge=formattedRow.locator('[data-ui="stream-technical-badges"] [data-image-loaded="true"][title="Dolby Atmos"]');
    await formattedRow.scrollIntoViewIfNeeded();
    await loadedBadge.waitFor();
    assert.ok(await loadedBadge.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0&&getComputedStyle(img).visibility==='visible'),'an imported image decodes with its accessible label');
    assert.equal(await loadedBadge.getByRole('img',{name:'Dolby Atmos',exact:true}).count(),1);
    assert.equal((await loadedBadge.innerText()).trim(),'','loaded artwork replaces duplicated badge text');
    assert.ok(await loadedBadge.evaluate(node=>{const s=getComputedStyle(node);return s.backgroundColor==='rgba(0, 0, 0, 0)'&&parseFloat(s.borderTopWidth)===0;}),'badge art has no surrounding rectangle');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-badges.png'),animations:'disabled'});
    await badgePack.getByRole('button',{name:'Remove imported images',exact:true}).click();
    await badgePack.locator('summary').click();
    await page.unroute(badgeUrl);
    await badges.uncheck();
    await formattedRow.locator('[data-ui="stream-technical-badges"]').waitFor({state:'detached'});
    const themed=await streamPage.evaluate(dialog=>{
      const root=document.documentElement,roles={'--tsugi-canvas':'#f7f6f3','--tsugi-ink':'#242827','--tsugi-panel':'#e8e7e4','--tsugi-muted':'#555b58','--tsugi-line':'#b8c2bb','--tsugi-accent':'#276849','--tsugi-surface':'#dbe5dd','--tsugi-on-accent':'#ffffff','--tsugi-wash':'#e9ede9'};
      const previous=Object.keys(roles).map(key=>[key,root.style.getPropertyValue(key),root.style.getPropertyPriority(key)]);
      try{for(const [key,value] of Object.entries(roles))root.style.setProperty(key,value,'important');
        const name=dialog.querySelector('[data-ui="version-name"]'),rail=dialog.querySelector('.tsugi-stream-filter-rail'),select=dialog.querySelector('[data-ui="watch-version-filters"] select');
        const search=dialog.querySelector('.tsugi-stream-search[data-tsugi-search="compact"]');
        const searchStyle=getComputedStyle(search);
        const probe=document.createElement('span');
        probe.style.backgroundColor='color-mix(in srgb,#e8e7e4 64%,#f7f6f3)';
        probe.hidden=true;
        dialog.append(probe);
        const searchMatchesPalette=searchStyle.backgroundColor===getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {page:getComputedStyle(dialog).backgroundColor,rail:getComputedStyle(rail).backgroundColor,text:getComputedStyle(name).color,control:getComputedStyle(select).backgroundColor,searchMatchesPalette,searchRadius:searchStyle.borderRadius,sort:getComputedStyle(dialog.querySelector('.tsugi-stream-sort select')).backgroundColor};
      }finally{for(const [key,value,priority] of previous){if(value)root.style.setProperty(key,value,priority);else root.style.removeProperty(key);}}
    });
    assert.deepEqual(themed,{page:'rgb(247, 246, 243)',rail:'rgba(0, 0, 0, 0)',text:'rgb(36, 40, 39)',control:'rgb(219, 229, 221)',searchMatchesPalette:true,searchRadius:'999px',sort:'rgb(219, 229, 221)'},'selector and shared search pill inherit the custom light palette through the portal');
    await assertFormatterLayout(false);
    await groups.getByRole('button',{name:/Fewer filters/}).click();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-formatter-wide.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    const moreFilters=groups.getByRole('button',{name:/More filters/});
    await moreFilters.waitFor();
    assert.equal(await moreFilters.getAttribute('aria-expanded'),'false');
    assert.equal(await audioFilter.isVisible(),false);
    assert.equal(await groups.getByRole('button',{name:'Play',exact:true}).count(),1,'collapsed filters retain active selection');
    await moreFilters.click();
    await audioFilter.waitFor({state:'visible'});
    assert.equal(await audioFilter.inputValue(),'Atmos');
    await groups.getByRole('button',{name:/Fewer filters/}).click();
    assert.equal(await audioFilter.isVisible(),false);
    const filterGeometry=await groups.locator('[data-ui="watch-version-filters"]').evaluate(node=>({width:node.clientWidth,scroll:node.scrollWidth}));
    assert.ok(filterGeometry.scroll<=filterGeometry.width+1,'reported stream filters wrap without horizontal overflow');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-selector-narrow.png'),animations:'disabled'});
    await assertFormatterLayout(true);
    // Inspect the actual scrollable portal, not a header scrolled back into
    // view by Playwright. Long formatter text must not strand navigation.
    await streamPage.evaluate(node=>{node.scrollTop=node.scrollHeight;});
    await page.waitForFunction(()=>document.querySelector('.tsugi-watch-stream-page')?.dataset.streamScrolled==='true');
    const commandGeometry=await streamPage.evaluate(node=>{
      const header=node.querySelector('.tsugi-watch-stream-header'),bounds=header.getBoundingClientRect(),page=node.getBoundingClientRect();
      const controls=[...header.querySelectorAll('button')].map(button=>{const r=button.getBoundingClientRect();return {width:r.width,height:r.height,hit:button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};});
      return {scrollTop:node.scrollTop,top:bounds.top,expectedTop:page.top+parseFloat(getComputedStyle(node).paddingTop)+8,height:bounds.height,controls,overflow:node.scrollWidth>node.clientWidth+1,scrolledCover:getComputedStyle(header,'::before').opacity};
    });
    assert.ok(commandGeometry.scrollTop>0&&Math.abs(commandGeometry.top-commandGeometry.expectedTop)<=2&&commandGeometry.height<=72&&!commandGeometry.overflow&&commandGeometry.scrolledCover==='1'&&commandGeometry.controls.length===2&&commandGeometry.controls.every(button=>button.hit&&button.height>=40),'Back and Refresh remain reachable on a single row after scrolling long formatter text: '+JSON.stringify(commandGeometry));
    await formattedRow.scrollIntoViewIfNeeded();
    const playGeometry=await formattedRow.getByRole('button',{name:'Play',exact:true}).evaluate(button=>{
      const style=getComputedStyle(button);
      return {radius:style.borderRadius,actionToken:style.getPropertyValue('--tsugi-action-radius').trim(),height:button.getBoundingClientRect().height,minHeight:style.minHeight};
    });
    assert.ok(playGeometry.radius==='8px'&&playGeometry.actionToken==='8px'&&playGeometry.height>=40,'compact stream actions match the reference control geometry: '+JSON.stringify(playGeometry));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-formatter-narrow.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    await page.waitForFunction(()=>document.activeElement?.closest('.tsugi-watch-stream-page')!=null);
    // Also exercise the transient document focus during breakpoint reflow,
    // rather than depending on a visible button to receive the key event.
    await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();});
    await page.keyboard.press('Escape');
    await groups.waitFor({state:'detached'});
    await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="watch-play-title"]')===true);
    await item.locator('[data-ui="watch-play-title"]').click();
    await groups.getByRole('heading',{name:'Streaming only',exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='metadata'&&a.action.sourceId===103)));
    assert.equal(await page.evaluate(()=>window.__stremioFixture.mediaCalls.some(a=>a.type==='stremio-consume-grant')),false);
    const originalReview=await page.evaluate(()=>window.__stremioFixture.streamReviews.find(r=>r.sourceId===102).id);
    await groups.locator('[data-stream-source="104"]').getByRole('button',{name:'Retry provider',exact:true}).click();
    await groups.getByText('Recovered fixture',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__stremioFixture.streamReviews.find(r=>r.sourceId===102).id),originalReview);
    assert.equal(await groups.getByRole('button',{name:'Play',exact:true}).count(),3);
    await groups.getByRole('button',{name:'Play',exact:true}).first().click();
    const player=watch.locator('[data-ui="direct-watch-player"]');
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    const assertUnobstructedVideo=async(mode)=>{
      const geometry=await watch.evaluate(root=>{
        const r=root.querySelector('[data-ui="direct-watch-player"]').getBoundingClientRect();
        const style=getComputedStyle(root);
        return {strip:parseFloat(style.borderTopWidth),left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight,background:style.backgroundColor};
      });
      assert.equal(geometry.strip,0,mode+' has no opaque browsing strip');
      assert.equal(geometry.background,'rgba(0, 0, 0, 0)',mode+' leaves the native video surface visible');
      assert.ok(Math.abs(geometry.left)<=1&&Math.abs(geometry.top)<=1&&Math.abs(geometry.right-geometry.width)<=1&&Math.abs(geometry.bottom-geometry.height)<=1,mode+' fills viewport: '+JSON.stringify(geometry));
    };
    await assertUnobstructedVideo('Windowed playback');
    await player.hover();
    assert.equal(await player.locator('[data-ui="player-top-bar"]').count(),1);
    await player.getByRole('button',{name:'Full screen',exact:true}).click();
    await player.getByRole('button',{name:'Exit full screen',exact:true}).waitFor({state:'visible'});
    await page.setViewportSize({width:1920,height:1080});
    await assertUnobstructedVideo('Fullscreen playback');
    await player.hover();
    await player.getByRole('button',{name:'Exit full screen',exact:true}).click();
    await player.getByRole('button',{name:'Full screen',exact:true}).waitFor({state:'visible'});
    await page.setViewportSize({width:1600,height:900});
    await assertUnobstructedVideo('Restored windowed playback');
    await player.hover();
    await player.getByRole('button',{name:'Audio',exact:true}).click();
    await page.locator('[data-ui="player-menu"][data-name="audio"] [data-ui="player-menu-item"]').filter({hasText:'Japanese audio'}).click();
    await page.waitForFunction(()=>window.__stremioFixture.mediaCalls.some(m=>m.type==='player-set'&&m.audio==='2'));
    await player.hover();
    await player.getByRole('button',{name:'Subtitles',exact:true}).click();
    const embeddedSelector=page.locator('[data-ui="subtitle-selector-modal"]');
    await embeddedSelector.waitFor();
    assert.equal(await page.locator('[data-ui="player-menu"][data-name="subtitles"]').count(),0,'desktop subtitle button opens the full selector directly');
    const embeddedRow=embeddedSelector.locator('[data-ui="subtitle-result-row"]').filter({hasText:'English subtitles'});
    assert.equal(await embeddedRow.evaluate(el=>getComputedStyle(el).borderTopLeftRadius),'0px','subtitle list rows are square');
    await embeddedRow.locator('.tsugi-subtitle-result-main').click();
    await embeddedSelector.waitFor({state:'detached'});
    await page.waitForFunction(()=>window.__stremioFixture.mediaCalls.some(m=>m.type==='player-set'&&m.subtitle==='3'));
    await player.hover();
    await player.getByRole('button',{name:'Subtitles',exact:true}).click();
    await embeddedSelector.getByRole('checkbox',{name:'Disable subtitles',exact:true}).check();
    await embeddedSelector.waitFor({state:'detached'});
    await page.waitForFunction(()=>window.__stremioFixture.mediaCalls.some(m=>m.type==='player-set'&&m.subtitle===null));
    await page.evaluate(()=>window.__stremioFixture.emitPlayer({type:'player-state',positionMs:45000,durationMs:120000}));
    await player.hover();
    await player.getByRole('button',{name:'Versions',exact:true}).click();
    const versions=page.locator('[data-ui="watch-player-versions"]');
    await versions.locator('[data-stream-source="104"]').getByRole('button',{name:'Retry provider',exact:true}).waitFor();
    const pointerMotion=await versions.evaluate(node=>{
      const css=getComputedStyle(node.closest('.UI-Drawer__content'));
      return {animate:css.animationName,properties:css.transitionProperty,time:css.transitionDuration};
    });
    assert.deepEqual(pointerMotion,{animate:'none',properties:'opacity',time:'0.16s'},'opening Versions with a pointer is an opacity reveal, not a full viewport slide');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await versions.evaluate(node=>getComputedStyle(node.closest('.UI-Drawer__content')).transitionDuration),'0s','the actual Versions layer opens immediately in reduced motion');
    await page.emulateMedia({reducedMotion:'no-preference'});
    // Capture even if the layout gate fails; wait for finite drawer motion
    // without weakening the full-height geometry requirement.
    await page.waitForFunction(()=>{const drawer=document.querySelector('[data-ui="watch-player-versions"]')?.closest('.UI-Drawer__content');if(!drawer)return false;const r=drawer.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&Math.abs(r.top)<=1&&r.bottom<=innerHeight+1;},null,{timeout:10000}).catch(()=>{});
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-in-player.png'),animations:'disabled'});
    const drawerGeometry=await versions.evaluate(node=>{
      const drawer=node.closest('.UI-Drawer__content');if(!drawer)return null;
      const r=drawer.getBoundingClientRect(),s=getComputedStyle(drawer);
      return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight,marginTop:s.marginTop,drawerHeight:s.height,paddingTop:s.paddingTop};
    });
    console.log('IN-PLAYER STREAM DRAWER',JSON.stringify(drawerGeometry));
    assert.ok(drawerGeometry&&drawerGeometry.left>=-1&&drawerGeometry.right<=drawerGeometry.width+1&&Math.abs(drawerGeometry.top)<=1&&drawerGeometry.bottom<=drawerGeometry.height+1&&drawerGeometry.marginTop==='0px','in-player versions drawer owns the viewport with no inherited side-drawer margin: '+JSON.stringify(drawerGeometry));
    assert.equal(await versions.locator('.tsugi-watch-stream-background').count(),1,'in-player selector uses the same single backdrop');
    assert.equal(await versions.locator('[data-ui="stream-title-strip"]').evaluate(node=>getComputedStyle(node).backgroundImage),'none','no framed hero in player');
    assert.equal(await versions.getByRole('button',{name:'Refresh streams',exact:true}).evaluate(node=>getComputedStyle(node).backgroundColor),'rgba(0, 0, 0, 0)','same flat refresh action in player');
    await versions.locator('[data-stream-source="104"]').getByRole('button',{name:'Retry provider',exact:true}).click();
    await versions.getByText('Recovered fixture',{exact:true}).waitFor();
    await versions.getByRole('group',{name:'Quality filter',exact:true}).getByRole('button',{name:'1080p',exact:true}).click();
    await versions.getByRole('button',{name:/More filters/}).click();
    await versions.getByRole('combobox',{name:'Audio format filter',exact:true}).selectOption('TrueHD');
    await versions.getByRole('combobox',{name:'File size filter',exact:true}).selectOption('5-to-15');
    await versions.getByRole('combobox',{name:'Provider cache filter',exact:true}).selectOption('cached');
    assert.equal(await versions.getByRole('button',{name:'Switch stream',exact:true}).count(),1);
    const alternateVersion=versions.locator('[data-ui="version"]').filter({hasText:'Alternate HD fixture'});
    await alternateVersion.getByText(/1080p HEVC/).waitFor();
    assert.equal(((await alternateVersion.innerText()).match(/1080p/gi)??[]).length,1,'resolution already in provider detail is not repeated as a generated badge');
    await alternateVersion.locator('[data-ui="stream-select-row"]').click();
    await versions.locator('[data-ui="stream-playback-cue"]').getByRole('button',{name:'Switch to highlighted stream',exact:true}).click();
    await page.waitForFunction(()=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='stremio-consume-grant').length===2);
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    const switched=await page.evaluate(()=>window.__stremioFixture.mediaCalls.filter(m=>['player-stop','prepare-media','stremio-consume-grant'].includes(m.type)).slice(-3));
    assert.deepEqual(switched.map(m=>m.type),['player-stop','prepare-media','stremio-consume-grant']);
    assert.equal(switched[1].startMs,45000);assert.equal(switched[1].optionIndex,1);
    console.log('PASS: shared video player audio/subtitle switching and in-player source selection retain position with a fresh native grant.');
    await player.hover();
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await player.waitFor({state:'detached'});
    assert.ok(await watch.evaluate(root=>parseFloat(getComputedStyle(root).borderTopWidth)===0),'returning to cinematic details restores the hero exception');
    assert.equal(await watch.locator('[data-ui="tsugi-workspace-titlebar"]').isVisible(),false,'return to the visible cinematic title does not cover artwork');
    console.log('PASS: direct player fills windowed/fullscreen viewport without opaque top strip; cinematic browsing exception returns.');
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    const resumedCard=board.locator('[data-ui="watch-continue-shelf"] [data-ui="wide-card"]').filter({hasText:'Fixture cinema film'});
    await resumedCard.waitFor();
    assert.equal(await resumedCard.getAttribute('data-in-progress'),'true');
    await assertArtwork(resumedCard);
    assert.ok(await resumedCard.locator('[data-ui="progress-bar-fill"]').evaluate(fill=>{
      const meter=fill.parentElement;
      const art=meter.closest('[data-ui="wide-card-image"]');
      const computed=getComputedStyle(fill).backgroundColor;
      const accent=document.createElement('span');
      accent.style.color='var(--tsugi-accent)';
      art.append(accent);
      const expected=getComputedStyle(accent).color;
      accent.remove();
      const bar=meter.getBoundingClientRect(),frame=art.getBoundingClientRect();
      return computed===expected&&Math.abs(bar.bottom-frame.bottom)<1&&bar.height>=2.9&&bar.height<=3.1;
    }),'Continue watching shows the current app accent at the thumbnail edge');
    const savedArtwork=await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-watch-artwork-v2:1')));
    const filmArtwork=savedArtwork[JSON.stringify(['movie','tt90001','tt90001'])];
    assert.ok(Array.isArray(filmArtwork)&&filmArtwork.length>=2,'persist multiple same-title artwork candidates');
    assert.equal(JSON.stringify(savedArtwork).includes('private-fixture'),false,'invalid stored URLs are excluded on write');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-resume-art.png'),animations:'disabled'});
    await film.click();
    await item.locator('[data-ui="watch-play-title"]').filter({hasText:/^Resume$/}).waitFor();
    await item.locator('[data-ui="watch-play-title"]').click();
    await groups.getByRole('button',{name:'Resume',exact:true}).first().waitFor();
    await page.keyboard.press('Escape');
    await groups.waitFor({state:'detached'});
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    // Next episodes is a separate, compact, read-only Home shelf. Near-end
    // history remains resumable, and exact metadata rather than suffix
    // arithmetic chooses the next playable identity.
    const nextSeed=await page.evaluate(()=>{
      const f=window.__stremioFixture,p=f.profiles.find(profile=>profile.profileId===f.active);
      const old=structuredClone(p.history),at=Date.now();
      const entry=(id,videoId,title,positionMs,completed,offset)=>({progress:{mediaType:'series',itemId:id,videoId,title,episodeTitle:'Saved episode',positionMs,durationMs:1200000,completed},updatedAt:at+offset});
      p.history=[
        entry('tt90002','tt90002:1:1','Fixture anime series',1080000,false,3),
        entry('kitsu:90004','kitsu:90004:1','Completed anime fixture',1200000,true,2),
        entry('tt90021','tt90021:1:1','No later episode fixture',1200000,true,1),
        ...p.history.filter(row=>!['tt90002','kitsu:90004','tt90021'].includes(row.progress.itemId))
      ];
      return {old,calls:f.calls.length,profileId:p.profileId};
    });
    await watchHomeAppearance(watch).refresh();
    const nextShelf=board.locator('[data-ui="watch-next-episode-shelf"]');
    await homeAppearance.open();
    const nextToggle=customization.getByRole('checkbox',{name:'Next episodes',exact:true});
    assert.equal(await nextToggle.isChecked(),false,'Restore default layout leaves Next episodes opt-in');
    assert.equal(await nextShelf.count(),0);
    await nextToggle.check();
    await homeAppearance.close();
    const nextCard=nextShelf.locator('[data-ui="wide-card"]').filter({hasText:'Fixture anime series'});
    const completedNext=nextShelf.locator('[data-ui="wide-card"]').filter({hasText:'Completed anime fixture'});
    await nextCard.locator('[data-ui="wide-card-subtitle"]').filter({hasText:'S1 E2 · Episode two'}).waitFor();
    await completedNext.locator('[data-ui="wide-card-subtitle"]').filter({hasText:'S1 E2 · Episode two'}).waitFor();
    assert.equal(await nextShelf.locator('[data-ui="wide-card"]').count(),2,'no movies, fabricated finale successor or duplicate title');
    const previousEpisode=board.locator('[data-ui="watch-continue-shelf"] [data-ui="wide-card"]').filter({hasText:'Fixture anime series'});
    await previousEpisode.locator('[data-ui="wide-card-time"]').filter({hasText:'2 min left'}).waitFor();
    const alignedHomeShelves=async()=>{
      for(const kind of ['movie','series']){
        const shelf=board.locator('[data-home-spotlight="'+kind+'"]');
        if(await shelf.count()){
          await shelf.scrollIntoViewIfNeeded();
          await shelf.locator('[data-ui="poster-card"]').first().waitFor();
        }
      }
      const rows=await board.evaluate(async root=>{
        const shelfSelector='[data-home-resume],[data-home-spotlight],.tsugi-home-next-episodes';
        const rows=()=>[...root.querySelectorAll(shelfSelector)];
        const slides=row=>[...row.querySelectorAll('[data-ui="media-row-item"]')].filter(el=>el.querySelector('[data-ui="wide-card-image"],[data-ui="poster-card-image"]'));
        // MediaRow's on-screen card wrappers animate from translateY(8px)
        // for 300ms with staggered starts. Measure the settled composition,
        // not an arbitrary frame of its entrance animation.
        const deadline=performance.now()+3000;
        let idleFrames=0;
        while(performance.now()<deadline){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const moving=rows().flatMap(slides).some(slide=>
            (slide.firstElementChild?.getAnimations()??[]).some(animation=>
              animation.pending||animation.playState==='running'||animation.playState==='paused'));
          idleFrames=moving?0:idleFrames+1;
          if(idleFrames>=2)return rows().map(row=>({
            kind:row.matches('.tsugi-home-next-episodes')?'next':row.matches('[data-home-resume]')?'resume':row.getAttribute('data-home-spotlight'),
            left:row.getBoundingClientRect().left,slides:slides(row).map(slide=>{const box=slide.getBoundingClientRect(),art=slide.querySelector('[data-ui="wide-card-image"],[data-ui="poster-card-image"]').getBoundingClientRect();return {width:box.width,top:art.top,artWidth:art.width,artHeight:art.height};})
          }));
        }
        throw new Error('Home shelf entrance animations did not settle');
      });
      const next=rows.find(row=>row.kind==='next'),reference=next.slides[0];
      assert.ok(rows.some(row=>row.kind==='resume'&&row.slides.length>=2)&&rows.some(row=>row.kind==='movie'&&row.slides.length>=2),'fixture includes both kinds of lead shelf');
      for(const row of rows.filter(row=>row.slides.length)){
        const first=row.slides[0],regular=row.kind==='next'?row.slides:row.slides.slice(1);
        assert.ok(Math.abs(row.left-next.left)<=2,row.kind+' shares shelf gutter');
        assert.ok(regular.every(card=>Math.abs(card.width-(['movie','series'].includes(row.kind)?first.width:reference.width))<=2&&Math.abs(card.top-first.top)<=2),row.kind+' regular card width and artwork top align: '+JSON.stringify(rows));
        if(row.kind==='resume')assert.ok(first.width>reference.width*1.1,'Continue watching retains its larger lead');
      }
      const leads=rows.filter(row=>['movie','series'].includes(row.kind)&&row.slides.length).map(row=>row.slides[0].width);
      assert.ok(leads.every(width=>Math.abs(width-leads[0])<=2),'lead cards use the same size');
    };
    await alignedHomeShelves();
    assert.ok(await nextShelf.locator('[data-ui="wide-card-image"]').evaluateAll(nodes=>{const bounds=nodes.map(node=>node.getBoundingClientRect());return bounds.length>=2&&bounds.every(box=>Math.abs(box.top-bounds[0].top)<=1&&Math.abs(box.height-bounds[0].height)<=1&&Math.abs(box.width-bounds[0].width)<=1); }),'next episode art shares a fixed top edge and size');
    assert.ok(await nextShelf.evaluate(node=>{
      const services=node.previousElementSibling;
      return services?.matches('[data-collection-group="streaming-services"]')&&
        services.previousElementSibling?.matches('[data-ui="watch-continue-shelf"]');
    }),'the default layout keeps Streaming Services between Continue watching and opt-in Next episodes');
    const passiveCalls=await page.evaluate(start=>window.__stremioFixture.calls.slice(start).filter(call=>call.kind==='profile-request'),nextSeed.calls);
    assert.ok(passiveCalls.some(call=>call.profileId===nextSeed.profileId&&call.action.kind==='browse-metadata'&&call.action.itemId==='tt90002'));
    assert.equal(passiveCalls.some(call=>['metadata','begin-stream-options','all-stream-options','prepare-media','watch-record','watch-complete'].includes(call.action.kind)),false,'home suggestions do not resolve streams or write completion');
    await nextShelf.scrollIntoViewIfNeeded();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-home-next-episodes.png'),animations:'disabled'});
    await page.setViewportSize({width:720,height:900});
    await nextShelf.scrollIntoViewIfNeeded();
    assert.ok(await nextShelf.evaluate(node=>node.getBoundingClientRect().right<=window.innerWidth+1&&node.scrollWidth<=node.clientWidth+2),'compact shelf stays inside the window');
    await alignedHomeShelves();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-home-next-episodes-compact.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    await homeAppearance.filter('Movies');
    await nextShelf.waitFor({state:'detached'});
    await homeAppearance.filter('Series');
    await nextCard.waitFor();
    await homeAppearance.filter('All titles');
    await homeAppearance.open();
    await nextToggle.uncheck();
    await nextShelf.waitFor({state:'detached'});
    await previousEpisode.waitFor();
    await nextToggle.check();
    await homeAppearance.close();
    await nextCard.waitFor();
    const menuStart=await page.evaluate(()=>window.__stremioFixture.calls.length);
    const nextPrimary=nextCard.locator('button');
    await nextPrimary.press('Shift+F10');
    await cardMenu.getByRole('menuitem',{name:'View title',exact:true}).waitFor();
    assert.equal(await cardMenu.getAttribute('aria-label'),'Actions for Fixture anime series · S1 E2 · Episode two');
    await page.keyboard.press('Escape');
    await cardMenu.waitFor({state:'hidden'});
    await nextPrimary.click({button:'right'});
    await cardMenu.getByRole('menuitem',{name:'View title',exact:true}).waitFor();
    assert.ok(await cardMenu.getByRole('menuitem',{name:'Add to favorites',exact:true}).isEnabled());
    assert.ok(await cardMenu.getByRole('menuitem',{name:'Add to queue',exact:true}).isEnabled());
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-home-next-episode-context-menu.png'),animations:'disabled'});
    await cardMenu.getByRole('menuitem',{name:'View title',exact:true}).click();
    await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="watch-item-details"]'));
    const nextEpisodeButton=item.locator('[data-video-id="tt90002:1:2"]');
    await nextEpisodeButton.waitFor();
    assert.equal(await nextEpisodeButton.getAttribute('aria-current'),'true','title details select the exact next episode');
    assert.equal(await item.getByRole('combobox',{name:'Select season',exact:true}).inputValue(),'1');
    assert.equal(await groups.count(),0,'viewing a title does not open streams');
    assert.equal(await page.evaluate(start=>window.__stremioFixture.calls.slice(start).some(call=>call.kind==='profile-request'&&['begin-stream-options','prepare-media','watch-record','watch-complete'].includes(call.action.kind)),menuStart),false,'opening the menu and title is read-only');
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await nextCard.waitFor();
    await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="watch-next-episode-shelf"] [data-ui="wide-card"] button'));
    const nextMore=nextShelf.getByRole('button',{name:'More actions for Fixture anime series · S1 E2 · Episode two',exact:true});
    await nextMore.press('Enter');
    const nextDropdown=page.locator('[data-ui="watch-next-episode-menu"]');
    await nextDropdown.getByRole('menuitem',{name:'Choose a stream',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await nextDropdown.waitFor({state:'hidden'});
    assert.ok(await nextMore.evaluate(node=>document.activeElement===node),'ellipsis restores keyboard focus after Escape');
    await nextMore.press('Space');
    const menuStreamStart=await page.evaluate(()=>window.__stremioFixture.calls.length);
    await nextDropdown.getByRole('menuitem',{name:'Choose a stream',exact:true}).click();
    // The outlet takes keyboard ownership; the leaving menu cannot keep its
    // modal dismiss layer alive while the new panel already accepts input.
    await page.waitForFunction(()=>!document.querySelector('[data-ui="watch-next-episode-menu"]')&&
      !!document.activeElement?.closest('.tsugi-watch-stream-page'));
    await groups.locator('[data-ui="watch-stream-context"]').filter({hasText:/Season 1 · Episode 2/}).waitFor();
    await groups.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    assert.ok(await page.evaluate(({start,profileId})=>window.__stremioFixture.calls.slice(start).some(call=>call.kind==='profile-request'&&call.profileId===profileId&&call.action.kind==='begin-stream-options'&&call.action.videoId==='tt90002:1:2'),{start:menuStreamStart,profileId:nextSeed.profileId}),'the menu chooses streams for the exact episode in the active profile');
    await page.keyboard.press('Escape');
    await groups.waitFor({state:'detached'});
    await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="watch-item-details"]'));
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await nextCard.waitFor();
    await page.waitForFunction(()=>document.activeElement?.matches('.tsugi-next-episode-more'));
    const clickStart=await page.evaluate(()=>window.__stremioFixture.calls.length);
    await nextPrimary.press('Enter');
    await groups.locator('[data-ui="watch-stream-context"]').filter({hasText:/Season 1 · Episode 2/}).waitFor();
    await groups.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    assert.ok(await page.evaluate(({start,profileId})=>window.__stremioFixture.calls.slice(start).some(call=>call.kind==='profile-request'&&call.profileId===profileId&&call.action.kind==='begin-stream-options'&&call.action.videoId==='tt90002:1:2'),{start:clickStart,profileId:nextSeed.profileId}),'keyboard opens the exact next episode through the ordinary stream selector');
    assert.equal(await groups.getByRole('button',{name:'Resume',exact:true}).count(),0,'unplayed successor starts at zero');
    assert.ok(await page.evaluate(()=>{const f=window.__stremioFixture;const p=f.profiles.find(profile=>profile.profileId===f.active);const old=p.history.find(row=>row.progress.videoId==='tt90002:1:1')?.progress;return old?.positionMs===1080000&&!old.completed&&!p.history.some(row=>row.progress.videoId==='tt90002:1:2');}),'selecting the next episode leaves the prior resume and tracker history untouched');
    await page.keyboard.press('Escape');
    await groups.waitFor({state:'detached'});
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await page.evaluate(({old,profileId})=>{window.__stremioFixture.profiles.find(profile=>profile.profileId===profileId).history=old;},nextSeed);
    console.log('PASS: compact exact next-episode shelf, passive reads, filters, profile-local customization, mouse and keyboard menu actions, and exact title/stream selection.');
    // Hold optional responses rather than asserting an arbitrary wall-clock
    // threshold. Both catalogue reads are warm on this same profile.
    await watchHomeAppearance(watch).refresh();
    await spotlightCard(movieSpotlight,'Spotlight movie three');
    await spotlightCard(seriesSpotlight,'Spotlight series three');
    const feedCalls=await page.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='tmdb-popular').length);
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Continue watching',exact:true}).click();
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Home',exact:true}).click();
    await spotlightCard(movieSpotlight,'Spotlight movie three');
    await spotlightCard(seriesSpotlight,'Spotlight series three');
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='tmdb-popular').length),feedCalls,'returning Home reuses validated profile-local feeds');
    await page.evaluate(()=>{const f=window.__stremioFixture;f.holdTitleIds=['tmdb:movie:90060','tmdb:tv:90062'];f.holdMetadataIds=['tmdb:tv:90062'];f.heldTitleResults=[];f.heldMetadataResults=[];});
    await (await spotlightCard(movieSpotlight,'Spotlight movie three')).click();
    await page.waitForFunction(()=>window.__stremioFixture.heldTitleResults.length===1);
    const fastMoviePlay=item.locator('[data-ui="watch-play-title"]');
    await page.waitForFunction(()=>document.querySelector('[data-ui="watch-play-title"]')?.disabled===false);
    assert.equal(await item.getByText('Slow optional cast',{exact:true}).count(),0);
    assert.ok(await watch.getByRole('button',{name:'Close title',exact:true}).isEnabled(),'optional TMDB details do not disable navigation');
    await fastMoviePlay.click();
    await groups.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='begin-stream-options'&&a.action.videoId==='tt90060'&&a.action.alternatives?.some(r=>r.mediaType==='movie'&&r.videoId==='tmdb:movie:90060'))),'verified movie identity retains its exact alternate route before optional credits');
    await page.keyboard.press('Escape');
    await groups.waitFor({state:'detached'});
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await (await spotlightCard(seriesSpotlight,'Spotlight series three')).click();
    await page.waitForFunction(()=>window.__stremioFixture.heldMetadataResults.length>=1&&window.__stremioFixture.heldTitleResults.length===2);
    const fastEpisode=item.locator('[data-video-id="tt90062:1:1"]');
    await fastEpisode.waitFor();
    assert.ok(await fastEpisode.isEnabled(),'a slow alternate metadata provider cannot hold the first verified episode');
    await fastEpisode.click();
    await groups.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    const fastReviews=await page.evaluate(()=>window.__stremioFixture.streamReviews.map(r=>r.id));
    await page.evaluate(()=>{const f=window.__stremioFixture;f.holdTitleIds=[];f.holdMetadataIds=[];for(const send of f.heldTitleResults.splice(0))send();for(const send of f.heldMetadataResults.splice(0))send();});
    await item.locator('[data-video-id="tt90062:1:1"]').waitFor({state:'attached'});
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.streamReviews.map(r=>r.id)),fastReviews,'passive metadata reads cannot invalidate an open stream selector');
    assert.equal(await item.locator('[data-video-id="tmdb:tv:90062:1:1"]').count(),0,'late alias preserves the visible primary episode ID');
    assert.equal(await item.getByText('Slow optional cast',{exact:true}).count(),0,'late response from a closed movie cannot replace the new title');
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='begin-stream-options'&&a.action.videoId==='tt90062:1:1')));
    await page.keyboard.press('Escape');
    await groups.waitFor({state:'detached'});
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    console.log('PASS: warm TMDB feeds, verified movie playback and exact episode readiness remain independent of held optional metadata and cancelled titles.');
    await watch.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search movies & series',exact:true}).click();
    await board.getByRole('searchbox',{name:'Search across addons',exact:true}).fill('Fixture cinema film');
    const results=board.locator('[data-ui="watch-search-results"]');
    await results.getByRole('button',{name:'Fixture cinema film sequel',exact:true}).waitFor();
    assert.equal(await results.getByRole('button',{name:'Fixture cinema film',exact:true}).count(),1);
    assert.equal(await results.locator('[data-ui="watch-search-result"]').first().getAttribute('aria-label'),'Fixture cinema film');
    assert.equal(await results.getByRole('button',{name:'Fixture alias movie',exact:true}).count(),0);
    await results.locator('[data-ui="watch-top-match"]').waitFor();
    await board.getByRole('searchbox',{name:'Search across addons',exact:true}).fill('family guy');
    const seriesResults=results.locator('[data-search-kind="series"]');
    const movieResults=results.locator('[data-search-kind="movie"]');
    await seriesResults.getByRole('button',{name:'Family Guy',exact:true}).waitFor();
    await movieResults.getByRole('button',{name:'Family Guy Presents: Blue Harvest',exact:true}).waitFor();
    assert.deepEqual(await results.locator('[data-search-kind]').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-search-kind'))),['series','movie']);
    assert.equal(await movieResults.locator('[data-ui="watch-search-result"]').count(),2);
    const longResult=movieResults.getByRole('button',{name:'Family Guy Presents: Something, Something, Something, Dark Side',exact:true});
    const longTitle=longResult.locator('[data-ui="watch-search-result-title"]');
    assert.equal(await longTitle.innerText(),'Family Guy Presents: Something, Something, Something, Dark Side');
    assert.ok(await longTitle.evaluate(node=>node.scrollHeight<=node.clientHeight+1&&node.scrollWidth<=node.clientWidth+1),'related titles are fully readable rather than identical truncated labels');
    assert.equal(await movieResults.getByRole('button',{name:'Family Guy Presents: Blue Harvest',exact:true}).locator('.tsugi-watch-search-result-description').innerText(),'Synthetic movie result.');
    assert.equal(await results.getByRole('button',{name:'Unrelated series',exact:true}).count(),0);
    assert.equal(await results.locator('[data-ui="watch-top-match"] h4').innerText(),'Family Guy');
    const familyResult=seriesResults.getByRole('button',{name:'Family Guy',exact:true});
    await assertArtwork(familyResult);
    const searchMenu=page.getByRole('dialog',{name:'Search titles',exact:true}).locator('[data-ui="watch-card-menu"]');
    await familyResult.click({button:'right'});
    await searchMenu.getByRole('menuitem',{name:'Add to favorites',exact:true}).click();
    await familyResult.click({button:'right'});
    await searchMenu.getByRole('menuitem',{name:'Remove from favorites',exact:true}).click();
    await familyResult.click({button:'right'});
    await searchMenu.waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    await searchMenu.waitFor({state:'hidden'});
    await familyResult.waitFor({state:'visible'});
    assert.equal(await page.getByRole('dialog',{name:'Search titles',exact:true}).evaluate(node=>node.open),true,'Escape closes the card menu but keeps the native search dialog open');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-search-overlay.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    await longResult.scrollIntoViewIfNeeded();
    assert.ok(await longTitle.evaluate(node=>node.scrollHeight<=node.clientHeight+1&&node.scrollWidth<=node.clientWidth+1),'long related title stays readable in the narrow overlay');
    const searchDialog=page.getByRole('dialog',{name:'Search titles',exact:true});
    assert.ok(await searchDialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'only result rows, not the whole search dialog, scroll horizontally');
    await assertCompactWatchSearchCommands(searchDialog);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-search-overlay-narrow.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    await searchDialog.getByRole('button',{name:'Clear search',exact:true}).click();
    const clearedSearch=searchDialog.getByRole('searchbox',{name:'Search across addons',exact:true});
    assert.equal(await clearedSearch.inputValue(),'');
    assert.ok(await clearedSearch.evaluate(node=>node===document.activeElement),'clear returns keyboard focus to the search field');
    assert.equal(await searchDialog.getByRole('button',{name:'Clear search',exact:true}).count(),0);
    console.log('PASS: TMDB title search places the exact series match first and separates related movies below it.');
    await searchDialog.getByRole('button',{name:'Anime',exact:true}).click();
    await clearedSearch.fill('Public anime discovery fixture');
    const globalAnimeResult=results.locator('[data-search-kind="series"]').getByRole('button',{name:'Public anime discovery fixture',exact:true});
    await globalAnimeResult.waitFor();
    await assertArtwork(globalAnimeResult);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-global-anime-filter.png'),animations:'disabled'});
    await searchDialog.getByRole('button',{name:'All titles',exact:true}).click();
    await searchDialog.getByRole('button',{name:'Clear search',exact:true}).click();
    await clearedSearch.fill('Fixture alias movie');
    await results.getByRole('button',{name:'Fixture alias movie',exact:true}).click();
    await item.locator('[data-ui="watch-play-title"]').click();
    await groups.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&['all-stream-options','begin-stream-options'].includes(a.action.kind)&&a.action.videoId==='tmdb:90007'&&a.action.alternatives?.some(route=>route.videoId==='tt90007'&&route.mediaType==='movie'))));
    await page.keyboard.press('Escape');
    await groups.waitFor({state:'detached'});
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await watch.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search movies & series',exact:true}).click();
    await board.getByRole('searchbox',{name:'Search across addons',exact:true}).fill('family guy');
    await seriesResults.getByRole('button',{name:'Family Guy',exact:true}).click();
    await item.getByRole('heading',{name:'Family Guy',exact:true}).waitFor();
    assert.equal(await detailTabs.getByRole('button',{name:'Episodes',exact:true}).getAttribute('aria-pressed'),'true','series still open on Episodes');
    await assertDetailHero('series');
    assert.equal(await groups.count(),0,'ordinary TV detail does not query streams before episode selection');
    await item.locator('.tsugi-watch-title-meta').getByText('1 season',{exact:true}).waitFor();
    await item.locator('[data-video-id="tt90021:1:1"]').click();
    await groups.getByRole('heading',{name:'TV fixture pilot',exact:true}).waitFor();
    await groups.locator('[data-ui="watch-stream-context"]').filter({hasText:/Season 1 · Episode 1/}).waitFor();
    await assertFormatterLayout(false);
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='begin-stream-options'&&a.action.mediaType==='series'&&a.action.videoId==='tt90021:1:1')));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-tv-episode.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    await assertFormatterLayout(true);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-tv-episode-narrow.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    await page.keyboard.press('Escape');
    await groups.waitFor({state:'detached'});
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    console.log('PASS: ordinary TV search opens exact episode stream selector with multiline formatter layout.');
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Anime Hub',exact:true}).click();
    const anime=watch.locator('[data-ui="mal-anime-library"]');
    const animeTopSearch=watch.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search anime',exact:true});
    await animeTopSearch.waitFor();
    assert.equal(await watch.locator('[data-ui="watch-rail-search"] button').count(),1,'Anime uses the shared primary search');
    assert.equal(await animeTopSearch.getAttribute('aria-haspopup'),'dialog');
    await animeTopSearch.click();
    const animeSearchDialog=page.getByRole('dialog',{name:'Search titles',exact:true});
    await animeSearchDialog.getByRole('searchbox',{name:'Search across addons',exact:true}).fill('Fixture anime series');
    await animeSearchDialog.locator('[data-search-kind="series"]').getByRole('button',{name:'Fixture anime series',exact:true}).click();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='browse-catalog'&&a.action.catalogId==='anime'&&a.action.extras.search==='Fixture anime series')));
    await item.locator('[data-rating-source="tmdb"]').filter({hasText:'8.4'}).waitFor();
    await detailTabs.getByRole('button',{name:'Cast & crew',exact:true}).click();
    await item.getByText('Fixture Writer',{exact:true}).waitFor();
    await item.getByText('Lead role',{exact:true}).waitFor();
    await assertArtwork(item.locator('[data-ui="watch-cast-card"]').first());
    await item.locator('[data-ui="watch-detail-cast"]').scrollIntoViewIfNeeded();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-redesign-cast.png'),animations:'disabled'});
    await detailTabs.getByRole('button',{name:'Episodes',exact:true}).click();
    await item.getByText('A fixture tagline',{exact:true}).waitFor();
    await item.locator('.tsugi-watch-title-meta').getByText('2 seasons',{exact:true}).waitFor();
    
    const season=item.getByRole('combobox',{name:'Select season',exact:true});
    const episodeFilter=item.getByRole('combobox',{name:'Filter episodes',exact:true});
    await episodeFilter.waitFor();
    await page.waitForFunction(()=>{const select=document.querySelector('[data-ui="watch-episode-grid"] select[aria-label="Filter episodes"]');return select&&!select.disabled;});
    await episodeFilter.selectOption('watched');
    assert.ok(await item.locator('[data-video-id]').evaluateAll(nodes=>nodes.every(node=>node.querySelector('[data-completed]'))),'watched filter contains only actually completed episodes');
    await episodeFilter.selectOption('all');
    const detailSummary=item.locator('[data-ui="watch-detail-summary"]');
    assert.equal(await detailSummary.locator('progress').count(),1);
    const progressPanel=detailSummary.locator('.tsugi-watch-detail-progress'),factsPanel=detailSummary.locator('.tsugi-watch-title-facts');
    assert.ok(await detailSummary.evaluate(node=>{
      const progress=node.querySelector('.tsugi-watch-detail-progress'),facts=node.querySelector('.tsugi-watch-title-facts');
      if(!progress||!facts)return false;
      const a=getComputedStyle(progress),b=getComputedStyle(facts),parent=getComputedStyle(node);
      return a.backgroundColor!=='rgba(0, 0, 0, 0)'&&b.backgroundColor!=='rgba(0, 0, 0, 0)'&&a.backgroundColor!==b.backgroundColor&&parseFloat(a.paddingLeft)>=14&&parseFloat(b.paddingLeft)>=14&&a.borderLeftWidth==='0px'&&b.borderLeftWidth==='0px'&&parseFloat(parent.rowGap)>=10;
    }),'progress and series information have separate two-tone surfaces without accent borders');
    assert.ok(await item.locator('.tsugi-watch-episode-toolbar').evaluate(node=>node.contains(node.querySelector('h4'))&&node.querySelectorAll('select').length===2&&node.scrollWidth<=node.clientWidth+1),'season and episode filters share the episode heading');
    assert.ok(await item.locator('[data-video-id]').evaluateAll(nodes=>nodes.length>=2&&getComputedStyle(nodes[0]).backgroundColor!==getComputedStyle(nodes[1]).backgroundColor),'episode rows have subtle alternating surfaces');
    assert.ok(await item.locator('[data-video-id]').evaluateAll(nodes=>nodes.every(node=>{const style=getComputedStyle(node);return style.borderRadius==='6px'&&style.borderTopWidth==='0px';})),'episode rows retain their list geometry rather than action capsules');
    assert.equal(await progressPanel.locator('progress').count(),1);
    assert.ok(await factsPanel.getByRole('heading',{name:'Series information',exact:true}).isVisible());
    assert.ok(await factsPanel.evaluate(node=>{
      const probe=document.createElement('span');node.append(probe);
      probe.style.color='var(--tsugi-detail-ink)';const accent=getComputedStyle(probe).color;probe.remove();
      const labels=[...node.querySelectorAll('dt')],values=[...node.querySelectorAll('dd')];
      return labels.length>0&&labels.every(label=>getComputedStyle(label).color===accent)&&values.every(value=>getComputedStyle(value).color!==accent);
    }),'metadata labels use the selected accent while values retain normal foreground');
    await item.locator('[data-ui="watch-detail-hero"]').scrollIntoViewIfNeeded();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-redesign-series-detail.png'),animations:'disabled'});
    await item.locator('[data-ui="watch-episode-grid"]').scrollIntoViewIfNeeded();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-redesign-episodes.png'),animations:'disabled'});
    const episodeIds=await item.locator('[data-video-id]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-video-id')));
    await page.setViewportSize({width:390,height:844});
    await item.locator('[data-ui="watch-episode-grid"]').scrollIntoViewIfNeeded();
    assert.ok(await item.locator('[data-video-id]').evaluateAll(nodes=>nodes.length>=2&&nodes.every(node=>{
      const copy=node.querySelector('.tsugi-watch-episode-copy'),art=node.querySelector('.tsugi-watch-episode-art'),action=node.querySelector('.tsugi-watch-episode-action');
      if(!copy||!art||!action)return false;
      const c=copy.getBoundingClientRect(),a=art.getBoundingClientRect(),b=action.getBoundingClientRect(),r=node.getBoundingClientRect();
      return getComputedStyle(node).display==='grid'&&getComputedStyle(node).borderRadius==='6px'&&c.width>r.width/2&&c.left>=a.right-1&&b.top>=c.bottom-1&&node.scrollWidth<=node.clientWidth+1&&copy.scrollWidth<=copy.clientWidth+1&&node.querySelectorAll('button,a,input').length===0;
    })),'narrow episode rows keep full-width title space, inline artwork, and a single actionable button');
    assert.deepEqual(await item.locator('[data-video-id]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-video-id'))),episodeIds,'viewport changes preserve exact episode identity and selection');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-redesign-episodes-narrow.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    assert.ok(await season.evaluate(el=>{const s=getComputedStyle(el);return ['base-select','none'].includes(s.appearance)&&s.backgroundImage.startsWith('radial-gradient')&&s.backgroundPositionX==='calc(100% - 13px)';}),'season selector uses the inset dot without changing the native select');
    await season.focus();
    assert.equal(await season.evaluate(el=>el===document.activeElement),true,'season selector remains keyboard focusable');
    await season.selectOption('0');
    await item.locator('[data-video-id="tt90002:0:1"]').waitFor();
    assert.equal(await item.locator('[data-video-id="tt90002:1:2"]').count(),0);
    await season.selectOption('2');
    await item.locator('[data-video-id="tt90002:2:1"]').waitFor();
    await season.selectOption('other');
    await item.locator('[data-video-id="tt90002:extra"]').waitFor();
    await season.selectOption('1');
    await item.getByText('Episode overview from the provider.',{exact:true}).waitFor();
    assert.equal(await item.locator('.tsugi-watch-episode-art').count(),2);
    const episode=item.locator('[data-video-id="tt90002:1:2"]');
    await episode.getByText('A synopsis supplied by TMDB.',{exact:true}).waitFor();
    await assertArtwork(episode);
    assert.equal(await anime.isVisible(),false,'title details replace the Anime Hub rather than stacking above it');
    await assertDetailHero('anime-series');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-episode-list.png'),animations:'disabled'});
    await episode.click();
    await groups.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    await groups.locator('[data-ui="watch-stream-context"]').filter({hasText:/Season 1 · Episode 2/}).waitFor();
    await assertFormatterLayout(false);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-anime-series.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    await assertFormatterLayout(true);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-anime-series-narrow.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    await page.keyboard.press('Escape');
    await groups.waitFor({state:'detached'});
    await item.locator('details.tsugi-watch-provider-details summary').click();
    const metadataButton=item.getByRole('button',{name:/Details.*Metadata only/});
    await page.evaluate(()=>{window.__stremioFixture.failMetadata=true;});
    await metadataButton.click();
    await page.waitForFunction(()=>!document.querySelector('[data-ui="watch-item-details"] select')?.disabled);
    assert.equal(await episode.getAttribute('aria-current'),'true');
    await page.evaluate(()=>{window.__stremioFixture.failMetadata=false;window.__stremioFixture.emptyMetadata=true;});
    await metadataButton.click();
    await page.waitForFunction(()=>!document.querySelector('[data-ui="watch-item-details"] select')?.disabled);
    assert.equal(await episode.getAttribute('aria-current'),'true');
    assert.equal(await item.locator('[data-video-id]').count(),2);
    await page.evaluate(()=>{const f=window.__stremioFixture;f.emptyMetadata=false;f.holdStreamCompletion=true;f.preparedWhilePending=null;});
    await episode.click();
    await page.getByRole('status').filter({hasText:'1 providers still loading'}).waitFor();
    await groups.locator('[data-ui="watch-stream-context"]').filter({hasText:/Season 1 · Episode 2/}).waitFor();
    assert.equal(await groups.locator('[data-stream-source="104"]').count(),0);
    // Keep the slow provider held while several identical snapshots arrive.
    // The completed provider stays available and retains its exact review.
    const partialPolls=await page.evaluate(()=>window.__stremioFixture.calls.filter(call=>call.action?.kind==='poll-stream-options').length);
    const partialReviews=await page.evaluate(()=>window.__stremioFixture.streamReviews.map(review=>review.id));
    await page.waitForFunction(n=>window.__stremioFixture.calls.filter(call=>call.action?.kind==='poll-stream-options').length>=n+3,partialPolls);
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.streamReviews.map(review=>review.id)),partialReviews);
    assert.equal(await groups.locator('[data-stream-source="104"]').count(),0);
    assert.ok(await groups.locator('[data-stream-source="102"]').getByRole('button',{name:'Play',exact:true}).first().isEnabled());
    await groups.locator('[data-stream-source="102"]').getByRole('button',{name:'Play',exact:true}).first().click();
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.preparedWhilePending),{videoId:'tt90002:1:2',sourceId:102,pendingSourceIds:[104]});
    await page.evaluate(()=>{window.__stremioFixture.holdStreamCompletion=false;});
    console.log('PASS: exact episode selected while a second provider remains pending.');
    await player.hover();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&['all-stream-options','begin-stream-options'].includes(a.action.kind)&&a.action.videoId==='tt90002:1:2')));
    assert.equal(await page.evaluate(()=>window.__stremioFixture.profiles[0].malAnime?.length??0),0);
    await player.hover();
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await player.waitFor({state:'detached'});
    await detailTabs.getByRole('button',{name:'More like this',exact:true}).click();
    const related=item.locator('[data-ui="watch-related-titles"]');
    await related.waitFor();
    assert.equal(await related.locator('[data-ui="poster-card"]').count(),1,'related shelf excludes self, duplicate and malformed/wrong-kind entries');
    const relatedCard=related.getByRole('button',{name:'Related fixture series',exact:true});
    await relatedCard.scrollIntoViewIfNeeded();
    // Lazy artwork can remain a decoded canvas after the shared worker has
    // painted it. Assert visible pixels, not its eventual HTML element type.
    await assertArtwork(relatedCard).catch(async error=>{
      const details=await relatedCard.evaluate(node=>[...node.querySelectorAll('img,canvas,[data-ui="artwork-fallback"]')].map(el=>{
        const style=getComputedStyle(el),rect=el.getBoundingClientRect();
        return {tag:el.tagName,kind:el.getAttribute('data-ui'),width:rect.width,height:rect.height,opacity:style.opacity,visibility:style.visibility};
      }));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-related-artwork-failure.png'),animations:'disabled'});
      throw new Error('Related title artwork was not visibly rendered: '+JSON.stringify(details),{cause:error});
    });
    await relatedCard.locator('[data-rating-provider="tmdb"]').filter({hasText:'7.7'}).waitFor();
    await relatedCard.locator('[data-rating-provider="tmdb"] svg').waitFor();
    assert.equal(await item.locator('[data-ui="watch-episode-grid"]').isVisible(),false,'recommendation tab hides the episode list');
    assert.equal(await item.locator('[data-ui="watch-detail-cast"]').isVisible(),false,'recommendation tab hides cast');
    assert.equal(await detailTabs.getByRole('button',{name:'More like this',exact:true}).getAttribute('aria-pressed'),'true');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-related-titles.png'),animations:'disabled'});
    const streamCallsBeforeRelated=await page.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&['begin-stream-options','all-stream-options'].includes(a.action.kind)).length);
    await relatedCard.click();
    await item.getByRole('heading',{name:'Related fixture series',exact:true}).waitFor();
    await item.locator('[data-video-id="tt90025:1:1"]').waitFor();
    assert.equal(await related.count(),0,'stale recommendations do not survive title changes');
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&['begin-stream-options','all-stream-options'].includes(a.action.kind)).length),streamCallsBeforeRelated,'opening a related title does not request streams before playback selection');
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await anime.waitFor({state:'visible'});
    console.log('PASS: related TMDB titles use real artwork, explicit IMDb aliases, exact episodes and the normal browsing return path.');
    console.log('PASS: imported standalone Watch profile loads ordered shelves, isolates failures, resolves metadata and streams across addons, and plays an exact anime episode without MAL or a media server.');
    await watch.getByRole('button',{name:'Switch profile',exact:true}).click();
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Stream only 1 addons',exact:true}).click();
    await watch.locator('[data-ui="watch-hub-picker"] [data-watch-destination="standalone"]').click();
    await watch.locator('[data-ui="watch-hub-picker"]').getByRole('button',{name:'Continue',exact:true}).click();
    const legacyResume=board.locator('[data-ui="watch-continue-shelf"] [data-ui="wide-card"]').filter({hasText:'Legacy artwork fixture'});
    await legacyResume.waitFor();
    await assertArtwork(legacyResume);
    assert.equal(await board.getByText('Saved fallback fixture',{exact:true}).count(),0,'resume artwork remains profile-local');
    // A profile without a preference must not enter the Cinemeta fallback.
    await spotlightCard(movieSpotlight,'Fixture franchise sequel');
    assert.equal(await board.locator('[data-home-catalogue]').count(),0);
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.some(c=>c.kind==='profile-request'&&c.profileId===2&&c.action.kind==='browse-catalog')),false);
    async function enableCatalogues(){
      assert.equal(await tools.getByRole('button',{name:'Motion',exact:true}).count(),0,'no production Motion entry');
    await tools.getByRole('button',{name:'Appearance',exact:true}).click();
      const toggle=appearance.getByRole('switch',{name:'Show Stremio catalogues'});
      assert.equal(await toggle.getAttribute('aria-checked'),'false');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-checked'),'true');
      await appearance.getByRole('button',{name:'Close settings'}).click();
    }
    await enableCatalogues();
    await board.getByRole('button',{name:'Public movie fixture',exact:true}).click();
    await item.locator('[data-ui="watch-play-title"]').click();
    await groups.getByRole('heading',{name:'Independent stream',exact:true}).waitFor();
    await groups.getByRole('button',{name:'Play',exact:true}).first().click();
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    await player.hover();
    await player.hover();
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await player.waitFor({state:'detached'});
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Anime Hub',exact:true}).click();
    await watch.locator('[data-ui="anime-public-discovery"]').getByRole('button',{name:'Public anime discovery fixture',exact:true}).first().click();
    await item.locator('[data-video-id="kitsu:90004:1"]').click();
    await groups.getByRole('button',{name:'Play',exact:true}).first().click();
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&['all-stream-options','begin-stream-options'].includes(a.action.kind)&&a.action.videoId==='kitsu:90004:1')));
    const beforeNext=await page.evaluate(()=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='stremio-consume-grant').length);
    await page.evaluate(()=>{window.__stremioFixture.emitPlayer({type:'player-state',positionMs:119000,durationMs:120000});window.__stremioFixture.emitPlayer({type:'player-ended',reason:'eof',error:null});});
    await page.waitForFunction(n=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='stremio-consume-grant').length===n+1,beforeNext);
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&['all-stream-options','begin-stream-options'].includes(a.action.kind)&&a.action.videoId==='kitsu:90004:2')));
    const loggedAnime=await page.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='watch-record'&&a.action.progress.videoId==='kitsu:90004:1'&&a.action.progress.completed).at(-1)?.action);
    assert.ok(loggedAnime,'Anime Hub completion sends an actual watch-record action');
    assert.equal(loggedAnime.progress.itemId,'kitsu:90004','local entry identity is unchanged');
    assert.deepEqual(loggedAnime.refractHint,{externalId:'tt90004',season:2,episode:13},'Harbor-style resolved external mapping reaches the native tracker');
    await player.hover();
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await player.waitFor({state:'detached'});
    await item.locator('[data-video-id="kitsu:90004:2"][aria-current="true"]').waitFor();
    assert.equal(await groups.count(),0);
    console.log('PASS: public MAL discovery maps to verified Kitsu metadata and advances to the exact next episode using a stream-only addon profile.');
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await watch.locator('[data-ui="anime-public-discovery"]').getByRole('button',{name:'Public anime film fixture',exact:true}).first().click();
    await item.getByRole('heading',{name:'Public anime film fixture',exact:true}).waitFor();
    assert.equal(await groups.count(),0,'anime movie details do not request streams before Play');
    await assertDetailHero('anime-film');
    await item.locator('[data-ui="watch-play-title"]').click();
    await groups.getByRole('heading',{name:'Public anime film fixture',exact:true}).waitFor();
    await groups.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    assert.equal(await groups.locator('[data-ui="watch-stream-context"]').count(),0,'anime film uses movie presentation');
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='begin-stream-options'&&a.action.mediaType==='movie'&&a.action.videoId==='kitsu:90005')));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-anime-film.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.getByRole('dialog',{name:'Choose your stream',exact:true}).evaluate(node=>node.scrollWidth<=node.clientWidth+1),'anime film selector fits narrow viewport');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-anime-film-narrow.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    await groups.getByRole('button',{name:'Play',exact:true}).first().click();
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    await player.hover();
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await player.waitFor({state:'detached'});
    console.log('PASS: public anime movie resolves the verified movie identity, opens its stream selector and consumes a native playback grant.');
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Settings',exact:true}).click();
    const config=watch.locator('[data-ui="watch-settings-navigation"]');
    const addonRows=watch.locator('[data-stremio-source-id]');
    await addonRows.first().waitFor({state:'visible'});
    assert.ok(await addonRows.evaluateAll(nodes=>nodes.length>0&&nodes.every(node=>{const s=getComputedStyle(node);return ['transparent','rgba(0, 0, 0, 0)'].includes(s.backgroundColor)&&s.backgroundImage==='none'&&s.boxShadow==='none'&&parseFloat(s.borderTopWidth)===0&&parseFloat(s.borderBottomWidth)===0;})),'installed addon rows are flat rather than striped rectangles');
    const refresh=watch.getByRole('button',{name:'Refresh installed addons',exact:true});
    const addonBounds=await addonRows.first().boundingBox();
    const refreshBounds=await refresh.boundingBox();
    assert.ok(addonBounds&&refreshBounds&&refreshBounds.width<addonBounds.width,'refresh remains a compact action');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-addon-settings-flat.png'),animations:'disabled'});
    await config.getByRole('button',{name:'Profile settings',exact:true}).click();
    const management=watch.locator('[data-ui="stremio-profile-management"]');
    await management.waitFor({state:'visible'});
    const managementBounds=await management.boundingBox();
    const activeProfileField=management.getByRole('combobox',{name:'Active addon profile',exact:true});
    await activeProfileField.waitFor({state:'visible'});
    const profileCue=await activeProfileField.evaluate(el=>{
      const s=getComputedStyle(el);
      return {native:el instanceof HTMLSelectElement,appearance:s.appearance,
        dots:(s.backgroundImage.match(/radial-gradient/g)??[]).length,x:s.backgroundPositionX};
    });
    assert.ok(profileCue.native&&['base-select','none'].includes(profileCue.appearance)&&profileCue.dots===3
      &&profileCue.x==='calc(100% - 12px), calc(100% - 17px), calc(100% - 22px), 50%',
    'active profile keeps its native select and the shared three-dot cue: '+JSON.stringify(profileCue));
    await activeProfileField.focus();
    assert.equal(await activeProfileField.evaluate(el=>el===document.activeElement),true,'active profile remains keyboard focusable');
    const activeField=await activeProfileField.boundingBox();
    const nameField=await management.getByLabel('Profile name',{exact:true}).boundingBox();
    assert.ok(managementBounds&&managementBounds.width<=705&&activeField&&nameField&&nameField.y-activeField.y-activeField.height>=16,'profile form is bounded and fields are vertically separated');
    const picture=management.locator('[data-ui="watch-profile-picture"]');
    const pictureInput=picture.getByLabel('Choose profile picture',{exact:true});
    const avatarData=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=320;canvas.height=200;const c=canvas.getContext('2d');c.fillStyle='#7360a8';c.fillRect(0,0,320,200);return canvas.toDataURL('image/png').split(',')[1];});
    await pictureInput.setInputFiles({name:'profile.png',mimeType:'image/png',buffer:Buffer.from(avatarData,'base64')});
    await picture.getByText('Profile picture saved.',{exact:true}).waitFor();
    const avatarProfile=await activeProfileField.inputValue();
    const avatarKey='tsugi-watch-profile-avatar-v1:'+avatarProfile;
    const savedAvatar=await page.evaluate(key=>localStorage.getItem(key),avatarKey);
    assert.match(savedAvatar,/^data:image\/(webp|png);base64,/);
    assert.equal(await page.evaluate(active=>Object.keys(localStorage).filter(key=>key.startsWith('tsugi-watch-profile-avatar-v1:')&&key!=='tsugi-watch-profile-avatar-v1:'+active).length,avatarProfile),0,'profile image is scoped by stable ID');
    await watch.locator('[data-ui="watch-profile-badge"] [data-ui="watch-avatar-image"]').waitFor();
    assert.equal(await picture.locator('[data-ui="watch-avatar-image"]').evaluate(async img=>{await img.decode();return img.naturalWidth===256&&img.naturalHeight===256;}),true);
    await pictureInput.setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
    await picture.getByRole('alert').waitFor();
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),avatarKey),savedAvatar,'invalid replacement preserves saved picture');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-profile-settings-spaced.png'),animations:'disabled'});
    await picture.getByRole('button',{name:'Remove profile picture',exact:true}).click();
    await picture.getByText('Profile picture removed.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),avatarKey),null);
    await config.getByRole('button',{name:'Playback',exact:true}).click();
    const playbackSettings=watch.locator('[data-ui="watch-playback-settings"]');
    await playbackSettings.locator('[data-ui="settings-panel"][data-name="playback"]').waitFor({state:'visible'});
    assert.equal(await playbackSettings.locator('[data-ui="settings-tab"],[data-ui="settings-index"]').count(),0,'Watch settings have one navigator rather than nested settings tabs');
    assert.ok(await playbackSettings.locator('[data-ui="settings-card"]:visible').evaluateAll(nodes=>nodes.length>0&&nodes.every(node=>{const s=getComputedStyle(node);return s.backgroundImage.includes('gradient')&&s.borderTopWidth==='1px'&&parseFloat(s.borderTopLeftRadius)>=12;})),'Watch groups use the rimmed Player Settings material');
    assert.ok(await playbackSettings.locator('[data-ui="settings-card-body"],[data-ui="settings-card-item"],[data-ui="settings-header-icon"]').evaluateAll(nodes=>nodes.length>=3&&nodes.every(node=>{const s=getComputedStyle(node);return ['transparent','rgba(0, 0, 0, 0)'].includes(s.backgroundColor)&&s.backgroundImage==='none'&&s.boxShadow==='none'&&parseFloat(s.borderTopWidth)===0&&parseFloat(s.borderBottomWidth)===0;})),'Watch rows and icons stay flat inside their group');
    assert.ok(await playbackSettings.locator('[data-ui="settings-content"]').evaluate(node=>{
      const search=node.querySelector('[data-ui="settings-search"]'),header=node.querySelector('[data-ui="settings-header"]');
      const frame=search?.closest('[data-tsugi-search="compact"]'),icon=frame?.querySelector('svg');
      if(!search||!frame||!icon||!header)return false;
      const a=node.getBoundingClientRect(),b=header.getBoundingClientRect(),c=frame.getBoundingClientRect();
      const magnifier=icon.getBoundingClientRect(),field=search.getBoundingClientRect();
      return c.left>=a.left-1&&c.right<=a.right+1&&c.bottom<=b.top&&node.scrollWidth<=node.clientWidth+1
        && magnifier.left>=c.left&&field.left-magnifier.right>=6&&field.right<c.right&&field.width>0;
    }),'search is readable and separate from the direct section heading');
    for(const [label,id] of [['Player','player'],['Audio','audio'],['Subtitles','subtitles'],['Theme','theme'],['Playback','playback']]){
      await config.getByRole('button',{name:label,exact:true}).click();
      await playbackSettings.locator('[data-ui="settings-panel"][data-name="'+id+'"]').waitFor({state:'visible'});
      if(id==='theme'){
        const settingsEdges=await playbackSettings.evaluate(root=>{
          const left=selector=>root.querySelector(selector)?.getBoundingClientRect().left;
          const shell=root.closest('[data-page="direct-watch"]');
          return {
            content:left('[data-ui="settings-content"]'),
            action:left('[data-ui="settings-donate"]'),
            header:shell?.querySelector('.tsugi-watch-workspace-banner .tsugi-watch-heading-copy h3')?.getBoundingClientRect().left,
          };
        });
        assert.ok(Number.isFinite(settingsEdges.content)&&Number.isFinite(settingsEdges.action)&&Number.isFinite(settingsEdges.header)
          && Math.abs(settingsEdges.content-settingsEdges.action)<.5
          && Math.abs(settingsEdges.content-settingsEdges.header)<.5,'Watch settings title and Donate action align to the content edge');
        const appearance=playbackSettings.locator('.tsugi-global-appearance');
        const alignment=await appearance.evaluate(node=>[...node.querySelectorAll(':scope > h3')].map(h=>{
          const a=h.getBoundingClientRect(),b=h.querySelector('svg').getBoundingClientRect();
          return {display:getComputedStyle(h).display,center:Math.abs(a.top+a.height/2-b.top-b.height/2)};
        }));
        assert.ok(alignment.length===2&&alignment.every(h=>h.display==='flex'&&h.center<=1),'Watch Appearance and Accent icons share heading baselines');
        await page.evaluate(()=>{window.__tsugiSavedWindowOpen=window.open;window.open=(...args)=>{window.__tsugiDonateTarget=args[0];return null;};});
        try {
          await playbackSettings.locator('[data-ui="settings-donate"]').click();
          assert.equal(await page.evaluate(()=>window.__tsugiDonateTarget),'https://paypal.com/paypalme/giiinyu');
        } finally {await page.evaluate(()=>{window.open=window.__tsugiSavedWindowOpen;delete window.__tsugiSavedWindowOpen;delete window.__tsugiDonateTarget;});}
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-theme-shared-alignment.png'),animations:'disabled'});
      }
    }
    const settingsSearch=playbackSettings.getByRole('searchbox',{name:'Search settings',exact:true});
    await settingsSearch.fill('Auto-play the first version');
    await playbackSettings.locator('[data-ui="settings-results"]').getByRole('switch',{name:'Auto-play the first version',exact:true}).waitFor();
    await settingsSearch.fill('');
    await playbackSettings.locator('[data-ui="settings-panel"][data-name="playback"]').waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-playback-settings-flat.png'),animations:'disabled'});
    const autoPlay=watch.getByRole('switch',{name:'Auto-play the first version',exact:true});
    assert.equal(await autoPlay.getAttribute('aria-checked'),'false');
    await autoPlay.click();
    assert.equal(await autoPlay.getAttribute('aria-checked'),'true');
    // An explicit device choice is retained across the settings and hub boundaries.
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-watch-first-version-mode'))),'on');
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Home',exact:true}).click();
    await board.getByRole('button',{name:'Public movie fixture',exact:true}).click();
    await item.locator('[data-ui="watch-play-title"]').click();
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    await player.hover();
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='prepare-media').at(-1).action.optionIndex),0);
    await player.hover();
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await player.waitFor({state:'detached'});
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Settings',exact:true}).click();
    await config.getByRole('button',{name:'Playback',exact:true}).click();
    assert.equal(await autoPlay.getAttribute('aria-checked'),'true');
    await autoPlay.click();
    assert.equal(await autoPlay.getAttribute('aria-checked'),'false');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-watch-first-version-mode'))),'off');
    await config.getByRole('button',{name:'Stremio import',exact:true}).click();
    async function importAccount(provider){
      const account=watch.locator('[data-ui="stremio-account-import"]');
      await account.getByLabel('Account email',{exact:true}).fill('fixture@example.org');
      await account.getByLabel('Account password',{exact:true}).fill('synthetic-password');
      await account.getByRole('button',{name:'Log in',exact:true}).click();
      const candidates=account.locator('[data-import-phase="candidates"]');
      await candidates.waitFor();
      if(provider==='nuvio')assert.equal(await account.locator('[data-import-phase="profiles"]').count(),0,'sole accessible Nuvio profile opens its addons automatically');
      await candidates.getByRole('button',{name:'Select available addons',exact:true}).click();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-import-'+provider+'.png'),animations:'disabled'});
      await candidates.getByRole('button',{name:'Import selected addons',exact:true}).click();
      await watch.locator('[data-watch-pane="home"]').waitFor();
      assert.equal(await watch.locator('[data-ui="watch-settings-navigation"]').count(),0);
    }
    await watch.getByRole('heading',{name:'Connect Stremio',exact:true}).waitFor();
    await importAccount('stremio');
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Settings',exact:true}).click();
    await config.getByRole('button',{name:'Artwork',exact:true}).click();
    await watch.locator('[data-ui="watch-poster-settings"]').getByText('Using original catalogue artwork.',{exact:true}).waitFor();
    await config.getByRole('button',{name:'Nuvio import',exact:true}).click();
    await watch.getByRole('heading',{name:'Connect Nuvio',exact:true}).waitFor();
    assert.ok(await config.locator('[data-provider-mark="nuvio"] img').evaluate(async img=>{await img.decode();return img.loading==='eager'&&img.naturalWidth>0&&getComputedStyle(img).filter==='none';}),'bundled upstream Nuvio artwork is eager and decodes without artwork blur');
    await importAccount('nuvio');
    await watch.getByRole('button',{name:'Switch profile',exact:true}).click();
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Browse only 0 addons',exact:true}).click();
    const destinations=watch.locator('[data-ui="watch-hub-picker"]');
    await destinations.waitFor();
    assert.equal(await destinations.locator('[data-watch-destination]').count(),3);
    assert.ok(await destinations.locator('[data-watch-destination="standalone"]').isEnabled());
    assert.ok(await destinations.locator('[data-watch-destination="anime"]').isEnabled());
    await destinations.locator('[data-watch-destination="standalone"]').click();
    await destinations.getByRole('button',{name:'Continue',exact:true}).click();
    await spotlightCard(movieSpotlight,'Fixture franchise sequel');
    assert.equal(await board.locator('[data-home-catalogue]').count(),0,'catalogue opt-in is profile-local');
    await enableCatalogues();
    await watch.getByRole('button',{name:'Public movie fixture',exact:true}).waitFor();
    await spotlightCard(seriesSpotlight,'Related fixture series');
    assert.ok(await page.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===window.__stremioFixture.active)?.sources.length===0),'TMDB Home discovery works with no installed addons');
    await (await spotlightCard(movieSpotlight,'Fixture franchise sequel')).click();
    await item.getByRole('heading',{name:'Fixture franchise sequel',exact:true}).waitFor();
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await page.evaluate(()=>{window.__stremioFixture.tmdbPopularUnavailable=true;});
    await watchHomeAppearance(watch).refresh();
    await movieSpotlight.getByText('Discovery unavailable.',{exact:true}).waitFor();
    await watch.getByRole('button',{name:'Public movie fixture',exact:true}).waitFor();
    await page.evaluate(()=>{window.__stremioFixture.tmdbPopularUnavailable=false;});
    await movieSpotlight.getByRole('button',{name:'Retry',exact:true}).click();
    await spotlightCard(movieSpotlight,'Fixture franchise sequel');
    console.log('PASS: TMDB discovery works without installed addons and falls back independently on provider failure.');
    await watch.getByRole('button',{name:'Streaming hubs',exact:true}).click();
    await destinations.locator('[data-watch-destination="anime"]').dblclick();
    await destinations.waitFor({state:'hidden'});
    const publicAnime=watch.locator('[data-ui="anime-public-discovery"]');
    const publicPoster=publicAnime.locator('[data-ui="anime-schedule-preview"]').getByRole('button',{name:'Public anime discovery fixture',exact:true}).first();
    await publicAnime.locator('[data-ui="anime-ranked"]').waitFor();
    assert.equal(await publicAnime.locator('.tsugi-anime-rank-card').count(),5,'ranked cards reflect actual provider popularity order');
    assert.equal(await publicAnime.locator('.tsugi-anime-front-middle [data-ui="anime-continue"]').count(),1);
    assert.ok(await publicAnime.locator('.tsugi-anime-front-middle').evaluate(node=>{
      const airing=node.querySelector('.tsugi-anime-air-zone'),resume=node.querySelector('[data-ui="anime-continue"]');
      if(!airing||!resume)return false;
      const a=airing.getBoundingClientRect(),r=resume.getBoundingClientRect();
      return node.firstElementChild===airing&&getComputedStyle(node).gridTemplateColumns.split(' ').length===2&&a.right<=r.left&&Math.abs(a.top-r.top)<=2;
    }),'Schedule preview occupies the left column and Continue watching the right column in visual and DOM order');
    await publicPoster.waitFor();
    await publicPoster.scrollIntoViewIfNeeded();
    await assertArtwork(publicPoster);
    await publicPoster.click({button:'right'});
    const animeMenu=page.locator('[data-ui="watch-card-menu"]');
    await animeMenu.getByRole('menuitem',{name:'Add to queue',exact:true}).click();
    await publicPoster.click({button:'right'});
    await animeMenu.getByRole('menuitem',{name:'Remove from queue',exact:true}).click();
    assert.ok(missingDiscoveryArtRequests>0&&discoveryArtRequests>0,'Tenrai failed large poster falls back to the same title’s valid MAL poster');
    await publicAnime.locator('[data-ui="poster-card-title"]').first().waitFor();
    const animeFonts=await watch.locator('.tsugi-anime-hub').locator('.tsugi-anime-heading,[data-ui="media-row-title"],[data-ui="poster-card-title"]').evaluateAll(nodes=>nodes.map(el=>({display:el.matches('.tsugi-anime-heading'),family:getComputedStyle(el).fontFamily,weight:Number(getComputedStyle(el).fontWeight)})));
    assert.ok(animeFonts.length>=3);
    assert.ok(animeFonts.every(font=>font.family.startsWith(font.display?'Outfit':'Onest')&&font.weight>=600&&font.weight<=750),'Anime Hub uses the shared display and interface type roles: '+JSON.stringify(animeFonts));
    const featuredHero=watch.locator('.tsugi-anime-hero[data-feature-id="mal:90004"]');
    await featuredHero.waitFor();
    await publicPoster.locator('[data-ui="poster-card-badge"]').filter({hasText:'MAL 8.6'}).waitFor();
    await publicPoster.locator('[data-ui="anime-airing-status"]').filter({hasText:'Scheduled'}).waitFor();
    assert.equal(await publicPoster.getAttribute('aria-description'),'Scheduled broadcast');
    await publicPoster.locator('[data-rating-provider="mal"] svg').waitFor();
    const airingStatusFits=async list=>list.evaluate(node=>Array.from(node.querySelectorAll('.tsugi-anime-air-row')).every(row=>{
      const tag=row.querySelector('[data-ui="anime-airing-status"]'),copy=row.querySelector('.tsugi-anime-row-copy'),score=row.querySelector('.tsugi-anime-row-score');
      if(!tag||!copy)return false;
      const t=tag.getBoundingClientRect(),c=copy.getBoundingClientRect(),r=row.getBoundingClientRect(),s=score?.getBoundingClientRect();
      return t.width>0&&t.height>0&&c.right<=t.left+1&&t.right<=r.right+1&&(!s||!s.width||t.right<=s.left+1);
    }));
    assert.ok(await airingStatusFits(publicAnime.locator('[data-ui="anime-schedule-preview"]')),'confirmed airing status is aligned before the MAL score');
    const heroGeometry=await featuredHero.evaluate(hero=>{
      const r=hero.getBoundingClientRect(),style=getComputedStyle(hero),root=hero.closest('.tsugi-direct-watch'),rail=root.querySelector('.tsugi-watch-shared-rail'),bounds=root.getBoundingClientRect();
      return {left:r.left,right:r.right,innerLeft:r.left+parseFloat(style.paddingLeft),innerRight:r.right-parseFloat(style.paddingRight),railRight:rail.getBoundingClientRect().right,viewportRight:bounds.left+root.clientLeft+root.clientWidth,scrollLeft:root.scrollLeft,scrollWidth:root.scrollWidth,clientWidth:root.clientWidth};
    });
    const posterRails=await watch.locator('[data-ui="media-row"][data-shape="poster"][data-contained]').evaluateAll(rows=>rows.filter(row=>row.getBoundingClientRect().width>0).map(row=>({left:row.getBoundingClientRect().left,right:row.getBoundingClientRect().right})));
    assert.ok(Math.abs(heroGeometry.scrollLeft)<=1&&heroGeometry.scrollWidth<=heroGeometry.clientWidth+2,'Anime workspace itself must not scroll sideways: '+JSON.stringify(heroGeometry));
    assert.ok(Math.abs(heroGeometry.left-heroGeometry.railRight)<=3&&Math.abs(heroGeometry.right-heroGeometry.viewportRight)<=3,'Anime featured art reaches both workspace edges: '+JSON.stringify(heroGeometry));
    assert.ok(posterRails.length>0&&posterRails.every(row=>Math.abs(row.left-heroGeometry.innerLeft)<=2&&Math.abs(row.right-heroGeometry.innerRight)<=2),'Anime poster rails align with the inner content gutters: '+JSON.stringify({heroGeometry,posterRails}));
    await page.waitForFunction(()=>{const hero=document.querySelector('.tsugi-anime-hero[data-feature-id="mal:90004"]');const a=hero?.querySelector('img.tsugi-anime-title-art'),b=hero?.querySelector('.tsugi-anime-feature-poster img');return a?.complete&&b?.complete&&a.naturalWidth>0&&b.naturalWidth>0&&a.currentSrc===b.currentSrc;});
    assert.equal(await featuredHero.locator('[data-ui="landscape-artwork-controls"]').count(),0,'a title never shares a decorative rotating background');
    assert.equal(await featuredHero.locator('.tsugi-anime-hero-controls').count(),0,'one featured title needs no 1/1 carousel controls');
    assert.equal(await featuredHero.getByRole('group',{name:'Featured titles',exact:true}).count(),0,'a single title does not expose a carousel group to assistive technology');
    const blurTrigger=featuredHero.getByRole('button',{name:'Background blur',exact:true});
    const blurPopover=page.getByRole('dialog',{name:'Background blur',exact:true});
    const blurSlider=blurPopover.getByRole('slider',{name:'Background blur',exact:true});
    assert.equal(await blurSlider.count(),0,'no inline blur slider in the featured hero');
    await blurTrigger.click();
    await blurSlider.waitFor();
    await blurSlider.press('End');
    assert.match(await featuredHero.locator('.tsugi-anime-title-art').evaluate(el=>getComputedStyle(el).filter),/blur\(20px\)/,'the restored slider adjusts the single title backdrop');
    await blurPopover.getByRole('button',{name:'Auto background blur',exact:true}).click();
    await blurSlider.press('Escape');
    await blurPopover.waitFor({state:'hidden'});
    assert.match(await featuredHero.locator('.tsugi-anime-title-art').evaluate(el=>getComputedStyle(el).filter),/blur\(12px\)/);
    assert.equal(await watch.locator('[data-ui="watch-catalogue-board"][data-search-only] .tsugi-watch-shelf').count(),0,'Anime uses public shelves without a duplicate addon browsing board');
    assert.equal(await watch.getByText('No matching catalogues',{exact:true}).count(),0);
    await watch.evaluate(node=>node.scrollTo({top:0,left:0,behavior:'instant'}));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-anime-populated.png'),animations:'disabled'});
    const animeSections=watch.getByRole('navigation',{name:'Anime Hub sections',exact:true});
    const primaryAnimeNav=animeSections.locator('.tsugi-anime-nav-tabs');
    await assertAnimeMoreMenu(animeSections);
    assert.equal(await publicAnime.getByRole('heading',{name:'Airing now',exact:true}).count(),0);
    const japanDay=new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'Asia/Tokyo'}).format(new Date()).toLowerCase();
    const broadcastLabel=day=>day[0].toUpperCase()+day.slice(1)+'s · 23:00 · Asia/Tokyo';
    const previewRows=publicAnime.locator('[data-ui="anime-schedule-preview"]');
    assert.deepEqual(await previewRows.locator('.tsugi-anime-air-row').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['Morning schedule fixture','Midday schedule fixture','Public anime discovery fixture']);
    assert.ok(animeScheduleRequests.some(request=>request.day===japanDay&&request.page===2),'today uses paginated broadcast data, not the seasonal feed');
    await previewRows.getByText(broadcastLabel(japanDay),{exact:true}).waitFor();
    assert.equal(await previewRows.getByText('Wrong weekday fixture',{exact:true}).count(),0);
    assert.equal(await publicAnime.locator('[data-ui="anime-schedule-preview"]').getByText('Completed seasonal fixture',{exact:true}).count(),0);
    const genreLinks=publicAnime.locator('[data-ui="anime-genre-discovery"]');
    assert.equal(await genreLinks.locator('[data-tabs-value]').count(),12);
    assert.equal(await publicAnime.getByRole('heading',{name:'Romance anime',exact:true}).count(),0);
    assert.deepEqual(animeGenreRequests,[],'no isolated romance feed or eager genre fan-out');
    const extendedHero=await featuredHero.evaluate(hero=>{
      const root=hero.closest('.tsugi-direct-watch'),bounds=root.getBoundingClientRect(),header=root.querySelector('.tsugi-discover-topbar'),nav=root.querySelector('.tsugi-anime-nav');
      const h=hero.getBoundingClientRect(),top=header.getBoundingClientRect(),n=nav.getBoundingClientRect(),copy=hero.querySelector('.tsugi-anime-hero-copy').getBoundingClientRect();
      return {heroTop:h.top,stripBottom:bounds.top+root.clientTop,headerTop:top.top,headerBottom:top.bottom,navTop:n.top,navBottom:n.bottom,copyTop:copy.top,headerBackground:getComputedStyle(header).backgroundColor,heroBottom:h.bottom};
    });
    assert.ok(Math.abs(extendedHero.heroTop)<=2&&extendedHero.headerTop>=40&&extendedHero.heroTop<=extendedHero.headerTop&&extendedHero.headerBottom<=extendedHero.navTop+1&&extendedHero.copyTop>=extendedHero.navBottom&&extendedHero.heroBottom>extendedHero.copyTop&&extendedHero.headerBackground==='rgba(0, 0, 0, 0)','Anime overview artwork reaches the actual window top and extends behind both sharp, non-overlapping chrome rows: '+JSON.stringify(extendedHero));
    assert.equal(await watch.locator('[data-ui="tsugi-workspace-titlebar"]').isVisible(),false,'Anime Overview also keeps the full-bleed exception');
    // At a nonzero scroll offset the masthead must travel with the hero;
    // previously the sticky tab bar could obscure the actual title/poster.
    await watch.evaluate(node=>node.scrollTo({top:240,left:0,behavior:'instant'}));
    assert.ok(await featuredHero.evaluate(hero=>{
      const root=hero.closest('.tsugi-direct-watch'),nav=root.querySelector('.tsugi-anime-nav');
      const n=nav.getBoundingClientRect(),copy=hero.querySelector('.tsugi-anime-hero-copy').getBoundingClientRect(),h=hero.getBoundingClientRect();
      return root.scrollTop>=200&&getComputedStyle(nav).position==='relative'&&n.bottom<=copy.top+1&&Math.abs(h.top+root.scrollTop)<=2;
    }),'overview navigation scrolls with the full-bleed composition without covering hero text');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-anime-hero-scroll.png'),animations:'disabled'});
    await watch.evaluate(node=>node.scrollTo({top:0,left:0,behavior:'instant'}));
    assert.ok(await animeSections.evaluate(node=>{const bar=node.getBoundingClientRect(),rail=document.querySelector('.tsugi-watch-shared-rail')?.getBoundingClientRect(),root=node.closest('.tsugi-direct-watch');return !!rail&&!!root&&Math.abs(bar.left-rail.right)<=2&&Math.abs(bar.right-(root.getBoundingClientRect().left+root.clientWidth))<=2;}),'Anime navigation reaches both workspace edges');
    assert.ok(await animeSections.locator('.tsugi-anime-nav-tabs [data-tabs-active=true]').evaluate(node=>{const s=getComputedStyle(node),indicator=node.parentElement.querySelector('[data-tabs-indicator]');return s.borderBottomWidth==='0px'&&s.boxShadow==='none'&&s.backgroundColor==='rgba(0, 0, 0, 0)'&&indicator&&parseFloat(getComputedStyle(indicator).borderRadius)>=100;}),'Anime uses a single BeUI indicator with flat label controls');
    await publicPoster.click({button:'right'});
    await animeMenu.getByRole('menuitem',{name:'Add to queue',exact:true}).click();
    await chooseAnimeSection(animeSections,'My library');
    const savedAnime=watch.locator('.tsugi-anime-catalogue').getByRole('button',{name:'Public anime discovery fixture',exact:true});
    await savedAnime.waitFor();
    await savedAnime.click({button:'right'});
    await animeMenu.getByRole('menuitem',{name:'Remove from queue',exact:true}).click();
    await savedAnime.waitFor({state:'detached'});
    await animeSections.getByRole('button',{name:'Overview',exact:true}).click();
    const filmsRow=publicAnime.locator('[data-ui="media-row"]').filter({has:page.getByRole('heading',{name:'Anime films',exact:true})});
    await filmsRow.getByRole('button',{name:'View all',exact:true}).click();
    assert.equal(await publicAnime.getByRole('combobox',{name:'Anime format',exact:true}).inputValue(),'Movie');
    const publicCatalogue=publicAnime.locator('[data-ui="anime-catalogue"]');
    await publicCatalogue.getByRole('button',{name:'Public anime film fixture',exact:true}).waitFor();
    assert.equal(await publicCatalogue.getByRole('button',{name:'Public anime discovery fixture',exact:true}).count(),0);
    await animeSections.getByRole('button',{name:'Overview',exact:true}).click();
    await genreLinks.getByRole('button',{name:'Comedy',exact:true}).click();
    await publicCatalogue.getByRole('button',{name:'Comedy genre fixture',exact:true}).waitFor();
    assert.deepEqual(animeGenreRequests,['4'],'only the selected genre is fetched');
    assert.equal(await publicCatalogue.getByRole('button',{name:'Mismatched genre fixture',exact:true}).count(),0);
    await publicCatalogue.getByRole('navigation',{name:'Anime genres',exact:true}).getByRole('button',{name:'Mystery',exact:true}).click();
    await publicCatalogue.getByRole('button',{name:'Mystery genre fixture',exact:true}).waitFor();
    assert.equal(await publicCatalogue.getByRole('button',{name:'Comedy genre fixture',exact:true}).count(),0);
    assert.deepEqual(animeGenreRequests,['4','7']);
    await animeSections.getByRole('button',{name:'Discover',exact:true}).click();
    await publicAnime.locator('.tsugi-anime-mosaic .tsugi-discover-tile').first().waitFor();
    await publicAnime.locator('[data-ui="anime-discover-bento"]').waitFor();
    await publicAnime.locator('.tsugi-anime-mosaic .tsugi-discover-tile').nth(4).waitFor();
    const animeMoods=publicAnime.locator('[data-ui="anime-mood-discovery"]');
    const animeCatalogueControls=publicCatalogue.locator('[data-ui="anime-catalogue-controls"]');
    await animeMoods.getByRole('heading',{name:'Browse by mood',exact:true}).waitFor();
    const assertAnimeDiscoverSpacing=async()=>{
      await animeCatalogueControls.waitFor();
      const bounds=await publicAnime.evaluate(node=>{
        const hero=node.querySelector('[data-ui="anime-discover-bento"]')?.getBoundingClientRect();
        const mood=node.querySelector('[data-ui="anime-mood-discovery"]'),moodBox=mood?.getBoundingClientRect();
        const moodHead=mood?.querySelector('h2').getBoundingClientRect(),moodCards=mood?.querySelector('.tsugi-discover-mood-grid').getBoundingClientRect();
        const catalogue=node.querySelector('[data-ui="anime-catalogue"]'),head=catalogue.querySelector('header').getBoundingClientRect();
        const controls=catalogue.querySelector('[data-ui="anime-catalogue-controls"]'),controlsBox=controls.getBoundingClientRect();
        return {heroGap:moodBox.top-hero.bottom,moodGap:moodCards.top-moodHead.bottom,catalogueGap:head.top-moodBox.bottom,controlFits:controlsBox.left>=head.left-1&&controlsBox.right<=head.right+1&&controls.scrollWidth<=controls.clientWidth+1};
      });
      assert.ok(bounds.heroGap>=24&&bounds.moodGap>=8&&bounds.catalogueGap>=24&&bounds.controlFits,'Anime hero, moods and catalogue controls have distinct responsive group spacing: '+JSON.stringify(bounds));
    };
    await assertAnimeDiscoverSpacing();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-anime-discover.png'),animations:'disabled'});
    await animeMoods.getByRole('button',{name:/Adrenaline/}).press('Enter');
    await publicCatalogue.getByRole('button',{name:'Action genre fixture',exact:true}).waitFor();
    assert.ok(await publicCatalogue.evaluate(node=>node===document.activeElement),'the mood shortcut transfers keyboard focus to its catalogue results');
    await publicCatalogue.getByRole('button',{name:'Clear filters',exact:true}).click();
    await animeMoods.waitFor();
    assert.ok(await publicCatalogue.evaluate(node=>node===document.activeElement),'clearing a filter does not lose focus when the reset button disappears');
    await assertAnimeDiscoverSpacing();
    await publicAnime.getByRole('button',{name:'Posters',exact:true}).click();
    await publicAnime.locator('[data-layout="poster"] [data-ui="poster-card"]').first().waitFor();
    await publicAnime.getByRole('button',{name:'Editorial',exact:true}).click();
    await publicAnime.getByRole('navigation',{name:'Anime genres',exact:true}).getByRole('button',{name:'Fantasy',exact:true}).click();
    await publicAnime.locator('[data-ui="anime-catalogue"]').getByRole('button',{name:'Fantasy genre fixture',exact:true}).waitFor();
    assert.equal(animeGenreRequests.at(-1),'10');
    await publicAnime.getByRole('button',{name:'Clear filters',exact:true}).click();
    for(const width of [720,390]){
      await page.setViewportSize({width,height:900});
      await assertAnimeDiscoverSpacing();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,width===720?'watch-anime-discover-compact.png':'watch-anime-discover-narrow.png'),animations:'disabled'});
    }
    console.log('PASS: Anime Discover catalogue groups filter/layout controls away from mood artwork at 1600px, 720px and 390px.');
    await page.setViewportSize({width:1600,height:900});
    await chooseAnimeSection(animeSections,'Seasonal');
    await publicAnime.getByRole('heading',{name:'Fall 2026',exact:true}).waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-anime-seasonal.png'),animations:'disabled'});
    const upcomingSeason=publicAnime.getByRole('group',{name:'Anime season',exact:true}).getByRole('button',{name:'Upcoming season',exact:true});
    await upcomingSeason.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
    await upcomingSeason.click();
    await upcomingSeason.and(page.locator('[aria-pressed="true"]')).waitFor();
    await publicAnime.getByRole('heading',{name:'Upcoming season',exact:true}).waitFor();
    await publicAnime.getByRole('button',{name:'Upcoming anime fixture',exact:true}).waitFor();
    await chooseAnimeSection(animeSections,'Schedule');
    await publicAnime.locator('[data-ui="anime-schedule-rows"]').getByText(broadcastLabel(japanDay),{exact:true}).waitFor();
    assert.equal(await publicAnime.locator('[data-ui="anime-schedule-preview"]').count(),0);
    assert.equal(await publicAnime.locator('[data-ui="anime-schedule-rows"]').getByText('Completed seasonal fixture',{exact:true}).count(),0);
    const scheduleRows=publicAnime.locator('[data-ui="anime-schedule-rows"]');
    assert.equal(await scheduleRows.locator('[data-ui="anime-airing-status"]').count(),await scheduleRows.locator('.tsugi-anime-air-row').count(),'full schedule marks only confirmed airing titles');
    assert.ok(await airingStatusFits(scheduleRows));
    assert.deepEqual(await scheduleRows.locator('.tsugi-anime-air-row').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['Morning schedule fixture','Midday schedule fixture','Public anime discovery fixture','Late schedule fixture']);
    const alternateDay=japanDay==='monday'?'tuesday':'monday';
    await publicAnime.getByRole('combobox',{name:'Broadcast day',exact:true}).selectOption(alternateDay);
    await scheduleRows.getByText(broadcastLabel(alternateDay),{exact:true}).waitFor();
    assert.ok(animeScheduleRequests.some(request=>request.day===alternateDay&&request.page===2));
    await publicAnime.getByRole('combobox',{name:'Broadcast day',exact:true}).selectOption('today');
    await scheduleRows.getByText(broadcastLabel(japanDay),{exact:true}).waitFor();
    await page.setViewportSize({width:720,height:900});
    assert.ok(await airingStatusFits(scheduleRows),'compact schedule retains visible, non-overlapping status');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-anime-schedule-status-compact.png'),animations:'disabled'});
    await page.setViewportSize({width:1600,height:900});
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-anime-schedule.png'),animations:'disabled'});
    await animeSections.getByRole('button',{name:'Overview',exact:true}).click();
    await watch.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search anime',exact:true}).click();
    const animeSearch=page.getByRole('dialog',{name:'Search titles',exact:true});
    await animeSearch.getByRole('searchbox',{name:'Search across addons',exact:true}).fill('Public anime discovery fixture');
    const animeResult=animeSearch.locator('[data-ui="watch-search-results"]').getByRole('button',{name:'Public anime discovery fixture',exact:true});
    await animeResult.waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-anime-search.png'),animations:'disabled'});
    await animeResult.click();
    await item.getByRole('heading',{name:'Public anime discovery fixture',exact:true}).waitFor();
    await item.getByText('Independent discovery without addon installation.',{exact:true}).waitFor();
    const publicBackdrop=item.locator('.tsugi-watch-title-art-primary');
    await assertArtwork(publicBackdrop);
    assert.equal(await item.getByRole('button',{name:'Play',exact:true}).count(),0);
    await item.getByRole('button',{name:'Search this title across addons',exact:true}).click();
    await watch.locator('[data-watch-pane="home"]').waitFor();
    await board.getByRole('searchbox',{name:'Search across addons',exact:true}).waitFor();
    assert.equal(await board.getByRole('searchbox',{name:'Search across addons',exact:true}).inputValue(),'Public anime discovery fixture');
    console.log('PASS: shared streaming cards, stream-only Cinemeta fallback, settings-only account imports, and independent anime discovery with zero addons.');
  }finally{await page.close();}
}

/** Regression: one large Continue watching card used to wait for artwork
 * enrichment. Hold the optional provider reply instead of relying on a sleep. */
export async function verifyWatchLeadArtworkBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const [art,alternate]=await Promise.all([
    readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url)),
    readFile(new URL('../public/design/anime/art-train.webp',import.meta.url))
  ]);
  for(const scenario of [{width:2048,height:1124,borrow:false},{width:900,height:700,borrow:true}]){
    const {width,height,borrow}=scenario;
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'reduce'});
    try{
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.route('https://image.tmdb.org/t/p/**',route=>route.fulfill({
        contentType:'image/webp',body:/resume-sibling|episode-two/.test(route.request().url())?alternate:art,headers:{'access-control-allow-origin':'*'}
      }));
      await page.route('https://images.metahub.space/background/**',route=>route.fulfill({status:404}));
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(borrow){
        const f=window.__stremioFixture;
        f.boardFixture=true;f.directNextFixture='exact';
        if(borrow)localStorage.setItem('tsugi-watch-home-layout-v1:1',JSON.stringify({orderVersion:2,order:['resume','next'],hidden:[]}));
        const profile=f.profiles[0];
        profile.sources=[{sourceId:103,enabled:true,manifest:{id:'fixture.103',name:'Episode artwork source',version:'1.0.0',resources:['meta'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
        const at=Date.now();
        profile.history=[
          {progress:{mediaType:'series',itemId:'tt90002',videoId:'tt90002:1:1',title:'Fixture anime series',episodeTitle:'Episode one',positionMs:borrow?1080000:180000,durationMs:1200000,completed:false},updatedAt:at+1},
          {progress:{mediaType:'movie',itemId:'tt90031',videoId:'tt90031',title:'Other active title',episodeTitle:null,positionMs:45000,durationMs:120000,completed:false},updatedAt:at}
        ];
        localStorage.setItem('tsugi.landscape.local-only','true');
        const key=JSON.stringify(['series','tt90002','tt90002:1:1']);
        localStorage.setItem('tsugi-watch-artwork-v2:1',JSON.stringify({[JSON.stringify(['movie','tt90031','tt90031'])]:['https://image.tmdb.org/t/p/w1280/resume-sibling.jpg']}));
        localStorage.setItem('tsugi-watch-artwork-v2:2',JSON.stringify({[key]:['https://image.tmdb.org/t/p/w1280/other-profile.jpg']}));
        const host=window.aiostreamsApp,send=host.send.bind(host);
        f.leadHeld=[];
        f.leadRelease=()=>{ for(const msg of f.leadHeld.splice(0))send(msg); };
        host.send=message=>{
          const a=message.action?.action;
          if(message.type==='stremio-request'&&(borrow?a?.kind==='tmdb-title'&&a.itemId==='tt90002':a?.kind==='tmdb-season'&&a.tmdbId===90002)){
            f.leadHeld.push(message);
            return;
          }
          return send(message);
        };
      }.toString()+')('+borrow+');'});
      const requests=[];
      page.on('request',request=>requests.push(request.url()));
      await page.goto(origin);
      await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
      const watch=page.locator('[data-page="direct-watch"]');
      await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 1 addons',exact:true}).click();
      const hub=watch.locator('[data-ui="watch-hub-picker"]');
      await hub.locator('[data-watch-destination="standalone"]').click();
      await hub.getByRole('button',{name:'Continue',exact:true}).click();
      const row=watch.locator('[data-home-resume]');
      const lead=row.locator('.tsugi-home-resume-lead');
      const sibling=row.locator('[data-ui="wide-card"]').filter({hasText:'Other active title'});
      await lead.waitFor({timeout:8000});
      // Don't scroll the shelf into view: an eager lead shouldn't require that.
      const showStart=Date.now();
      await page.waitForFunction(()=>[...document.querySelectorAll('.tsugi-home-resume-lead img')].some(img=>img.complete&&img.naturalWidth>0&&Number(getComputedStyle(img).opacity)>.98),undefined,{timeout:5000});
      const showMs=Date.now()-showStart;
      const paintedSrc=()=>lead.locator('img[fetchpriority="high"]').evaluate(img=>img.currentSrc);
      const displayed=await paintedSrc();
      assert.equal(await lead.locator('img[fetchpriority="high"]').count(),1,'lead bypasses the lazy artwork gate');
      assert.equal(await sibling.locator('img[fetchpriority="high"]').count(),0,'only the current lead is high priority');
      const snapshot=()=>page.evaluate(()=>{
        const key=JSON.stringify(['series','tt90002','tt90002:1:1']);
        return JSON.parse(localStorage.getItem('tsugi-watch-artwork-v2:1')||'{}')[key];
      });
      const expected=borrow?'https://image.tmdb.org/t/p/w300/episode.jpg':'https://image.tmdb.org/t/p/w1280/anime.jpg';
      assert.equal((await snapshot())?.[0],expected,'lead is already using its own current-episode/title art');
      assert.ok(requests.includes(expected),'lead artwork requested independently of optional provider work');
      assert.equal(requests.some(url=>url.includes('other-profile.jpg')),false,"another profile's identical title cannot supply art");
      const held=await page.evaluate(()=>window.__stremioFixture.leadHeld.length);
      assert.equal(held,borrow?1:0,borrow?'lead settled while the TMDB title request was held':'the lead did not request an optional TMDB season');
      if(borrow)await watch.locator('[data-ui="watch-next-episode-shelf"]').getByText('S1 E2 · Episode two',{exact:true}).waitFor();
      const bounds=()=>lead.locator('[data-ui="wide-card-image"]').evaluate(el=>({width:el.clientWidth,height:el.clientHeight}));
      const before=await bounds();
      assert.ok(Math.abs(before.width/before.height-16/9)<0.04,'the lead artwork remains landscape');
      await page.evaluate(()=>window.__stremioFixture.leadRelease());
      // Let the late metadata reaction and image pipeline settle before checking.
      await page.waitForTimeout(500);
      assert.equal((await snapshot())?.[0],expected,'late metadata does not replace the first usable art');
      assert.equal(await paintedSrc(),displayed,'art stays on the same decoded image through enrichment');
      assert.deepEqual(await bounds(),before,'art hydration does not change the lead geometry');
      if(screenshotDir){
        await lead.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
        // These ordinary cards are deliberately lazy; capture only after they
        // have painted in the scrolled view, unlike the eagerly loaded lead.
        await page.waitForFunction(borrow=>{
          const frames=[
            document.querySelectorAll('[data-home-resume] [data-ui="wide-card-image"]')[1],
            ...borrow?[document.querySelector('[data-ui="watch-next-episode-shelf"] [data-ui="wide-card-image"]')]:[],
          ];
          return frames.every(frame=>[...frame?.querySelectorAll('img,canvas')??[]].some(el=>{
            if(Number(getComputedStyle(el).opacity)<.98)return false;
            if(el instanceof HTMLImageElement)return el.complete&&el.naturalWidth>0;
            return Boolean(el.getContext('2d')?.getImageData(el.width>>1,el.height>>1,1,1).data[3]);
          }));
        },borrow,{timeout:5000});
        await page.screenshot({path:join(screenshotDir,'watch-lead-artwork-'+width+'.png'),animations:'disabled'});
      }
      console.log('PASS: Continue watching at '+width+'px has usable lead artwork within '+showMs+' ms of the card check without waiting for '+(borrow?'held TMDB title metadata':'optional episode still')+'.');
    }finally{await page.close();}
  }
}

/** Hold the lead cards' ResizeObserver delivery to model a busy renderer.
 * Their exact published landscape images must request and paint independently. */
export async function verifyWatchSpotlightArtworkBrowser({browser,origin,installDesktopFixture,screenshotDir,baseline=false}){
  const [movieArt,seriesArt]=await Promise.all([
    readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url)),
    readFile(new URL('../public/design/anime/art-train.webp',import.meta.url))
  ]);
  const leadIds=['90008','90025'];
  for(const viewport of [{width:2048,height:1124},{width:900,height:700}]){
    const page=await browser.newPage({viewport,locale:'en-GB',reducedMotion:'reduce'});
    try{
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      let allowLeadBytes;
      const leadBytes=new Promise(resolve=>{allowLeadBytes=resolve;});
      const requested=new Set();
      let bothRequested;
      const leadRequests=new Promise(resolve=>{bothRequested=resolve;});
      await page.route('https://image.tmdb.org/t/p/**',async route=>{
        const id=/spotlight-([0-9]+)\.jpg$/.exec(route.request().url())?.[1];
        if(leadIds.includes(id)){
          requested.add(id);
          if(requested.size===leadIds.length)bothRequested();
          await leadBytes;
        }
        try{return await route.fulfill({contentType:'image/webp',body:id==='90008'||id==='90021'?movieArt:seriesArt,headers:{'access-control-allow-origin':'*'}});}
        catch(error){if(!page.isClosed())throw error;}
      });
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
        const f=window.__stremioFixture;
        f.boardFixture=true;
        const profile=f.profiles[0];
        profile.sources=[{sourceId:103,enabled:true,manifest:{id:'fixture.103',name:'Spotlight fixture source',version:'1.0.0',resources:['meta'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
        localStorage.setItem('tsugi.landscape.local-only','true');
        // Prevent the separate hero using the same TMDB asset from warming it
        // before this shelf can exercise its own independent loading policy.
        localStorage.setItem('tsugi-watch-home-layout-v1:1',JSON.stringify({hero:false}));
        localStorage.setItem('tsugi-watch-appearance-v1:1',JSON.stringify({tv:true}));
        f.spotlightGeometry={held:new Map(),released:false};
        f.releaseSpotlightGeometry=()=>{
          f.spotlightGeometry.released=true;
          for(const [callback,delivery] of f.spotlightGeometry.held)callback(...delivery);
          f.spotlightGeometry.held.clear();
        };
        const Original=window.ResizeObserver;
        window.ResizeObserver=class extends Original{
          constructor(callback){
            super((entries,observer)=>{
              const isLead=entry=>entry.target.parentElement?.matches('[data-ui="poster-card-image"]')&&
                entry.target.closest('[data-ui="media-row-item"]')?.matches(':first-child')&&entry.target.closest('[data-home-spotlight]');
              const held=f.spotlightGeometry.released?[]:entries.filter(isLead);
              if(held.length)f.spotlightGeometry.held.set(callback,[held,observer]);
              const ready=entries.filter(entry=>!held.includes(entry));
              if(ready.length)callback(ready,observer);
            });
          }
        };
      }.toString()+')();'});
      await page.goto(origin);
      await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
      const watch=page.locator('[data-page="direct-watch"]');
      await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 1 addons',exact:true}).click();
      const hub=watch.locator('[data-ui="watch-hub-picker"]');
      await hub.locator('[data-watch-destination="standalone"]').click();
      await hub.getByRole('button',{name:'Continue',exact:true}).click();
      const shelves=watch.locator('[data-home-spotlight]');
      for(const kind of ['movie','series']){
        const shelf=watch.locator('[data-home-spotlight="'+kind+'"]');
        await shelf.scrollIntoViewIfNeeded();
        await shelf.locator('[data-ui="poster-card"]').first().waitFor({timeout:8000});
      }
      const geometry=()=>shelves.evaluateAll(rows=>rows.map(row=>{
        const images=[...row.querySelectorAll('[data-ui="poster-card-image"]')].map(el=>el.getBoundingClientRect());
        return images.map(({width,height,top})=>({width,height,top:top-images[0].top}));
      }));
      const bounds=await geometry();
      assert.equal(bounds.length,2);
      await shelves.first().locator('[data-ui="media-row-item"]').first().hover();
      assert.deepEqual(await geometry(),bounds,'reduced motion keeps the hovered card on its baseline');
      assert.ok(bounds.every(row=>row.length===4&&row.every(box=>Math.abs(box.width/box.height-16/9)<.04&&Math.abs(box.top)<1)&&Math.abs(row[0].width-row[1].width)<1),'both shelves keep uniform widths, landscape crops and aligned top edges '+JSON.stringify({viewport,bounds}));
      const waitForPaint=(lead,kind)=>page.waitForFunction(({lead,kind})=>{
        const rows=[...document.querySelectorAll('[data-home-spotlight]')].filter(row=>!kind||row.dataset.homeSpotlight===kind);
        const frames=rows.map(row=>row.querySelectorAll('[data-ui="poster-card-image"]')[lead?0:1]);
        return frames.length===(kind?1:2)&&frames.every(frame=>[...frame?.querySelectorAll('img,canvas')??[]].some(el=>{
          if(Number(getComputedStyle(el).opacity)<.98)return false;
          if(el instanceof HTMLImageElement)return el.complete&&el.naturalWidth>0;
          return Boolean(el.getContext('2d')?.getImageData(el.width>>1,el.height>>1,1,1).data[3]);
        }));
      },{lead,kind},{timeout:5000});
      // Home now has launcher rows before the spotlight shelves. Ordinary
      // cards remain lazy: visit each shelf without releasing lead geometry.
      for(const kind of ['movie','series']){
        const sibling=watch.locator('[data-home-spotlight="'+kind+'"] [data-ui="poster-card-image"]').nth(1);
        await sibling.scrollIntoViewIfNeeded();
        await waitForPaint(false,kind);
      }
      await page.waitForFunction(()=>window.__stremioFixture.spotlightGeometry.held.size>=2);
      const start=Date.now();
      if(baseline){
        await page.waitForTimeout(600);
        assert.equal(requested.size,0,'old lead did not request its art after siblings painted while lead measurements were held');
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-spotlight-before-'+viewport.width+'.png'),animations:'disabled'});
        console.log('BASELINE '+viewport.width+'px: normalized lead frames held '+(Date.now()-start)+' ms after neighboring artwork painted without either lead requesting art.');
        allowLeadBytes();
        await page.evaluate(()=>window.__stremioFixture.releaseSpotlightGeometry());
        await waitForPaint(true);
      }else{
        await Promise.race([leadRequests,page.waitForTimeout(5000).then(()=>assert.fail('lead art still waiting for its geometry'))]);
        assert.equal(await shelves.locator('img[fetchpriority="high"]').count(),2,'exactly the two featured cards are high priority');
        assert.equal(await shelves.locator('[data-ui="media-row-item"]:not(:first-child) img[fetchpriority="high"]').count(),0,'ordinary posters still use the lazy artwork path');
        allowLeadBytes();
        await waitForPaint(true);
        assert.equal(await page.evaluate(()=>window.__stremioFixture.spotlightGeometry.released),false,'both leads painted before layout measurements were released');
        assert.deepEqual(await geometry(),bounds,'painting art does not change shelf or card geometry');
        if(screenshotDir){
          await shelves.locator('img[fetchpriority="high"]').evaluateAll(images=>Promise.all(images.map(image=>image.decode())));
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          await page.screenshot({path:join(screenshotDir,'watch-spotlight-after-'+viewport.width+'.png')});
        }
        console.log('PASS '+viewport.width+'px: both lead images painted '+(Date.now()-start)+' ms after sibling art and before releasing layout measurements.');
        await page.evaluate(()=>window.__stremioFixture.releaseSpotlightGeometry());
        await waitForPaint(true);
      }
    }finally{await page.close();}
  }
}

export async function verifyWatchDirectNextBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB'});
  page.setDefaultTimeout(15_000);
  try{
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const arts=await Promise.all(['art-torii.webp','art-train.webp','art-spring.webp'].map(async name=>
      readFile(new URL('../public/design/anime/'+name,import.meta.url)).catch(()=>readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url)))));
    // The provider exposes w300 episode thumbnails and the TMDB season
    // enrichment can supply a w500 still before the selector is opened.
    await page.route(/^https:\/\/image\.tmdb\.org\/t\/p\/w(?:300|500)\/episode(?:-one|-two|-three)?\.jpg$/,route=>{
      const url=route.request().url(),index=url.endsWith('episode-two.jpg')?1:url.endsWith('episode-three.jpg')?2:0;
      return route.fulfill({contentType:'image/webp',body:arts[index],headers:{'access-control-allow-origin':'*'}});
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture;
      f.boardFixture=true;f.directNextFixture='exact';f.sequence=210;
      const addon=(sourceId,name,resources)=>({sourceId,enabled:true,manifest:{id:'fixture.'+sourceId,name,version:'1.0.0',resources,configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}});
      f.profiles[0].sources=[addon(103,'Episode metadata',['meta']),addon(102,'Preferred stream addon',['stream']),addon(104,'Slow unrelated addon',['stream'])];
      f.profiles[0].history=[{progress:{mediaType:'series',itemId:'tt90002',videoId:'tt90002:1:1',title:'Fixture anime series',episodeTitle:'Episode one',positionMs:18000,durationMs:120000,completed:false},updatedAt:Date.now()}];
      localStorage.setItem('tsugi.landscape.local-only','true');
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 3 addons',exact:true}).click();
    const hub=watch.locator('[data-ui="watch-hub-picker"]');
    await hub.locator('[data-watch-destination="standalone"]').click();
    await hub.getByRole('button',{name:'Continue',exact:true}).click();
    const item=watch.locator('[data-ui="watch-item-details"]');
    const groups=page.locator('[data-ui="watch-stream-groups"]');
    const versions=page.locator('[data-ui="watch-player-versions"]');
    const player=watch.locator('[data-ui="direct-watch-player"]');
    const controls=player.locator('[data-ui="player-controls"]:not([data-loading])');
    const ready=async()=>await controls.waitFor();
    const closeTitle=async()=>{if(await item.isVisible())await watch.getByRole('button',{name:'Close title',exact:true}).click();};
    const back=async()=>{await player.hover();await player.getByRole('button',{name:'Back',exact:true}).click();await player.waitFor({state:'detached'});};
    async function startEpisodeOne(pin=false){
      if(!await item.isVisible()){
        await watch.locator('[data-ui="watch-continue-shelf"] [data-ui="wide-card"]').filter({hasText:'Fixture anime series'}).first().locator('button').first().click();
      }
      const episode=item.locator('[data-video-id="tt90002:1:1"]');
      await episode.waitFor();
      if(!await groups.isVisible())await episode.click();
      const choice=groups.locator('[data-ui="version"]').filter({hasText:'Matching fixture'});
      if(pin)await choice.getByRole('button',{name:'Prefer format',exact:true}).click();
      await choice.getByRole('button',{name:/^(Play|Resume)$/}).click();
      await ready();
      await versions.waitFor({state:'detached'});
    }
    const next=async()=>{await player.hover();await player.getByRole('button',{name:'Next episode',exact:true}).click();};
    const currentCount=()=>page.evaluate(()=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='stremio-consume-grant').length);
    const presenceArtwork=()=>page.evaluate(()=>window.__stremioFixture.presenceMessages.filter(m=>m.type==='presence').at(-1)?.presence?.artwork);
    await startEpisodeOne(true);
    const versionsOpener=player.getByRole('button',{name:'Versions',exact:true});
    const versionsFrame=page.locator('.tsugi-stream-player-drawer');
    async function openVersionsForMotion(){
      await player.hover();
      await versionsOpener.click();
      await versionsFrame.waitFor({state:'attached'});
    }
    const snapshotVersionAnimation=progress=>versionsFrame.evaluate((node,progress)=>{
      const animation=node.getAnimations().find(value=>value.effect?.target===node);
      if(!animation)return {exists:false};
      animation.pause();
      animation.currentTime=animation.effect.getComputedTiming().duration*progress;
      const css=getComputedStyle(node), box=node.getBoundingClientRect();
      return {exists:true,transform:css.transform,translate:css.translate,opacity:Number(css.opacity),left:box.left};
    },progress);
    const nextVersionFrame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const drawer=document.querySelector('.tsugi-stream-player-drawer');
      const visibleContent=Boolean(drawer?.querySelector('[data-ui="watch-player-versions"]'));
      const top=document.elementFromPoint(innerWidth/2,innerHeight/2);
      resolve({drawer:!!drawer,visibleContent,pointerBlocked:document.body.style.pointerEvents==='none',
        abovePlayer:!!top?.closest('[data-ui="direct-watch-player"]'),focus:document.activeElement?.getAttribute('data-name'),
        closingLeft:drawer?.getBoundingClientRect().left??null});
    })));
    const inversions=[];
    const grantCount=await currentCount();
    const restoreVersionFocus=()=>versionsOpener.evaluate(node=>document.activeElement===node);
    await page.evaluate(()=>window.__stremioFixture.emitPlayer({type:'player-state',positionMs:18000,durationMs:120000}));
    const animationClock=await page.context().newCDPSession(page);
    await animationClock.send('Animation.enable');
    await animationClock.send('Animation.setPlaybackRate',{playbackRate:.1});
    try{
      for(const progress of [.3,.7]){
        await openVersionsForMotion();
        const before=await snapshotVersionAnimation(progress);
        assert.ok(before.exists&&before.opacity>.84&&before.opacity<1&&Math.abs(before.left)<1,
          'pointer Versions settles by opacity only at '+progress+': '+JSON.stringify(before));
        await page.keyboard.press('Escape');
        const after=await nextVersionFrame();
        assert.equal(after.drawer||after.pointerBlocked,false,'Escape removes every Versions obstruction by the next frame: '+JSON.stringify(after));
        await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="player-button"][data-name="versions"]'));
        assert.ok(await restoreVersionFocus());
        inversions.push({progress,before,after});
      }
    }finally{
      await animationClock.send('Animation.setPlaybackRate',{playbackRate:1});
      await animationClock.detach();
    }
    // The short fade is not needed for keyboard actions or reduced motion.
    // Reopen immediately with keyboard, then check a compact reduced-motion
    // pointer path as well, without switching or reloading the current stream.
    await versionsOpener.press('Enter');
    await versionsFrame.waitFor();
    assert.equal(await versionsFrame.evaluate(node=>getComputedStyle(node).transitionDuration),'0s','keyboard opens Versions without a transition');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="player-button"][data-name="versions"]'));
    await page.setViewportSize({width:390,height:700});
    await page.emulateMedia({reducedMotion:'reduce'});
    await openVersionsForMotion();
    assert.equal(await versionsFrame.evaluate(node=>getComputedStyle(node).transitionDuration),'0s','compact reduced-motion pointer opens Versions without a transition');
    await page.keyboard.press('Escape');
    assert.equal((await nextVersionFrame()).drawer,false);
    await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="player-button"][data-name="versions"]'));
    await page.setViewportSize({width:1440,height:900});
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.equal(await currentCount(),grantCount,'interrupting or reopening Versions never replaces the playing stream');
    // Both in-player panels should keep their original selection semantics.
    const subsOpener=player.getByRole('button',{name:'Subtitles',exact:true});
    await player.hover();await subsOpener.click();
    const subs=page.locator('[data-ui="subtitle-selector-modal"]');
    const subtitleTabs=subs.getByRole('tablist',{name:'Subtitle selector',exact:true});
    const available=subtitleTabs.getByRole('tab',{name:/Available/});
    const downloaded=subtitleTabs.getByRole('tab',{name:/Downloaded/});
    const subtitleMarker=subtitleTabs.locator('.tsugi-selection-glide');
    await subtitleMarker.waitFor();
    await available.press('ArrowRight');
    assert.equal(await downloaded.getAttribute('aria-selected'),'true');
    assert.ok(await downloaded.evaluate(node=>document.activeElement===node));
    await downloaded.press('Home');
    assert.equal(await available.getAttribute('aria-selected'),'true');
    await page.emulateMedia({reducedMotion:'reduce'});
    await available.press('End');
    assert.equal(await subtitleTabs.getByRole('tab',{name:/Search/}).getAttribute('aria-selected'),'true');
    assert.equal(await subtitleMarker.evaluate(el=>el.getAnimations().length),0);
    await page.keyboard.press('Escape');
    await subs.waitFor({state:'hidden'});
    // Radix restores focus in its deferred close callback, after the modal has
    // disappeared. Wait for the real trigger, not just for the modal to hide.
    await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="direct-watch-player"] [data-ui="player-button"][data-name="subtitles"]'),undefined,{timeout:1500});
    assert.ok(await subsOpener.evaluate(node=>document.activeElement===node));
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.equal(await currentCount(),grantCount,'subtitle tab animation never changes playback');

    console.log('PASS: Versions stops on Escape at 30% and 70%, restores the opener, and leaves playback intact. '+JSON.stringify(inversions));
    await page.waitForFunction(()=>window.__stremioFixture.presenceMessages.filter(m=>m.type==='presence').at(-1)?.presence?.artwork);
    const firstEpisodeArt=await presenceArtwork();
    assert.match(firstEpisodeArt,/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w300\/episode|w500\/episode-one)\.jpg$/);
    // The Episode Selector is a modal sibling of Versions. Previewing,
    // filtering and keyboard navigation must not touch the native playback.
    const episodeCalls=await page.evaluate(()=>{
      const f=window.__stremioFixture;
      f.profiles[0].history.push({progress:{mediaType:'series',itemId:'tt90002',videoId:'tt90002:1:3',title:'Fixture anime series',episodeTitle:'Episode three',positionMs:3960000,durationMs:3960000,completed:true},updatedAt:Date.now()-1});
      f.emitPlayer({type:'player-state',positionMs:36000,durationMs:120000});
      return f.calls.length;
    });
    const opener=player.getByRole('button',{name:'Episodes',exact:true});
    const selector=page.getByRole('dialog',{name:/Episode Selector/});
    const episodeRow=id=>selector.locator('[data-episode-id="'+id+'"]');
    const chosen=selector.getByRole('button',{name:'Play selected episode',exact:true});
    async function openEpisodes(){await player.hover();await opener.click();await selector.waitFor();}
    await openEpisodes();
    const currently=episodeRow('tt90002:1:1'),suggested=episodeRow('tt90002:1:2');
    assert.equal(await currently.getAttribute('aria-current'),'true');
    assert.equal(await suggested.getAttribute('aria-pressed'),'true');
    assert.equal(await suggested.evaluate(el=>document.activeElement===el),true);
    await episodeRow('tt90002:1:3').getByText('Watched',{exact:true}).waitFor();
    await selector.getByText('A second episode description supplied by the metadata source.',{exact:true}).waitFor();
    assert.equal(await suggested.evaluate(el=>getComputedStyle(el).borderTopLeftRadius),'0px');
    // Fixed episode thumbnails should decode as images; the old resizer
    // created an expensive canvas/measurement path on every episode row.
    await page.waitForFunction(()=>{
      const artwork=document.querySelector('[data-ui="watch-player-episodes"] [data-episode-id="tt90002:1:2"] .tsugi-episode-art');
      const img=artwork?.querySelector('img');
      return img?.complete&&img.naturalWidth>0&&img.getBoundingClientRect().width>0&&Number(getComputedStyle(img).opacity)>=.98&&!artwork.querySelector('canvas');
    });
    const geometry=()=>selector.evaluate(el=>{
      const panel=el.getBoundingClientRect(),footer=el.querySelector('footer').getBoundingClientRect();
      return {x:panel.x,right:panel.right,top:panel.top,bottom:panel.bottom,width:innerWidth,height:innerHeight,w:el.clientWidth,scroll:el.scrollWidth,footer:footer.bottom};
    });
    const wide=await geometry();
    assert.ok(wide.x>wide.width*.28&&wide.right<wide.width&&wide.footer<=wide.bottom,JSON.stringify(wide));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-episode-selector.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:700});
    await page.waitForFunction(()=>{
      const panel=document.querySelector('[data-ui="watch-player-episodes"]');
      const box=panel?.getBoundingClientRect();
      return box&&box.width<=innerWidth&&box.height<=innerHeight;
    });
    const narrow=await geometry();
    assert.ok(narrow.x>=0&&narrow.right<=narrow.width+1&&narrow.top>=40&&narrow.bottom<=narrow.height+1&&narrow.footer<=narrow.bottom+1&&narrow.scroll<=narrow.w+1,JSON.stringify(narrow));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-episode-selector-compact.png'),animations:'disabled'});
    const filter=selector.getByRole('combobox',{name:'Show episodes',exact:true});
    await filter.selectOption('watched');
    assert.equal(await selector.locator('[data-ui="watch-episode-selector-row"]').count(),1);
    assert.ok(await chosen.isDisabled());
    await selector.getByRole('button',{name:'Reset all',exact:true}).click();
    await selector.getByRole('combobox',{name:'Season',exact:true}).selectOption('2');
    await episodeRow('tt90002:2:1').waitFor();
    assert.equal(await currently.count(),0);
    await selector.getByRole('button',{name:'Jump to current',exact:true}).click();
    assert.equal(await currently.evaluate(el=>document.activeElement===el),true);
    await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
    assert.equal(await suggested.getAttribute('aria-pressed'),'true');
    const search=selector.getByRole('searchbox',{name:'Search episodes',exact:true});
    await search.fill('S01E03');
    assert.equal(await selector.locator('[data-ui="watch-episode-selector-row"]').count(),1);
    await search.fill('irresolvable search');
    await selector.getByText('No matching episodes.',{exact:false}).waitFor();
    assert.ok(await chosen.isDisabled());
    assert.equal(await page.evaluate(start=>window.__stremioFixture.calls.slice(start).some(row=>['begin-stream-options','prepare-media','watch-complete'].includes(row.action?.kind)),episodeCalls),false,'opening and browsing the modal never resolve streams or write completion');
    await page.setViewportSize({width:1440,height:900});
    await page.keyboard.press('Escape');
    await selector.waitFor({state:'detached'});
    assert.equal(await opener.evaluate(el=>el===document.activeElement),true);
    await openEpisodes();
    await episodeRow('tt90002:1:3').click();
    await chosen.click();
    await selector.waitFor({state:'detached'});
    await versions.locator('[data-ui="watch-stream-context"]').filter({hasText:/Season 1 · Episode 3/}).waitFor();
    await page.waitForFunction(()=>window.__stremioFixture.calls.some(c=>c.action?.kind==='begin-stream-options'&&c.action.videoId==='tt90002:1:3'));
    assert.equal(await presenceArtwork(),firstEpisodeArt,'previewing episode three never replaces the playing artwork');
    await page.keyboard.press('Escape');
    await versions.waitFor({state:'detached'});
    await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="player-button"][data-name="episodes"]'));
    console.log('PASS: right-side Episode Selector, exact current/selection, thumbnails, season/search/watched filters, keyboard and explicit stream opening.');
    const beforeOff=await currentCount();
    await next();
    await versions.getByText('Matching fixture',{exact:true}).waitFor();
    await versions.locator('[data-stream-source="104"]').getByRole('button',{name:'Retry provider',exact:true}).waitFor();
    assert.equal(await currentCount(),beforeOff,'selector remains open even with a preferred format');
    await page.keyboard.press('Escape');
    await versions.waitFor({state:'detached'});
    await back();await closeTitle();
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Settings',exact:true}).click();
    const settings=watch.locator('[data-ui="watch-settings-navigation"]');
    await settings.getByRole('button',{name:'Playback',exact:true}).click();
    const toggle=watch.getByRole('switch',{name:'Stay in player when I press Next Episode',exact:true});
    assert.equal(await toggle.getAttribute('aria-checked'),'false');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-checked'),'true');
    await settings.getByRole('button',{name:'Back to streaming hub',exact:true}).click();
    for(const mode of ['exact','close','ambiguous']){
      await startEpisodeOne();
      const count=await currentCount();
      await page.evaluate(mode=>{
        const f=window.__stremioFixture;
        f.directNextFixture=mode;f.holdStreamCompletion=true;f.preparedWhilePending=null;
        f.versionDrawerOpened=false;
        f.nextObserver?.disconnect();
        f.nextObserver=new MutationObserver(()=>{
          if(document.querySelector('[data-ui="watch-player-versions"]'))f.versionDrawerOpened=true;
        });
        f.nextObserver.observe(document.body,{subtree:true,childList:true});
        f.emitPlayer({type:'player-state',positionMs:36000,durationMs:120000});
      },mode);
      await next();
      if(mode==='ambiguous'){
        await versions.getByText('Another equally good fixture',{exact:true}).waitFor();
        assert.equal(await currentCount(),count,'ambiguous formats wait for user selection');
        await page.keyboard.press('Escape');
        await versions.waitFor({state:'detached'});
      }else{
        await page.waitForFunction(count=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='stremio-consume-grant').length===count+1,count);
        await ready();
        await player.getByText('Episode two',{exact:true}).waitFor();
        await page.waitForFunction(()=>window.__stremioFixture.presenceMessages.filter(m=>m.type==='presence').at(-1)?.presence?.artwork==='https://image.tmdb.org/t/p/w300/episode-two.jpg');
        const state=await page.evaluate(()=>{
          const f=window.__stremioFixture;
          return {opened:f.versionDrawerOpened,loaded:f.preparedWhilePending,prepare:f.mediaCalls.filter(row=>row.type==='prepare-media').at(-1),
            completed:f.calls.some(c=>c.action?.kind==='watch-record'&&c.action.progress.videoId==='tt90002:1:1'&&c.action.progress.completed)};
        });
        assert.deepEqual(state.loaded,{videoId:'tt90002:1:2',sourceId:102,pendingSourceIds:[104]});
        assert.equal(state.prepare.startMs,0);
        assert.equal(state.opened,false,'direct playback never mounts the selector');
        assert.equal(state.completed,false,'manual Next does not mark the previous episode complete');
      }
      await page.evaluate(()=>{const f=window.__stremioFixture;f.holdStreamCompletion=false;f.nextObserver.disconnect();});
      await back();
    }
    await startEpisodeOne();
    const beforeSlow=await currentCount();
    await page.evaluate(()=>{const f=window.__stremioFixture;f.directNextFixture='exact';f.holdPreferredNext=true;});
    await next();
    await player.getByRole('status').filter({hasText:'Finding a stream for the next episode'}).waitFor();
    assert.equal(await versions.count(),0,'search stays out of the selector while the preferred addon is pending');
    await versions.waitFor({timeout:10_000});
    await page.evaluate(()=>{window.__stremioFixture.holdPreferredNext=false;});
    await versions.locator('[data-stream-source="104"]').getByRole('button',{name:'Retry provider',exact:true}).waitFor();
    assert.equal(await currentCount(),beforeSlow,'after fallback a late match never starts itself');
    console.log('PASS: Watch manual Next toggle, exact and nearby direct playback, ambiguous fallback and safe late results.');

  }finally{await page.close();}
}

export async function verifyStremioAddonsBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  await verifyWatchLeadArtworkBrowser({browser,origin,installDesktopFixture,screenshotDir});
  await verifyWatchSpotlightArtworkBrowser({browser,origin,installDesktopFixture,screenshotDir});
  await verifyWatchDirectNextBrowser({browser,origin,installDesktopFixture,screenshotDir});
  await verifyContentFirstWatch({browser,origin,installDesktopFixture,screenshotDir});
  const page=await browser.newPage();
  try{
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.route('https://raw.githubusercontent.com/example/fixture/main/logo.svg',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72"><rect x="5" y="5" width="62" height="62" rx="14" fill="#b3624e"/><path d="M24 20L52 36 24 52Z" fill="white"/></svg>'}));
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'App settings',exact:true}).first().click();
    const appSettings=page.getByRole('dialog',{name:'App settings',exact:true});
    assert.equal(await appSettings.locator('[data-ui="stremio-addon-settings"]').count(),0,'general settings excludes installed addon management');
    await appSettings.getByRole('button',{name:'Manage Watch addons',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Watch addon manager',exact:true});
    const panel=dialog.locator('[data-ui="stremio-addon-settings"]');
    const review=panel.locator('[data-ui="stremio-review"]');
    const field=panel.getByLabel('Configured manifest URL');
    const button=panel.getByRole('button',{name:'Review addon',exact:true});
    await panel.getByText('No addons installed for this profile.').waitFor();
    const calls=()=>page.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request').map(a=>a.action));
    assert.deepEqual((await calls()).filter(a=>!['list','watch-setup-status','poster-pattern-status'].includes(a.kind)),[],'opening settings only reads profile and setup status');
    async function inspect(){
      await field.fill('https://example.invalid/private-fixture/manifest.json?token=fixture');
      assert.equal(await field.getAttribute('type'),'password');
      assert.equal(await button.isEnabled(),false);
      await panel.getByRole('checkbox').check();await button.click();await review.waitFor();
      assert.equal(await field.inputValue(),'');
      assert.equal((await panel.innerText()).includes('private-fixture'),false);
      assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('private-fixture')),false);
    }
    await page.evaluate(()=>{window.__stremioFixture.manifestMode='bad-extras';});
    await field.fill('https://example.invalid/private-fixture/manifest.json?token=fixture');
    await panel.getByRole('checkbox').check();await button.click();
    await panel.getByText('Invalid catalogue extra fields or required filters',{exact:true}).waitFor();
    assert.equal(await field.inputValue(),'');
    assert.equal(await review.count(),0);
    assert.equal((await panel.innerText()).includes('private-fixture'),false);
    for(const [mode,message] of [
      ['nuvio-repo','This is a native Nuvio plugin repository, not a Stremio addon. TSUGI does not yet include its execution runtime.'],
      ['cloudstream-repo','This is a CloudStream extension repository, not a Stremio addon. TSUGI does not yet support CloudStream extensions.']
    ]){
      await page.evaluate(mode=>{window.__stremioFixture.manifestMode=mode;},mode);
      await field.fill('https://example.invalid/private-fixture/manifest.json?token=fixture');
      await panel.getByRole('checkbox').check();await button.click();
      await panel.getByText(message,{exact:true}).waitFor();
      assert.equal(await field.inputValue(),'');
      assert.equal(await review.count(),0);
      assert.equal((await calls()).some(a=>a.kind==='install'),false);
      assert.equal((await panel.innerText()).includes('private-fixture'),false);
    }
    await page.evaluate(()=>{window.__stremioFixture.manifestMode='large';});
    await inspect();assert.equal((await calls()).some(a=>a.kind==='install'),false);
    await review.getByText('200 catalogues',{exact:true}).waitFor();
    await review.getByRole('button',{name:'Cancel review'}).click();await review.waitFor({state:'detached'});
    await page.evaluate(()=>{window.__stremioFixture.manifestMode=null;});
    await inspect();await review.getByRole('button',{name:'Install into profile'}).click();
    const row=panel.locator('[data-stremio-source-id="3"]');
    await row.waitFor();
    await row.locator('[data-health="not-checked"]').filter({hasText:'Not checked'}).waitFor();
    assert.deepEqual((await calls()).find(a=>a.kind==='install'),{kind:'install',reviewId:3});
    assert.equal(await row.getByRole('button',{name:'Browse catalogues'}).count(),0);
    await row.getByRole('button',{name:'Disable',exact:true}).click();
    await row.getByRole('button',{name:'Enable',exact:true}).waitFor();
    await row.locator('[data-health="disabled"]').waitFor();
    assert.equal(await row.getByRole('button',{name:'Browse catalogues'}).count(),0);
    await row.getByRole('button',{name:'Enable',exact:true}).click();
    await row.getByRole('button',{name:'Disable',exact:true}).waitFor();
    const profiles=panel.locator('[data-ui="stremio-profile-management"]');
    const profileName=profiles.getByLabel('Profile name',{exact:true});
    assert.equal(await profileName.inputValue(),'Default');
    await profiles.getByLabel('New profile name',{exact:true}).fill('Second');
    await profiles.getByRole('button',{name:'Create profile',exact:true}).click();
    const active=profiles.getByRole('combobox',{name:'Active addon profile',exact:true});
    await active.locator('option').filter({hasText:'Second'}).waitFor({state:'attached'});
    await active.selectOption({label:'Second'});
    await panel.getByText('No addons installed for this profile.').waitFor();
    assert.equal(await row.count(),0);
    await inspect();
    await review.getByRole('button',{name:'Install into profile'}).click();
    const secondRow=panel.locator('[data-stremio-source-id="5"]');
    await secondRow.waitFor();
    assert.equal(await profileName.inputValue(),'Second');
    await profileName.fill('Default');
    await profiles.getByRole('button',{name:'Rename active profile',exact:true}).click();
    await panel.getByRole('alert').filter({hasText:'A profile already uses that name.'}).waitFor();
    assert.equal(await profileName.inputValue(),'Default','duplicate-name failure retains the draft');
    await secondRow.waitFor();
    await profileName.fill('Renamed');
    await profiles.getByRole('button',{name:'Rename active profile',exact:true}).click();
    await active.locator('option').filter({hasText:'Renamed'}).waitFor({state:'attached'});
    await secondRow.waitFor();
    await active.selectOption({label:'Default'});
    await row.waitFor();
    assert.equal(await secondRow.count(),0);
    const scoped=await page.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='install'));
    assert.deepEqual(scoped.map(a=>[a.profileId,a.action.reviewId]),[[1,3],[4,5]]);
    await profiles.getByText('Delete an inactive profile',{exact:true}).click();
    await profiles.getByRole('combobox',{name:'Profile to delete',exact:true}).selectOption({label:'Renamed'});
    const deletion=profiles.getByRole('button',{name:'Delete profile',exact:true});
    assert.equal(await deletion.isEnabled(),false);
    await profiles.getByLabel('Confirm profile name',{exact:true}).fill('Renamed');
    await deletion.click({delay:100});
    assert.equal(await active.locator('option').filter({hasText:'Renamed'}).count(),1,'short pointer hold leaves profile intact');
    await deletion.click({delay:1400});
    await active.locator('option').filter({hasText:'Renamed'}).waitFor({state:'detached'});
    await row.waitFor();
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await page.getByRole('button',{name:'App settings',exact:true}).first().click();
    assert.equal(await appSettings.locator('[data-stremio-source-id]').count(),0);
    await appSettings.getByRole('button',{name:'Manage Watch addons',exact:true}).click();
    await row.waitFor();
    await row.getByRole('button',{name:'Remove',exact:true}).click();
    await panel.getByText('No addons installed for this profile.').waitFor();
    const account=panel.locator('[data-ui="stremio-account-import"]');
    async function signIn(provider){
      await account.getByRole('combobox',{name:'Import provider',exact:true}).selectOption(provider);
      await account.getByLabel('Account email',{exact:true}).fill('fixture@example.org');
      await account.getByLabel('Account password',{exact:true}).fill('synthetic-password');
      await account.getByRole('button',{name:'Log in',exact:true}).click();
    }
    async function reviewAccount(){
      const candidates=account.locator('[data-import-phase="candidates"]');
      await candidates.waitFor();
      assert.equal(await candidates.getByRole('button',{name:'Import selected addons',exact:true}).isEnabled(),false);
      await candidates.getByRole('button',{name:'Select available addons',exact:true}).click();
      await candidates.getByRole('button',{name:'Import selected addons',exact:true}).click();
    }
    await page.evaluate(()=>{
      const f=window.__stremioFixture;f.visibleImportReview=false;
      new MutationObserver(()=>{if(document.querySelector('[data-import-phase="review"]'))f.visibleImportReview=true;}).observe(document.body,{childList:true,subtree:true});
    });
    await signIn('stremio');
    await account.locator('[data-import-phase="candidates"]').waitFor();
    const candidateLogo=account.locator('[data-ui="addon-logo"] img');
    await candidateLogo.waitFor();
    assert.ok(await candidateLogo.evaluate(async img=>{await img.decode();return img.naturalWidth>0&&img.referrerPolicy==='no-referrer';}));
    assert.equal((await account.innerText()).includes('synthetic-password'),false);
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('synthetic-password')),false);
    assert.equal((await calls()).some(a=>a.kind==='import-review'||a.kind==='import-apply'),false);
    await reviewAccount();
    await panel.getByText('Unavailable fixture · Manifest request failed; check the connection and retry',{exact:true}).waitFor();
    await panel.getByText('1 Continue watching entries imported from Stremio.',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===window.__stremioFixture.active).history.find(row=>row.importedStremio)?.progress.videoId),'tt90123:2:3');
    await panel.locator('[data-stremio-source-id]').filter({hasText:'Account film addon'}).waitFor();
    await panel.getByRole('button',{name:'Retry failed addons',exact:true}).click();
    await panel.locator('[data-stremio-source-id]').filter({hasText:'Recovered fixture'}).waitFor();
    assert.equal((await calls()).filter(a=>a.kind==='import-connect').length,1);
    await page.evaluate(()=>{window.__stremioFixture.nuvioMultipleProfiles=true;});
    await signIn('nuvio');
    const remote=account.getByRole('combobox',{name:'Nuvio profile',exact:true});
    await remote.waitFor();
    assert.equal(await remote.locator('option[value="1"]').evaluate(option=>option.disabled),true);
    assert.equal(await remote.locator('option[value="2"]').evaluate(option=>option.disabled),true);
    assert.equal(await remote.locator('option[value="4"]').evaluate(option=>option.disabled),false);
    await remote.selectOption('3');
    await reviewAccount();
    const imported=panel.locator('[data-stremio-source-id]').filter({hasText:'Nuvio audio fixture'});
    await imported.waitFor();
    assert.ok((await imported.innerText()).includes('Disabled'));
    const installedLogo=imported.locator('[data-ui="addon-logo"] img');
    await installedLogo.scrollIntoViewIfNeeded();
    assert.ok(await installedLogo.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
    assert.equal(await page.evaluate(()=>window.__stremioFixture.visibleImportReview),false,'neither account import exposes an intermediate review confirmation');
    const originalAddonViewport=page.viewportSize();
    for(const width of [1280,900,440]){
      await page.setViewportSize({width,height:originalAddonViewport.height});
      await imported.scrollIntoViewIfNeeded();
      const layout=await imported.evaluate(node=>{
        const box=node.getBoundingClientRect(),identity=node.querySelector('.tsugi-watch-addon-identity'),copy=identity.querySelector('.tsugi-watch-addon-copy'),logo=identity.querySelector('[data-ui="addon-logo"]'),actions=node.querySelector('.tsugi-watch-addon-actions');
        const i=identity.getBoundingClientRect(),c=copy.getBoundingClientRect(),l=logo.getBoundingClientRect(),a=actions.getBoundingClientRect();
        return {width:box.width,identity:i.width,copy:c.width,logo:l.width,gap:c.left-l.right,actionsBelow:a.top>=i.bottom-1,actionsBeside:a.left>=i.right-1,contained:node.scrollWidth<=node.clientWidth+1&&actions.scrollWidth<=actions.clientWidth+1&&copy.scrollWidth<=copy.clientWidth+1,controls:actions.querySelectorAll('button').length};
      });
      assert.ok(layout.identity>=Math.min(220,layout.width)-1&&layout.copy>=Math.min(160,Math.max(0,layout.identity-48))-1&&layout.logo===36&&layout.gap>=11&&layout.contained&&(layout.actionsBelow||layout.actionsBeside)&&layout.controls===5,'addon identity stays readable and actions remain contained at '+width+'px: '+JSON.stringify(layout));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-installed-addon-layout-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize(originalAddonViewport);
    await imported.scrollIntoViewIfNeeded();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-installed-addon-logos.png'),animations:'disabled'});
    await panel.locator('[data-stremio-source-id]').first().filter({hasText:'Nuvio audio fixture'}).waitFor();
    const accountFilm=panel.locator('[data-stremio-source-id]').filter({hasText:'Account film addon'});
    await accountFilm.getByRole('button',{name:'Move up',exact:true}).click();
    await panel.locator('[data-stremio-source-id]').first().filter({hasText:'Account film addon'}).waitFor();
    const providerCalls=(await calls()).filter(a=>a.kind.startsWith('import-')).map(a=>a.kind);
    assert.deepEqual(providerCalls,['import-connect','import-review','import-apply','import-retry','import-connect','import-nuvio-profile','import-review','import-apply']);
    await page.evaluate(()=>{
      const f=window.__stremioFixture,profile=f.profiles.find(p=>p.profileId===f.active);
      const manifest=profile.sources[0].manifest;
      profile.sources=Array.from({length:128},(_,index)=>({sourceId:1000+index,enabled:index%3!==0,
        manifest:{...manifest,name:'Capacity fixture '+index}}));
    });
    await panel.getByRole('button',{name:'Refresh installed addons',exact:true}).click();
    await panel.locator('[data-stremio-source-id="1127"]').waitFor();
    assert.equal(await panel.locator('[data-stremio-source-id]').count(),128);
    assert.equal(await panel.locator('[data-stremio-source-id]').first().getAttribute('data-stremio-source-id'),'1000');
    await panel.locator('[data-stremio-source-id="1127"]').scrollIntoViewIfNeeded();
    assert.ok(await dialog.getByRole('button',{name:'Close',exact:true}).evaluate(button=>{
      const r=button.getBoundingClientRect(),d=button.closest('dialog').getBoundingClientRect();
      return r.top>=d.top&&r.bottom<=d.bottom&&button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }),'close remains reachable even after scrolling a full addon stack');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-addon-manager-close.png'),animations:'disabled'});
    console.log('Stremio/Nuvio account import, profile isolation, single-action import, manifest diagnostics and large source/catalogue limits passed');
  }finally{await page.close();}
  // A fresh Reader-first user never needs a movie credential.
  const readerFirst=await browser.newPage({viewport:{width:1440,height:900}});
  try{
    await readerFirst.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await readerFirst.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')(false);window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:false,accountProvider:null};'});
    await readerFirst.goto(origin);
    const gate=readerFirst.locator('[data-ui="watch-required-setup"]');
    const purpose=gate.getByRole('combobox',{name:'Use Tsugi for',exact:true});
    await purpose.waitFor();
    await purpose.focus();
    assert.ok(await purpose.evaluate(node=>document.activeElement===node),'keyboard reaches the startup choice');
    await purpose.selectOption('read');
    await gate.getByRole('heading',{name:'Manga & Books',exact:true}).waitFor();
    assert.equal(await gate.getAttribute('data-setup-stage'),'reader');
    assert.equal(await gate.getByLabel('TMDB v3 API key',{exact:true}).count(),0);
    assert.equal(await gate.locator('[data-ui="watch-required-account"]').count(),0);
    await readerFirst.setViewportSize({width:390,height:844});
    assert.ok(await gate.getByRole('button',{name:'Enter Manga & Books',exact:true}).isEnabled());
    const compact=await gate.evaluate(node=>{
      const panel=node.querySelector('.tsugi-required-panel'),select=node.querySelector('.tsugi-setup-purpose'),button=node.querySelector('[data-ui="reader-first-entry"]');
      const p=panel.getBoundingClientRect(),s=select.getBoundingClientRect(),b=button.getBoundingClientRect();
      return {contained:node.scrollWidth<=node.clientWidth+1&&panel.scrollWidth<=panel.clientWidth+1&&s.left>=p.left&&s.right<=p.right+1&&b.left>=p.left&&b.right<=p.right+1,selectHeight:s.height,buttonHeight:b.height};
    });
    assert.ok(compact.contained&&compact.selectHeight>=44&&compact.buttonHeight>=44,'compact Reader setup keeps the controls visible and usable: '+JSON.stringify(compact));
    if(screenshotDir)await readerFirst.screenshot({path:join(screenshotDir,'reader-first-setup-390.png'),animations:'disabled'});
    await readerFirst.setViewportSize({width:1440,height:900});
    await purpose.selectOption('watch');
    await gate.getByLabel('TMDB v3 API key',{exact:true}).waitFor();
    await purpose.selectOption('read');
    await gate.getByRole('button',{name:'Enter Manga & Books',exact:true}).click();
    const read=readerFirst.locator('[data-page="read"]');
    await read.waitFor({state:'visible'});
    assert.deepEqual(await readerFirst.evaluate(()=>({
      reader:JSON.parse(localStorage.getItem('tsugi-reader-first-v1')),
      startup:JSON.parse(localStorage.getItem('tsugi-startup-area-v1')),
      introduction:JSON.parse(localStorage.getItem('tsugi-onboarding-complete-v1')),
      authenticated:window.__stremioFixture.calls.some(a=>['tmdb-connect','import-connect'].includes(a.action?.kind)),
    })),{reader:true,startup:'read',introduction:true,authenticated:false});
    await read.getByRole('button',{name:'Books',exact:true}).click();
    await readerFirst.locator('[data-page="books"]').waitFor({state:'visible'});
    await readerFirst.reload();
    await read.waitFor({state:'visible'});
    assert.equal(await gate.count(),0,'Reader-first preference survives restarting the app');
    assert.equal(await readerFirst.evaluate(()=>window.__stremioFixture.calls.some(a=>a.action?.kind==='watch-setup-status')),false);
    await readerFirst.setViewportSize({width:1440,height:900});
    await readerFirst.evaluate(()=>localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('welcome')));
    await readerFirst.reload();
    await readerFirst.locator('[data-page="desktop-landing"]').waitFor({state:'visible'});
    assert.equal(await gate.count(),0,'changing the startup workspace does not reinstate the global Watch gate');
    await readerFirst.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=readerFirst.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"] [data-profile-id="1"]').click();
    await watch.locator('[data-ui="watch-required-setup"]').getByLabel('TMDB v3 API key',{exact:true}).waitFor();
    assert.equal(await watch.getByRole('combobox',{name:'Use Tsugi for',exact:true}).count(),0,'the Reader choice never bypasses the per-profile Watch gate');
    assert.deepEqual(await readerFirst.evaluate(()=>window.__stremioFixture.profiles[0].watchSetup),{tmdbConnected:false,accountProvider:null});
    const watchGate=watch.locator('[data-ui="watch-required-setup"]');
    await watchGate.getByLabel('TMDB v3 API key',{exact:true}).fill('00000000000000000000000000000000');
    await watchGate.getByRole('button',{name:'Validate and save key',exact:true}).click();
    await watchGate.getByRole('combobox',{name:'Import provider',exact:true}).selectOption('aiostreams');
    await watchGate.getByLabel('Configured manifest URL',{exact:true}).fill('https://example.invalid/private-fixture/manifest.json?token=fixture');
    await watchGate.getByRole('checkbox',{name:'I trust this addon host and want Tsugi to contact it.',exact:true}).check();
    await watchGate.getByRole('button',{name:'Review addon',exact:true}).click();
    await watchGate.getByRole('button',{name:'Install into profile',exact:true}).click();
    const hubs=watch.locator('[data-ui="watch-hub-picker"]');
    await hubs.waitFor();
    assert.equal(await watchGate.count(),0,'later Watch setup completes normally');
    assert.equal(await readerFirst.evaluate(()=>window.__stremioFixture.profiles[0].sources.length),1);
    await hubs.locator('[data-watch-destination="standalone"]').click();
    await hubs.getByRole('button',{name:'Continue',exact:true}).click();
    const workspace=watch.locator('[data-ui="stremio-addon-settings"]');
    await workspace.locator('.tsugi-watch-home-topbar .tsugi-watch-heading-copy h3').waitFor();
    assert.equal(await workspace.getAttribute('data-watch-pane'),'home');
    await watch.locator('[data-ui="watch-hub-navigation"]').getByRole('button',{name:'Anime Hub',exact:true}).click();
    await watch.locator('[data-ui="stremio-addon-settings"][data-watch-pane="anime"]').waitFor();
    await watch.getByRole('navigation',{name:'Media sections'}).getByRole('button',{name:'Read',exact:true}).click();
    await read.waitFor({state:'visible'});
    assert.equal(await readerFirst.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-reader-first-v1'))),true);
    assert.equal(await readerFirst.evaluate(()=>JSON.stringify(localStorage).includes('private-fixture')),false);
    console.log('PASS: Reader-first entry, restart, later native Watch setup, Movies & TV, Anime Hub and return to Reader.');
  }finally{await readerFirst.close();}
  const readerUnprepared=await browser.newPage({viewport:{width:390,height:844}});
  try{
    await readerUnprepared.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await readerUnprepared.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')(false);window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:false,accountProvider:null};'});
    await readerUnprepared.goto(origin+'/?readerSetup');
    const gate=readerUnprepared.locator('[data-ui="watch-required-setup"]');
    await gate.getByRole('combobox',{name:'Use Tsugi for',exact:true}).selectOption('read');
    await gate.getByRole('button',{name:'Enter Manga & Books',exact:true}).click();
    const setup=readerUnprepared.locator('[data-page="read-setup"]');
    await setup.getByRole('button',{name:'Open local books',exact:true}).click();
    await readerUnprepared.locator('[data-page="books"]').waitFor({state:'visible'});
    assert.equal(await readerUnprepared.evaluate(()=>window.__stremioFixture.calls.some(a=>['tmdb-connect','import-connect'].includes(a.action?.kind))),false);
  }finally{await readerUnprepared.close();}
  // Watch-first users still need native verification; an introduction flag or
  // preferred startup area alone does not establish credentials.
  const requiredSetup=await browser.newPage({viewport:{width:1440,height:900}});
  try{
    await requiredSetup.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await requiredSetup.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:false,accountProvider:null};'});
    await requiredSetup.goto(origin);
    const gate=requiredSetup.locator('[data-ui="watch-required-setup"]');
    await gate.getByLabel('TMDB v3 API key',{exact:true}).waitFor();
    assert.deepEqual(await gate.locator('.tsugi-required-art').evaluate(async node=>{
      const match=getComputedStyle(node,'::before').backgroundImage.match(/url\(["']?([^"')]+)["']?\)/);
      if(!match)throw new Error('Missing setup artwork');
      const image=new Image();image.src=match[1];await image.decode();
      return {path:new URL(image.src).pathname,width:image.naturalWidth,height:image.naturalHeight};
    }),{path:'/design/launch/launch-purple.jpg',width:2048,height:1152});
    await gate.getByRole('heading',{name:'Connect your TMDB account.',exact:true}).waitFor();
    assert.equal(await gate.getAttribute('data-setup-stage'),'tmdb');
    assert.equal(await gate.locator('.tsugi-required-masthead [data-ui="tsugi-brand"]').count(),1);
    assert.deepEqual(await gate.locator('.tsugi-setup-benefits strong').allTextContents(),['Full metadata','High-quality artwork','Better recommendations']);
    assert.equal(await gate.locator('.tsugi-required-steps li[aria-current="step"]').innerText(),'01 · TMDB');
    assert.equal(await gate.getByLabel('TMDB v3 API key',{exact:true}).getAttribute('type'),'password');
    assert.equal(await gate.getByRole('link',{name:'Get a TMDB API key',exact:true}).getAttribute('href'),'https://www.themoviedb.org/settings/api');
    assert.ok(await gate.getByRole('button',{name:'Validate and save key',exact:true}).isDisabled());
    const assertSetupGeometry=async(wide)=> {
      const geometry=await gate.evaluate(node=>{
        const r=node.getBoundingClientRect(),p=node.querySelector('.tsugi-required-panel').getBoundingClientRect(),a=node.querySelector('.tsugi-required-art'),art=a.getBoundingClientRect(),submit=node.querySelector('button[type="submit"]').getBoundingClientRect();
        const masthead=node.querySelector('.tsugi-required-masthead').getBoundingClientRect(),win=document.querySelector('[data-ui="window-controls"]').getBoundingClientRect();
        return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,client:node.clientWidth,scroll:node.scrollWidth,width:innerWidth,height:innerHeight,panel:p.toJSON(),art:art.toJSON(),submit:submit.toJSON(),masthead:masthead.toJSON(),windowControls:win.toJSON(),blur:getComputedStyle(a,'::before').filter,formFilter:getComputedStyle(node.querySelector('form')).filter,headerFilter:getComputedStyle(node.querySelector('.tsugi-required-masthead')).filter};
      });
      assert.ok(Math.abs(geometry.top)<=2&&Math.abs(geometry.left)<=2&&geometry.bottom>=geometry.height-1&&geometry.art.top<=0&&geometry.art.bottom>=geometry.bottom&&geometry.art.left<=geometry.left&&geometry.art.right>=geometry.right,'purple artwork fills actual viewport without bottom bar: '+JSON.stringify(geometry));
      assert.equal(geometry.blur,'blur(28px)');
      assert.equal(geometry.formFilter,'none');
      assert.equal(geometry.headerFilter,'none');
      assert.ok(geometry.panel.left>=geometry.left&&geometry.panel.right<=geometry.right+1&&geometry.panel.top>=geometry.windowControls.bottom&&geometry.scroll<=geometry.client+1,'setup panel contained and clear of window buttons');
      if(wide)assert.ok(geometry.panel.left>=geometry.width*.42&&geometry.submit.bottom<=geometry.height-12,'reference right-aligned panel and reachable submit at desktop size: '+JSON.stringify(geometry));
    };
    // The real startup transition briefly scales the root and native-button
    // overlay together. Measure the final geometry, not an animation frame.
    await requiredSetup.locator('#splash').waitFor({state:'detached'});
    await requiredSetup.locator('#root:not([data-arriving])').waitFor({state:'attached'});
    await assertSetupGeometry(true);
    if(screenshotDir)await requiredSetup.screenshot({path:join(screenshotDir,'watch-purple-first-launch.png'),animations:'disabled'});
    await requiredSetup.setViewportSize({width:480,height:640});
    await assertSetupGeometry(false);
    await gate.getByRole('button',{name:'Validate and save key',exact:true}).scrollIntoViewIfNeeded();
    if(screenshotDir)await requiredSetup.screenshot({path:join(screenshotDir,'watch-tmdb-setup-compact.png'),animations:'disabled'});
    await requiredSetup.setViewportSize({width:1440,height:900});
    await requiredSetup.evaluate(()=>window.scrollTo(0,0));
    assert.equal(await requiredSetup.locator('[data-page="desktop-landing"]').count(),0);
    assert.equal(await requiredSetup.locator('[data-page="direct-watch"]').count(),0);
    await requiredSetup.keyboard.press('Escape');
    await gate.getByLabel('TMDB v3 API key',{exact:true}).fill('invalid');
    await gate.getByRole('button',{name:'Validate and save key',exact:true}).click();
    await gate.getByRole('alert').waitFor();
    assert.equal(await gate.getByLabel('TMDB v3 API key',{exact:true}).inputValue(),'invalid','failed validation keeps the masked input available for retry');
    assert.ok(await gate.getByRole('button',{name:'Validate and save key',exact:true}).isEnabled());
    await gate.getByLabel('TMDB v3 API key',{exact:true}).fill('00000000000000000000000000000000');
    await gate.getByRole('button',{name:'Validate and save key',exact:true}).click();
    await gate.getByLabel('Import provider',{exact:true}).waitFor();
    assert.equal(await gate.getAttribute('data-setup-stage'),'sources');
    assert.equal(await gate.locator('.tsugi-required-steps li[aria-current="step"]').innerText(),'02 · Streaming sources');
    assert.equal(await gate.locator('.tsugi-required-steps li[data-complete]').count(),1);
    assert.equal(await gate.locator('.tsugi-setup-benefits').count(),0);
    if(screenshotDir)await requiredSetup.screenshot({path:join(screenshotDir,'watch-streaming-source-setup.png'),animations:'disabled'});
    await gate.getByLabel('Account email',{exact:true}).fill('fixture@example.org');
    await gate.getByLabel('Account password',{exact:true}).fill('synthetic-password');
    await gate.getByRole('button',{name:'Log in',exact:true}).click();
    await gate.getByRole('button',{name:'Select available addons',exact:true}).click();
    await gate.getByRole('button',{name:'Import selected addons',exact:true}).click();
    await gate.getByRole('button',{name:'Retry failed addons',exact:true}).click();
    await requiredSetup.locator('[data-page="desktop-landing"]').waitFor();
    assert.equal(await requiredSetup.evaluate(()=>JSON.stringify(localStorage).includes('00000000000000000000000000000000')),false);
    assert.equal(await requiredSetup.evaluate(()=>JSON.stringify(localStorage).includes('synthetic-password')),false);
  }finally{await requiredSetup.close();}
  const directSetup=await browser.newPage({viewport:{width:1440,height:900}});
  try{
    await directSetup.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await directSetup.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:true,accountProvider:null};'});
    await directSetup.goto(origin);
    const gate=directSetup.locator('[data-ui="watch-required-setup"]');
    await gate.getByRole('combobox',{name:'Import provider',exact:true}).selectOption('aiostreams');
    await gate.locator('[data-ui="watch-direct-addon-setup"]').waitFor({state:'visible'});
    await directSetup.setViewportSize({width:390,height:844});
    const compactDirect = await gate.evaluate(node=>{
      const form=node.querySelector('[data-ui="watch-direct-addon-setup"]');
      const checkbox=form.querySelector('input[type="checkbox"]');
      const label=checkbox.closest('label');
      const steps=[...node.querySelectorAll('.tsugi-required-steps li')].map(step=>step.getBoundingClientRect().toJSON());
      return {scroll:form.scrollWidth,client:form.clientWidth,consentDisplay:getComputedStyle(label).display,consentHeight:label.getBoundingClientRect().height,fieldHeight:form.querySelector('input[type="password"]').getBoundingClientRect().height,steps};
    });
    assert.ok(compactDirect.scroll<=compactDirect.client+1&&compactDirect.consentDisplay==='flex'&&compactDirect.consentHeight>=40&&compactDirect.fieldHeight>=44&&compactDirect.steps.length===2&&compactDirect.steps[1].top>=compactDirect.steps[0].bottom,'compact source setup keeps readable consent, inputs and steps: '+JSON.stringify(compactDirect));
    if(screenshotDir)await directSetup.screenshot({path:join(screenshotDir,'p4-watch-direct-addon-setup-390.png'),animations:'disabled'});
    await directSetup.setViewportSize({width:1440,height:900});
    await gate.getByLabel('Configured manifest URL',{exact:true}).fill('https://example.invalid/private-fixture/manifest.json?token=fixture');
    await gate.getByRole('checkbox',{name:'I trust this addon host and want Tsugi to contact it.',exact:true}).check();
    await gate.getByRole('button',{name:'Review addon',exact:true}).click();
    await gate.getByRole('button',{name:'Install into profile',exact:true}).click();
    await directSetup.locator('[data-page="desktop-landing"]').waitFor();
    assert.equal(await directSetup.evaluate(()=>window.__stremioFixture.profiles[0].sources.length),1,'direct configured addon completes setup without an account');
    assert.equal(await directSetup.evaluate(()=>window.__stremioFixture.calls.some(a=>a.action?.kind==='import-connect')),false);
    assert.equal(await directSetup.evaluate(()=>JSON.stringify(localStorage).includes('private-fixture')),false);
    console.log('PASS: configured AIOStreams addon completes setup without an account.');
  }finally{await directSetup.close();}
  const rememberedLaunch=await browser.newPage({viewport:{width:1440,height:900}});
  try{
    await rememberedLaunch.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await rememberedLaunch.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();localStorage.setItem("tsugi-startup-area-v1",JSON.stringify("auto"));localStorage.setItem("tsugi-remembered-watch-profile-v1","1");localStorage.setItem("tsugi-streaming-destination-v1",JSON.stringify("home"));'});
    await rememberedLaunch.goto(origin);
    const watch=rememberedLaunch.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-badge"]').waitFor();
    assert.equal(await watch.locator('[data-ui="watch-profile-picker"]').count(),0,'automatic startup restores a verified native profile');
    assert.equal(await watch.locator('[data-ui="stremio-addon-settings"]').getAttribute('data-watch-pane'),'home');
    console.log('PASS: persisted streaming workspace and profile restore on launch.');
  }finally{await rememberedLaunch.close();}
  const firstLaunch=await browser.newPage({viewport:{width:1440,height:900}});
  try{
    await firstLaunch.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await firstLaunch.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();localStorage.removeItem("tsugi-watch-appearance-v1:1");localStorage.removeItem("tsugi-onboarding-complete-v1");localStorage.setItem("tsugi.landscape.local-only","true");localStorage.setItem("tsugi-discord-presence-v1",JSON.stringify({enabled:true,applicationId:"123456789012345678",privateMode:false,media:{video:true,music:true,manga:true,books:true}}));'});
    await firstLaunch.goto(origin,{waitUntil:'domcontentloaded'});
    await firstLaunch.getByRole('navigation',{name:'Media sections'}).waitFor();
    assert.equal(await firstLaunch.getByRole('dialog').count(),0);
    await firstLaunch.getByRole('button',{name:'Introduction',exact:true}).click();
    await firstLaunch.getByRole('button',{name:'Set up addons',exact:true}).click();
    const setup=firstLaunch.getByRole('dialog',{name:'Set up your addon profile',exact:true});
    const picker=setup.locator('[data-ui="watch-profile-picker"]');
    await picker.getByRole('button',{name:'Default 0 addons',exact:true}).waitFor();
    assert.equal(await setup.locator('[data-ui="stremio-addon-settings"]').count(),0);
    if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await firstLaunch.screenshot({path:join(screenshotDir,'watch-profile-picker.png'),animations:'disabled'});}
    await picker.getByRole('button',{name:'Create profile',exact:true}).click();
    await picker.getByLabel('Profile name',{exact:true}).fill('Cinema');
    await picker.getByRole('button',{name:'Create and continue',exact:true}).click();
    const manager=setup.locator('[data-ui="stremio-addon-settings"]');
    await manager.getByRole('button',{name:'Stremio import',exact:true}).click();
    await manager.getByRole('heading',{name:'Connect Stremio',exact:true}).waitFor();
    await manager.getByRole('button',{name:'Nuvio import',exact:true}).click();
    await manager.getByRole('heading',{name:'Connect Nuvio',exact:true}).waitFor();
    await manager.getByRole('button',{name:'Add addon',exact:true}).click();
    await manager.getByLabel('Configured manifest URL').waitFor();
    await manager.getByRole('navigation',{name:'Watch settings',exact:true}).getByRole('button',{name:'Your addons',exact:true}).click();
    await manager.getByRole('heading',{name:'Installed addons',exact:true}).waitFor();
    assert.equal(await manager.getByRole('button',{name:'Source order',exact:true}).count(),0,'source priority is managed in the installed addon list');
    await manager.getByText('Sources are tried in this order. Use the arrows to change their priority.',{exact:true}).waitFor();
    await manager.getByRole('button',{name:'Switch profile',exact:true}).click();
    await picker.getByRole('button',{name:'Cinema 0 addons',exact:true}).waitFor();
    await picker.getByRole('button',{name:'Default 0 addons',exact:true}).click();
    await manager.getByRole('heading',{name:'Watch settings',exact:true}).waitFor();
    const requests=await firstLaunch.evaluate(()=>window.__stremioFixture.calls);
    assert.ok(requests.every(a=>['profile-list','profile-create','profile-switch'].includes(a.kind)||(a.kind==='profile-request'&&['list','watch-setup-status','poster-pattern-status'].includes(a.action.kind))));
    await manager.locator('.tsugi-watch-settings-nav').getByRole('button',{name:'Anime',exact:true}).click();
    const setupAnime=manager.locator('[data-ui="mal-anime-library"]');
    const setupAnimePanel=setupAnime.locator('[data-ui="mal-collection"]');
    const setupXml='<myanimelist><anime><series_animedb_id>700</series_animedb_id><series_title>Onboarding anime</series_title><series_type>Movie</series_type><series_episodes>1</series_episodes><my_status>Plan to Watch</my_status><my_watched_episodes>0</my_watched_episodes><my_score>0</my_score></anime></myanimelist>';
    await setupAnimePanel.getByLabel('Choose MyAnimeList export',{exact:true}).setInputFiles({name:'animelist.xml',mimeType:'application/xml',buffer:Buffer.from(setupXml)});
    const setupPreview=setupAnimePanel.locator('[data-ui="mal-import-preview"]');
    await setupPreview.getByRole('button',{name:'Import reviewed list',exact:true}).click();
    const setupRow=setupAnimePanel.locator('[data-mal-id="700"]');
    await setupRow.waitFor();assert.equal(await setupRow.evaluate(node=>node.tagName),'DIV');
    await setupRow.locator('xpath=..').getByRole('button',{name:'Remove',exact:true}).click();
    await setupAnimePanel.getByRole('button',{name:'Confirm removal',exact:true}).click();
    await setupRow.waitFor({state:'detached'});
    await setupAnime.locator('[data-ui="anime-connection-shortcuts"]').getByRole('button',{name:/Refract/}).click();
    const setupRefract=setupAnime.locator('[data-ui="watch-refract"]');
    await setupRefract.getByLabel('Refract API key',{exact:true}).fill('rfk_fixture-only');
    await setupRefract.getByRole('button',{name:'Verify and connect',exact:true}).click();
    await setupRefract.getByText('Fixture member',{exact:true}).waitFor();
    await setupRefract.getByRole('button',{name:'Disconnect',exact:true}).click();
    await setupRefract.getByRole('button',{name:'Confirm disconnect',exact:true}).click();
    await setupRefract.getByRole('button',{name:'Verify and connect',exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>JSON.stringify(localStorage).includes('rfk_fixture-only')),false);
    await setup.getByRole('button',{name:'Appearance',exact:true}).click();
    const intro=firstLaunch.getByRole('dialog',{name:'Make Tsugi yours',exact:true});
    await intro.getByRole('button',{name:'Set up addons',exact:true}).waitFor();
    await intro.locator('[data-ui="first-launch-connections"]').getByRole('button',{name:'Set up Anime and Watch connections',exact:true}).waitFor();
    const mangaIntro=intro.getByRole('button',{name:'Import manga list',exact:true});
    if(await mangaIntro.count()){
      await mangaIntro.click();
      const mangaPanel=intro.locator('[data-ui="mal-manga-library"] [data-ui="mal-collection"]');
      const mangaXml='<myanimelist><manga><manga_mangadb_id>701</manga_mangadb_id><manga_title>Onboarding manga</manga_title><my_status>Reading</my_status><my_read_chapters>2</my_read_chapters></manga></myanimelist>';
      await mangaPanel.getByLabel('Choose MyAnimeList export',{exact:true}).setInputFiles({name:'mangalist.xml',mimeType:'application/xml',buffer:Buffer.from(mangaXml)});
      await mangaPanel.getByRole('button',{name:'Import reviewed list',exact:true}).click();
      const mangaRow=mangaPanel.locator('[data-mal-id="701"]');await mangaRow.waitFor();
      assert.equal(await mangaRow.evaluate(node=>node.tagName),'DIV');
      assert.equal(await firstLaunch.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-mal-manga-v1')).entries[0].malId),701);
      await mangaRow.locator('xpath=..').getByRole('button',{name:'Remove',exact:true}).click();
      await mangaPanel.getByRole('button',{name:'Confirm removal',exact:true}).click();
      await mangaRow.waitFor({state:'detached'});
    }
    console.log('PASS: First-launch optional MAL anime import and Refract connection; appearance introduces Anime Hub and Reader collections.');
    await intro.getByRole('button',{name:'Skip for now',exact:true}).click();
    await intro.waitFor({state:'hidden'});
    assert.equal(await firstLaunch.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-onboarding-complete-v1'))),true);
    await firstLaunch.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=firstLaunch.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-hub-picker"]').waitFor();
    assert.equal(await watch.locator('[data-ui="watch-profile-picker"]').count(),0);
    const chooserAnimeIcon=watch.locator('[data-watch-destination="anime"] [data-rail-glyph="anime"]');
    const chooserAnimePath=await chooserAnimeIcon.locator('path').getAttribute('d');
    assert.equal(await chooserAnimeIcon.getAttribute('data-tsugi-icon'),'ToriiGate','the chooser uses the approved Torii gate');
    assert.equal(await chooserAnimeIcon.getAttribute('stroke'),'currentColor');
    await watch.locator('[data-ui="watch-hub-picker"] [data-watch-destination="standalone"]').click();
    await watch.locator('[data-ui="watch-hub-picker"]').getByRole('button',{name:'Continue',exact:true}).click();
    const firstLaunchHomeHeading=watch.locator('.tsugi-watch-home-topbar .tsugi-watch-heading-copy h3');
    await firstLaunchHomeHeading.waitFor();
    assert.equal(await firstLaunchHomeHeading.innerText(),'Movies & TV / Home','the Home heading remains accessible');
    assert.equal(await watch.locator('.tsugi-watch-home-topbar .tsugi-watch-header-brand').count(),0,'the shared rail owns the only visible product wordmark');
    assert.equal(await firstLaunchHomeHeading.evaluate(node=>getComputedStyle(node.parentElement).clipPath),'inset(50%)','the Home heading does not paint over the cinematic backdrop');
    // Search and refresh mount through portals after the hub opens.
    const rail=watch.locator('.tsugi-watch-shared-rail');
    const toggle=rail.locator('[data-ui="tsugi-rail-toggle"]');
    const checkToggle=async()=>assert.ok(await toggle.evaluate(node=>{
      const style=getComputedStyle(node);
      return style.borderStyle==='none'&&style.boxShadow==='none'&&
        style.backgroundColor==='rgba(0, 0, 0, 0)'&&node.offsetWidth===32&&node.offsetHeight===32&&
        node.closest('[data-ui="tsugi-shared-rail-footer"]')?.lastElementChild===node&&node.querySelector('svg').getBoundingClientRect().width===23;
    }),'sidebar toggle stays frameless, with a 32px target at the bottom');
    await checkToggle();
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.ok(await rail.evaluate(node=>{
      const center=el=>{const box=el.getBoundingClientRect();return box.left+box.width/2;};
      return Math.abs(center(node.querySelector('[data-ui="tsugi-rail-toggle"] svg'))-center(node.querySelector('[data-settings-scope=app]')))<=1;
    }),'collapsed footer icons share the same centerline');
    await toggle.click();
    await firstLaunch.waitForFunction(()=>Math.abs(document.querySelector('.tsugi-watch-shared-rail').getBoundingClientRect().width-(innerWidth<=760?Math.min(221,innerWidth*.52):innerWidth<=1300?232:270))<1);
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    await toggle.hover();
    await checkToggle();
    await toggle.click();
    await firstLaunch.waitForFunction(()=>Math.abs(document.querySelector('.tsugi-watch-shared-rail').getBoundingClientRect().width-72)<1);
    const tools=watch.locator('.watch-tools');
    assert.equal(await tools.getByRole('button',{name:'Motion',exact:true}).count(),0,'no production Motion entry');
    await tools.getByRole('button',{name:'Appearance',exact:true}).click();
    const panel=tools.getByRole('dialog');
    assert.equal(await panel.getByRole('switch',{name:'Show Stremio catalogues'}).getAttribute('aria-checked'),'false');
    assert.equal(await watch.locator('[data-home-catalogue]').count(),0);
    assert.equal(await panel.getByRole('button',{name:'Motion',exact:true}).count(),0,'no demonstration tab');
    assert.equal(await panel.locator('.demo').count(),0);
    const cardStyle=panel.getByRole('group',{name:'Row card style'});
    await cardStyle.getByRole('button',{name:'TV',exact:true}).click();
    assert.equal(await cardStyle.getByRole('button',{name:'TV',exact:true}).getAttribute('aria-pressed'),'true');
    const glide=cardStyle.locator('.glide');
    await firstLaunch.waitForFunction(()=>parseFloat(document.querySelector('.watch-panel .seg').style.getPropertyValue('--start'))>0);
    assert.ok(await glide.evaluate(el=>getComputedStyle(el).transitionProperty.includes('left')));
    await cardStyle.getByRole('button',{name:'Poster',exact:true}).click();
    await panel.getByRole('button',{name:'Close settings'}).click();
    await rail.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search movies & series',exact:true}).waitFor();
    // The approved hierarchy separates primary search, browsing, utilities and the real profile.
    const watchGlyphs=await rail.locator('.tsugi-watch-nav [data-rail-glyph]').evaluateAll(nodes=>nodes.map(node=>({name:node.getAttribute('data-rail-glyph'),fill:node.getAttribute('fill'),stroke:node.getAttribute('stroke')})));
    assert.deepEqual(watchGlyphs.map(g=>g.name),['search','home','discover','anime','tv','calendar','tv','heart','list','following','history','grid','settings'],'primary search precedes discovery/library groups, with Following before history and utilities last');
    assert.equal(await rail.getByRole('button',{name:'Asian Drama',exact:true}).locator('[data-rail-glyph]').getAttribute('data-rail-glyph'),'tv');
    assert.equal(await rail.getByRole('button',{name:'AMVs',exact:true}).count(),0,'new installs do not show AMVs without opt-in');
    assert.ok(watchGlyphs.every(g=>g.fill==='none'&&g.stroke==='currentColor'),'all navigation and utility icons match the reference outline family');
    const railAnimeIcon=rail.getByRole('button',{name:'Anime Hub',exact:true}).locator('[data-rail-glyph="anime"]');
    assert.equal(await railAnimeIcon.locator('path').getAttribute('d'),chooserAnimePath,'Anime Hub keeps the same outline icon in the chooser and rail');
    assert.equal(await railAnimeIcon.getAttribute('aria-hidden'),'true','the labelled button owns the icon’s accessible name');
    const switchGlyph=rail.locator('.tsugi-rail-profile').getByRole('button',{name:'Switch profile',exact:true}).locator('[data-rail-glyph="switch"]');
    assert.equal(await switchGlyph.count(),1,'profile switch uses the reference chevrons');
    assert.equal(await switchGlyph.getAttribute('fill'),'none');
    assert.equal(await switchGlyph.getAttribute('stroke'),'currentColor');
    assert.equal(await rail.locator('[data-ui="watch-profile-badge"] [data-rail-glyph="people"]').count(),1,'unconfigured profile uses the reference outline avatar');
    const homeSettings=watchHomeAppearance(watch);
    await homeSettings.open();
    const refreshGlyph=homeSettings.layout.getByRole('button',{name:'Refresh catalogues',exact:true}).locator('[data-movie-glyph="refresh"]');
    assert.equal(await refreshGlyph.count(),1,'refresh remains reachable in Appearance → Home layout');
    assert.equal(await refreshGlyph.getAttribute('fill'),'currentColor');
    assert.equal(await refreshGlyph.getAttribute('stroke'),'none');
    await homeSettings.close();
    async function watchSetting(name){
      const nav=watch.locator('[data-ui="watch-settings-navigation"]');
      if(!await nav.isVisible())await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Settings',exact:true}).click();
      const compact=nav.getByRole('combobox',{name:'Settings section',exact:true});
      if(await compact.isVisible())await compact.selectOption({label:name});
      else await nav.getByRole('button',{name,exact:true}).click();
    }
    await watchSetting('MyAnimeList XML');
    const settingsAnime=watch.locator('[data-ui="mal-anime-library"] [data-ui="mal-collection"]');
    await settingsAnime.getByLabel('Choose MyAnimeList export',{exact:true}).setInputFiles({name:'animelist.xml',mimeType:'application/xml',buffer:Buffer.from(setupXml)});
    await settingsAnime.getByRole('button',{name:'Import reviewed list',exact:true}).click();
    await settingsAnime.locator('div[data-mal-id="700"]').waitFor();
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Anime Hub',exact:true}).click();
    const settingsHubNav=watch.getByRole('navigation',{name:'Anime Hub sections',exact:true});
    await chooseAnimeSection(settingsHubNav,'My library');
    await settingsHubNav.getByRole('button',{name:'MyAnimeList',exact:true}).click();
    await watch.locator('[data-ui="mal-anime-library"] button[data-mal-id="700"]').waitFor();
    await watchSetting('MyAnimeList XML');
    const importedSettingsRow=settingsAnime.locator('div[data-mal-id="700"]');
    await importedSettingsRow.waitFor();
    await importedSettingsRow.locator('xpath=..').getByRole('button',{name:'Remove',exact:true}).click();
    await settingsAnime.getByRole('button',{name:'Confirm removal',exact:true}).click();
    await importedSettingsRow.waitFor({state:'detached'});
    console.log('PASS: Watch Settings exposes profile-local MyAnimeList XML import and shares the Anime Hub collection.');
    await watchSetting('Add addon');
    await watch.getByLabel('Configured manifest URL').fill('https://example.invalid/private-fixture/manifest.json?token=fixture');
    await watch.getByRole('checkbox').check();
    await watch.getByRole('button',{name:'Review addon',exact:true}).click();
    await watch.getByRole('button',{name:'Install into profile',exact:true}).click();
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Anime Hub',exact:true}).click();
    const anime=watch.locator('[data-ui="mal-anime-library"]');
    const animePanel=anime.locator('[data-ui="mal-collection"]');
    const hubNav=anime.getByRole('navigation',{name:'Anime Hub sections',exact:true});
    const openMal=async()=>{
      await chooseAnimeSection(hubNav,'My library');
      await hubNav.getByRole('button',{name:'MyAnimeList',exact:true}).click();
      await anime.getByRole('heading',{name:'Your anime list',exact:true}).waitFor();
    };
    const openMalImport=async()=>{
      await openMal();
      await anime.getByRole('button',{name:'Import list',exact:true}).click();
    };
    const hero=anime.locator('.tsugi-anime-hero');
    await hero.waitFor();
    const fallback=hero.locator('img.tsugi-design-illustration');
    assert.equal(await fallback.getAttribute('src'),'/design/anime/hero-kagezora.webp');
    await hero.getByRole('button',{name:'Enable external illustration',exact:true}).waitFor();
    await hero.getByRole('button',{name:'Next bundled illustration',exact:true}).click();
    assert.equal(await fallback.getAttribute('src'),'/design/anime/art-neon.webp');
    await hero.getByRole('button',{name:'Previous bundled illustration',exact:true}).click();
    assert.equal(await fallback.getAttribute('src'),'/design/anime/hero-kagezora.webp');
    const creditBounds=await hero.locator('[data-ui="landscape-artwork-controls"]').boundingBox();
    const carouselBounds=await hero.locator('.tsugi-anime-hero-controls').boundingBox();
    assert.ok(creditBounds&&carouselBounds,'Anime hero controls are visible');
    assert.ok(creditBounds.x+creditBounds.width<=carouselBounds.x||creditBounds.y+creditBounds.height<=carouselBounds.y,'Artwork attribution must not overlap carousel controls');
    await anime.locator('[data-ui="anime-connection-shortcuts"]').getByRole('button',{name:/MyAnimeList/}).waitFor();
    await openMalImport();
    await anime.locator('.tsugi-anime-import-guide').waitFor();
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-anime-import.png'),animations:'disabled'});
    const malFile=animePanel.getByLabel('Choose MyAnimeList export',{exact:true});
    const malPreview=animePanel.locator('[data-ui="mal-import-preview"]');
    await malFile.setInputFiles({name:'mangalist.xml',mimeType:'application/xml',buffer:Buffer.from('<myanimelist><manga/></myanimelist>')});
    await animePanel.getByRole('alert').waitFor();
    assert.equal(await malPreview.count(),0);
    const animeXml='<myanimelist><myinfo><user_name>private-anime-fixture</user_name></myinfo>'+
      '<anime><series_animedb_id>601</series_animedb_id><series_title>Imported anime film</series_title><series_type>Movie</series_type><series_episodes>1</series_episodes><my_status>Completed</my_status><my_watched_episodes>1</my_watched_episodes><my_score>9</my_score></anime>'+
      '<anime><series_animedb_id>602</series_animedb_id><series_title>Imported anime series</series_title><series_type>TV</series_type><series_episodes>12</series_episodes><my_status>Watching</my_status><my_watched_episodes>4</my_watched_episodes><my_score>8</my_score></anime></myanimelist>';
    const beforeAnimeImport=await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='mal-anime-import').length);
    await malFile.setInputFiles({name:'animelist.xml.gz',mimeType:'application/gzip',buffer:gzipSync(Buffer.from(animeXml))});
    await malPreview.getByRole('heading',{name:'Review MAL import',exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='mal-anime-import').length),beforeAnimeImport);
    await malPreview.getByRole('button',{name:'Import reviewed list',exact:true}).click();
    const animeFilm=animePanel.locator('button[data-mal-id="601"]'), animeSeries=animePanel.locator('button[data-mal-id="602"]');
    await animeFilm.waitFor();await animeSeries.waitFor();
    assert.match(await animeSeries.innerText(),/4\s*\/\s*12 episodes/);
    await anime.locator('.tsugi-anime-tracker-table').waitFor();
    assert.equal(await anime.locator('.tsugi-anime-stat-grid>div').count(),4);
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-anime-tracker.png'),animations:'disabled'});
    const format=animePanel.getByRole('combobox',{name:'Anime format',exact:true});
    await format.selectOption('movie');await animeSeries.waitFor({state:'detached'});
    await format.selectOption('series');await animeFilm.waitFor({state:'detached'});
    await format.selectOption('');
    await openMalImport();
    await malFile.setInputFiles({name:'animelist.xml',mimeType:'application/xml',buffer:Buffer.from(animeXml)});
    await malPreview.waitFor();
    assert.equal(await malPreview.getByRole('button',{name:'Import reviewed list',exact:true}).isEnabled(),false);
    await malPreview.getByRole('button',{name:'Cancel',exact:true}).click();
    await openMal();
    const storedAnime=await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).malAnime);
    assert.deepEqual(storedAnime.map(row=>[row.malId,row.format,row.progress,row.score]),[[601,'Movie',1,9],[602,'TV',4,8]]);
    assert.equal(JSON.stringify(storedAnime).includes('private-anime-fixture'),false);
    assert.equal(await firstLaunch.evaluate(()=>JSON.stringify(localStorage).includes('Imported anime film')),false);
    let coverRequests=0;
    const coverUrl='https://cdn.myanimelist.net/images/anime/1/601.jpg';
    await firstLaunch.route('https://api.tenrai.org/v1/anime/**',route=>{
      coverRequests++;
      const id=Number(new URL(route.request().url()).pathname.split('/').at(-1));
      assert.ok([601,602].includes(id));
      assert.equal(route.request().url(),'https://api.tenrai.org/v1/anime/'+id);
      return route.fulfill({json:{data:{mal_id:id,rating:'PG-13 - Teens 13 or older',images:{jpg:{image_url:'https://cdn.myanimelist.net/images/anime/1/'+id+'.jpg'}}}},headers:{'access-control-allow-origin':'*'}});
    });
    await firstLaunch.route('https://cdn.myanimelist.net/images/anime/1/*.jpg',route=>route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4uUAAAAASUVORK5CYII=','base64')}));
    await chooseAnimeSection(hubNav,'Settings');
    const connections=anime.locator('[data-ui="anime-connections"]');
    await connections.getByLabel('Refract API key',{exact:true}).waitFor();
    assert.deepEqual(await connections.getByRole('heading',{level:2}).allTextContents(),['Artwork','Library','Tracking','Playback sources']);
    for(const width of [1440,390]){
      await firstLaunch.setViewportSize({width,height:900});
      const fits=await connections.evaluate(panel=>[...panel.querySelectorAll('.tsugi-anime-settings-group')].every(group=>getComputedStyle(group).backgroundColor==='rgba(0, 0, 0, 0)'&&group.scrollWidth<=group.clientWidth+1));
      assert.ok(fits,'Anime settings use flat groups that fit at '+width+'px');
      if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-anime-settings-'+width+'.png'),animations:'disabled'});
    }
    await firstLaunch.setViewportSize({width:1440,height:900});
    assert.equal(coverRequests,0);
    await connections.getByRole('checkbox',{name:'Fetch anime covers',exact:true}).check();
    await openMal();
    await animeFilm.scrollIntoViewIfNeeded();
    await animeFilm.locator('img[src="'+coverUrl+'"]').waitFor({state:'attached'});
    assert.ok(coverRequests>0);
    await chooseAnimeSection(hubNav,'Settings');
    await connections.getByRole('checkbox',{name:'Fetch anime covers',exact:true}).uncheck();
    await openMal();
    assert.equal(await animePanel.locator('[data-ui="anime-cover"]').count(),0);
    await hubNav.getByRole('button',{name:'Overview',exact:true}).click();
    console.log('PASS: Anime Hub shared artwork fallback, exact opt-in MAL covers, and direct MAL/Refract shortcuts.');
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-mal-anime.png'),animations:'disabled'});
    assert.equal(await hubNav.locator('.tsugi-anime-nav-tabs').getByRole('button',{name:'Anime films',exact:true}).count(),0);
    await openMal();
    await animePanel.getByRole('combobox',{name:'Anime format',exact:true}).selectOption('movie');
    await animeFilm.waitFor();await animeSeries.waitFor({state:'detached'});
    await hubNav.getByRole('button',{name:'Discover',exact:true}).click();
    const discovery=anime.locator('[data-ui="anime-discover"]');
    const addonBrowser=anime.locator('details.tsugi-anime-addon-browser');
    assert.equal(await addonBrowser.getAttribute('open'),null,'advanced addon catalogue browser starts collapsed');
    await addonBrowser.locator('summary').click();
    await discovery.getByRole('combobox',{name:'Anime discovery catalogue',exact:true}).selectOption({index:1});
    await discovery.getByRole('textbox',{name:'Search',exact:true}).fill('original');
    await discovery.getByRole('button',{name:'Load catalogue',exact:true}).click();
    await discovery.getByRole('button',{name:/First original film/}).click();
    await watch.locator('[data-ui="watch-item-details"]').getByRole('heading',{name:'First original film',exact:true}).waitFor();
    assert.equal(await anime.isVisible(),false,'Title detail replaces the Anime Hub while open');
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await openMal();
    await animeFilm.click();
    const animeSource=anime.locator('[data-ui="mal-anime-source"]');
    await animeSource.getByRole('combobox',{name:'Anime source catalogue',exact:true}).selectOption({index:1});
    await animeSource.getByRole('textbox',{name:'Search imported anime',exact:true}).fill('original');
    await animeSource.getByRole('button',{name:'Search anime',exact:true}).click();
    await animeSource.getByRole('button',{name:/First original film/}).click();
    await animeSource.locator('[data-ui="mal-anime-match"]').getByRole('button',{name:'Save and open matched anime',exact:true}).click();
    await watch.locator('[data-ui="watch-item-details"]').getByRole('heading',{name:'First original film',exact:true}).waitFor();
    assert.match(await animeFilm.innerText(),/Source selected/);
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).malMatches[0].itemId),'tt123');
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='watch-record')),false);
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='refract-watchlist')),false);
    await watchSetting('Refract');
    const refract=watch.locator('[data-ui="watch-refract"]');
    assert.ok(await refract.locator('[data-provider-mark="refract"] img').evaluate(async img=>{await img.decode();return img.loading==='eager'&&img.naturalWidth>0&&getComputedStyle(img).filter==='none';}),'bundled official Refract artwork is eager and decodes without artwork blur');
    assert.ok(await watch.locator('[data-ui="watch-settings-navigation"] [data-provider-mark="refract"] img').evaluate(async img=>{await img.decode();return img.naturalWidth>0&&getComputedStyle(img).filter==='none';}),'Refract settings navigation mark is sharp');
    const refractKey=refract.getByLabel('Refract API key',{exact:true});
    const refractConnect=refract.getByRole('button',{name:'Verify and connect',exact:true});
    await refractKey.fill('rfk_fixture-rejected');
    assert.equal(await refractKey.getAttribute('type'),'password');
    await refractConnect.click();
    await refract.getByText('Refract rejected this key. Check the key, its expiry and your API access.',{exact:true}).waitFor();
    assert.equal(await refractKey.inputValue(),'');
    await refractKey.fill('rfk_fixture-only');await refractConnect.click();
    await refract.getByText('Fixture member',{exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>JSON.stringify(localStorage).includes('rfk_fixture-only')),false);
    const track=refract.getByRole('checkbox',{name:'Track completed movies and episodes',exact:true});
    assert.equal(await track.isChecked(),false);
    const checkboxLayout=await track.evaluate(node=>({display:getComputedStyle(node.closest('label')).display,control:node.getBoundingClientRect().top,text:node.closest('label').querySelector('span').getBoundingClientRect().top}));
    assert.equal(checkboxLayout.display,'flex');
    assert.ok(Math.abs(checkboxLayout.control-checkboxLayout.text)<=8,'Tracking checkbox and caption should share one row');
    await track.check();
    await firstLaunch.waitForFunction(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).refract.enabled);
    const threshold=refract.getByRole('combobox',{name:'Log a watch at'});
    await threshold.selectOption('70');
    await firstLaunch.waitForFunction(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).refract.threshold===70);
    await threshold.selectOption('');
    await refractKey.fill('rfk_other_account');
    await refract.getByRole('button',{name:'Verify replacement key',exact:true}).click();
    await refract.getByText('This key belongs to another account. Disconnect the current account before connecting a different one.',{exact:true}).waitFor();
    assert.equal(await track.isChecked(),true);
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-refract.png'),animations:'disabled'});
    await watchSetting('SIMKL');
    const simkl=watch.locator('[data-ui="watch-simkl"]');
    await simkl.locator('h4 [data-provider-mark="simkl"]').waitFor({state:'visible'});
    assert.equal(await simkl.locator('h4 [data-provider-mark="simkl"]').getAttribute('aria-hidden'),'true');
    const simklId=simkl.getByLabel('SIMKL client ID',{exact:true});
    await simklId.fill('fixture-simkl-client');
    await simkl.getByRole('button',{name:'Request authorization code',exact:true}).click();
    await simkl.locator('[data-ui="simkl-pin"]').waitFor();
    assert.equal((await simkl.locator('[data-ui="simkl-pin"]').textContent()).trim(),'AB123');
    assert.equal(await simkl.getByRole('link',{name:'Open SIMKL authorization',exact:true}).getAttribute('href'),'https://simkl.com/pin/');
    assert.equal(await simkl.getByRole('button',{name:/Check connection/}).isDisabled(),true);
    await simkl.getByRole('button',{name:'Cancel',exact:true}).click();
    await simklId.fill('fixture-simkl-client');
    await simkl.getByRole('button',{name:'Request authorization code',exact:true}).click();
    await simkl.locator('[data-ui="simkl-pin"]').waitFor();
    await simkl.getByRole('button',{name:/Check connection/}).click();
    await simkl.getByText('SIMKL fixture member',{exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>JSON.stringify({...localStorage}).includes('fixture-simkl-client')),false);
    const auto=simkl.locator('[data-ui="simkl-automatic-tracking"]');
    const tracking=auto.getByRole('checkbox',{name:'Automatically send completed playback'});
    assert.equal(await tracking.isChecked(),false);
    await tracking.check();await firstLaunch.waitForFunction(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).simkl.autoEnabled);
    assert.equal(await tracking.isChecked(),true);
    await tracking.uncheck();await firstLaunch.waitForFunction(()=>!window.__stremioFixture.profiles.find(p=>p.profileId===1).simkl.autoEnabled);
    await firstLaunch.evaluate(()=>{const s=window.__stremioFixture.profiles.find(p=>p.profileId===1).simkl;s.autoReview=1;});
    await auto.getByRole('button',{name:'Refresh tracking status'}).click();
    await auto.getByRole('button',{name:'Clear review flags',exact:true}).click();
    await auto.getByRole('button',{name:'Confirm clear review flags'}).click();
    await firstLaunch.waitForFunction(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).simkl.autoReview===0);
    await tracking.check();await firstLaunch.waitForFunction(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).simkl.autoEnabled);
    const simklLibrary=simkl.locator('[data-ui="simkl-library"]');
    await simklLibrary.getByRole('button',{name:'Review SIMKL library',exact:true}).click();
    await simklLibrary.locator('[data-ui="simkl-library-review"]').waitFor();
    assert.equal(await simklLibrary.locator('[data-ui="simkl-library-row"]').count(),2);
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).simklLibrary?.ready??false),false);
    await simklLibrary.getByRole('button',{name:'Cancel library review',exact:true}).click();
    await simklLibrary.getByRole('button',{name:'Review SIMKL library',exact:true}).click();
    await simklLibrary.getByRole('button',{name:'Apply SIMKL library',exact:true}).click();
    await simklLibrary.getByText('SIMKL library saved.',{exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).simklLibrary?.rows.length),2);
    await simklLibrary.getByRole('button',{name:'Check for changes',exact:true}).click();
    await simklLibrary.getByText('SIMKL library is up to date.',{exact:true}).waitFor();
    await simklLibrary.getByRole('searchbox',{name:'Search SIMKL library'}).fill('fixture series');
    assert.equal(await simklLibrary.locator('[data-ui="simkl-library-row"]').count(),1);
    await simklLibrary.getByRole('searchbox',{name:'Search SIMKL library'}).fill('');
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-simkl.png'),animations:'disabled'});
    await watchSetting('MDBList');
    const mdb=watch.locator('[data-ui="watch-mdblist"]');
    const key=mdb.getByLabel('MDBList API key',{exact:true});
    const connect=mdb.getByRole('button',{name:'Verify and connect',exact:true});
    await key.fill('fixture-rejected-key');assert.equal(await key.getAttribute('type'),'password');
    await connect.click();await mdb.getByText('MDBList rejected the key or list access.',{exact:true}).waitFor();
    assert.equal(await key.inputValue(),'');
    await key.fill('fixture-mdblist-key');await connect.click();
    await mdb.getByText('Connected to MDBList for this profile.',{exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>JSON.stringify(localStorage).includes('fixture-mdblist-key')),false);
    await mdb.getByRole('button',{name:'Load my lists',exact:true}).click();
    await mdb.getByRole('combobox',{name:'My lists',exact:true}).selectOption('42');
    const listId=mdb.getByLabel('MDBList list ID',{exact:true});
    const loadList=mdb.getByRole('button',{name:'Load list',exact:true});
    await listId.fill('4294967296');assert.equal(await loadList.isEnabled(),false);
    await listId.fill('43');await loadList.click();
    await mdb.getByText('MDBList is rate limiting requests. Try again later.',{exact:true}).waitFor();
    await listId.fill('42');await loadList.click();
    await mdb.getByText('IMDB 85/100',{exact:true}).waitFor();
    assert.equal(await mdb.getByText('UNKNOWN 100/100',{exact:true}).count(),0);
    await mdb.getByRole('button',{name:'Next page',exact:true}).click();
    await mdb.getByRole('button',{name:'MDBList second film',exact:true}).waitFor();
    assert.equal(await mdb.getByRole('button',{name:'MDBList fixture film',exact:true}).count(),1);
    assert.equal(await mdb.getByRole('button',{name:'MDBList second film',exact:true}).count(),1);
    await mdb.getByRole('button',{name:'Next page',exact:true}).click();
    await mdb.getByText('MDBList repeated a page. Pagination stopped.',{exact:true}).waitFor();
    await mdb.getByRole('button',{name:'MDBList fixture film',exact:true}).click();
    await watch.locator('[data-ui="watch-item-details"]').getByRole('heading',{name:'MDBList fixture film',exact:true}).waitFor();
    const simklList=watch.locator('[data-ui="watch-simkl-list"]');
    await simklList.getByText('SIMKL watchlist',{exact:true}).click();
    await simklList.getByText('Last synchronized status: Completed',{exact:true}).waitFor();
    const simklChoices=simklList.getByRole('combobox',{name:'SIMKL list status',exact:true});
    assert.deepEqual(await simklChoices.locator('option').evaluateAll(rows=>rows.map(row=>row.value)),['plantowatch','completed','dropped']);
    await simklChoices.selectOption('plantowatch');
    await simklList.getByRole('button',{name:'Apply SIMKL status',exact:true}).click();
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.action?.kind==='simkl-list-set').length),0);
    await simklList.getByRole('button',{name:'Confirm SIMKL status',exact:true}).click();
    await simklList.getByText('SIMKL saved: Plan to watch',{exact:true}).waitFor();
    assert.deepEqual(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.action?.kind==='simkl-list-set').map(a=>a.action)),[{kind:'simkl-list-set',mediaType:'movie',itemId:'tt123',status:'plantowatch'}]);
    await watch.locator('[data-ui="watch-item-details"]').getByRole('button',{name:'More title actions',exact:true}).click();
    const trackerMenu=firstLaunch.locator('[data-ui="watch-title-menu"]');
    await trackerMenu.getByRole('menuitem',{name:'Dropped',exact:true}).click();
    await trackerMenu.getByRole('menuitem',{name:'Confirm SIMKL: Dropped',exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.action?.kind==='simkl-list-set').length),1);
    await trackerMenu.getByRole('menuitem',{name:'Cancel',exact:true}).click();
    await firstLaunch.keyboard.press('Escape');
    await trackerMenu.waitFor({state:'hidden'});
    const activeTitle=watch.locator('[data-ui="watch-item-details"]:visible').filter({has:firstLaunch.getByRole('heading',{name:'MDBList fixture film',exact:true})});
    assert.equal(await activeTitle.count(),1,'one visible matching title panel');
    assert.equal(await activeTitle.locator('[data-ui="watch-refract-watchlist"]').count(),0,'Refract actions use the single shared title menu');
    const titleMore=activeTitle.getByRole('button',{name:'More title actions',exact:true});
    await titleMore.click();
    await trackerMenu.getByRole('menuitem',{name:'Add to Refract watchlist',exact:true}).click();
    await watch.getByText('Refract watchlist change queued.',{exact:true}).waitFor();
    await titleMore.click();
    await trackerMenu.getByRole('menuitem',{name:'Remove from Refract watchlist',exact:true}).click();
    await trackerMenu.getByRole('menuitem',{name:'Confirm Refract removal',exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='refract-watchlist').length),1,'removal is not sent until confirmed');
    await trackerMenu.getByRole('menuitem',{name:'Confirm Refract removal',exact:true}).click();
    await watch.getByText('Refract kept tracked library data unchanged.',{exact:true}).waitFor();
    assert.deepEqual(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='refract-watchlist').map(a=>a.action)),[
      {kind:'refract-watchlist',mediaType:'movie',itemId:'tt123',add:true},
      {kind:'refract-watchlist',mediaType:'movie',itemId:'tt123',add:false}
    ]);
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-mdblist.png'),animations:'disabled'});
    await watchSetting('Add addon');
    await watch.getByLabel('Configured manifest URL').waitFor();
    await watch.locator('[data-ui="watch-plugin-shortcut"]').getByRole('button',{name:'Plugins',exact:true}).click();
    const plugins=watch.getByRole('region',{name:'Plugins',exact:true});
    await plugins.getByText('Native Nuvio plugins aren’t supported in this build.',{exact:false}).waitFor();
    assert.equal(await plugins.locator('input').count(),0,'Plugins does not present an unsupported repository installer');
    await plugins.getByRole('button',{name:'Open Nuvio import',exact:true}).click();
    await watch.getByRole('heading',{name:'Connect Nuvio',exact:true}).waitFor();
    await watchSetting('Subtitles');
    const subtitleSettings=watch.locator('[data-ui="watch-playback-settings"] [data-ui="subtitle-studio"]');
    await subtitleSettings.getByRole('tab',{name:'Appearance',exact:true}).click();
    const settingsViewport=firstLaunch.viewportSize();
    for(const width of [1440,390]){
      await firstLaunch.setViewportSize({width,height:900});
      const geometry=await subtitleSettings.evaluate(el=>{
        const preview=el.querySelector('.tsugi-subtitle-preview-column').getBoundingClientRect();
        const controls=el.querySelector('.tsugi-subtitle-controls-column').getBoundingClientRect();
        const font=el.querySelector('.tsugi-subtitle-field input').getBoundingClientRect();
        const row=el.querySelector('.tsugi-subtitle-field').getBoundingClientRect();
        return {gap:controls.x-preview.right,stack:controls.y-preview.bottom,fontWidth:font.width,rowWidth:row.width,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};
      });
      assert.ok(Math.abs(geometry.fontWidth-geometry.rowWidth)<=1,'installed font field fills its row');
      assert.ok(geometry.scrollWidth<=geometry.clientWidth+1,'subtitle settings fit their panel');
      assert.ok(width===1440?geometry.gap>=32:geometry.stack>=20,'subtitle columns have a clear gutter or stack at '+width+': '+JSON.stringify(geometry));
    }
    await firstLaunch.setViewportSize(settingsViewport);
    const installedFont=subtitleSettings.getByRole('textbox',{name:'Installed font name',exact:true});
    const textColour=subtitleSettings.getByRole('textbox',{name:'Text colour',exact:true});
    const typography=subtitleSettings.locator('[data-ui="settings-card"][data-name="text"]');
    const inkPicker=typography.getByRole('button',{name:'Pick a colour',exact:true});
    await installedFont.focus();
    await installedFont.fill('Arial');
    assert.equal(await installedFont.inputValue(),'Arial');
    await installedFont.fill('');
    await textColour.focus();
    await textColour.fill('#abcdef');
    assert.equal(await textColour.inputValue(),'#abcdef');
    assert.equal(await typography.locator('[data-ui="settings-card-body"]').evaluate(el=>getComputedStyle(el).overflow),'visible','field focus and swatch outlines must not be clipped');
    const [hexRect,pickerRect]=await Promise.all([textColour.boundingBox(),inkPicker.boundingBox()]);
    assert.ok(pickerRect.x>=hexRect.x+hexRect.width+7,'hex entry and picker must not share painted borders');
    await inkPicker.click();
    await typography.locator('[aria-expanded="true"]').waitFor();
    await firstLaunch.keyboard.press('Escape');
    const settingsPreview=subtitleSettings.locator('[data-ui="subtitle-preview"] .tsugi-subtitle-preview-caption');
    const fontInput=subtitleSettings.getByLabel('Upload font',{exact:true});
    assert.deepEqual(await fontInput.evaluate(node=>{const style=getComputedStyle(node,'::file-selector-button');return [style.backgroundColor,style.borderRadius];}),['rgb(245, 245, 245)','999px']);
    await fontInput.setInputFiles({name:'invalid.ttf',mimeType:'font/ttf',buffer:Buffer.from('not a valid font file')});
    await subtitleSettings.getByText('Choose a supported .ttf or .otf font.',{exact:true}).waitFor();
    const fontBytes=await readFile(new URL('../../desktop/core/src/subtitle_fonts/fixture.ttf',import.meta.url));
    await fontInput.setInputFiles({name:'test.ttf',mimeType:'font/ttf',buffer:fontBytes});
    await firstLaunch.waitForFunction(el=>{
      const match=getComputedStyle(el).fontFamily.match(/TsugiUploadedSubtitle-[a-f0-9]{64}/);
      return Boolean(match&&[...document.fonts].some(face=>face.family===match[0]&&face.status==='loaded'));
    },await settingsPreview.elementHandle());
    await subtitleSettings.getByRole('tab',{name:'Behavior',exact:true}).click();
    await subtitleSettings.getByRole('tab',{name:'Appearance',exact:true}).click();
    await firstLaunch.waitForFunction(el=>getComputedStyle(el).fontFamily.includes('TsugiUploadedSubtitle-'),await settingsPreview.elementHandle());
    await subtitleSettings.getByRole('button',{name:'Remove font',exact:true}).click();
    await firstLaunch.waitForFunction(el=>!getComputedStyle(el).fontFamily.includes('TsugiUploadedSubtitle-'),await settingsPreview.elementHandle());
    await subtitleSettings.getByRole('combobox',{name:'Uploaded fonts',exact:true}).waitFor({state:'detached'});
    console.log('PASS: local font upload validates bytes, loads actual preview glyphs, survives tab reopening and removes the managed font.');

    await subtitleSettings.getByRole('button',{name:'High contrast',exact:false}).click();
    await firstLaunch.waitForFunction(el=>getComputedStyle(el).color==='rgb(255, 242, 163)',await settingsPreview.elementHandle());
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-subtitle-settings.png'),animations:'disabled'});
    await subtitleSettings.getByRole('tab',{name:'Behavior',exact:true}).click();
    await subtitleSettings.getByRole('switch',{name:'Prefer best timing match',exact:true}).waitFor();
    await subtitleSettings.getByRole('tab',{name:'Sources',exact:true}).click();
    await subtitleSettings.getByText('Original addon fixture',{exact:true}).waitFor();
    await subtitleSettings.getByRole('tab',{name:'Appearance',exact:true}).click();
    await firstLaunch.waitForFunction(el=>getComputedStyle(el).color==='rgb(255, 242, 163)',await settingsPreview.elementHandle());
    await watchSetting('Your addons');
    const options=await openOriginalFixtureFromWatchSearch(watch);
    const item=watch.locator('[data-ui="watch-item-details"]');
    await options.getByText('HD fixture',{exact:true}).waitFor();
    assert.equal(await options.getByRole('button',{name:'Play',exact:true}).count(),1);
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.mediaCalls.some(a=>a.type==='stremio-consume-grant')),false);
    await options.getByRole('button',{name:'Play',exact:true}).click();
    const player=watch.locator('[data-ui="direct-watch-player"]');
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    await player.hover();
    await player.getByRole('button',{name:'Subtitles',exact:true}).click();
    const subtitles=firstLaunch.locator('[data-ui="subtitle-selector-modal"]');
    await subtitles.getByText('English fixture',{exact:true}).waitFor();
    assert.equal(await firstLaunch.locator('[data-ui="player-menu"][data-name="subtitles"]').count(),0,'addon subtitle selector replaces the dropdown');
    assert.equal(await subtitles.getByRole('tab').count(),3,'approved three-tab selector');
    await subtitles.getByRole('tab',{name:'Search',exact:true}).click();
    await subtitles.getByLabel('Search subtitles',{exact:true}).fill('not found');
    await subtitles.getByText('No matching subtitles.',{exact:false}).waitFor();
    await subtitles.getByLabel('Search subtitles',{exact:true}).fill('English');
    const addonSubtitle=subtitles.locator('[data-ui="subtitle-result-row"]').filter({hasText:'English fixture'});
    await addonSubtitle.getByRole('button',{name:'Subtitle actions',exact:true}).click();
    await addonSubtitle.getByRole('button',{name:'Check timing',exact:true}).click();
    await subtitles.getByText('100%',{exact:true}).waitFor();
    assert.equal(await subtitles.locator('.tsugi-subtitle-match-ring').count(),1,'measured match uses the approved circular indicator');
    const geometry=await subtitles.evaluate(el=>{
      const r=el.getBoundingClientRect(),rows=[...el.querySelectorAll('[data-ui="subtitle-result-row"]')];
      const filters=el.querySelector('.tsugi-subtitle-filters');
      return {x:r.x,y:r.y,width:r.width,height:r.height,viewport:innerWidth,viewportHeight:innerHeight,rowRadius:rows.map(row=>getComputedStyle(row).borderTopLeftRadius),columns:filters?getComputedStyle(filters).gridTemplateColumns.split(' ').length:0};
    });
    assert.ok(geometry.x>0&&geometry.y>0&&geometry.x+geometry.width<=geometry.viewport+1&&geometry.y+geometry.height<=geometry.viewportHeight+1,'selector is a floating modal within the viewport '+JSON.stringify(geometry));
    assert.ok(geometry.rowRadius.every(radius=>radius==='0px'),'all subtitle result rows have square corners');
    assert.equal(geometry.columns,4,'approved four-column filters');
    await subtitles.getByRole('button',{name:'Next subtitle cue',exact:true}).click();
    await subtitles.getByText('Fixture subtitle 1',{exact:true}).waitFor();
    await subtitles.getByRole('button',{name:'Previous subtitle cue',exact:true}).click();
    await subtitles.getByText('Fixture subtitle 0',{exact:true}).waitFor();
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-subtitle-selector.png'),animations:'disabled'});
    await subtitles.getByRole('button',{name:'Appearance',exact:true}).click();
    const preview=subtitles.locator('[data-ui="subtitle-preview"] .tsugi-subtitle-preview-caption');
    await firstLaunch.waitForFunction(el=>getComputedStyle(el).color==='rgb(255, 242, 163)',await preview.elementHandle());
    console.log('PASS: Movies subtitle preset persists into the in-player appearance studio.');
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-subtitle-appearance.png'),animations:'disabled'});
    await subtitles.getByRole('button',{name:'Reset to defaults',exact:true}).click();
    await subtitles.getByRole('tab',{name:'Available',exact:false}).click();
    await addonSubtitle.locator('.tsugi-subtitle-result-main').click();
    await subtitles.waitFor({state:'detached'});
    await firstLaunch.evaluate(()=>window.__stremioFixture.emitPlayer({type:'player-state',paused:false,positionMs:45000,durationMs:120000}));
    await player.hover();
    await player.locator('[data-ui="player-time"]').filter({hasText:'0:45 / 2:00'}).waitFor();
    await firstLaunch.waitForFunction(()=>window.__stremioFixture.presenceMessages.filter(m=>m.type==='presence').at(-1)?.presence?.position===45000);
    const presence=await firstLaunch.evaluate(()=>window.__stremioFixture.presenceMessages.filter(m=>m.type==='presence').at(-1).presence);
    assert.deepEqual(presence,{media:'video',title:'First original film',subtitle:null,imdb:'tt123',artwork:'https://images.metahub.space/background/medium/tt123/img',position:45000,duration:120000,paused:false,browsing:false});
    await player.hover();
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await player.waitFor({state:'detached'});
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.mediaCalls.filter(a=>a.type==='stremio-consume-grant').length),2);
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.mediaCalls.some(a=>a.type==='player-stop')),true);
    await firstLaunch.waitForFunction(()=>window.__stremioFixture.presenceMessages.filter(m=>m.type==='presence').at(-1)?.presence===null);
    const record=await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).history[0].progress);
    assert.deepEqual(record,{mediaType:'movie',itemId:'tt123',videoId:'tt123',title:'First original film',episodeTitle:null,positionMs:45000,durationMs:120000,completed:false});
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).refract.pending),0);
    await watch.getByRole('button',{name:'All media',exact:true}).click();
    const homeResume=firstLaunch.locator('[data-ui="home-continue-watching"]');
    await homeResume.getByText('First original film',{exact:true}).waitFor();
    assert.ok(await firstLaunch.locator('.tsugi-world-grid').evaluate(node=>{
      const bounds=node.getBoundingClientRect(),cards=[...node.querySelectorAll('.tsugi-world-card')].map(c=>c.getBoundingClientRect());
      return cards.length===4&&cards.every((c,i)=>c.left>=bounds.left-1&&c.right<=bounds.right+1&&(i===0||c.left>=cards[i-1].right-1));
    }),'Home dock destinations fit their tracks without overlap');
    assert.equal(await homeResume.getByRole('progressbar').getAttribute('value'),'37.5','Home uses actual saved playback progress');
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'home-resume-profile.png'),animations:'disabled'});
    await firstLaunch.locator('.tsugi-world-toolbar').getByRole('button',{name:'Up next',exact:true}).click();
    const resumeDialog=firstLaunch.getByRole('dialog',{name:'Up next',exact:true});
    await resumeDialog.getByRole('heading',{name:'First original film',exact:true}).waitFor();
    const watchResume=resumeDialog.locator('article').filter({has:firstLaunch.getByRole('heading',{name:'First original film',exact:true})});
    await watchResume.getByRole('heading',{name:'First original film',exact:true}).waitFor();
    assert.equal(await watchResume.getByRole('progressbar').getAttribute('value'),'37.5');
    await watchResume.getByRole('button',{name:'Continue watching',exact:true}).click();
    await watch.locator('[data-watch-pane="continue"]').waitFor();
    await firstLaunch.getByRole('dialog',{name:'Choose your stream',exact:true}).getByRole('button',{name:'Back',exact:true}).click();
    await watch.getByRole('button',{name:'All media',exact:true}).click();
    await homeResume.locator('[data-ui="home-resume"]').click();
    await watch.locator('[data-watch-pane="continue"]').waitFor();
    await firstLaunch.getByRole('dialog',{name:'Choose your stream',exact:true}).getByRole('button',{name:'Back',exact:true}).click();
    assert.equal(await watch.locator('[data-ui="watch-profile-picker"]').count(),0,'Home resume opens the confirmed profile without asking again');
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Watch history',exact:true}).click();
    const history=watch.locator('[data-ui="watch-history"]');
    await history.getByText('00:00:45 / 00:02:00',{exact:true}).waitFor();
    await history.getByRole('button',{name:'First original film',exact:true}).click();
    await item.getByText('Saved playback position: 00:00:45',{exact:true}).waitFor();
    await item.getByRole('button',{name:'Streams · Original addon fixture',exact:true}).click();
    await item.locator('[data-ui="watch-item-options"]').getByRole('button',{name:'Resume',exact:true}).click();
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    await player.hover();
    await player.hover();
    await player.locator('[data-ui="player-time"]').filter({hasText:'0:45 / 2:00'}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='prepare-media').at(-1).action.startMs),45000);
    await firstLaunch.evaluate(()=>{window.__stremioFixture.emitPlayer({type:'player-state',positionMs:119000,durationMs:120000});window.__stremioFixture.emitPlayer({type:'player-ended',reason:'eof',error:null});});
    await player.getByText('Playback ended.',{exact:true}).waitFor();
    await player.hover();
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await player.waitFor({state:'detached'});
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await history.getByText('Completed',{exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).refract.pending),1);
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).simkl.autoPending),1);
    const viewingIds=await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='watch-record').map(a=>a.action.viewingId));
    assert.ok(viewingIds.every(id=>/^[0-9a-f-]{36}$/.test(id)));
    assert.equal(new Set(viewingIds).size,2);
    await watch.getByRole('button',{name:'Switch profile',exact:true}).click();
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Cinema 0 addons',exact:true}).click();
    await watch.locator('[data-ui="watch-hub-picker"] [data-watch-destination="standalone"]').click();
    await watch.locator('[data-ui="watch-hub-picker"]').getByRole('button',{name:'Continue',exact:true}).click();
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Anime Hub',exact:true}).click();
    await openMal();
    await animePanel.getByText('No imported titles yet.',{exact:true}).waitFor();
    assert.equal(await animeFilm.count(),0);
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Watch history',exact:true}).click();
    await history.getByText('No Watch history for this profile.',{exact:true}).waitFor();
    await watchSetting('MDBList');
    await mdb.getByLabel('MDBList API key',{exact:true}).waitFor();
    assert.equal(await mdb.getByText('Connected to MDBList for this profile.',{exact:true}).count(),0);
    await watchSetting('SIMKL');
    await simklId.waitFor();
    assert.equal(await simkl.getByText('SIMKL fixture member',{exact:true}).count(),0);
    await watchSetting('Refract');
    await refractConnect.waitFor();
    assert.equal(await refract.getByText('Fixture member',{exact:true}).count(),0);
    assert.equal(await firstLaunch.evaluate(()=>{
      const f=window.__stremioFixture;
      f.emitPlayer({type:'refract-status-changed',profileId:1,data:structuredClone(f.profiles.find(p=>p.profileId===1).refract),error:null});
      return f.tickRefract();
    }),false);
    assert.equal(await refract.getByText('Fixture member',{exact:true}).count(),0);
    await watch.getByRole('button',{name:'Switch profile',exact:true}).click();
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 1 addons',exact:true}).click();
    await watch.locator('[data-ui="watch-hub-picker"] [data-watch-destination="standalone"]').click();
    await watch.locator('[data-ui="watch-hub-picker"]').getByRole('button',{name:'Continue',exact:true}).click();
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Anime Hub',exact:true}).click();
    await openMal();
    await animeFilm.waitFor();await animeSeries.waitFor();
    assert.match(await animeFilm.innerText(),/Source selected/);
    await animeFilm.click();
    await animeSource.getByRole('button',{name:'Open saved anime source',exact:true}).click();
    await watch.locator('[data-ui="watch-item-details"]').getByRole('heading',{name:'First original film',exact:true}).waitFor();
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await chooseAnimeSection(hubNav,'My library');
    await hubNav.getByRole('button',{name:'History',exact:true}).click();
    await anime.locator('[data-ui="anime-history"]').getByRole('button',{name:/First original film/}).waitFor();
    await openMal();
    await animeSeries.locator('xpath=..').getByRole('button',{name:'Remove',exact:true}).click();
    await animePanel.getByRole('button',{name:'Confirm removal',exact:true}).click();
    await animeSeries.waitFor({state:'detached'});await animeFilm.waitFor();
    await animeFilm.click();
    await animeSource.getByRole('button',{name:'Forget anime source',exact:true}).click();
    await animeSource.getByRole('button',{name:'Confirm forget source',exact:true}).click();
    await animeSource.locator('[data-ui="mal-anime-saved-match"]').waitFor({state:'detached'});
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).malMatches.length),0);
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.profiles.find(p=>p.profileId===1).history.length),1);
    console.log('PASS: Anime Hub illustration navigation, real catalogue discovery, MAL movie/series filters, reviewed source persistence, history, profile isolation and removal.');
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Watch history',exact:true}).click();
    await history.getByText('Completed',{exact:true}).waitFor();
    await history.getByRole('button',{name:'More actions for First original film',exact:true}).click();
    await firstLaunch.getByRole('menuitem',{name:'Remove from history',exact:true}).click();
    await firstLaunch.getByRole('menuitem',{name:'Confirm removal',exact:true}).click();
    await history.getByText('No Watch history for this profile.',{exact:true}).waitFor();
    await watchSetting('SIMKL');
    await simkl.getByText('SIMKL fixture member',{exact:true}).waitFor();
    await watchSetting('Refract');
    await refract.getByText('Fixture member',{exact:true}).waitFor();
    await refract.getByText('Pending: 1',{exact:true}).waitFor();
    // Native delivery attempts and retries update the settings without
    // a user clicking Sync or a status request invalidating a media grant.
    const syncRequests=await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='refract-sync').length);
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.tickRefract()),true);
    await refract.getByText('Refract could not be reached. Local Watch history is preserved.',{exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.tickRefract()),false);
    await refract.getByRole('button',{name:'Sync next watch',exact:true}).click();
    await refract.getByText('Pending: 1',{exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>{
      const f=window.__stremioFixture;f.profiles.find(p=>p.profileId===1).refract.retryAt=0;return f.tickRefract();
    }),true);
    await refract.getByText('Sent: 1',{exact:true}).waitFor();
    assert.equal(await firstLaunch.evaluate(()=>window.__stremioFixture.calls.filter(a=>a.kind==='profile-request'&&a.action.kind==='refract-sync').length),syncRequests+1);
    await refract.getByText('Pending: 0',{exact:true}).waitFor();
    await refract.getByRole('button',{name:'Disconnect',exact:true}).click();
    await refract.getByRole('button',{name:'Confirm disconnect',exact:true}).click();
    await refractConnect.waitFor();
    console.log('Refract personal-key connection, profile isolation, watchlist protection, native status notifications and automatic retry fixture passed');
    await watchSetting('MDBList');
    await mdb.getByText('Connected to MDBList for this profile.',{exact:true}).waitFor();
    await mdb.getByRole('button',{name:'Disconnect',exact:true}).click();
    await mdb.getByLabel('MDBList API key',{exact:true}).waitFor();
    await firstLaunch.setViewportSize({width:390,height:844});
    await watchSetting('Your addons');
    await watch.getByRole('heading',{name:'Watch settings',exact:true}).waitFor();
    await watch.evaluate(node=>node.scrollTo({top:0,left:0,behavior:'instant'}));
    const narrow=await watch.evaluate(node=>({scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,nav:node.querySelector('.tsugi-watch-nav').getBoundingClientRect().width,content:node.querySelector('.tsugi-watch-content').getBoundingClientRect().width}));
    assert.ok(narrow.scrollWidth<=narrow.clientWidth+2,`Watch workspace overflow: ${JSON.stringify(narrow)}`);
    const settingsNav=watch.locator('[data-ui="watch-settings-navigation"]');
    const narrowTabs=await settingsNav.evaluate(node=>({height:node.clientHeight,width:node.clientWidth,scroll:node.scrollWidth}));
    assert.ok(narrowTabs.height<=144&&narrowTabs.scroll<=narrowTabs.width+1,'compact settings navigation fits without horizontal scrolling');
    const sectionPicker=settingsNav.getByRole('combobox',{name:'Settings section',exact:true});
    assert.equal(await sectionPicker.inputValue(),'addons');
    assert.ok(await sectionPicker.evaluate(select=>select instanceof HTMLSelectElement&&select.options.length>=14&&select.getBoundingClientRect().height>=44));
    await sectionPicker.focus();
    assert.ok(await sectionPicker.evaluate(select=>select===document.activeElement),'native section picker is keyboard reachable');
    await sectionPicker.selectOption('profile');
    await watch.locator('[data-ui="stremio-profile-management"]').waitFor();
    await sectionPicker.selectOption('addons');
    await watch.getByRole('heading',{name:'Installed addons',exact:true}).waitFor();
    // The shared rail hides the legacy outer header; measure the visible workspace instead.
    const visibleHeader=watch.locator('[data-ui="stremio-addon-settings"] > header');
    await visibleHeader.waitFor({state:'visible'});
    assert.equal(await visibleHeader.locator('.tsugi-watch-header-brand').isVisible(),false,'shared rail is the only visible Watch brand');
    assert.equal(await watch.locator(':scope > div > header').isVisible(),false,'Shared rail replaces the legacy Watch header');
    const controls=await firstLaunch.locator('[data-ui="window-controls"]').boundingBox();
    const header=await visibleHeader.boundingBox();
    assert.ok(controls&&header&&controls.height>=32&&header.height>0&&header.y>=controls.y+controls.height+8,`Watch header must clear the native window controls: ${JSON.stringify({controls,header})}`);
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-workspace-narrow.png'),animations:'disabled'});
    console.log('Watch history, direct Watch Rich Presence, MDBList connection/pagination/isolation and narrow layout passed');
    await watch.getByRole('button',{name:'All media',exact:true}).click();
    await firstLaunch.locator('[data-page="desktop-landing"]').waitFor();
    await firstLaunch.setViewportSize({width:1600,height:900});
    await firstLaunch.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const remembered=watch.locator('[data-ui="watch-profile-badge"]');
    await remembered.waitFor();
    assert.equal(await watch.locator('[data-ui="watch-profile-picker"]').count(),0,'returning from another category retains the confirmed profile');
    const profileRail=watch.locator('.tsugi-watch-shared-rail');
    const expandProfileRail=profileRail.getByRole('button',{name:'Expand sidebar',exact:true});
    if(await expandProfileRail.isVisible())await expandProfileRail.click();
    await firstLaunch.waitForFunction(()=>Math.abs(document.querySelector('.tsugi-watch-shared-rail').getBoundingClientRect().width-(innerWidth<=760?Math.min(221,innerWidth*.52):innerWidth<=1300?232:270))<1);
    await remembered.locator('.tsugi-rail-profile-copy').waitFor({state:'visible'});
    assert.equal(await remembered.locator('.tsugi-rail-profile-copy > strong').innerText(),'Default');
    const profileSwitch=watch.locator('.tsugi-rail-profile').getByRole('button',{name:'Switch profile',exact:true});
    await remembered.scrollIntoViewIfNeeded();
    await profileSwitch.scrollIntoViewIfNeeded();
    const profileActions=await remembered.evaluate(node=>{
      const other=node.parentElement.querySelector('.tsugi-rail-profile-switch');
      const avatar=node.querySelector('.tsugi-watch-avatar'),name=node.querySelector('.tsugi-rail-profile-copy');
      if(!other||!avatar||!name)return null;
      const a=node.getBoundingClientRect(),b=other.getBoundingClientRect();
      const hit=(element,owner)=>{const r=element.getBoundingClientRect();return r.width>0&&r.height>0&&owner.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));};
      return {overlap:a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top,manage:hit(node,node),avatar:hit(avatar,node),name:hit(name,node),switch:hit(other,other)};
    });
    assert.deepEqual(profileActions,{overlap:false,manage:true,avatar:true,name:true,switch:true},'profile settings and profile switch have independent, genuinely clickable hit regions');
    await remembered.click();
    await watch.locator('[data-ui="stremio-profile-management"]').waitFor();
    assert.equal(await watch.getByLabel('Active addon profile',{exact:true}).inputValue(),'1');
    const rename=watch.locator('[data-ui="watch-rename-profile"]');
    const nameField=rename.getByRole('textbox',{name:'Profile name',exact:true});
    assert.equal(await nameField.inputValue(),'Default','original profile is editable and prefilled');
    const beforeRename=await firstLaunch.evaluate(()=>{const f=window.__stremioFixture,p=f.profiles.find(p=>p.profileId===1);return {start:f.calls.length,active:f.active,sources:p.sources.map(s=>s.sourceId),history:p.history.length};});
    await nameField.fill('Cinema home');
    await nameField.press('Enter');
    await remembered.getByText('Cinema home',{exact:true}).waitFor();
    assert.equal(await watch.getByLabel('Active addon profile',{exact:true}).inputValue(),'1');
    assert.equal(await watch.locator('[data-ui="watch-profile-picker"]').count(),0);
    const afterRename=await firstLaunch.evaluate(start=>{const f=window.__stremioFixture,p=f.profiles.find(p=>p.profileId===1);return {calls:f.calls.slice(start),active:f.active,sources:p.sources.map(s=>s.sourceId),history:p.history.length};},beforeRename.start);
    assert.deepEqual(afterRename.calls.filter(a=>a.kind.startsWith('profile-')&&a.kind!=='profile-request'),[{kind:'profile-rename',profileId:1,name:'Cinema home'}]);
    assert.equal(afterRename.active,beforeRename.active);
    assert.deepEqual(afterRename.sources,beforeRename.sources);
    assert.equal(afterRename.history,beforeRename.history);
    assert.equal(afterRename.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='watch-setup-status'),false,'rename must not restart connection setup');
    if(screenshotDir)await firstLaunch.screenshot({path:join(screenshotDir,'watch-default-profile-renamed.png'),animations:'disabled'});
    await watch.getByRole('button',{name:'All media',exact:true}).click();
    await firstLaunch.locator('[data-page="desktop-landing"]').waitFor();
    await firstLaunch.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    await remembered.getByText('Cinema home',{exact:true}).waitFor();
    assert.equal(await watch.locator('[data-ui="watch-profile-picker"]').count(),0);
    console.log('PASS: Default renamed in place; exact profile ID, sources, history and navigation persist without setup restart.');
    console.log('First launch profile and account import entry and optional skip passed');
  }finally{await firstLaunch.close();}
}

/** Standalone Home with real poster URLs routed to deterministic fixture art. */
export async function verifyMoviesHomePerformanceBrowser({browser,origin,installDesktopFixture,screenshotDir,baseline=false}){
  if(process.env.TSUGI_HOME_RETURN==='1'){
    return verifyContentFirstWatch({browser,origin,installDesktopFixture,screenshotDir});
  }
  const art=await readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url));
  const stress=process.env.TSUGI_HOME_SHARED_MENU_AB==='1';
  const publicArt=process.env.TSUGI_HOME_PUBLIC_ART==='1';
  const pixelProbe=process.env.TSUGI_HOME_PUBLIC_PIXEL_PROBE==='1';
  const order=stress && process.env.TSUGI_SCROLL_PROFILE;
  const cold=order && process.env.TSUGI_COLD_HOME==='1';
  const viewports=[{width:2048,height:1124},{width:900,height:700}];
  if(pixelProbe)viewports.splice(1);
  if(cold){
    const modes=process.env.TSUGI_COLD_HOME_GROUPS==='art'
      ?['normal','contained','offscreen','still','static-ancestors','pending','hidden','small']
      :process.env.TSUGI_COLD_HOME_GROUPS!=='selectors'?['normal','pending','previous-layout','freeze-unmatched','static-ancestors']
      :['normal','freeze-hidden','freeze-unmatched','freeze-global','keep-shell','keep-rail','keep-watch','keep-root','keep-other','static-ancestors'];
    if(order==='wide-first')modes.reverse();
    viewports.splice(0,viewports.length,...modes.map(mode=>({width:2048,height:1124,mode})));
  }else if(order){
    viewports.splice(1,0,{width:2048,height:1124,noCanvas:true});
    for(const posterHeight of [270,540])viewports.splice(viewports.length-1,0,{width:2048,height:1124,posterHeight});
    if(order==='narrow-first')viewports.reverse();
  }
  for(const {posterHeight,noCanvas,mode,...viewport} of viewports){
    const page=await browser.newPage({viewport,locale:'en-GB',reducedMotion:'reduce'});
    try{
      const arm=noCanvas ? order+'-fallback' : posterHeight ? order+'-'+posterHeight+'h' : order;
      if(noCanvas)await page.addInitScript(()=>{
        const getContext=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(...args){
          if(this.hasAttribute('data-catalogue-preview'))return null;
          return getContext.apply(this,args);
        };
      });
      const held=[];
      let holding=mode==='pending';
      let posterArt=art;
      if(posterHeight||mode==='small'){
        const { resizeFixture }=await import('./home-scroll-profile.mjs');
        posterArt=await resizeFixture(page,art,posterHeight??270);
      }
      const rowPrefetchAudit=stress||process.env.TSUGI_HOME_ROW_PREFETCH_AB==='1';
      const custom=new Set();
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.route(/https?:\/\/(?:image\.tmdb\.org|tsugi-addon-art\.localhost)\//,route=>{
        const url=route.request().url();
        if(url.includes('981')||publicArt&&url.includes('/perf-'))custom.add(url);
        // Fixture IDs range from tt981100 to tt983417 across the 24 shelves.
        const poster=url.startsWith('http://tsugi-addon-art.localhost/poster/')||url.includes('/perf-');
        if(holding&&poster){
          held.push(route);
          return;
        }
        return route.fulfill({contentType:'image/webp',body:poster?posterArt:art,headers:{'access-control-allow-origin':'*'}});
      });
      await page.addInitScript({content:'window.__homePublicArt='+JSON.stringify(publicArt)+';window.__homeRowPrefetchAudit='+JSON.stringify(rowPrefetchAudit)+';window.__homeSharedMenuStress='+JSON.stringify(stress)+';('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
        // Record observed elements without retaining detached artwork.
        const observedArtwork=new WeakSet();
        const observe=ResizeObserver.prototype.observe;
        ResizeObserver.prototype.observe=function(target,options){
          observedArtwork.add(target);
          return observe.call(this,target,options);
        };
        window.__homeObservedArtwork=observedArtwork;
        const f=window.__stremioFixture;f.boardFixture=true;f.homePerfFixture=true;
        const profile=f.profiles[0];
        profile.posterPattern=window.__homePublicArt?null:'https://posters.invalid/poster/{imdb_id}.jpg';
        profile.sources=[{sourceId:103,enabled:true,manifest:{id:'fixture.103',name:'Performance fixture source',version:'1.0.0',resources:['meta','catalog'],configurable:false,configurationRequired:false,p2p:false,adult:false,
          catalogs:Array.from({length:window.__homeSharedMenuStress?24:window.__homeRowPrefetchAudit?12:4},(_,i)=>({id:'perf-'+(i+1),name:'Fixture shelf '+(i+1),mediaType:'movie',extras:[]}))}}];
      }.toString()+')();'});
      await page.goto(origin);
      await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
      const watch=page.locator('[data-page="direct-watch"]');
      await watch.locator('[data-ui="watch-profile-picker"]').waitFor();
      assert.equal(await watch.getAttribute('data-watch-layout'),'profiles');
      await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 1 addons',exact:true}).click();
      const picker=watch.locator('[data-ui="watch-hub-picker"]');
      await picker.locator('[data-watch-destination="standalone"]').click();
      assert.equal(await watch.getAttribute('data-watch-layout'),'hubs');
      await picker.getByRole('button',{name:'Continue',exact:true}).click();
      const deep=watch.locator('[data-ui=watch-catalogue-shelf]').filter({hasText:'Fixture shelf 4'}).last();
      const cards=deep.locator('[data-ui="poster-card"]');
      const scrollShelf=async number=>{
        const found=await page.evaluate(number=>{
          const title=new RegExp('^Fixture shelf '+number+'(?:\\D|$)');
          const shelf=[...document.querySelectorAll('[data-ui="watch-catalogue-shelf"]')].find(row=>
            title.test(row.querySelector('[data-ui="media-row-title"]')?.textContent?.trim()??''));
          if(!shelf)return null;
          let scroller=shelf.parentElement;
          while(scroller&&!(scroller.scrollHeight>scroller.clientHeight+1&&/^(auto|scroll)$/.test(getComputedStyle(scroller).overflowY)))scroller=scroller.parentElement;
          scroller??=document.scrollingElement;
          if(!scroller)return null;
          // Use the Watch scroller's actual coordinates. Chromium can stall in
          // scrollIntoView when its target is in a skipped content-visibility subtree.
          const frame=scroller.getBoundingClientRect(), target=shelf.getBoundingClientRect();
          const to=Math.max(0,Math.min(scroller.scrollHeight-scroller.clientHeight,scroller.scrollTop+target.top-frame.top-(scroller.clientHeight-target.height)/2));
          scroller.scrollTo({top:to,behavior:'instant'});
          return {expected:to,actual:scroller.scrollTop};
        },number);
        assert.ok(found,'frame audit scrolls actual Fixture shelf '+number);
        assert.ok(Math.abs(found.actual-found.expected)<=2,'frame audit reached Fixture shelf '+number+': '+JSON.stringify(found));
      };
      await cards.first().waitFor({state:'attached',timeout:12000});
      assert.equal(await cards.count(),18);
      assert.equal(await watch.getAttribute('data-watch-layout'),'rail');
      assert.equal(await watch.locator('.tsugi-watch-hub[data-watch-layout="rail"] .tsugi-watch-shared-rail').count(),1);
      assert.equal(await watch.locator('[data-ui="watch-browse-layer"] > header:first-child').isVisible(),false);
      assert.equal(await watch.getAttribute('data-watch-playing'),null);
      const spotlightBadge=watch.locator('[data-home-spotlight] [data-ui="watch-rating-badges"]').first();
      // Compact Home lays approved pinned shelves above Spotlight. It is
      // legitimately deferred until near, so visit it before requiring a badge.
      if(await spotlightBadge.count()===0){
        const spotlight=watch.locator('[data-home-spotlight]').first();
        await spotlight.waitFor({state:'attached'});
        const former=await spotlight.evaluate(shelf=>{
          let scroller=shelf.parentElement;
          while(scroller&&!(scroller.scrollHeight>scroller.clientHeight+1&&/^(auto|scroll)$/.test(getComputedStyle(scroller).overflowY)))scroller=scroller.parentElement;
          scroller??=document.scrollingElement;
          if(!scroller)throw Error('Missing Home scroll root');
          const previous=scroller.scrollTop;
          scroller.scrollTop+=shelf.getBoundingClientRect().top-scroller.getBoundingClientRect().top;
          return previous;
        });
        await spotlightBadge.waitFor({state:'attached'});
        await spotlight.evaluate((shelf,previous)=>{
          let scroller=shelf.parentElement;
          while(scroller&&!(scroller.scrollHeight>scroller.clientHeight+1&&/^(auto|scroll)$/.test(getComputedStyle(scroller).overflowY)))scroller=scroller.parentElement;
          scroller??=document.scrollingElement;
          if(scroller)scroller.scrollTop=previous;
        },former);
      }else await spotlightBadge.waitFor({state:'attached'});
      if(cold){
        const { profileFirstVisit }=await import('./home-scroll-profile.mjs');
        if(mode==='previous-layout'){
          // Replay the former CSS on a disposable page, with identical React state.
          const changed=await page.evaluate(()=>{
            let count=0;
            function restore(group){
              for(const rule of group.cssRules){
                if(rule.cssRules?.length)restore(rule);
                const old=rule.selectorText;
                if(!old)continue;
                const selector=old.replaceAll('[data-watch-layout="rail"]',':has(.tsugi-watch-shared-rail)')
                  .replaceAll('[data-watch-layout="profiles"]',':has([data-ui="watch-profile-picker"])')
                  .replaceAll('[data-watch-layout="hubs"]',':has([data-ui="watch-hub-picker"])')
                  .replaceAll('[data-watch-playing]',':has(> [data-ui="direct-watch-player"])');
                if(selector!==old){rule.selectorText=selector;count++;}
              }
            }
            for(const sheet of document.styleSheets)restore(sheet);
            return count;
          });
          assert.ok(changed>=4,'Previous layout rules must be present for comparison');
          console.log('HOME_PREVIOUS_LAYOUT',changed);
        }
        const first=watch.locator('[data-ui="watch-catalogue-shelf"]').filter({hasText:/Fixture shelf 1(?:\D|$)/}).first();
        await first.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
        const firstImage=first.locator('img[data-ui="artwork"][src]').first();
        if(holding)await firstImage.waitFor({state:'attached',timeout:8000});
        else await firstImage.evaluate(img=>img.decode());
        await page.waitForTimeout(800);
        if(mode==='hidden')await page.addStyleTag({content:
          '[data-ui="watch-catalogue-shelf"] [data-ui="poster-card-image"] { opacity:0!important }'});
        if(mode==='contained')await page.addStyleTag({content:
          '[data-ui="watch-catalogue-shelf"] { contain:layout style!important }'});
        if(mode==='offscreen'){
          const height=await first.evaluate(node=>node.getBoundingClientRect().height);
          await page.addStyleTag({content:'[data-ui="watch-catalogue-shelf"] { content-visibility:auto; contain-intrinsic-block-size:auto '+height+'px }'});
        }
        if(mode==='still')await page.addStyleTag({content:
          '*, *::before, *::after { transition:none!important; animation:none!important }'});
        if(mode==='static-ancestors'||mode.startsWith('freeze-')||mode.startsWith('keep-')){
          const count=await page.evaluate(mode=>{
            let changed=0;
            const rules=[];
            function freeze(group){
              for(const rule of group.cssRules){
                if(rule.cssRules?.length)freeze(rule);
                const selector=rule.selectorText;
                if(!selector?.includes(':has('))continue;
                const kind=selector.includes('.tsugi-video-shell:has(')?'shell':
                  selector.includes(':has(.tsugi-watch-shared-rail)')?'rail':
                  /tsugi-(direct-watch|watch-hub|watch-content|watch-board)/.test(selector)?'watch':
                  /(?:html|:root|body)[^ ]*:has\(/.test(selector)?'root':'other';
                if(mode.startsWith('keep-')&&mode==='keep-'+kind)continue;
                if(mode==='freeze-hidden'&&!selector.includes('[hidden]'))continue;
                if(mode==='freeze-global'&&!['shell','root','rail'].includes(kind))continue;
                // Freeze each existing match only on this disposable diagnostic page.
                const marker='data-profile-rule-'+changed;
                let nodes;
                try{nodes=document.querySelectorAll(selector);}catch{continue;}
                if(mode==='freeze-unmatched'&&nodes.length)continue;
                if(mode==='freeze-hidden'||mode==='static-ancestors')rules.push([kind,selector.slice(0,200),nodes.length]);
                for(const node of nodes)node.setAttribute(marker,'');
                rule.selectorText='['+marker+']';
                changed++;
              }
            }
            for(const sheet of document.styleSheets)freeze(sheet);
            return {changed,rules};
          },mode);
          console.log('HOME_FROZEN_RULES',JSON.stringify(count));
        }
        try{
          await profileFirstVisit(page,first,order,mode);
          if(mode==='normal'){
            const preview=first.locator('canvas[data-catalogue-preview]').first();
            await preview.waitFor({state:'visible'});
            const state=await preview.evaluate(canvas=>{
              const img=canvas.previousElementSibling;
              const labelled=img.alt?canvas.getAttribute('aria-label')===img.alt&&canvas.getAttribute('role')==='img':canvas.getAttribute('aria-hidden')==='true';
              const hidden=getComputedStyle(img).visibility==='hidden';
              canvas.dispatchEvent(new Event('contextlost'));
              return {labelled,hidden,restored:getComputedStyle(img).visibility==='visible'&&getComputedStyle(img).opacity==='1'&&getComputedStyle(canvas).display==='none'};
            });
            assert.deepEqual(state,{labelled:true,hidden:true,restored:true});
          }
          if(!holding){
            const { measurePosterMutations }=await import('./home-scroll-profile.mjs');
            await measurePosterMutations(page,first,order,mode);
          }
        }finally{
          holding=false;
          await Promise.all(held.map(route=>route.fulfill({contentType:'image/webp',body:art,headers:{'access-control-allow-origin':'*'}})));
        }
        if(mode==='pending'){
          assert.ok(held.length,'Delayed poster requests must be exercised');
          await page.waitForFunction(()=>[...document.querySelectorAll('[data-ui="watch-catalogue-shelf"]')].some(row=>{
            const box=row.getBoundingClientRect();
            const image=row.querySelector('img[data-ui="artwork"]');
            return box.top>=0&&box.bottom<=innerHeight&&image?.naturalWidth>0;
          }),null,{timeout:8000});
          console.log('PASS: visible posters filled after release without further scrolling.');
        }
        console.log('HOME_HELD',mode,held.length);
        continue;
      }
      const hero=watch.locator('[data-ui="hero"]').filter({has:page.getByRole('button',{name:'Next featured title'})});
      const notice=watch.locator('[data-ui="watch-stream-notice"]');
      if(!baseline){
        await notice.getByRole('button',{name:'Manage addons',exact:true}).waitFor();
        const [heroBox,noticeBox]=await Promise.all([hero.boundingBox(),notice.boundingBox()]);
        assert.ok(heroBox&&noticeBox&&noticeBox.y>=heroBox.y+heroBox.height-1,
          'without a streaming addon, setup guidance belongs below the featured hero, not across the masthead');
      }
      const heading=hero.getByRole('heading',{level:2});
      const before=await heading.innerText();
      const next=hero.getByRole('button',{name:'Next featured title'});
      await next.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(before=>document.querySelector('.tsugi-home-featured h2')?.textContent?.trim()!==before,before);
      await page.keyboard.press('Tab');
      await hero.locator('img').first().evaluate(async img=>{await img.decode();});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const artworkMounts=await deep.locator('[data-ui="poster-card-image"] img,[data-ui="poster-card-image"] canvas').count();
      if(!baseline){
        assert.equal(await deep.getAttribute('data-home-artwork-ready'),'false');
        assert.equal(await deep.locator('[data-ui="artwork"]').count(),0);
        const controls=hero.locator('.tsugi-home-hero-primary,.tsugi-home-hero-secondary');
        assert.ok(await controls.count()>0,'the approved featured hero has real actions');
        const finish=await controls.evaluateAll(nodes=>nodes.map(el=>{const style=getComputedStyle(el);return [style.backdropFilter,style.borderTopLeftRadius,el.classList.contains('tsugi-home-hero-primary')?style.getPropertyValue('--tsugi-silk-action-radius').trim():'5px'];}));
        assert.ok(finish.every(([blur,radius,approved])=>blur==='none'&&radius===approved),'Home keeps the approved Silk action radius without live backdrop blur: '+JSON.stringify(finish));
      }
      const beforeScroll=custom.size;
      const shelfFourUrl=url=>publicArt?url.includes('/perf-4-'):url.includes('9814');
      const beforeDeep=[...custom].filter(shelfFourUrl).length;
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'movies-home-'+(baseline?'before':'after')+'-'+viewport.width+'.png'),animations:'disabled'});
      const layout=await cards.first().boundingBox();
      if(!baseline&&!stress){
        // Regress the actual starvation, not just average frame time. Reach a
        // previously unvisited catalogue and keep its real scroller moving for
        // much longer than the old 160ms quiet period. Artwork must begin while
        // movement continues, not only after the user stops.
        const activeScroll=await deep.evaluate(async shelf=>{
          let scroller=shelf.parentElement;
          while(scroller&&!(scroller.scrollHeight>scroller.clientHeight+1&&/^(auto|scroll)$/.test(getComputedStyle(scroller).overflowY)))scroller=scroller.parentElement;
          scroller??=document.scrollingElement;
          if(!scroller)throw Error('Missing Home scroll root');
          const box=shelf.getBoundingClientRect(),frame=scroller.getBoundingClientRect();
          const target=Math.max(2,Math.min(scroller.scrollHeight-scroller.clientHeight-2,scroller.scrollTop+box.top-frame.top-(scroller.clientHeight-box.height)/2));
          const start=performance.now();
          let readyAt=null,sourceAt=null,steps=0,maxGap=0,last=start;
          await new Promise(resolve=>{
            const move=()=>{
              const now=performance.now(),elapsed=now-start;
              maxGap=Math.max(maxGap,now-last);last=now;
              // Alternating offsets are real DOM scrolling, not synthetic events.
              scroller.scrollTop=target+(++steps%2?2:-2);
              if(readyAt===null&&shelf.getAttribute('data-home-artwork-ready')==='true')readyAt=Math.round(elapsed);
              if(sourceAt===null&&shelf.querySelector('img[data-ui="artwork"][src]'))sourceAt=Math.round(elapsed);
              if(elapsed<900)setTimeout(move,25);else resolve();
            };
            move();
          });
          return {readyAt,sourceAt,steps,maxGap:Math.round(maxGap),durationMs:Math.round(performance.now()-start)};
        });
        console.log('Home active scrolling artwork '+JSON.stringify(activeScroll));
        assert.ok(activeScroll.steps>=5,'continuous scrolling fixture exercised multiple movements');
        assert.ok(activeScroll.readyAt!==null&&activeScroll.sourceAt!==null&&activeScroll.sourceAt<activeScroll.durationMs-100,'catalogue must release images while scroll is active: '+JSON.stringify(activeScroll));
      }
      await scrollShelf(4);
      if(!baseline)await deep.locator('[data-ui="artwork"]').first().waitFor({state:'attached'});
      await page.waitForFunction(publicArt=>[...performance.getEntriesByType('resource')].some(e=>publicArt?e.name.includes('/perf-4-'):e.name.includes('tsugi-addon-art.localhost')&&e.name.includes('9814')),publicArt,{timeout:8000});
      const directPoster=cards.first().locator('img[data-ui="artwork"]');
      await directPoster.waitFor({state:'attached'});
      await page.waitForFunction(()=>[...document.querySelectorAll('[data-ui="watch-catalogue-shelf"]')].some(shelf=>shelf.textContent.includes('Fixture shelf 4')&&shelf.querySelector('img[data-ui="artwork"]')?.naturalWidth>0));
      await directPoster.evaluate(img=>img.decode());
      const painted=await page.waitForFunction(baseline=>{
        const shelf=[...document.querySelectorAll('[data-ui="watch-catalogue-shelf"]')].find(row=>
          row.querySelector('[data-ui="media-row-title"]')?.firstChild?.textContent?.trim()==='Fixture shelf 4');
        const card=shelf?.querySelector('[data-ui="poster-card"] [data-ui="poster-card-image"]');
        const img=card?.querySelector('img[data-ui="artwork"]');
        const canvas=card?.querySelector('canvas[data-catalogue-preview]');
        const paintedSurface=node=>{
          if(!node||!node.getBoundingClientRect().width||!node.getBoundingClientRect().height)return false;
          const style=getComputedStyle(node);
          return style.visibility==='visible'&&style.display!=='none'&&Number(style.opacity) >= (baseline ? .01 : .99);
        };
        if(!img?.naturalWidth)return null;
        // The performance canvas deliberately hides its decoded source image.
        // Keep checking paints and the source observer without waiting for the
        // hidden backing image to become visible in Playwright.
        if(!paintedSurface(img)&&!(canvas?.width&&canvas.height&&canvas.getAttribute('aria-label')===img.alt&&paintedSurface(canvas)))return null;
        return {observed:window.__homeObservedArtwork.has(img)};
      },baseline,{timeout:12000});
      if(!baseline){
        assert.equal(await deep.locator('[data-row-title] > [data-ui="media-row-title"]').count(),1);
        assert.equal(await deep.locator('.UI-Carousel__content').evaluate(el=>getComputedStyle(el).isolation),'isolate','catalogue hover paint is locally isolated');
      }
      const {observed}=await painted.jsonValue();
      await painted.dispose();
      if(!baseline||process.env.TSUGI_HOME_POSTER_OBSERVER_AB==='1')assert.equal(observed,baseline,'Fixed URL catalogue artwork resize observer matches A/B arm');
      console.log('Home fixed URL artwork observed: '+observed);
      if(process.env.TSUGI_HOME_POSTER_OBSERVER_AB==='1'||rowPrefetchAudit){
        await page.evaluate(()=>{
          const gaps=[];let last=performance.now(),frame;
          const tick=now=>{gaps.push(now-last);last=now;frame=requestAnimationFrame(tick);};
          frame=requestAnimationFrame(tick);
          window.__stopHomeFrameAudit=()=>{cancelAnimationFrame(frame);return {samples:gaps.length,over32ms:gaps.filter(gap=>gap>32).length,maxGapMs:Math.round(Math.max(0,...gaps))};};
        });
        for(let i=0;i<(rowPrefetchAudit?6:4);i++){
          await scrollShelf(i+1);
          await page.setViewportSize({width:viewport.width-(i%2?0:80),height:viewport.height});
          await page.waitForTimeout(150);
        }
        await page.setViewportSize(viewport);
        const metrics=await page.evaluate(()=>window.__stopHomeFrameAudit());
        assert.ok(metrics.samples>0,'frame audit observed rendering during the real scroll/resize sequence');
        console.log('Home scroll/resize frame audit '+JSON.stringify(metrics));
      }
      const now=await cards.first().boundingBox();
      assert.equal(now.width,layout.width);
      assert.equal(now.height,layout.height);
      if(!baseline&&!stress){
        const visibleReady=await page.waitForFunction(()=>{
          const shelf=[...document.querySelectorAll('[data-ui="watch-catalogue-shelf"]')].find(row=>row.querySelector('[data-ui="media-row-title"]')?.firstChild?.textContent?.trim()==='Fixture shelf 4');
          const row=shelf?.querySelector('.UI-Carousel__content');
          if(!row)return false;
          const clip=row.getBoundingClientRect();
          const visible=[...row.querySelectorAll('[data-ui="poster-card-image"]')].filter(card=>{
            const box=card.getBoundingClientRect();
            return box.width>0&&Math.min(clip.right,innerWidth,box.right)-Math.max(clip.left,0,box.left)>=box.width*.95;
          });
          const painted=node=>{
            if(!node||!node.getBoundingClientRect().width||!node.getBoundingClientRect().height)return false;
            const style=getComputedStyle(node);
            return style.visibility==='visible'&&style.display!=='none'&&Number(style.opacity)>=.99;
          };
          const loaded=visible.filter(card=>{
            const image=card.querySelector('img[data-ui="artwork"]');
            const canvas=card.querySelector('canvas[data-catalogue-preview]');
            return image?.naturalWidth>0&&(painted(image)||(canvas?.width&&canvas.height&&painted(canvas)));
          }).length;
          return visible.length>0&&loaded===visible.length?{loaded,visible:visible.length}:false;
        },null,{timeout:12000});
        console.log('Home all fully visible catalogue artwork '+JSON.stringify(await visibleReady.jsonValue()));
        await visibleReady.dispose();
        // naturalWidth is available as soon as the image header is known. Decode
        // the in-viewport pictures and allow two compositor frames before taking
        // visual evidence; a DOM-ready image is not necessarily on screen yet.
        await deep.evaluate(async shelf=>{
          const row=shelf.querySelector('.UI-Carousel__content');
          const clip=row?.getBoundingClientRect();
          if(!row||!clip)throw Error('Missing Home catalogue viewport');
          const pictures=[...row.querySelectorAll('img[data-ui="artwork"]')].filter(image=>{
            const box=image.getBoundingClientRect();
            return box.width>0&&Math.min(clip.right,innerWidth,box.right)-Math.max(clip.left,0,box.left)>=box.width*.95;
          });
          await Promise.all(pictures.map(image=>image.decode()));
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        });
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'movies-catalogue-loaded-'+viewport.width+'.png'),animations:'disabled'});
        if(pixelProbe&&screenshotDir){
          const began=Date.now();
          for(const [index,wait] of [0,100,150,250,500,1000].entries()){
            if(wait)await page.waitForTimeout(wait);
            const status=await deep.evaluate(shelf=>{
              const row=shelf.querySelector('.UI-Carousel__content');
              const clip=row?.getBoundingClientRect();
              if(!row||!clip)throw Error('Missing Home catalogue viewport');
              return [...row.querySelectorAll('img[data-ui="artwork"]')].filter(image=>{
                const box=image.getBoundingClientRect();return box.width>0&&Math.min(clip.right,innerWidth,box.right)-Math.max(clip.left,0,box.left)>=box.width*.95;
              }).map(image=>{
                const box=image.getBoundingClientRect(),style=getComputedStyle(image);
                const center={x:box.x+box.width/2,y:box.y+box.height/2};
                const stack=document.elementsFromPoint(center.x,center.y).slice(0,5).map(node=>[node.tagName,node.getAttribute('data-ui'),getComputedStyle(node).opacity]);
                const ancestors=[];let parent=image.parentElement;
                while(parent&&parent!==shelf){const css=getComputedStyle(parent);ancestors.push([parent.getAttribute('data-ui'),css.opacity,css.visibility,css.contentVisibility,css.transform]);parent=parent.parentElement;}
                return {box:[box.x,box.y,box.width,box.height],sourceKind:image.currentSrc.split(':')[0],opacity:style.opacity,visibility:style.visibility,complete:image.complete,natural:[image.naturalWidth,image.naturalHeight],stack,ancestors};
              });
            });
            const elapsed=Date.now()-began,file='public-pixel-'+index+'.png';
            await page.screenshot({path:join(screenshotDir,file),animations:'allow'});
            console.log('Home public pixel probe '+JSON.stringify({elapsed,file,status}));
          }
        }
      }
      if(rowPrefetchAudit){
        const shelves=watch.locator('[data-ui="watch-catalogue-shelf"]');
        const sixth=shelves.filter({hasText:'Fixture shelf 6'}).first();
        const seventh=shelves.filter({hasText:'Fixture shelf 7'}).first();
        await sixth.waitFor({state:'attached'});
        await scrollShelf(6);
        if(baseline){
          await page.waitForTimeout(500);
          assert.equal(await seventh.count(),0,'Pre-fix Home needs manual catalogue pagination');
          await watch.getByRole('button',{name:'Show more titles',exact:true}).click();
        }
        await seventh.waitFor({state:'attached',timeout:15000});
        await scrollShelf(7);
        const poster=seventh.locator('[data-ui="poster-card"] img[data-ui="artwork"]').first();
        await poster.waitFor({state:'attached'});
        await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-ui="watch-catalogue-shelf"]')).some(s=>s.textContent.includes('Fixture shelf 7')&&s.querySelector('img[data-ui="artwork"]')?.naturalWidth>0));
        await poster.evaluate(img=>img.decode());
        console.log('Home catalogue prefetch: '+(baseline?'manual baseline':'automatic candidate')+'; seventh shelf decoded with original title and card geometry retained');
      }
      assert.ok([...custom].some(shelfFourUrl),'poster attempts when the shelf is in view');
      if(stress){
        const cdp=await page.context().newCDPSession(page);
        await cdp.send('Performance.enable');
        const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({name,value})=>[name,value]));
        const shelf=n=>watch.locator('[data-ui="watch-catalogue-shelf"]').filter({hasText:new RegExp('Fixture shelf '+n+'(?:\\D|$)')}).first();
        const firstCard=n=>shelf(n).locator('[data-ui="poster-card"]').first();
        const initial=await metrics();
        for(const count of [6,12,18]){
          await firstCard(count).waitFor({state:'attached',timeout:15000});
          await scrollShelf(count);
          if(baseline)await watch.getByRole('button',{name:'Show more titles',exact:true}).click();
          await firstCard(count+1).waitFor({state:'attached',timeout:15000});
        }
        await firstCard(24).waitFor({state:'attached',timeout:15000});
        const populated=await metrics();
        if(order){
          const { profileScroll }=await import('./home-scroll-profile.mjs');
          await profileScroll(page,cdp,shelf(1),arm,'before-shelf-warmup');
        }
        const host=watch.locator('[data-ui="watch-catalogue-menu-host"]');
        assert.equal(await host.count(),baseline?0:1,'One shared menu host, not one menu per card');
        let fixtureCards=0;
        for(let n=1;n<=24;n++){
          const row=shelf(n);
          assert.equal(await row.locator('[data-ui="poster-card"]').count(),18,'Every declared title retains its actual card');
          if(!baseline)assert.equal(await row.locator('[data-watch-shared-menu-trigger]').count(),18,'Every card uses the same menu host');
          fixtureCards+=18;
          await scrollShelf(n);
          await firstCard(n).locator('img[data-ui="artwork"]').first().waitFor({state:'attached'});
          await firstCard(n).locator('img[data-ui="artwork"]').first().evaluate(img=>img.decode());
        }
        assert.equal(fixtureCards,432);
        await scrollShelf(1);
        await page.waitForTimeout(600);
        if(order){
          const { profileScroll }=await import('./home-scroll-profile.mjs');
          const poster=firstCard(1).locator('img[data-ui="artwork"]').first();
          const preview=firstCard(1).locator('canvas[data-catalogue-preview]');
          const fallback=noCanvas||posterHeight===270;
          if(!fallback)await preview.waitFor({state:'visible',timeout:8000});
          const geometry=await poster.evaluate(img=>{
            const canvas=img.parentElement.querySelector('canvas[data-catalogue-preview]');
            return {source:[img.naturalWidth,img.naturalHeight],box:[img.clientWidth,img.clientHeight],
              preview:canvas&&getComputedStyle(canvas).display!=='none'?[canvas.width,canvas.height]:null,
              visibility:getComputedStyle(img).visibility,dpr:devicePixelRatio,
              labelMatches:!img.alt||canvas?.getAttribute('aria-label')===img.alt};
          });
          console.log('HOME_PREVIEW '+JSON.stringify({arm,width:viewport.width,geometry}));
          assert.equal(geometry.visibility,fallback?'visible':'hidden');
          if(!fallback)assert.ok(geometry.labelMatches);
          assert.deepEqual(geometry.preview,fallback?null:geometry.box.map(n=>Math.ceil(n*geometry.dpr*1.25)));
          assert.equal(await hero.locator('canvas[data-catalogue-preview]:visible').count(),0);
          await profileScroll(page,cdp,shelf(1),arm,'warmed');
          await profileScroll(page,cdp,shelf(1),arm,'wheel');
          await scrollShelf(1);
          await page.waitForTimeout(600);
        }
        const warmed=await metrics();
        const scroll=await page.evaluate(async()=>{
          const shelves=[...document.querySelectorAll('[data-ui="watch-catalogue-shelf"]')];
          const first=shelves.find(node=>/^Fixture shelf 1(?:\D|$)/.test(node.textContent.trim()));
          const last=shelves.find(node=>/^Fixture shelf 24(?:\D|$)/.test(node.textContent.trim()));
          if(!first||!last)throw Error('Missing stress catalogue range');
          let root=first.parentElement;
          while(root&&!(root.scrollHeight>root.clientHeight+1&&/^(auto|scroll)$/.test(getComputedStyle(root).overflowY)))root=root.parentElement;
          root??=document.scrollingElement;
          if(!root)throw Error('Missing actual Home scroll root');
          const start=root.scrollTop;
          const end=Math.min(root.scrollHeight-root.clientHeight,start+last.getBoundingClientRect().top-first.getBoundingClientRect().top);
          if(end-start<500)throw Error('Stress scroll did not cover real catalogue distance');
          const loops=[];
          for(let lap=0;lap<3;lap++){
            const gaps=[];
            const from=lap%2?end:start,to=lap%2?start:end;
            root.scrollTop=from;
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            await new Promise(resolve=>{
              let started,lastFrame;
              function tick(now){
                started??=now;
                if(lastFrame!==undefined)gaps.push(now-lastFrame);
                lastFrame=now;
                const progress=Math.min(1,(now-started)/2500);
                root.scrollTop=from+(to-from)*progress;
                if(progress<1)requestAnimationFrame(tick);else resolve();
              }
              requestAnimationFrame(tick);
            });
            const sorted=[...gaps].sort((a,b)=>a-b);
            loops.push({samples:gaps.length,over32ms:gaps.filter(gap=>gap>32).length,p95Ms:sorted[Math.floor((sorted.length-1)*.95)],maxMs:Math.max(...gaps)});
            if(Math.abs(root.scrollTop-to)>4)throw Error('Stress scroll did not reach target');
            await new Promise(resolve=>setTimeout(resolve,200));
          }
          return {distance:Math.round(end-start),loops};
        });
        const afterScroll=await metrics();
        const selected=['Nodes','JSHeapUsedSize','LayoutCount','RecalcStyleCount','LayoutDuration','RecalcStyleDuration','ScriptDuration','TaskDuration'];
        const phase=(before,after)=>Object.fromEntries(selected.filter(key=>Number.isFinite(before[key])&&Number.isFinite(after[key])).map(key=>[key,{start:before[key],end:after[key],delta:after[key]-before[key]}]));
        console.log('HOME_SHARED_MENU_STRESS '+JSON.stringify({arm:baseline?'baseline':'candidate',width:viewport.width,fixtureCards,scroll,expansion:phase(initial,populated),warmup:phase(populated,warmed),steady:phase(warmed,afterScroll)}));
        await cdp.detach();

        const card=firstCard(1);
        await card.scrollIntoViewIfNeeded();
        const menu=page.locator('[data-ui="watch-card-menu"]:visible');
        await card.click({button:'right'});
        await menu.getByText('Movie 1 / 1',{exact:true}).waitFor();
        await menu.getByRole('menuitem',{name:'Add to favorites',exact:true}).click();
        await page.waitForFunction(()=>window.__stremioFixture.profiles[0].collections.favorites.some(item=>item.id==='tt981100'));
        await card.click({button:'right'});
        await menu.getByRole('menuitem',{name:'Remove from favorites',exact:true}).click();
        await page.waitForFunction(()=>!window.__stremioFixture.profiles[0].collections.favorites.some(item=>item.id==='tt981100'));
        await menu.waitFor({state:'hidden'});
        if(!baseline){
          const second=shelf(1).locator('[data-ui="poster-card"]').nth(1);
          await second.focus();
          await second.press('Shift+F10');
          await menu.getByText('Movie 1 / 2',{exact:true}).waitFor();
          await page.keyboard.press('Escape');
          await menu.waitFor({state:'hidden'});
          assert.equal(await second.evaluate(node=>document.activeElement===node),true,'Keyboard menu restores focus to the actual card');
        }
        console.log('PASS shared-menu stress: '+fixtureCards+' cards, live scoped favorite actions, '+(baseline?'local menu baseline':'single host and keyboard focus restoration'));
      }
      console.log(`${baseline?'BASELINE':'PASS'} Movies Home ${viewport.width}px: ${beforeScroll} catalogue custom artwork requests before scroll; ${beforeDeep} from shelf 4; ${artworkMounts} artwork elements mounted in shelf 4 before scroll; shelf loads on demand with unchanged card geometry.`);
    }finally{await page.close();}
  }
}

/** Exercises the exact desktop bridge, using the DOM and bridge messages on Chromium. */
export async function verifyMoviesRestoreBridgeBrowser({browser}){
  const source=await readFile(new URL('../../desktop/app/src/bridge.js',import.meta.url),'utf8');
  const bridge=source.replace(/__([A-Z0-9_]+)__/g,(_,name)=>({PLATFORM:'"windows"',PROTOCOL:'1',VERSION:'"fixture"',DEVICE:'"fixture"'})[name]??'false');
  const page=await browser.newPage();
  try{
    page.on('pageerror',error=>console.error('Restore bridge fixture:',error.message));
    await page.setContent('<main data-window-restore-intent="true"><button data-name="maximise"></button><canvas data-ui="artwork" width="100" height="100"></canvas></main>');
    await page.evaluate(()=>{
      document.hasFocus=()=>true;
      window.__restoreIpc=[];
      window.__restoreObservation={active:0,records:0,callbacks:0};
      const Observer=window.MutationObserver;
      window.__restoreObserverClass=class extends Observer{
        constructor(callback){super((records,observer)=>{window.__restoreObservation.records+=records.length;window.__restoreObservation.callbacks++;callback(records,observer);});}
        observe(...args){if(!this.active){this.active=true;window.__restoreObservation.active++;}return super.observe(...args);}
        disconnect(){if(this.active){this.active=false;window.__restoreObservation.active--;}return super.disconnect();}
      };
      window.ipc={postMessage:message=>window.__restoreIpc.push(JSON.parse(message))};
    });
    // Instrument only the bridge's own observer, not Playwright's wait/selector observers.
    const observerAnchor='const observer = new MutationObserver(';
    assert.equal(bridge.split(observerAnchor).length,2);
    await page.addScriptTag({content:bridge.replace(observerAnchor,'const observer = new window.__restoreObserverClass(')});
    await page.evaluate(()=>{
      window.aiostreamsApp.send({type:'watch-home-window-frames',active:true,overlapReplacement:true});
      window.__aiostreamsAppReceive({type:'window-state',maximized:false});
    });
    // Real bridge should not collect a whole windowed catalogue's mutations.
    const mutate=()=>page.evaluate(async()=>{
      const node=document.querySelector('main');
      for(let i=0;i<432;i++)node.setAttribute('data-fixture-catalogue',String(i));
      await new Promise(resolve=>setTimeout(resolve,30));
      return {...window.__restoreObservation};
    });
    const windowed=await mutate();
    assert.deepEqual(windowed,{active:0,records:0,callbacks:0},'Restore observer must not run while windowed');
    await page.evaluate(()=>window.__aiostreamsAppReceive({type:'window-state',maximized:true}));
    const maximized=await mutate();
    assert.equal(maximized.active,1,'observe before priming the maximized frame');
    assert.equal(maximized.records,432);
    assert.ok(maximized.callbacks>0);
    // A prior preparation can already be invalidated by focus or resize.
    // Mutate in the same browser task that observes a currently primed frame.
    await page.waitForFunction(()=>{
      const latest=window.__restoreIpc.findLast(m=>m.type==='prepare-window-restore');
      if(!latest?.opportunistic)return false;
      window.__canvasStart=window.__restoreIpc.length;
      document.querySelector('canvas').width=110;
      return true;
    },null,{timeout:3500});
    const invalidation=await page.evaluate(()=>window.__restoreIpc.slice(window.__canvasStart)
      .find(m=>m.type==='prepare-window-restore'));
    assert.equal(invalidation?.invalidate,true,JSON.stringify(invalidation));
    assert.equal(invalidation.reason,'content');
    await page.evaluate(()=>{
      window.__restoreIpc.length=0;
      document.querySelector('main').append(document.createElement('canvas'));
    });
    await page.waitForTimeout(700);
    assert.deepEqual(await page.evaluate(()=>window.__restoreIpc.filter(m=>m.opportunistic)),[],'a visible non-art canvas still prevents stale frame preparation');
    await page.evaluate(()=>document.querySelector('canvas:not([data-ui])').remove());
    await page.waitForFunction(()=>window.__restoreIpc.some(m=>m.opportunistic),null,{timeout:3500});
    const captionOnly=await page.evaluate(async()=>{
      window.__restoreIpc.length=0;
      const button=document.querySelector('[data-name="maximise"]');
      button.classList.add('hover');
      await Promise.resolve();
      button.setAttribute('data-pressed','true');
      window.aiostreamsApp.send({type:'window-maximize'});
      return window.__restoreIpc.map(message=>message.type);
    });
    assert.deepEqual(captionOnly,['window-maximize'],'caption feedback retains a prepared Restore frame');
    // Synchronous content changes at click must still invalidate a primed frame before native IPC.
    const synchronous=await page.evaluate(()=>{
      window.__restoreIpc.length=0;
      document.querySelector('main').setAttribute('data-fixture-click','changed');
      window.aiostreamsApp.send({type:'window-maximize'});
      return window.__restoreIpc.slice();
    });
    assert.equal(synchronous[0]?.type,'prepare-window-restore');
    assert.equal(synchronous[0]?.invalidate,true);
    assert.equal(synchronous[0]?.reason,'content-at-click');
    assert.equal(synchronous[1]?.type,'window-maximize');
    await page.evaluate(()=>window.__aiostreamsAppReceive({type:'window-state',maximized:false}));
    const restored=await page.evaluate(()=>({...window.__restoreObservation}));
    assert.equal(restored.active,0,'disconnect immediately after Restore');
    assert.deepEqual(await mutate(),restored,'no windowed mutations delivered after Restore');
    await page.evaluate(()=>window.__aiostreamsAppReceive({type:'window-state',maximized:true}));
    await page.waitForFunction(()=>window.__restoreObservation.active===1);
    await page.evaluate(()=>window.aiostreamsApp.send({type:'watch-home-window-frames',active:false}));
    assert.equal(await page.evaluate(()=>window.__restoreObservation.active),0,'leaving Movies Home releases observer');
    console.log('PASS Movies Restore: no windowed catalogue observation; maximized mutations, click invalidation, canvas safety and scope cleanup retained.');
  }finally{await page.close();}
}
/** Watch settings keeps its top on entry and reuses local provider identities. */
export async function verifyWatchSettingsEntryBrowser({browser,origin,installDesktopFixture,screenshotDir,baseline=false}){
  for(const viewport of [{width:2048,height:1124},{width:440,height:800}]){
    const page=await browser.newPage({viewport,locale:'en-GB',reducedMotion:'reduce'});
    try{
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
        const f=window.__stremioFixture;f.boardFixture=true;f.homePerfFixture=true;
        f.profiles[0].sources=Array.from({length:18},(_,i)=>({sourceId:103+i,enabled:true,manifest:{
          id:'fixture.'+i,name:'Fixture source '+(i+1),version:'1.0.0',resources:i?['stream']:['meta','catalog'],
          configurable:false,configurationRequired:false,p2p:false,adult:false,
          catalogs:i?[]:Array.from({length:4},(_,j)=>({id:'perf-'+(j+1),name:'Fixture shelf '+(j+1),mediaType:'movie',extras:[]}))
        }}));
      }.toString()+')();'});
      await page.goto(origin);
      await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click({timeout:90_000});
      const watch=page.locator('[data-page="direct-watch"]');
      await watch.locator('[data-ui="watch-profile-picker"] [data-profile-id="1"]').click();
      const picker=watch.locator('[data-ui="watch-hub-picker"]');
      await picker.locator('[data-watch-destination="standalone"]').click();
      await picker.getByRole('button',{name:'Continue',exact:true}).click();
      await watch.locator('[data-ui="watch-catalogue-shelf"]').filter({hasText:'Fixture shelf 4'}).last().waitFor({state:'attached'});
      await watch.evaluate(node=>node.scrollTo({top:1000,behavior:'instant'}));
      const homeTop=await watch.evaluate(node=>node.scrollTop);
      assert.ok(homeTop>200,'test enters settings from a genuinely scrolled Home');
      const settings=watch.locator('[data-ui="watch-rail-actions"]').getByRole('button',{name:'Settings',exact:true});
      // Focus the fixed rail without letting Playwright scroll the content on our behalf.
      await settings.evaluate(node=>node.focus({preventScroll:true}));
      await page.keyboard.press('Enter');
      const installed=watch.getByRole('heading',{name:'Installed addons',exact:true});
      await installed.waitFor({state:'attached'});
      await watch.locator('[data-ui="watch-installed-addons"] .tsugi-watch-addon-row').last().waitFor({state:'attached'});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const position=await installed.evaluate(node=>{const scroller=node.closest('main');const box=node.getBoundingClientRect();return {scroll:scroller.scrollTop,top:box.top,bottom:box.bottom};});
      if(!baseline)assert.ok(position.scroll<=1&&position.top>=0&&position.bottom<=viewport.height,'Your addons must open with its heading in view: '+JSON.stringify(position));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-settings-addons-'+(baseline?'before':'after')+'-'+viewport.width+'.png'),animations:'disabled'});
      await watch.evaluate(node=>node.scrollTo({top:0,behavior:'instant'}));
      const nav=watch.locator('[data-ui="watch-settings-navigation"]');
      if(viewport.width===440)await nav.getByRole('combobox',{name:'Settings section',exact:true}).selectOption('artwork');
      else await nav.getByRole('button',{name:'Artwork',exact:true}).click();
      const group=watch.getByRole('group',{name:'Rating badges',exact:true});
      await group.waitFor();
      await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
      const rows=group.getByRole('checkbox');
      assert.equal(await rows.count(),6);
      if(!baseline){
        const marks=await group.locator('[data-provider-mark]').evaluateAll(async nodes=>Promise.all(nodes.map(async mark=>{
          const img=mark.querySelector('img');if(img)await img.decode();
          const icon=mark.querySelector('svg,img')?.getBoundingClientRect();
          const row=mark.closest('label').getBoundingClientRect();
          const input=mark.closest('label').querySelector('input').getBoundingClientRect();
          const copy=mark.nextElementSibling;
          const label=copy.getBoundingClientRect();
          const range=document.createRange();range.selectNodeContents(copy);
          const centerDelta=icon?Math.abs(icon.top+icon.height/2-(input.top+input.height/2)):Infinity;
          return {id:mark.dataset.providerMark,visible:!!icon?.width&&!!icon?.height,centerDelta,lines:range.getClientRects().length,fits:!!icon&&label.right<=row.right+1&&label.left>=icon.right};
        })));
        assert.deepEqual(marks.map(mark=>mark.id),['mal','imdb','tmdb','tvmaze','mdblist','simkl']);
        assert.ok(marks.every(mark=>mark.visible&&mark.centerDelta<=1&&mark.fits&&(viewport.width<1000||mark.lines===1)),JSON.stringify(marks));
        const imdb=group.getByRole('checkbox',{name:'Show IMDb score badges',exact:true});
        const checked=await imdb.isChecked();
        await imdb.focus();await page.keyboard.press('Space');assert.equal(await imdb.isChecked(),!checked);
        await page.keyboard.press('Space');assert.equal(await imdb.isChecked(),checked);
      }
      if(screenshotDir){await group.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,'watch-settings-artwork-'+(baseline?'before':'after')+'-'+viewport.width+'.png'),animations:'disabled'});}
      console.log((baseline?'BASELINE':'PASS')+' Watch Settings '+viewport.width+'px: Home scroll '+homeTop+', installed position '+JSON.stringify(position)+', '+await group.locator('[data-provider-mark]').count()+' rating logos.');
    }catch(error){
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-settings-error-'+viewport.width+'.png'),timeout:6000}).catch(()=>{});
      throw error;
    }finally{await page.close();}
  }
}

export async function verifyAddonConfigurationBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  for(const viewport of [{width:2560,height:1440},{width:440,height:800}]){
    const page=await browser.newPage({viewport,locale:'en-GB',reducedMotion:'reduce'});
    try{
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
        const f=window.__stremioFixture;f.boardFixture=true;f.sequence=10;
        const base={version:'1.0.0',configurationRequired:false,p2p:false,adult:false};
        f.profiles[0].sources=[
          {sourceId:3,enabled:true,manifest:{...base,id:'org.fixture.meta',name:'Metadata addon fixture',configurable:true,resources:['catalog','meta'],catalogs:[{id:'search',mediaType:'movie',name:'Original films',extras:[{name:'search',required:true,options:[],optionsLimit:null}]}]}},
          {sourceId:4,enabled:false,manifest:{...base,id:'org.fixture.stream',name:'Stream addon fixture',configurable:true,resources:['stream'],catalogs:[]}},
          {sourceId:5,enabled:true,manifest:{...base,id:'org.fixture.other',name:'Nonconfigurable fixture',configurable:false,resources:['stream'],catalogs:[]}}
        ];
      }.toString()+')();'});
      await page.goto(origin);
      await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click({timeout:90_000});
      const watch=page.locator('[data-page="direct-watch"]');
      await watch.locator('[data-ui="watch-profile-picker"] [data-profile-id="1"]').click();
      const picker=watch.locator('[data-ui="watch-hub-picker"]');
      await picker.locator('[data-watch-destination="standalone"]').click();
      await picker.getByRole('button',{name:'Continue',exact:true}).click();
      await watch.locator('[data-ui="watch-rail-actions"]').getByRole('button',{name:'Settings',exact:true}).click();
      const rows=watch.locator('[data-ui="watch-installed-addons"] .tsugi-watch-addon-row');
      await rows.last().waitFor();
      const meta=rows.nth(0),stream=rows.nth(1),other=rows.nth(2);
      assert.equal(await watch.getByRole('button',{name:'Browse catalogues'}).count(),0);
      assert.equal(await watch.locator('[data-ui="stremio-catalog"]').count(),0);
      assert.equal(await other.getByRole('button',{name:'Configure',exact:true}).count(),0);
      const assertBelow=async (expanded)=>assert.ok(await expanded.evaluate(node=>{
        const row=node.closest('.tsugi-watch-addon-row'),identity=row.querySelector('.tsugi-watch-addon-identity').getBoundingClientRect(),actions=row.querySelector('.tsugi-watch-addon-actions').getBoundingClientRect(),rect=node.getBoundingClientRect();
        return rect.top>=Math.max(identity.bottom,actions.bottom)&&Math.abs(rect.left-row.getBoundingClientRect().left)<=2;
      }),'expanded addon panel belongs below its own row');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'addon-list-'+viewport.width+'.png'),animations:'disabled'});
      const configure=stream.getByRole('button',{name:'Configure',exact:true});
      await configure.focus();await page.keyboard.press('Enter');
      const panel=stream.locator('[data-ui="addon-configure"]');await panel.waitFor();await assertBelow(panel);
      assert.equal(await panel.getByRole('button',{name:'Open configuration page',exact:true}).count(),0);
      if(screenshotDir){await panel.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,'addon-update-'+viewport.width+'.png'),animations:'disabled'});}
      const field=panel.getByLabel('New manifest link',{exact:true});
      const review=panel.getByRole('button',{name:'Review update',exact:true});
      await review.waitFor();
      await field.fill('https://other.invalid/new/manifest.json');await panel.getByRole('checkbox').check();await review.click();
      await watch.getByText('The new link must belong to the same addon provider.',{exact:true}).waitFor();
      assert.equal(await field.inputValue(),'');
      await field.fill('https://example.invalid/new/manifest.json?token=fixture-only');await panel.getByRole('checkbox').check();await review.click();
      const confirmation=panel.locator('[data-ui="addon-replacement-review"]');await confirmation.waitFor();
      assert.equal(await field.count(),0);
      assert.ok(!(await panel.innerText()).includes('fixture-only'));
      assert.ok(await confirmation.getByText('Stream addon fixture · 2.0.0',{exact:true}).isVisible());
      if(screenshotDir){await panel.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,'addon-configure-'+viewport.width+'.png'),animations:'disabled'});}
      await confirmation.getByRole('button',{name:'Cancel',exact:true}).click();await panel.waitFor({state:'detached'});
      assert.ok((await stream.innerText()).includes('1.0.0'));
      await configure.click();await panel.waitFor();
      await field.fill('https://example.invalid/new/manifest.json?token=fixture-only');await panel.getByRole('checkbox').check();await review.click();
      await confirmation.getByRole('button',{name:'Apply update',exact:true}).click();await panel.waitFor({state:'detached'});
      const current=await page.evaluate(()=>window.__stremioFixture.profiles[0].sources.map(s=>[s.sourceId,s.enabled,s.manifest.version]));
      assert.deepEqual(current,[[3,true,'1.0.0'],[4,false,'2.0.0'],[5,true,'1.0.0']]);
      await configure.click();await panel.getByRole('button',{name:'Refresh manifest',exact:true}).click();await panel.waitFor({state:'detached'});
      assert.ok((await stream.innerText()).includes('2.1.0'));
      const geometry=await rows.evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {width:r.width,scroll:node.scrollWidth,client:node.clientWidth};}));
      assert.ok(geometry.every(r=>r.scroll<=r.client+1),JSON.stringify(geometry));
      console.log('PASS addon configuration '+viewport.width+': obsolete browse removed, keyboard activation, origin rejection, review cancellation, update/refresh preserve source identity/order/state, no overflow.');
    }catch(error){if(screenshotDir)await page.screenshot({path:join(screenshotDir,'addon-error-'+viewport.width+'.png')}).catch(()=>{});throw error;}
    finally{await page.close();}
  }
}

export async function openOriginalFixtureFromWatchSearch(watch){
  const back=watch.getByRole('button',{name:'Back to streaming hub',exact:true});
  if(await back.isVisible())await back.click();
  await watch.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search movies & series',exact:true}).click();
  await watch.getByRole('searchbox',{name:'Search across addons',exact:true}).fill('original');
  await watch.locator('[data-ui="watch-search-results"]').getByRole('button',{name:'First original film',exact:true}).first().click();
  await watch.locator('[data-ui="watch-play-title"]').click();
  const options=watch.page().locator('[data-ui="watch-stream-groups"] [data-stream-source]').filter({hasText:'Original addon fixture'});
  await options.waitFor();
  return options;
}
