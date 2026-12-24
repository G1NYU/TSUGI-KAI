//! User-owned Discord destinations. Only native protected profile snapshots
//! contain endpoint credentials. The renderer receives local ids and labels.
//! No official release endpoint, arbitrary URL, history event or queue exists.
use super::{Action, Outbound, Result, profiles::Profiles};
use serde::{Deserialize, Serialize};
use serde_json::{Value,json};
use std::{collections::BTreeSet,sync::{Arc,mpsc,atomic::{AtomicU8,Ordering}},thread,time::{Duration,Instant}};

const MAX_DESTINATIONS:usize=8;
const RESPONSE_LIMIT:usize=1024*1024;
const TIMEOUT:Duration=Duration::from_secs(15);
const PACE:Duration=Duration::from_secs(3);
const BASE:&str="https://discord.com/api/webhooks/";
const VERSIONED:&str="https://discord.com/api/v10/webhooks/";
const READY:u8=0;
const STARTED:u8=1;
const CANCELLED:u8=2;

#[derive(Deserialize)]
#[serde(tag="kind",rename_all="kebab-case",rename_all_fields="camelCase",deny_unknown_fields)]
pub enum Command{
    Status,
    Add{label:String,url:String},
    Replace{destination_id:u32,label:String,url:String},
    SetEnabled{destination_id:u32,enabled:bool},
    Remove{destination_id:u32},
    SetPrivateMode{private_mode:bool},
    Preview,
    Test{destination_id:u32,confirm:bool},
    ReviewShare{destination_id:u32,media:ShareMedia},
    SendShare{review_id:String,destination_id:u32,confirm:bool},
    DiscardShare{review_id:String},
    Cancel,
}
impl Command{
    pub(super) fn is_mutation(&self)->bool{
        matches!(self,Self::Add{..}|Self::Replace{..}|Self::SetEnabled{..}|Self::Remove{..}|Self::SetPrivateMode{..})
    }
}

#[derive(Clone,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
struct Destination{
    id:u32,label:String,url:String,enabled:bool,
}
#[derive(Clone,Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Saved{
    sequence:u32,private_mode:bool,destinations:Vec<Destination>,
}
impl Default for Saved{
    fn default()->Self{Self{sequence:0,private_mode:true,destinations:Vec::new()}}
}
#[derive(Clone,Default)]
pub(super) struct Connection{saved:Saved}

fn snowflake(value:&str)->bool{
    (17..=20).contains(&value.len())&&value.bytes().all(|b|b.is_ascii_digit())
}
fn webhook_parts(raw:&str)->Option<(&str,&str)>{
    // Match the exact raw origin/path, not a normalized URL. This rejects
    // userinfo, ports, percent escapes, lookalike domains, fragments and queries.
    let path=raw.strip_prefix(BASE).or_else(||raw.strip_prefix(VERSIONED))?;
    let (id,token)=path.split_once('/')?;
    if !snowflake(id)||!(40..=128).contains(&token.len())||
        !token.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'-')){return None;}
    Some((id,token))
}
fn valid_label(label:&str)->bool{
    // A label cannot contain a complete token, URL, file path or mention.
    !label.is_empty()&&label==label.trim()&&label.len()<=128&&label.chars().count()<=32&&
        label.chars().all(|c|c.is_alphanumeric()||matches!(c,' '|'-'|'_'))
}
fn canonical(raw:&str)->Result<String>{
    let (id,token)=webhook_parts(raw).ok_or("discord-webhook-url")?;
    Ok(format!("{BASE}{id}/{token}"))
}

