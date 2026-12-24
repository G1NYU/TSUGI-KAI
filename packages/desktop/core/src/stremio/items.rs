//! Bounded item responses from installed HTTP addons. Exact video identities
//! are retained. Signed media URLs are inspected natively and never included
//! in display responses. The registry keeps exact reviewed playable options in memory.
use super::{Endpoint, Manifest, ItemResource, Result, fetch, fetch_with_timeout, id_valid, type_valid, text_valid, public_poster, title_identities, MAX_URL};
use serde::Serialize;
use serde_json::Value;
use std::{collections::BTreeSet,time::Duration};
use url::{Host, Url};

const ITEM_LIMIT: usize = 4 * 1024 * 1024;
const MAX_VIDEOS: usize = 2048;
const MAX_OPTIONS: usize = 256;

#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub(super) struct Video {
    pub id: String,
    pub name: String,
    pub season: Option<u32>,
    pub episode: Option<u32>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub imdb_season: Option<u32>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub imdb_episode: Option<u32>,
    pub thumbnail: Option<String>,
    pub description: Option<String>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub released: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub(super) struct Metadata {
    pub id: String,
    pub media_type: String,
    pub name: String,
    pub description: Option<String>,
    pub videos: Vec<Video>,
    pub poster: Option<String>,
    pub background: Option<String>,
    pub release_info: Option<String>,
    pub imdb_rating: Option<f64>,
    pub runtime: Option<String>,
    pub genres: Vec<String>,
    pub cast: Vec<String>,
    pub directors: Vec<String>,
    pub identities: Vec<String>,
}
#[derive(Clone, Serialize)]
#[serde(rename_all="camelCase")]
pub(super) struct OptionSummary {
    pub name: String,
    pub detail: Option<String>,
    pub supported: bool,
    pub reason: &'static str,
    pub language: Option<String>,
    #[serde(skip)]
    pub url: Option<String>,
}

