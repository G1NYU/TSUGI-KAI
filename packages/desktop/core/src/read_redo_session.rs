//! Persistent, source-scoped Reader JVM pipe. The native caller supplies the
//! verified process command; this module never accepts a renderer command,
//! filesystem path, URL, class name or HTTP headers.
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::process::{Child, Command, Stdio};
use std::sync::{atomic::{AtomicBool, Ordering}, mpsc};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};
use serde::{Deserialize, Serialize};
use crate::read_runtime::ReadJob;

const VERSION: u32 = 1;
const MAX_REQUEST: usize = 4096;
const MAX_METADATA: usize = 8 * 1024 * 1024;
const MAX_IMAGE: usize = 16 * 1024 * 1024;
const MAX_COVER: usize = 4 * 1024 * 1024;
const INVALID: &str = "Invalid Reader session protocol.";
const CLOSED: &str = "Reader source session is closed.";
const CANCELLED: &str = "Reader source session was cancelled.";
const TIMED_OUT: &str = "Reader source session timed out.";
const IO_FAILED: &str = "Reader source session communication failed.";

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CatalogueMode { Popular, Latest, Search }

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum SessionRequest {
    Ready,
    First { mode: CatalogueMode, query: Option<String> },
    Next,
    Details { id: String },
    Snapshot { id: String },
    Restore { saved: SavedTitle },
    Cover { id: String, saved: Option<SavedTitle> },
    Chapter { manga_id: String, id: String },
    Page { chapter_id: String, index: usize },
    CloseChapter { id: String },
    Shutdown,
}

