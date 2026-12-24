//! User-supplied Refract keys and an opt-in durable outbound queue.
//! No credentials, raw provider responses or configured URLs cross back
//! into the renderer. Only exact external identities are used for writes.
use super::super::{read_bounded,text_valid,Result};
use super::history::Progress;
use serde::{Deserialize,Serialize};
use serde_json::{json,Value};
use std::{collections::BTreeSet,sync::{Arc,Mutex},time::{Duration,SystemTime,UNIX_EPOCH}};
use url::Url;

const API:&str="https://getrefract.app/v1";
const LIMIT:usize=512*1024;
const ANIME_MAPPING_LIMIT:usize=4*1024*1024;
const QUEUE_LIMIT:usize=256;
const SERVER_LINK_LIMIT:usize=8;
const SERVER_RECEIPT_LIMIT:usize=512;
const MAX_MS:u64=253402300799999;

fn valid_key(key:&str)->bool{
    key.strip_prefix("rfk_").is_some_and(|rest|!rest.is_empty()&&key.len()<=512&&
        rest.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'-'|b'_'|b'.')))
}
fn uuid(id:&str)->bool{
    id.len()==36&&id.bytes().enumerate().all(|(i,b)|if matches!(i,8|13|18|23){b==b'-'}else{b.is_ascii_hexdigit()})
}
// Harbor accepts opaque string and numeric Refract identifiers. Restrict
// the string form to safe path segments; never interpolate arbitrary URLs.
fn safe_provider_id(id:&str)->bool{
    !id.is_empty()&&id.len()<=128&&id.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'-'|b'_'))
}
fn safe_name(name:&str)->bool{
    text_valid(name,256)&&!name.contains("://")&&!name.contains("rfk_")
}
fn now_ms()->Result<u64>{
    let ms=SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_|"refract-clock")?.as_millis();
    if ms==0||ms>MAX_MS as u128{return Err("refract-clock");}
    Ok(ms as u64)
}
fn positive(s:&str)->bool{
    !s.is_empty()&&s.len()<=10&&!s.starts_with('0')&&s.bytes().all(|b|b.is_ascii_digit())&&s.parse::<u32>().is_ok()
}
fn imdb(s:&str)->bool{
    s.strip_prefix("tt").is_some_and(|v|!v.is_empty()&&v.len()<=12&&v.bytes().all(|b|b.is_ascii_digit()))
}
#[derive(Clone,PartialEq,Eq,Serialize,Deserialize)]
#[serde(rename_all="snake_case")]
enum Kind{Movie,Show,Episode}
impl Kind{fn name(&self)->&'static str{match self{Self::Movie=>"movie",Self::Show=>"show",Self::Episode=>"episode"}}}
/// Harbor's playback RefractHint, reduced to one selected viewing. It is
/// separate from local progress and carries only exact external coordinates.
#[derive(Clone,Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
pub struct WatchHint{external_id:String,season:Option<u32>,episode:Option<u32>}
#[derive(Clone,PartialEq,Eq,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
struct Identity{provider:String,id:String,kind:Kind,season:Option<u32>,number:Option<u32>}
impl Identity{
    fn title(media_type:&str,item:&str)->Option<Self>{
        let kind=match media_type{"movie"|"anime.movie"=>Kind::Movie,"series"|"anime.series"=>Kind::Show,_=>return None};
        let external=item.strip_prefix("imdb:").unwrap_or(item);
        let (provider,id)=if imdb(external){("imdb",external)}
            else if let Some(id)=item.strip_prefix(if kind==Kind::Movie{"tmdb:movie:"}else{"tmdb:tv:"}){
                if !positive(id){return None;}("tmdb",id)
            }else if let Some(id)=item.strip_prefix("tmdb:"){
                // Stremio's untyped TMDB namespace is disambiguated by the
                // exact media type, never by the title or an arbitrary guess.
                if !positive(id){return None;}("tmdb",id)
            }else if kind==Kind::Show{
                let id=item.strip_prefix("tvdb:")?;if !positive(id){return None;}("tvdb",id)
            }else{return None;};
        Some(Self{provider:provider.into(),id:id.into(),kind,season:None,number:None})
    }
    /// A grouped anime title may have a different provider or entry ID from
    /// its selected video (e.g. MAL metadata with a Kitsu stream ID).
    /// The exact provider-supplied video identifies the entry and episode.
    fn anime_episode_video(p:&Progress)->Option<Self>{
        if !matches!(p.media_type.as_str(),"series"|"anime.series"|"anime")||
            (p.media_type=="anime"&&p.item_id==p.video_id){return None;}
        let mut parts=p.video_id.split(':');
        let (provider,id,number)=(parts.next()?,parts.next()?,parts.next()?);
        if parts.next().is_some()||anime_field(provider).is_none()||!positive(id)||!positive(number){return None;}
        Some(Self{provider:provider.into(),id:id.into(),kind:Kind::Episode,season:None,number:Some(number.parse().ok()?)})
    }
    fn completed(p:&Progress)->Option<Self>{
        if !p.completed{return None;}
        if let Some(identity)=Self::anime_episode_video(p){return Some(identity);}
        // Anime entry namespaces number episodes within their own entry, not a
        // TMDB/TVDB season. Preserve that identity until the delivery lookup.
        if let Some((provider,id))=p.item_id.split_once(':').filter(|(provider,id)|anime_field(provider).is_some()&&positive(id)){
            let movie=matches!(p.media_type.as_str(),"movie"|"anime.movie")||
                (p.media_type=="anime"&&p.item_id==p.video_id);
            let (kind,number)=if movie{
                if p.item_id!=p.video_id{return None;}
                (Kind::Movie,None)
            }else if matches!(p.media_type.as_str(),"series"|"anime.series"|"anime"){
                let episode=p.video_id.strip_prefix(p.item_id.as_str())?.strip_prefix(':')?;
                if !positive(episode){return None;}
                (Kind::Episode,Some(episode.parse().ok()?))
            }else{return None;};
            return Some(Self{provider:provider.into(),id:id.into(),kind,season:None,number});
        }
        let media_type=if p.media_type=="anime"{
            if p.item_id.starts_with("tmdb:movie:"){"movie"}
            else if p.item_id!=p.video_id{"series"}else{return None;}
        }else{p.media_type.as_str()};
        let mut identity=Self::title(media_type,&p.item_id)?;
        if identity.kind==Kind::Movie{
            if p.item_id!=p.video_id{return None;}
        }else{
            let suffix=p.video_id.strip_prefix(p.item_id.as_str())?.strip_prefix(':')?;
            let (season,number)=suffix.split_once(':')?;
            if !(season=="0"||positive(season))||!positive(number){return None;}
            identity.kind=Kind::Episode;identity.season=Some(season.parse().ok()?);identity.number=Some(number.parse().ok()?);
        }
        Some(identity)
    }
    fn from_hint(p:&Progress,hint:&WatchHint)->Option<Self>{
        if !p.completed{return None;}
        let media=match p.media_type.as_str(){
            "movie"|"anime.movie"=>"movie",
            "series"|"anime.series"=>"series",
            "anime" if p.item_id==p.video_id=>"movie",
            "anime"=>"series",_=>return None,
        };
        let mut identity=Self::title(media,&hint.external_id)?;
        if identity.kind==Kind::Movie{
            if hint.season.is_some()||hint.episode.is_some(){return None;}
        }else{
            identity.kind=Kind::Episode;
            identity.season=Some(hint.season?);
            identity.number=Some(hint.episode?);
        }
        identity.valid().then_some(identity)
    }
    fn completed_with_hint(p:&Progress,hint:Option<&WatchHint>)->Option<Self>{
        let local=Self::completed(p);
        // Entry-relative playback is resolved by its actual episode identity,
        // not an approximate franchise-wide IMDb/TMDB season. Keep a valid
        // independently mapped hint as a catalogue fallback at enqueue.
        if local.as_ref().is_some_and(|id|id.kind==Kind::Episode&&anime_field(&id.provider).is_some()){
            return local;
        }
        if let Some(mapped)=hint.and_then(|h|Self::from_hint(p,h)){
            // Never replace a complete exact local identity with conflicting
            // coordinates in the same namespace. Cross-provider hints have
            // already been checked against the selected metadata by the player.
            if local.as_ref().is_some_and(|id|id.provider==mapped.provider&&*id!=mapped){return local;}
            return Some(mapped);
        }
        local
    }
    fn valid(&self)->bool{
        if anime_field(&self.provider).is_some(){
            return positive(&self.id)&&self.season.is_none()&&match self.kind{
                Kind::Movie=>self.number.is_none(),
                Kind::Episode=>self.number.is_some_and(|n|n>0),
                Kind::Show=>false,
            };
        }
        let id=match self.provider.as_str(){"imdb"=>imdb(&self.id),"tmdb"=>positive(&self.id),"tvdb"=>self.kind!=Kind::Movie&&positive(&self.id),_=>false};
        id&&match self.kind{
            Kind::Episode=>self.season.is_some()&&self.number.is_some_and(|n|n>0),
            _=>self.season.is_none()&&self.number.is_none(),
        }
    }
    fn lookup(&self)->Result<Url>{
        if !self.valid()||anime_field(&self.provider).is_some(){return Err("refract-unmatched");}
        let mut url=Url::parse(&format!("{API}/search/{}/{}",self.provider,self.id)).map_err(|_|"refract-request")?;
        url.query_pairs_mut().append_pair("type",self.kind.name());
        if let (Some(season),Some(number))=(self.season,self.number){
            url.query_pairs_mut().append_pair("season",&season.to_string()).append_pair("number",&number.to_string())
                .append_pair("numbering",if self.provider=="tvdb"{"tvdb"}else{"tmdb"});
        }
        Ok(url)
    }
}
#[derive(Clone,PartialEq,Eq)]
enum RemoteId{Text(String),Number(u64)}
impl RemoteId{
    fn parse(value:&Value)->Option<Self>{
        if let Some(id)=value.as_str().filter(|id|safe_provider_id(id)){return Some(Self::Text(id.into()));}
        value.as_u64().filter(|n|*n>0&&*n<=9007199254740991).map(Self::Number)
    }
    fn path(&self)->String{match self{Self::Text(id)=>id.clone(),Self::Number(id)=>id.to_string()}}
    fn value(&self)->Value{match self{Self::Text(id)=>json!(id),Self::Number(id)=>json!(id)}}
}
#[derive(Clone,PartialEq,Eq)]
struct Match{id:RemoteId,season:Option<u32>,number:Option<u32>}
fn unique_match(value:Value,kind:&Kind)->Result<Match>{
    let rows=value["data"].as_array().ok_or("refract-response")?;
    if rows.len()>100{return Err("refract-response");}
    let mut found:Option<Match>=None;
    for row in rows{
        if !row.is_object(){return Err("refract-response");}
        // The exact lookup query already specifies type. Some Harbor-tested
        // responses omit that redundant field; reject any explicit mismatch.
        if row.get("type").is_some_and(|v|v.as_str()!=Some(kind.name())){continue;}
        let (id,season,number)=if *kind==Kind::Episode{
            if row["show"].get("type").is_some_and(|v|v.as_str()!=Some("show")){return Err("refract-response");}
            let s=row["episode"]["season"].as_u64().and_then(|n|u32::try_from(n).ok()).ok_or("refract-response")?;
            let n=row["episode"]["number"].as_u64().and_then(|n|u32::try_from(n).ok()).filter(|n|*n>0).ok_or("refract-response")?;
            (&row["show"]["ids"]["refract"],Some(s),Some(n))
        }else{
            if row.get("episode").is_some()||row.get("show").is_some(){return Err("refract-response");}
            (&row["ids"]["refract"],None,None)
        };
        let id=RemoteId::parse(id).ok_or("refract-response")?;
        let matched=Match{id,season,number};
        if found.as_ref().is_some_and(|old|*old!=matched){return Err("refract-unmatched");}
        found=Some(matched);
    }
    found.ok_or("refract-unmatched")
}

// Bounded UTC RFC3339 conversion, no local timezone or additional dependency.
// Preserve the original completion timestamp on every retry.
fn instant(ms:u64)->Result<String>{super::history::utc_string(ms).ok_or("refract-clock")}
#[cfg(windows)]
fn request_id()->Result<String>{
    let mut bytes=[0u8;16];getrandom::fill(&mut bytes).map_err(|_|"refract-request")?;
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    let hex:String=bytes.iter().map(|b|format!("{b:02x}")).collect();
    Ok(format!("{}-{}-{}-{}-{}",&hex[..8],&hex[8..12],&hex[12..16],&hex[16..20],&hex[20..]))
}
#[cfg(not(windows))]
fn request_id()->Result<String>{Err("unsupported")}

#[derive(Clone,PartialEq,Eq,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
struct Job{
    identity:Identity,watched_at:u64,request_id:String,attempts:u32,
    // Legacy queued episodes without this field retain first-watch semantics.
    // Only an observed playback with a stable viewing ID may append a rewatch.
    #[serde(default,skip_serializing_if="std::ops::Not::not")]
    episode_rewatch:bool,
    #[serde(default,skip_serializing_if="Option::is_none")]
    fallback_identity:Option<Identity>,
    #[serde(default,skip_serializing_if="Option::is_none")]
    watchlist:Option<bool>,
}
impl Job{
    fn valid(&self)->bool{self.identity.valid()&&(if self.watchlist.is_some(){self.identity.kind!=Kind::Episode}else{self.identity.kind!=Kind::Show})&&self.watched_at>0&&
        self.watched_at<=MAX_MS&&uuid(&self.request_id)&&self.attempts<=32&&
        (!self.episode_rewatch||(self.watchlist.is_none()&&self.identity.kind==Kind::Episode))&&
        self.fallback_identity.as_ref().is_none_or(|id|self.watchlist.is_none()&&self.identity.kind==Kind::Episode&&
            id.valid()&&id.kind==self.identity.kind&&id.provider!=self.identity.provider)}
}
// The server/account scope is a SHA-256 digest made by the bundled client.
fn valid_scope(scope:&str)->bool{
    scope.len()==64&&scope.bytes().all(|b|b.is_ascii_digit()||matches!(b,b'a'..=b'f'))
}
#[derive(Clone,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
struct ServerLink{scope:String,binding_id:String}
#[derive(Clone,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Saved{
    key:String,member_id:String,username:String,enabled:bool,jobs:Vec<Job>,
    #[serde(default,skip_serializing_if="Option::is_none")]
    threshold:Option<u8>,
    sent:u32,skipped:u32,retry_at:u64,last_error:Option<String>,
    #[serde(default,skip_serializing_if="Option::is_none")]
    last_skipped_error:Option<String>,
    #[serde(default,skip_serializing_if="Vec::is_empty")]
    server_links:Vec<ServerLink>,
    #[serde(default,skip_serializing_if="Vec::is_empty")]
    server_receipts:Vec<String>,
}
fn known_error(code:&str)->bool{
    matches!(code,"refract-auth"|"refract-scope"|"refract-rate"|"refract-network"|"refract-request"|"refract-response"|"refract-rejected"|
        "refract-conflict"|"refract-unmatched"|"refract-identity"|"refract-anime-mapping"|"refract-catalogue"|"refract-queue-full"|"refract-clock"|"refract-protected"|"unsupported")
}
impl Saved{
    fn record_skip(&mut self,code:&str){
        self.skipped=self.skipped.saturating_add(1);
        self.last_error=Some(code.into());
        self.last_skipped_error=Some(code.into());
    }
    fn valid(&self)->bool{
        let mut ids=BTreeSet::new();
        let mut scopes=BTreeSet::new();
        let mut bindings=BTreeSet::new();
        let mut receipts=BTreeSet::new();
        self.server_links.len()<=SERVER_LINK_LIMIT&&
        self.server_links.iter().all(|link|valid_scope(&link.scope)&&uuid(&link.binding_id)&&scopes.insert(&link.scope)&&bindings.insert(&link.binding_id))&&
        self.server_receipts.len()<=SERVER_RECEIPT_LIMIT&&self.server_receipts.iter().all(|id|uuid(id)&&receipts.insert(id))&&
        self.threshold.is_none_or(|n|matches!(n,50|70|80|90))&&valid_key(&self.key)&&safe_provider_id(&self.member_id)&&safe_name(&self.username)&&self.jobs.len()<=QUEUE_LIMIT&&
        self.retry_at<=MAX_MS&&self.last_error.as_deref().is_none_or(known_error)&&
        self.last_skipped_error.as_deref().is_none_or(|code|self.skipped>0&&known_error(code))&&
        self.jobs.iter().all(|job|job.valid()&&ids.insert(&job.request_id))
    }
}
#[derive(Clone,Copy,Debug)]
struct Failure{code:&'static str,retry_ms:u64}
impl Failure{
    fn new(code:&'static str)->Self{Self{code,retry_ms:0}}
}
type Remote<T>=std::result::Result<T,Failure>;
fn agent()->ureq::Agent{
    ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(15))).max_redirects(0)
        .http_status_as_error(false).build().into()
}
// Match the verified Harbor contract: GET requires structured data, but a
// successful mutation is acknowledged by its HTTP status (including 204 and
// an empty 200/201). Do not retry a confirmed write because a result field is
// absent. Terminal client errors must not block later queued events.
fn decode_response(status:u16,retry_ms:u64,bytes:&[u8],read_json:bool)->Remote<Value>{
    if (200..300).contains(&status){
        return if read_json{serde_json::from_slice(bytes).map_err(|_|Failure::new("refract-response"))}else{Ok(Value::Null)};
    }
    if status==429{return Err(Failure{code:"refract-rate",retry_ms});}
    if status==401{return Err(Failure::new("refract-auth"));}
    if status==403{return Err(Failure::new("refract-scope"));}
    // A request timeout is transient, not a permanent rejected watch.
    if matches!(status,408|503){return Err(Failure{code:"refract-network",retry_ms});}
    let code=serde_json::from_slice::<Value>(bytes).ok().and_then(|v|v["code"].as_str().map(str::to_owned));
    Err(Failure::new(match (status,code.as_deref()){
        (409,Some("IN_LIBRARY"))=>"refract-protected",
        (409,_)=>"refract-conflict",
        (404,_)=>"refract-unmatched",
        (400..=499,_)=>"refract-rejected",
        (500..=599,_)=>"refract-network",
        _=>"refract-request",
    }))
}
// Only the episode rewatch POST may interpret the documented conflict as
// permission to set first-watch state. Other request decoders are unchanged.
fn decode_rewatch_response(status:u16,retry_ms:u64,bytes:&[u8],read_json:bool)->Remote<Value>{
    if status==409&&!read_json&&serde_json::from_slice::<Value>(bytes).ok().is_some_and(|v|
        v["code"].as_str()==Some("CONFLICT")&&v["detail"].as_str()==Some("not_watched")){
        return Err(Failure::new("refract-not-watched"));
    }
    decode_response(status,retry_ms,bytes,read_json)
}
fn response_with(response:ureq::http::Response<ureq::Body>,read_json:bool,
    decode:fn(u16,u64,&[u8],bool)->Remote<Value>)->Remote<Value>{
    let status=response.status().as_u16();
    let retry_ms=response.headers().get("Retry-After").and_then(|v|v.to_str().ok())
        .and_then(|v|v.parse::<u64>().ok()).unwrap_or(60).clamp(1,86400)*1000;
    if (!read_json&&(200..300).contains(&status))||matches!(status,401|403|408|429|503){
        return decode(status,retry_ms,&[],read_json);
    }
    let bytes=read_bounded(response.into_body().into_reader(),LIMIT).map_err(|_|Failure::new("refract-response"))?;
    decode(status,retry_ms,&bytes,read_json)
}
fn response(response:ureq::http::Response<ureq::Body>,read_json:bool)->Remote<Value>{
    response_with(response,read_json,decode_response)
}
fn get(key:&str,url:&str)->Remote<Value>{
    let bearer=format!("Bearer {key}");
    response(agent().get(url).header("Accept","application/json").header("Authorization",bearer.as_str())
        .call().map_err(|_|Failure::new("refract-network"))?,true)
}
fn member(key:&str)->Result<(String,String)>{
    if !valid_key(key){return Err("refract-auth");}
    let url=format!("{API}/me");let v=get(key,&url).map_err(|e|e.code)?;
    parse_member(&v)
}
fn parse_member(v:&Value)->Result<(String,String)>{
    let id=RemoteId::parse(&v["id"]).ok_or("refract-response")?.path();
    let name=v["username"].as_str().filter(|v|safe_name(v))
        .or_else(||v["display_name"].as_str().filter(|v|safe_name(v))).unwrap_or("Connected");
    Ok((if uuid(&id){id.to_ascii_lowercase()}else{id},name.into()))
}
// AniZip is consulted only for an opt-in queued anime watch, by exact
// public entry ID. Its request never receives the Refract key or account.
fn anime_field(provider:&str)->Option<&'static str>{
    match provider{"kitsu"=>Some("kitsu_id"),"mal"=>Some("mal_id"),"anilist"=>Some("anilist_id"),"anidb"=>Some("anidb_id"),_=>None}
}
fn mapping_number(value:&Value)->Option<u32>{
    if let Some(n)=value.as_u64(){return u32::try_from(n).ok().filter(|n|*n>0);}
    value.as_str().filter(|s|positive(s)).and_then(|s|s.parse().ok())
}
fn mapped_anime_urls(identity:&Identity,data:&Value)->Result<Vec<Url>>{
    const MISSING:&str="refract-anime-mapping";
    if !identity.valid(){return Err("refract-identity");}
    let field=anime_field(&identity.provider).ok_or("refract-identity")?;
    let mappings=&data["mappings"];
    let requested=identity.id.parse::<u32>().map_err(|_|"refract-identity")?;
    if mapping_number(&mappings[field])!=Some(requested){return Err(MISSING);}
    let url=|path:String|Url::parse(&path).map_err(|_|"refract-request");
    let mut urls=Vec::new();
    if identity.kind==Kind::Movie{
        if !mappings["type"].as_str().is_some_and(|s|s.eq_ignore_ascii_case("movie")){return Err(MISSING);}
        if let Some(id)=mappings["imdb_id"].as_str().filter(|s|imdb(s)){
            urls.push(url(format!("{API}/search/imdb/{id}?type=movie"))?);
        }
        if let Some(id)=mappings["themoviedb_id"].as_str().and_then(|s|s.strip_prefix("movie:").or_else(||s.strip_prefix("tmdb:movie:"))).filter(|s|positive(s)){
            urls.push(url(format!("{API}/search/tmdb/{id}?type=movie"))?);
        }
    }else{
        let entry=identity.number.ok_or(MISSING)?.to_string();
        let episodes=data["episodes"].as_object().ok_or(MISSING)?;
        let episode=episodes.get(&entry).filter(|v|v.is_object()).ok_or(MISSING)?;
        if !episode["episode"].is_null()&&mapping_number(&episode["episode"])!=identity.number{return Err(MISSING);}
        // AniZip's seasonNumber/episodeNumber are TVDB aired coordinates.
        // Prefer the actual episode-specific TVDB ID, then its verified
        // aired/absolute order, and allow Refract to translate to TMDB order.
        if let Some(id)=mapping_number(&episode["tvdbId"]){
            if episodes.values().filter(|row|mapping_number(&row["tvdbId"])==Some(id)).count()!=1{return Err(MISSING);}
            urls.push(url(format!("{API}/search/tvdb/{id}?type=episode"))?);
        }
        let title_show=mapping_number(&mappings["thetvdb_id"]);
        let show_id=|row:&Value|mapping_number(&row["tvdbShowId"]).or(title_show);
        let coordinates=|row:&Value|->Option<(u32,u32,u32)>{
            let show=show_id(row)?;
            let season=u32::try_from(row["seasonNumber"].as_u64()?).ok()?;
            let number=mapping_number(&row["episodeNumber"])?;
            Some((show,season,number))
        };
        if let Some((show,season,number))=coordinates(episode){
            if episodes.values().filter(|row|coordinates(row)==Some((show,season,number))).count()!=1{return Err(MISSING);}
            urls.push(url(format!("{API}/search/tvdb/{show}?type=episode&season={season}&number={number}&numbering=tvdb"))?);
        }
        let absolute=|row:&Value|->Option<(u32,u32)>{
            Some((show_id(row)?,mapping_number(&row["absoluteEpisodeNumber"])?))
        };
        if let Some((show,number))=absolute(episode){
            if episodes.values().filter(|row|absolute(row)==Some((show,number))).count()!=1{return Err(MISSING);}
            // Refract ignores season with absolute numbering. Never use the
            // local entry number in place of the provider's absolute number.
            urls.push(url(format!("{API}/search/tvdb/{show}?type=episode&season=1&number={number}&numbering=absolute"))?);
        }
        // An IMDb show ID can also be looked up using explicit TVDB numbering.
        // Never relabel AniZip aired coordinates as TMDB coordinates.
        let mapped_pair=|row:&Value|->Option<(u32,u32)>{
            Some((u32::try_from(row["seasonNumber"].as_u64()?).ok()?,mapping_number(&row["episodeNumber"])?))
        };
        if let (Some(id),Some((season,number)))=(mappings["imdb_id"].as_str().filter(|s|imdb(s)),mapped_pair(episode)){
            if episodes.values().filter(|row|mapped_pair(row)==Some((season,number))).count()==1{
                urls.push(url(format!("{API}/search/imdb/{id}?type=episode&season={season}&number={number}&numbering=tvdb"))?);
            }
        }
    }
    if urls.is_empty(){Err(MISSING)}else{Ok(urls)}
}
#[cfg(test)]
fn mapped_anime_url(identity:&Identity,data:&Value)->Result<Url>{
    mapped_anime_urls(identity,data)?.into_iter().next().ok_or("refract-anime-mapping")
}
fn fetch_anime_mapping(identity:&Identity)->Remote<Value>{
    let field=anime_field(&identity.provider).ok_or(Failure::new("refract-unmatched"))?;
    if !identity.valid(){return Err(Failure::new("refract-unmatched"));}
    let url=format!("https://api.ani.zip/mappings?{field}={}",identity.id);
    log::info!("AniZip lookup {}:{}",identity.provider,identity.id);
    let response=agent().get(url.as_str()).header("Accept","application/json")
        .call().map_err(|_|Failure::new("refract-network"))?;
    let status=response.status().as_u16();
    log::info!("AniZip HTTP {}",status);
    if status==404{return Err(Failure::new("refract-anime-mapping"));}
    if !(200..300).contains(&status){
        let retry_ms=response.headers().get("Retry-After").and_then(|v|v.to_str().ok())
            .and_then(|v|v.parse::<u64>().ok()).unwrap_or(60).clamp(1,86400)*1000;
        return Err(Failure{code:if status==429{"refract-rate"}else{"refract-network"},retry_ms});
    }
    let bytes=read_bounded(response.into_body().into_reader(),ANIME_MAPPING_LIMIT).map_err(|_|Failure::new("refract-response"))?;
    serde_json::from_slice(&bytes).map_err(|_|Failure::new("refract-response"))
}
fn resolve_candidates(identity:&Identity,urls:Vec<Url>,mut lookup:impl FnMut(&Url)->Remote<Value>)->Remote<Match>{
    for url in &urls{
        // RE-Harbor lookupRefract treats HTTP 404 as an empty result.
        // get() maps HTTP 404 to refract-unmatched; this is before parsing
        // any result rows, so ambiguity below still stops the entire lookup.
        // Only URLs constructed from validated public IDs reach this log.
        // Never log a key, account ID, addon URL, or raw provider response.
        log::info!("lookup {}?{}",url.path(),url.query().unwrap_or(""));
        let data=match lookup(url){
            Ok(data)=>data,
            Err(error) if error.code=="refract-unmatched"=>{log::info!("lookup not found (HTTP 404)");continue;},
            Err(error)=>{log::warn!("lookup failed: {}",error.code);return Err(error);},
        };
        // Empty results and lookup 404 permit the next verified mapping only.
        // Do not continue after ambiguous or malformed successful responses.
        if data["data"].as_array().is_some_and(Vec::is_empty){
            log::info!("lookup returned no catalogue entry");continue;
        }
        let result=unique_match(data,&identity.kind).map_err(Failure::new);
        match &result{
            Ok(matched)=>log::info!("lookup matched canonical season={:?} episode={:?}",matched.season,matched.number),
            Err(error)=>log::warn!("lookup result rejected: {}",error.code),
        }
        return result;
    }
    Err(Failure::new("refract-catalogue"))
}
fn resolve(key:&str,identity:&Identity)->Remote<Match>{
    let urls=if anime_field(&identity.provider).is_some(){
        mapped_anime_urls(identity,&fetch_anime_mapping(identity)?).map_err(Failure::new)?
    }else{vec![identity.lookup().map_err(Failure::new)?]};
    resolve_candidates(identity,urls,|url|get(key,url.as_str()))
}
// Only an empty catalogue lookup permits a second independently verified
// identity. Ambiguous results, network/auth errors, and writes never do.
fn resolve_job_with(job:&Job,mut lookup:impl FnMut(&Identity)->Remote<Match>)->Remote<Match>{
    match lookup(&job.identity){
        Err(error) if error.code=="refract-catalogue"&&job.fallback_identity.is_some()=>{
            log::info!("primary lookup empty; trying retained exact identity");
            lookup(job.fallback_identity.as_ref().unwrap())
        }
        result=>result,
    }
}
// First watches are state-setting; subsequent real viewings are append-only.
// Refract's documented not_watched conflict is the only safe fallback.
// Preserve the original timestamp and the same POST key on every retry.
fn send_episode(job:&Job,matched:&Match,mut write:impl FnMut(bool,&str,Value,Option<&str>)->Remote<()>)->Remote<()>{
    let watched_at=instant(job.watched_at).map_err(Failure::new)?;
    let (season,number)=(matched.season.ok_or(Failure::new("refract-unmatched"))?,
        matched.number.ok_or(Failure::new("refract-unmatched"))?);
    if job.episode_rewatch{
        let body=json!({"show_id":matched.id.value(),"season":season,"number":number,"watched_at":watched_at});
        match write(true,"/history/rewatches",body,Some(&job.request_id)){
            Err(error) if error.code=="refract-not-watched"=>{},
            result=>return result,
        }
    }
    let path=format!("/history/episodes/{}/{season}/{number}",matched.id.path());
    write(false,&path,json!({"watched_at":watched_at}),None)
}
fn send_watch(key:&str,job:&Job,matched:Match)->Remote<()>{
    let watched_at=instant(job.watched_at).map_err(Failure::new)?;
    let bearer=format!("Bearer {key}");let agent=agent();
    if job.identity.kind==Kind::Movie{
        let url=format!("{API}/history/movies");let idem=format!("\"{}\"",job.request_id);
        let body=json!({"movie_id":matched.id.value(),"watched_at":watched_at}).to_string();
        response(agent.post(url.as_str()).header("Accept","application/json").header("Authorization",bearer.as_str())
            .header("Content-Type","application/json").header("Idempotency-Key",idem.as_str())
            .send(body).map_err(|_|Failure::new("refract-network"))?,false)?;
    }else{
        send_episode(job,&matched,|append,path,body,id|{
            let url=format!("{API}{path}");
            let request=if append{agent.post(url.as_str())}else{agent.put(url.as_str())};
            let request=request.header("Accept","application/json").header("Authorization",bearer.as_str())
                .header("Content-Type","application/json");
            let request=if let Some(id)=id{request.header("Idempotency-Key",format!("\"{id}\"").as_str())}else{request};
            let reply=request.send(body.to_string()).map_err(|_|Failure::new("refract-network"))?;
            log::info!("episode {} S{:?}E{:?}: HTTP {}",if append{"rewatch"}else{"first watch"},
                matched.season,matched.number,reply.status().as_u16());
            response_with(reply,false,if append{decode_rewatch_response}else{decode_response}).map(|_|())
        })?;
    }
    Ok(())
}
// A single native delivery is permitted to cross the lookup/write boundary
// only while its owner is current. The gate is held for the transition, not
// for network I/O. The actor can cancel lookup or reject an account change
// after the mutation is authorized; it never blocks waiting for a request.
#[derive(Clone,Copy,PartialEq,Eq)]
enum Phase{Lookup,Writing,Cancelled}
#[derive(Clone)]
pub(super) struct Delivery{
    key:String,member_id:String,job:Job,gate:Arc<Mutex<Phase>>,
}
pub(super) struct DeliveryResult(Option<Remote<()>>);
impl Delivery{
    pub(super) fn cancel_before_write(&self)->bool{
        let Ok(mut phase)=self.gate.lock()else{return false;};
        if *phase==Phase::Writing{return false;}
        *phase=Phase::Cancelled;true
    }
    fn begin_write(&self)->bool{
        let Ok(mut phase)=self.gate.lock()else{return false;};
        if *phase!=Phase::Lookup{return false;}
        *phase=Phase::Writing;true
    }
    pub(super) fn run(&self)->DeliveryResult{
        let matched=resolve_job_with(&self.job,|identity|resolve(&self.key,identity));
        if !self.begin_write(){return DeliveryResult(None);}
        DeliveryResult(Some(matched.and_then(|matched|{
            if let Some(add)=self.job.watchlist{
                let url=format!("{API}/watchlist/{}",matched.id.path());
                let bearer=format!("Bearer {}",self.key);
                let agent=agent();
                let result=if add{
                    agent.put(url.as_str()).header("Accept","application/json").header("Authorization",bearer.as_str()).send("")
                }else{
                    agent.delete(url.as_str()).header("Accept","application/json").header("Authorization",bearer.as_str()).call()
                };
                return response(result.map_err(|_|Failure::new("refract-network"))?,false).map(|_|());
            }
            send_watch(&self.key,&self.job,matched)
        })))
    }
    #[cfg(test)]
    pub(super) fn succeeded_for_test(&self)->DeliveryResult{
        assert!(self.begin_write());
        DeliveryResult(Some(Ok(())))
    }
    pub(super) fn interrupted(&self)->DeliveryResult{
        if self.cancel_before_write(){DeliveryResult(None)}
        else{DeliveryResult(Some(Err(Failure::new("refract-network"))))}
    }
}
#[derive(Clone,Default)]
pub(super) struct Connection{saved:Option<Saved>}
impl Connection{
    pub(super) fn restored(saved:Option<Saved>)->Result<Self>{
        if saved.as_ref().is_some_and(|s|!s.valid()){return Err("profile-store");}
        Ok(Self{saved})
    }
    pub(super) fn saved(&self)->Option<Saved>{self.saved.clone()}
    pub(super) fn status(&self)->Value{
        let s=self.saved.as_ref();
        let mut status=json!({"connected":s.is_some(),"username":s.map(|v|v.username.as_str()),"enabled":s.is_some_and(|v|v.enabled),
            "threshold":s.and_then(|v|v.threshold),"pending":s.map_or(0,|v|v.jobs.len()),"sent":s.map_or(0,|v|v.sent),"skipped":s.map_or(0,|v|v.skipped),
            "retryAt":s.map_or(0,|v|v.retry_at),"lastError":s.and_then(|v|v.last_error.as_deref())});
        if let Some(reason)=s.and_then(|v|v.last_skipped_error.as_deref()){
            status["lastSkippedError"]=json!(reason);
        }
        status
    }
    pub(super) fn has_server_scope(&self,scope:&str)->bool{
        self.saved.as_ref().is_some_and(|s|s.server_links.iter().any(|link|link.scope==scope))
    }
    pub(super) fn server_status(&self,scope:&str)->Result<Value>{
        if !valid_scope(scope){return Err("refract-request");}
        let mut status=self.status();
        status["bindingId"]=json!(self.saved.as_ref().and_then(|s|s.server_links.iter().find(|link|link.scope==scope)).map(|link|link.binding_id.as_str()));
        Ok(status)
    }
    pub(super) fn set_server_link(&mut self,scope:String,enabled:bool)->Result<Value>{
        if !valid_scope(&scope){return Err("refract-request");}
        let saved=self.saved.as_mut().ok_or("refract-disconnected")?;
        if enabled{
            if !saved.server_links.iter().any(|link|link.scope==scope){
                if saved.server_links.len()>=SERVER_LINK_LIMIT{return Err("refract-request");}
                saved.server_links.push(ServerLink{scope:scope.clone(),binding_id:request_id()?});
            }
        }else{saved.server_links.retain(|link|link.scope!=scope);}
        self.server_status(&scope)
    }
    // Server playback uses the same durable outbound queue, but must never
    // replace direct-Watch local resume history. A receipt survives delivery,
    // a source change, renderer retry and application restart.
    pub(super) fn record_server(&mut self,scope:&str,binding_id:&str,mut progress:Progress,viewing_id:&str)->Result<Value>{
        if !valid_scope(scope)||!uuid(binding_id)||!uuid(viewing_id)||!progress.valid(){return Err("invalid-watch-progress");}
        let saved=self.saved.as_ref().ok_or("refract-disconnected")?;
        if !saved.server_links.iter().any(|link|link.scope==scope&&link.binding_id==binding_id){return Err("refract-conflict");}
        if saved.server_receipts.iter().any(|id|id==viewing_id){return Ok(json!({"recorded":true}));}
        if !self.qualifies(&progress,Some(viewing_id)){return Ok(json!({"recorded":false}));}
        progress.completed=true;
        progress.position_ms=progress.duration_ms;
        let identity=Identity::completed(&progress).ok_or("refract-unmatched")?;
        if saved.jobs.len()>=QUEUE_LIMIT{return Err("refract-queue-full");}
        let at=now_ms()?;
        self.enqueue(&progress,at,Some(viewing_id));
        let saved=self.saved.as_mut().ok_or("refract-disconnected")?;
        // Each observed viewing must have its own durable entry before the
        // server receipt is acknowledged, for movies and episodes alike.
        if !saved.jobs.iter().any(|j|j.watchlist.is_none()&&j.identity==identity&&j.request_id==viewing_id&&j.watched_at==at){
            return Err("refract-request");
        }
        saved.server_receipts.push(viewing_id.into());
        if saved.server_receipts.len()>SERVER_RECEIPT_LIMIT{saved.server_receipts.remove(0);}
        Ok(json!({"recorded":true}))
    }
    pub(super) fn connect(&mut self,key:String)->Result<Value>{
        let (member_id,username)=member(&key)?;
        if let Some(saved)=&mut self.saved{
            if saved.member_id!=member_id{return Err("refract-account-changed");}
            saved.key=key;saved.username=username;
            if matches!(saved.last_error.as_deref(),Some("refract-auth"|"refract-scope")){
                saved.retry_at=0;saved.last_error=None;
            }
        }else{
            self.saved=Some(Saved{key,member_id,username,enabled:false,threshold:None,jobs:Vec::new(),sent:0,skipped:0,retry_at:0,last_error:None,last_skipped_error:None,server_links:Vec::new(),server_receipts:Vec::new()});
        }
        Ok(self.status())
    }
    pub(super) fn enable(&mut self,enabled:bool)->Result<Value>{
        self.saved.as_mut().ok_or("refract-disconnected")?.enabled=enabled;
        Ok(self.status())
    }
    pub(super) fn set_threshold(&mut self,value:Option<u8>)->Result<Value>{
        if value.is_some_and(|n|!matches!(n,50|70|80|90)){return Err("refract-request");}
        self.saved.as_mut().ok_or("refract-disconnected")?.threshold=value;
        Ok(self.status())
    }
    pub(super) fn qualifies(&self,p:&Progress,viewing_id:Option<&str>)->bool{
        self.saved.as_ref().is_some_and(|s|s.enabled&&(p.completed||
            (viewing_id.is_some()&&s.threshold.is_some_and(|n|p.position_ms*100>=p.duration_ms*u64::from(n)))))
    }
    pub(super) fn disconnect(&mut self,discard_pending:bool)->Result<Value>{
        if self.saved.as_ref().is_some_and(|s|!s.jobs.is_empty())&&!discard_pending{return Err("refract-pending");}
        self.saved=None;Ok(self.status())
    }
    pub(super) fn enqueue(&mut self,progress:&Progress,watched_at:u64,viewing_id:Option<&str>){
        self.enqueue_with_hint(progress,watched_at,viewing_id,None);
    }
    pub(super) fn enqueue_with_hint(&mut self,progress:&Progress,watched_at:u64,viewing_id:Option<&str>,hint:Option<&WatchHint>){
        let Some(saved)=self.saved.as_mut().filter(|s|s.enabled)else{return;};
        let Some(identity)=Identity::completed_with_hint(progress,hint)else{
            log::warn!("watch identity rejected: media={} hint={} item_anime_entry={} video_anime_entry={}",
                progress.media_type,hint.is_some(),progress.item_id.split_once(':').is_some_and(|(p,_)|anime_field(p).is_some()),
                progress.video_id.split_once(':').is_some_and(|(p,_)|anime_field(p).is_some()));
            saved.record_skip("refract-identity");return;
        };
        let fallback_identity=if identity.kind==Kind::Episode{
            [Identity::completed(progress),hint.and_then(|h|Identity::from_hint(progress,h))].into_iter().flatten()
                .find(|other|other.valid()&&other.kind==identity.kind&&other.provider!=identity.provider)
        }else{None};
        log::info!("watch identity {}:{} season={:?} episode={:?} fallback={}",
            identity.provider,identity.id,identity.season,identity.number,fallback_identity.is_some());
        // Preserve the actual playback UUID for both media kinds, not just
        // movies. Manual/legacy episode events without a UUID remain PUT-only.
        let episode_rewatch=identity.kind==Kind::Episode&&viewing_id.is_some();
        if let Some(id)=viewing_id{
            if !uuid(id){saved.record_skip("refract-request");return;}
            if let Some(previous)=saved.jobs.iter().find(|j|j.request_id==id){
                if previous.identity!=identity||previous.watched_at!=watched_at{
                    saved.record_skip("refract-conflict");
                }
                return;
            }
        }else if saved.jobs.iter().any(|j|j.watchlist.is_none()&&j.identity==identity&&(identity.kind!=Kind::Movie||j.watched_at==watched_at)){return;}
        if saved.jobs.len()>=QUEUE_LIMIT{saved.record_skip("refract-queue-full");return;}
        match viewing_id.map(str::to_owned).map(Ok).unwrap_or_else(request_id){
            Ok(request_id)=>saved.jobs.push(Job{identity,watched_at,request_id,attempts:0,episode_rewatch,fallback_identity,watchlist:None}),
            Err(code)=>{saved.record_skip(code);}
        }
    }
    // Explicit "sync next" requests now acknowledge queue state; the same
    // scheduler handles both manual and automatic delivery, with one flight.
    pub(super) fn sync(&self)->Result<Value>{
        let saved=self.saved.as_ref().ok_or("refract-disconnected")?;
        if !saved.enabled{return Err("refract-paused");}
        Ok(self.status())
    }
    pub(super) fn delivery(&self)->Option<Delivery>{
        let saved=self.saved.as_ref()?;
        if saved.retry_at>now_ms().ok()?{return None;}
        let job=saved.jobs.iter().find(|job|saved.enabled||job.watchlist.is_some())?;
        Some(Delivery{key:saved.key.clone(),member_id:saved.member_id.clone(),job:job.clone(),
            gate:Arc::new(Mutex::new(Phase::Lookup))})
    }
    pub(super) fn finish_delivery(&mut self,delivery:&Delivery,result:&DeliveryResult)->Result<bool>{
        let Some(outcome)=result.0.as_ref()else{return Ok(false);};
        let Some(saved)=self.saved.as_mut()else{return Ok(false);};
        // Commit only the exact queued job and its original account, even if
        // another profile is now active. Never mutate the replacement queue.
        if (!saved.enabled&&delivery.job.watchlist.is_none())||saved.key!=delivery.key||saved.member_id!=delivery.member_id{return Ok(false);}
        let Some(index)=saved.jobs.iter().position(|job|job==&delivery.job)else{return Ok(false);};
        let now=now_ms()?;
        match outcome{
            Ok(())=>{saved.jobs.remove(index);saved.sent=saved.sent.saturating_add(1);
                if saved.last_error.as_deref()!=Some("refract-queue-full"){saved.last_error=None;}
                saved.retry_at=0;},
            Err(error)=>{
                log::warn!("delivery failed: {}:{} season={:?} episode={:?} code={}",
                    delivery.job.identity.provider,delivery.job.identity.id,delivery.job.identity.season,delivery.job.identity.number,error.code);
                saved.last_error=Some(error.code.into());
                if matches!(error.code,"refract-unmatched"|"refract-identity"|"refract-anime-mapping"|"refract-catalogue"|"refract-rejected"|"refract-protected"){
                    saved.jobs.remove(index);saved.record_skip(error.code);saved.retry_at=0;
                }else{
                    let job=&mut saved.jobs[index];job.attempts=job.attempts.saturating_add(1).min(32);
                    let delay=if matches!(error.code,"refract-auth"|"refract-scope"){3600000}else{5000u64*(1u64<<job.attempts.min(9))};
                    saved.retry_at=now.saturating_add(delay.max(error.retry_ms)).min(MAX_MS);
                }
            }
        }
        Ok(true)
    }
    pub(super) fn watchlist(&mut self,media_type:&str,item_id:&str,add:bool)->Result<Value>{
        let saved=self.saved.as_mut().ok_or("refract-disconnected")?;
        let identity=Identity::title(media_type,item_id).ok_or("refract-unmatched")?;
        let existing=saved.jobs.iter().position(|j|j.watchlist.is_some()&&j.identity==identity);
        if let Some(index)=existing{
            if saved.jobs[index].watchlist==Some(add){return Ok(json!({"result":"queued"}));}
        }else if saved.jobs.len()>=QUEUE_LIMIT{return Err("refract-queue-full");}
        // The profile actor cancels a pending lookup or refuses an in-flight
        // write before changing the latest requested membership.
        let job=Job{identity,watched_at:now_ms()?,request_id:request_id()?,attempts:0,episode_rewatch:false,fallback_identity:None,watchlist:Some(add)};
        if let Some(index)=existing{saved.jobs.remove(index);}
        saved.jobs.push(job);
        Ok(json!({"result":"queued"}))
    }
}

