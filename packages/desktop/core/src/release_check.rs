//! Read-only Tsugi release discovery. No executable download or update apply.
use serde_json::{Value,json};
use std::collections::BTreeMap;
use std::io::Read;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

const API:&str="https://api.github.com/repos/G1NYU/TSUGI-KAI";
const ASSET:&str="Tsugi-Kai-windows-x64.zip"; // earlier stable releases
const INSTALLER:&str="Tsugi-Kai-windows-x64-setup.exe";
const CHECKSUM:&str="SHA256SUMS.txt";
const LIMIT:u64=512*1024;
type ReleaseCache = Mutex<BTreeMap<String, (String, Value)>>;
static CACHE:ReleaseCache=Mutex::new(BTreeMap::new());

pub(crate) fn hex(value:&str,len:usize)->bool{
    value.len()==len&&value.bytes().all(|b|b.is_ascii_digit()||(b'a'..=b'f').contains(&b))
}
fn version(value:&str)->Option<[u32;3]>{
    let mut parts=value.split('.');
    let mut number=||{
        let part=parts.next()?;
        if part.is_empty()||part.len()>9||!part.bytes().all(|b|b.is_ascii_digit())||
            (part.len()>1&&part.starts_with('0')){return None;}
        part.parse().ok()
    };
    let components=[number()?,number()?,number()?];
    parts.next().is_none().then_some(components)
}
pub(crate) fn tag(value:&str)->bool{
    value.strip_prefix('v').and_then(version).is_some()
}
fn build_info(root:&Path)->Option<Value>{
    // The inherited Cargo/workspace version is not a TSUGI release version.
    let file=std::fs::File::open(root.join("BUILD-INFO.json")).ok()?;
    let mut bytes=Vec::new();
    file.take(8193).read_to_end(&mut bytes).ok()?;
    if bytes.len()>8192{return None;}
    let value:Value=serde_json::from_slice(bytes.strip_prefix(&[0xef,0xbb,0xbf]).unwrap_or(&bytes)).ok()?;
    (value["repository"]=="G1NYU/TSUGI-KAI"&&value["commit"].as_str().is_some_and(|sha|hex(sha,40))).then_some(value)
}
pub fn local_identity(root:&Path)->(Option<String>,Option<String>){
    let info=build_info(root);
    let version=info.as_ref().and_then(|row|row["releaseVersion"].as_str())
        .filter(|value|self::version(value).is_some()).map(str::to_owned);
    let commit=info.as_ref().and_then(|row|row["commit"].as_str()).map(str::to_owned);
    (version,commit)
}
fn etag(value:&str)->Option<&str>{
    let quoted=value.strip_prefix("W/").unwrap_or(value);
    let inner=quoted.strip_prefix('"')?.strip_suffix('"')?;
    (value.len()<=256&&inner.bytes().all(|b|b==b'!'||(b'#'..=b'~').contains(&b))).then_some(value)
}
fn fetch(agent:&ureq::Agent,cache:&ReleaseCache,url:&str)->Result<Option<Value>,&'static str>{
    let cached=cache.lock().unwrap_or_else(|e|e.into_inner()).get(url).cloned();
    // Independently bound GitHub's Latest, tag and ancestry requests.
    for attempt in 0..2{
        let mut request=agent.get(url).header("User-Agent","Tsugi-Windows-release-check")
            .header("Accept","application/vnd.github+json");
        if let Some((tag,_))=cached.as_ref(){request=request.header("If-None-Match",tag);}
        let response=match request.call(){
            Ok(response)=>response,
            Err(error)=>{
                if attempt==0&&matches!(error,ureq::Error::Io(_)|ureq::Error::Timeout(_)|ureq::Error::ConnectionFailed){
                    std::thread::sleep(Duration::from_millis(200));
                    continue;
                }
                return Err("Couldn’t reach GitHub. Try again when you’re online.");
            }
        };
        let status=response.status().as_u16();
        let headers=response.headers();
        let response_etag=headers.get("etag").and_then(|v|v.to_str().ok()).and_then(etag);
        match status{
            304=>{
                return match cached{
                    Some((tag,value)) if !headers.contains_key("etag")||response_etag==Some(tag.as_str())=>Ok(Some(value)),
                    _=>Err("GitHub returned an update cache response without matching data. Try again."),
                };
            }
            404=>return Ok(None),
            429=>return Err("GitHub is limiting update checks. Try again later."),
            403 if headers.get("x-ratelimit-remaining").is_some_and(|v|v=="0")||headers.contains_key("retry-after")=>
                return Err("GitHub is limiting update checks. Try again later."),
            502..=504 if attempt==0=>{
                std::thread::sleep(Duration::from_millis(200));
                continue;
            }
            200=>{}
            _=>return Err("GitHub couldn’t complete the update check. Try again."),
        }
        let response_etag=response_etag.map(str::to_owned);
        let mut bytes=Vec::new();
        response.into_body().into_reader().take(LIMIT+1).read_to_end(&mut bytes)
            .map_err(|_|"Couldn’t read the update information. Try again.")?;
        if bytes.len() as u64>LIMIT{return Err("GitHub returned too much update data.");}
        let value:Value=serde_json::from_slice(&bytes).map_err(|_|"GitHub returned invalid update information.")?;
        let mut cache=cache.lock().unwrap_or_else(|e|e.into_inner());
        if let Some(tag)=response_etag{
            if cache.len()>=8&&!cache.contains_key(url){cache.clear();}
            cache.insert(url.to_owned(),(tag,value.clone()));
        }else{cache.remove(url);}
        return Ok(Some(value));
    }
    unreachable!("the final request always returns")
}
fn agent()->ureq::Agent{
    ureq::Agent::config_builder().https_only(true).timeout_global(Some(Duration::from_secs(8)))
        .max_redirects(0).http_status_as_error(false).build().into()
}
fn stable_tag(release:&Value)->Result<&str,&'static str>{
    let name=release["tag_name"].as_str().ok_or("Missing release tag.")?;
    if !tag(name)||release["draft"]!=false||release["prerelease"]!=false||
        release["html_url"]!=format!("https://github.com/G1NYU/TSUGI-KAI/releases/tag/{name}"){
        return Err("Unsupported Tsugi stable release.");
    }
    Ok(name)
}
fn asset<'a>(release:&'a Value,name:&str,tag:&str,max:u64)->Result<&'a Value,&'static str>{
    let rows=release["assets"].as_array().ok_or("Missing release assets.")?;
    if rows.len()>64{return Err("Too many release assets.");}
    let mut matches=rows.iter().filter(|row|row["name"]==name);
    let row=matches.next().ok_or("Missing required release asset.")?;
    if matches.next().is_some()||row["state"]!="uploaded"||
        row["browser_download_url"]!=format!("https://github.com/G1NYU/TSUGI-KAI/releases/download/{tag}/{name}")||
        !row["size"].as_u64().is_some_and(|size|size>0&&size<=max){
        return Err("Invalid Tsugi release asset.");
    }
    Ok(row)
}
fn project_release(release:&Value,reference:&Value,current:Option<String>)->Result<Value,&'static str>{
    let name=stable_tag(release)?;
    if reference["ref"]!=format!("refs/tags/{name}")||reference["object"]["type"]!="commit"{
        return Err("Unsupported release tag reference.");
    }
    let commit=reference["object"]["sha"].as_str().filter(|value|hex(value,40)).ok_or("Invalid release commit.")?;
    // The existing publisher creates lightweight tags pointing at the exact
    // source SHA. Reject an inconsistent or ambiguous published identity.
    if release["target_commitish"]!=commit{return Err("Release tag and source identity disagree.");}
    let rows=release["assets"].as_array().ok_or("Missing release assets.")?;
    // Prefer the installer; fail closed if a present installer is invalid.
    let package_name=if rows.iter().any(|row|row["name"]==INSTALLER){INSTALLER}else{ASSET};
    let package=asset(release,package_name,name,2*1024*1024*1024)?;
    let _=asset(release,CHECKSUM,name,16*1024)?;
    let digest=package["digest"].as_str().and_then(|value|value.strip_prefix("sha256:"))
        .filter(|value|hex(value,64)).ok_or("Missing Windows package digest.")?;
    let notes:String=release["body"].as_str().unwrap_or("").chars()
        .filter(|c|!c.is_control()||matches!(c,'\n'|'\t')).take(12_000).collect();
    let same=current.as_deref()==Some(commit);
    let status=if same{"same-build"}else if current.is_some(){"different-build"}else{"unknown-build"};
    Ok(json!({
        "latestTag":name,"latestCommit":commit,"currentCommit":current,"status":status,
        "packageBytes":package["size"],"packageName":package_name,"sha256":digest,"notes":notes
    }))
}
// Advertise an upgrade only when the stable release is a proven descendant.
// Unpublished, divergent or large comparisons may be unavailable. In that
// case keep the conservative different-build state and the manual release link.
fn is_newer(comparison:&Value,current:&str)->bool{
    comparison["status"]=="ahead" &&
        comparison["base_commit"]["sha"]==current &&
        comparison["merge_base_commit"]["sha"]==current &&
        comparison["behind_by"].as_u64()==Some(0) &&
        comparison["ahead_by"].as_u64().is_some_and(|count|count>0)
}
pub fn check(root:&Path)->Result<Value,&'static str>{
    check_release(&agent(),&CACHE,API,build_info(root).as_ref())
}