/// Private, credential-free source locator. Never send this record to the
/// renderer or accept it from a renderer action.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SavedTitle {
    pub id: String,
    pub title: String,
    pub locator: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cover_locator: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Title {
    pub id: String,
    pub title: String,
    pub authors: Vec<String>,
    pub content_rating: Option<String>,
    pub state: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Chapter {
    pub id: String,
    pub title: Option<String>,
    pub number: Option<f32>,
    pub volume: Option<i32>,
    pub branch: Option<String>,
    pub scanlator: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum ReplyData {
    Ready { source: String },
    Catalogue { items: Vec<Title>, next_offset: Option<usize> },
    Details { title: Title, description: Option<String>, chapters: Vec<Chapter> },
    Snapshot { saved: SavedTitle },
    Chapter { chapter_id: String, count: usize },
    Image { chapter_id: String, index: usize, mime: String },
    CoverImage { manga_id: String, mime: String },
    Closed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum HostError { Rejected, Unsupported, SourceFailed, Timeout }

#[derive(Debug)]
pub enum SessionOutcome {
    Data { data: ReplyData, image: Vec<u8> },
    Rejected(HostError),
}

#[derive(Serialize)]
struct RequestEnvelope<'a> {
    version: u32,
    seq: u32,
    #[serde(flatten)]
    request: &'a SessionRequest,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReplyEnvelope {
    version: u32,
    seq: u32,
    data: Option<ReplyData>,
    error: Option<HostError>,
    body_bytes: usize,
}

type WireReply = (ReplyEnvelope, Vec<u8>);
type ExchangeResult = Result<WireReply, &'static str>;

pub(crate) fn valid_source(source: &str) -> bool {
    (4..=256).contains(&source.len())
        && source.as_bytes().first().is_some_and(|b| b.is_ascii_uppercase() || *b == b'_')
        && source.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
}

pub(crate) fn valid_id(id: &str, source: &str, numbers: usize) -> bool {
    if id.len() > 320 { return false; }
    let mut parts = id.split(':');
    if parts.next() != Some(source) { return false; }
    for _ in 0..numbers {
        let Some(part) = parts.next() else { return false; };
        let Ok(value) = part.parse::<i64>() else { return false; };
        if value.to_string() != part { return false; }
    }
    parts.next().is_none()
}

fn text(value: &str, limit: usize, allow_empty: bool) -> bool {
    value.len() <= limit * 4 && value.chars().count() <= limit
        && (allow_empty || !value.trim().is_empty())
        && !value.chars().any(char::is_control)
}

fn optional_text(value: Option<&str>, limit: usize) -> bool {
    value.is_none_or(|value| text(value, limit, true))
}

pub(crate) fn owns_chapter(manga: &str, chapter: &str, source: &str) -> bool {
    valid_id(manga, source, 1) && valid_id(chapter, source, 2)
        && chapter.rsplit_once(':').is_some_and(|(owner, _)| owner == manga)
}

pub(crate) fn valid_saved_title(saved: &SavedTitle, source: &str) -> bool {
    if !crate::read_engines::valid_redo_source_id(source) || !valid_id(&saved.id, source, 1)
        || !text(&saved.title, 500, false) { return false; }
    if let Some(cover) = &saved.cover_locator {
        let safe = text(cover, 4096, false) && url::Url::parse(cover).is_ok_and(|url|
            url.scheme() == "https" && url.username().is_empty() && url.password().is_none()
                && url.port().is_none() && url.host_str().is_some() && url.query().is_none()
                && url.fragment().is_none());
        if source == "MANGADEX" || !safe { return false; }
    }
    if source == "MANGADEX" {
        return saved.locator.len() == 36 && saved.locator.bytes().enumerate().all(|(i, b)| {
            if matches!(i, 8 | 13 | 18 | 23) { b == b'-' }
            else { b.is_ascii_digit() || (b'a'..=b'f').contains(&b) }
        });
    }
    let value = &saved.locator;
    // The pinned JVM additionally verifies absolute locators against the
    // canonical parser's declared domains before making any request.
    text(value, 4096, false) && value.len() <= 16_384 && value == value.trim()
        && !value.contains(['\\', '#', '?']) && !value.starts_with("//")
        && match url::Url::parse(value) {
            Ok(url) => url.scheme() == "https" && url.username().is_empty()
                && url.password().is_none() && url.port().is_none() && url.host_str().is_some(),
            Err(url::ParseError::RelativeUrlWithoutBase) => true,
            Err(_) => false,
        }
}

fn validate_request(request: &SessionRequest, source: &str) -> bool {
    match request {
        SessionRequest::First { mode: CatalogueMode::Search, query } =>
            query.as_deref().is_some_and(|q| text(q, 300, false)),
        SessionRequest::First { query, .. } => query.is_none(),
        SessionRequest::Details { id } | SessionRequest::Snapshot { id } => valid_id(id, source, 1),
        SessionRequest::Restore { saved } => valid_saved_title(saved, source),
        SessionRequest::Cover { id, saved } => valid_id(id, source, 1)
            && saved.as_ref().is_none_or(|value| value.id == *id && valid_saved_title(value, source)),
        SessionRequest::Chapter { manga_id, id } => owns_chapter(manga_id, id, source),
        SessionRequest::Page { chapter_id, index } => valid_id(chapter_id, source, 2) && *index < 2000,
        SessionRequest::CloseChapter { id } => valid_id(id, source, 2),
        SessionRequest::Ready | SessionRequest::Next | SessionRequest::Shutdown => true,
    }
}

fn encode_request(seq: u32, request: &SessionRequest) -> Result<Vec<u8>, &'static str> {
    let payload = serde_json::to_vec(&RequestEnvelope { version: VERSION, seq, request })
        .map_err(|_| INVALID)?;
    if payload.is_empty() || payload.len() > MAX_REQUEST { return Err(INVALID); }
    let mut frame = Vec::with_capacity(4 + payload.len());
    frame.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    frame.extend_from_slice(&payload);
    Ok(frame)
}

fn read_reply(reader: &mut impl Read) -> ExchangeResult {
    let mut header = [0; 4];
    reader.read_exact(&mut header).map_err(|_| IO_FAILED)?;
    let len = u32::from_be_bytes(header) as usize;
    if !(1..=MAX_METADATA).contains(&len) { return Err(INVALID); }
    let mut metadata = vec![0; len];
    reader.read_exact(&mut metadata).map_err(|_| IO_FAILED)?;
    let envelope: ReplyEnvelope = serde_json::from_slice(&metadata).map_err(|_| INVALID)?;
    let cover = matches!(&envelope.data, Some(ReplyData::CoverImage { .. }));
    if envelope.body_bytes > (if cover { MAX_COVER } else { MAX_IMAGE })
        || ((cover || matches!(&envelope.data, Some(ReplyData::Image { .. }))) != (envelope.body_bytes != 0))
        || (envelope.data.is_some() == envelope.error.is_some()) {
        return Err(INVALID);
    }
    let mut body = vec![0; envelope.body_bytes];
    reader.read_exact(&mut body).map_err(|_| IO_FAILED)?;
    Ok((envelope, body))
}

fn valid_title(title: &Title, source: &str) -> bool {
    valid_id(&title.id, source, 1) && text(&title.title, 500, false)
        && title.authors.len() <= 100 && title.authors.iter().all(|a| text(a, 500, false))
        && optional_text(title.content_rating.as_deref(), 64)
        && optional_text(title.state.as_deref(), 64)
}

fn valid_chapter(chapter: &Chapter, manga: &str, source: &str) -> bool {
    owns_chapter(manga, &chapter.id, source)
        && optional_text(chapter.title.as_deref(), 500)
        && optional_text(chapter.branch.as_deref(), 500)
        && optional_text(chapter.scanlator.as_deref(), 500)
        && chapter.number.is_none_or(|n| n.is_finite() && n > 0.0)
        && chapter.volume.is_none_or(|n| n > 0)
}

fn image_header(mime: &str, body: &[u8]) -> bool {
    match mime {
        "image/png" => body.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => body.starts_with(b"\xff\xd8\xff"),
        "image/gif" => body.starts_with(b"GIF87a") || body.starts_with(b"GIF89a"),
        "image/webp" => body.starts_with(b"RIFF") && body.get(8..12) == Some(b"WEBP"),
        _ => false,
    }
}

fn validate_reply(source: &str, seq: u32, request: &SessionRequest, reply: WireReply)
    -> Result<SessionOutcome, &'static str> {
    let (envelope, image) = reply;
    if envelope.version != VERSION || envelope.seq != seq || envelope.body_bytes != image.len() {
        return Err(INVALID);
    }
    if let Some(error) = envelope.error {
        if envelope.data.is_some() || !image.is_empty() { return Err(INVALID); }
        return Ok(SessionOutcome::Rejected(error));
    }
    let data = envelope.data.ok_or(INVALID)?;
    let valid = match (request, &data) {
        (SessionRequest::Ready, ReplyData::Ready { source: actual }) => actual == source,
        (SessionRequest::First { .. } | SessionRequest::Next, ReplyData::Catalogue { items, next_offset }) => {
            let mut ids = std::collections::BTreeSet::new();
            items.len() <= 500 && next_offset.is_none_or(|n| (1..=10_000).contains(&n))
                && items.iter().all(|item| valid_title(item, source) && ids.insert(item.id.as_str()))
        }
        (SessionRequest::Details { id }, ReplyData::Details { title, description, chapters })
        | (SessionRequest::Restore { saved: SavedTitle { id, .. } }, ReplyData::Details { title, description, chapters }) => {
            let mut ids = std::collections::BTreeSet::new();
            title.id == *id && valid_title(title, source) && optional_text(description.as_deref(), 20_000)
                && chapters.len() <= 10_000 && chapters.iter().all(|chapter|
                    valid_chapter(chapter, id, source) && ids.insert(chapter.id.as_str()))
        }
        (SessionRequest::Snapshot { id }, ReplyData::Snapshot { saved }) =>
            saved.id == *id && valid_saved_title(saved, source),
        (SessionRequest::Chapter { id, .. }, ReplyData::Chapter { chapter_id, count }) =>
            chapter_id == id && (1..=2000).contains(count),
        (SessionRequest::Page { chapter_id, index }, ReplyData::Image { chapter_id: got, index: at, mime }) =>
            got == chapter_id && at == index && image.len() <= MAX_IMAGE && image_header(mime, &image),
        (SessionRequest::Cover { id, .. }, ReplyData::CoverImage { manga_id, mime }) =>
            id == manga_id && image.len() <= MAX_COVER && image_header(mime, &image),
        (SessionRequest::CloseChapter { .. } | SessionRequest::Shutdown, ReplyData::Closed) => true,
        _ => false,
    };
    if !valid { return Err(INVALID); }
    Ok(SessionOutcome::Data { data, image })
}

