//! Opt-in Windows research playback adapter. One private, anonymous worker;
//! local initialization only; no alternate transport after a selected request.
use super::{ProgressiveAudio, SessionTemporary, session_revision};
use crate::read_runtime::ReadJob;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io::{Read, Write};
use std::os::windows::{fs::MetadataExt, process::CommandExt};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{
    Arc, atomic::{AtomicBool, AtomicU64, Ordering},
    mpsc::{self, Receiver, RecvTimeoutError, TryRecvError},
};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

const FAILURE: &str = "The experimental resident music transport could not complete playback.";
const CANCELLED: &str = "YouTube audio transfer stopped.";
const CHANGED: &str = "YouTube session changed. Play the track again.";
const MAX_AUDIO: u64 = 64 * 1024 * 1024;
const MAX_AGE: Duration = Duration::from_secs(600);
const MAX_SELECTIONS: u32 = 8;
const START_LIMIT: Duration = Duration::from_secs(12);
const TRANSFER_LIMIT: Duration = Duration::from_secs(120);
const RETRY_DELAY: Duration = Duration::from_secs(30);
const POLL: Duration = Duration::from_millis(20);
const MANIFEST: &str = "RESIDENT-RUNTIME-SHA256.json";
const SCRIPT: &str = "resident-music-worker.py";

fn check_cancel(cancel: &AtomicBool) -> Result<(), &'static str> {
    if cancel.load(Ordering::Acquire) { Err(CANCELLED) } else { Ok(()) }
}

// The manifest is build-stage integrity evidence, not a signature. Only the
// explicitly staged sibling runtime is considered; never use PATH or web input.
fn metadata(path: &Path) -> Result<fs::Metadata, &'static str> {
    let meta = fs::symlink_metadata(path).map_err(|_| FAILURE)?;
    if meta.file_attributes() & 0x400 != 0 { return Err(FAILURE); }
    Ok(meta)
}

fn verify_runtime(root: &Path, cancel: &AtomicBool) -> Result<(), &'static str> {
    if !metadata(root)?.is_dir() { return Err(FAILURE); }
    let manifest = root.join(MANIFEST);
    let info = metadata(&manifest)?;
    if !info.is_file() || info.len() > 1024 * 1024 { return Err(FAILURE); }
    let mut expected: BTreeMap<String, String> = serde_json::from_slice(&fs::read(&manifest).map_err(|_| FAILURE)?)
        .map_err(|_| FAILURE)?;
    if expected.len() > 5000 || !["python.exe", "python314.dll", "python314.zip", "python314._pth", SCRIPT]
        .iter().all(|name| expected.contains_key(*name)) { return Err(FAILURE); }
    let mut directories = vec![root.to_path_buf()];
    let mut total = 0u64;
    let mut entries = 0usize;
    while let Some(dir) = directories.pop() {
        for entry in fs::read_dir(dir).map_err(|_| FAILURE)? {
            check_cancel(cancel)?;
            let path = entry.map_err(|_| FAILURE)?.path();
            entries += 1;
            if entries > 10000 { return Err(FAILURE); }
            let info = metadata(&path)?;
            if info.is_dir() { directories.push(path); continue; }
            if !info.is_file() { return Err(FAILURE); }
            let name = path.strip_prefix(root).map_err(|_| FAILURE)?.to_str().ok_or(FAILURE)?.replace('\\', "/");
            if name == MANIFEST { continue; }
            total = total.checked_add(info.len()).ok_or(FAILURE)?;
            if total > 128 * 1024 * 1024 { return Err(FAILURE); }
            let hash = expected.remove(&name).ok_or(FAILURE)?;
            let bytes = fs::read(path).map_err(|_| FAILURE)?;
            if bytes.len() as u64 != info.len() || format!("{:x}", Sha256::digest(&bytes)) != hash { return Err(FAILURE); }
            if name == SCRIPT && bytes.as_slice() != include_bytes!("../../scripts/resident-music-worker.py") { return Err(FAILURE); }
            if name == "python314._pth" && bytes.as_slice() != b"python314.zip\r\n.\r\nsite-packages\r\n"
                && bytes.as_slice() != b"python314.zip\n.\nsite-packages\n" { return Err(FAILURE); }
        }
    }
    if !expected.is_empty() { return Err(FAILURE); }
    check_cancel(cancel)
}