impl Connection{
    pub(super) fn restored(saved:Option<Saved>)->Result<Self>{
        let mut saved=saved.unwrap_or_default();
        if saved.destinations.len()>MAX_DESTINATIONS{return Err("profile-store");}
        let mut ids=BTreeSet::new();
        let mut hooks=BTreeSet::new();
        for row in &mut saved.destinations{
            if row.id==0||row.id>saved.sequence||!ids.insert(row.id)||!valid_label(&row.label){
                return Err("profile-store");
            }
            row.url=canonical(&row.url).map_err(|_|"profile-store")?;
            let (id,_)=webhook_parts(&row.url).ok_or("profile-store")?;
            if !hooks.insert(id.to_owned()){return Err("profile-store");}
        }
        Ok(Self{saved})
    }
    pub(super) fn saved(&self)->Option<Saved>{
        if self.saved.sequence==0&&self.saved.private_mode&&self.saved.destinations.is_empty(){None}
        else{Some(self.saved.clone())}
    }
    fn status(&self)->Value{
        let destinations:Vec<_>=self.saved.destinations.iter().map(|row|
            json!({"destinationId":row.id,"label":row.label,"enabled":row.enabled,"configured":true})).collect();
        json!({"privateMode":self.saved.private_mode,"destinations":destinations})
    }
    fn index(&self,id:u32)->Result<usize>{
        self.saved.destinations.iter().position(|row|row.id==id).ok_or("discord-webhook-destination")
    }
    fn check(&self,label:&str,url:&str,except:Option<u32>)->Result<String>{
        if !valid_label(label){return Err("discord-webhook-label");}
        let url=canonical(url)?;
        let (id,_)=webhook_parts(&url).ok_or("discord-webhook-url")?;
        if self.saved.destinations.iter().any(|row|Some(row.id)!=except&&webhook_parts(&row.url).is_some_and(|(other,_)|other==id)){
            return Err("discord-webhook-duplicate");
        }
        Ok(url)
    }
    pub(super) fn execute(&mut self,command:Command)->Result<Value>{
        match command{
            Command::Status=>return Ok(self.status()),
            Command::Preview=>return Ok(json!({"preview":Payload::Test.body()})),
            Command::Add{label,url}=>{
                if self.saved.destinations.len()>=MAX_DESTINATIONS{return Err("discord-webhook-limit");}
                let url=self.check(&label,&url,None)?;
                let id=self.saved.sequence.checked_add(1).ok_or("discord-webhook-limit")?;
                self.saved.sequence=id;
                self.saved.destinations.push(Destination{id,label,url,enabled:false});
            }
            Command::Replace{destination_id,label,url}=>{
                let index=self.index(destination_id)?;
                let url=self.check(&label,&url,Some(destination_id))?;
                // Replacing a credential must never silently retain permission.
                self.saved.destinations[index]=Destination{id:destination_id,label,url,enabled:false};
            }
            Command::SetEnabled{destination_id,enabled}=>{
                let index=self.index(destination_id)?;
                self.saved.destinations[index].enabled=enabled;
            }
            Command::Remove{destination_id}=>{
                let index=self.index(destination_id)?;
                self.saved.destinations.remove(index);
            }
            Command::SetPrivateMode{private_mode}=>self.saved.private_mode=private_mode,
            Command::Test{..}|Command::ReviewShare{..}|Command::SendShare{..}|Command::DiscardShare{..}|Command::Cancel=>return Err("discord-webhook-worker"),
        }
        Ok(self.status())
    }
    pub(super) fn prepare_share(&self,id:u32,media:ShareMedia)->Result<(Delivery,String)>{
        let mut delivery=self.prepare_test(id,true)?;
        delivery.payload=Payload::Media(media.embed()?);
        Ok((delivery,self.saved.destinations[self.index(id)?].label.clone()))
    }
    pub(super) fn prepare_test(&self,id:u32,confirm:bool)->Result<Delivery>{
        if !confirm{return Err("discord-webhook-confirmation");}
        if self.saved.private_mode{return Err("discord-webhook-private");}
        let row=&self.saved.destinations[self.index(id)?];
        if !row.enabled{return Err("discord-webhook-disabled");}
        Ok(Delivery{url:row.url.clone(),payload:Payload::Test,gate:Arc::new(AtomicU8::new(READY))})
    }
}