struct Exchange {
    frame: Vec<u8>,
    reply: mpsc::SyncSender<ExchangeResult>,
}

/// One in-flight request, one private stdin/stdout pair and a parent-owned
/// Windows Job Object. Any transport failure invalidates the session; logical
/// parser errors are recoverable. This is lifetime containment, not a sandbox.
pub struct NativeSession {
    job: Option<ReadJob>,
    child: Child,
    sender: Option<mpsc::SyncSender<Exchange>>,
    io: Option<JoinHandle<()>>,
    source: String,
    seq: u32,
}

impl NativeSession {
    /// Internal native-only constructor. The production integration must use
    /// verified packaged assets and hold the dedicated data lock for its lifetime.
    pub(crate) fn start(command: &mut Command, source: &str, stopped: &AtomicBool)
        -> Result<Self, &'static str> {
        if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
        if !valid_source(source) { return Err(INVALID); }
        let job = ReadJob::new()?;
        let child = command.creation_flags(0x08000000)
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
            .spawn().map_err(|_| IO_FAILED)?;
        // Own the process immediately so early failures also reap it.
        let mut session = Self { job: Some(job), child, sender: None, io: None,
            source: source.to_owned(), seq: 1 };
        session.job.as_ref().ok_or(CLOSED)?.attach(&session.child)?;
        let mut stdin = session.child.stdin.take().ok_or(IO_FAILED)?;
        let mut stdout = session.child.stdout.take().ok_or(IO_FAILED)?;
        let (sender, receiver) = mpsc::sync_channel::<Exchange>(1);
        // Only release the JVM gate after the child has been contained.
        if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
        stdin.write_all(&[1]).map_err(|_| IO_FAILED)?;
        session.io = Some(thread::Builder::new().name("reader-session-stdio".into()).spawn(move || {
            while let Ok(exchange) = receiver.recv() {
                let result = stdin.write_all(&exchange.frame).and_then(|_| stdin.flush())
                    .map_err(|_| IO_FAILED).and_then(|_| read_reply(&mut stdout));
                let failed = result.is_err();
                if exchange.reply.send(result).is_err() || failed { break; }
            }
        }).map_err(|_| IO_FAILED)?);
        session.sender = Some(sender);
        Ok(session)
    }

    /// A chapter capability is no longer valid after the host or pipe dies,
    /// even if the caller is about to perform a local-only progress write.
    pub(crate) fn is_live(&mut self) -> bool {
        if self.sender.is_none() { return false; }
        if self.io.as_ref().is_none_or(|io| io.is_finished())
            || !matches!(self.child.try_wait(), Ok(None)) {
            self.terminate();
            return false;
        }
        true
    }

    pub fn request(&mut self, request: SessionRequest, stopped: &AtomicBool)
        -> Result<SessionOutcome, &'static str> {
        self.request_with_timeout(request, stopped, Duration::from_secs(60))
    }

    fn request_with_timeout(&mut self, request: SessionRequest, stopped: &AtomicBool, timeout: Duration)
        -> Result<SessionOutcome, &'static str> {
        if self.sender.is_none() { return Err(CLOSED); }
        if stopped.load(Ordering::Acquire) {
            self.terminate();
            return Err(CANCELLED);
        }
        if !validate_request(&request, &self.source) { return Err(INVALID); }
        let seq = self.seq;
        if seq > i32::MAX as u32 {
            self.terminate();
            return Err(INVALID);
        }
        let frame = encode_request(seq, &request)?;
        let (reply, receiver) = mpsc::sync_channel(1);
        let sent = self.sender.as_ref().ok_or(CLOSED)?.try_send(Exchange { frame, reply });
        if sent.is_err() {
            self.terminate();
            return Err(IO_FAILED);
        }
        self.seq += 1;
        let deadline = Instant::now() + timeout;
        let result = loop {
            if stopped.load(Ordering::Acquire) { break Err(CANCELLED); }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() { break Err(TIMED_OUT); }
            match receiver.recv_timeout(remaining.min(Duration::from_millis(20))) {
                Ok(result) => break result.and_then(|wire| validate_reply(&self.source, seq, &request, wire)),
                Err(mpsc::RecvTimeoutError::Disconnected) => break Err(IO_FAILED),
                Err(mpsc::RecvTimeoutError::Timeout) => (),
            }
        };
        match &result {
            Err(_) => self.terminate(),
            Ok(SessionOutcome::Data { data: ReplyData::Closed, .. })
                if matches!(request, SessionRequest::Shutdown) => self.finish(),
            _ => (),
        }
        result
    }

    pub(crate) fn shutdown_for_update(&mut self) -> Result<(), &'static str> {
        // With the actor idle, dropping the sender closes the child's stdin.
        // RedoSessionProtocol treats that EOF as a normal shutdown.
        self.sender.take();
        crate::read_runtime::wait_for_reader_update_exit(&mut self.child, self.job.as_ref(), Duration::from_secs(5))?;
        if let Some(io) = self.io.take() { io.join().map_err(|_| IO_FAILED)?; }
        drop(self.job.take());
        Ok(())
    }

    pub(crate) fn update_exit_observed(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(Some(_)))
            && self.job.as_ref().is_none_or(|job| job.is_idle() == Ok(true))
    }

    fn finish(&mut self) {
        // Shutdown was acknowledged. Close the pipe and allow a short normal
        // JVM exit before using the same fail-closed Job Object cleanup.
        self.sender.take();
        let deadline = Instant::now() + Duration::from_secs(2);
        while Instant::now() < deadline {
            match self.child.try_wait() {
                Ok(None) => thread::sleep(Duration::from_millis(20)),
                _ => break,
            }
        }
        self.terminate();
    }

    fn terminate(&mut self) {
        self.sender.take();
        // Closing the job terminates all descendants, unblocking pipe I/O.
        self.job.take();
        let _ = self.child.kill();
        let _ = self.child.wait();
        if let Some(io) = self.io.take() { let _ = io.join(); }
    }
}

