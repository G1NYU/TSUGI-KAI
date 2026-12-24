//! Bounded native provider fan-out. Completed providers become selectable
//! immediately; stale responses cannot create reviews for a new query.
use super::{Registry,VideoRoute,StreamQuery,MediaReview,Source,ItemResource,OptionSummary,Result,Declaration,json,Value,MAX_SOURCES,MAX_STREAM_ROUTES,REVIEW_TTL};
use std::{collections::{BTreeMap,BTreeSet,VecDeque},time::Instant};
#[cfg(any(windows,test))]
use std::{sync::atomic::{AtomicBool,Ordering},time::Duration};
#[derive(Clone)]
pub(super) struct Progress{
    pub(super) id:u32,
    pub(super) resource:ItemResource,
    order:Vec<u32>,
    queued:VecDeque<u32>,
    groups:BTreeMap<u32,Value>,
}
pub(super) struct Job{profile_id:u32,query_id:u32,resource:ItemResource,source:Source,routes:Vec<VideoRoute>}
pub(super) struct JobResult{pub(super) profile_id:u32,query_id:u32,source_id:u32,selected:usize,result:Result<Vec<OptionSummary>>}
impl Registry{
    pub(super) fn begin_item_options(&mut self,kind:&str,video:&str,alternatives:&[VideoRoute],subtitle_sources:Option<&[u32]>)->Result<Value>{
        if !super::super::type_valid(kind)||!super::super::id_valid(video)||alternatives.len()>8||
            subtitle_sources.is_some_and(|ids|ids.len()>MAX_SOURCES||ids.iter().copied().collect::<BTreeSet<_>>().len()!=ids.len())||
            alternatives.iter().any(|r|!super::super::type_valid(&r.media_type)||!super::super::id_valid(&r.video_id)){return Err("invalid-resource");}
        self.media_review=None;self.stream_reviews.clear();self.stream_query=None;self.progressive=None;
        self.sequence=self.sequence.checked_add(1).ok_or("source-limit")?;
        let id=self.sequence;
        let mut routes=vec![VideoRoute{media_type:kind.to_owned(),video_id:video.to_owned()}];
        for route in alternatives{if !routes.iter().any(|r|r.media_type==route.media_type&&r.video_id==route.video_id){routes.push(route.clone());}}
        let resource=if subtitle_sources.is_some(){ItemResource::Subtitles}else{ItemResource::Stream};
        let order=subtitle_sources.map_or_else(||self.sources.iter().filter(|source|
            source.enabled&&source.manifest.resources.iter().any(|entry|match entry{
                Declaration::Name(name)|Declaration::Detailed{name,..}=>name=="stream"
            })).map(|source|source.id).collect(), |ids|ids.to_vec());
        let mut progress=Progress{id,resource,order,queued:VecDeque::new(),groups:BTreeMap::new()};
        let mut compatible=BTreeMap::new();
        for &id in &progress.order{
            let selected:Vec<_>=self.sources.iter().find(|source|source.id==id&&source.enabled)
                .into_iter().flat_map(|source|routes.iter().filter(move |route|source.manifest.supports(resource,&route.media_type,&route.video_id)))
                .take(MAX_STREAM_ROUTES).cloned().collect();
            if selected.is_empty(){progress.groups.insert(id,json!({"sourceId":id,"reviewId":null,"options":[],"error":"unsupported-resource"}));}
            else{progress.queued.push_back(id);compatible.insert(id,selected);}
        }
        self.stream_query=Some(StreamQuery{media_type:kind.to_owned(),video_id:video.to_owned(),routes:compatible,created:Instant::now()});
        self.progressive=Some(progress);
        self.stream_snapshot(id)
    }
    pub(super) fn stream_snapshot(&self,id:u32)->Result<Value>{
        let p=self.progressive.as_ref().filter(|p|p.id==id).ok_or("expired-review")?;
        let q=self.stream_query.as_ref().filter(|q|q.created.elapsed()<REVIEW_TTL).ok_or("expired-review")?;
        let pending:Vec<_>=p.order.iter().filter(|id|!p.groups.contains_key(*id)).collect();
        let groups:Vec<_>=p.order.iter().filter_map(|id|p.groups.get(id)).collect();
        Ok(json!({"queryId":id,"mediaType":q.media_type,"videoId":q.video_id,"groups":groups,"pendingSourceIds":pending,"done":pending.is_empty()}))
    }
    #[cfg(any(windows,test))]
    pub(super) fn next_stream_job(&mut self,profile_id:u32)->Option<Job>{
        let progress=self.progressive.as_mut()?;
        let q=self.stream_query.as_ref()?;
        let id=progress.queued.pop_front()?;
        let source=self.sources.iter().find(|s|s.id==id&&s.enabled)?.clone();
        Some(Job{profile_id,query_id:progress.id,resource:progress.resource,source,routes:q.routes.get(&id)?.clone()})
    }
    #[cfg(any(windows,test))]
    pub(super) fn finish_stream_job(&mut self,job:JobResult){
        let Some(p)=self.progressive.as_mut().filter(|p|p.id==job.query_id&&!p.groups.contains_key(&job.source_id)&&p.order.contains(&job.source_id))else{return;};
        let Some(q)=self.stream_query.as_mut().filter(|q|q.created.elapsed()<REVIEW_TTL)else{return;};
        if !self.sources.iter().any(|s|s.id==job.source_id&&s.enabled){return;}
        let Some(routes)=q.routes.get_mut(&job.source_id)else{return;};
        Self::prefer_stream_route(routes,job.selected);
        let group=match job.result{
            Ok(rows)=>if let Some(id)=self.sequence.checked_add(1){
                self.sequence=id;
                let group=json!({"sourceId":job.source_id,"reviewId":id,"options":rows,"error":null});
                self.stream_reviews.push(MediaReview{id,source_id:job.source_id,media_type:q.media_type.clone(),video_id:q.video_id.clone(),subtitles:p.resource==ItemResource::Subtitles,rows,created:Instant::now()});
                group
            }else{json!({"sourceId":job.source_id,"reviewId":null,"options":[],"error":"source-limit"})},
            Err(error)=>json!({"sourceId":job.source_id,"reviewId":null,"options":[],"error":error}),
        };
        p.groups.insert(job.source_id,group);
    }
}
// Keep ordinary per-query fan-out at twelve. Four extra slots let a new
// query start while blocking HTTPS calls from cancelled queries finish.
// Never detach unbounded workers or retry a cancelled alternate identity.
#[cfg(any(windows,test))]
const MAX_CURRENT_JOBS:usize=12;
#[cfg(any(windows,test))]
const MAX_TOTAL_JOBS:usize=16;
#[cfg(any(windows,test))]
fn stream_capacity(running:usize,current:usize)->usize{
    MAX_CURRENT_JOBS.saturating_sub(current).min(MAX_TOTAL_JOBS.saturating_sub(running))
}
#[cfg(any(windows,test))]
fn resolve_job_routes(job:&Job,cancelled:&AtomicBool,fetcher:&impl Fn(&Source,&str,&str,Duration)->Result<Vec<OptionSummary>>)->(usize,Result<Vec<OptionSummary>>){
    Registry::resolve_stream_routes(&job.source,&job.routes,&|source,kind,video,timeout|{
        if cancelled.load(Ordering::Relaxed){return Err("expired-review");}
        fetcher(source,kind,video,timeout)
    })
}
#[cfg(windows)]
struct Flight{
    profile_id:u32,
    query_id:u32,
    source_id:u32,
    cancelled:std::sync::Arc<AtomicBool>,
    rx:std::sync::mpsc::Receiver<JobResult>,
}
#[cfg(windows)]
#[derive(Default)]
pub(super) struct Pool{running:Vec<Flight>}
#[cfg(windows)]
impl Pool{
    pub(super) fn tick(&mut self,profiles:&mut super::profiles::Profiles){
        use std::{sync::{mpsc,Arc},thread};
        let active=profiles.active_stream_query();
        // Blocking HTTP calls cannot be interrupted safely. Keep counting
        // them against the global bound, but disallow another route lookup.
        for flight in &self.running{
            if active!=Some((flight.profile_id,flight.query_id)){
                flight.cancelled.store(true,Ordering::Relaxed);
            }
        }
        let mut i=0;
        while i<self.running.len(){
            let flight=&self.running[i];
            match flight.rx.try_recv(){
                Ok(result)=>{profiles.finish_stream_job(result);self.running.swap_remove(i);}
                Err(mpsc::TryRecvError::Disconnected)=>{profiles.finish_stream_job(JobResult{profile_id:flight.profile_id,query_id:flight.query_id,source_id:flight.source_id,selected:0,result:Err("request")});self.running.swap_remove(i);}
                Err(mpsc::TryRecvError::Empty)=>i+=1,
            }
        }
        let Some(active)=active else{return;};
        let mut current=self.running.iter().filter(|flight|(flight.profile_id,flight.query_id)==active).count();
        while stream_capacity(self.running.len(),current)>0{
            let Some(job)=profiles.next_stream_job()else{break;};
            let (profile_id,query_id,source_id)=(job.profile_id,job.query_id,job.source.id);
            let cancelled=Arc::new(AtomicBool::new(false));
            let worker_cancelled=cancelled.clone();
            let (tx,rx)=mpsc::sync_channel(1);
            let spawned=thread::Builder::new().name("addon-stream".into()).spawn(move||{
                let (selected,result)=resolve_job_routes(&job,&worker_cancelled,&|source,kind,video,timeout|source.endpoint.item_options_with_timeout(&source.manifest,job.resource,kind,video,timeout));
                let _=tx.send(JobResult{profile_id,query_id,source_id,selected,result});
            });
            if spawned.is_ok(){self.running.push(Flight{profile_id,query_id,source_id,cancelled,rx});current+=1;}
            else{profiles.finish_stream_job(JobResult{profile_id,query_id,source_id,selected:0,result:Err("request")});}
        }
    }
}
#[cfg(test)]
mod tests{
    use super::*;
    use super::super::{Endpoint,Manifest,Action};
    fn source(id:u32)->Source{
        Source{id,endpoint:Endpoint::parse("https://example.com/manifest.json").unwrap(),manifest:Manifest::parse(br#"{"id":"test","name":"Test","version":"1.0.0","types":["movie"],"resources":["stream"]}"#).unwrap(),enabled:true}
    }
    #[test]
    fn superseded_queries_have_bounded_headroom(){
        assert_eq!(stream_capacity(0,0),12);
        assert_eq!(stream_capacity(12,12),0);
        // Previously all twelve stale jobs occupied the only slots.
        assert_eq!(stream_capacity(12,0),4);
        assert_eq!(stream_capacity(16,4),0);
        assert_eq!(stream_capacity(11,10),2);
        assert_eq!(stream_capacity(4,4),8);
        for total in 0..=MAX_TOTAL_JOBS{
            for current in 0..=total.min(MAX_CURRENT_JOBS){
                let available=stream_capacity(total,current);
                assert!(total+available<=MAX_TOTAL_JOBS);
                assert!(current+available<=MAX_CURRENT_JOBS);
            }
        }
    }
    #[test]
    fn cancelled_job_does_not_fetch_another_alias(){
        use std::cell::Cell;
        let mut registry=Registry::default();
        registry.sequence=10;registry.sources=vec![source(1)];
        let alternate=VideoRoute{media_type:"movie".into(),video_id:"tmdb:42".into()};
        registry.begin_item_options("movie","tt42",&[alternate],None).unwrap();
        let job=registry.next_stream_job(1).unwrap();
        assert_eq!(job.routes.len(),2);
        let cancelled=AtomicBool::new(false);
        let calls=Cell::new(0);
        let (_,result)=resolve_job_routes(&job,&cancelled,&|_,_,_,_|{
            calls.set(calls.get()+1);
            cancelled.store(true,Ordering::Relaxed);
            Ok(vec![])
        });
        assert!(matches!(result,Err("expired-review")));
        assert_eq!(calls.get(),1);
        let (_,result)=resolve_job_routes(&job,&cancelled,&|_,_,_,_|{
            calls.set(calls.get()+1);Ok(vec![])
        });
        assert!(matches!(result,Err("expired-review")));
        assert_eq!(calls.get(),1);
    }
    #[test]
    fn fast_subtitle_can_be_applied_before_slow_provider(){
        let mut r=Registry::default();
        r.sequence=10;
        let manifest=Manifest::parse(br#"{"id":"sub","name":"Subtitles","version":"1.0.0","types":["movie"],"resources":["subtitles"]}"#).unwrap();
        r.sources=vec![source(1),source(2),source(3)];
        r.sources[0].manifest=manifest.clone();
        r.sources[1].manifest=manifest;
        assert!(r.begin_item_options("movie","tt123",&[],Some(&[2,2])).is_err());
        let first=r.begin_item_options("movie","tt123",&[],Some(&[2,1,3])).unwrap();
        assert_eq!(first["pendingSourceIds"],json!([2,1]));
        assert_eq!(first["groups"][0]["error"],"unsupported-resource");
        let query_id=first["queryId"].as_u64().unwrap() as u32;
        let slow=r.next_stream_job(1).unwrap();
        let fast=r.next_stream_job(1).unwrap();
        assert_eq!(slow.source.id,2);
        assert!(fast.resource==ItemResource::Subtitles);
        let rows=vec![OptionSummary{name:"English subtitles".into(),detail:None,supported:true,reason:"direct-https",
            url:Some("https://example.com/captions.srt".into()),language:Some("eng".into())}];
        r.finish_stream_job(JobResult{profile_id:1,query_id,source_id:fast.source.id,selected:0,result:Ok(rows)});
        let partial=r.stream_snapshot(query_id).unwrap();
        assert_eq!(partial["pendingSourceIds"],json!([2]));
        assert_eq!(partial["groups"][0]["sourceId"],1);
        assert!(!partial.to_string().contains("https://example.com/captions.srt"));
        let review=partial["groups"][0]["reviewId"].as_u64().unwrap() as u32;
        let grant=r.execute(Action::PrepareMedia{review_id:review,option_index:0,start_ms:0}).unwrap();
        assert_eq!(grant["subtitles"],true);
        r.finish_stream_job(JobResult{profile_id:1,query_id,source_id:slow.source.id,selected:0,result:Ok(vec![])});
        assert!(r.stream_snapshot(query_id).is_err());
        assert!(r.stream_reviews.is_empty());
    }
    #[test]
    fn fast_result_is_selectable_before_slow_provider_and_stale_completion_is_ignored(){
        let mut r=Registry::default();r.sequence=10;r.sources=vec![source(1),source(2)];
        let first=r.begin_item_options("movie","tt123",&[],None).unwrap();
        let id=first["queryId"].as_u64().unwrap() as u32;
        let slow=r.next_stream_job(1).unwrap();let fast=r.next_stream_job(1).unwrap();
        assert_eq!(fast.source.id,2);
        let rows=vec![OptionSummary{name:"1080p".into(),detail:None,supported:true,reason:"direct-https",url:Some("https://example.com/video.mp4".into()),language:None}];
        r.finish_stream_job(JobResult{profile_id:1,query_id:id,source_id:fast.source.id,selected:0,result:Ok(rows)});
        let partial=r.stream_snapshot(id).unwrap();
        assert_eq!(partial["done"],false);assert_eq!(partial["pendingSourceIds"],json!([1]));
        let review=partial["groups"][0]["reviewId"].as_u64().unwrap() as u32;
        assert!(r.execute(Action::PrepareMedia{review_id:review,option_index:0,start_ms:0}).is_ok());
        r.finish_stream_job(JobResult{profile_id:1,query_id:id,source_id:slow.source.id,selected:0,result:Ok(vec![])});
        assert!(r.stream_snapshot(id).is_err());assert!(r.stream_reviews.is_empty());
    }
}
