//! User-owned SIMKL PIN authorization for one Watch profile.
//! Tokens and client identifiers remain in the native DPAPI profile snapshot;
//! the renderer can see only the short-lived PIN and confirmed account name.
use super::{Result,Value,json};
use super::super::read_bounded;
use serde::{Deserialize,Serialize};
use std::time::{Duration,Instant};
use url::Url;
#[path="simkl_library.rs"]
mod library;

const LIMIT:usize=256*1024;
const API:&str="https://api.simkl.com/";
const VERSION:&str="0.1.5";

fn credential(s:&str)->bool{
    (16..=512).contains(&s.len())&&s.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'-'|b'_'|b'.'))
}
fn code_valid(s:&str)->bool{(5..=12).contains(&s.len())&&s.bytes().all(|b|b.is_ascii_alphanumeric())}
fn username(s:&str)->bool{!s.trim().is_empty()&&s.len()<=256&&!s.chars().any(char::is_control)}

#[derive(Clone,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Saved{
    client_id:String,token:String,account_id:u64,name:String,
    #[serde(default,skip_serializing_if="Option::is_none")]
    library:Option<library::Snapshot>,
    #[serde(default,skip_serializing_if="Option::is_none")]
    auto:Option<AutoQueue>,
}
impl Saved{
    fn valid(&self)->bool{credential(&self.client_id)&&credential(&self.token)&&self.account_id>0&&username(&self.name)&&self.library.as_ref().is_none_or(library::Snapshot::valid)&&self.auto.as_ref().is_none_or(AutoQueue::valid)}
}

#[derive(Clone)]
struct Pin{
    client_id:String,code:String,deadline:Instant,next:Instant,interval:Duration,
}
fn parse_pin(data:&Value,client_id:String,now:Instant)->Result<Pin>{
    if data["result"]!="OK" {return Err("simkl-response");}
    let code=data["user_code"].as_str().filter(|s|code_valid(s)).ok_or("simkl-response")?;
    let lifetime=data["expires_in"].as_u64().filter(|n|(30..=1800).contains(n)).ok_or("simkl-response")?;
    let interval=data["interval"].as_u64().filter(|n|(1..=120).contains(n)).ok_or("simkl-response")?.max(5);
    // Do not expose a server-supplied arbitrary redirect. The UI links only to
    // the official, fixed Simkl PIN page.
    let link=data["verification_uri"].as_str().or_else(||data["verification_url"].as_str()).ok_or("simkl-response")?;
    if !matches!(link,"https://simkl.com/pin"|"https://simkl.com/pin/"){return Err("simkl-response");}
    Ok(Pin{client_id,code:code.into(),deadline:now+Duration::from_secs(lifetime),
        next:now+Duration::from_secs(interval),interval:Duration::from_secs(interval)})
}
enum Poll{Pending,Slow,Expired,Token(String)}
fn parse_poll(data:&Value)->Result<Poll>{
    if data.get("device_code").is_some()||data.get("user_code").is_some(){return Ok(Poll::Expired);}
    match data["result"].as_str(){
        Some("OK")=>Ok(Poll::Token(data["access_token"].as_str().filter(|s|credential(s)).ok_or("simkl-response")?.into())),
        Some("KO") if data["message"]=="Authorization pending"=>Ok(Poll::Pending),
        Some("KO") if data["message"]=="Slow down"=>Ok(Poll::Slow),
        _=>Err("simkl-response"),
    }
}
fn account(client_id:String,token:String,data:&Value)->Result<Saved>{
    let id=data["account"]["id"].as_u64().filter(|id|*id>0).ok_or("simkl-response")?;
    let name=data["user"]["name"].as_str().filter(|s|username(s)).ok_or("simkl-response")?.into();
    let saved=Saved{client_id,token,account_id:id,name,library:None,auto:None};
    if !saved.valid(){return Err("simkl-response");}
    Ok(saved)
}