impl Drop for NativeSession {
    fn drop(&mut self) { self.terminate(); }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::{io::Cursor, path::PathBuf};

    fn frame(metadata: serde_json::Value, body: &[u8]) -> Vec<u8> {
        let json = serde_json::to_vec(&metadata).unwrap();
        let mut bytes = (json.len() as u32).to_be_bytes().to_vec();
        bytes.extend(json);
        bytes.extend(body);
        bytes
    }

    #[test]
    fn generic_saved_locators_keep_source_and_signed_identity() {
        let mut saved = SavedTitle { id: "HTML_SOURCE:-9223372036854775808".into(),
            title: "Original fixture".into(), locator: "/series/edition-one".into(), cover_locator: None };
        assert!(valid_saved_title(&saved, "HTML_SOURCE"));
        assert!(!valid_saved_title(&saved, "OTHER_SOURCE"));
        for invalid in ["//foreign.example/a", "file:///local", "https://user@example.com/a",
            "https://example.com:8080/a", "/series?token=test", "/series#private", "/series\\path"] {
            saved.locator = invalid.into();
            assert!(!valid_saved_title(&saved, "HTML_SOURCE"), "{invalid}");
        }
        saved.locator = "https://www.example.org/series/original".into();
        assert!(valid_saved_title(&saved, "HTML_SOURCE"));
    }

