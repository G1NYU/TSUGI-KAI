//! User-configured poster templates. The remote URL (including credentials)
//! stays in the encrypted native profile and is never returned to the WebView.
use super::super::{encode,MAX_URL};
use base64::{Engine as _, engine::general_purpose::{URL_SAFE, URL_SAFE_NO_PAD}};
use flate2::read::DeflateDecoder;
use std::collections::BTreeMap;
use std::io::Read;
use url::{Host,Url};

const FIELDS:[&str;8]=["type","id","imdb_id","tmdb_id","mal_id","kitsu_id","anilist_id","shape"];
const EXAMPLE:[&str;8]=["movie","tt1234567","tt1234567","123","12","34","56","poster"];

#[derive(Clone)]
pub(in crate::stremio) struct Pattern{raw:String,origin:Url}

fn numeric(value:&str)->bool{
    !value.is_empty()&&value.len()<=10&&!value.starts_with('0')&&value.bytes().all(|b|b.is_ascii_digit())
}
fn imdb(value:&str)->bool{
    value.strip_prefix("tt").is_some_and(|id|!id.is_empty()&&id.len()<=12&&id.bytes().all(|b|b.is_ascii_digit()))
}
fn primary(value:&str,media_type:&str)->bool{
    if imdb(value){return true;}
    if let Some(id)=value.strip_prefix("tmdb:"){
        if let Some(id)=id.strip_prefix("movie:"){return media_type=="movie"&&numeric(id);}
        if let Some(id)=id.strip_prefix("tv:"){return media_type=="series"&&numeric(id);}
        return numeric(id);
    }
    ["mal:","kitsu:","anilist:"].iter().any(|prefix|value.strip_prefix(*prefix).is_some_and(numeric))
}
fn identity_parts(parts:&[&str])->bool{
    (parts.len()==7||parts.len()==8&&parts[7]=="landscape")&&matches!(parts[0],"movie"|"series")&&
        (parts[1]=="-"||primary(parts[1],parts[0]))&&
        (parts[2]=="-"||imdb(parts[2]))&&
        parts[3..7].iter().all(|part|*part=="-"||numeric(part))&&
        parts[1..7].iter().any(|part|*part!="-")
}
fn token_valid(token:&str)->bool{token.len()==32&&token.bytes().all(|b|b.is_ascii_hexdigit())}
pub fn valid_request(request:&str)->bool{
    if request.len()>256{return false;}
    let parts:Vec<_>=request.split('/').collect();
    token_valid(parts[0])&&(parts.len()==1||identity_parts(&parts[1..]))
}

fn public_https(url:&Url)->bool{
    let Some(Host::Domain(host))=url.host()else{return false;};
    url.scheme()=="https"&&host.contains('.')&&!host.ends_with(".")&&
        !host.ends_with(".local")&&!host.ends_with(".localhost")&&
        url.username().is_empty()&&url.password().is_none()&&url.fragment().is_none()
}

/// Posters+ Trending links carry rendering preferences as a Base64URL query.
/// Interpret only the documented route on the official host and never fetch
/// or install the manifest as part of saving an image template.
fn posters_plus_template(url:&Url)->Option<String>{
    if !public_https(url)||url.host_str()!=Some("postersplus.cc")||url.port().is_some()||url.query().is_some(){return None;}
    let segments:Vec<_>=url.path_segments()?.collect();
    let ["trending", options @ .., "manifest.json"]=segments.as_slice() else{return None;};
    if options.len()>4{return None;}
    let (mut cfg,mut list,mut shape,mut access)=(None,None,None,None);
    for &segment in options {
        if let Some(value)=segment.strip_prefix("cfg-"){
            if value.is_empty()||value.len()>8192||cfg.replace(value).is_some(){return None;}
        }else if let Some(value)=segment.strip_prefix("tl-"){
            if value.is_empty()||value.len()>512||!value.bytes().all(|b|b.is_ascii_alphanumeric()||b",:._-".contains(&b))||list.replace(value).is_some(){return None;}
        }else if let Some(value)=segment.strip_prefix("sh-"){
            if value.is_empty()||value.len()>256||!value.bytes().all(|b|b.is_ascii_alphanumeric()||b",:._-".contains(&b))||shape.replace(value).is_some(){return None;}
        }else if segment.is_empty()||segment.len()>512||!segment.bytes().all(|b|b.is_ascii_alphanumeric()||b"-_.~".contains(&b))||access.replace(segment).is_some(){return None;}
    }
    let mut settings=BTreeMap::new();
    if let Some(cfg)=cfg{
        let query=URL_SAFE_NO_PAD.decode(cfg).or_else(|_|URL_SAFE.decode(cfg)).ok()?;
        if !query.is_ascii()||query.iter().any(|b|b.is_ascii_control()){return None;}
        for (key,value) in url::form_urlencoded::parse(&query){
            if key.is_empty()||key.len()>100||!key.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_')||
                value.len()>1024||value.contains('\u{fffd}')||value.chars().any(char::is_control){return None;}
            if matches!(key.as_ref(),"id"|"tmdb_id"|"imdb_id"|"type"|"stremio_id"|"anilist_id"|"kitsu_id"|"mal_id"|"access_key"|"shape"){continue;}
            if settings.len()>=200||settings.insert(key.into_owned(),value.into_owned()).is_some(){return None;}
        }
    }
    if let Some(value)=list{settings.insert("trending_list".into(),value.into());}
    if let Some(value)=access{settings.insert("access_key".into(),value.into());}
    let mut template=String::from("https://postersplus.cc/poster?tmdb_id={tmdb_id?}&imdb_id={imdb_id?}&stremio_id={id?}&mal_id={mal_id?}&anilist_id={anilist_id?}&kitsu_id={kitsu_id?}&type={type}&shape={shape}");
    for (key,value) in settings{template.push('&');template.push_str(&key);template.push('=');template.push_str(&encode(&value));}
    (template.len()<=MAX_URL).then_some(template)
}