#[derive(Debug)]
struct Failure{code:&'static str,wait:Duration}
impl Failure{
    fn new(code:&'static str)->Self{Self{code,wait:Duration::from_secs(5)}}
}
fn request(client_id:&str,token:Option<&str>,pin:Option<&str>)->std::result::Result<Value,Failure>{
    // Only the two documented PIN operations and verified account endpoint
    // are available here. Never accept URLs, HTTP headers, or arbitrary bodies
    // from the renderer. Redirects are disabled even on provider errors.
    let path=match (token,pin){
        (Some(_),None)=>"users/settings".to_owned(),
        (None,Some(code)) if code_valid(code)=>format!("oauth/pin/{code}"),
        (None,None)=>"oauth/pin".to_owned(),
        _=>return Err(Failure::new("simkl-request")),
    };
    api_request(client_id,token,&path,token.map(|_|"{}"))
}
// Every path and body comes from the fixed operations below, never a renderer URL.
fn api_request(client_id:&str,token:Option<&str>,path:&str,body:Option<&str>)->std::result::Result<Value,Failure>{
    let mut url=Url::parse(&format!("{API}{path}")).map_err(|_|Failure::new("simkl-request"))?;
    url.query_pairs_mut().append_pair("client_id",client_id).append_pair("app-name","tsugi").append_pair("app-version",VERSION);
    let agent:ureq::Agent=ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(8)))
        .max_redirects(0).http_status_as_error(false).build().into();
    let response=if let (Some(token),Some(body))=(token,body){
        let bearer=format!("Bearer {token}");
        agent.post(url.as_str()).header("User-Agent","TSUGI/0.1.5")
            .header("Accept","application/json").header("Authorization",bearer.as_str())
            .header("Content-Type","application/json").send(body)
    }else if body.is_none(){
        let request=agent.get(url.as_str()).header("User-Agent","TSUGI/0.1.5").header("Accept","application/json");
        if let Some(token)=token{let bearer=format!("Bearer {token}");request.header("Authorization",bearer.as_str()).call()}else{request.call()}
    }else{return Err(Failure::new("simkl-request"));}.map_err(|_|Failure::new("simkl-network"))?;
    match response.status().as_u16(){
        200..=299=>{},
        401|403|412=>return Err(Failure::new("simkl-auth")),
        429=>{
            let wait=response.headers().get("Retry-After").and_then(|v|v.to_str().ok()).and_then(|v|v.parse::<u64>().ok()).unwrap_or(60).clamp(5,86400);
            return Err(Failure{code:"simkl-rate",wait:Duration::from_secs(wait)});
        }
        _=>return Err(Failure::new("simkl-request")),
    }
    let limit=if path.starts_with("sync/all-items"){8*1024*1024}else{LIMIT};
    let bytes=read_bounded(response.into_body().into_reader(),limit).map_err(|_|Failure::new("simkl-response"))?;
    serde_json::from_slice(&bytes).map_err(|_|Failure::new("simkl-response"))
}
// An explicit list move is not a playback event. Only one exact external ID
// is accepted, without text/year fallback or competing aliases.
#[derive(Debug)]
struct ListIdentity{
    bucket:&'static str,key:&'static str,value:String,
}
fn numeric_id(value:&str)->bool{
    !value.is_empty()&&value.len()<=10&&!value.starts_with('0')&&value.bytes().all(|b|b.is_ascii_digit())
}
fn list_identity(media:&str,id:&str)->Result<ListIdentity>{
    let anime=matches!(media,"anime"|"anime.movie"|"anime.series");
    let (bucket,key,value)=if anime{
        let (key,value)=id.split_once(':').ok_or("simkl-invalid-title")?;
        if !matches!(key,"mal"|"anilist"|"kitsu"|"anidb")||!numeric_id(value){return Err("simkl-invalid-title");}
        let key=match key{"mal"=>"mal","anilist"=>"anilist","kitsu"=>"kitsu",_=>"anidb"};
        ("shows",key,value)
    }else{
        let bucket=match media{"movie"=>"movies","series"=>"shows",_=>return Err("simkl-invalid-title")};
        if let Some(digits)=id.strip_prefix("tt"){
            if digits.is_empty()||digits.len()>12||!digits.bytes().all(|b|b.is_ascii_digit())||!digits.bytes().any(|b|b!=b'0'){return Err("simkl-invalid-title");}
            (bucket,"imdb",id)
        }else{
            let prefix=if bucket=="movies"{"tmdb:movie:"}else{"tmdb:tv:"};
            let value=id.strip_prefix(prefix).filter(|v|numeric_id(v)).ok_or("simkl-invalid-title")?;
            (bucket,"tmdb",value)
        }
    };
    Ok(ListIdentity{bucket,key,value:value.into()})
}
fn rating_target<'a>(location:&'a str,media:&str)->Option<(&'static str,&'a str)> {
    let tail=location.strip_prefix("https://simkl.com/")?;
    let (kind,rest)=tail.split_once('/')?;
    let (id,slug)=rest.split_once('/')?;
    if slug.is_empty()||slug.contains(['/', '?', '#','\\'])||!numeric_id(id){return None;}
    let kind=match (media,kind){
        ("movie","movies")=>"movies",("series","tv")=>"tv",
        ("anime"|"anime.movie"|"anime.series","anime")=>"anime",_=>return None,
    };
    Some((kind,id))
}
fn community_score(data:&Value,id:&str)->Option<f64>{
    let received=&data["ids"]["simkl"];
    if received.as_str()!=Some(id)&&received.as_u64().map(|n|n.to_string()).as_deref()!=Some(id){return None;}
    let source=&data["ratings"]["simkl"];
    if source["votes"].as_u64().is_some_and(|votes|votes==0){return None;}
    source["rating"].as_f64().filter(|score|*score>0.0&&*score<=10.0)
}
#[cfg(windows)]
fn read_rating(client_id:&str,token:&str,media:&str,id:&str)->Result<Value>{
    let Ok(identity)=list_identity(media,id)else{return Ok(json!({"score":null}));};
    let kind=if media.starts_with("anime"){"anime"}else if media=="series"{"tv"}else{"movie"};
    let mut url=Url::parse(&format!("{API}redirect")).map_err(|_|"simkl-request")?;
    url.query_pairs_mut().append_pair(identity.key,&identity.value).append_pair("type",kind).append_pair("client_id",client_id)
        .append_pair("app-name","tsugi").append_pair("app-version",VERSION);
    let agent:ureq::Agent=ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(5)))
        .max_redirects(0).http_status_as_error(false).build().into();
    let bearer=format!("Bearer {token}");
    let response=agent.get(url.as_str()).header("User-Agent","TSUGI/0.1.5").header("Authorization",bearer.as_str()).call().map_err(|_|"simkl-network")?;
    match response.status().as_u16(){
        301=>{},404=>return Ok(json!({"score":null})),429=>return Err("simkl-rate"),401|403=>return Err("simkl-auth"),
        _=>return Err("simkl-request"),
    }
    let Some((kind,simkl_id))=response.headers().get("Location").and_then(|v|v.to_str().ok()).and_then(|v|rating_target(v,media))else{return Ok(json!({"score":null}));};
    // The Location is data only. Reconstruct the path at the fixed API host.
    let data=api_request(client_id,Some(token),&format!("{kind}/{simkl_id}"),None).map_err(|e|e.code)?;
    Ok(json!({"score":community_score(&data,simkl_id)}))
}
fn valid_list_status(bucket:&str,status:&str)->bool{
    matches!(status,"plantowatch"|"completed"|"dropped")||(bucket=="shows"&&matches!(status,"watching"|"hold"))
}
fn list_body(identity:&ListIdentity,status:&str)->Result<Value>{
    if !valid_list_status(identity.bucket,status){return Err("simkl-invalid-status");}
    Ok(json!({(identity.bucket):[{"to":status,"ids":{(identity.key):identity.value}}]}))
}
fn id_matches(value:&Value,expected:&str)->bool{
    value.as_str().is_some_and(|s|s==expected)||value.as_u64().is_some_and(|n|n.to_string()==expected)
}
fn list_receipt(identity:&ListIdentity,data:&Value)->Result<Value>{
    let missing=&data["not_found"];
    for bucket in ["movies","shows"]{
        let rows=missing[bucket].as_array().ok_or("simkl-response")?;
        if !rows.is_empty(){return Err("simkl-unmatched");}
    }
    let other=if identity.bucket=="movies"{"shows"}else{"movies"};
    let rows=data["added"][identity.bucket].as_array().ok_or("simkl-response")?;
    if rows.len()!=1||!data["added"][other].as_array().is_some_and(|r|r.is_empty()){return Err("simkl-response");}
    let row=&rows[0];
    let expected_type=if identity.bucket=="movies"{"movie"}else{"show"};
    if row["type"]!=expected_type||!id_matches(&row["ids"][identity.key],&identity.value){return Err("simkl-response");}
    let status=row["to"].as_str().filter(|s|valid_list_status(identity.bucket,s)).ok_or("simkl-response")?;
    Ok(json!({"status":status}))
}