    #[test]
    fn bounded_framing_and_sequence_validation() {
        let request = SessionRequest::First { mode: CatalogueMode::Search, query: Some("Original".into()) };
        let encoded = encode_request(1, &request).unwrap();
        assert_eq!(u32::from_be_bytes(encoded[..4].try_into().unwrap()) as usize, encoded.len() - 4);
        assert_eq!(serde_json::from_slice::<serde_json::Value>(&encoded[4..]).unwrap(),
            json!({"version":1,"seq":1,"kind":"first","mode":"search","query":"Original"}));
        let valid = json!({"version":1,"seq":1,"data":{"kind":"catalogue","items":[
            {"id":"MANGADEX:-9223372036854775808","title":"Original","authors":[],"contentRating":null,"state":null}
        ],"nextOffset":1},"error":null,"bodyBytes":0});
        let reply = read_reply(&mut Cursor::new(frame(valid.clone(), &[]))).unwrap();
        assert!(validate_reply("MANGADEX", 1, &request, reply).is_ok());
        let reply = read_reply(&mut Cursor::new(frame(valid.clone(), &[]))).unwrap();
        assert_eq!(validate_reply("MANGADEX", 2, &request, reply).unwrap_err(), INVALID);
        let mut wrong = valid.clone();
        wrong["data"]["items"][0]["id"] = json!("OTHER_SOURCE:1");
        let reply = read_reply(&mut Cursor::new(frame(wrong, &[]))).unwrap();
        assert_eq!(validate_reply("MANGADEX", 1, &request, reply).unwrap_err(), INVALID);
        let mut extra = valid.clone();
        extra["url"] = json!("https://fixture.invalid");
        assert!(read_reply(&mut Cursor::new(frame(extra, &[]))).is_err());
        assert_eq!(read_reply(&mut Cursor::new(((MAX_METADATA + 1) as u32).to_be_bytes())).unwrap_err(), INVALID);
        assert!(read_reply(&mut Cursor::new([0, 0, 0, 9, b'{'])).is_err());
        assert!(!validate_request(&SessionRequest::Chapter { manga_id: "MANGADEX:1".into(),
            id: "MANGADEX:2:3".into() }, "MANGADEX"));
        for bad in ["MANGADEX:+1", "MANGADEX:01", "MANGADEX:-0", "MANGADEX:9223372036854775808"] {
            assert!(!valid_id(bad, "MANGADEX", 1));
        }
    }