// Manual shares use only typed catalogue identifiers and reviewed text.
// There is no raw URL, raw embed, local file, playback grant or history input.
#[derive(Clone,Copy,Deserialize,PartialEq,Eq)]
#[serde(rename_all="kebab-case")]
pub enum MediaKind{Movie,Series,Anime,Manga,Book,Music,Story,Vault}
impl MediaKind{
    fn label(self)->&'static str{
        match self{Self::Movie=>"Movie",Self::Series=>"Series",Self::Anime=>"Anime",Self::Manga=>"Manga",
            Self::Book=>"Book",Self::Music=>"Music",Self::Story=>"Story",Self::Vault=>"Vault"}
    }
}
#[derive(Clone,Deserialize)]
#[serde(tag="kind",rename_all="kebab-case",rename_all_fields="camelCase",deny_unknown_fields)]
pub enum Catalogue{
    Imdb{id:String},TmdbMovie{id:String},TmdbTv{id:String},MalAnime{id:String},MalManga{id:String},
    AnilistAnime{id:String},AnilistManga{id:String},Kitsu{id:String},Youtube{id:String},
    Spotify{id:String},OpenLibrary{id:String,cover_id:Option<u32>},
}
fn positive_id(id:&str)->bool{
    !id.is_empty()&&!id.starts_with('0')&&id.len()<=10&&id.bytes().all(|b|b.is_ascii_digit())
}
fn youtube_id(id:&str)->bool{
    id.len()==11&&id.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'-'))
}
impl Catalogue{
    fn public(&self,kind:MediaKind)->Result<(String,Option<String>)>{
        use MediaKind::*;
        let value=match self{
            Self::Imdb{id} if matches!(kind,Movie|Series|Anime)&&id.strip_prefix("tt").is_some_and(|s|!s.is_empty()&&s.len()<=12&&s.bytes().all(|b|b.is_ascii_digit()))=>
                (format!("https://www.imdb.com/title/{id}/"),None),
            Self::TmdbMovie{id} if matches!(kind,Movie|Anime)&&positive_id(id)=>(format!("https://www.themoviedb.org/movie/{id}"),None),
            Self::TmdbTv{id} if matches!(kind,Series|Anime)&&positive_id(id)=>(format!("https://www.themoviedb.org/tv/{id}"),None),
            Self::MalAnime{id} if kind==Anime&&positive_id(id)=>(format!("https://myanimelist.net/anime/{id}"),None),
            Self::MalManga{id} if kind==Manga&&positive_id(id)=>(format!("https://myanimelist.net/manga/{id}"),None),
            Self::AnilistAnime{id} if kind==Anime&&positive_id(id)=>(format!("https://anilist.co/anime/{id}"),None),
            Self::AnilistManga{id} if kind==Manga&&positive_id(id)=>(format!("https://anilist.co/manga/{id}"),None),
            Self::Kitsu{id} if kind==Anime&&positive_id(id)=>(format!("https://kitsu.app/anime/{id}"),None),
            Self::Youtube{id} if matches!(kind,Music|Story)&&youtube_id(id)=>
                (format!("https://www.youtube.com/watch?v={id}"),Some(format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg"))),
            Self::Spotify{id} if kind==Music&&id.len()==22&&id.bytes().all(|b|b.is_ascii_alphanumeric())=>
                (format!("https://open.spotify.com/track/{id}"),None),
            Self::OpenLibrary{id,cover_id} if kind==Book&&id.strip_prefix("OL").and_then(|s|s.strip_suffix('W')).is_some_and(|s|
                !s.is_empty()&&!s.starts_with('0')&&s.len()<=15&&s.bytes().all(|b|b.is_ascii_digit()))=>
                (format!("https://openlibrary.org/works/{id}"),cover_id.filter(|n|*n>0).map(|n|format!("https://covers.openlibrary.org/b/id/{n}-M.jpg"))),
            _=>return Err("discord-webhook-media"),
        };
        Ok(value)
    }
}

// Plain text is deliberately conservative. Reject transport-like text, local
// paths, Markdown links/mentions, control/bidi characters and token-shaped
// runs rather than silently publishing a source or credential. The caller
// can edit a rejected title; every accepted value is explicitly reviewed.
fn share_text(text:&str,limit:usize,required:bool)->Result<String>{
    let s=text.trim();
    if (required&&s.is_empty())||s.chars().count()>limit||s.len()>limit*4||
        s.chars().any(|c|c.is_control()||matches!(c,'/'|'\\'|'@'|'%'|'<'|'>'|'['|']'|'\u{200b}'..='\u{200f}'|'\u{202a}'..='\u{202e}'|'\u{2060}'..='\u{206f}'|'\u{feff}'))||
        s.split(|c:char|!(c.is_ascii_alphanumeric()||matches!(c,'_'|'-'))).any(|word|word.len()>=32)||
        s.split_whitespace().any(|word|{
            let lower=word.to_ascii_lowercase();
            lower.starts_with("www.")||lower.starts_with("http:")||lower.starts_with("https:")||
                lower.starts_with("file:")||lower.starts_with("magnet:")||
                word.split('.').collect::<Vec<_>>().windows(2).any(|parts|
                    !parts[0].is_empty()&&parts[0].bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-')&&
                    parts[1].len()>=2&&parts[1].bytes().all(|b|b.is_ascii_alphabetic()))
        })
    {return Err("discord-webhook-text");}
    Ok(s.to_owned())
}
#[derive(Clone,Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
pub struct ShareMedia{
    kind:MediaKind,title:String,subtitle:Option<String>,catalogue:Option<Catalogue>,
    rating:Option<u8>,comment:Option<String>,#[serde(default)]include_artwork:bool,
}
impl ShareMedia{
    fn embed(&self)->Result<Value>{
        let title=share_text(&self.title,160,true)?;
        let subtitle=share_text(self.subtitle.as_deref().unwrap_or(""),120,false)?;
        let comment=share_text(self.comment.as_deref().unwrap_or(""),320,false)?;
        if self.rating.is_some_and(|n|!(1..=10).contains(&n)){return Err("discord-webhook-media");}
        let mut description=self.kind.label().to_owned();
        if !subtitle.is_empty(){description.push_str(" · ");description.push_str(&subtitle);}
        if let Some(rating)=self.rating{description.push_str(&format!("\nRating: {rating}/10"));}
        if !comment.is_empty(){description.push_str("\n\n");description.push_str(&comment);}
        let mut embed=json!({"title":title,"description":description,"color":0xF17960});
        if let Some(catalogue)=&self.catalogue{
            let (url,art)=catalogue.public(self.kind)?;
            embed["url"]=json!(url);
            if self.include_artwork{
                if let Some(url)=art{embed["thumbnail"]=json!({"url":url});}
            }
        }
        Ok(embed)
    }
}

#[derive(Clone)]
enum Payload{Test,Media(Value)}
impl Payload{
    fn body(&self)->Value{
        let embed=match self{
            Self::Test=>json!({"title":"TSUGI / Connection test","description":"This Discord destination is connected. No media activity was shared.","color":0xF17960}),
            Self::Media(embed)=>embed.clone(),
        };
        json!({"username":"TSUGI","allowed_mentions":{"parse":[],"users":[],"roles":[],"replied_user":false},"embeds":[embed]})
    }
}

#[derive(Clone,Copy,Debug,PartialEq,Eq)]
enum Outcome{Sent,Cancelled,Rejected,RateLimited(u64),Uncertain}
impl Outcome{
    fn data(self)->Value{
        match self{
            Self::Sent=>json!({"state":"sent"}),
            Self::Cancelled=>json!({"state":"cancelled"}),
            Self::Rejected=>json!({"state":"destination-rejected"}),
            Self::RateLimited(seconds)=>json!({"state":"rate-limited","retryAfterSeconds":seconds}),
            Self::Uncertain=>json!({"state":"delivery-uncertain"}),
        }
    }
}
fn retry_seconds(header:Option<&str>)->u64{
    header.and_then(|s|s.parse::<f64>().ok()).filter(|n|n.is_finite()&&*n>=0.0)
        .map(|n|n.ceil().clamp(1.0,86400.0) as u64).unwrap_or(60)
}
fn confirmed(body:&[u8],hook_id:&str)->bool{
    serde_json::from_slice::<Value>(body).ok().is_some_and(|value|
        value["id"].as_str().is_some_and(snowflake)&&value["webhook_id"].as_str()==Some(hook_id))
}
fn send(url:&str,payload:Payload)->Outcome{
    let Some((hook_id,_))=webhook_parts(url) else{return Outcome::Rejected;};
    let endpoint=format!("{url}?wait=true");
    let agent:ureq::Agent=ureq::Agent::config_builder()
        .timeout_global(Some(TIMEOUT)).max_redirects(0).proxy(None)
        .http_status_as_error(false).build().into();
    let Ok(body)=serde_json::to_vec(&payload.body()) else{return Outcome::Rejected;};
    if body.len()>4096{return Outcome::Rejected;}
    // No errors, response body, headers, URL or credentials are logged or
    // passed across the bridge. No proxy forwarding or automatic replay.
    let Ok(response)=agent.post(endpoint.as_str()).header("Content-Type","application/json")
        .header("Accept","application/json").send(body.as_slice()) else{return Outcome::Uncertain;};
    match response.status().as_u16(){
        200=>{
            let Ok(bytes)=super::super::read_bounded(response.into_body().into_reader(),RESPONSE_LIMIT)
                else{return Outcome::Uncertain;};
            if confirmed(&bytes,hook_id){Outcome::Sent}else{Outcome::Uncertain}
        }
        429=>Outcome::RateLimited(retry_seconds(response.headers().get("Retry-After").and_then(|v|v.to_str().ok()))),
        400|401|403|404|405|413=>Outcome::Rejected,
        _=>Outcome::Uncertain,
    }
}

#[derive(Clone)]
pub(super) struct Delivery{
    url:String,payload:Payload,gate:Arc<AtomicU8>,
}
impl Delivery{
    fn cancel_before_send(&self)->bool{
        match self.gate.compare_exchange(READY,CANCELLED,Ordering::AcqRel,Ordering::Acquire){
            Ok(_)=>true,Err(value)=>value==CANCELLED,
        }
    }
    fn run_with(&self,transport:impl FnOnce(&str,Payload)->Outcome)->Outcome{
        if self.gate.compare_exchange(READY,STARTED,Ordering::AcqRel,Ordering::Acquire).is_err(){
            return Outcome::Cancelled;
        }
        transport(&self.url,self.payload.clone())
    }
}

#[cfg(windows)]
struct Flight{
    profile_id:u32,request:String,delivery:Delivery,
    rx:mpsc::Receiver<Outcome>,thread:Option<thread::JoinHandle<()>>,
}
#[cfg(windows)]
impl Drop for Flight{
    fn drop(&mut self){
        self.delivery.cancel_before_send();
        // Actor shutdown only: already-authorized network I/O is bounded.
        if let Some(handle)=self.thread.take(){let _=handle.join();}
    }
}
#[cfg(windows)]
struct ShareReview{
    id:String,profile_id:u32,destination_id:u32,expires:Instant,delivery:Delivery,
}
#[cfg(windows)]
pub(super) struct Worker{flight:Option<Flight>,next_at:Instant,review:Option<ShareReview>}
#[cfg(windows)]
impl Worker{
    pub(super) fn new()->Self{Self{flight:None,next_at:Instant::now(),review:None}}
    fn review_share(&mut self,profile_id:u32,destination_id:u32,media:ShareMedia,profiles:&Profiles)->Result<Value>{
        self.review=None;
        let (delivery,label)=profiles.webhook_share(profile_id,destination_id,media)?;
        let mut nonce=[0u8;16];getrandom::fill(&mut nonce).map_err(|_|"discord-webhook-worker")?;
        let id:String=nonce.iter().map(|b|format!("{b:02x}")).collect();
        let data=json!({"reviewId":id,"destinationId":destination_id,"destinationLabel":label,"preview":delivery.payload.body()});
        self.review=Some(ShareReview{id,profile_id,destination_id,expires:Instant::now()+Duration::from_secs(120),delivery});
        Ok(data)
    }
    fn claim_share(&mut self,profile_id:u32,destination_id:u32,review_id:&str,confirm:bool,profiles:&Profiles)->Result<Delivery>{
        let review=self.review.take().ok_or("discord-webhook-review")?;
        if !confirm||review.profile_id!=profile_id||review.destination_id!=destination_id||
            review.id!=review_id||Instant::now()>=review.expires{return Err("discord-webhook-review");}
        // Verify current permission and credential again. All destination
        // changes and profile switches also invalidate pending reviews.
        let current=profiles.webhook_test(profile_id,destination_id,true)?;
        if current.url!=review.delivery.url{return Err("discord-webhook-review");}
        Ok(review.delivery)
    }
    fn start(&mut self,profile_id:u32,request:&str,delivery:Delivery)->Result<()>{
        if self.flight.is_some(){return Err("discord-webhook-busy");}
        if Instant::now()<self.next_at{return Err("discord-webhook-rate-limited");}
        let (tx,rx)=mpsc::sync_channel(1);
        let task=delivery.clone();
        let handle=thread::Builder::new().name("tsugi-discord-webhook".into())
            .spawn(move||{let _=tx.send(task.run_with(send));}).map_err(|_|"discord-webhook-worker")?;
        self.flight=Some(Flight{profile_id,request:request.to_owned(),delivery,rx,thread:Some(handle)});
        Ok(())
    }
    pub(super) fn dispatch(&mut self,request:&str,action:Action,profiles:Result<&Profiles>,emit:&impl Fn(Outbound))
        ->std::result::Result<(),Action>{
        let (profile_id,command)=match action{
            Action::ProfileRequest{profile_id,action}=>match *action{
                Action::DiscordWebhook{action}=> (profile_id,action),
                other=>return Err(Action::ProfileRequest{profile_id,action:Box::new(other)}),
            },
            other=>return Err(other),
        };
        match command{
            Command::ReviewShare{destination_id,media}=>{
                let result=profiles.and_then(|p|self.review_share(profile_id,destination_id,media,p));
                respond(emit,request,profile_id,result);
                Ok(())
            }
            Command::SendShare{review_id,destination_id,confirm}=>{
                let result=profiles.and_then(|p|self.claim_share(profile_id,destination_id,&review_id,confirm,p))
                    .and_then(|delivery|self.start(profile_id,request,delivery));
                if let Err(error)=result{respond(emit,request,profile_id,Err(error));}
                Ok(())
            }
            Command::DiscardShare{review_id}=>{
                let result=profiles.and_then(|p|{
                    if p.active_id()!=profile_id{return Err("profile-changed");}
                    if self.review.as_ref().is_some_and(|r|r.profile_id==profile_id&&r.id==review_id){self.review=None;}
                    Ok(json!({"state":"discarded"}))
                });
                respond(emit,request,profile_id,result);
                Ok(())
            }
            Command::Test{destination_id,confirm}=>{
                let result=profiles.and_then(|p|p.webhook_test(profile_id,destination_id,confirm))
                    .and_then(|delivery|self.start(profile_id,request,delivery));
                if let Err(error)=result{respond(emit,request,profile_id,Err(error));}
                Ok(())
            }
            Command::Cancel=>{
                let result=profiles.and_then(|p|{
                    if p.active_id()!=profile_id{return Err("profile-changed");}
                    let state=match &self.flight{
                        Some(flight) if flight.profile_id==profile_id=>{
                            if flight.delivery.cancel_before_send(){"cancelled"}else{"already-sending"}
                        }
                        _=>"idle",
                    };
                    Ok(json!({"state":state}))
                });
                respond(emit,request,profile_id,result);
                Ok(())
            }
            other=>Err(Action::ProfileRequest{profile_id,action:Box::new(Action::DiscordWebhook{action:other})}),
        }
    }
    pub(super) fn cancel_for(&mut self,action:&Action){
        let invalidate=self.review.as_ref().is_some_and(|review|match action{
            Action::ProfileSwitch{..}=>true,
            Action::ProfileRemove{profile_id,..}=>*profile_id==review.profile_id,
            Action::ProfileRequest{profile_id,action} if *profile_id==review.profile_id=>
                matches!(action.as_ref(),Action::DiscordWebhook{action} if action.is_mutation()),
            _=>false,
        });
        if invalidate{self.review=None;}
        let Some(flight)=&self.flight else{return;};
        let cancel=match action{
            Action::ProfileSwitch{profile_id}=>*profile_id!=flight.profile_id,
            Action::ProfileRemove{profile_id,..}=>*profile_id==flight.profile_id,
            Action::ProfileRequest{profile_id,action} if *profile_id==flight.profile_id=>
                matches!(action.as_ref(),Action::DiscordWebhook{action} if action.is_mutation()),
            _=>false,
        };
        if cancel{flight.delivery.cancel_before_send();}
    }
    pub(super) fn tick(&mut self,emit:&impl Fn(Outbound)){
        if self.review.as_ref().is_some_and(|r|Instant::now()>=r.expires){self.review=None;}
        let Some(flight)=&self.flight else{return;};
        let outcome=match flight.rx.try_recv(){
            Ok(value)=>value,
            Err(mpsc::TryRecvError::Empty)=>return,
            Err(mpsc::TryRecvError::Disconnected)=>Outcome::Uncertain,
        };
        let pause=match outcome{Outcome::RateLimited(seconds)=>Duration::from_secs(seconds).max(PACE),_=>PACE};
        self.next_at=Instant::now()+pause;
        respond(emit,&flight.request,flight.profile_id,Ok(outcome.data()));
        self.flight=None;
    }
}
#[cfg(windows)]
fn respond(emit:&impl Fn(Outbound),request:&str,profile_id:u32,result:Result<Value>){
    let (data,error)=match result{
        Ok(mut data)=>{data["profileId"]=json!(profile_id);(Some(data),None)},
        Err(error)=>(None,Some(error.to_owned())),
    };
    emit(Outbound::StremioResult{request:request.to_owned(),data,error});
}

#[cfg(test)]
mod tests{
    use super::*;
    fn fixture()->String{format!("{BASE}123456789012345678/{}","synthetic_fixture_".repeat(4))}
    fn command(profile_id:u32,action:Command)->Action{
        Action::ProfileRequest{profile_id,action:Box::new(Action::DiscordWebhook{action})}
    }
    fn add()->Command{Command::Add{label:"Personal channel".into(),url:fixture()}}
    fn configured()->Connection{
        let mut connection=Connection::default();
        connection.execute(add()).unwrap();
        connection.execute(Command::SetEnabled{destination_id:1,enabled:true}).unwrap();
        connection.execute(Command::SetPrivateMode{private_mode:false}).unwrap();
        connection
    }
    #[test]
    fn exact_origin_and_credential_path_only(){
        let url=fixture();
        assert_eq!(canonical(&url).unwrap(),url);
        assert_eq!(canonical(&url.replace(BASE,VERSIONED)).unwrap(),url);
        for bad in [
            url.replace("https:","http:"),url.replace("discord.com","discord.com.evil.example"),
            url.replace("discord.com","discord.com:443"),url.replace("discord.com","user@discord.com"),
            url.replace("/api/","/api/v9/"),format!("{url}?wait=true"),format!("{url}#x"),
            format!("{url}/"),url.replace("synthetic_fixture_","synthetic%5Ffixture_"),
            url.replace("123456789012345678","123"),format!("{BASE}123456789012345678/short"),
        ]{assert_eq!(canonical(&bad),Err("discord-webhook-url"));}
    }
    #[test]
    fn opt_in_duplicate_replacement_and_removal_are_fail_closed(){
        let mut connection=Connection::default();
        assert_eq!(connection.status()["privateMode"],true);
        let status=connection.execute(add()).unwrap();
        assert_eq!(status["destinations"][0]["enabled"],false);
        assert!(!status.to_string().contains("synthetic_fixture"));
        assert_eq!(connection.execute(add()),Err("discord-webhook-duplicate"));
        assert_eq!(connection.prepare_test(1,true).err(),Some("discord-webhook-private"));
        connection.execute(Command::SetPrivateMode{private_mode:false}).unwrap();
        assert_eq!(connection.prepare_test(1,true).err(),Some("discord-webhook-disabled"));
        connection.execute(Command::SetEnabled{destination_id:1,enabled:true}).unwrap();
        assert_eq!(connection.prepare_test(1,false).err(),Some("discord-webhook-confirmation"));
        assert!(connection.prepare_test(1,true).is_ok());
        connection.execute(Command::Replace{destination_id:1,label:"Replacement".into(),url:fixture()}).unwrap();
        assert_eq!(connection.prepare_test(1,true).err(),Some("discord-webhook-disabled"));
        connection.execute(Command::Remove{destination_id:1}).unwrap();
        let status=connection.execute(add()).unwrap();
        assert_eq!(status["destinations"][0]["destinationId"],2);
    }
    #[test]
    fn credential_and_state_are_active_profile_scoped(){
        let mut profiles=Profiles::default();
        let action=command(1,add());
        assert!(super::super::profiles::is_mutation(&action));
        assert!(!format!("{action:?}").contains("synthetic_fixture"));
        let status=profiles.execute(action).unwrap();
        assert_eq!(status["profileId"],1);
        assert!(!status.to_string().contains("synthetic_fixture"));
        profiles.execute(Action::ProfileCreate{name:"Second".into()}).unwrap();
        profiles.execute(Action::ProfileSwitch{profile_id:2}).unwrap();
        assert_eq!(profiles.execute(command(1,Command::Status)),Err("profile-changed"));
        assert_eq!(profiles.execute(command(2,Command::Status)).unwrap()["destinations"],json!([]));
        assert_eq!(profiles.webhook_test(1,1,true).err(),Some("profile-changed"));
        let mut restored=Profiles::decode(&profiles.encode().unwrap()).unwrap();
        restored.execute(Action::ProfileSwitch{profile_id:1}).unwrap();
        let status=restored.execute(command(1,Command::Status)).unwrap();
        assert_eq!(status["destinations"][0]["label"],"Personal channel");
        assert_eq!(status["privateMode"],true);
        assert!(!status.to_string().contains("synthetic_fixture"));
        assert!(restored.execute(Action::DiscordWebhook{action:Command::Status}).is_err());
    }
    #[test]
    fn cancellation_and_duplicate_execution_never_reach_transport(){
        let connection=configured();
        let delivery=connection.prepare_test(1,true).unwrap();
        assert!(delivery.cancel_before_send());
        assert_eq!(delivery.run_with(|_,_|panic!("cancelled transport must never start")),Outcome::Cancelled);
        let delivery=connection.prepare_test(1,true).unwrap();
        let result=delivery.run_with(|url,payload|{
            assert_eq!(url,fixture());
            assert!(!delivery.cancel_before_send());
            assert_eq!(payload.body()["allowed_mentions"]["parse"],json!([]));
            Outcome::Sent
        });
        assert_eq!(result,Outcome::Sent);
        assert_eq!(delivery.run_with(|_,_|panic!("duplicate transport must never start")),Outcome::Cancelled);
    }
    #[test]
    fn payload_receipt_and_rate_limit_are_bounded_and_redacted(){
        let payload=Payload::Test.body();
        assert_eq!(payload["allowed_mentions"]["parse"],json!([]));
        assert!(payload.to_string().len()<4096);
        assert!(!payload.to_string().contains("synthetic_fixture"));
        assert!(confirmed(br#"{"id":"123456789012345679","webhook_id":"123456789012345678"}"#,"123456789012345678"));
        assert!(!confirmed(br#"{"id":"123456789012345679","webhook_id":"123456789012345680"}"#,"123456789012345678"));
        assert!(!confirmed(br#"{"id":"123456789012345679"}"#,"123456789012345678"));
        assert_eq!(retry_seconds(Some("2.25")),3);
        assert_eq!(retry_seconds(Some("0")),1);
        assert_eq!(retry_seconds(Some("NaN")),60);
        assert_eq!(retry_seconds(None),60);
        assert_eq!(retry_seconds(Some("9999999")),86400);
        assert_eq!(Outcome::RateLimited(3).data()["retryAfterSeconds"],3);
        assert!(!Outcome::Uncertain.data().to_string().contains("synthetic_fixture"));
    }
    #[test]
    fn rejects_invalid_snapshot_and_unknown_command_fields(){
        let saved=Saved{sequence:1,private_mode:false,destinations:vec![
            Destination{id:1,label:"Fixture".into(),url:"https://example.com/".into(),enabled:true}
        ]};
        assert_eq!(Connection::restored(Some(saved)).err(),Some("profile-store"));
        assert!(serde_json::from_value::<Command>(json!({"kind":"test","destinationId":1,"confirm":true,"content":"arbitrary"})).is_err());
    }
    fn media()->ShareMedia{
        ShareMedia{kind:MediaKind::Story,title:"Original story".into(),subtitle:Some("Narrated fiction".into()),
            catalogue:Some(Catalogue::Youtube{id:"fixture0001".into()}),rating:Some(8),comment:Some("Enjoyed the ending.".into()),include_artwork:true}
    }
    #[test]
    fn typed_media_embed_constructs_public_identity_and_no_mentions(){
        let (delivery,label)=configured().prepare_share(1,media()).unwrap();
        let body=delivery.payload.body();
        assert_eq!(label,"Personal channel");
        assert_eq!(body["embeds"][0]["url"],"https://www.youtube.com/watch?v=fixture0001");
        assert_eq!(body["embeds"][0]["thumbnail"]["url"],"https://i.ytimg.com/vi/fixture0001/hqdefault.jpg");
        assert_eq!(body["embeds"][0]["description"],"Story · Narrated fiction\nRating: 8/10\n\nEnjoyed the ending.");
        assert_eq!(body["allowed_mentions"]["parse"],json!([]));
        assert!(!body.to_string().contains("synthetic_fixture"));
        let mut no_art=media();no_art.include_artwork=false;
        assert!(no_art.embed().unwrap().get("thumbnail").is_none());
        let mut local=media();local.kind=MediaKind::Vault;local.catalogue=None;
        assert!(local.embed().unwrap().get("url").is_none());
    }
    #[test]
    fn refuses_credential_paths_untyped_links_and_invalid_fields(){
        for value in ["https://provider.test/a","C:\\Downloads\\private.epub","@everyone","example.com","[link](https://test.example)","a\u{202e}b","abc_def_012345678901234567890123456789012345"]{
            let mut item=media();item.comment=Some(value.into());assert_eq!(item.embed(),Err("discord-webhook-text"));
        }
        let mut item=media();item.catalogue=Some(Catalogue::Youtube{id:"../private".into()});
        assert_eq!(item.embed(),Err("discord-webhook-media"));
        let mut item=media();item.kind=MediaKind::Book;assert_eq!(item.embed(),Err("discord-webhook-media"));
        let mut item=media();item.rating=Some(11);assert_eq!(item.embed(),Err("discord-webhook-media"));
        assert!(serde_json::from_value::<ShareMedia>(json!({"kind":"movie","title":"Fixture","url":"https://provider.test"})).is_err());
    }
    #[cfg(windows)]
    #[test]
    fn review_is_single_use_expires_and_is_invalidated_by_profile_or_destination_change(){
        let mut profiles=Profiles::default();
        for action in [add(),Command::SetEnabled{destination_id:1,enabled:true},Command::SetPrivateMode{private_mode:false}]{
            profiles.execute(command(1,action)).unwrap();
        }
        let mut worker=Worker::new();
        let review=worker.review_share(1,1,media(),&profiles).unwrap();
        let id=review["reviewId"].as_str().unwrap();
        assert!(worker.flight.is_none());
        assert_eq!(worker.claim_share(1,1,id,true,&profiles).unwrap().payload.body(),review["preview"]);
        assert_eq!(worker.claim_share(1,1,id,true,&profiles).err(),Some("discord-webhook-review"));
        let review=worker.review_share(1,1,media(),&profiles).unwrap();
        worker.review.as_mut().unwrap().expires=Instant::now();
        assert_eq!(worker.claim_share(1,1,review["reviewId"].as_str().unwrap(),true,&profiles).err(),Some("discord-webhook-review"));
        let review=worker.review_share(1,1,media(),&profiles).unwrap();
        worker.cancel_for(&command(1,Command::SetPrivateMode{private_mode:true}));
        assert_eq!(worker.claim_share(1,1,review["reviewId"].as_str().unwrap(),true,&profiles).err(),Some("discord-webhook-review"));
        let review=worker.review_share(1,1,media(),&profiles).unwrap();
        worker.cancel_for(&Action::ProfileSwitch{profile_id:2});
        assert_eq!(worker.claim_share(1,1,review["reviewId"].as_str().unwrap(),true,&profiles).err(),Some("discord-webhook-review"));
        let review=worker.review_share(1,1,media(),&profiles).unwrap();
        assert_eq!(worker.claim_share(1,2,review["reviewId"].as_str().unwrap(),true,&profiles).err(),Some("discord-webhook-review"));
    }
    #[cfg(windows)]
    #[test]
    fn dpapi_roundtrip_never_writes_plaintext_or_reads_back_the_endpoint(){
        use std::{fs,path::PathBuf};
        struct Temp(PathBuf);
        impl Drop for Temp{fn drop(&mut self){let _=fs::remove_dir_all(&self.0);}}
        let mut nonce=[0u8;16];getrandom::fill(&mut nonce).unwrap();
        let suffix:String=nonce.iter().map(|b|format!("{b:02x}")).collect();
        let temp=Temp(std::env::temp_dir().join(format!("tsugi-discord-webhook-fixture-{suffix}")));
        fs::create_dir(&temp.0).unwrap();
        let (store,mut profiles)=super::super::store::Store::open(&temp.0).unwrap();
        profiles.execute(command(1,add())).unwrap();
        store.save(&profiles).unwrap();
        let bytes=fs::read(temp.0.join("stremio").join("profiles-v1.dpapi")).unwrap();
        assert!(!bytes.windows(b"synthetic_fixture".len()).any(|w|w==b"synthetic_fixture"));
        drop(store);
        let (_store,mut profiles)=super::super::store::Store::open(&temp.0).unwrap();
        let status=profiles.execute(command(1,Command::Status)).unwrap();
        assert_eq!(status["privateMode"],true);
        assert_eq!(status["destinations"][0]["destinationId"],1);
        assert!(!status.to_string().contains("synthetic_fixture"));
        assert_eq!(profiles.webhook_test(1,1,true).err(),Some("discord-webhook-private"));
    }
    #[cfg(windows)]
    #[test]
    fn scope_mutation_cancels_pending_delivery_and_rate_limit_blocks_new_flight(){
        let delivery=configured().prepare_test(1,true).unwrap();
        let (_tx,rx)=mpsc::sync_channel(1);
        let mut worker=Worker{flight:Some(Flight{profile_id:1,request:"fixture".into(),delivery:delivery.clone(),rx,thread:None}),next_at:Instant::now(),review:None};
        worker.cancel_for(&command(1,Command::SetPrivateMode{private_mode:true}));
        assert_eq!(delivery.run_with(|_,_|panic!("private mode must cancel before sending")),Outcome::Cancelled);
        worker.flight=None;
        worker.next_at=Instant::now()+Duration::from_secs(60);
        assert_eq!(worker.start(1,"fixture",configured().prepare_test(1,true).unwrap()),Err("discord-webhook-rate-limited"));
    }
}
