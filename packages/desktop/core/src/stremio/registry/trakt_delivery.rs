use super::{store::Store, Result};
use crate::trakt::{self, Account, Client, Completion, Device, Poll, Receipt, Tokens};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::{BTreeMap, VecDeque}, sync::mpsc::{self, Receiver}, thread, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};

#[derive(Deserialize)]
#[serde(tag="command", rename_all="kebab-case", deny_unknown_fields)]
pub enum Command { Status, Begin, Poll, Cancel, Enable{enabled:bool}, Disconnect, ClearReview }

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Profile {
    account: Account,
    tokens: Tokens,
    enabled_at: Option<u64>,
    queue: VecDeque<Completion>,
    review: Option<Completion>,
    pending: bool,
    #[serde(default)]
    refresh_pending: bool,
}
type Saved=BTreeMap<u32,Profile>;
enum Outcome {
    Device(Device),
    Waiting(Device),
    Authorized(Account,Tokens),
    Revoked,
    Refreshed(Tokens),
    Delivered(Receipt),
    Failed(trakt::Error),
}
#[derive(Clone, Copy, PartialEq)]
enum Kind { Begin, Poll, Revoke, Refresh, Send }
struct Flight { profile:u32, kind:Kind, rx:Receiver<Outcome> }

pub(super) struct Tracker {
    saved:Result<Saved>,
    device:Option<(u32,Device)>,
    flight:Option<Flight>,
    delay:Instant,
    problem:Option<(u32,&'static str)>,
}
fn now()->u64 { SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() }
fn trouble(error:trakt::Error)->&'static str {
    match error {
        trakt::Error::Denied=>"denied", trakt::Error::Expired=>"expired",
        trakt::Error::Authorization=>"reconnect", trakt::Error::RateLimited(_)=>"rate-limit",
        trakt::Error::UnknownWrite=>"review", _=>"unavailable",
    }
}

fn restore(bytes:Option<Vec<u8>>)->Result<Saved>{
    match bytes {
            None=>Ok(Saved::new()),
            Some(bytes)=>serde_json::from_slice::<Saved>(&bytes).map_err(|_|"trakt-store").and_then(|mut data|{
                if data.len()>12 || data.values().any(|row| !row.tokens.valid() || row.queue.len()>64 ||
                    row.queue.iter().any(|event|!event.valid()) || row.review.as_ref().is_some_and(|event|!event.valid()) ||
                    (row.pending && row.queue.is_empty())) { return Err("trakt-store"); }
                for row in data.values_mut() {
                    if row.pending { row.review=row.queue.pop_front(); row.pending=false; }
                }
                Ok(data)
            }),
            }
}

impl Tracker {
    pub(super) fn open(store:&Store)->Self {
        let saved=store.trakt_read().and_then(restore);
        Self {saved,device:None,flight:None,delay:Instant::now(),problem:None}
    }

    fn save(&mut self, store:&Store, next:Saved)->Result<()> {
        store.trakt_save(&serde_json::to_vec(&next).map_err(|_|"trakt-store")?)?;
        self.saved=Ok(next);
        Ok(())
    }

    fn launch(&mut self, profile:u32,kind:Kind, job:impl FnOnce()->Outcome+Send+'static)->Result<()> {
        if self.flight.is_some(){ return Err("trakt-busy"); }
        let (tx,rx)=mpsc::sync_channel(1);
        thread::Builder::new().name("tsugi-trakt".into()).spawn(move||{let _=tx.send(job());}).map_err(|_|"trakt-unavailable")?;
        self.flight=Some(Flight{profile,kind,rx});
        Ok(())
    }

    fn status(&self, profile:u32)->Result<Value> {
        let row=self.saved.as_ref().map_err(|error|*error)?.get(&profile);
        let busy=self.flight.as_ref().is_some_and(|flight|flight.profile==profile);
        let problem=self.problem.filter(|(id,_)|*id==profile).map(|(_,problem)|problem)
            .or_else(|| (!busy && row.is_some_and(|row|row.refresh_pending)).then_some("reconnect"));
        Ok(json!({
            "connected":row.is_some(), "enabled":row.and_then(|row|row.enabled_at).is_some(),
            "name":row.map(|row|&row.account.username), "queued":row.map_or(0,|row|row.queue.len()),
            "needsReview":row.is_some_and(|row|row.review.is_some()),
            "device":self.device.as_ref().filter(|(id,_)|*id==profile).map(|(_,code)|code.status()),
            "busy":busy,
            "problem":problem
        }))
    }

