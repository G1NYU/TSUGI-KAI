//! Explicit, session-only access to the user's own music servers.
use std::{collections::HashMap, fmt, io::Read, sync::{Arc, Mutex, OnceLock, atomic::{AtomicBool, AtomicUsize, Ordering}}, time::{Duration, Instant}};

use serde::Deserialize;
use serde_json::{Value, json};
use url::Url;

mod webdav;

const SCHEME: &str = "tsugi-network://";
const EXPIRED: &str = "The network music connection changed. Reopen the track.";
const LIMIT: usize = 60;

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum Action {
    Connect { url: String, #[serde(rename = "apiKey")] api_key: String },
    Search { query: String },
    Prepare { id: String },
    Disconnect,
    Status,
    WebdavConnect { url: String, username: String, password: String },
    WebdavBrowse { folder: Option<String> },
    WebdavPrepare { id: String },
    WebdavDisconnect,
    WebdavStatus,
}

impl fmt::Debug for Action {
    fn fmt(&self, out: &mut fmt::Formatter<'_>) -> fmt::Result {
        out.write_str(match self {
            Self::Connect { .. } => "MusicNetwork::Connect",
            Self::Search { .. } => "MusicNetwork::Search",
            Self::Prepare { .. } => "MusicNetwork::Prepare",
            Self::Disconnect => "MusicNetwork::Disconnect",
            Self::Status => "MusicNetwork::Status",
            Self::WebdavConnect { .. } => "MusicNetwork::WebdavConnect",
            Self::WebdavBrowse { .. } => "MusicNetwork::WebdavBrowse",
            Self::WebdavPrepare { .. } => "MusicNetwork::WebdavPrepare",
            Self::WebdavDisconnect => "MusicNetwork::WebdavDisconnect",
            Self::WebdavStatus => "MusicNetwork::WebdavStatus",
        })
    }
}

#[derive(Clone)]
struct Endpoint {
    base: Url,
    active: Arc<AtomicBool>,
    agent: ureq::Agent,
}

fn folder_slash(url: &mut Url) {
    if !url.path().ends_with('/') {
        let path = format!("{}/", url.path());
        url.set_path(&path);
    }
}

impl Endpoint {
    fn new(url: &str, protocol: Protocol) -> Result<Self, &'static str> {
        if url.len() > 2048 { return Err("Enter a shorter server URL."); }
        let mut base = Url::parse(url).map_err(|_| "Enter a valid server URL.")?;
        let scheme_ok = base.scheme() == "https"
            || cfg!(test) && base.scheme() == "http" && base.host_str() == Some("127.0.0.1");
        if !scheme_ok || base.host_str().is_none() || !base.username().is_empty()
            || base.password().is_some() || base.query().is_some() || base.fragment().is_some()
        {
            return Err("Enter the HTTPS address of your music server without credentials or URL parameters.");
        }
        folder_slash(&mut base);
        Ok(Self {
            base,
            active: Arc::new(AtomicBool::new(true)),
            agent: ureq::Agent::config_builder()
                .timeout_global(Some(Duration::from_secs(8)))
                .max_redirects(0)
                .allow_non_standard_methods(protocol == Protocol::Webdav)
                .proxy(None)
                .http_status_as_error(false)
                .build().into(),
        })
    }
}

#[derive(Clone)]
struct Server {
    endpoint: Endpoint,
    api_key: Arc<str>,
}

