//! Fixed-origin TMDB v3 metadata access. Credentials remain inside the
//! protected Watch profile; renderer responses never contain the key.
use super::{Result,Value,json};
use super::super::read_bounded;
use std::{sync::OnceLock,time::Duration};
use url::Url;

const LIMIT:usize=4*1024*1024;
#[derive(Clone,Default)]
pub(super) struct Connection { key:Option<String> }
fn valid_key(key:&str)->bool{key.len()==32&&key.bytes().all(|b|b.is_ascii_hexdigit())}
fn valid_configuration(v:&Value)->bool{
    let images=&v["images"];
    images["secure_base_url"].as_str()==Some("https://image.tmdb.org/t/p/")&&images["poster_sizes"].as_array().is_some_and(|a|!a.is_empty()&&a.iter().all(Value::is_string))
}
fn get(key:&str,path:&str,query:&[(&str,String)])->Result<Value>{
    let mut url=Url::parse(&format!("https://api.themoviedb.org/3/{path}")).map_err(|_|"tmdb-request")?;
    url.query_pairs_mut().append_pair("api_key",key).extend_pairs(query.iter().map(|(k,v)|(*k,v.as_str())));
    // Reuse connections to this fixed origin; the per-request API key remains
    // in the protected native worker and no credentials are cached by us.
    static AGENT:OnceLock<ureq::Agent>=OnceLock::new();
    let agent=AGENT.get_or_init(||ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(12))).max_redirects(0).http_status_as_error(false).build().into());
    let response=agent.get(url.as_str()).header("Accept","application/json").call().map_err(|_|"tmdb-network")?;
    match response.status().as_u16(){
        200=>{},401|403=>return Err("tmdb-auth"),404=>return Err("tmdb-not-found"),429=>return Err("tmdb-rate"),_=>return Err("tmdb-request"),
    }
    let bytes=read_bounded(response.into_body().into_reader(),LIMIT).map_err(|_|"tmdb-response")?;
    serde_json::from_slice(&bytes).map_err(|_|"tmdb-response")
}
fn review_links(raw:&Value,id:u64)->Result<Vec<Value>>{
    if number(&raw["id"])!=Some(id)||raw["page"].as_u64()!=Some(1){return Err("tmdb-response");}
    let rows=raw["results"].as_array().ok_or("tmdb-response")?;
    let mut seen=std::collections::HashSet::new();
    Ok(rows.iter().take(20).filter_map(|row|{
        let id=row["id"].as_str().filter(|v|v.len()==24&&v.bytes().all(|b|b.is_ascii_hexdigit()))?.to_ascii_lowercase();
        let author=clean(&row["author"],80)?;
        if !seen.insert(id.clone()){return None;}
        Some(json!({"id":id,"author":author,"rating":rating(&row["author_details"]["rating"]),"createdAt":clean(&row["created_at"],32)}))
    }).take(8).collect())
}

#[cfg(test)]
#[test]
fn hype_review_links_require_matching_title_and_never_return_review_text(){
    let raw=json!({"id":42,"page":1,"results":[
        {"id":"511111111111111111111111","author":"A viewer","content":"spoiler","url":"https://example.test","author_details":{"rating":8}},
        {"id":"511111111111111111111111","author":"duplicate"},
        {"id":"javascript:","author":"invalid"}
    ]});
    assert!(review_links(&raw,7).is_err());
    let rows=review_links(&raw,42).unwrap();
    assert_eq!(rows.len(),1);
    assert_eq!(rows[0],json!({"id":"511111111111111111111111","author":"A viewer","rating":8.0,"createdAt":null}));
}

fn content_certifications(row:&Value,kind:&str)->Vec<Value>{
    fn code(value:&Value)->Option<&str>{
        let value=value.as_str()?.trim();
        if value.is_empty()||value.len()>20||!value.bytes().any(|b|b.is_ascii_alphanumeric())
            ||!value.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b' '|b'-'|b'+'|b'/'))
            ||["NR","UR","Unrated","Not Rated"].iter().any(|tag|value.eq_ignore_ascii_case(tag)){return None;}
        Some(value)
    }
    let movie=kind=="movie";
    let key=if movie{"release_dates"}else{"content_ratings"};
    let mut seen=std::collections::BTreeSet::new();
    row[key]["results"].as_array().into_iter().flatten().take(250).filter_map(|entry|{
        let region=entry["iso_3166_1"].as_str().filter(|s|s.len()==2&&s.bytes().all(|b|b.is_ascii_uppercase()))?;
        let (rating,source)=if movie{
            entry["release_dates"].as_array().into_iter().flatten().take(40).filter_map(|release|{
                let rank=match release["type"].as_u64(){Some(3)=>0,Some(2)=>1,Some(4)=>2,_=>3};
                Some((rank,code(&release["certification"])?,release))
            }).min_by_key(|(rank,_,_)|*rank).map(|(_,rating,release)|(rating,release))?
        }else{(code(&entry["rating"])?,entry)};
        let descriptors:Vec<_>=source["descriptors"].as_array().into_iter().flatten().take(16)
            .filter_map(|value|clean(value,48)).filter(|value|!value.contains("://")).take(4).collect();
        seen.insert(region).then(||json!({"region":region,"rating":rating,"descriptors":descriptors}))
    }).collect()
}