    #[test]
    fn image_requires_expected_owner_index_signature_and_bounded_body() {
        let request = SessionRequest::Page { chapter_id: "MANGADEX:1:2".into(), index: 0 };
        let png = b"\x89PNG\r\n\x1a\noriginal";
        let valid = json!({"version":1,"seq":5,"data":{"kind":"image","chapterId":"MANGADEX:1:2",
            "index":0,"mime":"image/png"},"error":null,"bodyBytes":png.len()});
        let reply = read_reply(&mut Cursor::new(frame(valid.clone(), png))).unwrap();
        assert!(validate_reply("MANGADEX", 5, &request, reply).is_ok());
        let reply = read_reply(&mut Cursor::new(frame(valid.clone(), &vec![0; png.len()]))).unwrap();
        assert_eq!(validate_reply("MANGADEX", 5, &request, reply).unwrap_err(), INVALID);
        let mut wrong = valid.clone();
        wrong["data"]["index"] = json!(1);
        let reply = read_reply(&mut Cursor::new(frame(wrong, png))).unwrap();
        assert_eq!(validate_reply("MANGADEX", 5, &request, reply).unwrap_err(), INVALID);
        let mut oversized = valid;
        oversized["bodyBytes"] = json!(MAX_IMAGE + 1);
        assert_eq!(read_reply(&mut Cursor::new(frame(oversized, &[]))).unwrap_err(), INVALID);
    }

    #[test]
    fn cover_rejects_wrong_owner_and_oversized_body_before_allocation() {
        let request = SessionRequest::Cover { id:"MANGADEX:1".into(), saved:None };
        let png=b"\x89PNG\r\n\x1a\noriginal";
        let valid=json!({"version":1,"seq":1,"data":{"kind":"cover-image","mangaId":"MANGADEX:1","mime":"image/png"},
            "error":null,"bodyBytes":png.len()});
        assert!(validate_reply("MANGADEX",1,&request,read_reply(&mut Cursor::new(frame(valid.clone(),png))).unwrap()).is_ok());
        let mut wrong=valid.clone();
        wrong["data"]["mangaId"]=json!("MANGADEX:2");
        assert!(validate_reply("MANGADEX",1,&request,read_reply(&mut Cursor::new(frame(wrong,png))).unwrap()).is_err());
        let mut oversized=valid;
        oversized["bodyBytes"]=json!(MAX_COVER+1);
        assert_eq!(read_reply(&mut Cursor::new(frame(oversized,&[]))).unwrap_err(),INVALID);
    }

    struct FixtureDirectory(PathBuf);
    impl FixtureDirectory {
        fn new() -> Self {
            let mut bytes = [0u8; 16];
            getrandom::fill(&mut bytes).unwrap();
            let id: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
            let root = std::env::temp_dir().join(format!("tsugi-redo-session-{id}"));
            let user = crate::read_runtime::private_storage::CurrentUser::get().unwrap();
            assert!(user.create_root(&root).unwrap());
            Self(root)
        }
    }
    impl Drop for FixtureDirectory {
        fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
    }

    fn fixture_command(root: &FixtureDirectory, main_class: &str) -> Command {
        let java = std::env::var_os("TSUGI_REDO_HOST_JAVA").expect("staged JVM");
        let cp_file = std::env::var_os("TSUGI_REDO_HOST_CLASSPATH_FILE").expect("staged classpath");
        let classpath = std::fs::read_to_string(cp_file).unwrap();
        let mut command = Command::new(java);
        command.args(["-Xmx512m", "-Djava.awt.headless=true", "-cp"])
            .arg(classpath.trim_end_matches(['\r', '\n']))
            .arg(main_class).current_dir(&root.0)
            .env_remove("JAVA_TOOL_OPTIONS").env_remove("JDK_JAVA_OPTIONS")
            .env_remove("_JAVA_OPTIONS").env_remove("CLASSPATH");
        command
    }

    fn data(outcome: SessionOutcome) -> (ReplyData, Vec<u8>) {
        match outcome {
            SessionOutcome::Data { data, image } => (data, image),
            SessionOutcome::Rejected(error) => panic!("unexpected host rejection: {error:?}"),
        }
    }