    pub(super) fn command(&mut self,store:&Store,profile:u32,command:Command)->Result<Value>{
        if matches!(command,Command::Status) {return self.status(profile);}
        let client=Client::configured().ok_or("trakt-not-configured")?;
        let row=self.saved.as_ref().map_err(|error|*error)?.get(&profile).cloned();
        if self.flight.is_some(){return Err("trakt-busy");}
        match command {
            Command::Status=>unreachable!(),
            Command::Begin=>{
                if row.is_some(){return Err("trakt-already-connected");}
                self.problem=None; self.device=None;
                self.launch(profile,Kind::Begin,move||match client.begin(){Ok(code)=>Outcome::Device(code),Err(error)=>Outcome::Failed(error)})?;
            },
            Command::Poll=>{
                if let Some((id,_))=&self.device && *id==profile {
                    let (_,mut code)=self.device.take().unwrap();
                    self.launch(profile,Kind::Poll,move||match client.poll(&mut code){
                        Ok(Poll::Pending)=>Outcome::Waiting(code),
                        Ok(Poll::Authorized(tokens))=>match client.account(&tokens){
                            Ok(account)=>Outcome::Authorized(account,tokens),
                            Err(error)=>{ let _=client.revoke(&tokens); Outcome::Failed(error) }
                        },
                        Err(error)=>Outcome::Failed(error),
                    })?;
                }
            },
            Command::Cancel=>{self.device=None;self.problem=None;},
            Command::Enable{enabled}=>{
                let mut next=self.saved.as_ref().map_err(|error|*error)?.clone();
                let row=next.get_mut(&profile).ok_or("trakt-disconnected")?;
                row.enabled_at=enabled.then(now);
                if !enabled {row.queue.clear();row.pending=false;}
                self.save(store,next)?;
                self.problem=None;
            },
            Command::Disconnect=>{
                let mut next=self.saved.as_ref().map_err(|error|*error)?.clone();
                let row=next.get_mut(&profile).ok_or("trakt-disconnected")?;
                row.enabled_at=None;row.queue.clear();row.pending=false;
                let tokens=row.tokens.clone();
                self.save(store,next)?;
                self.launch(profile,Kind::Revoke,move||match client.revoke(&tokens){Ok(())|Err(trakt::Error::Authorization)=>Outcome::Revoked,Err(error)=>Outcome::Failed(error)})?;
            },
            Command::ClearReview=>{
                let mut next=self.saved.as_ref().map_err(|error|*error)?.clone();
                next.get_mut(&profile).ok_or("trakt-disconnected")?.review=None;
                self.save(store,next)?;
                self.problem=None;
            }
        }
        self.status(profile)
    }

    pub(super) fn enqueue(&mut self,store:&Store,profile:u32,event:Completion,completed_ms:u64){
        let Ok(mut next)=self.saved.clone() else{return};
        let Some(row)=next.get_mut(&profile) else{return};
        if row.enabled_at.is_none_or(|enabled|completed_ms/1000<enabled) || row.queue.contains(&event) || row.review.as_ref()==Some(&event){return;}
        if row.queue.len()==64 {self.problem=Some((profile,"queue-full"));return;}
        row.queue.push_back(event);
        if self.save(store,next).is_err(){self.problem=Some((profile,"store"));}
    }

    pub(super) fn permits_profile_change(&self)->bool { self.flight.is_none() }
    pub(super) fn changed_profile(&mut self) {self.device=None;self.problem=None;}
    pub(super) fn remove_profile(&mut self,store:&Store,profile:u32) {
        let Ok(mut next)=self.saved.clone() else{return};
        if next.remove(&profile).is_some(){let _=self.save(store,next);}
    }

