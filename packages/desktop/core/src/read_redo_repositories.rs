//! Import the Kotatsu site-directory JSON format into private native storage.
//! The index supplies labels and provenance, NOT a parser identifier or code.
//! Only the verified bundled registry can associate a canonical Reader source.
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Read, Write},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use url::Url;
use crate::{
    read_engines::{RedoMatch, RedoRegistry, RedoRepositoryAction},
    read_runtime::private_storage::CurrentUser,
    stremio::nuvio_broker::Broker,
};

type Result<T> = std::result::Result<T, &'static str>;
const MAX_URL: usize = 2048;
const MAX_INDEX: usize = 1024 * 1024;
const MAX_ROWS: usize = 10_000;
const MAX_REPOS: usize = 8;
const MAX_STATE: usize = 12 * 1024 * 1024;
const INVALID: &str = "Invalid Kotatsu source directory. Expected a JSON object containing sites.";
const URL_INVALID: &str = "Enter a public HTTPS Kotatsu repository URL without credentials, query or fragment.";
const IO_FAILED: &str = "Could not read or save Kotatsu repositories. Existing data was kept.";
const MISSING: &str = "This Kotatsu repository has not been added.";
const FETCH_FAILED: &str = "Could not download the Kotatsu directory. Check the URL and retry.";
const CANCELLED: &str = "Kotatsu repository operation cancelled.";

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Directory { sites: Vec<Site> }

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Site {
    name: String,
    lang: String,
    // These are inert upstream metadata. Some real directories include
    // blank URLs/icons. Never navigate, fetch or execute either field.
    url: String,
    icon: String,
    content_type: String,
    is_broken: bool,
}

fn text_valid(s: &str, limit: usize, empty: bool) -> bool {
    s.len() <= limit * 4 && s.chars().count() <= limit &&
        !s.chars().any(char::is_control) && (empty || !s.trim().is_empty())
}

fn repo_url(raw: &str) -> Result<Url> {
    let raw = raw.trim();
    if raw.is_empty() || raw.len() > MAX_URL || !raw.starts_with("https://")
        || raw.contains('\\') || raw.chars().any(|c| c.is_control() || c.is_whitespace())
        || raw.strip_prefix("https://").and_then(|s| s.split('/').next()).is_some_and(|s| s.contains('@')) {
        return Err(URL_INVALID);
    }
    let url = Url::parse(raw).map_err(|_| URL_INVALID)?;
    if url.scheme() != "https" || url.port_or_known_default() != Some(443) ||
        !url.username().is_empty() || url.password().is_some() ||
        url.query().is_some() || url.fragment().is_some() ||
        url.path() == "/" || url.as_str().len() > MAX_URL {
        return Err(URL_INVALID);
    }
    // Same exact-origin/public-IPv4 policy as the existing native broker.
    // Syntax validation alone is NOT enough; the broker also validates the
    // actual DNS answers used by its HTTPS connector.
    let origin = url.origin().ascii_serialization();
    Broker::from_reviewed_origins(&[origin.as_str()]).map_err(|_| URL_INVALID)?;
    Ok(url)
}

impl Directory {
    fn validate(&self) -> Result<()> {
        if self.sites.is_empty() || self.sites.len() > MAX_ROWS { return Err(INVALID); }
        let mut keys = BTreeSet::new();
        for row in &self.sites {
            if !text_valid(&row.name,500,false) || !text_valid(&row.lang,64,true)
                || !text_valid(&row.url,2048,true) || !text_valid(&row.icon,2048,true)
                || !matches!(row.content_type.as_str(),
                    "MANGA"|"MANHWA"|"MANHUA"|"HENTAI"|"COMICS"|"NOVEL"|"BOOK"|
                    "ONE_SHOT"|"DOUJINSHI"|"IMAGE_SET"|"ARTIST_CG"|"GAME_CG"|"OTHER")
                || !keys.insert((&row.name,&row.lang,&row.url)) {
                return Err(INVALID);
            }
        }
        Ok(())
    }
    fn parse(bytes: &[u8]) -> Result<Self> {
        if bytes.is_empty() || bytes.len() > MAX_INDEX { return Err(INVALID); }
        let value: Self = serde_json::from_slice(bytes).map_err(|_| INVALID)?;
        value.validate()?;
        Ok(value)
    }
}