pub(super) fn display(value: Option<&Value>, max: usize) -> Option<String> {
    let raw = value?.as_str()?;
    if raw.len() > max * 4 { return None; }
    let joined = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if !text_valid(&joined,max) || joined.contains("://") ||
        joined.to_ascii_lowercase().contains("token=") ||
        joined.to_ascii_lowercase().contains("password=") { return None; }
    Some(joined)
}
// Provider formatters already render these strings. Preserve spacing and blank
// lines while retaining the native display-only security boundary and byte caps.
pub(super) fn stream_display(value:Option<&Value>,max:usize)->Option<String>{
    let raw=value?.as_str()?;
    if raw.len()>max*2{return None;}
    let text=raw.replace("\r\n","\n");
    let lower=text.to_ascii_lowercase();
    if text.trim().is_empty()||text.len()>max||text.chars().any(|c|c.is_control()&&c!='\n'&&c!='\t')||text.contains("://")||["token=","password=","apikey=","api_key="].iter().any(|marker|lower.contains(marker)){return None;}
    Some(text)
}
fn display_list(value: Option<&Value>, limit: usize, max: usize) -> Vec<String> {
    match value {
        Some(Value::Array(rows)) => rows.iter().take(limit).filter_map(|row|display(Some(row),max)).collect(),
        Some(Value::String(_)) => display(value,max).into_iter().collect(),
        _ => Vec::new(),
    }
}
fn safe_rating(value: Option<&Value>) -> Option<f64> {
    let value=value?;
    value.as_f64().or_else(||value.as_str()?.parse::<f64>().ok())
        .filter(|rating|rating.is_finite() && (0.0..=10.0).contains(rating))
}
fn safe_url(value: Option<&Value>) -> bool {
    let Some(raw) = value.and_then(Value::as_str) else { return false; };
    if raw.len()>MAX_URL || raw.chars().any(|c|c.is_control()||c.is_whitespace()) || raw.contains('\\') { return false; }
    let Ok(url)=Url::parse(raw) else { return false; };
    let Some(Host::Domain(host))=url.host() else { return false; };
    let host=host.trim_end_matches('.');
    url.scheme()=="https" && host.contains('.') && !host.ends_with(".localhost") &&
        !host.ends_with(".local") && url.username().is_empty() && url.password().is_none() &&
        url.fragment().is_none()
}
// Only date/timestamp text leaves the native boundary. Calendar-day validity
// and timezone normalization are checked by the renderer before display.
fn released(value: Option<&Value>) -> Option<String> {
    let v=value?.as_str()?;
    (v.len()>=10 && v.len()<=40 && v.bytes().all(|c|c.is_ascii_digit()||matches!(c,b'-'|b'+'|b'T'|b'Z'|b':'|b'.'))).then(||v.to_owned())
}
fn parse_meta(bytes:&[u8],kind:&str,id:&str)->Result<Metadata>{
    let payload:Value=serde_json::from_slice(bytes).map_err(|_|"invalid-item")?;
    let meta=payload.get("meta").and_then(Value::as_object).ok_or("invalid-item")?;
    if meta.get("id").and_then(Value::as_str)!=Some(id) ||
        meta.get("type").and_then(Value::as_str)!=Some(kind) {return Err("invalid-item");}
    let name=display(meta.get("name"),512).ok_or("invalid-item")?;
    let mut videos=Vec::new();
    let mut seen=BTreeSet::new();
    if let Some(rows)=meta.get("videos").filter(|v|!v.is_null()){
        let rows=rows.as_array().ok_or("invalid-item")?;
        if rows.len()>MAX_VIDEOS{return Err("item-limit");}
        for row in rows{
            let Some(video_id)=row.get("id").and_then(Value::as_str).filter(|v|id_valid(v)) else{continue;};
            if !seen.insert(video_id){continue;}
            let season=row.get("season").and_then(Value::as_u64).and_then(|v|u32::try_from(v).ok());
            let episode=row.get("episode").and_then(Value::as_u64).and_then(|v|u32::try_from(v).ok());
            let title=display(row.get("title"),512).or_else(||display(row.get("name"),512)).unwrap_or_else(||match(season,episode){
                (Some(s),Some(e))=>format!("S{s} E{e}"),_=>"Video".to_owned()
            });
            // Preserve a complete explicit mapping, like Harbor's PlayEpisode;
            // a single coordinate is not enough to translate native numbering.
            let mapped=row.get("imdbSeason").and_then(Value::as_u64).and_then(|v|u32::try_from(v).ok())
                .zip(row.get("imdbEpisode").and_then(Value::as_u64).and_then(|v|u32::try_from(v).ok()).filter(|v|*v>0));
            videos.push(Video{id:video_id.to_owned(),name:title,season,episode,
                imdb_season:mapped.map(|(s,_)|s),imdb_episode:mapped.map(|(_,e)|e),
                thumbnail:row.get("thumbnail").and_then(public_poster),
                description:display(row.get("overview"),2048).or_else(||display(row.get("description"),2048)),released:released(row.get("released"))});
        }
    }
    // Movie identity is a valid video ID only when no explicit videos exist.
    // Never fabricate episode IDs for series or other media types.
    if videos.is_empty()&&matches!(kind,"movie"|"anime.movie"){
        videos.push(Video{id:id.to_owned(),name:name.clone(),season:None,episode:None,imdb_season:None,imdb_episode:None,thumbnail:None,description:None,released:None});
    }
    Ok(Metadata{id:id.to_owned(),media_type:kind.to_owned(),name,
        description:display(meta.get("description"),4096),videos,
        poster:meta.get("poster").and_then(public_poster),
        background:meta.get("background").and_then(public_poster),
        release_info:display(meta.get("releaseInfo"),64).or_else(||display(meta.get("year"),64))
            .or_else(||meta.get("year")?.as_u64().filter(|year|(1800..=2200).contains(year)).map(|year|year.to_string())),
        imdb_rating:safe_rating(meta.get("imdbRating")),
        runtime:display(meta.get("runtime"),64).or_else(||meta.get("runtime")?.as_u64().filter(|minutes|(1..=1440).contains(minutes)).map(|minutes|format!("{minutes} min"))),
        genres:display_list(meta.get("genres"),16,80),
        cast:display_list(meta.get("cast"),32,128),
        directors:display_list(meta.get("director").or_else(||meta.get("directors")),16,128),
        identities:title_identities(&payload["meta"],id,kind)})
}
fn parse_options(bytes:&[u8],resource:ItemResource)->Result<Vec<OptionSummary>>{
    let payload:Value=serde_json::from_slice(bytes).map_err(|_|"invalid-item")?;
    let key=match resource{ItemResource::Stream=>"streams",ItemResource::Subtitles=>"subtitles",_=>return Err("invalid-resource")};
    let rows=payload.get(key).and_then(Value::as_array).ok_or("invalid-item")?;
    if rows.len()>MAX_OPTIONS{return Err("item-limit");}
    Ok(rows.iter().enumerate().map(|(i,row)|{
        let language=row.get("lang").and_then(Value::as_str).filter(|s|type_valid(s)).map(str::to_owned);
        let subtitle=matches!(resource,ItemResource::Subtitles);
        let name=(if subtitle{stream_display(row.get("label"),1024)}else{None})
            .or_else(||stream_display(row.get("name"),1024)).or_else(||stream_display(row.get("title"),1024))
            .or_else(||language.clone()).unwrap_or_else(||format!("Option {}",i+1));
        let name=if subtitle{
            let mut label=name;
            if row.get("forced").and_then(Value::as_bool)==Some(true){label.push_str(" [Forced]");}
            if row.get("hearingImpaired").and_then(Value::as_bool)==Some(true){label.push_str(" [SDH]");}
            if label.len()>1024{let mut end=1024;while !label.is_char_boundary(end){end-=1;}label.truncate(end);}
            label
        }else{name};
        let detail=stream_display(row.get("description"),4096).filter(|text|text!=&name)
            .or_else(||stream_display(row.get("title"),4096).filter(|text|text!=&name));
        let valid=safe_url(row.get("url"));
        let proxy=row.pointer("/behaviorHints/proxyHeaders").is_some_and(|v|!v.is_null());
        let unsupported=["infoHash","ytId","externalUrl","nzbUrl","rarUrls","zipUrls","7zipUrls","tgzUrls","tarUrls"].iter()
            .any(|key|row.get(*key).is_some_and(|v|!v.is_null()));
        let (supported,reason)=if unsupported { (false,"unsupported-transport") }
            else if !valid { (false,"invalid-media-url") }
            else if proxy { (false,"proxy-headers") }
            else { (true,"direct-https") };
        let url=if supported{row.get("url").and_then(Value::as_str).map(str::to_owned)}else{None};
        OptionSummary{name,detail,supported,reason,language,url}
    }).collect())
}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub(super) struct InspectCue { start_ms:u64,end_ms:u64,text:String }