#[derive(Clone)]
struct Config {
    root: PathBuf,
    script: PathBuf,
    deno: Option<PathBuf>,
}
impl Config {
    fn installed() -> Option<Self> {
        let exe = std::env::current_exe().ok()?;
        let directory = exe.parent()?;
        let root = directory.join("resident-music-runtime");
        let deno = directory.join("music-tools/deno.exe");
        if !root.join("python.exe").is_file() || !deno.is_file() { return None; }
        Some(Self { script: root.join(SCRIPT), root, deno: Some(deno) })
    }

    fn wire_id<'a>(&self, id: &'a str) -> Option<&'a str> {
        #[cfg(test)]
        if self.deno.is_none() {
            return match id {
                "A1234567890" => Some("second"),
                "B1234567890" => Some("first"),
                "C1234567890" => Some("deny"),
                "D1234567890" => Some("short"),
                "E1234567890" => Some("opus"),
                _ => None,
            };
        }
        (self.deno.is_some() && id.len() == 11
            && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))).then_some(id)
    }
}

struct Frame { kind: u8, sequence: u32, bytes: Vec<u8> }
fn read_frame(reader: &mut impl Read) -> Result<Frame, &'static str> {
    let mut header = [0; 9];
    reader.read_exact(&mut header).map_err(|_| FAILURE)?;
    let sequence = u32::from_be_bytes(header[1..5].try_into().unwrap());
    let size = u32::from_be_bytes(header[5..9].try_into().unwrap()) as usize;
    if !matches!((header[0], size), (b'R', 2) | (b'L' | b'D', 8) | (b'E', 0 | 1))
        && !(header[0] == b'B' && (1..=16 * 1024).contains(&size)) { return Err(FAILURE); }
    let mut bytes = vec![0; size];
    reader.read_exact(&mut bytes).map_err(|_| FAILURE)?;
    Ok(Frame { kind: header[0], sequence, bytes })
}

fn failure_message(code: &[u8]) -> &'static str {
    match code {
        [1] => "YouTube requires verification or sign-in for this track. Retry when access is available.",
        [2] => "YouTube refused access to this stream (HTTP 403).",
        [3] => "YouTube is rate limiting playback (HTTP 429).",
        [4] => "Temporary YouTube network failure in the resident transport. Retry the track.",
        _ => FAILURE,
    }
}

struct Worker {
    child: Child,
    input: ChildStdin,
    frames: Option<Receiver<Result<Frame, &'static str>>>,
    reader: Option<JoinHandle<()>>,
    job: Option<ReadJob>,
    _temporary: SessionTemporary,
    created: Instant,
    sequence: u32,
}
impl Worker {
    fn launch(config: Config, cancel: &AtomicBool) -> Result<Self, &'static str> {
        if let Some(deno) = &config.deno {
            verify_runtime(&config.root, cancel)?;
            if !metadata(deno)?.is_file() { return Err(FAILURE); }
        }
        check_cancel(cancel)?;
        let temporary = SessionTemporary::create_named("tsugi-resident")?;
        let mut command = Command::new(config.root.join("python.exe"));
        command.args(["-I", "-B"]).arg(&config.script);
        if let Some(deno) = &config.deno { command.arg("--deno").arg(deno); }
        else { command.arg("--worker"); }
        command.current_dir(&temporary.0).env("TEMP", &temporary.0).env("TMP", &temporary.0)
            .env("TMPDIR", &temporary.0).creation_flags(0x08000000)
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        let job = ReadJob::new().map_err(|_| FAILURE)?;
        let mut child = command.spawn().map_err(|_| FAILURE)?;
        if job.attach(&child).is_err() {
            let _ = child.kill(); let _ = child.wait(); return Err(FAILURE);
        }
        let input = child.stdin.take().expect("piped input");
        let mut output = child.stdout.take().expect("piped output");
        let (send, receive) = mpsc::sync_channel(4);
        let reader = thread::spawn(move || loop {
            let frame = read_frame(&mut output);
            let stop = frame.is_err();
            if send.send(frame).is_err() || stop { break; }
        });
        let mut worker = Self { child, input, frames: Some(receive), reader: Some(reader), job: Some(job),
            _temporary: temporary, created: Instant::now(), sequence: 0 };
        check_cancel(cancel)?;
        if config.deno.is_some() { worker.input.write_all(b"1").map_err(|_| FAILURE)?; worker.input.flush().map_err(|_| FAILURE)?; }
        let deadline = Instant::now() + START_LIMIT;
        loop {
            check_cancel(cancel)?;
            if Instant::now() >= deadline { return Err(FAILURE); }
            match worker.frames.as_ref().unwrap().recv_timeout(POLL) {
                Ok(Ok(ready)) if ready.kind == b'R' && ready.sequence == 0
                    && (config.deno.is_some() == (ready.bytes == [0, 0])) => return Ok(worker),
                Err(RecvTimeoutError::Timeout) => continue,
                _ => return Err(FAILURE),
            }
        }
    }
    fn healthy(&mut self) -> bool {
        self.sequence < MAX_SELECTIONS && self.created.elapsed() < MAX_AGE
            && matches!(self.child.try_wait(), Ok(None))
            && matches!(self.frames.as_ref().unwrap().try_recv(), Err(TryRecvError::Empty))
    }
    fn transfer(&mut self, id: &str, state: &TransferState) -> Result<(), &'static str> {
        state.check()?;
        if !self.healthy() { return Err(FAILURE); }
        self.sequence += 1;
        writeln!(self.input, "{} {}", self.sequence, id).map_err(|_| FAILURE)?;
        self.input.flush().map_err(|_| FAILURE)?;
        let mut length = None;
        let mut received = 0u64;
        loop {
            state.check()?;
            let frame = match self.frames.as_ref().unwrap().recv_timeout(POLL) {
                Ok(frame) => frame?,
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => return Err(FAILURE),
            };
            state.check()?;
            if frame.sequence != self.sequence { return Err(FAILURE); }
            match frame.kind {
                b'B' => {
                    received += frame.bytes.len() as u64;
                    if received > MAX_AUDIO || length.is_some_and(|len| received > len) { return Err(FAILURE); }
                    state.audio.append(&frame.bytes)?;
                    state.received.store(received, Ordering::Release);
                }
                b'L' => {
                    let len = u64::from_be_bytes(frame.bytes.try_into().map_err(|_| FAILURE)?);
                    if length.is_some() || len == 0 || len < received || len > MAX_AUDIO { return Err(FAILURE); }
                    length = Some(len);
                    state.audio.set_length(len);
                }
                b'D' => {
                    let len = u64::from_be_bytes(frame.bytes.try_into().map_err(|_| FAILURE)?);
                    if length != Some(len) || received != len { return Err(FAILURE); }
                    return state.check();
                }
                b'E' => return Err(failure_message(&frame.bytes)),
                _ => return Err(FAILURE),
            }
        }
    }
}
impl Drop for Worker {
    fn drop(&mut self) {
        self.frames.take();
        self.job.take();
        let _ = self.child.kill(); let _ = self.child.wait();
        if let Some(reader) = self.reader.take() { let _ = reader.join(); }
    }
}