fn match_site<'a>(registry: &'a RedoRegistry, row: &Site) -> RedoMatch<'a> {
    if row.is_broken {
        RedoMatch::Unsupported
    } else {
        registry.match_site(&row.name, &row.lang, &row.url, &row.content_type)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct State {
    version: u32,
    repositories: BTreeMap<String, Directory>,
}

impl State {
    fn empty() -> Self { Self { version: 1, repositories: BTreeMap::new() } }
    fn validate(&self) -> Result<()> {
        if self.version != 1 || self.repositories.len() > MAX_REPOS { return Err(INVALID); }
        for (url,directory) in &self.repositories {
            if repo_url(url)?.as_str() != url { return Err(INVALID); }
            directory.validate()?;
            if serde_json::to_vec(directory).map_err(|_| INVALID)?.len() > MAX_INDEX { return Err(INVALID); }
        }
        Ok(())
    }
}

fn summary(url: &str, directory: &Directory, matches: &[RedoMatch<'_>]) -> Value {
    let languages: BTreeSet<_> = directory.sites.iter().map(|row| row.lang.as_str()).collect();
    json!({"url":url,"siteCount":directory.sites.len(),"languageCount":languages.len(),
        "matchedCount":matches.iter().filter(|entry| matches!(entry, RedoMatch::Matched(_))).count(),
        "ambiguousCount":matches.iter().filter(|entry| matches!(entry, RedoMatch::Ambiguous)).count(),
        "unsupportedCount":matches.iter().filter(|entry| matches!(entry, RedoMatch::Unsupported)).count(),
        "unmatchedCount":matches.iter().filter(|entry| matches!(entry, RedoMatch::Unmatched)).count()})
}
fn projection(state: &State, selected: Option<&str>, registry: &RedoRegistry) -> Result<Value> {
    let mut repositories = Vec::with_capacity(state.repositories.len());
    let mut projected = Value::Null;
    for (url, directory) in &state.repositories {
        let matches: Vec<_> = directory.sites.iter().map(|row| match_site(registry, row)).collect();
        let summary = summary(url, directory, &matches);
        if selected == Some(url.as_str()) {
            let entries: Vec<_> = directory.sites.iter().zip(matches).map(|(row, matched)| {
                let (parser_id, status) = match matched {
                    RedoMatch::Matched(id) => (Some(id), "matched"),
                    RedoMatch::Ambiguous => (None, "ambiguous"),
                    RedoMatch::Unsupported => (None, "unsupported"),
                    RedoMatch::Unmatched => (None, "unmatched"),
                };
                json!({"name":row.name,"lang":row.lang,"contentType":row.content_type,
                    "upstreamBroken":row.is_broken,"parserId":parser_id,"matchStatus":status})
            }).collect();
            // The renderer receives inert labels, not upstream URLs or icons.
            projected = json!({"summary":summary,"entries":entries});
        }
        repositories.push(summary);
    }
    if selected.is_some() && projected.is_null() { return Err(MISSING); }
    Ok(json!({"repositories":repositories,"selected":projected}))
}

fn private_file(path: &Path) -> Result<()> { CurrentUser::get()?.verify(path,false) }

fn read_state(path: &Path) -> Result<State> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() && meta.file_attributes() & 0x400 == 0 && meta.len() <= MAX_STATE as u64 => (),
        Ok(_) => return Err(IO_FAILED),
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(State::empty()),
        Err(_) => return Err(IO_FAILED),
    }
    private_file(path)?;
    let file = OpenOptions::new().read(true).share_mode(1).custom_flags(0x00200000)
        .open(path).map_err(|_| IO_FAILED)?;
    let meta = file.metadata().map_err(|_| IO_FAILED)?;
    if !meta.is_file() || meta.file_attributes() & 0x400 != 0 || meta.len() > MAX_STATE as u64 { return Err(IO_FAILED); }
    let mut bytes = Vec::new();
    file.take((MAX_STATE+1) as u64).read_to_end(&mut bytes).map_err(|_| IO_FAILED)?;
    if bytes.len() > MAX_STATE { return Err(IO_FAILED); }
    let state: State = serde_json::from_slice(&bytes).map_err(|_| IO_FAILED)?;
    state.validate()?;
    Ok(state)
}