fn check_release(agent:&ureq::Agent,cache:&ReleaseCache,api:&str,build:Option<&Value>)->Result<Value,&'static str>{
    let current=build.and_then(|value|value["commit"].as_str()).map(str::to_owned);
    let stamped=build.and_then(|value|value.get("releaseVersion"));
    let current_version=stamped.and_then(Value::as_str).map(|v|v.strip_prefix('v').unwrap_or(v))
        .filter(|v|version(v).is_some());
    let release=fetch(agent,cache,&format!("{api}/releases/latest"))?.ok_or("No published TSUGI update was found.")?;
    let name=stable_tag(&release)?;
    let reference=fetch(agent,cache,&format!("{api}/git/ref/tags/{name}"))?.ok_or("Couldn’t verify the published update tag.")?;
    let mut projected=project_release(&release,&reference,current)?;
    if let Some(current_version)=current_version{projected["currentVersion"]=json!(current_version);}
    let newer_version=match current_version{
        Some(current)=>matches!((version(current),name.strip_prefix('v').and_then(version)),
            (Some(current),Some(latest)) if current<latest),
        None=>stamped.is_none(), // Legacy builds are ordered by exact Git ancestry only.
    };
    if newer_version&&projected["status"]=="different-build"{
        let newer=match (projected["currentCommit"].as_str(),projected["latestCommit"].as_str()){
            (Some(current),Some(latest))=>{
                // GitHub only sends the changed-file patches on the first page.
                let url=format!("{api}/compare/{current}...{latest}?per_page=1&page=2");
                fetch(agent,cache,&url)?.is_some_and(|comparison|is_newer(&comparison,current))
            }
            _=>false,
        };
        if newer{
            projected["status"]=json!("newer-release");
            if projected["packageName"]==INSTALLER{projected["canDownload"]=json!(true);}
        }
    }
    Ok(projected)
}