struct TransferState {
    audio: Arc<ProgressiveAudio>,
    received: AtomicU64,
    cancelled: AtomicBool,
    revision: u64,
    deadline: Instant,
}
impl TransferState {
    fn check(&self) -> Result<(), &'static str> {
        check_cancel(&self.cancelled)?;
        if self.revision != session_revision() { return Err(CHANGED); }
        if Instant::now() >= self.deadline { return Err(FAILURE); }
        Ok(())
    }
}

pub(super) struct ResidentTransfer {
    state: Arc<TransferState>,
    result: Receiver<Result<(), &'static str>>,
    thread: Option<JoinHandle<()>>,
}
impl ResidentTransfer {
    pub(super) fn progressive_audio(&self) -> Arc<ProgressiveAudio> { self.state.audio.clone() }
    pub(super) fn received_bytes(&self) -> u64 { self.state.received.load(Ordering::Acquire) }
    pub(super) fn poll(&mut self) -> Result<Option<Vec<u8>>, &'static str> {
        self.state.check()?;
        match self.result.try_recv() {
            Ok(Ok(())) if self.state.audio.verified() => Ok(Some(Vec::new())),
            Ok(Err(message)) => Err(message),
            Err(TryRecvError::Empty) => Ok(None),
            _ => Err(FAILURE),
        }
    }
}
impl Drop for ResidentTransfer {
    fn drop(&mut self) {
        self.state.cancelled.store(true, Ordering::Release);
        self.state.audio.finish(Some(CANCELLED));
        if let Some(thread) = self.thread.take() { let _ = thread.join(); }
    }
}