struct Store { root: PathBuf, state: State, _lock: File }
impl Store {
    fn open(root: &Path) -> Result<Self> {
        let root = std::path::absolute(root).map_err(|_| IO_FAILED)?;
        let user = CurrentUser::get()?;
        user.create_root(&root)?;
        user.verify(&root,true)?;
        let lock_path = root.join(".repositories.lock");
        let lock = match OpenOptions::new().read(true).write(true).create_new(true).open(&lock_path) {
            Ok(lock) => lock,
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                private_file(&lock_path)?;
                OpenOptions::new().read(true).write(true).custom_flags(0x00200000)
                    .open(&lock_path).map_err(|_| IO_FAILED)?
            }
            Err(_) => return Err(IO_FAILED),
        };
        private_file(&lock_path)?;
        lock.try_lock().map_err(|_| "Kotatsu repositories are already open in another operation.")?;
        let state = read_state(&root.join("repositories-v1.json"))?;
        Ok(Self { root,state,_lock:lock })
    }

    fn commit(&mut self, next: State) -> Result<()> {
        next.validate()?;
        let bytes = serde_json::to_vec(&next).map_err(|_| IO_FAILED)?;
        if bytes.len() > MAX_STATE { return Err(IO_FAILED); }
        CurrentUser::get()?.verify(&self.root,true)?;
        let path = self.root.join("repositories-v1.json");
        match fs::symlink_metadata(&path) {
            Ok(meta) if meta.is_file() && meta.file_attributes() & 0x400 == 0 => private_file(&path)?,
            Ok(_) => return Err(IO_FAILED),
            Err(error) if error.kind()==ErrorKind::NotFound => (),
            Err(_) => return Err(IO_FAILED),
        }
        let mut nonce = [0u8;16];
        getrandom::fill(&mut nonce).map_err(|_| IO_FAILED)?;
        let suffix: String = nonce.iter().map(|b|format!("{b:02x}")).collect();
        let stage = self.root.join(format!("repositories-{suffix}.pending"));
        let mut file = OpenOptions::new().write(true).create_new(true).open(&stage).map_err(|_| IO_FAILED)?;
        let written = file.write_all(&bytes).and_then(|_|file.sync_all());
        drop(file);
        let result = (|| {
            written.map_err(|_| IO_FAILED)?;
            private_file(&stage)?;
            fs::rename(&stage,&path).map_err(|_| IO_FAILED)
        })();
        if result.is_err() { let _=fs::remove_file(&stage); }
        result?;
        self.state=next;
        Ok(())
    }

    fn handle(&mut self, action: RedoRepositoryAction, stopped: &AtomicBool, registry: &RedoRegistry,
        fetch: impl FnOnce(&Url,&AtomicBool)->Result<Vec<u8>>) -> Result<Value> {
        if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
        let refreshing = matches!(&action, RedoRepositoryAction::Refresh { .. });
        match action {
            RedoRepositoryAction::List => projection(&self.state,None,registry),
            RedoRepositoryAction::Open { url } => projection(&self.state,Some(repo_url(&url)?.as_str()),registry),
            RedoRepositoryAction::Remove { url } => {
                let key=repo_url(&url)?.to_string();
                let mut next=self.state.clone();
                if next.repositories.remove(&key).is_some() { self.commit(next)?; }
                projection(&self.state,None,registry)
            }
            RedoRepositoryAction::Add { url } | RedoRepositoryAction::Refresh { url } => {
                // Add is idempotent and refresh is explicit. They share the
                // same transaction; distinguish the operation before moving it.
                let key=repo_url(&url)?;
                let exists=self.state.repositories.contains_key(key.as_str());
                if refreshing && !exists { return Err(MISSING); }
                if !refreshing && exists { return projection(&self.state,Some(key.as_str()),registry); }
                if !exists && self.state.repositories.len()>=MAX_REPOS { return Err("Kotatsu repository limit reached."); }
                let bytes=fetch(&key,stopped)?;
                let directory=Directory::parse(&bytes)?;
                if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
                let mut next=self.state.clone();
                next.repositories.insert(key.to_string(),directory);
                self.commit(next)?;
                projection(&self.state,Some(key.as_str()),registry)
            }
        }
    }
}

fn download(url: &Url, stopped: &AtomicBool) -> Result<Vec<u8>> {
    let origin=url.origin().ascii_serialization();
    let mut broker=Broker::from_reviewed_origins(&[origin.as_str()]).map_err(|_| URL_INVALID)?;
    // Fixed GET, bounded response, no redirects/proxy/cookies or credentials.
    // Neither the JSON site URLs nor icon URLs are passed to this broker.
    broker.get(url.as_str(),stopped).map_err(|_| FETCH_FAILED)
}

pub fn execute(root: &Path, action: RedoRepositoryAction, stopped: &AtomicBool, registry: &RedoRegistry) -> Result<Value> {
    if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
    Store::open(root)?.handle(action,stopped,registry,download)
}