    #[test]
    #[ignore = "requires pinned offline JVM parser fixture"]
    fn actual_parser_reads_across_native_persistent_session() {
        let root = FixtureDirectory::new();
        let stopped = AtomicBool::new(false);
        let mut cmd = fixture_command(&root, "org.tsugi.reader.redo.host.RedoOfflineSessionMain");
        let mut session = NativeSession::start(&mut cmd, "MANGADEX", &stopped).unwrap();
        assert!(matches!(session.request(SessionRequest::Ready, &stopped).unwrap(),
            SessionOutcome::Data { data: ReplyData::Ready { source }, .. } if source == "MANGADEX"));
        let (ReplyData::Catalogue { items, next_offset }, _) = data(session.request(
            SessionRequest::First { mode: CatalogueMode::Popular, query: None }, &stopped).unwrap())
            else { panic!("expected catalogue"); };
        assert_eq!(items.len(), 2);
        assert_eq!(next_offset, Some(2));
        let id = items[0].id.clone();
        let (ReplyData::Catalogue { items, next_offset }, _) = data(session.request(SessionRequest::Next, &stopped).unwrap())
            else { panic!("expected second batch"); };
        assert_eq!(items[0].title, "Original C");
        assert_eq!(next_offset, Some(4));
        let (ReplyData::Details { title, chapters, .. }, _) = data(session.request(
            SessionRequest::Details { id: id.clone() }, &stopped).unwrap())
            else { panic!("expected details"); };
        assert_eq!(title.title, "Original A");
        let chapter = chapters[0].id.clone();
        let (ReplyData::Chapter { count, .. }, _) = data(session.request(
            SessionRequest::Chapter { manga_id: id, id: chapter.clone() }, &stopped).unwrap())
            else { panic!("expected chapter"); };
        assert_eq!(count, 1);
        let page = || SessionRequest::Page { chapter_id: chapter.clone(), index: 0 };
        let (ReplyData::Image { mime, .. }, image) = data(session.request(page(), &stopped).unwrap())
            else { panic!("expected image"); };
        assert_eq!(mime, "image/png");
        assert!(image_header(&mime, &image));
        let (ReplyData::Catalogue { items, .. }, _) = data(session.request(
            SessionRequest::First { mode: CatalogueMode::Search, query: Some("Original".into()) }, &stopped).unwrap())
            else { panic!("expected search catalogue"); };
        assert_eq!(items.len(), 2);
        assert_eq!(data(session.request(page(), &stopped).unwrap()).1, image);
        data(session.request(SessionRequest::CloseChapter { id: chapter.clone() }, &stopped).unwrap());
        assert!(matches!(session.request(page(), &stopped).unwrap(), SessionOutcome::Rejected(HostError::Rejected)));
        data(session.request(SessionRequest::Shutdown, &stopped).unwrap());
        assert!(session.child.try_wait().unwrap().is_some());
        assert_eq!(session.request(SessionRequest::Next, &stopped).unwrap_err(), CLOSED);
    }

    #[test]
    #[ignore = "requires pinned offline JVM parser fixture"]
    fn saved_library_and_progress_restore_in_fresh_jvm() {
        use crate::read_redo_library::{LibraryStore, SavedReader};
        let root = FixtureDirectory::new();
        let storage = root.0.join("saved-library");
        let stopped = AtomicBool::new(false);
        let mut cmd = fixture_command(&root, "org.tsugi.reader.redo.host.RedoOfflineSessionMain");
        let mut store = LibraryStore::open(&storage).unwrap();
        let mut reader = SavedReader::new(NativeSession::start(&mut cmd, "MANGADEX", &stopped).unwrap());
        let ReplyData::Catalogue { items, .. } = reader.catalogue(
            SessionRequest::First { mode: CatalogueMode::Popular, query: None }, &stopped).unwrap()
            else { panic!("expected catalogue"); };
        let id = items[0].id.clone();
        let ReplyData::Details { chapters, .. } = reader.details(&id, &store, &stopped).unwrap()
            else { panic!("expected details"); };
        let chapter = chapters[0].id.clone();
        reader.set_library(&id, true, &mut store, &stopped).unwrap();
        let open = reader.open_chapter(&id, &chapter, &store, &stopped).unwrap();
        let (_, image) = reader.page(&chapter, &open.session, 0, &stopped).unwrap();
        let saved = reader.progress(&chapter, &open.session, 0, true, &mut store, &stopped).unwrap();
        assert!(saved.finished);
        assert!(reader.progress(&chapter, "stale-session", 0, false, &mut store, &stopped).is_err());
        assert_eq!(store.rows(true).len(), 1);
        assert_eq!(store.rows(false)[0].last_chapter.as_deref(), Some(chapter.as_str()));
        reader.shutdown(&stopped).unwrap();
        drop(reader);
        drop(store);

        let mut store = LibraryStore::open(&storage).unwrap();
        let rows = store.rows(true);
        assert_eq!(rows[0].id, id);
        assert_eq!(rows[0].progress.as_ref().unwrap(), &saved);
        let public = serde_json::to_string(&rows).unwrap();
        assert!(!public.contains("locator"));
        assert!(!public.contains("10000000-0000-4000-8000-000000000001"));
        let mut reader = SavedReader::new(NativeSession::start(&mut cmd, "MANGADEX", &stopped).unwrap());
        // Restore without catalogue replay; ask the actual parser for fresh
        // details and pages belonging to the exact saved identity.
        let ReplyData::Details { title, chapters, .. } = reader.details(&id, &store, &stopped).unwrap()
            else { panic!("expected restored details"); };
        assert_eq!(title.id, id);
        assert_eq!(chapters[0].id, chapter);
        let resumed = reader.open_chapter(&id, &chapter, &store, &stopped).unwrap();
        assert_ne!(resumed.session, open.session);
        assert_eq!(resumed.resume, saved);
        assert_eq!(reader.page(&chapter, &resumed.session, 0, &stopped).unwrap().1, image);
        assert!(reader.progress(&chapter, &open.session, 0, false, &mut store, &stopped).is_err());
        assert!(!reader.close_chapter(&chapter, &open.session, &stopped).unwrap());
        reader.set_library(&id, false, &mut store, &stopped).unwrap();
        assert!(store.rows(true).is_empty());
        assert_eq!(store.rows(false).len(), 1);
        reader.shutdown(&stopped).unwrap();
    }