// One owned worker slot. A warm task performs local initialization only.
// An active transfer leases the process until exact completion; failure or
// cancellation destroys it. No provider request during idle initialization.
pub(super) struct Pool {
    config: Option<Config>,
    idle: Option<Worker>,
    returning: Option<Receiver<Option<Worker>>>,
    warming_cancel: Option<Arc<AtomicBool>>,
    revision: u64,
    retry_at: Instant,
    warm_requested: bool,
}
impl Pool {
    pub(super) fn installed() -> Self { Self::new(Config::installed()) }
    fn new(config: Option<Config>) -> Self {
        Self { config, idle: None, returning: None, warming_cancel: None, revision: session_revision(),
            retry_at: Instant::now(), warm_requested: true }
    }
    pub(super) fn warm(&mut self) {
        self.warm_requested = true;
        self.tick(session_revision());
    }
    pub(super) fn stop(&mut self) {
        if let Some(cancel) = self.warming_cancel.take() { cancel.store(true, Ordering::Release); }
        self.idle.take();
        self.returning.take();
        self.warm_requested = false;
    }
    pub(super) fn tick(&mut self, revision: u64) {
        if self.revision != revision {
            self.stop();
            self.revision = revision;
            self.retry_at = Instant::now();
            self.warm_requested = true;
        }
        if revision & 1 == 1 { return; }
        match self.returning.as_ref().map(Receiver::try_recv) {
            Some(Ok(worker)) => {
                self.returning.take(); self.warming_cancel.take(); self.idle = worker;
                self.retry_at = if self.idle.is_some() { Instant::now() } else { Instant::now() + RETRY_DELAY };
            }
            Some(Err(TryRecvError::Disconnected)) => {
                self.returning.take(); self.warming_cancel.take(); self.retry_at = Instant::now() + RETRY_DELAY;
            }
            _ => {},
        }
        if self.idle.as_mut().is_some_and(|worker| !worker.healthy()) { self.idle.take(); }
        if self.warm_requested && self.idle.is_none() && self.returning.is_none()
            && Instant::now() >= self.retry_at && let Some(config) = self.config.clone() {
            let (send, receive) = mpsc::channel();
            let cancel = Arc::new(AtomicBool::new(false));
            self.returning = Some(receive);
            self.warming_cancel = Some(cancel.clone());
            self.warm_requested = false;
            self.retry_at = Instant::now() + RETRY_DELAY;
            let _ = thread::Builder::new().name("tsugi-resident-warm".into()).spawn(move || {
                let worker = Worker::launch(config, &cancel).ok();
                if revision == session_revision() && !cancel.load(Ordering::Acquire) { let _ = send.send(worker); }
            });
        }
    }
    // A missing/not-yet-ready local worker allows the established transport.
    // Once a request is leased, its terminal error is never a fallback signal.
    pub(super) fn start(&mut self, id: &str) -> Option<Result<ResidentTransfer, &'static str>> {
        let id = self.config.as_ref()?.wire_id(id)?.to_owned();
        self.warm_requested = true;
        self.tick(session_revision());
        if self.revision & 1 == 1 { return None; }
        let mut worker = self.idle.take()?;
        self.warm_requested = false;
        let state = Arc::new(TransferState { audio: ProgressiveAudio::new(), received: AtomicU64::new(0),
            cancelled: AtomicBool::new(false), revision: self.revision, deadline: Instant::now() + TRANSFER_LIMIT });
        let (returned, returning) = mpsc::channel();
        self.returning = Some(returning);
        let (result, receive) = mpsc::channel();
        let shared = state.clone();
        let thread = thread::Builder::new().name("tsugi-resident-transfer".into()).spawn(move || {
            let outcome = worker.transfer(&id, &shared).and_then(|_| shared.check());
            shared.audio.finish(outcome.as_ref().err().copied());
            let outcome = outcome.and_then(|_| if shared.audio.verified() { Ok(()) } else { Err(FAILURE) });
            if outcome.is_ok() && shared.check().is_ok() && worker.healthy() {
                let _ = returned.send(Some(worker));
            } else { drop(worker); let _ = returned.send(None); }
            let _ = result.send(outcome);
        });
        Some(thread.map(|thread| ResidentTransfer { state, result: receive, thread: Some(thread) }).map_err(|_| FAILURE))
    }
}
impl Drop for Pool {
    fn drop(&mut self) { self.stop(); }
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::{PlaybackBackend, PlaybackTransport, PlaybackTransfer, target};