// Watch-event export is deliberately distinct from title-level list changes.
// Never pass a whole show or season to the history endpoint.
fn completion_identity(progress:&super::history::Progress)->Result<(ListIdentity,Option<(u32,u32)>)>{
    if !progress.completed||!progress.valid()||!matches!(progress.media_type.as_str(),"movie"|"series"){return Err("simkl-invalid-title");}
    let identity=list_identity(&progress.media_type,&progress.item_id)?;
    if progress.media_type=="movie"{
        if progress.video_id!=progress.item_id{return Err("simkl-invalid-title");}
        return Ok((identity,None));
    }
    let rest=progress.video_id.strip_prefix(progress.item_id.as_str()).and_then(|v|v.strip_prefix(':')).ok_or("simkl-invalid-title")?;
    let (season,episode)=rest.split_once(':').ok_or("simkl-invalid-title")?;
    // Season zero is a valid specials bucket. No absolute anime numbering,
    // implicit whole-season completion, leading-zero aliases or extra fields.
    if !(season=="0"||numeric_id(season))||!numeric_id(episode){return Err("simkl-invalid-title");}
    let season=season.parse::<u32>().map_err(|_|"simkl-invalid-title")?;
    let episode=episode.parse::<u32>().map_err(|_|"simkl-invalid-title")?;
    Ok((identity,Some((season,episode))))
}
fn resolve_completion(data:&Value,episode:Option<(u32,u32)>)->Result<u64>{
    let rows=data.as_array().ok_or("simkl-response")?;
    if rows.len()!=1{return Err("simkl-unmatched");}
    let expected=if episode.is_some(){"tv"}else{"movie"};
    if rows[0]["type"]!=expected{return Err("simkl-unmatched");}
    rows[0]["ids"]["simkl"].as_u64().filter(|n|*n>0).ok_or("simkl-response")
}
fn completion_body(id:u64,episode:Option<(u32,u32)>,at:&str)->Value{
    if let Some((season,number))=episode{
        json!({"shows":[{"ids":{"simkl":id},"seasons":[{"number":season,"episodes":[{"number":number,"watched_at":at}]}]}]})
    }else{
        json!({"movies":[{"ids":{"simkl":id},"watched_at":at}]})
    }
}
fn completion_receipt(id:u64,episode:Option<(u32,u32)>,data:&Value)->Result<Value>{
    for bucket in ["movies","shows","episodes"]{
        if !data["not_found"][bucket].as_array().ok_or("simkl-response")?.is_empty(){return Err("simkl-unmatched");}
    }
    let added=&data["added"];
    let movies=added["movies"].as_u64().ok_or("simkl-response")?;
    let shows=added["shows"].as_u64().ok_or("simkl-response")?;
    let episodes=added["episodes"].as_u64().ok_or("simkl-response")?;
    if episode.is_some(){if movies!=0||shows>1||episodes>1{return Err("simkl-response");}}
    else if movies>1||shows!=0||episodes!=0{return Err("simkl-response");}
    let statuses=added["statuses"].as_array().ok_or("simkl-response")?;
    // A repeat may be a no-op; require an exact acknowledged identity even
    // then. Never automatically retry a write with an uncertain receipt.
    if statuses.len()!=1{return Err("simkl-response");}
    let receipt=&statuses[0];
    if !id_matches(&receipt["request"]["ids"]["simkl"],&id.to_string())||
       receipt["response"]["simkl_type"]!=if episode.is_some(){"tv"}else{"movie"}{return Err("simkl-response");}
    Ok(json!({"added":if episode.is_some(){episodes==1}else{movies==1}}))
}