/// BetterPosters' configurator packs both catalog/account options and artwork
/// options. Import only the styling supported by its independent IMDb route.
fn better_posters_template(url:&Url)->Option<String>{
    if !public_https(url)||url.host_str()!=Some("btttr.cc")||url.port().is_some()||url.query().is_some(){return None;}
    let segments:Vec<_>=url.path_segments()?.collect();
    let [token,"manifest.json"]=segments.as_slice() else{return None;};
    if token.is_empty()||token.len()>MAX_URL{return None;}
    let packed=URL_SAFE_NO_PAD.decode(token).ok()?;
    const LIMIT:usize=64*1024;
    let mut decoded=Vec::new();
    DeflateDecoder::new(packed.as_slice()).take((LIMIT+1) as u64).read_to_end(&mut decoded).ok()?;
    if decoded.len()>LIMIT{return None;}
    let config:serde_json::Value=serde_json::from_slice(&decoded).ok()?;
    if !config.get("catalogs")?.is_array(){return None;}
    let p=config.get("poster").unwrap_or(&serde_json::Value::Null);
    let flag=|name,default|p.get(name).and_then(serde_json::Value::as_bool).unwrap_or(default);
    let mut variant=match (flag("showGenre",true),flag("showRating",true)){
        (true,true)=>String::new(),(true,false)=>"g".into(),(false,true)=>"r".into(),(false,false)=>"n".into()
    };
    if flag("qualityTags",false){variant.push('q');}
    if flag("ageRating",false){variant.push('a');}
    if !variant.is_empty(){variant.insert(0,'-');}
    let mut template=format!("https://btttr.cc/poster{variant}/imdb/poster-default/{{imdb_id}}.jpg");
    let mut query=url::form_urlencoded::Serializer::new(String::new());
    if !flag("trendTags",p.get("top").and_then(serde_json::Value::as_str)!=Some("none")){query.append_pair("tag","none");}
    if let Some(lang)=p.get("lang").and_then(serde_json::Value::as_str).filter(|lang|*lang!="en"){
        let valid=|part:&str|part.len()==2&&part.bytes().all(|b|b.is_ascii_alphabetic());
        if valid(lang)||lang.split_once('-').is_some_and(|(a,b)|valid(a)&&valid(b)){query.append_pair("lang",lang);}
    }
    if let Some(source)=p.get("ratingSource").and_then(serde_json::Value::as_str).filter(|s|matches!(*s,"IM"|"TM"|"RT"|"MC"|"TR"|"LB"|"RE")){
        query.append_pair("rs",source);
    }
    let query=query.finish();
    if !query.is_empty(){template.push('?');template.push_str(&query);}
    Some(template)
}
fn substitute(raw:&str,values:&[&str;8])->Option<String>{
    let mut rest=raw;
    let mut output=String::with_capacity(raw.len());
    let mut title=false;
    while let Some(index)=rest.find('{'){
        let (prefix,token)=rest.split_at(index);
        if prefix.contains('}'){return None;}
        output.push_str(prefix);
        let end=token.find('}')?;
        let key=&token[1..end];
        let (key,optional)=key.strip_suffix('?').map_or((key,false),|name|(name,true));
        let field=FIELDS.iter().position(|name|*name==key)?;
        if (1..=6).contains(&field){title=true;}
        let value=values[field];
        if value=="-"{if !optional{return None;}}else{output.push_str(&encode(value));}
        rest=&token[end+1..];
    }
    if !title||rest.contains('}'){return None;}
    output.push_str(rest);
    (output.len()<=MAX_URL).then_some(output)
}
impl Pattern{
    pub(in crate::stremio) fn parse(input:&str)->Option<Self>{
        let raw=input.trim();
        if raw.len()>MAX_URL||raw.chars().any(|c|c.is_control()||c.is_whitespace())||raw.contains('\\'){return None;}
        let converted=if !raw.contains(['{','}']){
            let url=Url::parse(raw).ok()?;
            Some(posters_plus_template(&url).or_else(||better_posters_template(&url))?)
        }else{None};
        let raw=converted.as_deref().unwrap_or(raw);
        // Placeholders may substitute only path/query values, never an origin.
        let authority=raw.strip_prefix("https://")?.split(['/', '?', '#']).next()?;
        if authority.contains(['{','}']){return None;}
        let example=Url::parse(&substitute(raw,&EXAMPLE)?).ok()?;
        if !public_https(&example){return None;}
        let origin=Url::parse(&example.origin().ascii_serialization()).ok()?;
        Some(Self{raw:raw.to_owned(),origin})
    }
    pub(in crate::stremio) fn saved(&self)->String{self.raw.clone()}
    pub(super) fn same(&self,other:&Self)->bool{self.raw==other.raw}
    pub(super) fn resolve(&self,parts:&[&str])->Option<(Url,Url)>{
        if !identity_parts(parts){return None;}
        let shape=parts.get(7).copied().unwrap_or("poster");
        if shape=="landscape"&&!self.raw.contains("{shape}"){return None;}
        let values=[parts[0],parts[1],parts[2],parts[3],parts[4],parts[5],parts[6],shape];
        let mut url=Url::parse(&substitute(&self.raw,&values)?).ok()?;
        if !public_https(&url)||url.origin()!=self.origin.origin(){return None;}
        // Omit empty optional identity fields emitted by provider configurators,
        // preserving all other user-supplied configuration values.
        let pairs:Vec<_>=url.query_pairs().map(|(key,value)|(key.into_owned(),value.into_owned())).collect();
        let omit=|key:&str,value:&str|value.is_empty()&&matches!(key,"id"|"stremio_id"|"imdb_id"|"tmdb_id"|"mal_id"|"kitsu_id"|"anilist_id");
        if pairs.iter().any(|(k,v)|omit(k,v)){
            url.set_query(None);
            let kept:Vec<_>=pairs.iter().filter(|(k,v)|!omit(k,v)).collect();
            if !kept.is_empty(){url.query_pairs_mut().extend_pairs(kept.into_iter().map(|(k,v)|(k,v)));}
        }
        Some((url,self.origin.clone()))
    }
    pub(super) fn allows_redirect(&self,url:&Url)->bool{public_https(url)&&url.origin()==self.origin.origin()}
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn posters_plus_trending_settings_fill_exact_title_and_card_shape(){
        let cfg=URL_SAFE_NO_PAD.encode(b"pc=stremio_desktop_web&mdblist_key=fixture-private&sp=trending%2Ctrending_broad&_sp=trending&imdb_id=tt1234567&shape=ignored");
        let input=format!("https://postersplus.cc/trending/fixture-access/tl-m:tmdb/sh-m/cfg-{cfg}/manifest.json");
        let p=Pattern::parse(&input).unwrap();
        let (url,origin)=p.resolve(&["series","mal:16498","-","-","16498","-","-","landscape"]).unwrap();
        let query:BTreeMap<_,_>=url.query_pairs().collect();
        assert_eq!(origin.as_str(),"https://postersplus.cc/");
        assert_eq!(url.path(),"/poster");
        assert_eq!(query.get("shape").unwrap(),"landscape");
        assert_eq!(query.get("mal_id").unwrap(),"16498");
        assert_eq!(query.get("mdblist_key").unwrap(),"fixture-private");
        assert_eq!(query.get("access_key").unwrap(),"fixture-access");
        assert_eq!(query.get("trending_list").unwrap(),"m:tmdb");
        assert_eq!(query.get("sp").unwrap(),"trending,trending_broad");
        assert!(!query.contains_key("imdb_id"));
        let (portrait,_)=Pattern::parse(&p.saved()).unwrap().resolve(&["movie","tt0167260","tt0167260","-","-","-","-"]).unwrap();
        assert_eq!(portrait.query_pairs().find(|(k,_)|k=="shape").unwrap().1,"poster");
        assert!(Pattern::parse(&input.replace("postersplus.cc","example.com")).is_none());
        assert!(Pattern::parse("https://postersplus.cc/trending/cfg-A/manifest.json").is_none());
        assert!(Pattern::parse("https://postersplus.cc/trending/cfg-YQ/cfg-Yg/manifest.json").is_none());
        assert!(Pattern::parse("https://postersplus.cc/other/manifest.json").is_none());
        assert!(!valid_request("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/movie/-/-/-/-/-/-/landscape"));
        assert!(valid_request("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/movie/tt0167260/tt0167260/-/-/-/-/landscape"));
    }
    #[test]
    fn configured_templates_accept_personal_keys_and_resolve_only_title_ids(){
        let raw="https://postersplus.cc/poster?tmdb_id={tmdb_id?}&imdb_id={imdb_id?}&stremio_id={id}&type={type}&shape={shape}&tmdb_key=fixture-private&access_key=fixture-key";
        let pattern=Pattern::parse(raw).unwrap();
        let (url,_)=pattern.resolve(&["movie","tt1234567","tt1234567","-","-","-","-"]).unwrap();
        assert_eq!(url.query_pairs().find(|(k,_)|k=="tmdb_key").unwrap().1,"fixture-private");
        assert!(!url.query_pairs().any(|(k,_)|k=="tmdb_id"));
        assert!(url.as_str().contains("imdb_id=tt1234567"));
        let pattern=Pattern::parse("https://btttr.cc/poster/imdb/poster-default/{imdb_id}.jpg?lang=fr").unwrap();
        assert!(pattern.resolve(&["series","tt1234567","tt1234567","-","-","-","-"]).unwrap().0.path().ends_with("/tt1234567.jpg"));
        assert!(pattern.resolve(&["series","tt1234567","tt1234567","-","-","-","-","landscape"]).is_none());
        assert!(pattern.resolve(&["series","mal:12","-","-","12","-","-"]).is_none());
        for invalid in ["https://{id}.example/poster","https://127.0.0.1/poster/{id}","https://a.local/poster/{id}","http://a.example/poster/{id}","https://a:b@a.example/poster/{id}","https://a.example/poster/{url}","https://a.example/poster/{shape}","https://a.example/poster/{id}#x"]{
            assert!(Pattern::parse(invalid).is_none());
        }
        assert!(!pattern.allows_redirect(&Url::parse("https://other.example/poster/tt123.jpg").unwrap()));
        assert!(!valid_request("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/movie/../tt12/-/-/-/-"));
        assert!(valid_request("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/movie/tt1234567/tt1234567/-/-/-/-"));
    }
    #[test]
    fn better_posters_manifest_imports_only_image_preferences(){
        use flate2::{Compression,write::DeflateEncoder};
        use std::io::Write;
        fn manifest(config:&serde_json::Value)->String{
            let mut deflate=DeflateEncoder::new(Vec::new(),Compression::default());
            deflate.write_all(config.to_string().as_bytes()).unwrap();
            let token=URL_SAFE_NO_PAD.encode(deflate.finish().unwrap());
            format!("https://btttr.cc/{token}/manifest.json")
        }
        let input=manifest(&serde_json::json!({"catalogs":["movie"],"mdblist":"fixture-key","addons":[{"url":"https://example.com/fixture/manifest.json"}],
            "poster":{"showGenre":false,"showRating":true,"qualityTags":true,"ageRating":true,"trendTags":false,"lang":"fr","ratingSource":"TR","progress":true}}));
        let p=Pattern::parse(&input).unwrap();
        assert_eq!(p.saved(),"https://btttr.cc/poster-rqa/imdb/poster-default/{imdb_id}.jpg?tag=none&lang=fr&rs=TR");
        assert_eq!(p.resolve(&["movie","tt0167260","tt0167260","-","-","-","-"]).unwrap().0.path(),"/poster-rqa/imdb/poster-default/tt0167260.jpg");
        assert!(Pattern::parse(&input.replace("btttr.cc","example.com")).is_none());
        assert!(Pattern::parse(&manifest(&serde_json::json!({"catalogs":[],"meta":"x".repeat(65_536)}))).is_none());
        assert!(Pattern::parse("https://btttr.cc/catalog/manifest.json").is_none());
        assert!(Pattern::parse(&manifest(&serde_json::json!({"catalogs":[]}))).unwrap().saved().starts_with("https://btttr.cc/poster/imdb/"));
    }
}