impl Server {
    fn new(url: &str, api_key: String) -> Result<Self, &'static str> {
        let endpoint = Endpoint::new(url, Protocol::Subsonic)?;
        if !(8..=256).contains(&api_key.len()) || !api_key.bytes().all(|c| c.is_ascii_graphic()) {
            return Err("Enter a valid OpenSubsonic API key.");
        }
        Ok(Self { endpoint, api_key: api_key.into() })
    }

    fn request_parts(&self, method: &str, pairs: &[(&str, &str)]) -> (Url, String) {
        let url = self.endpoint.base.join(method).expect("internal relative OpenSubsonic endpoint");
        let body = url::form_urlencoded::Serializer::new(String::new())
            .extend_pairs([("v", "1.16.1"), ("c", "TSUGI"), ("f", "json"), ("apiKey", self.api_key.as_ref())])
            .extend_pairs(pairs.iter().copied()).finish();
        (url, body)
    }

    fn json(&self, method: &str, pairs: &[(&str, &str)]) -> Result<Value, &'static str> {
        // Form POST keeps the API key out of URLs, including proxy/server request logs.
        let (url, body) = self.request_parts(method, pairs);
        let mut response = self.endpoint.agent.post(url.as_str())
            .header("Content-Type", "application/x-www-form-urlencoded").send(body.as_bytes())
            .map_err(|_| "Could not connect to your music server.")?;
        match response.status().as_u16() {
            200 => {},
            401 | 403 => return Err("The music server rejected the API key."),
            404 | 405 => return Err("This server or path did not accept OpenSubsonic form requests."),
            300..=399 => return Err("Redirect blocked. Enter the final HTTPS server address."),
            _ => return Err("The music server returned an unexpected response."),
        }
        let mut bytes = Vec::new();
        response.body_mut().as_reader().take(524_289)
            .read_to_end(&mut bytes).map_err(|_| "Incomplete music server response.")?;
        if bytes.len() > 524_288 { return Err("The music server returned too much data."); }
        let mut body: Value = serde_json::from_slice(&bytes).map_err(|_| "Invalid OpenSubsonic response.")?;
        let result = body.get_mut("subsonic-response").ok_or("Invalid OpenSubsonic response.")?;
        if result["status"].as_str() != Some("ok") {
            return Err("The music server rejected the request. Check the URL and API key.");
        }
        Ok(result.take())
    }

    fn search(&self, query: &str) -> Result<Value, &'static str> {
        let query = query.trim();
        if query.len() > 256 || query.chars().any(char::is_control) { return Err("Enter a shorter search."); }
        let response = self.json("rest/search3.view", &[
            ("query", query), ("artistCount", "0"), ("albumCount", "0"), ("songCount", "60"),
        ])?;
        let rows = response["searchResult3"]["song"].as_array().into_iter().flatten().take(LIMIT)
            .filter_map(|row| {
                let id = row["id"].as_str().filter(|id| valid_id(id))?;
                let title = readable(&row["title"], 240)?;
                Some(json!({
                    "id": id, "title": title, "artist": readable(&row["artist"], 180),
                    "album": readable(&row["album"],180),
                    "duration": row["duration"].as_u64().filter(|v| *v > 0 && *v <= 86_400)
                }))
            }).collect::<Vec<_>>();
        Ok(json!({ "tracks": rows }))
    }
}

fn readable(value: &Value, limit: usize) -> Option<&str> {
    let value = value.as_str()?.trim();
    (!value.is_empty() && value.len() <= limit && !value.chars().any(char::is_control)).then_some(value)
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 160 && !id.chars().any(char::is_control)
}

#[derive(Clone)]
enum Connection {
    Subsonic(Server),
    Webdav(Arc<webdav::Server>),
}