#[cfg(test)]
mod tests {
    use super::*;
    const URL: &str="https://example.org/kotatsu.json";
    const SAMPLE: &[u8]=br#"{"sites":[{"name":"MangaDex","lang":"all","url":"https://mangadex.org","icon":"","contentType":"MANGA","isBroken":false},{"name":"Original French","lang":"fr","url":"","icon":"","contentType":"COMICS","isBroken":false},{"name":"Original Portuguese","lang":"pt-BR","url":"https://example.org","icon":"https://example.org/icon","contentType":"MANGA","isBroken":true}]}"#;

    fn registry(fixture_duplicate: bool) -> RedoRegistry {
        let make = |id, name, lang, kind, domains: Vec<&str>| json!({"identity":{"kind":"source","engine":"kotatsu-redo","id":id},
            "name":name,"lang":lang,"contentType":kind,"upstreamBroken":false,"domains":domains});
        let mut nodes = vec![
            make("MANGADEX","MangaDex","","MANGA",vec!["mangadex.org"]),
            make("FIXTURE_FR","Original French","fr","COMICS",vec!["reader.example.org","mirror.example.org"]),
            make("FIXTURE_NOVEL","Original Books","en","BOOK",vec!["books.example.org"]),
        ];
        if fixture_duplicate {
            nodes.push(make("FIXTURE_FR2","Original French","fr","COMICS",vec!["reader.example.org"]));
        }
        crate::read_engines::redo_registry(&serde_json::to_vec(&json!({"engine":"kotatsu-redo","apiVersion":2,
            "revision":"d036a84e90","totalCount":nodes.len(),"complete":true,"nodes":nodes})).unwrap()).unwrap()
    }

    #[test]
    fn matches_only_unambiguous_metadata_and_never_adopts_directory_origins() {
        let registry=registry(true);
        assert_eq!(registry.match_site("Original French","fr","https://reader.example.org","COMICS"),RedoMatch::Ambiguous);
        assert_eq!(registry.match_site("Original French","FR","https://mirror.example.org/","COMICS"),RedoMatch::Matched("FIXTURE_FR"));
        assert_eq!(registry.match_site("Original French","en","https://mirror.example.org","COMICS"),RedoMatch::Unmatched);
        assert_eq!(registry.match_site("Original French","fr","https://mirror.example.org","MANGA"),RedoMatch::Unmatched);
        assert_eq!(registry.match_site("Other name","fr","https://mirror.example.org","COMICS"),RedoMatch::Unmatched);
        assert_eq!(registry.match_site("Original French","fr","https://mirror.example.org.invalid","COMICS"),RedoMatch::Unmatched);
        assert_eq!(registry.match_site("Original Books","en","https://books.example.org","BOOK"),RedoMatch::Unsupported);
        assert!(!registry.supports("FIXTURE_NOVEL"));
        assert_eq!(registry.domains("FIXTURE_FR").unwrap(), &["reader.example.org", "mirror.example.org"]);
    }

    #[test]
    fn accepts_the_actual_sites_schema_and_preserves_languages() {
        let registry=registry(false);
        let directory=Directory::parse(SAMPLE).unwrap();
        assert_eq!(directory.sites.len(),3);
        assert_eq!(match_site(&registry,&directory.sites[0]),RedoMatch::Matched("MANGADEX"));
        assert_eq!(match_site(&registry,&directory.sites[1]),RedoMatch::Unmatched);
        let mut fake=directory.sites[0].clone();
        fake.url="https://other.example.org".into();
        assert_eq!(match_site(&registry,&fake),RedoMatch::Unmatched);
        fake=directory.sites[0].clone();
        fake.is_broken=true;
        assert_eq!(match_site(&registry,&fake),RedoMatch::Unsupported);
        let mut state=State::empty();
        state.repositories.insert(URL.into(),directory);
        let data=projection(&state,Some(URL),&registry).unwrap();
        assert_eq!(data["selected"]["summary"]["languageCount"],3);
        assert_eq!(data["selected"]["summary"]["matchedCount"],1);
        assert_eq!(data["selected"]["entries"][2]["lang"],"pt-BR");
        assert!(data["selected"]["entries"][1]["parserId"].is_null());
        assert!(!data.to_string().contains("example.org/icon"));
    }

