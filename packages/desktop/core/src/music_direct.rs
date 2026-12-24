//! Research-only direct-media producer. Signed sources never leave native
//! memory. The provider adapter must preserve the current access context;
//! no alternative identity, credential import, or URL transformation.
use super::{MAX_AUDIO, ProgressiveAudio};
use serde_json::Value;
use std::collections::VecDeque;
use std::io::Read;
use std::sync::{Arc, Mutex};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const CAPACITY: usize = 16;
const TTL: Duration = Duration::from_secs(900);
const STARTUP_BUDGET: Duration = Duration::from_millis(1200);
const STARTUP_EXPIRED: &str = "Direct media did not become ready in time.";
const MAX_FLIGHTS: usize = 2;
const CANCELLED: &str = "Direct media transfer stopped.";
const INVALID: &str = "Direct media response is invalid.";
const FAILED: &str = "Direct media transfer failed.";
const SESSION_CHANGED: &str = "Direct media session changed.";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Mime { Mp4, Webm }
impl Mime {
    fn parse(value: &str) -> Option<Self> {
        match value.split(';').next()?.trim() {
            "audio/mp4" => Some(Self::Mp4),
            "audio/webm" => Some(Self::Webm),
            _ => None,
        }
    }
    fn recognizes(self, bytes: &[u8]) -> bool {
        match self {
            Self::Mp4 => bytes.get(4..8).is_some_and(|v| v == b"ftyp"),
            Self::Webm => bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]),
        }
    }
}

// This is a technical source capability, not a grant of legal permission.
// Deliberately neither Debug nor Serialize.
#[derive(Clone)]
struct Source {
    url: String,
    length: u64,
    mime: Mime,
    expires: Instant,
}
impl Source {
    fn new(url: String, length: u64, mime: Mime, expires: Instant, now: Instant) -> Option<Self> {
        if url.len() > 16384 || url.bytes().any(|b| b.is_ascii_control() || b == b' ')
            || !(8..=MAX_AUDIO).contains(&length) || expires <= now { return None; }
        let parsed = url::Url::parse(&url).ok()?;
        if parsed.scheme() != "https" || !parsed.username().is_empty()
            || parsed.password().is_some() || parsed.port_or_known_default() != Some(443)
            || parsed.fragment().is_some()
            || !parsed.host_str().is_some_and(|host|
                host == "googlevideo.com" || host.ends_with(".googlevideo.com"))
        { return None; }
        Some(Self { url, length, mime, expires: expires.min(now + TTL) })
    }
    fn valid(&self, now: Instant) -> bool { now < self.expires }
}