// The queue lives exclusively in the encrypted profile snapshot. A durable
// claim precedes network I/O; after a crash an uncertain write needs review.
const AUTO_LIMIT:usize=64;
#[derive(Clone,Copy,PartialEq,Eq,Serialize,Deserialize)]
#[serde(rename_all="kebab-case")]
enum AutoState{Pending,InFlight,Acknowledged,NeedsReview}
#[derive(Clone,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
struct AutoEvent{progress:super::history::Progress,at:u64,state:AutoState}
impl AutoEvent{
    fn same(&self,p:&super::history::Progress,at:u64)->bool{
        self.at==at&&self.progress.media_type==p.media_type&&self.progress.item_id==p.item_id&&self.progress.video_id==p.video_id
    }
}
#[derive(Clone,Default,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
struct AutoQueue{enabled:bool,events:Vec<AutoEvent>,overflow:bool}
impl AutoQueue{
    fn valid(&self)->bool{
        self.events.len()<=AUTO_LIMIT&&self.events.iter().enumerate().all(|(i,event)|
            completion_identity(&event.progress).is_ok()&&super::history::utc_string(event.at).is_some()&&
            !self.events[..i].iter().any(|e|e.same(&event.progress,event.at)))&&
            self.events.iter().filter(|e|e.state==AutoState::InFlight).count()<=1
    }
    fn recover(&mut self){
        for event in &mut self.events{
            if event.state==AutoState::InFlight{event.state=AutoState::NeedsReview;self.enabled=false;}
        }
    }
    fn needs_review(&self)->bool{self.overflow||self.events.iter().any(|e|e.state==AutoState::NeedsReview)}
    fn enqueue(&mut self,progress:&super::history::Progress,at:u64){
        if !self.enabled||completion_identity(progress).is_err()||super::history::utc_string(at).is_none()||
            self.events.iter().any(|e|e.same(progress,at)){return;}
        if self.events.len()==AUTO_LIMIT{
            if let Some(i)=self.events.iter().position(|e|e.state==AutoState::Acknowledged){self.events.remove(i);}
            else{self.overflow=true;self.enabled=false;return;}
        }
        self.events.push(AutoEvent{progress:progress.clone(),at,state:AutoState::Pending});
    }
}
#[cfg(any(windows,test))]
#[derive(Clone,Copy,PartialEq,Eq)]
enum AutoPhase{Lookup,Writing,Cancelled}
#[cfg(any(windows,test))]
#[derive(Clone)]
pub(super) struct Delivery{
    client_id:String,token:String,account_id:u64,event:AutoEvent,
    phase:std::sync::Arc<std::sync::Mutex<AutoPhase>>,
}
#[cfg(any(windows,test))]
pub(super) enum DeliveryResult{Acknowledged,Cancelled,NeedsReview(Duration)}
#[cfg(any(windows,test))]
impl Delivery{
    pub(super) fn cancel_before_write(&self)->bool{
        let Ok(mut phase)=self.phase.lock()else{return false;};
        if *phase==AutoPhase::Writing{return false;}
        *phase=AutoPhase::Cancelled;true
    }
    pub(super) fn interrupted(&self)->DeliveryResult{
        if self.cancel_before_write(){DeliveryResult::Cancelled}else{DeliveryResult::NeedsReview(Duration::from_secs(60))}
    }
    fn begin_write(&self)->bool{
        let Ok(mut phase)=self.phase.lock()else{return false;};
        if *phase!=AutoPhase::Lookup{return false;}
        *phase=AutoPhase::Writing;true
    }
    #[cfg(windows)]
    pub(super) fn run(&self)->DeliveryResult{
        let Ok((identity,episode))=completion_identity(&self.event.progress)else{return DeliveryResult::NeedsReview(Duration::from_secs(5));};
        let Some(timestamp)=super::history::utc_string(self.event.at)else{return DeliveryResult::NeedsReview(Duration::from_secs(5));};
        let mut path=format!("search/id?{}={}",identity.key,identity.value);
        if identity.key=="tmdb"{path.push_str(if episode.is_some(){"&type=show"}else{"&type=movie"});}
        let resolved=api_request(&self.client_id,None,&path,None)
            .and_then(|data|resolve_completion(&data,episode).map_err(Failure::new));
        let id=match resolved{
            Ok(id)=>id,
            Err(error)=>return if self.phase.lock().is_ok_and(|p|*p==AutoPhase::Cancelled){DeliveryResult::Cancelled}else{DeliveryResult::NeedsReview(error.wait)},
        };
        if !self.begin_write(){return DeliveryResult::Cancelled;}
        let body=completion_body(id,episode,&timestamp).to_string();
        match api_request(&self.client_id,Some(&self.token),"sync/history",Some(&body))
            .and_then(|data|completion_receipt(id,episode,&data).map_err(Failure::new)){
            Ok(_)=>DeliveryResult::Acknowledged,
            Err(error)=>DeliveryResult::NeedsReview(error.wait),
        }
    }
}

