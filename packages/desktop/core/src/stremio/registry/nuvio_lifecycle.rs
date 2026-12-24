//! One actor-owned, profile-scoped Nuvio acquisition flight and stage.
//! Network requests run outside the profile actor; the actor alone commits
//! disabled approved revisions through the existing atomic DPAPI store.
//! There is no activation, live plugin execution, or playback command here.
use super::{Action, NuvioAction, Outbound, Result, profiles::Profiles, store::Store};
use crate::stremio::nuvio_install::{PreparedRevision, RepositoryReview};
use serde_json::{json, Value};
use std::{sync::{Arc, mpsc, atomic::{AtomicBool, Ordering}}, thread};

pub(super) fn split(action:Action)->std::result::Result<(u32,NuvioAction),Action>{
    match action{
        Action::ProfileRequest{profile_id,action}=>match *action{
            Action::Nuvio{action}=>Ok((profile_id,action)),
            other=>Err(Action::ProfileRequest{profile_id,action:Box::new(other)}),
        },
        other=>Err(other),
    }
}
pub(super) fn respond(emit:&impl Fn(Outbound),request:&str,profile_id:u32,result:Result<Value>){
    let (data,error)=match result{
        Ok(mut data)=>{data["profileId"]=json!(profile_id);(Some(data),None)},
        Err(error)=>(None,Some(error.to_owned())),
    };
    emit(Outbound::StremioResult{request:request.to_owned(),data,error});
}
enum Stage{
    Repository(RepositoryReview),
    Revision(PreparedRevision),
}
impl Stage{
    fn expired(&self)->bool{
        match self{Self::Repository(row)=>row.expired(),Self::Revision(row)=>row.expired()}
    }
    fn response(&self,id:u32)->Value{
        match self{
            Self::Repository(row)=>json!({"reviewId":id,"repository":row.summary(),"activationAvailable":false}),
            Self::Revision(row)=>json!({"reviewId":id,"revision":row.summary(),"activationAvailable":false}),
        }
    }
}
struct Pending{profile_id:u32,id:u32,stage:Stage}
struct Flight{
    profile_id:u32,id:u32,request:String,
    cancelled:Arc<AtomicBool>,rx:mpsc::Receiver<Result<Stage>>,
}
impl Drop for Flight{
    fn drop(&mut self){self.cancelled.store(true,Ordering::Release);}
}
#[derive(Default)]
pub(super) struct Lifecycle{
    sequence:u32,
    pending:Option<Pending>,
    flight:Option<Flight>,
}
impl Lifecycle{
    fn cancel(&mut self){
        self.pending=None;
        if let Some(flight)=&self.flight{flight.cancelled.store(true,Ordering::Release);}
    }
    fn available(&self)->Result<()>{
        if self.flight.is_some(){Err("busy")}else{Ok(())}
    }
    fn next_id(&mut self)->Result<u32>{
        self.sequence=self.sequence.checked_add(1).ok_or("nuvio-install-limit")?;
        Ok(self.sequence)
    }
    fn launch(&mut self,request:&str,profile_id:u32,id:u32,
        work:impl FnOnce(&AtomicBool)->Result<Stage>+Send+'static)->Result<()>{
        self.available()?;
        let cancelled=Arc::new(AtomicBool::new(false));
        let flag=cancelled.clone();
        let (tx,rx)=mpsc::sync_channel(1);
        thread::Builder::new().name("tsugi-nuvio-acquisition".into()).spawn(move||{
            let _=tx.send(work(&flag));
        }).map_err(|_|"request")?;
        // A cancelled flight occupies its single slot until it actually
        // finishes; never create unbounded detached DNS/network workers.
        self.flight=Some(Flight{profile_id,id,request:request.to_owned(),cancelled,rx});
        Ok(())
    }
    fn take_stage(&mut self,profile_id:u32,id:u32,revision:bool)->Result<Stage>{
        if !self.pending.as_ref().is_some_and(|p|p.profile_id==profile_id&&p.id==id
            &&!p.stage.expired()&&(matches!(&p.stage,Stage::Revision(_))==revision)){
            return Err("expired-review");
        }
        self.pending.take().map(|p|p.stage).ok_or("expired-review")
    }
    pub(super) fn request(&mut self,request:&str,profile_id:u32,command:NuvioAction,
        storage:&Store,profiles:&mut Profiles,emit:&impl Fn(Outbound)){
        match self.handle(request,profile_id,command,storage,profiles){
            Ok(None)=>(), // acquisition replies through tick
            Ok(Some(data))=>respond(emit,request,profile_id,Ok(data)),
            Err(error)=>respond(emit,request,profile_id,Err(error)),
        }
    }
    fn handle(&mut self,request:&str,profile_id:u32,command:NuvioAction,
        storage:&Store,profiles:&mut Profiles)->Result<Option<Value>>{
        if profiles.active_id()!=profile_id{return Err("profile-changed");}
        match command{
            NuvioAction::List=>profiles.nuvio_list(profile_id).map(Some),
            NuvioAction::Cancel=>{self.cancel();Ok(Some(json!({"cancelled":true})))},
            NuvioAction::Review{url}=>{
                self.available()?;
                self.pending=None;
                let id=self.next_id()?;
                self.launch(request,profile_id,id,move|flag|RepositoryReview::fetch(profile_id,&url,flag).map(Stage::Repository))?;
                Ok(None)
            },
            NuvioAction::Select{review_id,scraper_id,confirmed_origin}=>{
                self.available()?;
                let Stage::Repository(repo)=self.take_stage(profile_id,review_id,false)? else{return Err("expired-review");};
                self.launch(request,profile_id,review_id,move|flag|
                    repo.stage(profile_id,&scraper_id,&confirmed_origin,flag).map(Stage::Revision))?;
                Ok(None)
            },
            NuvioAction::Install{review_id,sha256,origins,replace_id}=>{
                self.available()?;
                let Stage::Revision(revision)=self.take_stage(profile_id,review_id,true)? else{return Err("expired-review");};
                let cancelled=AtomicBool::new(false);
                let origins:Vec<_>=origins.iter().map(String::as_str).collect();
                let approved=revision.approve(profile_id,&sha256,&origins,&cancelled)?;
                let mut next=profiles.clone();
                let data=next.nuvio_install(profile_id,approved,replace_id,&cancelled)?;
                // Never replace a known-good revision in memory before the
                // encrypted snapshot is verified and atomically committed.
                storage.save(&next)?;
                *profiles=next;
                Ok(Some(data))
            },
            NuvioAction::Remove{plugin_id}=>{
                let mut next=profiles.clone();
                let data=next.nuvio_remove(profile_id,plugin_id)?;
                storage.save(&next)?;
                *profiles=next;
                // Clear any in-flight or staged replacement after removal.
                self.cancel();
                Ok(Some(data))
            },
        }
    }
    pub(super) fn tick(&mut self,active:Option<u32>,emit:&impl Fn(Outbound)){
        if self.pending.as_ref().is_some_and(|p|Some(p.profile_id)!=active||p.stage.expired()){
            self.pending=None;
        }
        let result=match &self.flight{
            None=>return,
            Some(flight)=>{
                if Some(flight.profile_id)!=active{flight.cancelled.store(true,Ordering::Release);}
                match flight.rx.try_recv(){
                    Ok(result)=>result,
                    Err(mpsc::TryRecvError::Empty)=>return,
                    Err(mpsc::TryRecvError::Disconnected)=>Err("request"),
                }
            },
        };
        let Some(flight)=self.flight.take()else{return;};
        let result=if Some(flight.profile_id)!=active{Err("profile-changed")}
        else if flight.cancelled.load(Ordering::Acquire){Err("nuvio-install-cancelled")}
        else{result.and_then(|stage|{
            if stage.expired(){return Err("expired-review");}
            let data=stage.response(flight.id);
            self.pending=Some(Pending{profile_id:flight.profile_id,id:flight.id,stage});
            Ok(data)
        })};
        respond(emit,&flight.request,flight.profile_id,result);
    }
}