    pub(super) fn tick(&mut self,store:&Store,active:u32) {
        if let Some(flight)=&self.flight {
            let outcome=match flight.rx.try_recv() {
                Ok(outcome)=>outcome,
                Err(mpsc::TryRecvError::Empty)=>return,
                Err(mpsc::TryRecvError::Disconnected)=>Outcome::Failed(trakt::Error::UnknownWrite),
            };
            let (id,kind)=(flight.profile,flight.kind);
            self.flight=None;
            let Ok(mut next)=self.saved.clone() else{return};
            let mut changed=false;
            match outcome {
                Outcome::Device(code)|Outcome::Waiting(code) if id==active=>{self.device=Some((id,code));},
                Outcome::Authorized(account,tokens) if id==active=>{
                    if next.len()>=12{self.problem=Some((id,"store"));return;}
                    next.insert(id,Profile{account,tokens,enabled_at:None,queue:VecDeque::new(),review:None,pending:false,refresh_pending:false});
                    self.problem=None;changed=true;
                },
                Outcome::Revoked=>{next.remove(&id);self.problem=None;changed=true;},
                Outcome::Refreshed(tokens)=>{
                    if let Some(row)=next.get_mut(&id){
                        row.tokens=tokens;row.refresh_pending=false;self.problem=None;changed=true;
                    }
                },
                Outcome::Delivered(receipt)=>{
                    if let Some(row)=next.get_mut(&id){
                        if receipt==Receipt::NotFound{row.review=row.queue.pop_front();}
                        else{row.queue.pop_front();}
                        row.pending=false;changed=true;
                    }
                },
                Outcome::Failed(error)=>{
                    if let Some(row)=next.get_mut(&id) && kind==Kind::Send {
                        if !matches!(error,trakt::Error::RateLimited(_)|trakt::Error::Authorization) {row.review=row.queue.pop_front();}
                        row.pending=false;changed=true;
                    }
                    if kind==Kind::Refresh {
                        // Only an explicit rate limit leaves the credential safe to retry.
                        if matches!(error,trakt::Error::RateLimited(_)) {
                            if let Some(row)=next.get_mut(&id){row.refresh_pending=false;changed=true;}
                            self.problem=Some((id,"rate-limit"));
                        } else {self.problem=Some((id,"reconnect"));}
                    } else {self.problem=Some((id,trouble(error)));}
                    self.delay=Instant::now()+Duration::from_secs(match error{trakt::Error::RateLimited(after)=>after,_=>30});
                },
                _=>(),
            }
            if changed && self.save(store,next).is_err() {
                // In-flight claims stay protected. Never replay a possibly sent
                // write or a refresh that may already have rotated the credential.
                self.problem=Some((id,"store"));
            }
            return;
        }
        if Instant::now()<self.delay{return;}
        self.delay=Instant::now()+Duration::from_secs(3);
        if self.problem.is_some_and(|(id,problem)|id==active&&matches!(problem,"store"|"reconnect")){return;}
        let Ok(saved)=self.saved.as_ref() else{return};
        if !saved.get(&active).is_some_and(|row|row.enabled_at.is_some()&&!row.pending&&!row.refresh_pending&&row.review.is_none()&&!row.queue.is_empty()){return;}
        let Some(client)=Client::configured() else{return};
        let mut next=saved.clone();
        let Some(row)=next.get_mut(&active) else{return};
        let tokens=row.tokens.clone();
        if tokens.expires_at <= now().saturating_add(60) {
            row.refresh_pending=true;
            if self.save(store,next).is_err(){self.problem=Some((active,"store"));return;}
            if self.launch(active,Kind::Refresh,move||match client.refresh(&tokens){Ok(tokens)=>Outcome::Refreshed(tokens),Err(error)=>Outcome::Failed(error)}).is_err(){
                self.problem=Some((active,"store"));
            }
            return;
        }
        let Some(event)=row.queue.front().cloned() else{return};
        row.pending=true;
        if self.save(store,next).is_err(){self.problem=Some((active,"store"));return;}
        if self.launch(active,Kind::Send,move||match client.add_history(&tokens,&event){
            Ok(receipt)=>Outcome::Delivered(receipt),Err(error)=>Outcome::Failed(error)
        }).is_err(){self.problem=Some((active,"store"));}
    }
}


#[cfg(test)]
mod tests {
    use super::*;
    fn snapshot(pending:bool)->Vec<u8>{
        serde_json::to_vec(&json!({"1":{
            "account":{"uuid":"test-account","username":"fixture"},
            "tokens":{"access_token":"fake-access","refresh_token":"fake-refresh","expires_at":3000},
            "enabled_at":null,"queue":[{"id":{"imdb":"tt123"},"episode":null,"watched_at":"2026-01-02T03:04:05.000Z"}],
            "review":null,"pending":pending
        }})).unwrap()
    }
    #[test]
    fn ambiguous_crash_claim_is_never_replayed(){
        assert!(restore(None).unwrap().is_empty());
        let state=restore(Some(snapshot(true))).unwrap();
        assert!(state[&1].queue.is_empty());
        assert!(state[&1].review.is_some());
        assert!(!state[&1].pending);
        assert!(state[&1].enabled_at.is_none());
        let state=restore(Some(snapshot(false))).unwrap();
        assert_eq!(state[&1].queue.len(),1);
    }

    #[test]
    fn interrupted_refresh_requires_reconnection_after_restart() {
        let mut old = restore(Some(snapshot(false))).unwrap();
        assert!(!old[&1].refresh_pending, "old sidecars still open normally");
        old.get_mut(&1).unwrap().refresh_pending = true;
        let saved = restore(Some(serde_json::to_vec(&old).unwrap()));
        let mut tracker = Tracker { saved, device: None, flight: None, delay: Instant::now(), problem: None };
        assert_eq!(tracker.status(1).unwrap()["problem"], "reconnect");
        assert_eq!(tracker.status(1).unwrap()["queued"], 1);
        assert!(tracker.status(2).unwrap()["problem"].is_null());
        tracker.changed_profile();
        assert_eq!(tracker.status(1).unwrap()["problem"], "reconnect");
    }

}