#[cfg(test)]
mod tests{
    use super::*;
    const ID:&str="3f2a9c4e-6b1d-4e8a-9c27-5d0b8e41f6a2";
    fn progress(media_type:&str,item:&str,video:&str)->Progress{
        Progress{media_type:media_type.into(),item_id:item.into(),video_id:video.into(),title:"Fixture".into(),
            episode_title:None,position_ms:120000,duration_ms:120000,completed:true}
    }
    fn connection()->Connection{
        Connection::restored(Some(Saved{key:"rfk_fixture-only".into(),member_id:ID.into(),username:"Fixture".into(),
            enabled:false,threshold:None,jobs:Vec::new(),sent:0,skipped:0,retry_at:0,last_error:None,last_skipped_error:None,server_links:Vec::new(),server_receipts:Vec::new()})).unwrap()
    }
    #[cfg(windows)]
    #[test]
    fn server_link_is_explicit_account_scoped_revocable_and_receipted(){
        let mut c=connection();
        let scope="a".repeat(64);
        let other="b".repeat(64);
        let viewing="00000000-0000-4000-8000-000000000001";
        let rewatch="00000000-0000-4000-8000-000000000002";
        let p=progress("movie","tt123","tt123");
        assert_eq!(c.server_status(&scope).unwrap()["bindingId"],Value::Null);
        let linked=c.set_server_link(scope.clone(),true).unwrap();
        let binding=linked["bindingId"].as_str().unwrap().to_owned();
        assert_eq!(c.record_server(&scope,&binding,p.clone(),viewing).unwrap()["recorded"],false);
        c.enable(true).unwrap();
        c.set_threshold(Some(70)).unwrap();
        let mut partial=p.clone();partial.completed=false;partial.position_ms=80_000;
        assert_eq!(c.record_server(&scope,&binding,partial.clone(),viewing).unwrap()["recorded"],false);
        partial.position_ms=90_000;
        assert_eq!(c.record_server(&other,&binding,partial.clone(),viewing),Err("refract-conflict"));
        assert_eq!(c.record_server(&scope,&binding,partial,viewing).unwrap()["recorded"],true);
        assert_eq!(c.status()["pending"],1);
        let due=c.delivery().unwrap();
        c.finish_delivery(&due,&DeliveryResult(Some(Ok(())))).unwrap();
        let mut c=Connection::restored(c.saved()).unwrap();
        assert_eq!(c.record_server(&scope,&binding,p.clone(),viewing).unwrap()["recorded"],true);
        assert_eq!(c.status()["pending"],0);
        assert_eq!(c.record_server(&scope,&binding,p.clone(),rewatch).unwrap()["recorded"],true);
        assert_eq!(c.status()["pending"],1);
        c.set_server_link(scope.clone(),false).unwrap();
        assert_eq!(c.record_server(&scope,&binding,p.clone(),viewing),Err("refract-conflict"));
        let next=c.set_server_link(scope.clone(),true).unwrap();
        assert_ne!(next["bindingId"],binding);
        assert_eq!(c.record_server(&scope,&binding,p,viewing),Err("refract-conflict"));
        assert!(c.server_status("raw-server-address").is_err());
    }
    #[cfg(windows)]
    #[test]
    fn latest_watchlist_request_survives_restart_and_runs_with_history_paused(){
        let mut c=connection();
        assert_eq!(c.watchlist("movie","tt123",true).unwrap()["result"],"queued");
        let earlier=c.delivery().unwrap();
        c.watchlist("movie","tt123",false).unwrap();
        c.watchlist("movie","tt123",false).unwrap();
        assert_eq!(c.status()["pending"],1);
        let mut restored=Connection::restored(c.saved()).unwrap();
        assert!(!restored.finish_delivery(&earlier,&DeliveryResult(Some(Ok(())))).unwrap());
        let due=restored.delivery().unwrap();
        assert_eq!(due.job.watchlist,Some(false));
        restored.finish_delivery(&due,&DeliveryResult(Some(Err(Failure::new("refract-network"))))).unwrap();
        assert!(restored.delivery().is_none());
        assert_eq!(restored.status()["pending"],1);
    }
    #[test]
    fn exact_id_and_episode_numbering_never_guess(){
        let movie=Identity::completed(&progress("movie","tt123","tt123")).unwrap();
        assert_eq!(movie.lookup().unwrap().as_str(),"https://getrefract.app/v1/search/imdb/tt123?type=movie");
        let episode=Identity::completed(&progress("series","tvdb:123","tvdb:123:0:2")).unwrap();
        assert_eq!(episode.lookup().unwrap().as_str(),"https://getrefract.app/v1/search/tvdb/123?type=episode&season=0&number=2&numbering=tvdb");
        for p in [progress("movie","tt123","tt456"),progress("series","tt123","tt456:1:2"),
            progress("series","tt123","tt123:1:2:3"),progress("series","kitsu:12","kitsu:12:1:2"),
            progress("movie","tmdb:tv:12","tmdb:tv:12")]{
            assert!(Identity::completed(&p).is_none());
        }
        let match_row=json!({"type":"episode","show":{"type":"show","ids":{"refract":ID}},"episode":{"season":2,"number":4}});
        let found=unique_match(json!({"data":[match_row.clone(),match_row.clone()]}),&Kind::Episode).ok().unwrap();
        assert_eq!((found.season,found.number),(Some(2),Some(4)));
        let mut other=match_row.clone();other["episode"]["number"]=json!(5);
        assert!(matches!(unique_match(json!({"data":[match_row,other]}),&Kind::Episode),Err("refract-unmatched")));
        assert!(matches!(unique_match(json!({"data":[]}),&Kind::Movie),Err("refract-unmatched")));
        // Shapes used by Harbor's API/sync fixtures: opaque string IDs,
        // numeric IDs, and absent redundant nested type discriminators.
        let movie=unique_match(json!({"data":[{"ids":{"refract":"movie-ref"}}]}),&Kind::Movie).unwrap();
        assert_eq!(movie.id.value(),json!("movie-ref"));
        let episode=unique_match(json!({"data":[{"show":{"ids":{"refract":37}},"episode":{"season":2,"number":6}}]}),&Kind::Episode).unwrap();
        assert_eq!(episode.id.value(),json!(37));assert_eq!(episode.id.path(),"37");
        assert_eq!((episode.season,episode.number),(Some(2),Some(6)));
        assert!(unique_match(json!({"data":[{"type":"show","ids":{"refract":"movie-ref"}}]}),&Kind::Movie).is_err());
        assert!(unique_match(json!({"data":[{"ids":{"refract":"../../bad"}}]}),&Kind::Movie).is_err());
        assert!(unique_match(json!({"data":[{"ids":{"refract":"movie-ref"}},{"ids":{"refract":"other-ref"}}]}),&Kind::Movie).is_err());
        assert_eq!(parse_member(&json!({"id":"member-ref","display_name":"Fixture"})).unwrap(),("member-ref".into(),"Fixture".into()));
        assert!(parse_member(&json!({"username":"Fixture"})).is_err());
    }
    #[test]
    fn anime_entries_use_exact_episode_mappings_not_local_season_guesses(){
        for (provider,field) in [("kitsu","kitsu_id"),("mal","mal_id"),("anilist","anilist_id"),("anidb","anidb_id")]{
            let item=format!("{provider}:12");let video=format!("{item}:2");
            let identity=Identity::completed(&progress("anime.series",&item,&video)).unwrap();
            assert!(identity.valid());assert!(identity.lookup().is_err());
            let mut mapping=json!({"mappings":{"type":"TV"},"episodes":{"1":{"episode":"1","tvdbId":880},"2":{"episode":"2","tvdbId":882,"tvdbShowId":77,"seasonNumber":3,"episodeNumber":14}}});
            mapping["mappings"][field]=json!(12);
            assert_eq!(mapped_anime_url(&identity,&mapping).unwrap().as_str(),"https://getrefract.app/v1/search/tvdb/882?type=episode");
            let reply=json!({"data":[{"type":"episode","show":{"ids":{"refract":"show-ref"}},"episode":{"season":2,"number":8}}]});
            let matched=unique_match(reply,&identity.kind).unwrap();
            assert_eq!((matched.season,matched.number),(Some(2),Some(8)));
            let mut wrong=mapping.clone();wrong["mappings"][field]=json!(13);
            assert!(mapped_anime_url(&identity,&wrong).is_err());
            let mut duplicate=mapping.clone();duplicate["episodes"]["1"]["tvdbId"]=json!(882);
            assert!(mapped_anime_url(&identity,&duplicate).is_err());
            let mut contradicted=mapping.clone();contradicted["episodes"]["2"]["episode"]=json!("3");
            assert!(mapped_anime_url(&identity,&contradicted).is_err());
            mapping["episodes"]["2"].as_object_mut().unwrap().remove("tvdbId");
            assert_eq!(mapped_anime_url(&identity,&mapping).unwrap().as_str(),"https://getrefract.app/v1/search/tvdb/77?type=episode&season=3&number=14&numbering=tvdb");
            mapping["episodes"]["2"].as_object_mut().unwrap().remove("seasonNumber");
            assert!(mapped_anime_url(&identity,&mapping).is_err());
            assert!(Identity::completed(&progress("anime.series",&item,&format!("{item}:1:2"))).is_none());
        }
        let series=Identity::completed(&progress("anime.series","tt123","tt123:2:4")).unwrap();
        assert_eq!(series.lookup().unwrap().as_str(),"https://getrefract.app/v1/search/imdb/tt123?type=episode&season=2&number=4&numbering=tmdb");
        let movie=Identity::completed(&progress("anime.movie","mal:12","mal:12")).unwrap();
        let data=json!({"mappings":{"mal_id":12,"type":"MOVIE","imdb_id":"tt456"}});
        assert_eq!(mapped_anime_url(&movie,&data).unwrap().as_str(),"https://getrefract.app/v1/search/imdb/tt456?type=movie");
        let wrong=json!({"mappings":{"mal_id":12,"type":"TV","imdb_id":"tt456"}});
        assert!(mapped_anime_url(&movie,&wrong).is_err());
        assert!(mapped_anime_url(&movie,&json!({"mappings":{"mal_id":12,"type":"MOVIE","themoviedb_id":456}})).is_err());
    }
    #[test]
    fn harbor_player_hint_preserves_jojo_local_route_and_exact_episode(){
        let local=progress("series","tmdb:45790","tt2359704:1:2");
        assert!(Identity::completed(&local).is_none());
        let hint=WatchHint{external_id:"tt2359704".into(),season:Some(1),episode:Some(2)};
        let mapped=Identity::completed_with_hint(&local,Some(&hint)).unwrap();
        assert_eq!(mapped.lookup().unwrap().as_str(),"https://getrefract.app/v1/search/imdb/tt2359704?type=episode&season=1&number=2&numbering=tmdb");
        assert_eq!((local.item_id.as_str(),local.video_id.as_str()),("tmdb:45790","tt2359704:1:2"));
        let missing=WatchHint{external_id:"tt2359704".into(),season:None,episode:Some(2)};
        assert!(Identity::completed_with_hint(&local,Some(&missing)).is_none());
        let wrong=WatchHint{external_id:"tmdb:movie:45790".into(),season:Some(1),episode:Some(2)};
        assert!(Identity::completed_with_hint(&local,Some(&wrong)).is_none());
        let exact=progress("series","tt2359704","tt2359704:1:2");
        let conflict=WatchHint{external_id:"tt999".into(),season:Some(1),episode:Some(2)};
        assert_eq!(Identity::completed_with_hint(&exact,Some(&conflict)).unwrap().id,"tt2359704");
        let native=Identity::completed(&progress("series","mal:14719","mal:14719:2")).unwrap();
        let data=json!({"mappings":{"mal_id":14719,"imdb_id":"tt2359704","thetvdb_id":262954},"episodes":{"2":{"episode":"2","seasonNumber":1,"episodeNumber":2,"tvdbId":123}}});
        let urls=mapped_anime_urls(&native,&data).unwrap();
        assert_eq!(urls[0].as_str(),"https://getrefract.app/v1/search/tvdb/123?type=episode");
        assert!(urls.iter().any(|url|url.as_str()=="https://getrefract.app/v1/search/imdb/tt2359704?type=episode&season=1&number=2&numbering=tvdb"));
    }
    #[test]
    fn provider_selected_anime_episode_is_independent_of_browse_title(){
        // AIOMetadata emits Kitsu video IDs even for MAL or canonical title
        // IDs, including different entries of a grouped franchise.
        for item in ["mal:14719","tt2359704","tmdb:45790","kitsu:12"]{
            let p=progress("anime.series",item,"kitsu:7442:2");
            let id=Identity::completed_with_hint(&p,None).unwrap();
            assert_eq!((id.provider.as_str(),id.id.as_str(),id.season,id.number),("kitsu","7442",None,Some(2)));
            assert_eq!(p.item_id,item);
            assert_eq!(p.video_id,"kitsu:7442:2");
        }
        assert!(Identity::completed(&progress("series","mal:14719","kitsu:7442:1:2")).is_none());
        assert!(Identity::completed(&progress("movie","mal:14719","kitsu:7442:2")).is_none());
        assert!(Identity::completed(&progress("anime.series","mal:14719","kitsu:7442:0")).is_none());
        let p=progress("anime.series","mal:14719","kitsu:7442:2");
        let hint=WatchHint{external_id:"tt2359704".into(),season:Some(1),episode:Some(2)};
        let id=Identity::completed_with_hint(&p,Some(&hint)).unwrap();
        let fallback=Identity::from_hint(&p,&hint).unwrap();
        let job=Job{identity:id,watched_at:1609459200123,request_id:ID.into(),attempts:0,episode_rewatch:false,fallback_identity:Some(fallback),watchlist:None};
        assert!(job.valid());
        let stored=serde_json::to_value(&job).unwrap();
        let restored:Job=serde_json::from_value(stored).unwrap();
        assert!(restored.valid());
        assert_eq!(restored.identity.provider,"kitsu");
        let mut calls=Vec::new();
        let matched=resolve_job_with(&restored,|identity|{
            calls.push(identity.provider.clone());
            if identity.provider=="kitsu"{Err(Failure::new("refract-catalogue"))}
            else{Ok(Match{id:RemoteId::Text(ID.into()),season:Some(1),number:Some(2)})}
        }).unwrap();
        assert_eq!(calls,vec!["kitsu","imdb"]);
        assert_eq!((matched.season,matched.number),(Some(1),Some(2)));
        for code in ["refract-unmatched","refract-response","refract-auth","refract-network","refract-anime-mapping"]{
            let mut count=0;
            assert_eq!(resolve_job_with(&restored,|_|{count+=1;Err(Failure::new(code))}).err().unwrap().code,code);
            assert_eq!(count,1);
        }
    }
    #[test]
    fn anime_catalogue_falls_back_only_on_empty_results_to_exact_numbering(){
        let identity=Identity::completed(&progress("series","kitsu:12","kitsu:12:2")).unwrap();
        let data=json!({"mappings":{"kitsu_id":12,"thetvdb_id":77},"episodes":{"2":{"episode":"2","tvdbId":882,"seasonNumber":3,"episodeNumber":14,"absoluteEpisodeNumber":40}}});
        let urls=mapped_anime_urls(&identity,&data).unwrap();
        assert_eq!(urls.iter().map(Url::as_str).collect::<Vec<_>>(),vec![
            "https://getrefract.app/v1/search/tvdb/882?type=episode",
            "https://getrefract.app/v1/search/tvdb/77?type=episode&season=3&number=14&numbering=tvdb",
            "https://getrefract.app/v1/search/tvdb/77?type=episode&season=1&number=40&numbering=absolute"]);
        let mut calls=0;
        let matched=resolve_candidates(&identity,urls.clone(),|_|{
            calls+=1;
            Ok(if calls==1{json!({"data":[]})}else{json!({"data":[{"show":{"ids":{"refract":"show-ref"}},"episode":{"season":2,"number":8}}]})})
        }).unwrap();
        assert_eq!((calls,matched.season,matched.number),(2,Some(2),Some(8)));
        let mut calls=0;
        let matched=resolve_candidates(&identity,urls.clone(),|_|{
            calls+=1;
            if calls==1{Err(Failure::new("refract-unmatched"))}
            else{Ok(json!({"data":[{"show":{"ids":{"refract":"show-ref"}},"episode":{"season":2,"number":8}}]}))}
        }).unwrap();
        assert_eq!((calls,matched.season,matched.number),(2,Some(2),Some(8)),"Harbor HTTP 404 lookup fallback");
        let mut calls=0;
        assert!(matches!(resolve_candidates(&identity,urls.clone(),|_|{
            calls+=1;Ok(json!({"data":[{"show":{"ids":{"refract":"show-ref"}},"episode":{"season":2,"number":8}},{"show":{"ids":{"refract":"other"}},"episode":{"season":1,"number":1}}]}))
        }),Err(Failure{code:"refract-unmatched",..})));
        assert_eq!(calls,1);
        assert!(matches!(resolve_candidates(&identity,urls,|_|Ok(json!({"data":[]}))),Err(Failure{code:"refract-catalogue",..})));
        let exact=Identity::completed(&progress("series","tmdb:42","tmdb:42:2:7")).unwrap();
        assert_eq!(exact.lookup().unwrap().as_str(),"https://getrefract.app/v1/search/tmdb/42?type=episode&season=2&number=7&numbering=tmdb");
        assert!(Identity::completed(&progress("series","tmdb:movie:42","tmdb:movie:42:2:7")).is_none());
    }
    #[cfg(windows)]
    #[test]
    fn anime_entry_completions_are_durable_and_server_receipts_are_idempotent(){
        let mut c=connection();c.enable(true).unwrap();
        let p=progress("series","kitsu:12","kitsu:12:2");
        c.enqueue(&p,120_000,None);c.enqueue(&p,120_000,None);
        assert_eq!(c.status()["pending"],1);
        let mut c=Connection::restored(c.saved()).unwrap();
        let scope="a".repeat(64);
        let linked=c.set_server_link(scope.clone(),true).unwrap();
        let binding=linked["bindingId"].as_str().unwrap();
        let viewing="00000000-0000-4000-8000-000000000003";
        let server=progress("series","anilist:13","anilist:13:3");
        assert_eq!(c.record_server(&scope,binding,server.clone(),viewing).unwrap()["recorded"],true);
        assert_eq!(c.record_server(&scope,binding,server,viewing).unwrap()["recorded"],true);
        assert_eq!(Connection::restored(c.saved()).unwrap().status()["pending"],2);
    }
    #[test]
    fn harbor_http_ack_and_retry_contract(){
        for status in [200,201,204]{
            assert_eq!(decode_response(status,60000,b"",false).unwrap(),Value::Null);
        }
        assert_eq!(decode_response(201,60000,b"{}",false).unwrap(),Value::Null);
        assert_eq!(decode_response(200,60000,b"",true).unwrap_err().code,"refract-response");
        assert_eq!(decode_response(200,60000,br#"{"data":[]}"#,true).unwrap()["data"],json!([]));
        for (status,code) in [(401,"refract-auth"),(403,"refract-scope"),(404,"refract-unmatched"),
            (408,"refract-network"),(409,"refract-conflict"),(422,"refract-rejected"),(429,"refract-rate"),(503,"refract-network")]{
            assert_eq!(decode_response(status,13000,b"{}",false).unwrap_err().code,code);
        }
        assert_eq!(decode_response(429,13000,b"",false).unwrap_err().retry_ms,13000);
        for read_json in [true,false]{
            let timeout=decode_response(408,13000,b"",read_json).unwrap_err();
            assert_eq!(timeout.code,"refract-network");assert_eq!(timeout.retry_ms,13000);
        }
        assert_eq!(decode_response(409,60000,br#"{"code":"IN_LIBRARY"}"#,false).unwrap_err().code,"refract-protected");
    }
    #[test]
    fn episode_rewatch_wire_contract_and_safe_first_watch_fallback(){
        let identity=Identity::completed(&progress("series","tt456","tt456:1:2")).unwrap();
        let matched=Match{id:RemoteId::Text(ID.into()),season:Some(2),number:Some(4)};
        let mut job=Job{identity,watched_at:1609459200123,request_id:ID.into(),attempts:0,
            episode_rewatch:true,fallback_identity:None,watchlist:None};
        let stamp="2021-01-01T00:00:00.123Z";
        let append=(true,"/history/rewatches".to_owned(),json!({"show_id":ID,"season":2,"number":4,"watched_at":stamp}),Some(ID.to_owned()));
        let first=(false,format!("/history/episodes/{ID}/2/4"),json!({"watched_at":stamp}),None);
        let missing=br#"{"code":"CONFLICT","detail":"not_watched"}"#;
        assert_eq!(decode_rewatch_response(409,0,missing,false).unwrap_err().code,"refract-not-watched");
        assert_eq!(decode_response(409,0,missing,false).unwrap_err().code,"refract-conflict");
        for (status,body) in [(201,b"" as &[u8]),(200,br#"{"result":"duplicate"}"#),(409,missing)]{
            let mut calls=Vec::new();
            send_episode(&job,&matched,|post,path,body_json,id|{
                calls.push((post,path.to_owned(),body_json,id.map(str::to_owned)));
                if post{decode_rewatch_response(status,0,body,false).map(|_|())}else{Ok(())}
            }).unwrap();
            assert_eq!(calls,if status==409{vec![append.clone(),first.clone()]}else{vec![append.clone()]});
        }
        for (status,body) in [(401,b"" as &[u8]),(403,b""),(408,b""),(429,b""),(503,b""),(404,b""),
            (409,br#"{"code":"CONFLICT"}"#),(409,br#"{"code":"CONFLICT","detail":"remove_in_app"}"#),
            (409,br#"{"code":"IDEMPOTENCY_KEY_MISMATCH","detail":"not_watched"}"#)]{
            let mut calls=0;
            let result=send_episode(&job,&matched,|post,_,_,id|{
                calls+=1;assert!(post);assert_eq!(id,Some(ID));
                decode_rewatch_response(status,0,body,false).map(|_|())
            });
            assert!(result.is_err());assert_eq!(calls,1);
        }
        // Lost acknowledgment: both attempts use the original timestamp/key.
        // A definitive not_watched conflict permits a safe first-watch PUT;
        // the next attempt cannot invent another viewing timestamp.
        let mut calls=Vec::new();
        for first_fails in [true,false]{
            let result=send_episode(&job,&matched,|post,path,body,id|{
                calls.push((post,path.to_owned(),body,id.map(str::to_owned)));
                if post{Err(Failure::new("refract-not-watched"))}
                else if first_fails{Err(Failure::new("refract-network"))}else{Ok(())}
            });
            assert_eq!(result.is_err(),first_fails);
        }
        assert_eq!(calls,vec![append.clone(),first.clone(),append,first.clone()]);
        job.episode_rewatch=false;
        let mut calls=Vec::new();
        send_episode(&job,&matched,|post,path,body,id|{calls.push((post,path.to_owned(),body,id.map(str::to_owned)));Ok(())}).unwrap();
        assert_eq!(calls,vec![first]);
        let legacy=serde_json::to_value(&job).unwrap();
        assert!(legacy.get("episode_rewatch").is_none());
        assert!(!serde_json::from_value::<Job>(legacy).unwrap().episode_rewatch);
    }
    #[cfg(windows)]
    #[test]
    fn anime_rewatch_viewings_stay_distinct_and_retry_same_request(){
        let mut c=connection();c.enable(true).unwrap();
        let p=progress("anime.series","mal:14719","kitsu:7442:2");
        let first="00000000-0000-4000-8000-000000000001";
        let second="00000000-0000-4000-8000-000000000002";
        c.enqueue(&p,1609459200123,Some(first));
        c.enqueue(&p,1609459200123,Some(first));
        c.enqueue(&p,1609462800123,Some(second));
        assert_eq!(c.status()["pending"],2);assert_eq!(c.status()["skipped"],0);
        let saved=c.saved().unwrap();
        assert!(saved.jobs.iter().all(|j|j.episode_rewatch));
        assert_eq!(saved.jobs[0].request_id,first);
        assert_eq!(saved.jobs[1].request_id,second);
        let mut c=Connection::restored(Some(serde_json::from_value(serde_json::to_value(saved).unwrap()).unwrap())).unwrap();
        let due=c.delivery().unwrap();
        c.finish_delivery(&due,&DeliveryResult(Some(Err(Failure::new("refract-network"))))).unwrap();
        c.saved.as_mut().unwrap().retry_at=0;
        let retry=c.delivery().unwrap();
        assert_eq!(retry.job.request_id,first);assert_eq!(retry.job.watched_at,1609459200123);assert!(retry.job.episode_rewatch);
        c.finish_delivery(&retry,&DeliveryResult(Some(Ok(())))).unwrap();
        let due=c.delivery().unwrap();
        assert_eq!(due.job.request_id,second);assert_eq!(due.job.watched_at,1609462800123);
        c.finish_delivery(&due,&DeliveryResult(Some(Ok(())))).unwrap();
        assert_eq!(c.status()["sent"],2);assert_eq!(c.status()["pending"],0);
    }
    #[test]
    fn original_utc_time_and_credential_validation(){
        assert_eq!(instant(1).unwrap(),"1970-01-01T00:00:00.001Z");
        assert_eq!(instant(951782400000).unwrap(),"2000-02-29T00:00:00.000Z");
        assert_eq!(instant(1609459200123).unwrap(),"2021-01-01T00:00:00.123Z");
        assert_eq!(instant(MAX_MS).unwrap(),"9999-12-31T23:59:59.999Z");
        assert!(!valid_key("rfk_key\r\nInjected")&&!valid_key("other"));
        let c=connection();
        assert!(!c.status().to_string().contains("rfk_fixture-only"));
        assert_eq!(c.status()["enabled"],false);
        assert!(Connection::restored(Some(Saved{key:"invalid".into(),..c.saved().unwrap()})).is_err());
    }
    #[cfg(windows)]
    #[test]
    fn automatic_delivery_guard_retry_and_stale_result(){
        let mut c=connection();c.enable(true).unwrap();
        let p=progress("movie","tt123","tt123");
        let id="00000000-0000-4000-8000-000000000001";
        c.enqueue(&p,1609459200123,Some(id));
        let cancelled=c.delivery().unwrap();
        assert!(cancelled.cancel_before_write());
        assert!(!cancelled.begin_write());
        assert!(!c.finish_delivery(&cancelled,&DeliveryResult(None)).unwrap());
        assert_eq!(c.status()["pending"],1);
        let failed=c.delivery().unwrap();assert!(failed.begin_write());
        assert!(!failed.cancel_before_write());
        assert!(c.finish_delivery(&failed,&DeliveryResult(Some(Err(Failure{code:"refract-rate",retry_ms:60000})))).unwrap());
        assert_eq!(c.status()["pending"],1);
        assert_eq!(c.status()["lastError"],"refract-rate");
        assert!(c.delivery().is_none());
        assert_eq!(c.saved.as_ref().unwrap().jobs[0].request_id,id);
        c.saved.as_mut().unwrap().retry_at=0;
        let next=c.delivery().unwrap();assert_eq!(next.job.watched_at,failed.job.watched_at);
        assert_eq!(next.job.request_id,failed.job.request_id);
        assert!(next.begin_write());
        assert!(!c.finish_delivery(&failed,&DeliveryResult(Some(Ok(())))).unwrap());
        c.saved.as_mut().unwrap().key="rfk_replacement".into();
        assert!(!c.finish_delivery(&next,&DeliveryResult(Some(Ok(())))).unwrap());
        c.saved.as_mut().unwrap().key="rfk_fixture-only".into();
        assert!(c.finish_delivery(&next,&DeliveryResult(Some(Ok(())))).unwrap());
        assert!(!c.finish_delivery(&next,&DeliveryResult(Some(Ok(())))).unwrap());
        assert_eq!(c.status()["pending"],0);assert_eq!(c.status()["sent"],1);
    }
    #[cfg(windows)]
    #[test]
    fn skipped_reason_survives_successful_movie_and_restart(){
        let mut c=connection();c.enable(true).unwrap();
        c.enqueue(&progress("series","unsupported","unknown:2"),1609459200123,None);
        assert_eq!(c.status()["lastSkippedError"],"refract-identity");
        c.enqueue(&progress("series","kitsu:12","kitsu:12:2"),1609459200124,None);
        let episode=c.delivery().unwrap();
        assert!(episode.begin_write());
        c.finish_delivery(&episode,&DeliveryResult(Some(Err(Failure::new("refract-catalogue"))))).unwrap();
        c.enqueue(&progress("movie","tt123","tt123"),1609459200125,None);
        let movie=c.delivery().unwrap();
        assert!(movie.begin_write());
        c.finish_delivery(&movie,&DeliveryResult(Some(Ok(())))).unwrap();
        let saved=serde_json::to_value(c.saved()).unwrap();
        let restored=Connection::restored(Some(serde_json::from_value(saved).unwrap())).unwrap();
        let status=restored.status();
        assert_eq!(status["pending"],0);assert_eq!(status["sent"],1);assert_eq!(status["skipped"],2);
        assert_eq!(status["lastError"],Value::Null);
        assert_eq!(status["lastSkippedError"],"refract-catalogue");
    }
    #[cfg(windows)]
    #[test]
    fn http_timeout_preserves_original_queued_watch(){
        for p in [progress("movie","tt123","tt123"),progress("series","tt456","tt456:1:2")]{
            let mut c=connection();c.enable(true).unwrap();
            c.enqueue(&p,1609459200123,Some("00000000-0000-4000-8000-000000000001"));
            let timed_out=c.delivery().unwrap();assert!(timed_out.begin_write());
            let error=decode_response(408,13000,b"",false).unwrap_err();
            assert!(c.finish_delivery(&timed_out,&DeliveryResult(Some(Err(error)))).unwrap());
            assert_eq!(c.status()["pending"],1);assert_eq!(c.status()["sent"],0);
            assert_eq!(c.status()["skipped"],0);assert_eq!(c.status()["lastError"],"refract-network");
            let saved=c.saved().unwrap();
            assert_eq!(saved.jobs[0].attempts,1);
            assert_eq!(saved.jobs[0].request_id,timed_out.job.request_id);
            assert_eq!(saved.jobs[0].watched_at,timed_out.job.watched_at);
            let mut restored=Connection::restored(Some(saved)).unwrap();
            assert!(restored.delivery().is_none());
            restored.saved.as_mut().unwrap().retry_at=0;
            let retry=restored.delivery().unwrap();
            assert_eq!(retry.job.request_id,timed_out.job.request_id);
            assert_eq!(retry.job.watched_at,timed_out.job.watched_at);
            assert!(retry.job.identity==timed_out.job.identity);
            assert!(retry.begin_write());
            assert!(restored.finish_delivery(&retry,&DeliveryResult(Some(Ok(())))).unwrap());
            assert_eq!(restored.status()["pending"],0);assert_eq!(restored.status()["sent"],1);
            assert_eq!(restored.status()["skipped"],0);
        }
    }
    #[cfg(windows)]
    #[test]
    fn opt_in_queue_persists_and_disconnect_requires_confirmation(){
        let mut c=connection();let p=progress("movie","tt123","tt123");
        c.enqueue(&p,1609459200123,None);assert_eq!(c.status()["pending"],0);
        c.enable(true).unwrap();c.enqueue(&p,1609459200123,None);c.enqueue(&p,1609459200123,None);
        assert_eq!(c.status()["pending"],1);
        c.enqueue(&p,1609459201123,None);
        assert_eq!(c.status()["pending"],2);
        let episode=progress("series","tt456","tt456:1:2");
        c.enqueue(&episode,1609459200123,None);c.enqueue(&episode,1609459201123,None);
        assert_eq!(c.status()["pending"],3);
        let saved=c.saved().unwrap();
        assert_eq!(saved.jobs[0].watched_at,1609459200123);
        assert_eq!(saved.jobs[1].watched_at,1609459201123);
        assert_ne!(saved.jobs[0].request_id,saved.jobs[1].request_id);
        let first="00000000-0000-4000-8000-000000000001";
        let second="00000000-0000-4000-8000-000000000002";
        c.enqueue(&p,1609459202123,Some(first));
        c.enqueue(&p,1609459202123,Some(first));
        c.enqueue(&p,1609459202123,Some(second));
        assert_eq!(c.status()["pending"],5);
        assert_eq!(c.saved().unwrap().jobs[3].request_id,first);
        assert_eq!(c.saved().unwrap().jobs[4].request_id,second);
        let saved=c.saved().unwrap();assert!(uuid(&saved.jobs[0].request_id));
        let mut restored=Connection::restored(Some(saved)).unwrap();
        assert_eq!(restored.status(),c.status());
        assert_eq!(restored.disconnect(false),Err("refract-pending"));
        restored.enable(false).unwrap();assert_eq!(restored.sync(),Err("refract-paused"));
        assert_eq!(restored.disconnect(true).unwrap()["connected"],false);
    }
}