    fn runtime_root() -> PathBuf {
        PathBuf::from(std::env::var_os("TSUGI_RESIDENT_EVALUATION_PYTHON").expect("pinned research interpreter"))
            .parent().unwrap().to_path_buf()
    }
    fn wait_idle(pool: &mut Pool) -> u32 {
        let deadline = Instant::now() + Duration::from_secs(25);
        loop {
            pool.tick(session_revision());
            if let Some(worker) = &pool.idle { return worker.child.id(); }
            assert!(Instant::now() < deadline, "resident worker did not initialize");
            thread::sleep(POLL);
        }
    }
    fn complete(transfer: &mut PlaybackTransfer) {
        let deadline = Instant::now() + Duration::from_secs(15);
        loop {
            if transfer.poll().unwrap().is_some() { break; }
            assert!(Instant::now() < deadline);
            thread::sleep(POLL);
        }
        assert!(transfer.progressive_audio().unwrap().verified());
    }
    #[test]
    #[ignore = "requires staged Windows research runtime"]
    fn owned_pool_reuses_worker_and_discards_cancelled_transfer() {
        let root = runtime_root();
        let script = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../scripts/evaluate-resident-music-pipe.py");
        let mut transport = PlaybackTransport { resident: Pool::new(Some(Config { root, script, deno: None })) };
        let pid = wait_idle(&mut transport.resident);
        let first = target("A1234567890").unwrap();
        let mut transfer = transport.start(&first).unwrap();
        assert!(matches!(&transfer.0, PlaybackBackend::Resident(_)));
        complete(&mut transfer);
        let audio = transfer.progressive_audio().unwrap();
        let mut bytes = Vec::new();
        let media = include_bytes!("../tests/fixtures/progressive-tone.m4a");
        let mut expected = media.to_vec(); expected.extend_from_slice(b"\x00\x00\x00\x0cfreeNEXT");
        while bytes.len() < expected.len() {
            let (part, _) = audio.read(bytes.len() as u64, 64 * 1024).unwrap();
            assert!(!part.is_empty()); bytes.extend(part);
        }
        assert_eq!(bytes, expected);
        drop(transfer);
        assert_eq!(wait_idle(&mut transport.resident), pid);
        let transfer = transport.start(&target("B1234567890").unwrap()).unwrap();
        let partial = transfer.progressive_audio().unwrap();
        let deadline = Instant::now() + Duration::from_secs(8);
        while !partial.ready() { assert!(Instant::now() < deadline); thread::sleep(POLL); }
        assert!(transport.resident.start("A1234567890").is_none(), "one active worker lease");
        drop(transfer);
        assert!(!partial.verified() && partial.failure().is_some());
        transport.resident.tick(session_revision());
        transport.resident.retry_at = Instant::now();
        transport.resident.warm_requested = true;
        wait_idle(&mut transport.resident);
        assert_eq!(transport.resident.idle.as_ref().unwrap().sequence, 0, "fresh worker after cancellation");
        let mut next = transport.start(&first).unwrap();
        complete(&mut next);
        drop(next);
        wait_idle(&mut transport.resident);
        let mut denied = transport.start(&target("C1234567890").unwrap()).unwrap();
        assert!(matches!(&denied.0, PlaybackBackend::Resident(_)));
        let deadline = Instant::now() + Duration::from_secs(8);
        loop {
            match denied.poll() {
                Err(_) => break,
                Ok(None) => { assert!(Instant::now() < deadline); thread::sleep(POLL); }
                Ok(Some(_)) => panic!("provider refusal accepted"),
            }
        }
        assert!(!denied.progressive_audio().unwrap().verified());
        drop(denied);
        transport.stop();
        assert!(transport.resident.idle.is_none() && transport.resident.returning.is_none());
        println!("PASS: native playback adapter exact bytes, same worker reuse, one lease, cancellation, terminal denial, and stop");
    }
    #[test]
    #[ignore = "requires staged runtime and pinned Deno, no provider request"]
    fn real_playback_worker_initializes_without_a_track_selection() {
        let root = runtime_root();
        let deno = PathBuf::from(std::env::var_os("TSUGI_RESIDENT_EVALUATION_DENO").expect("pinned Deno"));
        let mut pool = Pool::new(Some(Config { script: root.join(SCRIPT), root, deno: Some(deno) }));
        let pid = wait_idle(&mut pool);
        thread::sleep(Duration::from_millis(200));
        assert_eq!(wait_idle(&mut pool), pid);
        assert_eq!(pool.idle.as_ref().unwrap().sequence, 0);
        pool.stop();
        assert!(pool.idle.is_none());
        println!("PASS: actual experimental playback worker ready, no track selected");
    }
    #[test]
    fn error_categories_are_terminal_and_redacted() {
        assert_eq!(failure_message(&[2]), "YouTube refused access to this stream (HTTP 403).");
        assert_ne!(failure_message(&[4]), super::super::TRANSIENT_YOUTUBE_NETWORK);
        assert_eq!(failure_message(&[255]), FAILURE);
        let mut malformed = &[b'E', 0, 0, 0, 1, 0, 0, 0, 2][..];
        assert!(read_frame(&mut malformed).is_err());
    }
}