struct Cache {
    revision: u64,
    generation: u64,
    entries: VecDeque<(String, Source)>,
}
impl Cache {
    fn new(revision: u64) -> Self {
        Self { revision, generation: 0, entries: VecDeque::new() }
    }
    fn reset(&mut self, revision: u64) {
        self.entries.clear();
        self.revision = revision;
        self.generation = self.generation.wrapping_add(1);
    }
    fn current(&self, revision: u64, generation: u64) -> bool {
        self.revision == revision && self.generation == generation
    }
    fn get(&mut self, track: &str, now: Instant) -> Option<Source> {
        self.entries.retain(|(_, source)| source.valid(now));
        let index = self.entries.iter().position(|(id, _)| id == track)?;
        let item = self.entries.remove(index)?;
        let source = item.1.clone();
        self.entries.push_back(item);
        Some(source)
    }
    fn remove(&mut self, track: &str, url: &str) {
        self.entries.retain(|(id, source)| id != track || source.url != url);
    }
    fn put(&mut self, track: String, source: Source, now: Instant) {
        self.entries.retain(|(id, old)| id != &track && old.valid(now));
        if source.valid(now) { self.entries.push_back((track, source)); }
        while self.entries.len() > CAPACITY { self.entries.pop_front(); }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Failure { Miss, Terminal(&'static str) }
type Outcome = Result<(), Failure>;

fn status(code: u16) -> Outcome {
    match code {
        200 => Ok(()),
        401 | 403 => Err(Failure::Terminal("Direct media authorization refused.")),
        429 => Err(Failure::Terminal("Direct media rate limited.")),
        408 | 500..=599 => Err(Failure::Miss),
        // Refusals, redirects, unexpected range responses and unknown states
        // never cause an attempt to use another provider access context.
        _ => Err(Failure::Terminal("Direct media response rejected.")),
    }
}
fn fallback_allowed(error: Failure, bytes: u64, same_session: bool) -> bool {
    error == Failure::Miss && bytes == 0 && same_session
}
fn number(value: &Value) -> Option<u64> {
    value.as_u64().or_else(|| value.as_str()?.parse().ok()).filter(|n| *n > 0)
}
fn present(value: &Value) -> bool {
    match value {
        Value::Null | Value::Bool(false) => false,
        Value::Array(a) => !a.is_empty(),
        Value::Object(o) => !o.is_empty(),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}
fn protected(value: &Value) -> bool {
    ["drmFamilies", "drmTrackType", "licenseInfos"].iter().any(|key| present(&value[*key]))
}

// Select only an exact-track, unmodified source from the current ordinary
// context. Absence of an explicit restriction is not proof of permission to
// deliver audio independently. Live authorization remains a release gate.
fn parse_source(value: &Value, track: &str, now: Instant, unix: u64) -> Result<Source, Failure> {
    if present(&value["error"]) {
        return Err(Failure::Terminal("YouTube rejected the source request."));
    }
    match value["playabilityStatus"]["status"].as_str() {
        Some("OK") => {}
        Some(_) => return Err(Failure::Terminal("YouTube requires its normal access or playback flow.")),
        None => return Err(Failure::Miss),
    }
    if value["videoDetails"]["videoId"].as_str() != Some(track) {
        return Err(Failure::Terminal("YouTube returned a different recording."));
    }
    if value["videoDetails"]["isLive"].as_bool() == Some(true)
        || value["videoDetails"]["isLiveContent"].as_bool() == Some(true)
        || ["adPlacements", "playerAds", "adSlots", "adBreakHeartbeatParams",
            "playbackRestrictions", "licenseInfos"].iter().any(|key| present(&value[*key]))
        || ["errorScreen", "reason", "contentCheckRequired"].iter()
            .any(|key| present(&value["playabilityStatus"][*key]))
        || protected(&value["streamingData"])
    {
        return Err(Failure::Terminal("This track requires provider-managed playback."));
    }
    let streaming = &value["streamingData"];
    let relative = number(&streaming["expiresInSeconds"]);
    let formats = streaming["adaptiveFormats"].as_array().ok_or(Failure::Miss)?;
    let mut best: Option<(u64, Source)> = None;
    for format in formats {
        let Some(mime) = format["mimeType"].as_str().and_then(Mime::parse) else { continue; };
        if protected(format) {
            return Err(Failure::Terminal("This track requires protected playback."));
        }
        if format["audioTrack"]["audioIsDefault"] == false
            || present(&format["signatureCipher"]) || present(&format["cipher"])
        { continue; }
        let Some(length) = number(&format["contentLength"]) else { continue; };
        let Some(url) = format["url"].as_str() else { continue; };
        if url.len() > 16384 { continue; }
        let Ok(parsed) = url::Url::parse(url) else { continue; };
        let mut absolute = None;
        let mut invalid_expiry = false;
        for (key, value) in parsed.query_pairs() {
            if key == "expire" {
                if absolute.is_some() { invalid_expiry = true; break; }
                match value.parse::<u64>().ok().and_then(|v| v.checked_sub(unix)) {
                    Some(n) if n > 0 => absolute = Some(n),
                    _ => { invalid_expiry = true; break; }
                }
            }
        }
        if invalid_expiry { continue; }
        let valid_for = match (relative, absolute) {
            (Some(a), Some(b)) => a.min(b),
            (Some(a), None) | (None, Some(a)) => a,
            _ => continue,
        };
        let Some(seconds) = valid_for.checked_sub(10).filter(|n| *n > 0) else { continue; };
        let Some(expires) = now.checked_add(Duration::from_secs(seconds.min(TTL.as_secs()))) else { continue; };
        let Some(source) = Source::new(url.to_owned(), length, mime, expires, now) else { continue; };
        let bitrate = format["bitrate"].as_u64().unwrap_or(0);
        if best.as_ref().is_none_or(|(old, _)| bitrate > *old) {
            best = Some((bitrate, source));
        }
    }
    best.map(|(_, source)| source).ok_or(Failure::Miss)
}

fn consume(reader: &mut impl Read, length: u64, mime: Mime, audio: &ProgressiveAudio,
    received: &AtomicU64, check: &impl Fn() -> Outcome) -> Outcome
{
    if !(8..=MAX_AUDIO).contains(&length) { return Err(Failure::Terminal(INVALID)); }
    check()?;
    let mut header = [0; 8];
    reader.read_exact(&mut header).map_err(|_| Failure::Miss)?;
    if !mime.recognizes(&header) { return Err(Failure::Terminal(INVALID)); }
    check()?;
    audio.set_length(length);
    audio.append(&header).map_err(Failure::Terminal)?;
    received.store(8, Ordering::Release);
    let mut count = 8u64;
    let mut chunk = [0; 32 * 1024];
    while count < length {
        check()?;
        let limit = (length - count).min(chunk.len() as u64) as usize;
        let size = reader.read(&mut chunk[..limit]).map_err(|_| Failure::Terminal(FAILED))?;
        if size == 0 { return Err(Failure::Terminal("Direct media response truncated.")); }
        check()?;
        audio.append(&chunk[..size]).map_err(Failure::Terminal)?;
        count += size as u64;
        received.store(count, Ordering::Release);
    }
    if reader.read(&mut chunk[..1]).map_err(|_| Failure::Terminal(FAILED))? != 0 {
        return Err(Failure::Terminal("Direct media exceeded authorized length."));
    }
    check()
}

fn agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .https_only(true).max_redirects(0).http_status_as_error(false)
        .max_idle_connections(2).max_idle_connections_per_host(2)
        .timeout_connect(Some(timeout.min(Duration::from_secs(2))))
        .timeout_global(Some(timeout)).build().into()
}
impl From<crate::youtube::DirectResponseError> for Failure {
    fn from(error: crate::youtube::DirectResponseError) -> Self {
        match error {
            crate::youtube::DirectResponseError::Compatibility => Failure::Miss,
            crate::youtube::DirectResponseError::Refused(message) => Failure::Terminal(message),
        }
    }
}

// One initialization shared by concurrent workers. Replacing the Arc on reset
// isolates old requests without ever waiting on the audio thread.
#[derive(Default)]
struct VisitorSession(Mutex<Option<Result<String, Failure>>>);
impl VisitorSession {
    fn get(&self, initialize: impl FnOnce() -> Result<String, Failure>) -> Result<String, Failure> {
        let mut state = self.0.lock().map_err(|_| Failure::Terminal(SESSION_CHANGED))?;
        if let Some(result) = state.as_ref() { return result.clone(); }
        let result = initialize();
        if result != Err(Failure::Miss) { *state = Some(result.clone()); }
        result
    }
}

fn resolve(agent: &ureq::Agent, track: &str, visitor: &str) -> Result<Source, Failure> {
    let value = crate::youtube::music_direct_response(agent, track, visitor)?;
    let unix = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| Failure::Miss)?.as_secs();
    parse_source(&value, track, Instant::now(), unix)
}
// Close under the same lock as append. A fallback can only claim a validated
// HTTP response with an empty spool. No late body bytes can reach the decoder.
fn expire_startup(audio: &ProgressiveAudio, accepted: &AtomicBool) -> Outcome {
    let mut state = audio.state.lock().map_err(|_| Failure::Terminal(FAILED))?;
    if state.verified || state.ready() { return Ok(()); }
    let failure = if accepted.load(Ordering::Acquire) && state.bytes.is_empty() {
        Failure::Miss
    } else {
        Failure::Terminal(STARTUP_EXPIRED)
    };
    state.complete = true;
    state.verified = true;
    state.error = Some(STARTUP_EXPIRED);
    audio.changed.notify_all();
    Err(failure)
}

fn deliver(agent: &ureq::Agent, source: &Source, audio: &ProgressiveAudio,
    accepted: &AtomicBool, received: &AtomicU64, check: &impl Fn() -> Outcome) -> Outcome
{
    check()?;
    if !source.valid(Instant::now()) { return Err(Failure::Miss); }
    let mut response = agent.get(source.url.as_str())
        .header("Accept-Encoding", "identity")
        .call().map_err(|_| Failure::Miss)?;
    status(response.status().as_u16())?;
    if response.headers().get("content-length")
        .and_then(|v| v.to_str().ok()).and_then(|v| v.parse::<u64>().ok()) != Some(source.length)
        || response.headers().get("content-encoding").is_some_and(|v| v != "identity")
        || response.headers().get("content-type").and_then(|v| v.to_str().ok())
            .and_then(Mime::parse) != Some(source.mime)
    { return Err(Failure::Terminal(INVALID)); }
    accepted.store(true, Ordering::Release);
    consume(&mut response.body_mut().as_reader(), source.length, source.mime, audio, received, check)
}

struct Permit(Arc<AtomicUsize>);
impl Drop for Permit {
    fn drop(&mut self) { self.0.fetch_sub(1, Ordering::AcqRel); }
}

pub(super) struct Pool {
    cache: Arc<Mutex<Cache>>,
    visitor: Arc<VisitorSession>,
    resolver: ureq::Agent,
    media: ureq::Agent,
    active: Arc<AtomicUsize>,
}
impl Pool {
    pub(super) fn new(revision: u64) -> Self {
        Self { cache: Arc::new(Mutex::new(Cache::new(revision))),
            visitor: Arc::default(), resolver: agent(STARTUP_BUDGET), media: agent(Duration::from_secs(120)),
            active: Arc::new(AtomicUsize::new(0)) }
    }
    pub(super) fn tick(&mut self, revision: u64) {
        let changed = self.cache.lock().is_ok_and(|cache| cache.revision != revision);
        if changed { self.reset(revision); }
    }
    pub(super) fn reset(&mut self, revision: u64) {
        if let Ok(mut cache) = self.cache.lock() { cache.reset(revision); }
        self.visitor = Arc::default();
        self.resolver = agent(STARTUP_BUDGET);
        self.media = agent(Duration::from_secs(120));
    }
    pub(super) fn start(&mut self, target: &str, revision: u64) -> Option<Result<Flight, &'static str>> {
        self.start_with(target, revision, |resolver, visitor, id, check| {
            let context = visitor.get(|| crate::youtube::music_direct_visitor(resolver).map_err(Failure::from))?;
            check()?;
            #[cfg(test)]
            eprintln!("Direct playback: anonymous visitor ready; requesting the recording.");
            resolve(resolver, id, &context)
        })
    }

    fn start_with(&mut self, target: &str, revision: u64,
        resolve_source: impl FnOnce(&ureq::Agent, &VisitorSession, &str, &dyn Fn() -> Outcome)
            -> Result<Source, Failure> + Send + 'static) -> Option<Result<Flight, &'static str>> {
        // Keep the existing opt-in Firefox implementation isolated.
        if revision & 1 != 0 || !super::is_target(target) { return None; }
        self.tick(revision);
        let id = target.strip_prefix(super::PREFIX)?.to_owned();
        let (generation, cached) = {
            let mut cache = self.cache.lock().ok()?;
            if cache.revision != revision { return None; }
            let generation = cache.generation;
            let source = cache.get(&id, Instant::now());
            (generation, source)
        };
        self.active.fetch_update(Ordering::AcqRel, Ordering::Acquire,
            |n| (n < MAX_FLIGHTS).then_some(n + 1)).ok()?;
        let deadline = Instant::now() + STARTUP_BUDGET;
        let permit = Permit(self.active.clone());
        let cache = self.cache.clone();
        let visitor = self.visitor.clone();
        let resolver = self.resolver.clone();
        let media = self.media.clone();
        let audio = ProgressiveAudio::new();
        let accepted = Arc::new(AtomicBool::new(false));
        let validated_response = accepted.clone();
        let received = Arc::new(AtomicU64::new(0));
        let cancelled = Arc::new(AtomicBool::new(false));
        let (output, count, stop) = (audio.clone(), received.clone(), cancelled.clone());
        let worker = thread::Builder::new().name("music-direct-source".into()).spawn(move || {
            let _permit = permit;
            let check = || {
                if stop.load(Ordering::Acquire) {
                    return Err(Failure::Terminal(CANCELLED));
                }
                if super::session_revision() != revision
                    || !cache.lock().is_ok_and(|c| c.current(revision, generation))
                { return Err(Failure::Terminal(SESSION_CHANGED)); }
                if Instant::now() >= deadline {
                    expire_startup(&output, &validated_response)?;
                }
                Ok(())
            };
            let mut selected = None;
            let mut result = (|| {
                check()?;
                let source = match cached {
                    Some(source) if source.valid(Instant::now()) => {
                        log::info!("native music: using cached direct source");
                        source
                    }
                    _ => {
                        let started = Instant::now();
                        let source = resolve_source(&resolver, &visitor, &id, &check)?;
                        log::info!("native music: direct source resolved in {} ms", started.elapsed().as_millis());
                        source
                    }
                };
                check()?;
                selected = Some(source);
                deliver(&media, selected.as_ref().expect("selected source"), &output, &validated_response, &count, &check)?;
                check()
            })();
            if let Ok(mut cache) = cache.lock()
                && cache.current(revision, generation)
                && super::session_revision() == revision
                && !stop.load(Ordering::Acquire)
            {
                if result.is_ok() {
                    output.finish(None);
                    if let Some(message) = output.failure() { result = Err(Failure::Terminal(message)); }
                    if result.is_ok() && let Some(source) = selected.as_ref() {
                        cache.put(id.clone(), source.clone(), Instant::now());
                    }
                }
                if result.is_err() && let Some(source) = selected.as_ref() {
                    cache.remove(&id, &source.url);
                }
            } else if result.is_ok() { result = Err(Failure::Terminal(SESSION_CHANGED)); }
            if let Err(error) = result {
                output.finish(Some(match error { Failure::Miss => FAILED, Failure::Terminal(m) => m }));
            }
            result
        });
        Some(worker.map(|worker| Flight { target: target.to_owned(), revision,
            audio, received, accepted, cancelled, deadline, worker: Some(worker) })
            .map_err(|_| "Could not start direct media transfer."))
    }
}

pub(super) struct Flight {
    target: String,
    revision: u64,
    audio: Arc<ProgressiveAudio>,
    received: Arc<AtomicU64>,
    accepted: Arc<AtomicBool>,
    cancelled: Arc<AtomicBool>,
    deadline: Instant,
    worker: Option<JoinHandle<Outcome>>,
}
impl Flight {
    pub(super) fn audio(&self) -> Arc<ProgressiveAudio> { self.audio.clone() }
    pub(super) fn received(&self) -> u64 { self.received.load(Ordering::Acquire) }
    pub(super) fn target(&self) -> &str { &self.target }
    pub(super) fn revision(&self) -> u64 { self.revision }
    pub(super) fn poll(&mut self) -> Result<Option<()>, Failure> {
        if self.revision != super::session_revision() {
            return Err(Failure::Terminal(SESSION_CHANGED));
        }
        let Some(worker) = &self.worker else { return Ok(Some(())); };
        if !worker.is_finished() {
            // A synchronous media read can outlive startup. Wake spool readers
            // now and let the worker release its own permit when it returns.
            if Instant::now() >= self.deadline
                && let Err(failure) = expire_startup(&self.audio, &self.accepted) {
                self.cancelled.store(true, Ordering::Release);
                return Err(failure);
            }
            return Ok(None);
        }
        let result = self.worker.take().expect("checked worker").join()
            .map_err(|_| Failure::Terminal(FAILED))?;
        match result {
            Ok(()) => Ok(Some(())),
            Err(error) if fallback_allowed(error, self.received(), self.revision == super::session_revision())
                => Err(Failure::Miss),
            Err(Failure::Miss) => Err(Failure::Terminal(FAILED)),
            Err(error) => Err(error),
        }
    }
}
impl Drop for Flight {
    fn drop(&mut self) {
        self.cancelled.store(true, Ordering::Release);
        self.audio.finish(Some(CANCELLED));
        // A cancelled read can finish within its network deadline. Do not
        // block the actor or release the bounded worker permit prematurely.
        if self.worker.as_ref().is_some_and(|w| w.is_finished())
            && let Some(worker) = self.worker.take() { let _ = worker.join(); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::io::Cursor;
    const TRACK: &str = "Fixture0001";
    const URL: &str = "https://audio.googlevideo.com/fixture?expire=2000";
    fn response() -> Value {
        json!({"playabilityStatus":{"status":"OK"}, "videoDetails":{"videoId":TRACK},
            "streamingData":{"expiresInSeconds":"2000","adaptiveFormats":[
                {"mimeType":"audio/mp4","contentLength":"8","bitrate":128000,"url":URL}]}})
    }
    fn source(n: usize, now: Instant, expires: Duration) -> Source {
        Source::new(format!("https://audio.googlevideo.com/fixture/{n}"),
            8, Mime::Mp4, now + expires, now).unwrap()
    }
    #[test]
    fn exact_identity_expiry_and_compatibility() {
        let now = Instant::now();
        let data = response();
        let s = parse_source(&data, TRACK, now, 1000).unwrap();
        assert_eq!(s.url, URL);
        assert_eq!(s.expires, now + TTL);
        let mut short = data.clone();
        short["streamingData"]["expiresInSeconds"] = json!("30");
        assert_eq!(parse_source(&short, TRACK, now, 1000).unwrap().expires,
            now + Duration::from_secs(20));
        assert!(parse_source(&data, TRACK, now, 2001).is_err());
        assert!(matches!(parse_source(&data, "Fixture0002", now, 1000), Err(Failure::Terminal(_))));
        let mut missing = data.clone();
        missing["streamingData"]["adaptiveFormats"][0]["url"] = Value::Null;
        assert!(matches!(parse_source(&missing, TRACK, now, 1000), Err(Failure::Miss)));
    }
    #[test]
    fn provider_requirements_are_terminal() {
        let now = Instant::now();
        for code in ["LOGIN_REQUIRED", "UNPLAYABLE", "AGE_CHECK_REQUIRED", "ERROR"] {
            let mut data = response();
            data["playabilityStatus"]["status"] = json!(code);
            assert!(matches!(parse_source(&data, TRACK, now, 1000), Err(Failure::Terminal(_))));
        }
        for key in ["adPlacements", "playerAds", "adSlots", "licenseInfos", "playbackRestrictions"] {
            let mut data = response();
            data[key] = json!([{}]);
            assert!(matches!(parse_source(&data, TRACK, now, 1000), Err(Failure::Terminal(_))));
        }
        let mut data = response();
        data["streamingData"]["adaptiveFormats"][0]["drmFamilies"] = json!(["DRM"]);
        assert!(matches!(parse_source(&data, TRACK, now, 1000), Err(Failure::Terminal(_))));
    }
    #[test]
    fn cache_bounds_expiry_revision_and_invalidation() {
        let now = Instant::now();
        let mut cache = Cache::new(0);
        for n in 0..CAPACITY+2 { cache.put(format!("track{n}"), source(n, now, TTL), now); }
        assert_eq!(cache.entries.len(), CAPACITY);
        assert!(cache.get("track0", now).is_none());
        let cached = cache.get("track2", now).unwrap();
        cache.remove("track2", &cached.url);
        assert!(cache.get("track2", now).is_none());
        cache.put("short".into(), source(1, now, Duration::from_secs(2)), now);
        assert!(cache.get("short", now + Duration::from_secs(2)).is_none());
        let long = source(1, now, Duration::from_secs(3600));
        assert_eq!(long.expires, now + TTL);
        cache.put("one".into(), long, now);
        let generation = cache.generation;
        cache.reset(3);
        assert!(!cache.current(0, generation));
        assert!(cache.get("one", now).is_none());
    }
    #[test]
    fn rejects_untrusted_urls_and_invalid_sizes() {
        let now = Instant::now();
        for bad in ["http://audio.googlevideo.com/a", "https://127.0.0.1/a",
            "https://googlevideo.com.example.test/a", "https://name@googlevideo.com/a",
            "https://googlevideo.com:444/a", "https://googlevideo.com/a#other",
            "https://googlevideo.com/a\n", "https://googlevideo.com/a b"] {
            assert!(Source::new(bad.into(), 8, Mime::Mp4, now + TTL, now).is_none());
        }
        for size in [0, 7, MAX_AUDIO + 1] {
            assert!(Source::new("https://googlevideo.com/a".into(), size, Mime::Webm, now + TTL, now).is_none());
        }
        assert!(Source::new("https://googlevideo.com/a".into(), 8, Mime::Mp4, now, now).is_none());
    }
    #[test]
    fn fallback_only_before_publication_and_in_same_session() {
        for code in [206, 302, 401, 403, 404, 416, 429] {
            assert!(!fallback_allowed(status(code).unwrap_err(), 0, true));
        }
        assert_eq!(status(200), Ok(()));
        assert!(fallback_allowed(status(503).unwrap_err(), 0, true));
        assert!(!fallback_allowed(Failure::Miss, 1, true));
        assert!(!fallback_allowed(Failure::Miss, 0, false));
    }
    #[test]
    fn real_spool_receives_sequential_media_and_seeks() {
        let bytes = include_bytes!("../tests/fixtures/progressive-tone.m4a");
        let audio = ProgressiveAudio::new();
        let received = AtomicU64::new(0);
        assert_eq!(consume(&mut Cursor::new(bytes.as_slice()), bytes.len() as u64,
            Mime::Mp4, &audio, &received, &|| Ok(())), Ok(()));
        audio.finish(None);
        assert!(audio.verified());
        assert_eq!(received.load(Ordering::Acquire), bytes.len() as u64);
        let (head, length) = audio.read(0, 32).unwrap();
        assert_eq!(head, bytes[..32]);
        assert_eq!(length, Some(bytes.len() as u64));
        let (tail, _) = audio.read(bytes.len() as u64 - 16, 16).unwrap();
        assert_eq!(tail, bytes[bytes.len()-16..]);
    }
    #[test]
    fn truncated_excess_and_wrong_container_fail() {
        let bytes = b"\x00\x00\x00\x08ftypabcdefgh";
        for (length, mime) in [(20, Mime::Mp4), (8, Mime::Mp4), (bytes.len() as u64, Mime::Webm)] {
            let audio = ProgressiveAudio::new();
            let received = AtomicU64::new(0);
            let result = consume(&mut Cursor::new(bytes), length, mime, &audio, &received, &|| Ok(()));
            assert!(result.is_err());
            audio.finish(Some(INVALID));
            assert!(!audio.verified());
        }
    }
    #[test]
    fn revoked_selection_cannot_publish() {
        let audio = ProgressiveAudio::new();
        let received = AtomicU64::new(0);
        let bytes = b"\x00\x00\x00\x08ftypabcdefgh";
        assert_eq!(consume(&mut Cursor::new(bytes), bytes.len() as u64, Mime::Mp4, &audio,
            &received, &|| Err(Failure::Terminal(SESSION_CHANGED))), Err(Failure::Terminal(SESSION_CHANGED)));
        assert_eq!(received.load(Ordering::Acquire), 0);
        assert!(!audio.ready());
    }
    #[test]
    fn startup_deadline_covers_partial_buffers_but_allows_playable_transfers() {
        for (size, accepted) in [(0, false), (0, true), (8, true), (super::super::FIRST_AUDIO, true)] {
            let audio = ProgressiveAudio::new();
            audio.append(&vec![0; size]).unwrap();
            let (release, stalled) = std::sync::mpsc::channel();
            let worker = thread::spawn(move || {
                stalled.recv().unwrap();
                Ok(())
            });
            let mut flight = Flight {
                target: TRACK.into(), revision: super::super::session_revision(),
                audio, received: Arc::new(AtomicU64::new(size as u64)),
                accepted: Arc::new(AtomicBool::new(accepted)),
                cancelled: Arc::new(AtomicBool::new(false)), deadline: Instant::now(),
                worker: Some(worker),
            };
            let result = flight.poll();
            release.send(()).unwrap();
            flight.worker.take().unwrap().join().unwrap().unwrap();
            if size < super::super::FIRST_AUDIO {
                let expected = if size == 0 && accepted { Failure::Miss } else { Failure::Terminal(STARTUP_EXPIRED) };
                assert_eq!(result, Err(expected));
                assert!(flight.cancelled.load(Ordering::Acquire));
                assert_eq!(flight.audio.failure(), Some(STARTUP_EXPIRED));
                assert!(flight.audio.append(&[1]).is_err());
            } else {
                assert_eq!(result, Ok(None));
                assert!(!flight.cancelled.load(Ordering::Acquire));
                assert!(flight.audio.append(&[1]).is_ok());
            }
        }
    }
    #[cfg(all(windows, target_arch = "x86_64", feature = "direct-music-experiment"))]
    #[test]
    fn integrated_cold_and_cached_sources_use_one_resolution_and_two_verified_transfers() {
        use std::io::{BufRead, BufReader, Write};
        let media = include_bytes!("../tests/fixtures/progressive-tone.m4a");
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let address = listener.local_addr().unwrap();
        let server = thread::spawn(move || {
            for _ in 0..2 {
                let (mut socket, _) = listener.accept().unwrap();
                socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
                let mut lines = BufReader::new(&socket).lines();
                assert_eq!(lines.next().unwrap().unwrap(), "GET /fixture HTTP/1.1");
                assert!(lines.any(|line| line.unwrap().is_empty()));
                write!(socket, "HTTP/1.1 200 OK\r\nContent-Type: audio/mp4\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", media.len()).unwrap();
                socket.write_all(media).unwrap();
            }
        });
        let revision = super::super::session_revision();
        let mut pool = Pool::new(revision);
        pool.media = ureq::Agent::config_builder().proxy(None)
            .timeout_global(Some(Duration::from_secs(5))).build().into();
        let target = format!("{}{TRACK}", super::super::PREFIX);
        let resolutions = Arc::new(AtomicUsize::new(0));
        for pass in ["cold fixture", "cached source fixture"] {
            let calls = resolutions.clone();
            let start = Instant::now();
            let mut flight = pool.start_with(&target, revision, move |_, _, id, _| {
                calls.fetch_add(1, Ordering::SeqCst);
                let mut response = response();
                response["streamingData"]["adaptiveFormats"][0]["contentLength"] = json!(media.len());
                let mut source = parse_source(&response, id, Instant::now(), 1000)?;
                // Redirect the fixture's validated source to the local test server only.
                source.url = format!("http://{address}/fixture");
                Ok(source)
            }).unwrap().unwrap();
            let audio = flight.audio();
            verify_decoding(pass, start, audio.clone(), || flight.poll());
            assert!(audio.verified());
            assert_eq!(flight.received(), media.len() as u64);
            assert_eq!(audio.read(0, 16).unwrap().0, media[..16]);
        }
        server.join().unwrap();
        assert_eq!(resolutions.load(Ordering::SeqCst), 1);
    }

    #[cfg(all(windows, target_arch = "x86_64", feature = "direct-music-experiment"))]
    fn verify_decoding(pass: &str, start: Instant, audio: Arc<ProgressiveAudio>,
        mut poll: impl FnMut() -> Result<Option<()>, Failure>)
    {
        use crate::{mpv::Kind, music_audio, music_stream};
        let exe = std::env::current_exe().unwrap();
        let bundled = exe.parent().unwrap().join("libmpv-2.dll");
        let library = if bundled.is_file() { bundled } else {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../vendor/x86_64/libmpv-2.dll").canonicalize().unwrap()
        };
        let _vulkan = unsafe {
            libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll"))
        }.unwrap();
        // The registered source must outlive the decoder, including on panic.
        let source = music_stream::Source::from_progressive(audio.clone());
        let decoder = music_audio::prepare_direct_test_decoder(&library).unwrap();
        unsafe { music_stream::register(&decoder, &source).unwrap(); }
        let mut loaded = false;
        let mut advanced = false;
        loop {
            let complete = poll().expect("direct delivery failed");
            if !loaded && audio.ready() {
                println!("{pass}: playable buffer at {} ms", start.elapsed().as_millis());
                decoder.command(&["loadfile", "tsugi-audio://track", "replace"]).unwrap();
                loaded = true;
            }
            decoder.wait_event(0.01, |_| false);
            let position = decoder.get_property("time-pos", Kind::Double)
                .and_then(|v| v.as_f64());
            if !advanced && position.is_some_and(|p| p > 0.05) {
                println!("{pass}: first advancing decoder position at {} ms", start.elapsed().as_millis());
                decoder.set_property("pause", "yes").unwrap();
                advanced = true;
            }
            if complete.is_some() && advanced { break; }
            assert!(start.elapsed() < Duration::from_secs(125), "direct evaluation stalled");
        }
        assert!(audio.verified());
        let duration = decoder.get_property("duration", Kind::Double)
            .and_then(|v| v.as_f64()).expect("expected recording duration");
        let to = duration * 0.5;
        decoder.command(&["seek", &to.to_string(), "absolute", "exact"]).unwrap();
        let seek_start = Instant::now();
        loop {
            decoder.wait_event(0.02, |_| false);
            if decoder.get_property("time-pos", Kind::Double).and_then(|v| v.as_f64())
                .is_some_and(|position| (position - to).abs() < 1.0) { break; }
            assert!(seek_start.elapsed() < Duration::from_secs(5), "midpoint seek stalled");
        }
    }

    #[cfg(all(windows, target_arch = "x86_64", feature = "direct-music-experiment"))]
    #[test]
    fn direct_media_fixture_decodes_and_seeks() {
        let start = Instant::now();
        let data = include_bytes!("../tests/fixtures/progressive-tone.m4a");
        let audio = ProgressiveAudio::new();
        let received = AtomicU64::new(0);
        consume(&mut Cursor::new(data.as_slice()), data.len() as u64, Mime::Mp4,
            &audio, &received, &|| Ok(())).unwrap();
        audio.finish(None);
        assert_eq!(received.load(Ordering::Acquire), data.len() as u64);
        verify_decoding("fixture", start, audio, || Ok(Some(())));
    }

    #[cfg(all(windows, target_arch = "x86_64", feature = "direct-music-experiment"))]
    #[test]
    #[ignore = "requires a recording approved for direct native delivery"]
    fn permitted_live_direct_playback() {
        let track = std::env::var("TSUGI_DIRECT_TEST_TRACK")
            .expect("Set TSUGI_DIRECT_TEST_TRACK to the approved video ID.");
        assert!(crate::youtube::music_video_id(&track), "Expected an exact video ID.");
        let target = format!("{}{track}", super::super::PREFIX);
        let revision = super::super::session_revision();
        let mut pool = Pool::new(revision);
        for pass in ["cold", "replay"] {
            let start = Instant::now();
            let mut flight = pool.start(&target, revision).expect("direct path required").unwrap();
            let audio = flight.audio();
            verify_decoding(pass, start, audio.clone(), || flight.poll());
            assert_eq!(audio.length(), Some(flight.received()));
            println!("{pass}: verified {} bytes and midpoint seek", flight.received());
        }
    }

    #[test]
    fn visitor_is_shared_until_reset_and_refusal_is_terminal() {
        let mut pool = Pool::new(0);
        let old = pool.visitor.clone();
        let other = old.clone();
        let initialized = AtomicUsize::new(0);
        thread::scope(|scope| {
            for session in [old.clone(), other] {
                let calls = &initialized;
                scope.spawn(move || assert_eq!(session.get(|| {
                    calls.fetch_add(1, Ordering::SeqCst);
                    Ok("fixture".to_owned())
                }).as_deref(), Ok("fixture")));
            }
        });
        assert_eq!(initialized.load(Ordering::SeqCst), 1);
        pool.reset(2);
        assert!(old.get(|| unreachable!()).is_ok());
        assert_eq!(pool.visitor.get(|| Err(Failure::Miss)), Err(Failure::Miss));
        let denied = Failure::Terminal("fixture refusal");
        assert_eq!(pool.visitor.get(|| Err(denied)), Err(denied));
        assert_eq!(pool.visitor.get(|| unreachable!()), Err(denied));
    }

    #[test]
    fn firefox_and_other_sources_do_not_start_direct_workers() {
        let mut pool = Pool::new(0);
        assert!(pool.start("https://www.youtube.com/watch?v=abcdefghijk", 1).is_none());
        assert!(pool.start("https://example.test/", 0).is_none());
        assert_eq!(pool.active.load(Ordering::Acquire), 0);
    }
}