impl Connection{
    pub(super) fn restored(key:Option<String>)->Result<Self>{
        if key.as_deref().is_some_and(|k|!valid_key(k)){return Err("profile-store");}
        Ok(Self{key})
    }
    pub(super) fn connected(&self)->bool{self.key.is_some()}
    pub(super) fn saved_key(&self)->Option<String>{self.key.clone()}
    pub(super) fn connect(&mut self,key:String)->Result<()>{
        self.connect_with(key,|k|get(k,"configuration",&[]))
    }
    fn connect_with(&mut self,key:String,fetch:impl FnOnce(&str)->Result<Value>)->Result<()>{
        let key=key.trim().to_owned();
        if !valid_key(&key){return Err("tmdb-auth");}
        if !valid_configuration(&fetch(&key)?){return Err("tmdb-response");}
        self.key=Some(key);Ok(())
    }
    pub(super) fn disconnect(&mut self){self.key=None;}
}
// The native metadata worker returns public image paths and bounded display
// fields only; never the upstream payload or protected API key.
fn image(v:&Value,size:&str)->Option<String>{
    let file=v.as_str()?.strip_prefix('/')?;
    let (name,ext)=file.rsplit_once('.')?;
    if name.is_empty()||name.len()>80||!name.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'||b==b'_')||!matches!(ext,"jpg"|"jpeg"|"png"|"webp"){return None;}
    Some(format!("https://image.tmdb.org/t/p/{size}/{file}"))
}
fn clean(v:&Value,max:usize)->Option<String>{
    let value=v.as_str()?.trim().chars().filter(|c|!c.is_control()).take(max).collect::<String>();
    (!value.is_empty()).then_some(value)
}
fn rating(v:&Value)->Option<f64>{v.as_f64().filter(|n|n.is_finite()&&(0.0..=10.0).contains(n))}
fn number(v:&Value)->Option<u64>{v.as_u64().filter(|n|*n>0&&*n<=9_999_999_999)}
fn kind(media_type:&str)->Result<&'static str>{match media_type{"movie"|"anime.movie"=>Ok("movie"),"series"|"anime.series"=>Ok("tv"),_=>Err("tmdb-not-found")}}
fn tmdb_id(kind:&str,id:u64)->String{format!("tmdb:{kind}:{id}")}
fn external_imdb(row:&Value)->Option<&str>{row["imdb_id"].as_str().filter(|s|s.strip_prefix("tt").is_some_and(|n|!n.is_empty()&&n.len()<=12&&n.bytes().all(|b|b.is_ascii_digit())))}
fn identity_response(row:&Value,kind:&str,id:u64)->Result<Value>{
    if number(&row["id"])!=Some(id){return Err("tmdb-response");}
    Ok(json!({"itemId":tmdb_id(kind,id),"mediaType":if kind=="movie"{"movie"}else{"series"},"imdbId":external_imdb(row)}))
}
fn summary(row:&Value,kind:&str)->Option<Value>{
    if row["adult"].as_bool()==Some(true){return None;}
    let id=number(&row["id"])?;
    let name=clean(&row[if kind=="movie"{"title"}else{"name"}],512)?;
    let date=clean(&row[if kind=="movie"{"release_date"}else{"first_air_date"}],32);
    Some(json!({"id":tmdb_id(kind,id),"mediaType":if kind=="movie"{"movie"}else{"series"},"name":name,
        "poster":image(&row["poster_path"],"w500"),"background":image(&row["backdrop_path"],"w1280"),"description":clean(&row["overview"],4096),
        "releaseInfo":date,"tmdbRating":rating(&row["vote_average"]),"identities":[tmdb_id(kind,id)]}))
}
// Independent fixed feeds: cinematic cards require genuine backdrops.
fn popular_items(raw:&Value,media_type:&str)->Result<Value>{
    let kind=match media_type{"movie"=>"movie","series"=>"tv",_=>return Err("invalid-resource")};
    let rows=raw["results"].as_array().ok_or("tmdb-response")?;
    let mut seen=std::collections::HashSet::new();
    let items:Vec<_>=rows.iter().take(40).filter_map(|entry|{
        if entry["media_type"].as_str().is_some_and(|value|value!=kind){return None;}
        let id=number(&entry["id"])?;
        let item=summary(entry,kind)?;
        if !item["background"].is_string()||!seen.insert(id){return None;}
        Some(item)
    }).take(18).collect();
    Ok(json!({"mediaType":media_type,"items":items}))
}
// Subscriptions only. A channel counts under its own brand, not its host
// service. Stores and free/ad-only plans are not aliases.
// Plan ids follow TMDB's JustWatch provider directory (also listed in
// https://github.com/jellyfin/TMDbLib/blob/master/TMDbLib/Objects/Discover/WatchProvider.cs).
fn provider_catalog_ids(provider:&str)->Result<&'static str>{
    match provider{
        "netflix"=>Ok("8|1796"),
        "hbo-max"=>Ok("1899|384"),
        "disney-plus"=>Ok("337|122"),
        "prime-video"=>Ok("9|119|2100"),
        "apple-tv"=>Ok("350"),
        "paramount-plus"=>Ok("531|2303|2304|2616"),
        "hulu"=>Ok("15"),
        "peacock"=>Ok("386|387"),
        "crunchyroll"=>Ok("283|1968"),
        "mgm-plus"=>Ok("34|583|636|2141|2142"),
        "starz"=>Ok("43|634|1794|1855"),
        "shudder"=>Ok("99|204|2049"),
        _=>Err("invalid-resource"),
    }
}
fn provider_catalog_scope(media_type:&str,provider:&str,region:&str)->Result<(&'static str,&'static str)>{
    if region.len()!=2||!region.bytes().all(|byte|byte.is_ascii_uppercase()){
        return Err("invalid-resource");
    }
    let kind=match media_type{"movie"=>"movie","series"=>"tv",_=>return Err("invalid-resource")};
    Ok((kind,provider_catalog_ids(provider)?))
}
fn shelf_items(raw:&Value,kind:&str,accept:impl Fn(&Value)->bool)->Result<Vec<Value>>{
    let rows=raw["results"].as_array().ok_or("tmdb-response")?;
    let mut seen=std::collections::HashSet::new();
    Ok(rows.iter().take(20).filter_map(|row|{
        if row["adult"].as_bool()!=Some(false)||row["media_type"].as_str().is_some_and(|value|value!=kind)||!accept(row){
            return None;
        }
        let id=number(&row["id"])?;
        let item=summary(row,kind)?;
        // Unlike the Home hero, these catalogue cards do not need a backdrop.
        if !(item["poster"].is_string()||item["background"].is_string())||!seen.insert(id){
            return None;
        }
        Some(item)
    }).take(18).collect())
}
fn provider_catalog_items(raw:&Value,media_type:&str,provider:&str,region:&str)->Result<Value>{
    let (kind,_)=provider_catalog_scope(media_type,provider,region)?;
    let items=shelf_items(raw,kind,|_|true)?;
    Ok(json!({"mediaType":media_type,"provider":provider,"region":region,"items":items}))
}
#[derive(Clone,Copy,Debug,PartialEq,Eq)]
enum DiscoveryCollection{
    List(&'static str),
    Genre(u32),
    Anime,
    Keyword(&'static str),
}
fn discovery_catalog_scope(media_type:&str,collection:&str)->Result<(&'static str,DiscoveryCollection)>{
    use DiscoveryCollection::*;
    let kind=match media_type{"movie"=>"movie","series"=>"tv",_=>return Err("invalid-resource")};
    // TV and movies use different official genre lists. TV combines these
    // pairs and has no separate Horror, Romance or Thriller genre.
    let route=match (kind,collection){
        ("movie","new")=>List("movie/now_playing"),
        ("tv","new")=>List("tv/on_the_air"),
        ("movie","trending")=>List("trending/movie/week"),
        ("tv","trending")=>List("trending/tv/week"),
        ("movie","top")=>List("movie/top_rated"),
        ("tv","top")=>List("tv/top_rated"),
        ("movie","action")=>Genre(28),
        ("movie","adventure")=>Genre(12),
        ("tv","action"|"adventure")=>Genre(10759),
        (_,"animation")=>Genre(16),
        (_,"anime")=>Anime,
        (_,"comedy")=>Genre(35),
        (_,"crime")=>Genre(80),
        (_,"documentary")=>Genre(99),
        (_,"drama")=>Genre(18),
        (_,"family")=>Genre(10751),
        ("movie","fantasy")=>Genre(14),
        ("movie","sci-fi")=>Genre(878),
        ("tv","fantasy"|"sci-fi")=>Genre(10765),
        ("movie","horror")=>Genre(27),
        ("tv","horror")=>Keyword("horror"),
        (_,"mystery")=>Genre(9648),
        ("movie","romance")=>Genre(10749),
        ("tv","romance")=>Keyword("romance"),
        ("movie","thriller")=>Genre(53),
        ("tv","thriller")=>Keyword("thriller"),
        (_,"western")=>Genre(37),
        _=>return Err("invalid-resource"),
    };
    Ok((kind,route))
}
fn has_genre(row:&Value,id:u32)->bool{
    row["genre_ids"].as_array().is_some_and(|genres|genres.iter().any(|genre|genre.as_u64()==Some(u64::from(id))))
}
fn discovery_keyword_id(raw:&Value,keyword:&str)->Result<Option<u64>>{
    let rows=raw["results"].as_array().ok_or("tmdb-response")?;
    // TMDB keyword search also returns similar phrases. A loose match can
    // silently swap a genre shelf for a narrower, unrelated subject.
    Ok(rows.iter().take(20).filter(|row|row["name"].as_str().is_some_and(|name|name.eq_ignore_ascii_case(keyword)))
        .find_map(|row|number(&row["id"])))
}
fn discovery_catalog_items(raw:&Value,media_type:&str,collection:&str,kind:&str,route:DiscoveryCollection)->Result<Value>{
    let items=shelf_items(raw,kind,|row|match route{
        DiscoveryCollection::Genre(id)=>has_genre(row,id),
        DiscoveryCollection::Anime=>has_genre(row,16)&&row["original_language"].as_str()==Some("ja")
            // TV lists include origin_country; movie results may omit it.
            // When provided, require a Japanese production.
            &&row["origin_country"].as_array().is_none_or(|countries|countries.iter().any(|country|country.as_str()==Some("JP"))),
        _=>true,
    })?;
    Ok(json!({"mediaType":media_type,"collection":collection,"items":items}))
}
// Production country and original language answer different questions. Do
// not infer one from the other or turn a catalogue result into a stream route.
const ASIAN_DRAMA_MAX_PAGES:u32=5;
fn asian_drama_scope(country:&str,page:u32)->Result<()>{
    if !matches!(country,"KR"|"JP"|"CN"|"TW"|"HK"|"TH"|"IN")||!(1..=ASIAN_DRAMA_MAX_PAGES).contains(&page){
        return Err("invalid-resource");
    }
    Ok(())
}
fn asian_drama_items(raw:&Value,country:&str,page:u32)->Result<Value>{
    asian_drama_scope(country,page)?;
    if raw["page"].as_u64()!=Some(u64::from(page)){return Err("tmdb-response");}
    let total=raw["total_pages"].as_u64().ok_or("tmdb-response")?;
    let rows=raw["results"].as_array().ok_or("tmdb-response")?;
    let mut seen=std::collections::HashSet::new();
    let items:Vec<_>=rows.iter().take(20).filter_map(|row|{
        let countries=row["origin_country"].as_array()?;
        let genres=row["genre_ids"].as_array()?;
        if !countries.iter().any(|entry|entry.as_str()==Some(country))
            || !genres.iter().any(|entry|entry.as_u64()==Some(18))
            || genres.iter().any(|entry|entry.as_u64()==Some(16))
            || row["adult"].as_bool()!=Some(false)
            || row["media_type"].as_str().is_some_and(|kind|kind!="tv"){return None;}
        let original_language=row["original_language"].as_str()
            .filter(|lang|lang.len()==2&&lang.bytes().all(|byte|byte.is_ascii_lowercase()))?;
        let id=number(&row["id"])?;
        let mut item=summary(row,"tv")?;
        if !seen.insert(id){return None;}
        item["originCountry"]=json!(country);
        item["originalLanguage"]=json!(original_language);
        item["originalName"]=json!(clean(&row["original_name"],512));
        let genre_ids:Vec<_>=genres.iter().filter_map(Value::as_u64).filter(|id|(1..=99_999).contains(id)).take(20).collect();
        item["genreIds"]=json!(genre_ids);
        Some(item)
    }).collect();
    let next=(page<ASIAN_DRAMA_MAX_PAGES&&u64::from(page)<total).then_some(page+1);
    Ok(json!({"originCountry":country,"page":page,"nextPage":next,"items":items}))
}
/// Exact-title public YouTube IDs only. Prefer official trailers, then
/// other trailers, then teasers. No arbitrary provider playback URLs.
fn title_trailers(row:&Value)->Vec<Value>{
    let Some(rows)=row["videos"]["results"].as_array() else{return Vec::new()};
    let mut ranked=Vec::new();
    for entry in rows.iter().take(128){
        if entry["site"].as_str()!=Some("YouTube"){continue;}
        let Some(key)=entry["key"].as_str() else{continue};
        if key.len()!=11||!key.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_'||b==b'-'){continue;}
        let rank=match entry["type"].as_str(){Some("Trailer")=>0,Some("Teaser")=>2,_=>continue};
        let rank=rank+if entry["official"].as_bool()==Some(true){0}else{1};
        ranked.push((rank,key,clean(&entry["name"],128)));
    }
    ranked.sort_by_key(|r|r.0);
    let mut seen=std::collections::HashSet::new();
    ranked.into_iter().filter(|(_,key,_)|seen.insert(*key)).take(8)
        .map(|(_,key,name)|json!({"id":key,"name":name})).collect()
}
/// Keep recommendation order, omit self/duplicate/adult entries and entries
/// without a valid portrait. Fall back to TMDB similar titles only if needed.
fn related_titles(row:&Value,kind:&str,id:u64)->Vec<Value>{
    for field in ["recommendations","similar"]{
        let mut seen=std::collections::HashSet::from([id]);
        let items:Vec<_>=row[field]["results"].as_array().into_iter().flatten().take(60).filter_map(|entry|{
            let candidate=number(&entry["id"])?;
            if seen.contains(&candidate){return None;}
            if entry["media_type"].as_str().is_some_and(|media|media!=kind){return None;}
            let item=summary(entry,kind)?;
            if !item["poster"].is_string(){return None;}
            seen.insert(candidate);
            Some(item)
        }).take(18).collect();
        if !items.is_empty(){return items;}
    }
    Vec::new()
}
// TMDB / JustWatch listings are informational, not addon stream handles.
// Return bounded, public presentation fields only; omit upstream links.
fn safe_context_label(value:&Value,max:usize)->Option<String>{
    let label=clean(value,max)?;
    let lower=label.to_ascii_lowercase();
    if label.contains("://")||["token=","password=","apikey=","api_key="].iter().any(|marker|lower.contains(marker)){return None;}
    Some(label)
}
fn watch_regions(row:&Value)->Result<Vec<Value>>{
    let regions=row["results"].as_object().ok_or("tmdb-response")?;
    let mut result=Vec::new();
    for (country,entry) in regions.iter().take(250){
        if country.len()!=2||!country.bytes().all(|b|b.is_ascii_uppercase()){continue;}
        let mut modes=serde_json::Map::new();
        let mut any=false;
        for mode in ["flatrate","free","ads","rent","buy"]{
            let mut seen=std::collections::HashSet::new();
            let providers:Vec<_>=entry[mode].as_array().into_iter().flatten().take(100).filter_map(|provider|{
                let id=number(&provider["provider_id"])?;
                let name=safe_context_label(&provider["provider_name"],128)?;
                if !seen.insert(id){return None;}
                Some(json!({"id":id,"name":name,"logo":image(&provider["logo_path"],"w92")}))
            }).take(12).collect();
            any|=!providers.is_empty();
            modes.insert(mode.to_owned(),json!(providers));
        }
        if any{result.push(json!({"country":country,"providers":modes}));}
    }
    Ok(result)
}
fn collection_context(row:&Value,collection_id:u64,current_id:u64)->Result<Value>{
    if number(&row["id"])!=Some(collection_id){return Err("tmdb-response");}
    let name=safe_context_label(&row["name"],256).ok_or("tmdb-response")?;
    let parts=row["parts"].as_array().ok_or("tmdb-response")?;
    // A collection is shown only when the selected movie is actually a member.
    let is_movie=|entry:&Value|entry["media_type"].as_str().map_or(true,|kind|kind=="movie")&&entry["adult"].as_bool()!=Some(true);
    if !parts.iter().take(500).any(|part|is_movie(part)&&number(&part["id"])==Some(current_id)){return Err("tmdb-response");}
    let mut seen=std::collections::HashSet::from([current_id]);
    let mut items:Vec<_>=parts.iter().take(500).filter_map(|entry|{
        if !is_movie(entry){return None;}
        let id=number(&entry["id"])?;
        if seen.contains(&id){return None;}
        // The collection endpoint may use name instead of title.
        let mut normalized=entry.clone();
        if normalized["title"].as_str().is_none(){normalized["title"]=entry["name"].clone();}
        let item=summary(&normalized,"movie")?;
        seen.insert(id);
        Some(item)
    }).collect();
    items.sort_by(|a,b|a["releaseInfo"].as_str().unwrap_or("9999-99-99").cmp(b["releaseInfo"].as_str().unwrap_or("9999-99-99")).then_with(||a["id"].as_str().cmp(&b["id"].as_str())));
    items.truncate(60);
    Ok(json!({"collectionId":collection_id,"tmdbId":current_id,"name":name,"items":items}))
}
fn enrich_credits(item:&mut Value,row:&Value){
    let mut seen=std::collections::HashSet::new();
    let cast:Vec<Value>=row["credits"]["cast"].as_array().into_iter().flatten().filter_map(|person|{
        let id=number(&person["id"])?;let name=clean(&person["name"],128)?;
        if !seen.insert(id){return None;}
        Some(json!({"id":id,"name":name,"character":clean(&person["character"],256),"portrait":image(&person["profile_path"],"w185")}))
    }).take(24).collect();
    item["castMembers"]=json!(cast);
    let roles:[(&str,&[&str]);6]=[
        ("director",&["Director"]),("writer",&["Writer","Screenplay","Story","Teleplay"]),
        ("producer",&["Producer","Executive Producer"]),("cinematography",&["Director of Photography"]),
        ("music",&["Original Music Composer"]),("editor",&["Editor"])
    ];
    let mut credits=Vec::new();
    for (role,jobs) in roles{
        let mut names_seen=std::collections::HashSet::new();
        let names:Vec<String>=row["credits"]["crew"].as_array().into_iter().flatten()
            .filter(|person|person["job"].as_str().is_some_and(|job|jobs.contains(&job)))
            .filter_map(|person|clean(&person["name"],128)).filter(|name|names_seen.insert(name.clone())).take(8).collect();
        if !names.is_empty(){credits.push(json!({"role":role,"names":names}));}
    }
    let creators:Vec<String>=row["created_by"].as_array().into_iter().flatten().filter_map(|person|clean(&person["name"],128)).take(8).collect();
    if !creators.is_empty(){credits.push(json!({"role":"creator","names":creators}));}
    item["crewCredits"]=json!(credits);
    item["tagline"]=json!(clean(&row["tagline"],256));
}
impl Connection{
    fn request(&self,path:&str,query:&[(&str,String)])->Result<Value>{
        get(self.key.as_deref().ok_or("tmdb-auth")?,path,query)
    }
    pub(super) fn popular(&self,media_type:&str)->Result<Value>{
        let path=match media_type{"movie"=>"movie/popular","series"=>"tv/popular",_=>return Err("invalid-resource")};
        let raw=self.request(path,&[])?;
        popular_items(&raw,media_type)
    }
    pub(super) fn provider_catalog(&self,media_type:&str,provider:&str,region:&str)->Result<Value>{
        self.provider_catalog_with(media_type,provider,region,|path,query|self.request(path,query))
    }
    fn provider_catalog_with(&self,media_type:&str,provider:&str,region:&str,fetch:impl FnOnce(&str,&[(&str,String)])->Result<Value>)->Result<Value>{
        let (kind,ids)=provider_catalog_scope(media_type,provider,region)?;
        let path=if kind=="movie"{"discover/movie"}else{"discover/tv"};
        let raw=fetch(path,&[
            ("watch_region",region.into()),("with_watch_providers",ids.into()),
            ("with_watch_monetization_types","flatrate".into()),("include_adult","false".into()),
            ("sort_by","popularity.desc".into()),
        ])?;
        provider_catalog_items(&raw,media_type,provider,region)
    }
    pub(super) fn discovery_catalog(&self,media_type:&str,collection:&str)->Result<Value>{
        self.discovery_catalog_with(media_type,collection,|path,query|self.request(path,query))
    }
    fn discovery_catalog_with(&self,media_type:&str,collection:&str,mut fetch:impl FnMut(&str,&[(&str,String)])->Result<Value>)->Result<Value>{
        use DiscoveryCollection::*;
        let (kind,route)=discovery_catalog_scope(media_type,collection)?;
        let raw=if let List(path)=route {
            // These fixed TMDB lists carry their own release, vote, and
            // trending windows. No unrelated provider or genre filters.
            fetch(path,&[])?
        }else{
            let mut query=vec![("include_adult","false".to_owned()),("sort_by","popularity.desc".to_owned())];
            let path=if kind=="movie"{
                query.push(("include_video","false".into()));
                "discover/movie"
            }else{"discover/tv"};
            match route{
                Genre(id)=>query.push(("with_genres",id.to_string())),
                Anime=>query.extend([
                    ("with_genres","16".into()),("with_origin_country","JP".into()),
                    ("with_original_language","ja".into()),
                ]),
                Keyword(keyword)=>{
                    let keywords=fetch("search/keyword",&[("query",keyword.to_owned())])?;
                    let Some(id)=discovery_keyword_id(&keywords,keyword)?else{
                        return Ok(json!({"mediaType":media_type,"collection":collection,"items":[]}));
                    };
                    query.push(("with_keywords",id.to_string()));
                }
                List(_)=>unreachable!(),
            }
            fetch(path,&query)?
        };
        discovery_catalog_items(&raw,media_type,collection,kind,route)
    }
    pub(super) fn film_catalog(&self,genre:Option<u32>,country:Option<&str>)->Result<Value>{
        self.film_catalog_with(genre,country,|path,query|self.request(path,query))
    }
    fn film_catalog_with(&self,genre:Option<u32>,country:Option<&str>,fetch:impl FnOnce(&str,&[(&str,String)])->Result<Value>)->Result<Value>{
        if genre.is_some_and(|id|!matches!(id,12|14|16|18|27|28|35|36|37|53|80|99|878|9648|10402|10749|10751|10752))
            || country.is_some_and(|code|code.len()!=2||!code.bytes().all(|byte|byte.is_ascii_uppercase())){
            return Err("invalid-resource");
        }
        let mut query=vec![("include_adult","false".to_owned()),("include_video","false".to_owned()),("sort_by","popularity.desc".to_owned())];
        if let Some(id)=genre{query.push(("with_genres",id.to_string()));}
        if let Some(code)=country{query.push(("with_origin_country",code.to_owned()));}
        let raw=fetch("discover/movie",&query)?;
        let items=shelf_items(&raw,"movie",|row|genre.is_none_or(|id|has_genre(row,id)))?;
        Ok(json!({"mediaType":"movie","items":items}))
    }
    pub(super) fn asian_drama(&self,country:&str,page:u32,featured:bool)->Result<Value>{
        self.asian_drama_with(country,page,featured.then(||time::OffsetDateTime::now_utc().date()),|path,query|self.request(path,query))
    }
    fn asian_drama_with(&self,country:&str,page:u32,featured_on:Option<time::Date>,fetch:impl FnOnce(&str,&[(&str,String)])->Result<Value>)->Result<Value>{
        asian_drama_scope(country,page)?;
        let mut query=vec![
            ("with_origin_country",country.into()),("with_genres","18".into()),
            ("without_genres","16".into()),("include_adult","false".into()),
            ("sort_by","popularity.desc".into()),("page",page.to_string()),
        ];
        if let Some(today)=featured_on{
            if page!=1{return Err("invalid-resource");}
            query.extend([
                ("air_date.gte",(today-time::Duration::days(90)).to_string()),
                ("air_date.lte",today.to_string()),("first_air_date.lte",today.to_string()),
            ]);
        }
        let mut result=asian_drama_items(&fetch("discover/tv",&query)?,country,page)?;
        if featured_on.is_some(){result["nextPage"]=Value::Null;}
        Ok(result)
    }
    pub(super) fn search(&self,query:&str)->Result<Value>{
        let query=query.trim();
        if query.is_empty()||query.chars().count()>512||query.chars().any(char::is_control){return Err("invalid-resource");}
        let raw=self.request("search/multi",&[("query",query.to_owned()),("include_adult","false".into())])?;
        let rows=raw["results"].as_array().ok_or("tmdb-response")?;
        let items:Vec<_>=rows.iter().take(60).filter_map(|row|match row["media_type"].as_str(){Some("movie")=>summary(row,"movie"),Some("tv")=>summary(row,"tv"),_=>None}).collect();
        Ok(json!({"items":items}))
    }
    fn resolve(&self,kind:&str,id:&str)->Result<u64>{
        if let Some(value)=id.strip_prefix("tmdb:"){
            let number=if let Some((prefix,n))=value.split_once(':'){if prefix!=kind{return Err("tmdb-not-found");}n}else{value};
            return number.parse::<u64>().ok().filter(|n|*n>0&&*n<=9_999_999_999).ok_or("tmdb-not-found");
        }
        if !id.strip_prefix("tt").is_some_and(|n|!n.is_empty()&&n.len()<=12&&n.bytes().all(|b|b.is_ascii_digit())){return Err("tmdb-not-found");}
        let raw=self.request(&format!("find/{id}"),&[("external_source","imdb_id".into())])?;
        let rows=raw[if kind=="movie"{"movie_results"}else{"tv_results"}].as_array().ok_or("tmdb-response")?;
        rows.first().and_then(|r|number(&r["id"])).ok_or("tmdb-not-found")
    }
    /// Playback needs an exact external identity, not credits, artwork or recommendations.
    pub(super) fn identity(&self,media_type:&str,item_id:&str)->Result<Value>{
        let kind=kind(media_type)?;
        if !item_id.starts_with("tmdb:"){return Err("tmdb-not-found");}
        let id=self.resolve(kind,item_id)?;
        if tmdb_id(kind,id)!=item_id{return Err("tmdb-not-found");}
        let row=self.request(&format!("{kind}/{id}/external_ids"),&[])?;
        identity_response(&row,kind,id)
    }
    pub(super) fn title(&self,media_type:&str,item_id:&str)->Result<Value>{
        let kind=kind(media_type)?;let id=self.resolve(kind,item_id)?;
        let ratings=if kind=="movie"{"release_dates"}else{"content_ratings"};
        let row=self.request(&format!("{kind}/{id}"),&[("append_to_response",format!("external_ids,images,credits,recommendations,similar,videos,{ratings}")),("include_image_language","en,null".into())])?;
        if number(&row["id"])!=Some(id){return Err("tmdb-response");}
        let mut item=summary(&row,kind).ok_or("tmdb-response")?;
        let imdb=external_imdb(&row["external_ids"]);
        if let Some(imdb)=imdb{item["imdbId"]=json!(imdb);item["identities"]=json!([tmdb_id(kind,id),imdb]);}
        item["tmdbId"]=json!(id);
        item["certifications"]=json!(content_certifications(&row,kind));
        if kind=="movie"{item["collectionId"]=json!(number(&row["belongs_to_collection"]["id"]));}
        item["logo"]=json!(row["images"]["logos"].as_array().and_then(|rows|rows.iter().find_map(|r|image(&r["file_path"],"w500"))));
        item["genres"]=json!(row["genres"].as_array().into_iter().flatten().filter_map(|r|clean(&r["name"],80)).take(16).collect::<Vec<_>>());
        item["cast"]=json!(row["credits"]["cast"].as_array().into_iter().flatten().filter_map(|r|clean(&r["name"],128)).take(12).collect::<Vec<_>>());
        enrich_credits(&mut item,&row);
        item["related"]=json!(related_titles(&row,kind,id));
        item["trailers"]=json!(title_trailers(&row));
        if kind=="movie"{
            let countries:Vec<_>=row["production_countries"].as_array().into_iter().flatten()
                .filter_map(|country|country["iso_3166_1"].as_str())
                .filter(|code|code.len()==2&&code.bytes().all(|byte|byte.is_ascii_uppercase())).take(16).collect();
            item["productionCountries"]=json!(countries);
        }
        item["runtime"]=json!(row["runtime"].as_u64().or_else(||row["episode_run_time"].as_array().and_then(|a|a.first()).and_then(Value::as_u64)).filter(|n|*n>0&&*n<=1440));
        Ok(json!({"item":item}))
    }
    pub(super) fn reviews(&self,media_type:&str,item_id:&str)->Result<Value>{
        let kind=match media_type{"movie"=>"movie","series"=>"tv",_=>return Err("invalid-resource")};
        let id=self.resolve(kind,item_id)?;
        let raw=self.request(&format!("{kind}/{id}/reviews"),&[])?;
        Ok(json!({"itemId":item_id,"mediaType":media_type,"reviews":review_links(&raw,id)?}))
    }
    pub(super) fn watch_providers(&self,media_type:&str,id:u64)->Result<Value>{
        let kind=kind(media_type)?;
        if id==0||id>9_999_999_999{return Err("invalid-resource");}
        let row=self.request(&format!("{kind}/{id}/watch/providers"),&[])?;
        if number(&row["id"])!=Some(id){return Err("tmdb-response");}
        Ok(json!({"tmdbId":id,"mediaType":media_type,"regions":watch_regions(&row)?}))
    }
    pub(super) fn collection(&self,collection_id:u64,current_id:u64)->Result<Value>{
        if collection_id==0||collection_id>9_999_999_999||current_id==0||current_id>9_999_999_999{return Err("invalid-resource");}
        let row=self.request(&format!("collection/{collection_id}"),&[])?;
        collection_context(&row,collection_id,current_id)
    }
    pub(super) fn season(&self,id:u64,season:u32)->Result<Value>{
        if id==0||id>9_999_999_999||season>1000{return Err("invalid-resource");}
        let row=self.request(&format!("tv/{id}/season/{season}"),&[])?;
        if row["season_number"].as_u64()!=Some(season as u64){return Err("tmdb-response");}
        let episodes:Vec<_>=row["episodes"].as_array().ok_or("tmdb-response")?.iter().take(500).filter_map(|e|{
            let n=e["episode_number"].as_u64().filter(|n|*n<=10000)?;
            Some(json!({"episode":n,"name":clean(&e["name"],512),"description":clean(&e["overview"],4096),"thumbnail":image(&e["still_path"],"w500"),"runtime":e["runtime"].as_u64().filter(|n|*n>0&&*n<=1440),"tmdbRating":rating(&e["vote_average"])}))
        }).collect();
        Ok(json!({"tmdbId":id,"season":season,"episodes":episodes}))
    }
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn playback_certifications_prefer_theatrical_and_reject_invalid_values(){
        let movie=json!({"release_dates":{"results":[
            {"iso_3166_1":"US","release_dates":[{"type":4,"certification":"R"},{"type":3,"certification":"PG-13","descriptors":["Violence","Strong language"]}]},
            {"iso_3166_1":"GB","release_dates":[{"type":3,"certification":"NR"},{"type":4,"certification":"12"}]},
            {"iso_3166_1":"ZZ","release_dates":[{"type":3,"certification":"http://bad"}]},
            {"iso_3166_1":"bad","release_dates":[{"type":3,"certification":"PG"}]}
        ]}});
        assert_eq!(json!(content_certifications(&movie,"movie")),json!([{"region":"US","rating":"PG-13","descriptors":["Violence","Strong language"]},{"region":"GB","rating":"12","descriptors":[]}]));
        let tv=json!({"content_ratings":{"results":[{"iso_3166_1":"BE","rating":"16+"},{"iso_3166_1":"US","rating":"TV-14"},{"iso_3166_1":"GB","rating":""}]}});
        assert_eq!(json!(content_certifications(&tv,"tv")),json!([{"region":"BE","rating":"16+","descriptors":[]},{"region":"US","rating":"TV-14","descriptors":[]}]));
    }
    #[test]
    fn double_feature_discovery_admits_only_safe_movie_catalogue_arguments(){
        let connection=Connection::default();
        for (genre,country) in [(Some(911),Some("KR")),(Some(53),Some("kr")),(Some(53),Some("K&"))]{
            assert!(connection.film_catalog_with(genre,country,|_,_|panic!("invalid request fetched")).is_err());
        }
        let result=connection.film_catalog_with(Some(53),Some("KR"),|path,query|{
            assert_eq!(path,"discover/movie");
            assert!(query.contains(&("with_origin_country","KR".to_owned())));
            assert!(query.contains(&("with_genres","53".to_owned())));
            Ok(json!({"results":[{"id":21,"title":"Thriller","genre_ids":[53],"adult":false,"poster_path":"/film.jpg"},
                {"id":22,"title":"Wrong genre","genre_ids":[35],"adult":false,"poster_path":"/film.jpg"},
                {"id":23,"title":"Adult","genre_ids":[53],"adult":true,"poster_path":"/film.jpg"}]}))
        }).unwrap();
        assert_eq!(result["items"].as_array().unwrap().len(),1);
        assert_eq!(result["items"][0]["id"],"tmdb:movie:21");
    }
    #[test]
    fn trailers_rank_validate_and_deduplicate_exact_video_ids(){
        let row=json!({"videos":{"results":[
            {"site":"YouTube","type":"Teaser","official":true,"key":"teaser00001"},
            {"site":"YouTube","type":"Trailer","official":false,"key":"trailer0001"},
            {"site":"YouTube","type":"Trailer","official":true,"key":"official001","name":"Official trailer"},
            {"site":"YouTube","type":"Trailer","official":false,"key":"official001"},
            {"site":"Vimeo","type":"Trailer","key":"ignored0001"},
            {"site":"YouTube","type":"Clip","key":"ignored0002"},
            {"site":"YouTube","type":"Trailer","key":"bad/key0001"},
            {"site":"YouTube","type":"Trailer","key":"short"}
        ]}});
        let trailers=title_trailers(&row);
        assert_eq!(trailers.iter().map(|r|r["id"].as_str().unwrap()).collect::<Vec<_>>(),vec!["official001","trailer0001","teaser00001"]);
        assert_eq!(trailers[0]["name"],"Official trailer");
        assert!(title_trailers(&json!({})).is_empty());
    }
    #[test]
    fn popular_home_requires_real_backdrops_and_preserves_provider_order(){
        let raw=json!({"results":[
            {"id":9,"title":"First","backdrop_path":"/first.jpg"},
            {"id":9,"title":"Duplicate","backdrop_path":"/dup.jpg"},
            {"id":4,"title":"Portrait only","poster_path":"/poster.jpg"},
            {"id":3,"title":"Private image","backdrop_path":"https://example.org/private.jpg"},
            {"id":2,"title":"Adult","adult":true,"backdrop_path":"/adult.jpg"},
            {"id":8,"title":"Wrong type","media_type":"tv","backdrop_path":"/wrong.jpg"},
            {"id":7,"title":"Second","backdrop_path":"/second.jpg"}
        ]});
        let result=popular_items(&raw,"movie").unwrap();
        assert_eq!(result["mediaType"],"movie");
        let items=result["items"].as_array().unwrap();
        assert_eq!(items.len(),2);
        assert_eq!(items[0]["id"],"tmdb:movie:9");
        assert_eq!(items[1]["background"],"https://image.tmdb.org/t/p/w1280/second.jpg");
        assert!(popular_items(&raw,"anime").is_err());
        assert!(popular_items(&json!({}),"movie").is_err());
        let shows=popular_items(&json!({"results":[{"id":12,"name":"Show","backdrop_path":"/show.jpg"}]}),"series").unwrap();
        assert_eq!(shows["items"][0]["id"],"tmdb:tv:12");
        assert!(Connection::default().popular("series").is_err());
    }
    #[test]
    fn provider_catalog_uses_only_fixed_subscription_routes() {
        let connection=Connection::default();
        for (media_type,path) in [("movie","discover/movie"),("series","discover/tv")] {
            let result=connection.provider_catalog_with(media_type,"prime-video","BE",|actual,query|{
                assert_eq!(actual,path);
                assert_eq!(query,[
                    ("watch_region","BE".to_owned()),("with_watch_providers","9|119|2100".to_owned()),
                    ("with_watch_monetization_types","flatrate".to_owned()),("include_adult","false".to_owned()),
                    ("sort_by","popularity.desc".to_owned()),
                ]);
                Ok(json!({"results":[]}))
            }).unwrap();
            assert_eq!(result,json!({"mediaType":media_type,"provider":"prime-video","region":"BE","items":[]}));
        }
        for (media_type,provider,region) in [
            ("anime.series","netflix","BE"),("movie","8|1796","BE"),("movie","netflix","BE|US"),
            ("movie","netflix","be"),("movie","netflix","../../BE"),("movie","netflix",""),
        ]{
            assert_eq!(connection.provider_catalog_with(media_type,provider,region,|_,_|panic!("invalid request fetched")),Err("invalid-resource"));
        }
        assert_eq!(connection.provider_catalog("series","apple-tv","BE"),Err("tmdb-auth"));
        for (provider,ids) in [
            ("netflix","8|1796"),("hbo-max","1899|384"),("disney-plus","337|122"),("apple-tv","350"),
            ("paramount-plus","531|2303|2304|2616"),("hulu","15"),("peacock","386|387"),
            ("crunchyroll","283|1968"),("mgm-plus","34|583|636|2141|2142"),
            ("starz","43|634|1794|1855"),("shudder","99|204|2049"),
        ]{
            assert_eq!(provider_catalog_ids(provider),Ok(ids));
        }
    }
    #[test]
    fn provider_catalog_keeps_only_safe_bounded_posters_in_rank_order() {
        let mut rows=vec![
            json!({"id":8,"name":"First","adult":false,"poster_path":"/first.jpg","link":"https://example.org/private?token=hidden"}),
            json!({"id":8,"name":"Duplicate","adult":false,"poster_path":"/duplicate.jpg"}),
            json!({"id":6,"name":"Unsafe","adult":false,"poster_path":"https://example.org/private.jpg"}),
            json!({"id":5,"name":"Adult","adult":true,"poster_path":"/adult.jpg"}),
            json!({"id":4,"name":"No adult classification","poster_path":"/unclassified.jpg"}),
            json!({"id":9,"name":"Second","adult":false,"backdrop_path":"/second.jpg"}),
            json!({"id":3,"name":"Wrong type","adult":false,"media_type":"movie","poster_path":"/wrong.jpg"}),
        ];
        rows.extend((20..60).map(|id|json!({"id":id,"name":"Another","adult":false,"poster_path":"/next.jpg"})));
        let result=provider_catalog_items(&json!({"results":rows}),"series","hbo-max","BE").unwrap();
        let items=result["items"].as_array().unwrap();
        // Inspect at most the first page (20 entries), irrespective of payload.
        assert_eq!(items.len(),15);
        assert_eq!(items[0]["id"],"tmdb:tv:8");
        assert_eq!(items[0]["poster"],"https://image.tmdb.org/t/p/w500/first.jpg");
        assert!(items[0]["background"].is_null());
        assert_eq!(items[1]["id"],"tmdb:tv:9");
        assert!(!result.to_string().contains("hidden"));
        assert_eq!(provider_catalog_items(&json!({}),"series","peacock","US"),Err("tmdb-response"));
        let full_page=json!({"results":(20..60).map(|id|json!({"id":id,"title":"Film","adult":false,"poster_path":"/poster.jpg"})).collect::<Vec<_>>()});
        assert_eq!(provider_catalog_items(&full_page,"movie","netflix","BE").unwrap()["items"].as_array().unwrap().len(),18);
    }
    #[test]
    fn discovery_lists_preserve_tmdb_windows_and_genres_use_real_buckets(){
        let connection=Connection::default();
        for (media_type,collection,path) in [
            ("movie","new","movie/now_playing"),("series","new","tv/on_the_air"),
            ("movie","trending","trending/movie/week"),("series","trending","trending/tv/week"),
            ("movie","top","movie/top_rated"),("series","top","tv/top_rated"),
        ]{
            let result=connection.discovery_catalog_with(media_type,collection,|actual,query|{
                assert_eq!(actual,path);
                assert!(query.is_empty());
                Ok(json!({"results":[]}))
            }).unwrap();
            assert_eq!(result,json!({"mediaType":media_type,"collection":collection,"items":[]}));
        }
        for (media_type,collection,path,id) in [
            ("movie","action","discover/movie","28"),("movie","adventure","discover/movie","12"),
            ("series","action","discover/tv","10759"),("series","adventure","discover/tv","10759"),
            ("movie","fantasy","discover/movie","14"),("movie","sci-fi","discover/movie","878"),
            ("series","fantasy","discover/tv","10765"),("series","sci-fi","discover/tv","10765"),
        ]{
            connection.discovery_catalog_with(media_type,collection,|actual,query|{
                assert_eq!(actual,path);
                assert!(query.contains(&("with_genres",id.to_owned())));
                assert!(query.contains(&("include_adult","false".to_owned())));
                assert_eq!(query.contains(&("include_video","false".to_owned())),media_type=="movie");
                Ok(json!({"results":[]}))
            }).unwrap();
        }
        for (media_type,collection) in [("anime.series","anime"),("tv","trending"),("movie","../adult"),("series","")]{
            assert_eq!(connection.discovery_catalog_with(media_type,collection,|_,_|panic!("invalid request fetched")),Err("invalid-resource"));
        }
        assert_eq!(connection.discovery_catalog("movie","anime"),Err("tmdb-auth"));
    }
    #[test]
    fn discovery_tv_keywords_reject_fuzzy_matches_and_do_not_fake_an_empty_shelf(){
        let connection=Connection::default();
        for keyword in ["horror","romance","thriller"]{
            let mut requests=Vec::new();
            let result=connection.discovery_catalog_with("series",keyword,|path,query|{
                requests.push(path.to_owned());
                match path{
                    "search/keyword"=>{
                        assert_eq!(query,[("query",keyword.to_owned())]);
                        Ok(json!({"results":[{"id":11,"name":format!("classic {keyword}")},{"id":42,"name":keyword}]}))
                    }
                    "discover/tv"=>{
                        assert!(query.contains(&("with_keywords","42".to_owned())));
                        assert!(!query.iter().any(|(key,_)|*key=="with_genres"));
                        Ok(json!({"results":[{"id":1,"name":"Show","adult":false,"poster_path":"/show.jpg"}]}))
                    }
                    _=>panic!("unexpected route"),
                }
            }).unwrap();
            assert_eq!(requests,["search/keyword","discover/tv"]);
            assert_eq!(result["items"][0]["id"],"tmdb:tv:1");
        }
        let no_match=connection.discovery_catalog_with("series","horror",|path,_|{
            assert_eq!(path,"search/keyword");
            Ok(json!({"results":[{"id":3,"name":"body horror"}]}))
        }).unwrap();
        assert_eq!(no_match["items"],json!([]));
    }
    #[test]
    fn discovery_anime_checks_japanese_animation_and_only_returns_safe_poster_cards(){
        let connection=Connection::default();
        let anime=|id:u64,name:&str,lang:&str,country:&str,genres:Vec<u32>,adult:bool|json!({
            "id":id,"name":name,"original_language":lang,"origin_country":[country],
            "genre_ids":genres,"adult":adult,"poster_path":"/show.jpg",
        });
        let result=connection.discovery_catalog_with("series","anime",|path,query|{
            assert_eq!(path,"discover/tv");
            for (key,value) in [("with_genres","16"),("with_origin_country","JP"),("with_original_language","ja")]{
                assert!(query.contains(&(key,value.to_owned())));
            }
            Ok(json!({"results":[
                anime(1,"Anime","ja","JP",vec![16,35],false),
                anime(1,"Duplicate","ja","JP",vec![16],false),
                anime(2,"US cartoon","en","US",vec![16],false),
                anime(3,"Japanese live action","ja","JP",vec![35],false),
                anime(4,"Foreign cartoon dubbed in Japanese","ja","US",vec![16],false),
                anime(5,"Adult anime","ja","JP",vec![16],true),
            ]}))
        }).unwrap();
        let list=result["items"].as_array().unwrap();
        assert_eq!(list.len(),1);
        assert_eq!(list[0]["id"],"tmdb:tv:1");
        assert!(list[0]["background"].is_null());
        let film=connection.discovery_catalog_with("movie","anime",|path,_|{
            assert_eq!(path,"discover/movie");
            Ok(json!({"results":[{"id":21,"title":"Film","genre_ids":[16],"original_language":"ja",
                "adult":false,"poster_path":"/film.jpg"}]}))
        }).unwrap();
        assert_eq!(film["items"][0]["id"],"tmdb:movie:21");
    }
    #[test]
    fn asian_drama_featured_uses_recent_episode_popularity_without_changing_catalogue(){
        let connection=Connection::default();
        let today=time::Date::from_calendar_date(2026,time::Month::December,22).unwrap();
        let raw=json!({"page":1,"total_pages":4,"results":[]});
        for featured in [None,Some(today)]{
            let result=connection.asian_drama_with("KR",1,featured,|path,query|{
                assert_eq!(path,"discover/tv");
                for (key,value) in [("with_origin_country","KR"),("with_genres","18"),("without_genres","16"),("sort_by","popularity.desc")]{
                    assert!(query.contains(&(key,value.into())));
                }
                for (key,date) in [("air_date.gte","2026-09-23"),("air_date.lte","2026-12-22"),("first_air_date.lte","2026-12-22")]{
                    assert_eq!(query.iter().find(|(k,_)|*k==key).map(|(_,value)|value.as_str()),featured.map(|_|date));
                }
                Ok(raw.clone())
            }).unwrap();
            assert_eq!(result["nextPage"],if featured.is_some(){Value::Null}else{json!(2)});
        }
        assert!(connection.asian_drama_with("KR",2,Some(today),|_,_|panic!("featured must not paginate")).is_err());
    }
    #[test]
    fn asian_drama_is_bounded_and_checks_exact_country_separately_from_language(){
        let drama=|id:u64,country:&str,lang:&str,genres:Vec<u32>,adult:bool|json!({
            "id":id,"name":"Same title","original_name":"原題","origin_country":[country],
            "genre_ids":genres,"original_language":lang,"adult":adult,"poster_path":"/drama.jpg",
        });
        let mut movie=drama(8,"TW","zh",vec![18],false);
        movie["media_type"]=json!("movie");
        let raw=json!({"page":2,"total_pages":100,"results":[
            drama(1,"TW","ja",vec![18,9648],false),
            drama(3,"CN","zh",vec![18],false),
            drama(4,"TW","zh",vec![18,16],false),
            drama(5,"TW","zh",vec![9648],false),
            drama(2,"TW","zh",vec![18],false),
            drama(2,"TW","zh",vec![18],false),
            drama(6,"TW","zh",vec![18],true),
            drama(7,"TW","invalid",vec![18],false),movie,
        ]});
        let result=asian_drama_items(&raw,"TW",2).unwrap();
        assert_eq!(result["nextPage"],3);
        let items=result["items"].as_array().unwrap();
        assert_eq!(items.len(),2);
        assert_eq!(items[0]["id"],"tmdb:tv:1");
        assert_eq!(items[0]["originCountry"],"TW");
        assert_eq!(items[0]["originalLanguage"],"ja");
        assert_eq!(items[1]["id"],"tmdb:tv:2");
        assert_eq!(items[1]["poster"],"https://image.tmdb.org/t/p/w500/drama.jpg");
        assert!(asian_drama_items(&raw,"TW",1).is_err());
        assert!(asian_drama_items(&raw,"TW|CN",2).is_err());
        assert_eq!(asian_drama_scope("JP",6),Err("invalid-resource"));
        assert_eq!(asian_drama_scope("IN",1),Ok(()));
        let indian=asian_drama_items(&json!({"page":1,"total_pages":1,"results":[{"id":811,"name":"Tamil drama","origin_country":["IN"],"original_language":"ta","genre_ids":[18,9648],"adult":false}]}),"IN",1).unwrap();
        assert_eq!(indian["items"][0]["originalLanguage"],"ta");
        assert_eq!(indian["items"][0]["genreIds"],json!([18,9648]));
        assert!(asian_drama_items(&json!({"page":5,"total_pages":500,"results":[]}),"TW",5).unwrap()["nextPage"].is_null());
        assert!(asian_drama_items(&json!({"page":1,"total_pages":0,"results":[]}),"JP",1).unwrap()["nextPage"].is_null());
    }
    #[test]
    fn watch_regions_preserve_country_and_mode_without_private_links(){
        let data=json!({"results":{"BE":{"link":"https://example.invalid/private?token=private-fixture","flatrate":[
            {"provider_id":7,"provider_name":"Example Plus","logo_path":"/logo.png"},
            {"provider_id":7,"provider_name":"Duplicate"},
            {"provider_id":8,"provider_name":"Example Rental","logo_path":"https://example.invalid/private"},
            {"provider_id":9,"provider_name":"token=private-fixture"}],"rent":[{"provider_id":7,"provider_name":"Example Plus"}]},
            "US":{"buy":[{"provider_id":10,"provider_name":"Example Store"}]},
            "bad":{"free":[{"provider_id":1,"provider_name":"Invalid country"}]},"FR":{"free":[]}}});
        let regions=watch_regions(&data).unwrap();
        assert_eq!(regions.len(),2);
        let be=regions.iter().find(|region|region["country"]=="BE").unwrap();
        assert_eq!(be["providers"]["flatrate"].as_array().unwrap().len(),2);
        assert_eq!(be["providers"]["flatrate"][0]["logo"],"https://image.tmdb.org/t/p/w92/logo.png");
        assert!(be["providers"]["flatrate"][1]["logo"].is_null());
        assert_eq!(be["providers"]["rent"][0]["id"],7);
        assert!(!json!(regions).to_string().contains("private-fixture"));
        assert!(watch_regions(&json!({"results":[]})).is_err());
    }
    #[test]
    fn collection_requires_membership_and_orders_only_distinct_movies(){
        let row=json!({"id":10,"name":"Example franchise","parts":[
            {"id":1,"title":"Current","media_type":"movie"},
            {"id":3,"title":"Later","release_date":"2020-01-01"},
            {"id":2,"name":"Earlier","media_type":"movie","release_date":"2000-01-01","poster_path":"/early.jpg"},
            {"id":2,"title":"Duplicate"},{"id":4,"title":"Series","media_type":"tv"},
            {"id":5,"title":"Adult","adult":true},{"id":6,"title":"Undated"}]});
        let result=collection_context(&row,10,1).unwrap();
        assert_eq!(result["name"],"Example franchise");
        let ids:Vec<_>=result["items"].as_array().unwrap().iter().map(|item|item["id"].as_str().unwrap()).collect();
        assert_eq!(ids,vec!["tmdb:movie:2","tmdb:movie:3","tmdb:movie:6"]);
        assert_eq!(result["items"][0]["name"],"Earlier");
        assert!(collection_context(&row,10,99).is_err());
        assert!(collection_context(&row,11,1).is_err());
    }
    #[test]
    fn metadata_rejects_private_image_paths_and_wrong_kinds(){
        assert_eq!(image(&json!("/cover.jpg"),"w500").as_deref(),Some("https://image.tmdb.org/t/p/w500/cover.jpg"));
        assert!(image(&json!("https://private.example/key"),"w500").is_none());
        assert!(image(&json!("/cover.jpg?token=private"),"w500").is_none());
        assert!(summary(&json!({"id":1,"title":"Hidden","adult":true}),"movie").is_none());
        let row=summary(&json!({"id":123,"name":"Series","backdrop_path":"/scene.jpg"}),"tv").unwrap();
        assert_eq!(row["id"],"tmdb:tv:123");
    }
    #[test]
    fn credits_keep_verified_portraits_and_roles(){
        let mut item=json!({});
        enrich_credits(&mut item,&json!({"tagline":"A verified tagline","credits":{"cast":[{"id":1,"name":"Actor","character":"Lead","profile_path":"/face.jpg"},{"id":1,"name":"Duplicate"},{"id":2,"name":"Second","profile_path":"https://private.example/key"}],"crew":[{"name":"Director","job":"Director"},{"name":"Writer","job":"Screenplay"},{"name":"Writer","job":"Story"}]}}));
        assert_eq!(item["castMembers"].as_array().unwrap().len(),2);
        assert_eq!(item["castMembers"][0]["portrait"],"https://image.tmdb.org/t/p/w185/face.jpg");
        assert!(item["castMembers"][1]["portrait"].is_null());
        assert_eq!(item["crewCredits"][1]["names"],json!(["Writer"]));
        assert_eq!(item["tagline"],"A verified tagline");
    }
    #[test]
    fn related_titles_use_exact_kind_and_order_with_safe_artwork(){
        let row=json!({"recommendations":{"results":[
            {"id":1,"title":"Self","poster_path":"/self.jpg"},
            {"id":2,"title":"First","poster_path":"/first.jpg","vote_average":7.4},
            {"id":2,"title":"Duplicate","poster_path":"/dup.jpg"},
            {"id":3,"title":"Adult","adult":true,"poster_path":"/adult.jpg"},
            {"id":4,"title":"Invalid art","poster_path":"https://private.example/path"},
            {"id":5,"title":"Wrong kind","media_type":"tv","poster_path":"/wrong.jpg"},
            {"id":6,"title":"Second","poster_path":"/second.jpg"}
        ]},"similar":{"results":[{"id":7,"title":"Fallback","poster_path":"/fallback.jpg"}]}});
        let related=related_titles(&row,"movie",1);
        assert_eq!(related.iter().map(|r|r["id"].as_str().unwrap()).collect::<Vec<_>>(),vec!["tmdb:movie:2","tmdb:movie:6"]);
        assert_eq!(related[0]["tmdbRating"],json!(7.4));
        let fallback=related_titles(&json!({"recommendations":{"results":[{"id":1,"name":"Self"}]},"similar":{"results":[{"id":8,"name":"Similar series","poster_path":"/series.jpg"}]}}),"tv",1);
        assert_eq!(fallback[0]["id"],"tmdb:tv:8");
        let many=(2..=40).map(|id|json!({"id":id,"title":"Film","poster_path":"/film.jpg"})).collect::<Vec<_>>();
        assert_eq!(related_titles(&json!({"recommendations":{"results":many}}),"movie",1).len(),18);
        assert!(related_titles(&json!({}),"movie",1).is_empty());
    }
    #[test]
    fn playback_identity_requires_exact_tmdb_id_and_valid_imdb_alias(){
        assert_eq!(identity_response(&json!({"id":7,"imdb_id":"tt123"}),"tv",7).unwrap(),json!({"itemId":"tmdb:tv:7","mediaType":"series","imdbId":"tt123"}));
        assert_eq!(identity_response(&json!({"id":8,"imdb_id":"tt123"}),"movie",7),Err("tmdb-response"));
        assert!(identity_response(&json!({"id":7,"imdb_id":"not-an-imdb-id"}),"movie",7).unwrap()["imdbId"].is_null());
    }
    const FIXTURE:&str="00000000000000000000000000000000";
    #[test]
    fn only_verified_v3_keys_are_saved(){
        let mut connection=Connection::default();
        assert_eq!(connection.connect_with("invalid".into(),|_|panic!("invalid key requested")),Err("tmdb-auth"));
        assert_eq!(connection.connect_with(FIXTURE.into(),|_|Err("tmdb-auth")),Err("tmdb-auth"));
        assert_eq!(connection.connect_with(FIXTURE.into(),|_|Ok(json!({"success":true}))),Err("tmdb-response"));
        assert!(!connection.connected());
        connection.connect_with(FIXTURE.into(),|key|{
            assert_eq!(key,FIXTURE);
            Ok(json!({"images":{"secure_base_url":"https://image.tmdb.org/t/p/","poster_sizes":["w500","original"]}}))
        }).unwrap();
        assert!(connection.connected());
        assert_eq!(connection.saved_key().as_deref(),Some(FIXTURE));
        assert_eq!(connection.connect_with("11111111111111111111111111111111".into(),|_|Err("tmdb-auth")),Err("tmdb-auth"));
        assert_eq!(connection.saved_key().as_deref(),Some(FIXTURE));
        connection.disconnect();assert!(!connection.connected());
    }
    #[test]
    fn configuration_rejects_other_artwork_origins(){
        assert!(!valid_configuration(&json!({"images":{"secure_base_url":"https://example.invalid/","poster_sizes":["w500"]}})));
        assert!(Connection::restored(Some("invalid".into())).is_err());
    }
}