#[cfg(test)]
mod tests{
    use super::*;
    use crate::stremio::nuvio_install::fixture_prepared;
    use std::{cell::RefCell,fs,path::PathBuf};
    const CODE:&str="module.exports.getStreams = () => []; // synthetic source marker";
    const NEW:&str="module.exports.getStreams = () => []; // reviewed replacement marker";
    struct Temp(PathBuf);
    impl Temp{
        fn new()->Self{
            let mut nonce=[0u8;16];getrandom::fill(&mut nonce).unwrap();
            let suffix:String=nonce.iter().map(|b|format!("{b:02x}")).collect();
            let path=std::env::temp_dir().join(format!("tsugi-nuvio-install-fixture-{suffix}"));
            fs::create_dir(&path).unwrap();Self(path)
        }
        fn snapshot(&self)->PathBuf{self.0.join("stremio").join("profiles-v1.dpapi")}
    }
    impl Drop for Temp{fn drop(&mut self){let _=fs::remove_dir_all(&self.0);}}
    fn stage(state:&mut Lifecycle,profile:u32,version:&str,code:&str)->(u32,String){
        let id=state.next_id().unwrap();
        let row=fixture_prepared(profile,version,code);
        let digest=row.summary()["sha256"].as_str().unwrap().to_owned();
        state.pending=Some(Pending{profile_id:profile,id,stage:Stage::Revision(row)});
        (id,digest)
    }
    fn command(id:u32,digest:String,replace_id:Option<u32>)->NuvioAction{
        NuvioAction::Install{review_id:id,sha256:digest,origins:vec!["https://example.org".into()],replace_id}
    }
    fn install(state:&mut Lifecycle,store:&Store,profiles:&mut Profiles,version:&str,code:&str,replace:Option<u32>)->Result<Value>{
        let (id,digest)=stage(state,1,version,code);
        state.handle("fixture",1,command(id,digest,replace),store,profiles)?.ok_or("request")
    }
    #[test]
    fn disabled_install_roundtrips_encrypted_and_profile_scoped(){
        let root=Temp::new();
        let (store,mut profiles)=Store::open(&root.0).ok().unwrap();
        assert!(!String::from_utf8(profiles.encode().unwrap()).unwrap().contains("nuvio_plugins"));
        let mut state=Lifecycle::default();
        let data=install(&mut state,&store,&mut profiles,"1",CODE,None).unwrap();
        let id=data["plugins"][0]["pluginId"].as_u64().unwrap() as u32;
        assert_eq!(data["activationAvailable"],false);
        assert_eq!(data["plugins"][0]["enabled"],false);
        assert!(!data.to_string().contains("synthetic source marker"));
        assert!(!data.to_string().contains("private-fixture.js"));
        assert!(!data.to_string().contains("/repository/manifest.json"));
        let cipher=fs::read(root.snapshot()).unwrap();
        assert!(!cipher.windows(b"synthetic source marker".len()).any(|w|w==b"synthetic source marker"));
        drop(store);
        let (store,mut profiles)=Store::open(&root.0).ok().unwrap();
        assert_eq!(profiles.nuvio_list(1).unwrap(),data);
        let second=profiles.execute(Action::ProfileCreate{name:"Second".into()}).unwrap()["profiles"][1]["profileId"].as_u64().unwrap() as u32;
        profiles.execute(Action::ProfileSwitch{profile_id:second}).unwrap();
        assert_eq!(profiles.nuvio_list(1),Err("profile-changed"));
        assert_eq!(profiles.nuvio_list(second).unwrap()["plugins"],json!([]));
        assert_eq!(state.handle("fixture",second,NuvioAction::Remove{plugin_id:id},&store,&mut profiles),Err("nuvio-install-selection"));
        profiles.execute(Action::ProfileSwitch{profile_id:1}).unwrap();
        assert_eq!(state.handle("fixture",1,NuvioAction::Remove{plugin_id:id},&store,&mut profiles).unwrap().unwrap()["plugins"],json!([]));
        drop(store);
        let (_store,restored)=Store::open(&root.0).ok().unwrap();
        assert_eq!(restored.nuvio_list(1).unwrap()["plugins"],json!([]));
    }
    #[test]
    fn replacement_is_explicit_and_failed_commit_keeps_known_good_revision(){
        let root=Temp::new();
        let (store,mut profiles)=Store::open(&root.0).ok().unwrap();
        let mut state=Lifecycle::default();
        let original=install(&mut state,&store,&mut profiles,"1",CODE,None).unwrap();
        let id=original["plugins"][0]["pluginId"].as_u64().unwrap() as u32;
        assert_eq!(install(&mut state,&store,&mut profiles,"2",NEW,None),Err("nuvio-install-duplicate"));
        assert_eq!(install(&mut state,&store,&mut profiles,"2",NEW,Some(id+1)),Err("nuvio-install-replacement"));
        assert_eq!(profiles.nuvio_list(1).unwrap(),original);
        let path=root.snapshot();
        let cipher=fs::read(&path).unwrap();
        fs::remove_file(&path).unwrap();fs::create_dir(&path).unwrap();
        assert!(install(&mut state,&store,&mut profiles,"2",NEW,Some(id)).is_err());
        assert_eq!(profiles.nuvio_list(1).unwrap(),original);
        fs::remove_dir(&path).unwrap();fs::write(&path,&cipher).unwrap();
        let updated=install(&mut state,&store,&mut profiles,"2",NEW,Some(id)).unwrap();
        assert_eq!(updated["plugins"].as_array().unwrap().len(),1);
        assert_eq!(updated["plugins"][0]["version"],"2");
        assert_ne!(updated["plugins"][0]["pluginId"],id);
        assert_ne!(updated["plugins"][0]["sha256"],original["plugins"][0]["sha256"]);
        drop(store);
        let (_store,restored)=Store::open(&root.0).ok().unwrap();
        assert_eq!(restored.nuvio_list(1).unwrap(),updated);
    }
    #[test]
    fn cancelled_flight_cannot_stage_even_after_switching_back(){
        let mut state=Lifecycle::default();
        let id=state.next_id().unwrap();
        let (tx,rx)=mpsc::sync_channel(1);
        let flag=Arc::new(AtomicBool::new(false));
        state.flight=Some(Flight{profile_id:1,id,request:"fixture".into(),cancelled:flag.clone(),rx});
        let events=RefCell::new(Vec::<Value>::new());
        let emit=|event:Outbound|events.borrow_mut().push(serde_json::to_value(event).unwrap());
        state.tick(Some(2),&emit);
        assert!(flag.load(Ordering::Acquire));
        assert_eq!(state.available(),Err("busy"));
        assert!(tx.send(Ok(Stage::Revision(fixture_prepared(1,"1",CODE)))).is_ok());
        state.tick(Some(1),&emit);
        assert!(state.pending.is_none()&&state.flight.is_none());
        assert!(events.borrow()[0].to_string().contains("nuvio-install-cancelled"));
        let (id,_)=stage(&mut state,1,"1",CODE);
        state.tick(Some(2),&emit);
        state.tick(Some(1),&emit);
        assert!(state.take_stage(1,id,true).is_err());
    }
    #[test]
    fn only_exact_one_use_review_can_commit_and_tampered_snapshot_is_rejected(){
        let root=Temp::new();
        let (store,mut profiles)=Store::open(&root.0).ok().unwrap();
        let mut state=Lifecycle::default();
        let (id,digest)=stage(&mut state,1,"1",CODE);
        assert_eq!(state.handle("fixture",2,command(id,digest.clone(),None),&store,&mut profiles),Err("profile-changed"));
        assert_eq!(state.handle("fixture",1,command(id+1,digest.clone(),None),&store,&mut profiles),Err("expired-review"));
        assert!(state.handle("fixture",1,command(id,digest.clone(),None),&store,&mut profiles).is_ok());
        assert_eq!(state.handle("fixture",1,command(id,digest,None),&store,&mut profiles),Err("expired-review"));
        let saved:Value=serde_json::from_slice(&profiles.encode().unwrap()).unwrap();
        for (key,value) in [("source",json!("different bytes")),("sha256",json!("bad")),
            ("profile_id",json!(2)),("plugin_id",json!(1)),("enabled",json!(true)),
            ("supported_types",json!(["movie","movie"])),("origins",json!(["https://*.example.org"]))]{
            let mut changed=saved.clone();
            changed["profiles"][0]["nuvio_plugins"][0][key]=value;
            assert!(Profiles::decode(&serde_json::to_vec(&changed).unwrap()).is_err(),"{key}");
        }
        let mut duplicate=saved.clone();
        let row=duplicate["profiles"][0]["nuvio_plugins"][0].clone();
        duplicate["profiles"][0]["nuvio_plugins"].as_array_mut().unwrap().push(row);
        assert!(Profiles::decode(&serde_json::to_vec(&duplicate).unwrap()).is_err());
    }
}