impl Connection {
    fn endpoint(&self) -> &Endpoint {
        match self { Self::Subsonic(s) => &s.endpoint, Self::Webdav(s) => &s.endpoint }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Protocol { Subsonic, Webdav }
type ProfileScope = (u32, Protocol);

#[derive(Default)]
struct Profile {
    revision: u64,
    server: Option<Connection>,
}

enum TrackTarget { Subsonic(String), Webdav(Url) }

struct Grant {
    scope: ProfileScope,
    target: TrackTarget,
    expires: Instant,
}

#[derive(Default)]
struct State {
    revision: u64,
    profiles: HashMap<ProfileScope, Profile>,
    grants: HashMap<String, Grant>,
}

static STATE: OnceLock<Mutex<State>> = OnceLock::new();
static WORKERS: AtomicUsize = AtomicUsize::new(0);

fn state() -> &'static Mutex<State> { STATE.get_or_init(|| Mutex::new(State::default())) }

fn connection(scope: ProfileScope) -> Result<Connection, &'static str> {
    state().lock().map_err(|_| EXPIRED)?.profiles.get(&scope)
        .and_then(|profile| profile.server.clone()).ok_or(EXPIRED)
}

fn connect(scope: ProfileScope, candidate: Connection, check: impl FnOnce() -> Result<Value, &'static str>) -> Result<Value, &'static str> {
    let revision = {
        let mut db = state().lock().map_err(|_| EXPIRED)?;
        if db.profiles.len() >= 32 && !db.profiles.contains_key(&scope) {
            return Err("Too many active music connections. Restart TSUGI to clear old sessions.");
        }
        db.revision = db.revision.wrapping_add(1);
        let revision = db.revision;
        db.profiles.entry(scope).or_default().revision = revision;
        revision
    };
    let checked = check();
    let mut db = state().lock().map_err(|_| EXPIRED)?;
    let result = match checked {
        Ok(result) => result,
        Err(error) => {
            if db.profiles.get(&scope).is_some_and(|p| p.revision == revision && p.server.is_none()) {
                db.profiles.remove(&scope);
            }
            return Err(error);
        }
    };
    let profile = db.profiles.get_mut(&scope).ok_or(EXPIRED)?;
    if profile.revision != revision { return Err(EXPIRED); }
    if let Some(old) = profile.server.replace(candidate) {
        old.endpoint().active.store(false, Ordering::Release);
    }
    db.grants.retain(|_, entry| entry.scope != scope);
    Ok(result)
}

fn prepare(scope: ProfileScope, id: String) -> Result<Value, &'static str> {
    if !valid_id(&id) { return Err("Invalid network music track."); }
    let mut db = state().lock().map_err(|_| EXPIRED)?;
    let target = match db.profiles.get(&scope).and_then(|profile| profile.server.as_ref()).ok_or(EXPIRED)? {
        Connection::Subsonic(_) => TrackTarget::Subsonic(id),
        Connection::Webdav(server) => TrackTarget::Webdav(server.track(&id)?),
    };
    let now = Instant::now();
    db.grants.retain(|_, grant| grant.expires > now);
    if db.grants.len() >= 32 { return Err("Network audio is busy. Try again."); }
    let mut random = [0u8; 16];
    getrandom::fill(&mut random).map_err(|_| "Could not prepare secure network playback.")?;
    let key = random.iter().map(|b| format!("{b:02x}")).collect::<String>();
    db.grants.insert(key.clone(), Grant { scope, target, expires: now + Duration::from_secs(30) });
    Ok(json!({ "url": format!("{SCHEME}{key}") }))
}

fn handle(profile_id: u32, action: Action) -> Result<Value, &'static str> {
    if profile_id == 0 { return Err("Select a Music profile."); }
    let protocol = match action {
        Action::WebdavConnect { .. } | Action::WebdavBrowse { .. } | Action::WebdavPrepare { .. }
            | Action::WebdavDisconnect | Action::WebdavStatus => Protocol::Webdav,
        _ => Protocol::Subsonic,
    };
    let scope = (profile_id, protocol);
    match action {
        Action::Status | Action::WebdavStatus => Ok(json!({
            "connected": state().lock().map_err(|_| EXPIRED)?.profiles.get(&scope)
                .is_some_and(|profile| profile.server.is_some())
        })),
        Action::Connect { url, api_key } => {
            let server = Server::new(&url, api_key)?;
            connect(scope, Connection::Subsonic(server.clone()), || {
                server.json("rest/ping.view", &[])?;
                Ok(Value::Null)
            })
        }
        Action::WebdavConnect { url, username, password } => {
            let server = Arc::new(webdav::Server::new(&url, username, password)?);
            connect(scope, Connection::Webdav(server.clone()), || server.browse(None))
        }
        Action::Disconnect | Action::WebdavDisconnect => {
            let mut db = state().lock().map_err(|_| EXPIRED)?;
            if let Some(old) = db.profiles.remove(&scope).and_then(|profile| profile.server) {
                old.endpoint().active.store(false, Ordering::Release);
            }
            db.grants.retain(|_, grant| grant.scope != scope);
            Ok(Value::Null)
        }
        Action::Search { query } => {
            let Connection::Subsonic(server) = connection(scope)? else { return Err(EXPIRED); };
            let result = server.search(&query)?;
            if !server.endpoint.active.load(Ordering::Acquire) { return Err(EXPIRED); }
            Ok(result)
        }
        Action::WebdavBrowse { folder } => {
            let Connection::Webdav(server) = connection(scope)? else { return Err(EXPIRED); };
            server.browse(folder.as_deref())
        }
        Action::Prepare { id } | Action::WebdavPrepare { id } => prepare(scope, id),
    }
}