fn timestamp(raw:&str)->Option<u64>{
    let raw=raw.trim();
    let (clock,frac)=raw.split_once(['.',','])?;
    if frac.is_empty()||frac.len()>3||!frac.bytes().all(|b|b.is_ascii_digit()){return None;}
    let parts:Vec<_>=clock.split(':').collect();
    if !(2..=3).contains(&parts.len())||parts.iter().any(|v|v.is_empty()||v.len()>3||!v.bytes().all(|b|b.is_ascii_digit())){return None;}
    let mut seconds=0u64;
    for (i,p) in parts.iter().enumerate(){let n=p.parse::<u64>().ok()?;if i>0&&n>=60{return None;}seconds=seconds.checked_mul(60)?.checked_add(n)?;}
    let ms=seconds.checked_mul(1000)?.checked_add(frac.parse::<u64>().ok()?.checked_mul(10u64.pow(3-frac.len() as u32))?)?;
    (ms<=604800000).then_some(ms)
}
fn preview_text(raw:&str)->String{
    let mut plain=String::new();
    let mut tag=false;let mut ass=false;
    for ch in raw.chars(){
        match ch{'<'=>tag=true,'>'=>tag=false,'{'=>ass=true,'}'=>ass=false,
            c if !tag&&!ass&&!c.is_control()=>{if plain.chars().count()>=240{break;}plain.push(c);},_=>{}}
    }
    let plain=plain.replace("\\N"," ").replace("\\n"," ");
    let lower=plain.to_ascii_lowercase();
    if lower.contains("://")||["token=","password=","apikey=","api_key=","authorization:"].iter().any(|key|lower.contains(key)){return String::new();}
    plain.split_whitespace().collect::<Vec<_>>().join(" ")
}
fn inspect_cues(body:&str)->Vec<InspectCue>{
    let body=body.replace('\r',"");
    let mut cues=Vec::new();
    let mut fields:Vec<String>=Vec::new();
    let mut events=false;
    let mut lines=body.lines().peekable();
    while let Some(line)=lines.next(){
        if cues.len()>=4096{break;}
        let line=line.trim().trim_start_matches('\u{feff}');
        if line.starts_with('['){events=line.eq_ignore_ascii_case("[events]");continue;}
        let pair=if events{
            if let Some((key,value))=line.split_once(':'){
                if key.eq_ignore_ascii_case("format"){fields=value.split(',').map(|v|v.trim().to_ascii_lowercase()).collect();None}
                else if key.eq_ignore_ascii_case("dialogue")&&!fields.is_empty()&&fields.last().is_some_and(|field|field=="text"){
                    let parts:Vec<_>=value.splitn(fields.len(),',').collect();
                    let get=|key:&str|fields.iter().position(|f|f==key).and_then(|i|parts.get(i).copied());
                    match (get("start").and_then(timestamp),get("end").and_then(timestamp),get("text")){
                        (Some(a),Some(b),Some(text)) if !text.contains("\\p1")=>Some((a,b,preview_text(text))),_=>None,
                    }
                }else{None}
            }else{None}
        }else if let Some((a,b))=line.split_once("-->"){
            let end=b.split_whitespace().next().and_then(timestamp);
            let start=timestamp(a);
            let mut text=String::new();
            while lines.peek().is_some_and(|v|!v.trim().is_empty()&&!v.contains("-->")){
                if let Some(row)=lines.next(){if text.len()<1024{text.push_str(row);text.push(' ');}}
            }
            match(start,end){(Some(a),Some(b))=>Some((a,b,preview_text(&text))),_=>None}
        }else{None};
        if let Some((start_ms,end_ms,text))=pair{if end_ms>start_ms&&end_ms-start_ms<=120000{cues.push(InspectCue{start_ms,end_ms,text});}}
    }
    cues.sort_by_key(|cue|cue.start_ms);cues
}
/// Only a native-reviewed HTTPS subtitle can be inspected. Explicit user
/// action, bounded text payload, no redirects and no URL in the response.
pub(super) fn inspect_subtitle(raw:&str)->Result<Vec<InspectCue>>{
    if !safe_url(Some(&Value::String(raw.to_owned()))){return Err("invalid-media-selection");}
    let url=Url::parse(raw).map_err(|_|"invalid-media-selection")?;
    let agent:ureq::Agent=ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(8))).max_redirects(0).build().into();
    let response=agent.get(url.as_str()).header("Accept","text/plain, text/vtt, application/x-subrip, */*;q=0.1").call().map_err(|_|"request")?;
    if response.status()!=200{return Err("request");}
    let bytes=super::read_bounded(response.into_body().into_reader(),1024*1024)?;
    let body=String::from_utf8_lossy(&bytes);
    Ok(inspect_cues(&body))
}