fn seconds_left(deadline:Instant,now:Instant)->u64{
    let remaining=deadline.saturating_duration_since(now);
    remaining.as_secs()+u64::from(remaining.subsec_nanos()!=0)
}
#[derive(Clone)]
struct LibraryReview{id:u32,created:Instant,snapshot:library::Snapshot}
#[derive(Clone,Default)]
pub(super) struct Connection{
    saved:Option<Saved>,pin:Option<Pin>,retry:Option<Instant>,error:Option<&'static str>,
    review:Option<LibraryReview>,review_sequence:u32,
}
impl Connection{
    #[cfg(windows)]
    pub(super) fn rating_job(&self,media:String,item_id:String)->Result<Box<dyn FnOnce()->Result<Value>+Send>>{
        let saved=self.saved.as_ref().ok_or("simkl-disconnected")?;
        let (client_id,token)=(saved.client_id.clone(),saved.token.clone());
        Ok(Box::new(move||read_rating(&client_id,&token,&media,&item_id)))
    }
    pub(super) fn restored(mut saved:Option<Saved>)->Result<Self>{
        if saved.as_ref().is_some_and(|s|!s.valid()){return Err("profile-store");}
        if let Some(auto)=saved.as_mut().and_then(|s|s.auto.as_mut()){auto.recover();}
        Ok(Self{saved,..Self::default()})
    }
    pub(super) fn saved(&self)->Option<Saved>{self.saved.clone()}
    pub(super) fn status(&self)->Value{
        let now=Instant::now();
        let pending=self.pin.as_ref().filter(|p|p.deadline>now).map(|p|json!({
            "code":p.code,"expiresIn":seconds_left(p.deadline,now),"retryAfter":seconds_left(p.next,now),
        }));
        let auto=self.saved.as_ref().and_then(|s|s.auto.as_ref());
        let count=|state:AutoState|auto.map_or(0,|q|q.events.iter().filter(|e|e.state==state).count());
        json!({"connected":self.saved.is_some(),"username":self.saved.as_ref().map(|s|&s.name),
            "pin":pending,"retryAfter":self.retry.map(|at|seconds_left(at,now)).unwrap_or(0),"error":self.error,
            "autoEnabled":auto.is_some_and(|q|q.enabled),"autoPending":count(AutoState::Pending)+count(AutoState::InFlight),
            "autoReview":count(AutoState::NeedsReview),"autoAcknowledged":count(AutoState::Acknowledged),
            "autoOverflow":auto.is_some_and(|q|q.overflow)})
    }
    pub(super) fn auto_enable(&mut self,enabled:bool)->Result<Value>{
        if enabled&&self.retry.is_some_and(|at|at>Instant::now()){return Err("simkl-rate");}
        let saved=self.saved.as_mut().ok_or("simkl-disconnected")?;
        let auto=saved.auto.get_or_insert_with(AutoQueue::default);
        if enabled&&auto.needs_review(){return Err("simkl-auto-review");}
        auto.enabled=enabled;Ok(self.status())
    }
    pub(super) fn auto_clear_review(&mut self)->Result<Value>{
        let saved=self.saved.as_mut().ok_or("simkl-disconnected")?;
        if let Some(auto)=saved.auto.as_mut(){
            auto.events.retain(|e|e.state!=AutoState::NeedsReview);
            auto.overflow=false;
        }
        Ok(self.status())
    }
    pub(super) fn enqueue_completion(&mut self,progress:&super::history::Progress,at:u64){
        if let Some(auto)=self.saved.as_mut().and_then(|s|s.auto.as_mut()){auto.enqueue(progress,at);}
    }
    #[cfg(any(windows,test))]
    pub(super) fn can_claim(&self)->bool{
        !self.retry.is_some_and(|at|at>Instant::now())&&self.saved.as_ref().and_then(|s|s.auto.as_ref()).is_some_and(|q|
            q.enabled&&!q.needs_review()&&!q.events.iter().any(|e|e.state==AutoState::InFlight)&&q.events.iter().any(|e|e.state==AutoState::Pending))
    }
    #[cfg(any(windows,test))]
    pub(super) fn claim_delivery(&mut self)->Option<Delivery>{
        if !self.can_claim(){return None;}
        let saved=self.saved.as_mut()?;
        let auto=saved.auto.as_mut()?;
        let event=auto.events.iter_mut().find(|e|e.state==AutoState::Pending)?;
        event.state=AutoState::InFlight;
        Some(Delivery{client_id:saved.client_id.clone(),token:saved.token.clone(),account_id:saved.account_id,
            event:event.clone(),phase:std::sync::Arc::new(std::sync::Mutex::new(AutoPhase::Lookup))})
    }
    #[cfg(any(windows,test))]
    pub(super) fn finish_delivery(&mut self,delivery:&Delivery,result:&DeliveryResult)->bool{
        let Some(saved)=self.saved.as_mut()else{return false;};
        if saved.account_id!=delivery.account_id||saved.token!=delivery.token||saved.client_id!=delivery.client_id{return false;}
        let Some(auto)=saved.auto.as_mut()else{return false;};
        let Some(event)=auto.events.iter_mut().find(|e|e.state==AutoState::InFlight&&e.same(&delivery.event.progress,delivery.event.at))else{return false;};
        event.state=match result{
            DeliveryResult::Acknowledged=>AutoState::Acknowledged,
            DeliveryResult::Cancelled=>AutoState::Pending,
            DeliveryResult::NeedsReview(wait)=>{auto.enabled=false;self.retry=Some(Instant::now()+*wait);AutoState::NeedsReview},
        };
        true
    }
    pub(super) fn cancel(&mut self)->Value{
        self.pin=None;self.review=None;self.error=None;self.status()
    }
    pub(super) fn disconnect(&mut self)->Value{
        self.saved=None;self.cancel()
    }
    fn failed(&mut self,error:Failure)->Value{
        let next=Instant::now()+error.wait;
        self.retry=Some(next);
        if let Some(pin)=&mut self.pin{pin.next=pin.next.max(next);}
        self.error=Some(error.code);self.status()
    }
    pub(super) fn start(&mut self,client_id:String)->Result<Value>{
        if self.saved.is_some(){return Err("simkl-connected");}
        if !credential(&client_id){return Err("simkl-auth");}
        if self.retry.is_some_and(|at|at>Instant::now())||self.pin.as_ref().is_some_and(|p|p.deadline>Instant::now()){
            return Ok(self.status());
        }
        self.pin=None;self.error=None;
        self.retry=Some(Instant::now()+Duration::from_secs(5));
        match request(&client_id,None,None).and_then(|data|parse_pin(&data,client_id,Instant::now()).map_err(Failure::new)){
            Ok(pin)=>{self.pin=Some(pin);Ok(self.status())}
            Err(error)=>Ok(self.failed(error)),
        }
    }
    pub(super) fn library(&self)->Result<Value>{
        let saved=self.saved.as_ref().ok_or("simkl-disconnected")?;
        Ok(json!({"library":saved.library.as_ref().map(library::Snapshot::summary).unwrap_or_else(library::empty)}))
    }
    pub(super) fn title_state(&self,media:&str,id:&str)->Value{
        let entry=self.saved.as_ref().and_then(|s|s.library.as_ref()).map(|s|s.title(media,id)).unwrap_or(Value::Null);
        json!({"entry":entry})
    }
    pub(super) fn review_library(&mut self)->Result<Value>{
        self.review=None;
        let saved=self.saved.as_ref().ok_or("simkl-disconnected")?;
        if self.retry.is_some_and(|at|at>Instant::now()){return Err("simkl-rate");}
        let result=library::refresh(saved.library.as_ref(),|path|api_request(&saved.client_id,Some(&saved.token),path,None));
        match result{
            Ok(Some(snapshot))=>{
                let (changed,removed)=snapshot.changes(saved.library.as_ref());
                self.review_sequence=self.review_sequence.checked_add(1).ok_or("simkl-review-expired")?;
                let id=self.review_sequence;
                let data=json!({"reviewId":id,"library":snapshot.summary(),"changed":changed,"removed":removed});
                self.review=Some(LibraryReview{id,created:Instant::now(),snapshot});
                self.retry=None;self.error=None;
                Ok(data)
            }
            Ok(None)=>{
                self.retry=None;self.error=None;
                let mut data=self.library()?;
                data["reviewId"]=Value::Null;data["changed"]=json!(0);data["removed"]=json!(0);
                Ok(data)
            }
            Err(error)=>{let code=error.code;self.failed(error);Err(code)}
        }
    }
    pub(super) fn apply_library(&mut self,id:u32)->Result<Value>{
        if self.review.as_ref().is_none_or(|r|r.id!=id||r.created.elapsed()>=Duration::from_secs(300)){return Err("simkl-review-expired");}
        let saved=self.saved.as_mut().ok_or("simkl-disconnected")?;
        let review=self.review.take().ok_or("simkl-review-expired")?;
        saved.library=Some(review.snapshot);
        self.library()
    }
    pub(super) fn cancel_library(&mut self,id:u32)->Value{
        if self.review.as_ref().is_some_and(|r|r.id==id){self.review=None;}
        json!({"cancelled":true})
    }
    pub(super) fn expire_review(&mut self){
        if self.review.as_ref().is_some_and(|r|r.created.elapsed()>=Duration::from_secs(300)){self.review=None;}
    }
    pub(super) fn set_list(&mut self,media:&str,id:&str,status:&str)->Result<Value>{
        self.review=None;
        let identity=list_identity(media,id)?;
        let body=list_body(&identity,status)?.to_string();
        let saved=self.saved.as_ref().ok_or("simkl-disconnected")?;
        if self.retry.is_some_and(|at|at>Instant::now()){return Err("simkl-rate");}
        match api_request(&saved.client_id,Some(&saved.token),"sync/add-to-list",Some(&body))
            .and_then(|data|list_receipt(&identity,&data).map_err(Failure::new)){
            Ok(receipt)=>{self.retry=None;self.error=None;Ok(receipt)}
            Err(error)=>{
                let code=error.code;
                self.failed(error);
                Err(code)
            }
        }
    }
    pub(super) fn send_completion(&mut self,progress:&super::history::Progress,at:u64)->Result<Value>{
        self.review=None;
        let (identity,episode)=completion_identity(progress)?;
        let timestamp=super::history::utc_string(at).ok_or("simkl-invalid-title")?;
        let saved=self.saved.as_ref().ok_or("simkl-disconnected")?;
        if self.retry.is_some_and(|at|at>Instant::now()){return Err("simkl-rate");}
        if let Some(event)=saved.auto.as_ref().and_then(|q|q.events.iter().find(|e|e.same(progress,at))){
            match event.state{
                AutoState::Acknowledged=>return Ok(json!({"added":false})),
                AutoState::Pending|AutoState::InFlight=>return Err("simkl-auto-pending"),
                AutoState::NeedsReview=>return Err("simkl-auto-review"),
            }
        }
        // One explicit user-selected event, not an external-ID batch loop.
        // Confirm the resolved catalog type before the write so a normal TV
        // episode cannot accidentally be treated as absolute anime numbering.
        let mut path=format!("search/id?{}={}",identity.key,identity.value);
        if identity.key=="tmdb"{path.push_str(if episode.is_some(){"&type=show"}else{"&type=movie"});}
        let result=api_request(&saved.client_id,None,&path,None)
            .and_then(|data|resolve_completion(&data,episode).map_err(Failure::new))
            .and_then(|id|{
                let body=completion_body(id,episode,&timestamp).to_string();
                api_request(&saved.client_id,Some(&saved.token),"sync/history",Some(&body))
                    .and_then(|data|completion_receipt(id,episode,&data).map_err(Failure::new))
            });
        match result{
            Ok(receipt)=>{self.retry=None;self.error=None;Ok(receipt)}
            Err(error)=>{let code=error.code;self.failed(error);Err(code)}
        }
    }
    pub(super) fn poll(&mut self)->Result<Value>{
        if self.saved.is_some(){return Ok(self.status());}
        let Some(pin)=self.pin.clone()else{return Err("simkl-expired");};
        let now=Instant::now();
        if pin.deadline<=now{self.pin=None;self.error=Some("simkl-expired");return Ok(self.status());}
        if pin.next>now||self.retry.is_some_and(|at|at>now){return Ok(self.status());}
        if let Some(active)=&mut self.pin{active.next=now+pin.interval;}
        self.error=None;
        match request(&pin.client_id,None,Some(&pin.code)).and_then(|data|parse_poll(&data).map_err(Failure::new)){
            Ok(Poll::Pending)=>Ok(self.status()),
            Ok(Poll::Slow)=>{
                if let Some(active)=&mut self.pin{active.interval=(active.interval+Duration::from_secs(5)).min(Duration::from_secs(120));active.next=Instant::now()+active.interval;}
                Ok(self.status())
            }
            Ok(Poll::Expired)=>{self.pin=None;self.error=Some("simkl-expired");Ok(self.status())}
            Ok(Poll::Token(token))=>{
                // The service consumes the PIN when authorizing it. A failed
                // account verification requires a fresh attempt, not re-polling.
                self.pin=None;
                match request(&pin.client_id,Some(&token),None).and_then(|data|account(pin.client_id,token,&data).map_err(Failure::new)){
                    Ok(saved)=>{self.saved=Some(saved);self.retry=None;Ok(self.status())}
                    Err(error)=>Ok(self.failed(error)),
                }
            }
            Err(error)=>Ok(self.failed(error)),
        }
    }
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn rating_lookup_accepts_only_matching_canonical_title_and_real_score(){
        assert_eq!(rating_target("https://simkl.com/anime/9123/a-title","anime.series"),Some(("anime","9123")));
        assert_eq!(rating_target("https://simkl.com/movies/9123/a-title","series"),None);
        assert_eq!(rating_target("https://other.example/anime/9123/a-title","anime.series"),None);
        assert_eq!(rating_target("https://simkl.com/tv/9123/a-title/season-1","series"),None);
        let data=json!({"ids":{"simkl":9123},"ratings":{"simkl":{"rating":8.7,"votes":98},"imdb":{"rating":9.5}}});
        assert_eq!(community_score(&data,"9123"),Some(8.7));
        assert_eq!(community_score(&data,"9124"),None);
        assert_eq!(community_score(&json!({"ids":{"simkl":9123},"ratings":{"simkl":{"rating":9.8,"votes":0}}}),"9123"),None);
    }
    const CLIENT:&str="fixture-client-identifier";
    const TOKEN:&str="fixture-access-token-unique";
    #[test]
    fn exact_list_changes_require_matching_type_identity_and_receipt(){
        let movie=list_identity("movie","tmdb:movie:27205").unwrap();
        assert_eq!(list_body(&movie,"plantowatch").unwrap(),json!({"movies":[{"to":"plantowatch","ids":{"tmdb":"27205"}}]}));
        assert!(list_body(&movie,"watching").is_err());
        assert!(list_identity("movie","tmdb:tv:27205").is_err());
        assert!(list_identity("series","tt0903747:1:2").is_err());
        assert!(list_identity("anime","tt0903747").is_err());
        let anime=list_identity("anime.movie","mal:38000").unwrap();
        assert_eq!(list_body(&anime,"completed").unwrap(),json!({"shows":[{"to":"completed","ids":{"mal":"38000"}}]}));
        let show=list_identity("series","tt0903747").unwrap();
        let reply=json!({"added":{"movies":[],"shows":[{"to":"watching","type":"show","ids":{"simkl":123,"imdb":"tt0903747"}}]},"not_found":{"movies":[],"shows":[]}});
        assert_eq!(list_receipt(&show,&reply).unwrap()["status"],"watching");
        let mut wrong=reply.clone();wrong["added"]["shows"][0]["ids"]["imdb"]="tt123".into();
        assert!(list_receipt(&show,&wrong).is_err());
        let mut missing=reply;missing["not_found"]["shows"]=json!([{"ids":{"imdb":"tt0903747"}}]);
        assert_eq!(list_receipt(&show,&missing),Err("simkl-unmatched"));
        assert_eq!(Connection::default().set_list("series","tt0903747","hold"),Err("simkl-disconnected"));
    }
    #[test]
    fn exact_completion_never_expands_a_series_or_guesses_anime(){
        let mut p=super::super::history::Progress{media_type:"series".into(),item_id:"tt0903747".into(),video_id:"tt0903747:2:3".into(),title:"Fixture".into(),episode_title:None,position_ms:10,duration_ms:10,completed:true};
        let (_,episode)=completion_identity(&p).unwrap();
        assert_eq!(episode,Some((2,3)));
        assert_eq!(completion_body(123,episode,"2026-01-02T03:04:05.000Z"),json!({"shows":[{"ids":{"simkl":123},"seasons":[{"number":2,"episodes":[{"number":3,"watched_at":"2026-01-02T03:04:05.000Z"}]}]}]}));
        assert_eq!(resolve_completion(&json!([{"type":"anime","ids":{"simkl":123}}]),episode),Err("simkl-unmatched"));
        assert_eq!(resolve_completion(&json!([{"type":"tv","ids":{"simkl":123}}]),episode),Ok(123));
        let result=json!({"added":{"movies":0,"shows":1,"episodes":1,"statuses":[{"request":{"ids":{"simkl":123}},"response":{"simkl_type":"tv"}}]},"not_found":{"movies":[],"shows":[],"episodes":[]}});
        assert_eq!(completion_receipt(123,episode,&result).unwrap(),json!({"added":true}));
        assert!(completion_receipt(124,episode,&result).is_err());
        let mut wrong=result.clone();wrong["added"]["episodes"]=2.into();assert!(completion_receipt(123,episode,&wrong).is_err());
        p.video_id=p.item_id.clone();assert!(completion_identity(&p).is_err());
        p.media_type="anime".into();p.item_id="mal:1".into();p.video_id="mal:1:1:1".into();assert!(completion_identity(&p).is_err());
        p.media_type="movie".into();p.item_id="tt123".into();p.video_id="tt123".into();assert_eq!(completion_identity(&p).unwrap().1,None);
        p.completed=false;assert!(completion_identity(&p).is_err());
    }
    #[test]
    fn auto_completion_is_opt_in_durable_and_never_retries_uncertain_writes(){
        let saved=account(CLIENT.into(),TOKEN.into(),&json!({"user":{"name":"Fixture"},"account":{"id":12}})).unwrap();
        let mut c=Connection::restored(Some(saved)).unwrap();
        let mut p=super::super::history::Progress{media_type:"movie".into(),item_id:"tt123".into(),video_id:"tt123".into(),title:"Fixture".into(),episode_title:None,position_ms:10,duration_ms:10,completed:true};
        let at=1760000000000;
        c.enqueue_completion(&p,at);assert_eq!(c.status()["autoPending"],0);
        c.auto_enable(true).unwrap();p.completed=false;c.enqueue_completion(&p,at);
        p.completed=true;c.enqueue_completion(&p,at);c.enqueue_completion(&p,at);
        assert_eq!(c.status()["autoPending"],1);
        let delivery=c.claim_delivery().unwrap();assert!(c.claim_delivery().is_none());
        assert_eq!(c.send_completion(&p,at),Err("simkl-auto-pending"));
        assert!(delivery.cancel_before_write());assert!(c.finish_delivery(&delivery,&delivery.interrupted()));
        let delivery=c.claim_delivery().unwrap();assert!(delivery.begin_write());assert!(!delivery.cancel_before_write());
        let bytes=serde_json::to_vec(&c.saved()).unwrap();
        let mut recovered=Connection::restored(serde_json::from_slice(&bytes).unwrap()).unwrap();
        assert_eq!(recovered.status()["autoReview"],1);assert_eq!(recovered.status()["autoEnabled"],false);
        assert!(recovered.claim_delivery().is_none());assert_eq!(recovered.auto_enable(true),Err("simkl-auto-review"));
        assert_eq!(recovered.send_completion(&p,at),Err("simkl-auto-review"));
        recovered.auto_clear_review().unwrap();recovered.auto_enable(true).unwrap();assert!(recovered.claim_delivery().is_none());
        assert!(c.finish_delivery(&delivery,&DeliveryResult::Acknowledged));
        assert_eq!(c.status()["autoAcknowledged"],1);assert_eq!(c.send_completion(&p,at).unwrap()["added"],false);
        let mut next=Connection::restored(c.saved()).unwrap();assert!(next.claim_delivery().is_none());
        assert!(!next.finish_delivery(&delivery,&DeliveryResult::Acknowledged));
        // No guessed anime mapping or silent eviction of pending events.
        let mut p=p;
        p.media_type="anime".into();p.item_id="mal:1".into();p.video_id="mal:1:1:1".into();
        next.enqueue_completion(&p,at+1);assert!(!next.can_claim());
        p.media_type="movie".into();p.item_id="tt124".into();p.video_id="tt124".into();
        for n in 1..=64{next.enqueue_completion(&p,at+n);}
        assert_eq!(next.status()["autoPending"],64);
        next.enqueue_completion(&p,at+65);
        assert_eq!(next.status()["autoOverflow"],true);
        assert_eq!(next.status()["autoEnabled"],false);
        assert_eq!(next.status()["autoPending"],64);
        assert!(!next.can_claim());
    }
    #[test]
    fn pin_is_bounded_and_authorization_starts_only_after_interval(){
        let now=Instant::now();
        let body=json!({"result":"OK","device_code":"DEVICE_CODE","user_code":"ABC123","verification_uri":"https://simkl.com/pin","expires_in":900,"interval":5});
        let pin=parse_pin(&body,CLIENT.into(),now).unwrap();
        assert_eq!(pin.next,now+Duration::from_secs(5));
        let mut connection=Connection{pin:Some(pin),..Connection::default()};
        assert_eq!(connection.poll().unwrap()["pin"]["code"],"ABC123");
        assert!(connection.saved().is_none());
        let reply=connection.status().to_string();
        assert!(!reply.contains(CLIENT));
        let mut wrong=body.clone();wrong["verification_uri"]="https://example.test/authorize".into();
        assert!(parse_pin(&wrong,CLIENT.into(),now).is_err());
        wrong=body;wrong["user_code"]="../abc".into();
        assert!(parse_pin(&wrong,CLIENT.into(),now).is_err());
        assert!(connection.cancel()["pin"].is_null());
    }
    #[test]
    fn provider_poll_and_verified_account_are_exact_and_private(){
        assert!(matches!(parse_poll(&json!({"result":"KO","message":"Authorization pending"})).unwrap(),Poll::Pending));
        assert!(matches!(parse_poll(&json!({"result":"OK","device_code":"DEVICE_CODE","user_code":"NEW12"})).unwrap(),Poll::Expired));
        assert!(matches!(parse_poll(&json!({"result":"OK","access_token":TOKEN})).unwrap(),Poll::Token(_)));
        assert!(account(CLIENT.into(),TOKEN.into(),&json!({"user":{"name":"Fixture"}})).is_err());
        let saved=account(CLIENT.into(),TOKEN.into(),&json!({"user":{"name":"Fixture"},"account":{"id":12}})).unwrap();
        let mut connection=Connection::restored(Some(saved)).unwrap();
        let reply=connection.status();
        assert_eq!(reply["username"],"Fixture");
        assert_eq!(reply["connected"],true);
        assert!(!reply.to_string().contains(TOKEN));
        assert!(!reply.to_string().contains(CLIENT));
        assert!(connection.start(CLIENT.into()).is_err());
        assert_eq!(connection.disconnect()["connected"],false);
        assert!(connection.saved().is_none());
    }
}