    #[test]
    fn rejects_executable_manifests_malformed_rows_and_bad_repository_urls() {
        for raw in ["http://example.org/x.json","https://127.0.0.1/x","https://user@example.org/x",
            "https://example.org/x?token=secret","https://example.org/x#section",
            "https://host.local/x","https://example.org:8443/x","file:///tmp/x.json",
            "https://example.org/","https://example.org\\other"] {
            assert!(repo_url(raw).is_err(),"{raw}");
        }
        assert_eq!(repo_url(" https://example.org/kotatsu.json ").unwrap().as_str(),URL);
        assert!(Directory::parse(br#"{"sites":[]}"#).is_err());
        assert!(Directory::parse(br#"{"sites":[],"jar":"https://example.org/file.jar"}"#).is_err());
        assert!(Directory::parse(br#"{"sites":[{"name":"Missing fields"}]}"#).is_err());
        assert!(Directory::parse(&vec![b' ';MAX_INDEX+1]).is_err());
        let mut duplicated=Directory::parse(SAMPLE).unwrap();
        duplicated.sites.push(duplicated.sites[0].clone());
        assert!(duplicated.validate().is_err());
        let mut rows=Vec::new();
        for i in 0..1300 {
            let mut row=duplicated.sites[1].clone(); row.name=format!("Original {i}");
            rows.push(row);
        }
        assert_eq!(Directory::parse(&serde_json::to_vec(&Directory{sites:rows}).unwrap()).unwrap().sites.len(),1300);
    }

    struct Root(PathBuf);
    impl Drop for Root { fn drop(&mut self){let _=fs::remove_dir_all(&self.0);} }
    #[test]
    #[ignore = "public repository metadata smoke, no source-site requests"]
    fn imports_public_redo_directory_via_native_broker() {
        const LIVE: &str = "https://kotatsu-83g.pages.dev/kotatsu/kotatsu-parsers-redo.json";
        let root=Root(std::env::temp_dir().join(format!("tsugi-redo-live-repo-{}-{}",
            std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos())));
        let stop=AtomicBool::new(false);
        let registry=registry(false);
        let imported=execute(&root.0,RedoRepositoryAction::Add{url:LIVE.into()},&stop,&registry).unwrap();
        let summary=&imported["selected"]["summary"];
        assert!(summary["siteCount"].as_u64().unwrap() > 1000);
        assert!(summary["languageCount"].as_u64().unwrap() > 10);
        assert!(summary["matchedCount"].as_u64().unwrap() >= 1);
        assert_eq!(execute(&root.0,RedoRepositoryAction::Open{url:LIVE.into()},&stop,&registry).unwrap(),imported);
        println!("Imported {} directory rows in {} declared languages; {} reviewed bundled match(es).",
            summary["siteCount"],summary["languageCount"],summary["matchedCount"]);
        execute(&root.0,RedoRepositoryAction::Remove{url:LIVE.into()},&stop,&registry).unwrap();
    }
    #[test]
    fn import_restart_failed_refresh_and_remove_are_atomic() {
        let root=Root(std::env::temp_dir().join(format!("tsugi-redo-repos-{}-{}",
            std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos())));
        let stop=AtomicBool::new(false);
        let registry=registry(false);
        let mut store=Store::open(&root.0).unwrap();
        let add=RedoRepositoryAction::Add{url:URL.into()};
        let result=store.handle(add,&stop,&registry,|url,_|{assert_eq!(url.as_str(),URL);Ok(SAMPLE.to_vec())}).unwrap();
        assert_eq!(result["selected"]["summary"]["siteCount"],3);
        drop(store);
        let mut store=Store::open(&root.0).unwrap();
        let open=|store:&mut Store|store.handle(RedoRepositoryAction::Open{url:URL.into()},&stop,&registry,|_,_|panic!("open must be offline")).unwrap();
        assert_eq!(open(&mut store),result);
        assert_eq!(store.handle(RedoRepositoryAction::Add{url:URL.into()},&stop,&registry,|_,_|panic!("duplicate add must use cache")).unwrap(),result);
        assert!(store.handle(RedoRepositoryAction::Refresh{url:"https://example.org/missing.json".into()},&stop,&registry,|_,_|panic!("missing refresh must be offline")).is_err());
        assert!(store.handle(RedoRepositoryAction::Refresh{url:URL.into()},&stop,&registry,|_,_|Ok(b"invalid".to_vec())).is_err());
        assert!(store.handle(RedoRepositoryAction::Refresh{url:URL.into()},&stop,&registry,|_,_|Err(FETCH_FAILED)).is_err());
        assert_eq!(open(&mut store),result);
        assert!(store.handle(RedoRepositoryAction::Add{url:URL.into()},&AtomicBool::new(true),&registry,|_,_|panic!("cancelled")).is_err());
        assert_eq!(store.handle(RedoRepositoryAction::Remove{url:URL.into()},&stop,&registry,|_,_|panic!("remove must be offline")).unwrap()["repositories"],json!([]));
        drop(store);
        assert!(Store::open(&root.0).unwrap().state.repositories.is_empty());
    }
}