impl Endpoint {
    pub(super) fn metadata(&self,manifest:&Manifest,kind:&str,id:&str)->Result<Metadata>{
        let url=self.item_url(manifest,ItemResource::Meta,kind,id)?;
        parse_meta(&fetch(&url,ITEM_LIMIT)?,kind,id)
    }
    pub(super) fn item_options(&self,manifest:&Manifest,resource:ItemResource,kind:&str,video_id:&str)->Result<Vec<OptionSummary>>{
        self.item_options_with_timeout(manifest,resource,kind,video_id,Duration::from_secs(20))
    }
    pub(super) fn item_options_with_timeout(&self,manifest:&Manifest,resource:ItemResource,kind:&str,video_id:&str,timeout:Duration)->Result<Vec<OptionSummary>>{
        let url=self.item_url(manifest,resource,kind,video_id)?;
        parse_options(&fetch_with_timeout(&url,ITEM_LIMIT,timeout)?,resource)
    }
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn inspect_text_cues_without_provider_secrets(){
        let cues=inspect_cues("WEBVTT\n\n00:01.000 --> 00:03.250\n<i>Example</i>\n\n00:05.000 --> 00:06.000\nhttps://private.example/?token=secret");
        assert_eq!(cues.len(),2);assert_eq!(cues[0].start_ms,1000);assert_eq!(cues[0].end_ms,3250);assert_eq!(cues[0].text,"Example");assert!(cues[1].text.is_empty());
        assert!(inspect_cues("bad input").is_empty());
        assert_eq!(inspect_cues("[Events]\nFormat: Layer, Start, End, Text\nDialogue: 0,0:00:01.00,0:00:03.00,Hello")[0].text,"Hello");
    }
    #[test]
    fn preserves_exact_series_video_ids_and_rejects_wrong_metadata(){
        let bytes=br#"{"meta":{"id":"custom:1","type":"series","name":"Example","videos":[{"id":"custom:1:0:7","name":"Special","season":0,"episode":7},{"id":"custom:1:0:7","title":"duplicate"},{"id":"bad/path","title":"bad"}]}}"#;
        let result=parse_meta(bytes,"series","custom:1").unwrap();
        assert_eq!(result.videos.len(),1);
        assert_eq!(result.videos[0].id,"custom:1:0:7");
        assert_eq!(result.videos[0].season,Some(0));
        assert_eq!(result.videos[0].name,"Special");
        assert!(parse_meta(bytes,"series","custom:2").is_err());
        let movie=parse_meta(br#"{"meta":{"id":"tt123","type":"movie","name":"Movie"}}"#,"movie","tt123").unwrap();
        assert_eq!(movie.videos[0].id,"tt123");
        let series=parse_meta(br#"{"meta":{"id":"tt123","type":"series","name":"Show"}}"#,"series","tt123").unwrap();
        assert!(series.videos.is_empty());
    }
    #[test]
    fn calendar_dates_are_optional_and_bounded(){
        let bytes=br#"{"meta":{"id":"tt123","type":"series","name":"Example","videos":[{"id":"tt123:1:1","released":"2026-12-24T00:00:00.000Z"},{"id":"tt123:1:2","released":"2026-12-25"},{"id":"tt123:1:3","released":"https://private.example/?token=secret"},{"id":"tt123:1:4","released":false},{"id":"tt123:1:5"}]}}"#;
        let meta=parse_meta(bytes,"series","tt123").unwrap();
        assert_eq!(meta.videos[0].released.as_deref(),Some("2026-12-24T00:00:00.000Z"));
        assert_eq!(meta.videos[1].released.as_deref(),Some("2026-12-25"));
        assert!(meta.videos[2..].iter().all(|v|v.released.is_none()));
        assert!(!serde_json::to_string(&meta).unwrap().contains("secret"));
    }
    #[test]
    fn preserves_only_complete_explicit_imdb_episode_pairs(){
        let bytes=br#"{"meta":{"id":"kitsu:12","type":"series","name":"Example","videos":[{"id":"kitsu:12:1","name":"First","season":1,"episode":1,"imdbSeason":2,"imdbEpisode":13},{"id":"kitsu:12:2","name":"Second","imdbSeason":2},{"id":"kitsu:12:3","name":"Third","imdbSeason":2,"imdbEpisode":0}]}}"#;
        let meta=parse_meta(bytes,"series","kitsu:12").unwrap();
        assert_eq!((meta.videos[0].imdb_season,meta.videos[0].imdb_episode),(Some(2),Some(13)));
        assert_eq!((meta.videos[1].imdb_season,meta.videos[1].imdb_episode),(None,None));
        assert_eq!((meta.videos[2].imdb_season,meta.videos[2].imdb_episode),(None,None));
    }
    #[test]
    fn optional_metadata_fields_are_bounded_and_keep_only_public_artwork(){
        let bytes=br#"{"meta":{"id":"tt123","type":"series","name":"Example","poster":"https://image.tmdb.org/t/p/w500/poster.jpg","background":"https://images.metahub.space/background/medium/tt123/img","releaseInfo":"2024","imdbRating":"8.6","runtime":"57 min","genres":["Drama","https://private.example/genre"],"cast":["Example Actor","password=private-fixture"],"director":["Example Director"],"videos":[{"id":"tt123:1:1","name":"Pilot","season":1,"episode":1,"thumbnail":"https://image.tmdb.org/t/p/w300/episode.jpg","overview":"Episode description"},{"id":"tt123:1:2","title":"Second","thumbnail":"https://private.example/episode?token=private-fixture"}]}}"#;
        let meta=parse_meta(bytes,"series","tt123").unwrap();
        assert_eq!(meta.imdb_rating,Some(8.6));
        assert_eq!(meta.release_info.as_deref(),Some("2024"));
        assert_eq!(meta.genres,vec!["Drama"]);
        assert_eq!(meta.cast,vec!["Example Actor"]);
        assert_eq!(meta.directors,vec!["Example Director"]);
        assert_eq!(meta.background.as_deref(),Some("https://images.metahub.space/background/medium/tt123/img"));
        assert_eq!(meta.videos[0].description.as_deref(),Some("Episode description"));
        assert!(meta.videos[0].thumbnail.is_some());
        assert!(meta.videos[1].thumbnail.is_none());
        assert!(!serde_json::to_string(&meta).unwrap().contains("private-fixture"));
        assert!(safe_rating(Some(&Value::String("NaN".into()))).is_none());
        assert!(safe_rating(Some(&Value::String("11".into()))).is_none());
    }
    #[test]
    fn stream_summary_retains_separate_provider_title(){
        let rows=parse_options(br#"{"streams":[{"name":"Example addon","title":"1080p HEVC","url":"https://cdn.example.org/file"},{"name":"Example addon","description":"720p","url":"https://cdn.example.org/file"},{"name":"Example addon","title":"https://private.example/?token=private-fixture","url":"https://cdn.example.org/file"}]}"#,ItemResource::Stream).unwrap();
        assert_eq!(rows[0].detail.as_deref(),Some("1080p HEVC"));
        assert_eq!(rows[1].detail.as_deref(),Some("720p"));
        assert!(rows[2].detail.is_none());
        assert!(!serde_json::to_string(&rows).unwrap().contains("private-fixture"));
    }
    #[test]
    fn stream_summary_preserves_bounded_multiline_formatter_output(){
        let name="2160p  HEVC\r\nCached";
        let description=format!("Release\n\nAudio: TrueHD Atmos  \n{}","LongFixtureReleaseName.".repeat(30));
        let payload=serde_json::json!({"streams":[
            {"name":name,"title":"Legacy title","description":description,"url":"https://cdn.example.org/file"},
            {"name":"Name\nwith api_key=private-fixture","description":"https://cdn.example.org/?token=private-fixture","url":"https://cdn.example.org/file"},
            {"name":"Safe name","description":"x".repeat(4097),"url":"https://cdn.example.org/file"},
            {"name":"Safe name","description":"unsafe\u{0000}text","url":"https://cdn.example.org/file"}
        ]});
        let rows=parse_options(&serde_json::to_vec(&payload).unwrap(),ItemResource::Stream).unwrap();
        assert_eq!(rows[0].name,"2160p  HEVC\nCached");
        assert_eq!(rows[0].detail.as_deref(),payload["streams"][0]["description"].as_str());
        assert!(rows[0].supported);
        assert_eq!(rows[1].name,"Option 2");
        assert!(rows[1..].iter().all(|row|row.detail.is_none()));
        assert!(!serde_json::to_string(&rows).unwrap().contains("private-fixture"));
    }
    #[test]
    fn stream_summary_classifies_transports_without_leaking_urls(){
        let rows=parse_options(br#"{"streams":[{"name":"HD","url":"https://cdn.example.org/movie?token=private-fixture"},{"url":"file:///private"},{"url":"https://127.0.0.1/file"},{"infoHash":"abc","name":"Torrent"},{"url":"https://cdn.example.org/movie","behaviorHints":{"proxyHeaders":{"request":{"Authorization":"secret"}}}},{"name":"https://cdn.example.org/?token=private-fixture","externalUrl":"https://example.org"}]}"#,ItemResource::Stream).unwrap();
        assert_eq!(rows.iter().map(|r|r.supported).collect::<Vec<_>>(),vec![true,false,false,false,false,false]);
        let result=serde_json::to_string(&rows).unwrap();
        assert!(!result.contains("private-fixture")&&!result.contains("cdn.example.org")&&!result.contains("Authorization"));
        let subs=parse_options(br#"{"subtitles":[{"lang":"eng","url":"https://cdn.example.org/sub.vtt?key=private-fixture"}]}"#,ItemResource::Subtitles).unwrap();
        assert_eq!(subs[0].language.as_deref(),Some("eng"));
        assert!(subs[0].supported);
    }
}