    #[test]
    #[ignore = "requires pinned offline JVM parser fixture"]
    fn terminated_worker_cannot_write_old_chapter_progress() {
        use crate::read_redo_library::{LibraryStore, SavedReader};
        let root = FixtureDirectory::new();
        let stopped = AtomicBool::new(false);
        let mut cmd = fixture_command(&root, "org.tsugi.reader.redo.host.RedoOfflineSessionMain");
        let mut store = LibraryStore::open(&root.0.join("saved-library")).unwrap();
        let mut reader = SavedReader::new(NativeSession::start(&mut cmd, "MANGADEX", &stopped).unwrap());
        let ReplyData::Catalogue { items, .. } = reader.catalogue(
            SessionRequest::First { mode: CatalogueMode::Popular, query: None }, &stopped).unwrap()
            else { panic!("expected catalogue"); };
        let id = items[0].id.clone();
        let ReplyData::Details { chapters, .. } = reader.details(&id, &store, &stopped).unwrap()
            else { panic!("expected details"); };
        let chapter = chapters[0].id.clone();
        let open = reader.open_chapter(&id, &chapter, &store, &stopped).unwrap();
        reader.page(&chapter, &open.session, 0, &stopped).unwrap();
        assert!(store.rows(false).is_empty());

        // Cancel a request to deterministically terminate the JVM. Reset the
        // test flag only, to model a late queued write after transport failure.
        stopped.store(true, Ordering::Release);
        assert!(reader.page(&chapter, &open.session, 0, &stopped).is_err());
        stopped.store(false, Ordering::Release);
        assert_eq!(reader.progress(&chapter, &open.session, 0, true, &mut store, &stopped)
            .unwrap_err(), "Reading session changed. Open the chapter again.");
        assert!(store.rows(false).is_empty(), "dead session must not create history");
        assert!(!reader.close_chapter(&chapter, &open.session, &stopped).unwrap());
    }

    #[test]
    #[ignore = "requires offline blocked JVM fixture"]
    fn timeout_and_cancellation_reap_persistent_process() {
        let root = FixtureDirectory::new();
        let stopped = AtomicBool::new(false);
        let mut cmd = fixture_command(&root, "org.tsugi.reader.redo.host.RedoBlockedSessionMain");
        let mut session = NativeSession::start(&mut cmd, "MANGADEX", &stopped).unwrap();
        assert_eq!(session.request_with_timeout(SessionRequest::Next, &stopped, Duration::from_millis(150))
            .unwrap_err(), TIMED_OUT);
        assert!(session.child.try_wait().unwrap().is_some());
        let mut session = NativeSession::start(&mut cmd, "MANGADEX", &stopped).unwrap();
        thread::scope(|scope| {
            scope.spawn(|| {
                thread::sleep(Duration::from_millis(100));
                stopped.store(true, Ordering::Release);
            });
            assert_eq!(session.request(SessionRequest::Next, &stopped).unwrap_err(), CANCELLED);
        });
        assert!(session.child.try_wait().unwrap().is_some());
    }
}
