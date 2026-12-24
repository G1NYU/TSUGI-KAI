//! Reviewed SIMKL library cache, not local playback history.
use super::{Failure,Result,Value,json,list_identity,valid_list_status,numeric_id};
use super::super::history::utc_millis;
use serde::{Deserialize,Serialize};
use std::collections::{BTreeMap,BTreeSet};

const BUCKETS:[&str;3]=["shows","movies","anime"];
const DOMAINS:[&str;3]=["tv_shows","movies","anime"];
const FULL:&str="extended=full&episode_watched_at=yes&include_all_episodes=original";
const MAX_ROWS:usize=2000;
const MAX_EPISODES:usize=20000;
const MAX_SNAPSHOT:usize=1536*1024;
const MAX_ID:u64=9007199254740991;

fn timestamp(value:&Value)->Result<Option<String>>{
    if value.is_null(){return Ok(None);}
    let raw=value.as_str().filter(|v|v.ends_with('Z')&&utc_millis(v).is_some()).ok_or("simkl-response")?;
    Ok(Some(raw.to_owned()))
}
fn time_valid(value:&Option<String>)->bool{value.as_ref().is_none_or(|v|v.ends_with('Z')&&utc_millis(v).is_some())}
fn positive_id(value:&Value)->Option<u64>{
    let id=value.as_u64().or_else(||value.as_str().filter(|s|!s.starts_with('0')&&!s.is_empty()&&s.bytes().all(|b|b.is_ascii_digit())).and_then(|s|s.parse().ok()))?;
    (id>0&&id<=MAX_ID).then_some(id)
}
fn title_valid(value:&str)->bool{!value.trim().is_empty()&&value.len()<=512&&!value.chars().any(char::is_control)&&!value.contains("://")}
#[derive(Clone,Debug,Serialize,Deserialize,PartialEq,Eq)]
#[serde(deny_unknown_fields)]
struct Activities{all:Option<String>,removed:[Option<String>;3]}
impl Activities{
    fn parse(value:&Value)->Result<Self>{
        let all=timestamp(value.get("all").ok_or("simkl-response")?)?;
        let mut removed=[None,None,None];
        for (i,key) in DOMAINS.iter().enumerate(){removed[i]=timestamp(value.get(*key).and_then(|v|v.get("removed_from_list")).ok_or("simkl-response")?)?;}
        Ok(Self{all,removed})
    }
    fn valid(&self)->bool{time_valid(&self.all)&&self.removed.iter().all(time_valid)}
}
#[derive(Clone,Debug,Serialize,Deserialize,PartialEq,Eq)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct Episode{season:u32,episode:u32,watched_at:Option<String>}
#[derive(Clone,Debug,Serialize,Deserialize,PartialEq,Eq)]
#[serde(deny_unknown_fields)]
struct Row{bucket:String,simkl_id:u64,media_type:String,name:String,aliases:Vec<String>,status:String,watched_count:u32,episodes:Vec<Episode>}
fn bucket_for(media:&str)->Option<&'static str>{
    match media{"movie"=>Some("movies"),"series"=>Some("shows"),"anime"|"anime.movie"|"anime.series"=>Some("anime"),_=>None}
}
impl Row{
    fn valid(&self)->bool{
        bucket_for(&self.media_type)==Some(self.bucket.as_str())&&
        self.simkl_id>0&&self.simkl_id<=MAX_ID&&title_valid(&self.name)&&
        valid_list_status(if self.bucket=="movies"{"movies"}else{"shows"},&self.status)&&
        self.aliases.len()<=4&&self.aliases.iter().all(|id|list_identity(&self.media_type,id).is_ok())&&
        self.aliases.iter().collect::<BTreeSet<_>>().len()==self.aliases.len()&&
        self.episodes.len()<=MAX_EPISODES&&(self.bucket!="movies"||self.episodes.is_empty())&&
        self.episodes.iter().all(|ep|ep.episode>0&&time_valid(&ep.watched_at))&&
        self.episodes.iter().map(|ep|(ep.season,ep.episode)).collect::<BTreeSet<_>>().len()==self.episodes.len()
    }
    fn key(&self)->(String,u64){(self.bucket.clone(),self.simkl_id)}
    fn summary(&self)->Value{
        json!({"simklId":self.simkl_id,"mediaType":self.media_type,"name":self.name,
            "itemId":self.aliases.first(),"status":self.status,"watchedEpisodes":self.watched_count,
            "recordedEpisodes":self.episodes.len()})
    }
}
#[derive(Clone,Debug,Serialize,Deserialize,PartialEq,Eq)]
#[serde(deny_unknown_fields)]
pub(super) struct Snapshot{activity:Activities,rows:Vec<Row>}
impl Snapshot{
    pub(super) fn valid(&self)->bool{
        self.activity.valid()&&self.rows.len()<=MAX_ROWS&&
        self.rows.iter().map(|row|row.episodes.len()).sum::<usize>()<=MAX_EPISODES&&
        self.rows.iter().all(Row::valid)&&
        self.rows.iter().map(Row::key).collect::<BTreeSet<_>>().len()==self.rows.len()&&
        serde_json::to_vec(self).is_ok_and(|bytes|bytes.len()<=MAX_SNAPSHOT)
    }
    pub(super) fn summary(&self)->Value{
        let mut aliases:BTreeMap<(&str,&str),usize>=BTreeMap::new();
        for row in &self.rows{
            for alias in &row.aliases{*aliases.entry((row.bucket.as_str(),alias.as_str())).or_default()+=1;}
        }
        let rows=self.rows.iter().map(|row|{
            let mut summary=row.summary();
            let id=row.aliases.iter().find(|alias|aliases.get(&(row.bucket.as_str(),alias.as_str()))==Some(&1));
            summary["itemId"]=json!(id);
            summary
        }).collect::<Vec<_>>();
        json!({"ready":true,"rows":rows})
    }
    pub(super) fn changes(&self,previous:Option<&Self>)->(usize,usize){
        let before:BTreeMap<_,_>=previous.into_iter().flat_map(|s|s.rows.iter()).map(|r|(r.key(),r)).collect();
        let now:BTreeMap<_,_>=self.rows.iter().map(|r|(r.key(),r)).collect();
        let changed=now.iter().filter(|entry|before.get(entry.0)!=Some(entry.1)).count();
        let removed=before.keys().filter(|key|!now.contains_key(*key)).count();
        (changed,removed)
    }
    pub(super) fn title(&self,media:&str,id:&str)->Value{
        let Some(bucket)=bucket_for(media)else{return Value::Null;};
        let mut matched=self.rows.iter().filter(|r|r.bucket==bucket&&r.aliases.iter().any(|alias|alias==id));
        let Some(row)=matched.next()else{return Value::Null;};
        if matched.next().is_some(){return Value::Null;}
        // Anime's absolute numbering cannot be projected as TV season routes.
        json!({"status":row.status,"watchedEpisodes":row.watched_count,
            "episodes":if bucket=="shows"{row.episodes.clone()}else{Vec::new()}})
    }
}
pub(super) fn empty()->Value{json!({"ready":false,"rows":[]})}
fn rows_for<'a>(data:&'a Value,bucket:&str,only:bool)->Result<&'a [Value]>{
    let object=data.as_object().ok_or("simkl-response")?;
    if object.keys().any(|key|!BUCKETS.contains(&key.as_str())||(only&&key.as_str()!=bucket)){return Err("simkl-response");}
    match object.get(bucket){None=>Ok(&[]),Some(value)=>value.as_array().map(Vec::as_slice).ok_or("simkl-response")}
}
fn parse_row(bucket:&str,value:&Value)->Result<Row>{
    let (meta,media)=match bucket{
        "movies"=>(&value["movie"],"movie"),"shows"=>(&value["show"],"series"),
        "anime"=>(&value["show"],if value["anime_type"]=="movie"{"anime.movie"}else{"anime"}),
        _=>return Err("simkl-response"),
    };
    let ids=meta["ids"].as_object().ok_or("simkl-response")?;
    let simkl_id=positive_id(ids.get("simkl").ok_or("simkl-response")?).ok_or("simkl-response")?;
    let name=meta["title"].as_str().filter(|s|title_valid(s)).ok_or("simkl-response")?.to_owned();
    let status=value["status"].as_str().filter(|s|valid_list_status(if bucket=="movies"{"movies"}else{"shows"},s)).ok_or("simkl-response")?.to_owned();
    let watched_count=u32::try_from(value["watched_episodes_count"].as_u64().ok_or("simkl-response")?).map_err(|_|"simkl-response")?;
    let mut aliases=Vec::new();
    if bucket=="anime"{
        for key in ["mal","kitsu","anilist","anidb"]{
            if let Some(id)=ids.get(key).and_then(positive_id).filter(|n|numeric_id(&n.to_string())){aliases.push(format!("{key}:{id}"));}
        }
    }else{
        if let Some(id)=ids.get("imdb").and_then(Value::as_str).filter(|id|list_identity(media,id).is_ok()){aliases.push(id.to_owned());}
        if let Some(id)=ids.get("tmdb").and_then(positive_id).filter(|n|numeric_id(&n.to_string())){
            aliases.push(format!("tmdb:{}:{id}",if bucket=="movies"{"movie"}else{"tv"}));
        }
    }
    let mut episodes=Vec::new();
    if let Some(raw)=value.get("seasons").filter(|v|!v.is_null()){
        for season in raw.as_array().ok_or("simkl-response")?{
            if bucket=="movies"{return Err("simkl-response");}
            let number=u32::try_from(season["number"].as_u64().ok_or("simkl-response")?).map_err(|_|"simkl-response")?;
            for ep in season["episodes"].as_array().ok_or("simkl-response")?{
                let episode=u32::try_from(ep["number"].as_u64().ok_or("simkl-response")?).map_err(|_|"simkl-response")?;
                if episodes.len()>=MAX_EPISODES{return Err("simkl-library-limit");}
                episodes.push(Episode{season:number,episode,watched_at:timestamp(&ep["watched_at"])?});
            }
        }
    }
    episodes.sort_by_key(|e|(e.season,e.episode));
    let row=Row{bucket:bucket.into(),simkl_id,media_type:media.into(),name,aliases,status,watched_count,episodes};
    if !row.valid(){return Err("simkl-response");}
    Ok(row)
}
fn ingest(data:&Value,bucket:&str,only:bool,rows:&mut BTreeMap<(String,u64),Row>)->Result<()>{
    let mut seen=BTreeSet::new();
    for raw in rows_for(data,bucket,only)?{
        let row=parse_row(bucket,raw)?;
        let key=row.key();
        if !seen.insert(key.clone()){return Err("simkl-response");}
        rows.insert(key,row);
        if rows.len()>MAX_ROWS{return Err("simkl-library-limit");}
    }
    Ok(())
}
fn ids_only(data:&Value,bucket:&str)->Result<BTreeSet<u64>>{
    let mut ids=BTreeSet::new();
    let meta=if bucket=="movies"{"movie"}else{"show"};
    for raw in rows_for(data,bucket,true)?{
        let flat=positive_id(&raw["ids"]["simkl"]);
        let nested=positive_id(&raw[meta]["ids"]["simkl"]);
        if flat.is_some()&&nested.is_some()&&flat!=nested{return Err("simkl-response");}
        let id=flat.or(nested).ok_or("simkl-response")?;
        if !ids.insert(id)||ids.len()>MAX_ROWS{return Err("simkl-library-limit");}
    }
    Ok(ids)
}
// Capture the provider cursor before pulling data, so changes during a
// reviewed import remain eligible for the next incremental fetch.
pub(super) fn refresh(old:Option<&Snapshot>,mut get:impl FnMut(&str)->std::result::Result<Value,Failure>)->std::result::Result<Option<Snapshot>,Failure>{
    let activity=Activities::parse(&get("sync/activities")?).map_err(Failure::new)?;
    if old.is_some_and(|s|s.activity==activity){return Ok(None);}
    let previous_cursor=old.and_then(|s|s.activity.all.as_deref());
    let mut rows:BTreeMap<(String,u64),Row>=BTreeMap::new();
    if let (Some(previous),Some(cursor))=(old,previous_cursor){
        let old_time=utc_millis(cursor).ok_or_else(||Failure::new("simkl-response"))?;
        let next_time=activity.all.as_deref().and_then(utc_millis).ok_or_else(||Failure::new("simkl-response"))?;
        if next_time<old_time{return Err(Failure::new("simkl-response"));}
        for row in &previous.rows{rows.insert(row.key(),row.clone());}
        let encoded:String=url::form_urlencoded::byte_serialize(cursor.as_bytes()).collect();
        let delta=get(&format!("sync/all-items?date_from={encoded}&{FULL}"))?;
        for (i,bucket) in BUCKETS.iter().enumerate(){
            ingest(&delta,bucket,false,&mut rows).map_err(Failure::new)?;
            if previous.activity.removed[i]!=activity.removed[i]{
                let current=get(&format!("sync/all-items/{bucket}?extended=simkl_ids_only"))?;
                let present=ids_only(&current,bucket).map_err(Failure::new)?;
                rows.retain(|(kind,id),_|kind.as_str()!=*bucket||present.contains(id));
            }
        }
    }else{
        for bucket in BUCKETS{
            let data=get(&format!("sync/all-items/{bucket}?{FULL}"))?;
            ingest(&data,bucket,true,&mut rows).map_err(Failure::new)?;
        }
    }
    let snapshot=Snapshot{activity,rows:rows.into_values().collect()};
    if !snapshot.valid(){return Err(Failure::new("simkl-library-limit"));}
    Ok(Some(snapshot))
}
#[cfg(test)]
mod tests{
    use super::*;
    fn activity(all:&str,removed:Option<&str>)->Value{
        json!({"all":all,"tv_shows":{"removed_from_list":removed},"movies":{"removed_from_list":null},"anime":{"removed_from_list":null}})
    }
    fn show(id:u64,imdb:&str,status:&str)->Value{
        json!({"show":{"title":"Fixture TV","ids":{"simkl":id,"imdb":imdb,"tmdb":"21"}},"status":status,"watched_episodes_count":2,
            "seasons":[{"number":1,"episodes":[{"number":2,"watched_at":"2026-01-02T03:04:05Z"}]}]})
    }
    #[test]
    fn baseline_delta_removal_and_noop_preserve_explicit_episode_identity(){
        let a="2026-01-02T03:04:05Z";let b="2026-01-03T03:04:05Z";
        let initial=refresh(None,|path|{
            Ok(match path{
                "sync/activities"=>activity(a,None),
                p if p.starts_with("sync/all-items/shows?")=>json!({"shows":[show(1,"tt123","watching"),show(2,"tt456","completed")]}),
                p if p.starts_with("sync/all-items/movies?")=>json!({"movies":[{"movie":{"title":"Movie","ids":{"simkl":3,"imdb":"tt789"}},"status":"completed","watched_episodes_count":0}]}),
                p if p.starts_with("sync/all-items/anime?")=>json!({"anime":[{"show":{"title":"Anime","ids":{"simkl":4,"mal":"52"}},"anime_type":"tv","status":"completed","watched_episodes_count":1,"seasons":[{"number":1,"episodes":[{"number":1,"watched_at":a}]}]}]}),
                _=>panic!("unexpected endpoint"),
            })
        }).unwrap().unwrap();
        assert_eq!(initial.summary()["rows"].as_array().unwrap().len(),4);
        assert_eq!(initial.title("series","tt123")["episodes"][0]["episode"],2);
        assert_eq!(initial.title("series","tt123")["watchedEpisodes"],2);
        assert_eq!(initial.title("series","tmdb:tv:21"),Value::Null);
        assert_eq!(initial.title("anime","mal:52")["episodes"],json!([]));
        assert_eq!(initial.title("movie","tt123"),Value::Null);
        let mut calls=Vec::new();
        assert!(refresh(Some(&initial),|p|{calls.push(p.to_owned());Ok(activity(a,None))}).unwrap().is_none());
        assert_eq!(calls,vec!["sync/activities"]);
        let changed=refresh(Some(&initial),|path|{
            Ok(if path=="sync/activities"{activity(b,Some(b))}
            else if path.contains("date_from="){assert!(path.contains("include_all_episodes=original"));json!({"shows":[show(1,"tt123","hold")]})}
            else if path=="sync/all-items/shows?extended=simkl_ids_only"{json!({"shows":[{"show":{"ids":{"simkl":1}}}]})}
            else{panic!("unexpected full request")})
        }).unwrap().unwrap();
        assert_eq!(changed.changes(Some(&initial)),(1,1));
        assert_eq!(changed.title("series","tt123")["status"],"hold");
        assert_eq!(changed.title("series","tt456"),Value::Null);
        assert_eq!(changed.title("movie","tt789")["status"],"completed");
        let restored:Snapshot=serde_json::from_value(serde_json::to_value(&changed).unwrap()).unwrap();
        assert!(restored.valid());assert_eq!(restored,changed);
        assert!(ids_only(&json!({"error":"bad"}),"shows").is_err());
    }
    #[test]
    fn malformed_delta_does_not_replace_baseline(){
        let baseline=Snapshot{activity:Activities{all:Some("2026-01-02T03:04:05Z".into()),removed:[None,None,None]},rows:Vec::new()};
        let result=refresh(Some(&baseline),|path|Ok(if path=="sync/activities"{activity("2026-01-03T03:04:05Z",None)}else{json!({"shows":[{"show":{"ids":{}}}]})}));
        assert!(result.is_err());assert!(baseline.valid());
    }
}