#[cfg(test)]
mod tests{
    use super::*;
    fn fixture()->(Value,Value){
        let commit="a".repeat(40);
        let release=json!({
            "tag_name":"v0.1.0","draft":false,"prerelease":false,
            "html_url":"https://github.com/G1NYU/TSUGI-KAI/releases/tag/v0.1.0",
            "target_commitish":commit,"body":"Release notes",
            "assets":[
                {"name":ASSET,"state":"uploaded","size":1000,"digest":format!("sha256:{}","b".repeat(64)),
                    "browser_download_url":format!("https://github.com/G1NYU/TSUGI-KAI/releases/download/v0.1.0/{ASSET}")},
                {"name":CHECKSUM,"state":"uploaded","size":88,
                    "browser_download_url":format!("https://github.com/G1NYU/TSUGI-KAI/releases/download/v0.1.0/{CHECKSUM}")}
            ]
        });
        (release,json!({"ref":"refs/tags/v0.1.0","object":{"type":"commit","sha":commit}}))
    }
    #[test]
    fn exact_release_identity_and_unknown_preview_order(){
        let (release,reference)=fixture();
        assert_eq!(project_release(&release,&reference,Some("a".repeat(40))).unwrap()["status"],"same-build");
        assert_eq!(project_release(&release,&reference,Some("c".repeat(40))).unwrap()["status"],"different-build");
        assert_eq!(project_release(&release,&reference,None).unwrap()["status"],"unknown-build");
        assert!(!tag("v0.01.0"));assert!(!tag("v0.1.0-beta"));assert!(!tag("../bad"));
    }
    #[test]
    fn refuses_regular_tsugi_release_channel(){
        let (mut release,reference)=fixture();
        release["html_url"]=json!("https://github.com/G1NYU/TSUGI/releases/tag/v0.1.0");
        assert!(project_release(&release,&reference,None).is_err());
        let (mut release,reference)=fixture();
        release["assets"][0]["name"]=json!("Tsugi-windows-x64-setup.exe");
        release["assets"][0]["browser_download_url"]=json!("https://github.com/G1NYU/TSUGI/releases/download/v0.1.0/Tsugi-windows-x64-setup.exe");
        assert!(project_release(&release,&reference,None).is_err());
    }
    #[test]
    fn installer_only_release_and_legacy_zip_are_supported(){
        let (mut release,reference)=fixture();
        release["assets"][0]["name"]=json!(INSTALLER);
        release["assets"][0]["browser_download_url"]=json!(format!("https://github.com/G1NYU/TSUGI-KAI/releases/download/v0.1.0/{INSTALLER}"));
        assert_eq!(project_release(&release,&reference,Some("a".repeat(40))).unwrap()["packageBytes"],1000);
        let mut bad=release.clone();
        bad["assets"][0]["digest"]=Value::Null;
        assert!(project_release(&bad,&reference,None).is_err());
        let (legacy,_)=fixture();
        bad["assets"].as_array_mut().unwrap().push(legacy["assets"][0].clone());
        assert!(project_release(&bad,&reference,None).is_err());
        assert!(project_release(&legacy,&reference,None).is_ok());
    }
    #[test]
    fn newer_release_requires_proven_ancestry(){
        let current="c".repeat(40);
        let row=json!({"status":"ahead","base_commit":{"sha":current},"merge_base_commit":{"sha":current},"ahead_by":2,"behind_by":0});
        assert!(is_newer(&row,&current));
        for status in ["behind","diverged","identical"]{
            let mut bad=row.clone();bad["status"]=json!(status);assert!(!is_newer(&bad,&current));
        }
        let mut bad=row.clone();bad["merge_base_commit"]["sha"]=json!("a".repeat(40));assert!(!is_newer(&bad,&current));
        let mut bad=row.clone();bad["base_commit"]["sha"]=json!("a".repeat(40));assert!(!is_newer(&bad,&current));
        let mut bad=row.clone();bad["ahead_by"]=json!(0);assert!(!is_newer(&bad,&current));
        let mut bad=row.clone();bad["behind_by"]=json!(1);assert!(!is_newer(&bad,&current));
        assert!(!is_newer(&Value::Null,&current));
    }
    #[test]
    fn rejects_wrong_repository_assets_and_release_identity(){
        let (release,reference)=fixture();
        let mut bad=release.clone();bad["prerelease"]=json!(true);
        assert!(project_release(&bad,&reference,None).is_err());
        let mut bad=release.clone();bad["assets"][0]["browser_download_url"]=json!("https://example.test/evil.zip");
        assert!(project_release(&bad,&reference,None).is_err());
        let mut bad=release.clone();bad["assets"][0]["digest"]=Value::Null;
        assert!(project_release(&bad,&reference,None).is_err());
        let mut bad=reference.clone();bad["object"]["sha"]=json!("c".repeat(40));
        assert!(project_release(&release,&bad,None).is_err());
    }
    // Real loopback HTTP; capture wire headers rather than mocking the cache.
    fn serve(responses:Vec<String>)->(String,std::thread::JoinHandle<Vec<String>>){
        use std::{io::Write,net::TcpListener};
        let listener=TcpListener::bind("127.0.0.1:0").unwrap();
        let base=format!("http://{}",listener.local_addr().unwrap());
        let requests=std::thread::spawn(move||responses.iter().map(|response|{
            let (mut client,_)=listener.accept().unwrap();
            client.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
            let mut request=Vec::new();
            while !request.ends_with(b"\r\n\r\n"){
                let mut byte=[0];
                client.read_exact(&mut byte).unwrap();
                request.push(byte[0]);
                assert!(request.len()<8192);
            }
            client.write_all(response.as_bytes()).unwrap();
            String::from_utf8(request).unwrap().to_ascii_lowercase()
        }).collect());
        (base,requests)
    }
    fn http(status:&str,headers:&str,body:&str)->String{
        format!("HTTP/1.1 {status}\r\nConnection: close\r\n{headers}Content-Length: {}\r\n\r\n{body}",body.len())
    }
    fn test_agent()->ureq::Agent{
        ureq::Agent::config_builder().proxy(None).timeout_global(Some(Duration::from_secs(3)))
            .max_redirects(0).http_status_as_error(false).build().into()
    }
    #[test]
    fn revalidates_only_matching_etag_data(){
        let cache=ReleaseCache::default();
        let (base,requests)=serve(vec![
            http("200 OK","ETag: W/\"latest-1\"\r\n",r#"{"value":1}"#),
            http("304 Not Modified","ETag: W/\"latest-1\"\r\n",""),
            http("304 Not Modified","",""),
            http("304 Not Modified","ETag: \"other\"\r\n",""),
            http("200 OK","",r#"{"value":2}"#),
            http("304 Not Modified","",""),
        ]);
        let agent=test_agent();
        let latest=format!("{base}/latest");
        let other=format!("{base}/tag");
        for _ in 0..2{
            assert_eq!(fetch(&agent,&cache,&latest),Ok(Some(json!({"value":1}))));
        }
        assert!(fetch(&agent,&cache,&other).is_err(),"an ETag does not cross URLs");
        assert!(fetch(&agent,&cache,&latest).is_err(),"a mismatched ETag cannot reuse a body");
        assert_eq!(fetch(&agent,&cache,&latest),Ok(Some(json!({"value":2}))));
        assert!(fetch(&agent,&cache,&latest).is_err(),"a replacement without an ETag invalidates cache");
        let requests=requests.join().unwrap();
        assert!(!requests[0].contains("if-none-match:"));
        assert!(requests[0].contains("user-agent: tsugi-windows-release-check"));
        assert!(requests[1].contains("if-none-match: w/\"latest-1\""));
        assert!(!requests[2].contains("if-none-match:"));
        assert!(!requests[5].contains("if-none-match:"));
    }
    #[test]
    fn retries_transient_status_but_not_rate_limits_or_redirects(){
        let cache=ReleaseCache::default();
        let (base,requests)=serve(vec![
            http("503 Service Unavailable","",""),
            http("200 OK","",r#"{"recovered":true}"#),
            http("403 Forbidden","X-RateLimit-Remaining: 0\r\n",""),
            http("429 Too Many Requests","Retry-After: 30\r\n",""),
            http("302 Found","Location: https://example.invalid/\r\n",""),
            http("404 Not Found","",""),
        ]);
        let agent=test_agent();
        assert_eq!(fetch(&agent,&cache,&base),Ok(Some(json!({"recovered":true}))));
        for _ in 0..2{
            assert_eq!(fetch(&agent,&cache,&base),Err("GitHub is limiting update checks. Try again later."));
        }
        assert!(fetch(&agent,&cache,&base).is_err());
        assert_eq!(fetch(&agent,&cache,&base),Ok(None));
        assert_eq!(requests.join().unwrap().len(),6);
    }
    #[test]
    fn recovers_from_a_dropped_connection(){
        let (base,requests)=serve(vec![
            String::new(),
            http("200 OK","",r#"{"recovered":true}"#),
        ]);
        assert_eq!(fetch(&test_agent(),&ReleaseCache::default(),&base),Ok(Some(json!({"recovered":true}))));
        assert_eq!(requests.join().unwrap().len(),2);
    }
    #[test]
    fn install_requires_canonical_setup_a_newer_version_and_proven_ancestry(){
        let (mut release,reference)=fixture();
        release["assets"][0]["name"]=json!(INSTALLER);
        release["assets"][0]["browser_download_url"]=json!(format!("https://github.com/G1NYU/TSUGI-KAI/releases/download/v0.1.0/{INSTALLER}"));
        let base_commit="c".repeat(40);
        let ancestor=json!({"status":"ahead","base_commit":{"sha":base_commit},"merge_base_commit":{"sha":base_commit},"ahead_by":2,"behind_by":0});
        for (current,query_ahead,ancestor_found,download) in [
            (None,true,true,true),
            (Some("v0.0.9"),true,true,true),
            (Some("v0.1.0"),false,true,false),
            (Some("0.10.0"),false,true,false),
            (Some("v0.02.0"),false,true,false),
            (None,true,false,false),
        ]{
            let mut info=json!({"commit":base_commit});
            if let Some(current)=current{info["releaseVersion"]=json!(current);}
            let mut responses=vec![http("200 OK","",&release.to_string()),http("200 OK","",&reference.to_string())];
            if query_ahead{
                responses.push(if ancestor_found{http("200 OK","",&ancestor.to_string())}
                    else{http("404 Not Found","","")});
            }
            let (host,requests)=serve(responses);
            let result=check_release(&test_agent(),&ReleaseCache::default(),&host,Some(&info)).unwrap();
            assert_eq!(result["canDownload"].as_bool(),download.then_some(true));
            assert_eq!(result["packageName"],INSTALLER);
            assert_eq!(result["currentVersion"].as_str(),current.map(|v|v.trim_start_matches('v')).filter(|v|version(v).is_some()));
            assert_eq!(result["status"],if download{"newer-release"}else{"different-build"});
            let requests=requests.join().unwrap();
            assert_eq!(requests.len(),if query_ahead{3}else{2});
            if query_ahead{
                let target=reference["object"]["sha"].as_str().unwrap();
                assert!(requests[2].starts_with(&format!(
                    "get /compare/{base_commit}...{target}?per_page=1&page=2 http/1.1\r\n"
                )));
            }
        }
        let (legacy,_)=fixture();
        let info=json!({"commit":base_commit});
        let (host,requests)=serve(vec![
            http("200 OK","",&legacy.to_string()),http("200 OK","",&reference.to_string()),
            http("200 OK","",&ancestor.to_string()),
        ]);
        let result=check_release(&test_agent(),&ReleaseCache::default(),&host,Some(&info)).unwrap();
        assert_eq!(result["status"],"newer-release");
        assert_eq!(result["packageName"],ASSET);
        assert!(result.get("canDownload").is_none(),"legacy ZIP never enables executable updates");
        assert_eq!(requests.join().unwrap().len(),3);
        assert_eq!(version("0.10.0"),Some([0,10,0]));
        assert!(version("0.1.0.0").is_none());
        assert!(version("0.1.0-beta.2").is_none());
        assert!(version("0.1.+2").is_none());
    }

}
