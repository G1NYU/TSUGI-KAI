//! Durable, single-flight SIMKL history delivery, owned by the native actor.
//! Network requests never run on the playback thread or change media grants.
use super::{Action,profiles::Profiles,simkl::{Delivery,DeliveryResult},store::Store};
use std::{sync::mpsc,thread,time::{Duration,Instant}};
const PACE:Duration=Duration::from_secs(3);
const DISK_RETRY:Duration=Duration::from_secs(5);

struct Flight{
    profile_id:u32,delivery:Delivery,rx:mpsc::Receiver<DeliveryResult>,
    thread:Option<thread::JoinHandle<()>>,result:Option<DeliveryResult>,
}
impl Drop for Flight{
    fn drop(&mut self){
        self.delivery.cancel_before_write();
        if let Some(handle)=self.thread.take(){let _=handle.join();}
    }
}
pub(super) struct AutoSync{flight:Option<Flight>,next_at:Instant}
impl AutoSync{
    pub(super) fn new()->Self{Self{flight:None,next_at:Instant::now()}}
    pub(super) fn permit(&self,action:&Action)->bool{
        let Some(flight)=&self.flight else{return true;};
        match action{
            Action::ProfileSwitch{profile_id} if *profile_id!=flight.profile_id=>{
                flight.delivery.cancel_before_write();true
            }
            Action::ProfileRemove{profile_id,..} if *profile_id==flight.profile_id=>flight.delivery.cancel_before_write(),
            Action::ProfileRequest{profile_id,action} if *profile_id==flight.profile_id=>{
                // Account mutations and explicit provider I/O must not race
                // a completion. Lookup-only flights can safely be cancelled.
                let sensitive=matches!(action.as_ref(),Action::SimklAutoEnable{..}|Action::SimklAutoClearReview|
                    Action::SimklDisconnect|Action::SimklPinStart{..}|Action::SimklPinPoll|
                    Action::SimklCompletion{..}|Action::SimklListSet{..}|Action::SimklLibraryReview);
                !sensitive||flight.delivery.cancel_before_write()
            }
            _=>true,
        }
    }
    pub(super) fn tick(&mut self,store:&Store,profiles:&mut Profiles){
        if let Some(flight)=&mut self.flight{
            if flight.result.is_none(){
                match flight.rx.try_recv(){
                    Ok(result)=>flight.result=Some(result),
                    Err(mpsc::TryRecvError::Empty)=>return,
                    Err(mpsc::TryRecvError::Disconnected)=>flight.result=Some(flight.delivery.interrupted()),
                }
            }
            if Instant::now()<self.next_at{return;}
            let mut next=profiles.clone();
            if next.finish_simkl(flight.profile_id,&flight.delivery,flight.result.as_ref().unwrap()){
                if store.save(&next).is_err(){
                    // Persist the receipt only; never issue a second POST.
                    self.next_at=Instant::now()+DISK_RETRY;return;
                }
                *profiles=next;
            }
            self.flight=None;self.next_at=Instant::now()+PACE;return;
        }
        if Instant::now()<self.next_at{return;}
        self.next_at=Instant::now()+PACE;
        if !profiles.simkl_ready(){return;}
        let mut next=profiles.clone();
        let Some((profile_id,delivery))=next.claim_simkl()else{return;};
        // Claim and flush before any request. A crash after this point
        // becomes review-needed on restore rather than an automatic replay.
        if store.save(&next).is_err(){self.next_at=Instant::now()+DISK_RETRY;return;}
        *profiles=next;
        let (tx,rx)=mpsc::sync_channel(1);
        let task=delivery.clone();
        let spawned=thread::Builder::new().name("tsugi-simkl-delivery".into()).spawn(move||{let _=tx.send(task.run());});
        self.flight=Some(match spawned{
            Ok(handle)=>Flight{profile_id,delivery,rx,thread:Some(handle),result:None},
            Err(_)=>Flight{profile_id,delivery,rx,thread:None,result:Some(DeliveryResult::Cancelled)},
        });
    }
}

#[cfg(test)]
mod tests{
    use super::*;
    use serde_json::json;
    use std::{fs,path::PathBuf};
    struct Temp(PathBuf);
    impl Temp{
        fn new()->Self{
            let mut bytes=[0u8;16];getrandom::fill(&mut bytes).unwrap();
            let id:String=bytes.iter().map(|b|format!("{b:02x}")).collect();
            let path=std::env::temp_dir().join(format!("tsugi-simkl-delivery-fixture-{id}"));
            fs::create_dir(&path).unwrap();Self(path)
        }
    }
    impl Drop for Temp{fn drop(&mut self){let _=fs::remove_dir_all(&self.0);}}
    fn profiles()->Profiles{
        let snapshot=json!({"version":1,"active":1,"sequence":2,"profiles":[
            {"id":1,"name":"Default","sources":[],"simkl":{"client_id":"synthetic-client-id","token":"synthetic-token-only","account_id":42,"name":"Fixture"}},
            {"id":2,"name":"Second","sources":[]}
        ]});
        Profiles::decode(&serde_json::to_vec(&snapshot).unwrap()).unwrap()
    }
    fn scoped(profile_id:u32,action:Action)->Action{Action::ProfileRequest{profile_id,action:Box::new(action)}}
    #[test]
    fn native_playback_claim_persists_before_io_and_survives_profile_switch(){
        let root=Temp::new();let(store,_)=Store::open(&root.0).unwrap();
        let mut profiles=profiles();
        profiles.execute(scoped(1,Action::SimklAutoEnable{enabled:true})).unwrap();
        let progress=super::super::WatchProgress{media_type:"movie".into(),item_id:"tt123".into(),video_id:"tt123".into(),title:"Fixture".into(),episode_title:None,position_ms:10,duration_ms:10,completed:true};
        let action=||scoped(1,Action::WatchRecord{progress:progress.clone(),viewing_id:Some("00000000-0000-4000-8000-000000000001".into()),refract_hint:None});
        profiles.execute(action()).unwrap();profiles.execute(action()).unwrap();
        assert_eq!(profiles.execute(scoped(1,Action::SimklStatus)).unwrap()["autoPending"],1);
        let(profile_id,delivery)=profiles.claim_simkl().unwrap();
        store.save(&profiles).unwrap();
        let (_tx,rx)=mpsc::sync_channel(1);
        let mut sync=AutoSync{flight:Some(Flight{profile_id,delivery,rx,thread:None,result:Some(DeliveryResult::Acknowledged)}),next_at:Instant::now()};
        profiles.execute(Action::ProfileSwitch{profile_id:2}).unwrap();
        store.save(&profiles).unwrap();
        sync.tick(&store,&mut profiles);
        assert!(sync.flight.is_none());
        assert_eq!(profiles.execute(scoped(2,Action::SimklStatus)).unwrap()["autoPending"],0);
        profiles.execute(Action::ProfileSwitch{profile_id:1}).unwrap();
        assert_eq!(profiles.execute(scoped(1,Action::SimklStatus)).unwrap()["autoAcknowledged"],1);
        assert!(!profiles.simkl_ready());
        store.save(&profiles).unwrap();drop(store);
        let(_store,mut restored)=Store::open(&root.0).unwrap();
        assert_eq!(restored.execute(scoped(1,Action::SimklStatus)).unwrap()["autoAcknowledged"],1);
    }
}