pub fn request(profile_id: u32, action: Action, result: impl FnOnce(Result<Value, &'static str>) + Send + 'static) {
    if matches!(action, Action::Disconnect | Action::Prepare { .. } | Action::Status
        | Action::WebdavDisconnect | Action::WebdavPrepare { .. } | Action::WebdavStatus) {
        result(handle(profile_id, action));
        return;
    }
    if WORKERS.fetch_update(Ordering::AcqRel, Ordering::Acquire, |count| (count < 4).then_some(count + 1)).is_err() {
        result(Err("Network audio is busy. Try again."));
        return;
    }
    // A worker never holds the registry lock across a remote request.
    std::thread::spawn(move || {
        let value = handle(profile_id, action);
        WORKERS.fetch_sub(1, Ordering::Release);
        result(value);
    });
}

pub(crate) fn supports_target(target: &str) -> bool { target.starts_with(SCHEME) }

pub(crate) fn source(target: &str) -> Result<Arc<crate::music_stream::Source>, &'static str> {
    let key = target.strip_prefix(SCHEME).ok_or(EXPIRED)?;
    let (server, target) = {
        let mut db = state().lock().map_err(|_| EXPIRED)?;
        let grant = db.grants.remove(key).ok_or(EXPIRED)?;
        if grant.expires < Instant::now() { return Err(EXPIRED); }
        let server = db.profiles.get(&grant.scope).and_then(|profile| profile.server.clone()).ok_or(EXPIRED)?;
        (server, grant.target)
    };
    match (server, target) {
        (Connection::Subsonic(server), TrackTarget::Subsonic(id)) => {
            let (url, body) = server.request_parts("rest/stream.view", &[("id", &id), ("format", "raw")]);
            Ok(crate::music_stream::Source::network(url.as_str(), body, server.endpoint.active, server.endpoint.agent))
        }
        (Connection::Webdav(server), TrackTarget::Webdav(url)) => Ok(server.source(&url)),
        _ => Err(EXPIRED),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_http;

    #[test]
    fn search_posts_secret_to_exact_server_path_and_limits_values() {
        let response = json!({"subsonic-response":{"status":"ok","searchResult3":{"song":[
            {"id":"exact-song", "title":"Lakeside", "artist":"Rina", "album":"Water", "duration":195,
             "path":"/private/path", "streamURL":"https://unexpected.test/"},
            {"id":"bad\ntrack","title":"Should not appear"}
        ]}}});
        let (root, wire) = test_http::response(200, "application/json", response.to_string().into_bytes());
        let server = Server::new(&format!("{root}service/music"), "fixture+key&secret".into()).unwrap();
        let data = server.search("music + song").unwrap();
        assert_eq!(data, json!({"tracks":[{"id":"exact-song","title":"Lakeside","artist":"Rina","album":"Water","duration":195}]}));
        let wire = wire.join().unwrap();
        assert!(wire.starts_with("POST /service/music/rest/search3.view HTTP/1.1"));
        assert!(wire.ends_with("v=1.16.1&c=TSUGI&f=json&apiKey=fixture%2Bkey%26secret&query=music+%2B+song&artistCount=0&albumCount=0&songCount=60"));
    }

    #[test]
    fn successful_connect_then_prepare_yields_single_use_opaque_grant_and_revokes_on_disconnect() {
        let profile_id = 43;
        let (root, wire) = test_http::response(200, "application/json", br#"{"subsonic-response":{"status":"ok"}}"#.to_vec());
        handle(profile_id, Action::Connect { url: root, api_key: "fixture-private".into() }).unwrap();
        let wire = wire.join().unwrap();
        assert!(wire.starts_with("POST /rest/ping.view HTTP/1.1"));
        assert!(wire.ends_with("v=1.16.1&c=TSUGI&f=json&apiKey=fixture-private"));
        assert_eq!(handle(profile_id, Action::Status).unwrap(), json!({"connected":true}));
        assert_eq!(handle(profile_id + 1, Action::Status).unwrap(), json!({"connected":false}));
        let prepare = || handle(profile_id, Action::Prepare { id: "fixture-track".into() }).unwrap();
        let target = prepare();
        let url = target["url"].as_str().unwrap();
        assert_eq!(url.len(), SCHEME.len() + 32);
        assert!(supports_target(url));
        assert!(!url.contains("fixture"));
        let audio = source(url).unwrap();
        assert!(source(url).is_err());
        assert!(audio.failure().is_none());
        let other = prepare();
        handle(profile_id, Action::Disconnect).unwrap();
        assert!(source(other["url"].as_str().unwrap()).is_err());
        assert_eq!(audio.failure(), Some("Network music was disconnected."));
    }

    #[test]
    fn rejects_plaintext_or_embedded_secrets_and_never_follows_a_redirect() {
        for url in ["http://music.test", "https://user:pass@music.test", "https://music.test/?apiKey=x",
            "https://music.test/#key", "file:///tmp/music"] {
            assert!(Server::new(url, "fixture-secret".into()).is_err());
        }
        let (root, wire) = test_http::response_with_headers(307, "text/plain", vec![],
            "Location: https://unrelated.test/never-contact\r\n".into(), || {});
        let server = Server::new(&root, "fixture-secret".into()).unwrap();
        assert_eq!(server.json("rest/ping.view", &[]), Err("Redirect blocked. Enter the final HTTPS server address."));
        assert!(wire.join().unwrap().starts_with("POST /rest/ping.view HTTP/1.1"));
        assert!(!format!("{:?}", Action::Connect { url: root, api_key:"fixture-secret".into() }).contains("fixture-secret"));
    }
}
