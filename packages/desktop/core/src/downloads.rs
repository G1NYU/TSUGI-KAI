//! Downloads the page hands over. Each runs on its own thread, resumes from
//! what is already on disk, and the queue outlives the app.

use std::collections::{BTreeMap, HashMap};
use std::fs::{self, OpenOptions};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, Weak};
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use ureq::ResponseExt;

use crate::bridge::{DownloadJob, DownloadStatus, FileKind, Outbound};
use crate::playback::{is_header_name, is_header_value};
use crate::music_resolver;

const PROGRESS_EVERY: Duration = Duration::from_millis(500);
const UPDATE_QUEUE_WAIT: Duration = Duration::from_millis(750);
const UPDATE_BLOCKED: &str = "update-shutdown-blocked";
/// No timeout bounds a stalled read on its own, so each request ends after
/// this and the next one carries on from what was written.
const REQUEST_LIMIT: Duration = Duration::from_secs(90);
const RETRY_SECONDS: &[u64] = &[2, 5, 15, 30, 60];
const MAX_REDIRECTS: usize = 10;
const MAX_CONCURRENT: u32 = 4;
const EXTENSIONS: &[&str] = &[
    "mkv", "mp4", "m4v", "avi", "mov", "webm", "ts", "m2ts", "wmv", "flv", "mpg", "mpeg", "ogv",
    "3gp", "srt", "vtt", "ass", "ssa", "sub", "sup", "idx", "ttml", "jpg", "jpeg", "png", "webp",
    "avif", "json",
];
const VAULT_EXTENSIONS: &[&str] = &["pdf", "epub", "cbz", "mp3", "flac", "m4a", "wav", "ogg", "opus", "aac", "mp4"];
const VAULT_LIMIT: u64 = 256 * 1024 * 1024;
const MIB: u64 = 1024 * 1024;
const VAULT_RATES: &[u32] = &[0, 1, 2, 4, 8, 16];

fn vault_rate(value: u32) -> u32 {
    if VAULT_RATES.contains(&value) { value } else { 0 }
}
const RESERVED: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum State {
    Queued,
    Downloading,
    Paused,
    Failed,
    Done,
}

impl State {
    fn name(self) -> &'static str {
        match self {
            State::Queued => "queued",
            State::Downloading => "downloading",
            State::Paused => "paused",
            State::Failed => "failed",
            State::Done => "done",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Job {
    #[serde(flatten)]
    spec: DownloadJob,
    /// Where it was saved, as the folder for new downloads can change.
    folder: PathBuf,
    state: State,
    bytes: u64,
    total: Option<u64>,
    error: Option<String>,
    /// A confirmed retry must still match its review when it reaches the front.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    reviewed_retry: Option<String>,
}

#[derive(Default, Serialize, Deserialize)]
struct Saved {
    folder: Option<PathBuf>,
    concurrent: Option<u32>,
    #[serde(default)]
    vault_rate_mib: u32,
    jobs: Vec<Job>,
}

// Missing state is a fresh queue; unreadable state is never permission to reset it.
fn load_saved(path: &Path) -> Result<Saved, &'static str> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => {
            let bytes = fs::read(path).map_err(|_| "read")?;
            serde_json::from_slice(&bytes).map_err(|_| "read")
        }
        Ok(_) => Err("read"),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            // Preserve an interrupted legacy writer's recovery file as well.
            match fs::symlink_metadata(path.with_extension("json.tmp")) {
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Saved::default()),
                _ => Err("read"),
            }
        }
        Err(_) => Err("read"),
    }
}

fn save_snapshot(path: &Path, saved: &Saved) -> Result<(), &'static str> {
    let bytes = serde_json::to_vec(saved).map_err(|_| "write")?;
    match fs::symlink_metadata(path) {
        Ok(meta) if !meta.is_file() || meta.file_type().is_symlink() => return Err("write"),
        Ok(_) => (),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
        Err(_) => return Err("write"),
    }
    // Never truncate an earlier recovery copy or the authoritative file.
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|_| "write")?.as_nanos();
    let temporary = path.with_extension(format!("json.{}.{stamp}.tmp", std::process::id()));
    let mut file = OpenOptions::new().create_new(true).write(true).open(&temporary).map_err(|_| "write")?;
    let written = file.write_all(&bytes).and_then(|_| file.sync_all());
    drop(file);
    let result = (|| {
        written.map_err(|_| "write")?;
        if fs::read(&temporary).map_err(|_| "write")? != bytes { return Err("write"); }
        fs::rename(&temporary, path).map_err(|_| "write")
    })();
    if result.is_err() { let _ = fs::remove_file(&temporary); }
    result
}

pub enum Command {
    Add(Vec<DownloadJob>),
    Pause(String),
    Resume(String),
    Retry(String),
    VaultRetry { request: String, id: String, review: Option<String> },
    VaultPrioritize { request: String, id: String },
    Remove { id: String, files: bool },
    List,
    SetFolder(PathBuf),
    SetConcurrent(u32),
    SetVaultRate(u32),
}

enum Failure {
    Stopped,
    Error(String),
}

enum Event {
    Command(Command),
    PrepareUpdate { lease: Weak<()>, answer: Sender<bool> },
    Progress {
        id: String,
        bytes: u64,
        total: Option<u64>,
    },
    Finished {
        id: String,
        result: Result<(), Failure>,
    },
}

/// What playback and the file manager need, readable without the queue's thread.
#[derive(Default)]
struct Shared {
    folder: PathBuf,
    jobs: HashMap<String, Placed>,
}

#[derive(Default)]
struct Placed {
    done: bool,
    video: Option<PathBuf>,
    subtitles: Vec<PathBuf>,
    vault: Option<PathBuf>,
}

#[derive(Clone)]
pub struct Downloads {
    events: Sender<Event>,
    shared: Arc<Mutex<Shared>>,
}

/// Keeps the checkpointed queue idle until installation is abandoned or the process exits.
#[must_use]
pub struct UpdateDownloadGuard {
    _lease: Arc<()>,
}

impl Downloads {
    /// `emit` is called on the queue's own thread.
    pub fn start(
        state_file: PathBuf,
        default_folder: PathBuf,
        emit: impl Fn(Outbound) + Send + 'static,
    ) -> Downloads {
        let (saved, read_blocked) = match load_saved(&state_file) {
            Ok(saved) => (saved, false),
            Err(_) => (Saved::default(), true),
        };
        #[cfg(windows)]
        if !read_blocked {
            let _ = initialize_app_vault_root(&state_file, &default_folder, saved.folder.as_deref().unwrap_or(&default_folder));
        }
        let (events, received) = mpsc::channel();
        let shared = Arc::new(Mutex::new(Shared::default()));
        #[cfg(windows)]
        let aria2_available = crate::vault_engine::installed_binary().is_some();
        #[cfg(not(windows))]
        let aria2_available = false;
        let mut queue = Queue {
            folder: saved.folder.unwrap_or(default_folder),
            concurrent: saved.concurrent.unwrap_or(2).clamp(1, MAX_CONCURRENT),
            vault_rate_mib: vault_rate(saved.vault_rate_mib),
            aria2_available,
            jobs: saved.jobs,
            running: HashMap::new(),
            removing: HashMap::new(),
            speeds: HashMap::new(),
            events: events.clone(),
            emit: Box::new(emit),
            state_file,
            read_blocked,
            persistence_error: None,
            update_lease: Weak::new(),
            shared: shared.clone(),
            agent: agent(),
        };
        for job in &mut queue.jobs {
            if job.state == State::Downloading {
                if job.reviewed_retry.take().is_some() {
                    job.state = State::Failed;
                    job.error = Some("Transfer interrupted. Review the saved file before retrying.".into());
                } else {
                    job.state = State::Queued;
                }
            }
        }
        thread::Builder::new()
            .name("downloads".into())
            .spawn(move || queue.run(received))
            .expect("could not start the downloads thread");
        let downloads = Downloads { events, shared };
        downloads.send(Command::List);
        downloads
    }

    pub fn send(&self, command: Command) {
        let _ = self.events.send(Event::Command(command));
    }

    pub fn prepare_update(&self) -> Result<UpdateDownloadGuard, &'static str> {
        let lease = Arc::new(());
        let (answer, replies) = mpsc::channel();
        self.events.send(Event::PrepareUpdate { lease: Arc::downgrade(&lease), answer })
            .map_err(|_| UPDATE_BLOCKED)?;
        match replies.recv_timeout(UPDATE_QUEUE_WAIT) {
            Ok(true) => Ok(UpdateDownloadGuard { _lease: lease }),
            _ => Err(UPDATE_BLOCKED),
        }
    }

    pub fn folder(&self) -> PathBuf {
        self.shared
            .lock()
            .map(|s| s.folder.clone())
            .unwrap_or_default()
    }

    pub fn is_local(&self, path: &str) -> bool {
        let Ok(shared) = self.shared.lock() else {
            return false;
        };
        let path = Path::new(path);
        shared
            .jobs
            .values()
            .filter(|p| p.done)
            .any(|p| p.video.as_deref() == Some(path) || p.subtitles.iter().any(|s| s == path))
    }

    /// Read only a completed Vault job, never a caller-supplied path.
    pub fn vault_file(&self, id: &str) -> Option<(&'static str, Vec<u8>)> {
        if !id.starts_with("vault-") || id.len() > 64 ||
            !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') { return None; }
        let path = {
            let shared = self.shared.lock().ok()?;
            let job = shared.jobs.get(id)?;
            if !job.done { return None; }
            job.vault.clone()?
        };
        let mime = match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
            "epub" => "application/epub+zip", "pdf" => "application/pdf",
            "m4a" => "audio/mp4", "mp3" => "audio/mpeg", "flac" => "audio/flac",
            "wav" => "audio/wav", "ogg" | "opus" => "audio/ogg", "aac" => "audio/aac",
            _ => return None,
        };
        const IMPORT_LIMIT: u64 = 128 * 1024 * 1024;
        let meta = fs::symlink_metadata(&path).ok()?;
        if !meta.file_type().is_file() || meta.len() == 0 || meta.len() > IMPORT_LIMIT { return None; }
        let mut data = Vec::new();
        let file = fs::File::open(path).ok()?;
        file.take(IMPORT_LIMIT + 1).read_to_end(&mut data).ok()?;
        if data.is_empty() || data.len() as u64 > IMPORT_LIMIT { return None; }
        Some((mime, data))
    }

    /// Native Reader only: resolve a completed CBZ job without accepting a
    /// web-supplied filesystem path or serving archive bytes to the webview.
    /// The Reader still locks, validates and privately stages the archive.
    pub fn vault_comic_path(&self, id: &str) -> Option<PathBuf> {
        if !id.starts_with("vault-") || id.len() <= 6 || id.len() > 64 ||
            !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') { return None; }
        let path = {
            let shared = self.shared.lock().ok()?;
            let job = shared.jobs.get(id)?;
            if !job.done { return None; }
            job.vault.clone()?
        };
        if !path.is_absolute() || !path.extension()?.eq_ignore_ascii_case("cbz") ||
            path.parent()?.file_name()?.to_str()? != id ||
            path.parent()?.parent()?.file_name()?.to_str()? != "Vault" { return None; }
        let meta = fs::symlink_metadata(&path).ok()?;
        if !meta.file_type().is_file() || meta.len() == 0 || meta.len() > VAULT_LIMIT { return None; }
        Some(path)
    }

    /// Only the exact, completed Vault video job is eligible; no path is accepted from the UI.
    pub fn vault_video_path(&self, id: &str) -> Option<PathBuf> {
        if !id.starts_with("vault-") || id.len() <= 6 || id.len() > 64 ||
            !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') { return None; }
        let path = {
            let shared = self.shared.lock().ok()?;
            let job = shared.jobs.get(id)?;
            if !job.done { return None; }
            job.vault.clone()?
        };
        let job_folder = path.parent()?;
        let vault_folder = job_folder.parent()?;
        if !path.is_absolute() || !path.extension()?.eq_ignore_ascii_case("mp4") ||
            job_folder.file_name()?.to_str()? != id || vault_folder.file_name()?.to_str()? != "Vault" {
            return None;
        }
        (ordinary_vault_video_directories(&path) && playable_vault_mp4(&path)).then_some(path)
    }

    pub fn job_folder(&self, id: &str) -> Option<PathBuf> {
        let shared = self.shared.lock().ok()?;
        let job = shared.jobs.get(id)?;
        job.video.as_ref().or(job.vault.as_ref())?.parent().map(Path::to_path_buf)
    }
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(REQUEST_LIMIT))
        .timeout_connect(Some(Duration::from_secs(20)))
        .user_agent(concat!("AIOStreams Desktop/", env!("CARGO_PKG_VERSION")))
        .build()
        .into()
}

struct Speed {
    since: Instant,
    from: u64,
    value: u64,
}

struct Queue {
    folder: PathBuf,
    concurrent: u32,
    vault_rate_mib: u32,
    aria2_available: bool,
    jobs: Vec<Job>,
    running: HashMap<String, Arc<AtomicBool>>,
    /// Removed while running: its files go once its thread lets go of them.
    removing: HashMap<String, Job>,
    speeds: HashMap<String, Speed>,
    events: Sender<Event>,
    emit: Box<dyn Fn(Outbound) + Send>,
    state_file: PathBuf,
    read_blocked: bool,
    persistence_error: Option<&'static str>,
    update_lease: Weak<()>,
    shared: Arc<Mutex<Shared>>,
    agent: ureq::Agent,
}

impl Queue {
    fn run(mut self, received: Receiver<Event>) {
        let mut last_progress = Instant::now();
        loop {
            match received.recv_timeout(PROGRESS_EVERY) {
                Ok(Event::Command(command)) => self.command(command),
                Ok(Event::PrepareUpdate { lease, answer }) => {
                    let _ = answer.send(self.lock_for_update(lease));
                }
                Ok(Event::Progress { id, bytes, total }) => {
                    if let Some(job) = self.jobs.iter_mut().find(|j| j.spec.id == id) {
                        job.bytes = bytes;
                        job.total = if bytes == 0 { total } else { total.or(job.total) };
                    }
                }
                Ok(Event::Finished { id, result }) => self.finished(&id, result),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
            if last_progress.elapsed() >= PROGRESS_EVERY {
                last_progress = Instant::now();
                self.report_progress();
            }
        }
    }

    fn lock_for_update(&mut self, lease: Weak<()>) -> bool {
        if lease.strong_count() == 0 || self.update_lease.strong_count() != 0
            || self.read_blocked || self.persistence_error.is_some()
            || !self.running.is_empty() || !self.removing.is_empty()
            || self.jobs.iter().any(|job| matches!(job.state, State::Queued | State::Downloading))
        {
            return false;
        }
        if self.save().is_err() {
            self.publish_state(Some("write"));
            return false;
        }
        self.update_lease = lease;
        true
    }

    fn command(&mut self, command: Command) {
        if self.update_lease.strong_count() != 0 {
            match command {
                Command::List => self.publish_state(self.persistence_error),
                Command::VaultRetry { request, .. } => (self.emit)(Outbound::VaultRetryResult {
                    request, outcome: "unavailable", review: None, destination: None, bytes: 0,
                }),
                Command::VaultPrioritize { request, .. } => (self.emit)(Outbound::VaultPrioritizeResult {
                    request, outcome: "unavailable",
                }),
                _ => (self.emit)(Outbound::Error {
                    message: "Downloads can’t change while TSUGI is preparing an update.".into(),
                }),
            }
            return;
        }
        let command = match command {
            Command::VaultRetry { request, id, review } => {
                self.vault_retry(request, &id, review);
                return;
            }
            Command::VaultPrioritize { request, id } => {
                self.vault_prioritize(request, &id);
                return;
            }
            command => command,
        };
        // Do not start, re-add, remove, or rewrite anything until the saved
        // queue can be loaded on a subsequent application launch.
        if self.read_blocked {
            self.publish_state(Some("read"));
            return;
        }
        match command {
            Command::Add(jobs) => {
                for spec in jobs {
                    if self.jobs.iter().any(|j| j.spec.id == spec.id) {
                        continue;
                    }
                    if let Err(e) = check(&spec) {
                        log::warn!("download {}: {e}", spec.id);
                        (self.emit)(Outbound::Error {
                            message: format!("Can't download {}: {e}", spec.title),
                        });
                        continue;
                    }
                    log::info!("download added id={} title={}", spec.id, spec.title);
                    self.jobs.push(Job {
                        spec,
                        folder: self.folder.clone(),
                        state: State::Queued,
                        bytes: 0,
                        total: None,
                        error: None,
                        reviewed_retry: None,
                    });
                }
            }
            Command::Pause(id) => {
                if let Some(stop) = self.running.get(&id) {
                    stop.store(true, Ordering::Relaxed);
                }
                let direct = self.jobs.iter().any(|j| j.spec.id == id && direct_vault(&j.spec));
                self.set_state(&id, |s| s != State::Done && (!direct || s != State::Failed), State::Paused);
            }
            Command::Resume(id) => self.set_state(&id, |s| s == State::Paused, State::Queued),
            Command::Retry(id) => {
                if !self.jobs.iter().any(|j| j.spec.id == id && direct_vault(&j.spec)) {
                    self.set_state(&id, |s| s == State::Failed, State::Queued);
                }
            }
            Command::VaultRetry { .. } | Command::VaultPrioritize { .. } => unreachable!(),
            Command::Remove { id, files } => {
                let Some(at) = self.jobs.iter().position(|j| j.spec.id == id) else {
                    return;
                };
                if files && self.jobs[at].state == State::Done && vault_video_job(&self.jobs[at].spec) {
                    (self.emit)(Outbound::Error {
                        message: "Vault keeps completed MP4 files. Use Show in folder to manage the file.".into(),
                    });
                    return;
                }
                let job = self.jobs.remove(at);
                // Confirm removal durably before deleting any associated files.
                if self.save().is_err() {
                    self.jobs.insert(at, job);
                    self.publish_state(Some("write"));
                    return;
                }
                if let Some(stop) = self.running.get(&id) {
                    stop.store(true, Ordering::Relaxed);
                    if files {
                        self.removing.insert(id, job);
                    }
                } else if files {
                    self.delete_files(&job);
                }
            }
            Command::List => {}
            Command::SetFolder(folder) => {
                log::info!("download folder={}", folder.display());
                self.folder = folder;
            }
            Command::SetConcurrent(n) => self.concurrent = n.clamp(1, MAX_CONCURRENT),
            Command::SetVaultRate(n) => { if VAULT_RATES.contains(&n) { self.vault_rate_mib = n; } },
        }
        self.changed();
    }

    fn vault_retry(&mut self, request: String, id: &str, review: Option<String>) {
        let result = (|| {
            if self.read_blocked || self.persistence_error == Some("write") { return Err("unavailable"); }
            let at = self.jobs.iter().position(|j| j.spec.id == id && j.state == State::Failed
                && direct_vault(&j.spec) && !self.running.contains_key(id)).ok_or("changed")?;
            let job = &self.jobs[at];
            let destination = job.folder.to_string_lossy().into_owned();
            let state = match retry_snapshot(&job.spec, &job.folder) {
                Ok(snapshot) => snapshot,
                Err(error) => return Ok((error, None, destination, 0)),
            };
            if let Some(review) = review {
                if review != state.token { return Ok(("changed", None, destination, 0)); }
                let previous = self.jobs[at].clone();
                self.jobs[at].state = State::Queued;
                self.jobs[at].error = None;
                self.jobs[at].bytes = state.bytes;
                self.jobs[at].total = state.total;
                self.jobs[at].reviewed_retry = Some(state.token);
                if self.save().is_err() {
                    self.jobs[at] = previous;
                    self.publish_state(Some("write"));
                    return Err("unavailable");
                }
                self.changed();
                Ok(("queued", None, destination, state.bytes))
            } else {
                Ok((if state.bytes == 0 { "fresh" } else { "resume" }, Some(state.token), destination, state.bytes))
            }
        })();
        let (outcome, review, destination, bytes) = match result {
            Ok((outcome, review, destination, bytes)) => (outcome, review, Some(destination), bytes),
            Err(error) => (error, None, None, 0),
        };
        (self.emit)(Outbound::VaultRetryResult { request, outcome, review, destination, bytes });
    }

    fn vault_prioritize(&mut self, request: String, id: &str) {
        let outcome = if self.read_blocked || self.persistence_error == Some("write") {
            "unavailable"
        } else {
            // Rotate only the local Vault slots. Leave active, failed, Watch
            // and other jobs at their original positions.
            let slots: Vec<usize> = self.jobs.iter().enumerate()
                .filter(|(_, job)| job.state == State::Queued && local_vault(&job.spec)
                    && !self.running.contains_key(&job.spec.id))
                .map(|(index, _)| index).collect();
            match slots.iter().position(|&slot| self.jobs[slot].spec.id == id) {
                None => "changed",
                Some(0) => "prioritized",
                Some(at) => {
                    let rotation = &slots[..=at];
                    for pair in rotation.windows(2).rev() { self.jobs.swap(pair[0], pair[1]); }
                    if self.save().is_err() {
                        for pair in rotation.windows(2) { self.jobs.swap(pair[0], pair[1]); }
                        self.publish_state(Some("write"));
                        "unavailable"
                    } else {
                        self.changed();
                        "prioritized"
                    }
                }
            }
        };
        (self.emit)(Outbound::VaultPrioritizeResult { request, outcome });
    }

    fn set_state(&mut self, id: &str, when: impl Fn(State) -> bool, state: State) {
        if let Some(job) = self
            .jobs
            .iter_mut()
            .find(|j| j.spec.id == id && when(j.state))
        {
            job.state = state;
            job.error = None;
        }
    }

    fn finished(&mut self, id: &str, result: Result<(), Failure>) {
        let cancelled = self.running.remove(id).is_some_and(|stop| stop.load(Ordering::Relaxed));
        self.speeds.remove(id);
        if let Some(job) = self.removing.remove(id) {
            self.delete_files(&job);
        }
        if let Some(job) = self.jobs.iter_mut().find(|j| j.spec.id == id) {
            match result {
                Ok(()) => {
                    log::info!("download done id={id}");
                    job.state = State::Done;
                    job.reviewed_retry = None;
                    job.total = job.total.or(Some(job.bytes));
                    job.bytes = job.total.unwrap_or(job.bytes);
                }
                // Paused or removed, which the command already recorded.
                Err(Failure::Stopped) => {}
                Err(Failure::Error(_)) if cancelled && matches!(job.state, State::Paused | State::Queued) => {}
                Err(Failure::Error(e)) => {
                    log::warn!("download failed id={id}: {e}");
                    job.state = State::Failed;
                    job.error = Some(e);
                }
            }
            if cancelled && job.reviewed_retry.is_some() && matches!(job.state, State::Paused | State::Queued) {
                match retry_snapshot(&job.spec, &job.folder) {
                    Ok(snapshot) => job.reviewed_retry = Some(snapshot.token),
                    Err(_) => {
                        job.state = State::Failed;
                        job.error = Some("The original destination or kept data needs another review.".into());
                    }
                }
            }
        }
        self.changed();
    }

    /// Starts what fits, saves the queue and tells the page.
    fn changed(&mut self) {
        if self.read_blocked {
            self.publish_state(Some("read"));
            return;
        }
        // Keep pending work in memory, but do not start new transfers when
        // the durable record could not be written. List explicitly retries.
        if self.save().is_err() {
            self.publish_state(Some("write"));
            return;
        }
        let free = (self.concurrent as usize).saturating_sub(self.running.len());
        let next: Vec<usize> = self
            .jobs
            .iter()
            .enumerate()
            .filter(|(_, j)| j.state == State::Queued && !self.running.contains_key(&j.spec.id))
            .map(|(i, _)| i)
            .take(free)
            .collect();
        let starting = !next.is_empty();
        for i in next {
            let job = &mut self.jobs[i];
            job.state = State::Downloading;
            let stop = Arc::new(AtomicBool::new(false));
            self.running.insert(job.spec.id.clone(), stop.clone());
            let (spec, folder, events, agent) = (
                job.spec.clone(),
                job.folder.clone(),
                self.events.clone(),
                self.agent.clone(),
            );
            let vault_rate_mib = self.vault_rate_mib;
            let reviewed_retry = job.reviewed_retry.clone();
            if thread::Builder::new()
                .name("download".into())
                .spawn(move || work(spec, folder, agent, stop, events, vault_rate_mib, reviewed_retry)).is_err() {
                self.running.remove(&job.spec.id);
                job.state = State::Failed;
                job.error = Some("Could not start download worker".into());
            }
        }
        let error = if starting { self.save().err() } else { None };
        self.publish_state(error);
    }

    fn publish_state(&mut self, error: Option<&'static str>) {
        if error != self.persistence_error {
            self.persistence_error = error;
            if let Some(error) = error {
                (self.emit)(Outbound::Error { message: if error == "read" {
                    "Saved download queue could not be read. Existing data was preserved; restart after restoring access.".into()
                } else {
                    "Download queue changes could not be saved. Refresh the queue to retry before restarting.".into()
                } });
            }
        }
        self.share();
        (self.emit)(Outbound::DownloadState {
            folder: self.folder.to_string_lossy().into_owned(),
            vault_rate_mib: self.vault_rate_mib,
            aria2_available: self.aria2_available,
            persistence_error: error,
            jobs: self
                .jobs
                .iter()
                .map(|j| {
                    let placed = if j.state == State::Done {
                        self.placed(j)
                    } else {
                        Placed::default()
                    };
                    DownloadStatus {
                        id: j.spec.id.clone(),
                        state: j.state.name(),
                        bytes: j.bytes,
                        total: j.total,
                        error: j.error.clone(),
                        video: placed.video.map(|p| p.to_string_lossy().into_owned()),
                        subtitles: placed
                            .subtitles
                            .iter()
                            .map(|p| p.to_string_lossy().into_owned())
                            .collect(),
                        vault_title: j.spec.files.iter().any(|f| f.kind == FileKind::Vault).then(|| j.spec.title.clone()),
                        vault_path: placed.vault.map(|p| p.to_string_lossy().into_owned()),
                        vault_direct: local_vault(&j.spec).then(|| direct_vault(&j.spec)),
                    }
                })
                .collect(),
        });
    }

    fn report_progress(&mut self) {
        let now = Instant::now();
        for job in self.jobs.iter().filter(|j| j.state == State::Downloading) {
            let speed = self.speeds.entry(job.spec.id.clone()).or_insert(Speed {
                since: now,
                from: job.bytes,
                value: 0,
            });
            // Measured over a few seconds, so the number holds still enough to read.
            let elapsed = now.duration_since(speed.since).as_secs_f64();
            if elapsed >= 2.0 {
                speed.value = (job.bytes.saturating_sub(speed.from) as f64 / elapsed) as u64;
                speed.since = now;
                speed.from = job.bytes;
            }
            (self.emit)(Outbound::DownloadProgress {
                id: job.spec.id.clone(),
                bytes: job.bytes,
                total: job.total,
                speed: speed.value,
            });
        }
    }

    fn save(&self) -> Result<(), &'static str> {
        if self.read_blocked { return Err("read"); }
        save_snapshot(&self.state_file, &Saved {
            folder: Some(self.folder.clone()),
            concurrent: Some(self.concurrent),
            vault_rate_mib: self.vault_rate_mib,
            jobs: self.jobs.clone(),
        })
    }

    fn placed(&self, job: &Job) -> Placed {
        let of = |kind| {
            job.spec
                .files
                .iter()
                .filter(move |f| f.kind == kind)
                .filter_map(|f| place(&job.folder, &f.path).ok())
        };
        Placed {
            done: job.state == State::Done,
            video: of(FileKind::Video).next(),
            subtitles: of(FileKind::Subtitle).collect(),
            vault: of(FileKind::Vault).next(),
        }
    }

    fn share(&self) {
        let jobs = self
            .jobs
            .iter()
            .map(|job| (job.spec.id.clone(), self.placed(job)))
            .collect();
        if let Ok(mut shared) = self.shared.lock() {
            shared.folder = self.folder.clone();
            shared.jobs = jobs;
        }
    }

    /// Leaves files another download still uses, such as a show's poster.
    fn delete_files(&self, job: &Job) {
        let others: Vec<PathBuf> = self
            .jobs
            .iter()
            .flat_map(|j| {
                let folder = j.folder.clone();
                j.spec
                    .files
                    .iter()
                    .map(|f| f.path.clone())
                    .chain(j.spec.texts.iter().map(|t| t.path.clone()))
                    .filter_map(move |p| place(&folder, &p).ok())
                    .collect::<Vec<_>>()
            })
            .collect();
        let paths = job
            .spec
            .files
            .iter()
            .map(|f| &f.path)
            .chain(job.spec.texts.iter().map(|t| &t.path))
            .filter_map(|p| place(&job.folder, p).ok());
        for path in paths {
            if others.contains(&path) {
                continue;
            }
            if vault_video_job(&job.spec) && !ordinary_vault_video_directories(&path) {
                // Never discard an interrupted MP4 through a redirected destination.
                continue;
            }
            let _ = fs::remove_file(&path);
            let _ = fs::remove_file(part_of(&path));
            if job.spec.files.iter().any(|f| f.kind == FileKind::Vault) {
                let _ = fs::remove_file(vault_checkpoint_path(&path));
                #[cfg(windows)]
                crate::vault_engine::cleanup(&path);
            }
            // Empty folders up to the downloads folder go too.
            let mut dir = path.parent();
            while let Some(d) = dir {
                if d == job.folder || fs::remove_dir(d).is_err() {
                    break;
                }
                dir = d.parent();
            }
        }
        log::info!("download files deleted id={}", job.spec.id);
    }
}

fn local_vault(spec: &DownloadJob) -> bool {
    spec.id.starts_with("vault-") && spec.files.len() == 1 && spec.files[0].kind == FileKind::Vault
}

fn direct_vault(spec: &DownloadJob) -> bool {
    local_vault(spec) && !music_resolver::is_target(&spec.files[0].url)
}

fn vault_video_job(spec: &DownloadJob) -> bool {
    local_vault(spec) && Path::new(&spec.files[0].path).extension().is_some_and(|ext| ext.eq_ignore_ascii_case("mp4"))
}

fn vault_video_url_allowed(url: &str) -> bool {
    #[cfg(any(windows, test))]
    { crate::stremio::nuvio_broker::vault_file_target(url) }
    #[cfg(not(any(windows, test)))]
    { let _ = url; false }
}

fn vault_video_download_agent(url: &str) -> Option<ureq::Agent> {
    #[cfg(windows)]
    { crate::stremio::nuvio_broker::vault_file_agent(url, REQUEST_LIMIT) }
    #[cfg(not(windows))]
    { let _ = url; None }
}

fn check(spec: &DownloadJob) -> Result<(), String> {
    let id_ok = !spec.id.is_empty()
        && spec.id.len() <= 64
        && spec
            .id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if !id_ok {
        return Err("bad id".into());
    }
    if spec.files.iter().any(|f| f.kind == FileKind::Vault) {
        if spec.files.len() != 1 || !spec.texts.is_empty() || !spec.id.starts_with("vault-") {
            return Err("invalid Vault job".into());
        }
        let file = &spec.files[0];
        let url = url::Url::parse(&file.url).map_err(|_| "invalid Vault URL")?;
        let music = music_resolver::is_target(&file.url);
        if url.scheme() != "https" || url.host_str().is_none() || !url.username().is_empty()
            || url.password().is_some() || (!music && url.query().is_some()) || url.fragment().is_some()
            || !file.headers.is_empty() {
            return Err("Vault requires a public direct HTTPS file URL without credentials or query parameters".into());
        }
        let path = place(Path::new("."), &file.path)?;
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        if ext == "mp4" && !vault_video_url_allowed(&file.url) {
            return Err("Vault video requires a public, credential-free HTTPS MP4 file".into());
        }
        let expected = Path::new("Vault").join(&spec.id);
        if !VAULT_EXTENSIONS.contains(&ext.as_str()) || (music && ext != "m4a") || Path::new(&file.path).parent() != Some(expected.as_path())
            || path.file_name().and_then(|n| n.to_str()) != Some(spec.title.as_str()) {
            return Err("invalid Vault file path".into());
        }
        return Ok(());
    }
    for file in &spec.files {
        if !file.url.starts_with("http://") && !file.url.starts_with("https://") {
            return Err("only http(s) addresses".into());
        }
        for (name, value) in &file.headers {
            if !is_header_name(name) || !is_header_value(value) {
                return Err(format!("header {name} is not allowed"));
            }
        }
        let path = place(Path::new("."), &file.path)?;
        if !legacy_extension(&path) { return Err("invalid video download file type".into()); }
    }
    for text in &spec.texts {
        let path = place(Path::new("."), &text.path)?;
        if !legacy_extension(&path) { return Err("invalid video download details file type".into()); }
    }
    Ok(())
}

/// Inside `folder`, a known media, subtitle, image or details file, or nothing.
fn place(folder: &Path, relative: &str) -> Result<PathBuf, String> {
    let path = Path::new(relative);
    let mut out = folder.to_path_buf();
    let mut parts = 0;
    for component in path.components() {
        let Component::Normal(part) = component else {
            return Err(format!("{relative} is not a relative path"));
        };
        let part = part.to_str().ok_or("not unicode")?;
        let stem = part.split('.').next().unwrap_or("").to_ascii_uppercase();
        let bad = part.is_empty()
            || part.len() > 200
            || part.ends_with(['.', ' '])
            || part
                .chars()
                .any(|c| c.is_control() || "<>:\"/\\|?*".contains(c))
            || RESERVED.contains(&stem.as_str());
        if bad {
            return Err(format!("{part} is not a usable name"));
        }
        out.push(part);
        parts += 1;
    }
    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if parts == 0 || !(EXTENSIONS.contains(&extension.as_str()) || VAULT_EXTENSIONS.contains(&extension.as_str())) {
        return Err(format!("{relative} is not a media file"));
    }
    Ok(out)
}

fn legacy_extension(path: &Path) -> bool {
    path.extension().and_then(|e| e.to_str()).is_some_and(|ext| EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
}

fn part_of(path: &Path) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(".part");
    path.with_file_name(name)
}

fn work(
    spec: DownloadJob,
    folder: PathBuf,
    agent: ureq::Agent,
    stop: Arc<AtomicBool>,
    events: Sender<Event>,
    vault_rate_mib: u32,
    reviewed_retry: Option<String>,
) {
    let result = (|| {
        if let Some(review) = &reviewed_retry {
            let snapshot = retry_snapshot(&spec, &folder).map_err(|status| Failure::Error(
                if status == "missing-destination" { "Reconnect the download’s original folder, then review the retry again." }
                else { "The destination or partial file changed. Review the retry again; no files were replaced." }.into()
            ))?;
            if *review != snapshot.token {
                return Err(Failure::Error("The destination or partial file changed. Review the retry again; no files were replaced.".into()));
            }
        }
        for text in &spec.texts {
            let path = place(&folder, &text.path).map_err(Failure::Error)?;
            if !path.exists() {
                write_text(&path, &text.text).map_err(Failure::Error)?;
            }
        }
        // Subtitles and art first, so they are there while the video comes.
        let mut files: Vec<_> = spec.files.iter().collect();
        files.sort_by_key(|f| f.kind == FileKind::Video);
        for file in files {
            let path = place(&folder, &file.path).map_err(Failure::Error)?;
            let report = |bytes, total| {
                if matches!(file.kind, FileKind::Video | FileKind::Vault) {
                    let _ = events.send(Event::Progress {
                        id: spec.id.clone(),
                        bytes,
                        total,
                    });
                }
            };
            let result = if file.kind == FileKind::Vault && music_resolver::is_target(&file.url) {
                fetch_vault_music(&file.url, &path, &stop, report, vault_rate_mib)
            } else if file.kind == FileKind::Vault && path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("mp4")) {
                // Videos use the public-only resolver and the bounded single-file downloader.
                let restricted = vault_video_download_agent(&file.url)
                    .ok_or_else(|| Failure::Error("Vault video requires a public HTTPS file".into()))?;
                fetch_vault_with_policy(&restricted, &file.url, &path, &stop, report, vault_rate_mib, reviewed_retry.is_some())
            } else if file.kind == FileKind::Vault {
                if reviewed_retry.is_some() {
                    fetch_vault_with_policy(&agent, &file.url, &path, &stop, report, vault_rate_mib, true)
                } else {
                    fetch_vault_backend(&agent, &file.url, &path, &stop, report, vault_rate_mib)
                }
            } else {
                fetch(&agent, &file.url, &file.headers, &path, &stop, report)
            };
            match result {
                // Art or a subtitle missing never costs the video.
                Err(Failure::Error(e)) if matches!(file.kind, FileKind::Subtitle | FileKind::Image) => {
                    log::warn!("download {}: skipped {}: {e}", spec.id, file.path)
                }
                result => result?,
            }
        }
        Ok(())
    })();
    let _ = events.send(Event::Finished {
        id: spec.id,
        result,
    });
}

fn write_text(path: &Path, text: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(path, text).map_err(|e| e.to_string())
}

/// `bytes a-b/total`, or the length of a whole answer.
fn total_of(response: &ureq::http::Response<ureq::Body>, offset: u64) -> Option<u64> {
    let header = |name| response.headers().get(name)?.to_str().ok();
    if let Some(range) = header("content-range") {
        return range.rsplit('/').next()?.parse().ok();
    }
    header("content-length")?
        .parse::<u64>()
        .ok()
        .map(|n| n + offset)
}

/// With headers, follows redirects itself, as ureq drops `Authorization` and `Cookie` on the way.
fn get(
    agent: &ureq::Agent,
    url: &str,
    headers: &BTreeMap<String, String>,
    from: u64,
) -> Result<ureq::http::Response<ureq::Body>, ureq::Error> {
    let mut address = url.to_string();
    for _ in 0..=MAX_REDIRECTS {
        let mut request = agent.get(&address);
        if from > 0 {
            request = request.header("Range", format!("bytes={from}-"));
        }
        if headers.is_empty() {
            return request.call();
        }
        for (name, value) in headers {
            request = request.header(name, value);
        }
        let response = request.config().max_redirects(0).build().call()?;
        let location = response.headers().get("location");
        let Some(location) = location.filter(|_| response.status().is_redirection()) else {
            return Ok(response);
        };
        let next = location
            .to_str()
            .ok()
            .and_then(|l| url::Url::parse(&address).ok()?.join(l).ok())
            .ok_or_else(|| ureq::Error::BadUri(format!("{location:?}")))?;
        address = next.into();
    }
    Err(ureq::Error::TooManyRedirects)
}

fn fetch(
    agent: &ureq::Agent,
    url: &str,
    headers: &BTreeMap<String, String>,
    path: &Path,
    stop: &AtomicBool,
    report: impl Fn(u64, Option<u64>),
) -> Result<(), Failure> {
    if let Ok(meta) = fs::metadata(path) {
        report(meta.len(), Some(meta.len()));
        return Ok(());
    }
    let fail = |e: std::io::Error| Failure::Error(e.to_string());
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(fail)?;
    }
    let part = part_of(path);
    // Later ranges go to where the first request was sent on to; an address
    // that has since expired is asked for again through `url`.
    let mut address = url.to_string();
    let mut failures = 0;
    let mut total = None;
    loop {
        if stop.load(Ordering::Relaxed) {
            return Err(Failure::Stopped);
        }
        let mut have = fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
        if total.is_some_and(|t| have >= t) {
            return fs::rename(&part, path).map_err(fail);
        }
        let error = match get(agent, &address, headers, have) {
            Ok(response) => {
                if response.status() == 200 && have > 0 {
                    have = 0;
                }
                total = total_of(&response, have).or(total);
                address = response.get_uri().to_string();
                let mut file = OpenOptions::new()
                    .create(true)
                    .write(true)
                    .append(have > 0)
                    .truncate(have == 0)
                    .open(&part)
                    .map_err(fail)?;
                let mut reader = response.into_body().into_reader();
                let mut buffer = vec![0u8; 256 * 1024];
                let mut written = 0u64;
                let ended = loop {
                    if stop.load(Ordering::Relaxed) {
                        return Err(Failure::Stopped);
                    }
                    match reader.read(&mut buffer) {
                        Ok(0) => break None,
                        Ok(n) => {
                            file.write_all(&buffer[..n]).map_err(fail)?;
                            written += n as u64;
                            report(have + written, total);
                        }
                        Err(e) => break Some(e.to_string()),
                    }
                };
                file.flush().map_err(fail)?;
                let complete = match total {
                    Some(t) => have + written >= t,
                    None => ended.is_none(),
                };
                if complete {
                    return fs::rename(&part, path).map_err(fail);
                }
                if written > 0 {
                    failures = 0;
                    continue;
                }
                ended.unwrap_or_else(|| "the answer ended early".into())
            }
            Err(ureq::Error::StatusCode(416)) if have > 0 => {
                return fs::rename(&part, path).map_err(fail);
            }
            Err(ureq::Error::StatusCode(code @ (401 | 403 | 404 | 410))) if address != url => {
                log::info!("download address expired ({code}), asking again");
                address = url.to_string();
                continue;
            }
            Err(ureq::Error::StatusCode(code)) if code < 500 && code != 429 => {
                return Err(Failure::Error(format!("The server answered {code}")));
            }
            Err(e) => e.to_string(),
        };
        let Some(wait) = RETRY_SECONDS.get(failures) else {
            return Err(Failure::Error(error));
        };
        failures += 1;
        log::info!("download retry in {wait}s: {error}");
        let until = Instant::now() + Duration::from_secs(*wait);
        while Instant::now() < until {
            if stop.load(Ordering::Relaxed) {
                return Err(Failure::Stopped);
            }
            thread::sleep(Duration::from_millis(200));
        }
    }
}

/// Only the default directly inside app data is created, never a separately
/// selected destination. No recursive creation or traversal through reparse points.
#[cfg(any(windows, test))]
fn initialize_app_vault_root(state_file: &Path, default: &Path, selected: &Path) -> bool {
    let Some(app_data) = state_file.parent() else { return false; };
    if !app_data.is_absolute() || selected != default || default != app_data.join("downloads") ||
        !app_data.ancestors().filter(|directory| directory.has_root()).all(|directory|
            fs::symlink_metadata(directory).is_ok_and(|meta| meta.is_dir() && ordinary_path(&meta))) {
        return false;
    }
    match fs::symlink_metadata(default) {
        Ok(meta) => meta.is_dir() && ordinary_path(&meta),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            if fs::create_dir(default).is_err() { return false; }
            fs::symlink_metadata(default).is_ok_and(|meta| meta.is_dir() && ordinary_path(&meta))
        }
        Err(_) => false,
    }
}

fn ordinary_vault_video_directories(path: &Path) -> bool {
    let Some(job_folder) = path.parent() else { return false; };
    let Some(vault_folder) = job_folder.parent() else { return false; };
    let Some(download_folder) = vault_folder.parent() else { return false; };
    [download_folder, vault_folder, job_folder].iter().all(|directory|
        fs::symlink_metadata(directory).is_ok_and(|meta| meta.is_dir() && ordinary_path(&meta)))
}

fn playable_vault_mp4(path: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(path) else { return false; };
    if !meta.is_file() || !ordinary_path(&meta) || !(16..=VAULT_LIMIT).contains(&meta.len()) { return false; }
    let mut header = [0; 8];
    fs::File::open(path).and_then(|mut file| file.read_exact(&mut header)).is_ok() &&
        &header[4..] == b"ftyp" &&
        (16..=meta.len()).contains(&u64::from(u32::from_be_bytes([header[0], header[1], header[2], header[3]])))
}

fn vault_mime_allowed(ext: &str, content_type: &str) -> bool {
    let mime = content_type.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    if ext == "mp4" { return mime == "video/mp4"; }
    mime == "application/octet-stream" || match ext {
        "pdf" => mime == "application/pdf",
        "epub" => mime == "application/epub+zip",
        "cbz" => matches!(mime.as_str(), "application/vnd.comicbook+zip" | "application/zip" | "application/x-cbz"),
        "mp3" => matches!(mime.as_str(), "audio/mpeg" | "audio/mp3"),
        "flac" => matches!(mime.as_str(), "audio/flac" | "audio/x-flac"),
        "m4a" => matches!(mime.as_str(), "audio/mp4" | "audio/x-m4a"),
        "wav" => matches!(mime.as_str(), "audio/wav" | "audio/x-wav" | "audio/wave"),
        "ogg" => matches!(mime.as_str(), "audio/ogg" | "application/ogg"),
        "opus" => matches!(mime.as_str(), "audio/ogg" | "audio/opus"),
        "aac" => mime == "audio/aac",
        _ => false,
    }
}

// Vault transfers are intentionally stricter than the legacy video downloader.
// YouTube exports use the same verified yt-dlp transport as playback, asking
// for M4A only. Resolve and transfer once: probing a second native transport
// first added another extraction whenever the CDN omitted a strong ETag.
// The subprocess streams to the job's temporary file, never a complete
// in-memory song. Ordinary direct-file downloads still use the managed engine.
fn fetch_vault_music(
    url: &str, path: &Path, stop: &Arc<AtomicBool>,
    report: impl Fn(u64, Option<u64>), rate_mib:u32,
) -> Result<(), Failure> {
    fetch_vault_music_native(url,path,stop,report,rate_mib)
}

fn finalize_media_part(part:&Path,path:&Path,stop:&AtomicBool,report:impl Fn(u64,Option<u64>))->Result<(),Failure>{
    let error=|m:&str|Failure::Error(m.to_owned());
    let meta=fs::symlink_metadata(part).map_err(|_|error("Media transfer: output missing"))?;
    let size=meta.len();
    if !meta.file_type().is_file()||!(16..=64*1024*1024).contains(&size){return Err(error("Media transfer: invalid audio size"));}
    let mut file=fs::File::open(part).map_err(|_|error("Media transfer: output unreadable"))?;
    let mut header=[0u8;16];
    file.read_exact(&mut header).map_err(|_|error("Media transfer: incomplete audio header"))?;
    if &header[4..8]!=b"ftyp"{return Err(error("Media transfer: output is not M4A"));}
    drop(file);
    #[cfg(windows)]
    validate_music_output(part,stop)?;
    if stop.load(Ordering::Relaxed){return Err(Failure::Stopped);}
    if path.exists(){return Err(error("A file already exists at the Vault destination"));}
    publish_music_part(part,path).map_err(|_|error("Media transfer: could not finalize audio without replacing an existing file"))?;
    report(size,Some(size));
    Ok(())
}

// Older development/test installations without media tools retain the signature
// check. A packaged installation with a damaged toolset fails explicitly.
#[cfg(windows)]
fn validate_music_output(path:&Path,stop:&AtomicBool)->Result<(),Failure>{
    if let Err(message)=crate::media_tools::validate_installed(path,stop){
        return if stop.load(Ordering::Relaxed){Err(Failure::Stopped)}else{Err(Failure::Error(message.to_owned()))};
    }
    Ok(())
}

// Successful temporary-file writes finish before output validation. A
// provider refusal is terminal: never silently retry using another session or
// a freshly resolved URL. Pause/retry restarts this non-resumable transfer.
fn fetch_vault_music_native(
    url: &str, path: &Path, stop: &AtomicBool,
    report: impl Fn(u64, Option<u64>), rate_mib: u32,
) -> Result<(), Failure> {
    let error = |message: &str| Failure::Error(message.to_owned());
    if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped); }
    if path.exists() { return Err(error("A file already exists at the Vault destination")); }
    let (part, file) = prepare_music_part(path)?;
    report(0, None);
    let result = (|| {
        let mut transfer = music_resolver::Transfer::start_export_to(url, file, rate_mib).map_err(error)?;
        let mut reported = (0, None);
        loop {
            if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped); }
            if transfer.poll().map_err(error)?.is_some() { break; }
            let received = transfer.received_bytes();
            let total = transfer.total_bytes();
            if (received, total) != reported { report(received, total); reported = (received, total); }
            thread::sleep(Duration::from_millis(50));
        }
        drop(transfer);
        finalize_media_part(&part, path, stop, &report)
    })();
    if result.is_err() && fs::remove_file(&part).is_err() && part.exists() {
        return Err(error("The incomplete music file is still in use. Retry after its transfer has stopped."));
    }
    result
}

// The final filesystem operation itself must refuse an existing destination;
// an earlier exists() check alone cannot protect against another writer.
#[cfg(windows)]
fn publish_music_part(part: &Path, path: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    unsafe extern "system" { fn MoveFileExW(existing: *const u16, destination: *const u16, flags: u32) -> i32; }
    let from = part.as_os_str().encode_wide().chain(Some(0)).collect::<Vec<_>>();
    let to = path.as_os_str().encode_wide().chain(Some(0)).collect::<Vec<_>>();
    // No MOVEFILE_REPLACE_EXISTING flag. Both names are in the same directory.
    if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 0) } == 0 {
        Err(std::io::Error::last_os_error())
    } else { Ok(()) }
}

#[cfg(not(windows))]
fn publish_music_part(part: &Path, path: &Path) -> std::io::Result<()> {
    fs::hard_link(part, path)?;
    // A leftover staging name does not invalidate the published same-file link.
    let _ = fs::remove_file(part);
    Ok(())
}

fn prepare_music_part(path: &Path) -> Result<(PathBuf, fs::File), Failure> {
    let error = |message: &str| Failure::Error(message.to_owned());
    if path.exists() { return Err(error("A file already exists at the Vault destination")); }
    let parent = path.parent().ok_or_else(|| error("Invalid Vault destination"))?;
    fs::create_dir_all(parent).map_err(|_| error("Could not create Vault folder"))?;
    let part = part_of(path);
    match fs::symlink_metadata(&part) {
        Ok(metadata) if metadata.file_type().is_file() => {
            fs::remove_file(&part).map_err(|_| error("Could not clear incomplete Vault music file"))?;
        },
        Ok(_) => return Err(error("Invalid Vault temporary file")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {},
        Err(_) => return Err(error("Could not inspect Vault temporary file")),
    }
    // Exclusive creation also refuses a path replaced after the inspection.
    let file = OpenOptions::new().create_new(true).write(true).open(&part)
        .map_err(|_| error("Could not open Vault temporary file"))?;
    Ok((part, file))
}

#[derive(Serialize, Deserialize)]
struct VaultCheckpoint {
    url: String,
    etag: String,
    total: u64,
}

fn vault_checkpoint_path(path: &Path) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(".part.resume.json");
    path.with_file_name(name)
}

fn strong_etag(value: &str) -> bool {
    value.len() >= 2 && value.len() <= 512 && value.starts_with('"') &&
        value.ends_with('"') && value.as_bytes()[1..value.len()-1].iter()
            .all(|&b| b == 0x21 || (0x23..=0x7e).contains(&b))
}

fn read_vault_checkpoint(path: &Path, url: &str) -> Option<(VaultCheckpoint, u64)> {
    let meta = fs::symlink_metadata(vault_checkpoint_path(path)).ok()?;
    if !meta.file_type().is_file() || meta.len() > 16 * 1024 { return None; }
    let checkpoint: VaultCheckpoint = serde_json::from_slice(&fs::read(vault_checkpoint_path(path)).ok()?).ok()?;
    let partial = fs::symlink_metadata(part_of(path)).ok()?;
    let bytes = partial.len();
    if !partial.file_type().is_file() || checkpoint.url != url || !strong_etag(&checkpoint.etag) ||
        checkpoint.total > VAULT_LIMIT || bytes == 0 || bytes >= checkpoint.total { return None; }
    Some((checkpoint, bytes))
}

struct RetrySnapshot {
    token: String,
    bytes: u64,
    total: Option<u64>,
}

fn ordinary_path(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // A junction is a reparse point even when it reports itself a directory.
        if meta.file_attributes() & 0x400 != 0 { return false; }
    }
    !meta.file_type().is_symlink()
}

/// Review only the transfer's original destination. Never create it or clean
/// up someone else's files during this read-only preflight.
fn retry_snapshot(spec: &DownloadJob, folder: &Path) -> Result<RetrySnapshot, &'static str> {
    let optional = |path: &Path| match fs::symlink_metadata(path) {
        Ok(meta) => Ok(Some(meta)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("unsafe-destination"),
    };
    if !direct_vault(spec) || check(spec).is_err() { return Err("changed"); }
    let root = optional(folder)?.ok_or("missing-destination")?;
    if !root.is_dir() || !ordinary_path(&root) { return Err("unsafe-destination"); }
    let file = &spec.files[0];
    let path = place(folder, &file.path).map_err(|_| "unsafe-destination")?;
    let parent = path.parent().ok_or("unsafe-destination")?;
    for directory in [folder.join("Vault").as_path(), parent] {
        if optional(directory)?.is_some_and(|meta| !meta.is_dir() || !ordinary_path(&meta)) {
            return Err("unsafe-destination");
        }
    }
    if optional(&path)?.is_some() { return Err("existing-file"); }
    let part = optional(&part_of(&path))?;
    let checkpoint = optional(&vault_checkpoint_path(&path))?;
    let mut stamp = DefaultHasher::new();
    (&spec.id, &file.url, &path, root.created().ok()).hash(&mut stamp);
    let (bytes, total) = match (part, checkpoint) {
        (None, None) => (0, None),
        (Some(part), Some(marker)) if ordinary_path(&part) && ordinary_path(&marker) => {
            let (resume, bytes) = read_vault_checkpoint(&path, &file.url).ok_or("unverified-partial")?;
            (bytes, resume.total, resume.etag, part.modified().ok(), marker.modified().ok()).hash(&mut stamp);
            (bytes, Some(resume.total))
        }
        _ => return Err("unverified-partial"),
    };
    Ok(RetrySnapshot { token: format!("{:016x}", stamp.finish()), bytes, total })
}

fn discard_vault_partial(path: &Path) {
    let _ = fs::remove_file(vault_checkpoint_path(path));
    let _ = fs::remove_file(part_of(path));
}

// Pace each chunk against time actually spent receiving it. Waiting checks the
// queue's cancellation flag frequently; no credit accumulates after a stall.
fn pace_vault_chunk(started: Instant, bytes: usize, rate_mib: u32, stop: &AtomicBool) -> Result<(), Failure> {
    if rate_mib == 0 { return Ok(()); }
    let expected = Duration::from_secs_f64(bytes as f64 / (u64::from(rate_mib) * MIB) as f64);
    while let Some(left) = expected.checked_sub(started.elapsed()) {
        if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped); }
        if left.is_zero() { break; }
        thread::sleep(left.min(Duration::from_millis(25)));
    }
    if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped); }
    Ok(())
}

fn fetch_vault_backend(
    agent: &ureq::Agent, url: &str, path: &Path, stop: &Arc<AtomicBool>,
    report: impl Fn(u64, Option<u64>), rate_mib: u32,
) -> Result<(), Failure> {
    #[cfg(windows)]
    {
        // A valid native partial takes precedence over the managed engine.
        if read_vault_checkpoint(path, url).is_none() {
            if let Some(binary) = crate::vault_engine::installed_binary() {
                let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
                match crate::vault_engine::transfer(&binary, url, path, stop.clone(), rate_mib,
                    |mime| vault_mime_allowed(&ext,mime), &report, false) {
                    crate::vault_engine::Outcome::Complete => return Ok(()),
                    crate::vault_engine::Outcome::Stopped => return Err(Failure::Stopped),
                    crate::vault_engine::Outcome::Fallback => {},
                }
            }
        }
        if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped); }
        // Engine stage is never interpreted as a native partial.
        crate::vault_engine::cleanup(path);
    }
    fetch_vault(agent,url,path,stop,report,rate_mib)
}

fn fetch_vault(
    agent: &ureq::Agent,
    url: &str,
    path: &Path,
    stop: &AtomicBool,
    report: impl Fn(u64, Option<u64>),
    rate_mib: u32,
) -> Result<(), Failure> {
    fetch_vault_with_policy(agent, url, path, stop, report, rate_mib, false)
}

fn fetch_vault_with_policy(
    agent: &ureq::Agent, url: &str, path: &Path, stop: &AtomicBool,
    report: impl Fn(u64, Option<u64>), rate_mib: u32, preserve_review: bool,
) -> Result<(), Failure> {
    // Keep retries bounded even when each new connection delivers some bytes.
    // Retry only when a validated partial survives the failed attempt. Never
    // restart a large, unvalidated transfer repeatedly on a flaky connection.
    const RECONNECT_DELAYS_MS: [u64; 4] = [300, 800, 1_500, 3_000];
    let mut delays = RECONNECT_DELAYS_MS.into_iter();
    loop {
        match fetch_vault_once(agent, url, path, stop, &report, rate_mib, preserve_review) {
            Ok(()) => return Ok(()),
            Err(VaultFetchFailure::Final(error)) => return Err(error),
            Err(VaultFetchFailure::Interrupted(error)) => {
                if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped); }
                let Some(delay) = delays.next().filter(|_| read_vault_checkpoint(path, url).is_some()) else {
                    return Err(Failure::Error(error.into()));
                };
                let until = Instant::now() + Duration::from_millis(delay);
                while let Some(left) = until.checked_duration_since(Instant::now()) {
                    if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped); }
                    thread::sleep(left.min(Duration::from_millis(25)));
                }
            }
        }
    }
}

enum VaultFetchFailure {
    Final(Failure),
    Interrupted(&'static str),
}

impl From<Failure> for VaultFetchFailure {
    fn from(error: Failure) -> Self {
        Self::Final(error)
    }
}

fn fetch_vault_once(
    agent: &ureq::Agent,
    url: &str,
    path: &Path,
    stop: &AtomicBool,
    report: impl Fn(u64, Option<u64>),
    rate_mib: u32,
    preserve_review: bool,
) -> Result<(), VaultFetchFailure> {
    let error = |message: &str| Failure::Error(message.to_owned());
    if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped.into()); }
    if path.exists() { return Err(error("A file already exists at the Vault destination").into()); }
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    let parent = path.parent().ok_or_else(|| error("Invalid Vault destination"))?;
    if preserve_review || ext == "mp4" {
        // Do not create a missing saved root or write through a symlink / junction.
        if ext == "mp4" {
            let root = parent.parent().and_then(Path::parent).ok_or_else(|| error("Invalid Vault video destination"))?;
            if !fs::symlink_metadata(root).is_ok_and(|meta| meta.is_dir() && ordinary_path(&meta)) {
                return Err(error("The Vault video download folder is unavailable or unsafe. Choose an existing folder in Vault and add the link again.").into());
            }
        }
        // Create only the two job directories, never a missing saved root.
        let vault_dir = parent.parent().ok_or_else(|| error("Invalid Vault destination"))?;
        for directory in [vault_dir, parent] {
            match fs::create_dir(directory) {
                Ok(()) => {}
                Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(_) => return Err(error("Could not open the original Vault folder").into()),
            }
            if !fs::symlink_metadata(directory).is_ok_and(|meta| meta.is_dir() && ordinary_path(&meta)) {
                return Err(error("The original Vault folder is no longer safe to use").into());
            }
        }
    } else {
        fs::create_dir_all(parent).map_err(|_| error("Could not create Vault folder"))?;
    }
    let part = part_of(path);
    let checkpoint_path = vault_checkpoint_path(path);
    // Reject nonregular staging paths rather than following symlinks or devices.
    for candidate in [&part, &checkpoint_path] {
        if fs::symlink_metadata(candidate).is_ok_and(|m| !m.file_type().is_file() || (ext == "mp4" && !ordinary_path(&m))) {
            return Err(error("Invalid Vault temporary file").into());
        }
    }
    let resume = read_vault_checkpoint(path, url);
    if resume.is_none() {
        if preserve_review {
            if fs::symlink_metadata(&part).is_ok() || fs::symlink_metadata(&checkpoint_path).is_ok() {
                return Err(error("Vault partial is no longer verified. No files were replaced.").into());
            }
        } else {
            discard_vault_partial(path);
        }
    }
    let mut request = agent.get(url).header("Accept-Encoding", "identity");
    if let Some((saved, offset)) = &resume {
        request = request.header("Range", format!("bytes={offset}-")).header("If-Range", &saved.etag);
    }
    // ureq 3.4 measures the whole request, including deliberate pacing. Give
    // capped jobs the extra bounded time needed to receive the largest file.
    // Unlimited jobs retain the previous timeout.
    let mut config = request.config().max_redirects(0);
    if rate_mib != 0 {
        let pacing_budget = Duration::from_secs(VAULT_LIMIT.div_ceil(u64::from(rate_mib) * MIB));
        config = config.timeout_global(Some(REQUEST_LIMIT + pacing_budget))
            .timeout_recv_response(Some(Duration::from_secs(20)));
    }
    let changed = || error("The server no longer matches the verified partial. No files were replaced; discard the partial explicitly before starting over.");
    let response = match config.build().call() {
        Ok(response) => response,
        Err(ureq::Error::StatusCode(416)) if resume.is_some() => {
            if preserve_review { return Err(changed().into()); }
            discard_vault_partial(path);
            return Err(error("Vault resume range was rejected; retry to restart the file").into());
        },
        Err(ureq::Error::StatusCode(408 | 500 | 502 | 504) | ureq::Error::Timeout(_)) => {
            return Err(VaultFetchFailure::Interrupted("Vault file request was interrupted"));
        }
        Err(ureq::Error::Io(io)) if matches!(io.kind(),
            std::io::ErrorKind::ConnectionAborted | std::io::ErrorKind::ConnectionReset |
            std::io::ErrorKind::ConnectionRefused | std::io::ErrorKind::UnexpectedEof |
            std::io::ErrorKind::TimedOut | std::io::ErrorKind::BrokenPipe
        ) => {
            return Err(VaultFetchFailure::Interrupted("Vault file request was interrupted"));
        }
        // Do not automatically retry access or overload responses (e.g. 429 or 503).
        Err(_) => return Err(error("Vault file request failed").into()),
    };
    let header = |name: &str| response.headers().get(name).and_then(|v| v.to_str().ok());
    if !vault_mime_allowed(&ext, header("content-type").unwrap_or("")) {
        if preserve_review && resume.is_some() { return Err(changed().into()); }
        if !preserve_review { discard_vault_partial(path); }
        return Err(error("Unexpected Vault file type").into());
    }
    if header("content-encoding").is_some_and(|v| !v.eq_ignore_ascii_case("identity")) {
        if preserve_review && resume.is_some() { return Err(changed().into()); }
        if !preserve_review { discard_vault_partial(path); }
        return Err(error("Compressed transfer encoding is not supported in Vault").into());
    }
    let (offset, total, etag) = if response.status() == 206 {
        let valid = resume.as_ref().filter(|(saved, offset)| {
            let expected = format!("bytes {}-{}/{}", offset, saved.total - 1, saved.total);
            header("content-range") == Some(expected.as_str()) &&
                header("etag") == Some(saved.etag.as_str()) &&
                header("content-length").is_none_or(|length| length.parse::<u64>().ok() == Some(saved.total - offset))
        });
        let Some((saved, offset)) = valid else {
            if preserve_review && resume.is_some() { return Err(changed().into()); }
            if !preserve_review { discard_vault_partial(path); }
            return Err(error("Vault resume response did not match the saved file; retry to restart").into());
        };
        (*offset, Some(saved.total), Some(saved.etag.clone()))
    } else if response.status() == 200 && header("content-range").is_none() {
        // A reviewed resume may not silently turn into a fresh download.
        if preserve_review && resume.is_some() { return Err(changed().into()); }
        if !preserve_review { discard_vault_partial(path); }
        let total = header("content-length").and_then(|value| value.parse::<u64>().ok());
        let etag = header("etag").filter(|value| strong_etag(value)).map(str::to_owned);
        (0, total, etag)
    } else {
        if preserve_review && resume.is_some() { return Err(changed().into()); }
        if !preserve_review { discard_vault_partial(path); }
        return Err(error("Vault requires a direct file response without redirects").into());
    };
    if total.is_some_and(|size| size == 0 || size > VAULT_LIMIT) {
        if !preserve_review { discard_vault_partial(path); }
        return Err(error("Vault file exceeds its size limit or is empty").into());
    }
    let mut resumable = offset > 0;
    let mut discard = false;
    let mut owns_stage = false;
    let result: Result<(), VaultFetchFailure> = (|| {
        let mut options = OpenOptions::new();
        options.write(true).append(offset > 0);
        if preserve_review {
            options.create_new(offset == 0);
        } else {
            options.create(true).truncate(offset == 0);
        }
        let mut file = options.open(&part).map_err(|_| error("Could not open Vault temporary file"))?;
        if preserve_review && file.metadata().map_or(true, |meta| meta.len() != offset || !ordinary_path(&meta)) {
            return Err(error("Vault temporary file changed. No files were replaced.").into());
        }
        owns_stage = true;
        if offset == 0 {
            if let (Some(total), Some(etag)) = (total, etag) {
                let checkpoint = VaultCheckpoint { url: url.to_owned(), etag, total };
                if let Ok(bytes) = serde_json::to_vec(&checkpoint) {
                    // Written before any body bytes; corrupt/incomplete metadata
                    // after a crash is treated as non-resumable.
                    if preserve_review {
                        let mut marker = OpenOptions::new().write(true).create_new(true).open(&checkpoint_path)
                            .map_err(|_| {
                                owns_stage = false;
                                error("Vault checkpoint changed. No files were replaced.")
                            })?;
                        resumable = marker.write_all(&bytes).is_ok();
                    } else {
                        resumable = fs::write(&checkpoint_path, bytes).is_ok();
                    }
                }
            }
        }
        let mut reader = response.into_body().into_reader();
        let mut buffer = vec![0u8; 128 * 1024];
        let mut bytes = offset;
        report(bytes, total);
        loop {
            if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped.into()); }
            let started = Instant::now();
            let n = reader.read(&mut buffer).map_err(|_| VaultFetchFailure::Interrupted("Vault transfer was interrupted"))?;
            if n == 0 { break; }
            bytes += n as u64;
            if bytes > VAULT_LIMIT || total.is_some_and(|size| bytes > size) {
                discard = true;
                return Err(error("Vault transfer exceeded the expected size").into());
            }
            pace_vault_chunk(started, n, rate_mib, stop)?;
            file.write_all(&buffer[..n]).map_err(|_| error("Could not write Vault file"))?;
            report(bytes, total);
        }
        if stop.load(Ordering::Relaxed) { return Err(Failure::Stopped.into()); }
        if bytes == 0 || total.is_some_and(|size| size != bytes) {
            return Err(VaultFetchFailure::Interrupted("Vault transfer was incomplete"));
        }
        file.sync_all().map_err(|_| error("Could not finish Vault file"))?;
        drop(file);
        if ext == "mp4" && !playable_vault_mp4(&part) {
            discard = true;
            return Err(error("Vault video did not contain a supported MP4 file").into());
        }
        if preserve_review || ext == "mp4" {
            publish_music_part(&part, path).map_err(|_| error("Could not place the completed Vault file without replacing an existing file"))?;
        } else {
            if path.exists() { discard = true; return Err(error("A file already exists at the Vault destination").into()); }
            fs::rename(&part, path).map_err(|_| error("Could not finalize Vault file"))?;
        }
        let _ = fs::remove_file(&checkpoint_path);
        Ok(())
    })();
    if result.is_err() && (!preserve_review || owns_stage)
        && (!resumable || discard || read_vault_checkpoint(path, url).is_none()) {
        discard_vault_partial(path);
    }
    result
}

#[cfg(test)]
mod vault_tests {
    use super::*;
    use crate::bridge::DownloadFile;
    fn spec(url: &str, path: &str) -> DownloadJob {
        DownloadJob {
            id: "vault-test".into(), title: "book.epub".into(),
            files: vec![DownloadFile { url: url.into(), path: path.into(), kind: FileKind::Vault, headers: BTreeMap::new() }],
            texts: vec![],
        }
    }
    #[test]
    fn restricts_vault_jobs_to_public_direct_urls_and_unique_folders() {
        let good = "https://example.org/book.epub";
        let path = "Vault/vault-test/book.epub";
        assert!(check(&spec(good, path)).is_ok());
        for bad in ["http://example.org/book.epub", "https://example.org/book.epub?token=secret", "https://user:secret@example.org/book.epub"] {
            assert!(check(&spec(bad, path)).is_err());
        }
        for bad in ["Vault/vault-other/book.epub", "../book.epub", "Vault/vault-test/book.exe"] {
            assert!(check(&spec(good, bad)).is_err());
        }
        let mut legacy = spec(good, path);
        legacy.files[0].kind = FileKind::Video;
        assert!(check(&legacy).is_err());
    }
    #[test]
    fn accepts_only_exact_youtube_targets_with_m4a_paths() {
        let mut music = spec("https://www.youtube.com/watch?v=abcdefghijk", "Vault/vault-test/abcdefghijk.m4a");
        music.title = "abcdefghijk.m4a".into();
        assert!(check(&music).is_ok());
        music.files[0].url.push_str("&list=other");
        assert!(check(&music).is_err());
        music.files[0].url = "https://www.youtube.com/watch?v=abcdefghijk".into();
        music.files[0].path = "Vault/vault-test/book.epub".into();
        music.title = "book.epub".into();
        assert!(check(&music).is_err());
    }
    #[test]
    fn completed_vault_file_access_rejects_other_jobs_and_paths() {
        let dir = std::env::temp_dir().join(format!(
            "tsugi-vault-import-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("fixture.pdf");
        fs::write(&path, b"%PDF-fixture").unwrap();
        let (events, _receiver) = mpsc::channel();
        let mut jobs = HashMap::new();
        jobs.insert("vault-done".into(), Placed { done: true, vault: Some(path.clone()), ..Default::default() });
        jobs.insert("vault-pending".into(), Placed { done: false, vault: Some(path.clone()), ..Default::default() });
        jobs.insert("video-done".into(), Placed { done: true, video: Some(path.clone()), ..Default::default() });
        let downloads = Downloads { events, shared: Arc::new(Mutex::new(Shared { folder: dir.clone(), jobs })) };
        assert_eq!(downloads.vault_file("vault-done"), Some(("application/pdf", b"%PDF-fixture".to_vec())));
        for id in ["vault-pending", "video-done", "vault-unknown", "vault-../fixture.pdf"] {
            assert!(downloads.vault_file(id).is_none());
        }
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn completed_vault_comic_is_native_only_and_checks_job_identity() {
        let dir = std::env::temp_dir().join(format!(
            "tsugi-vault-cbz-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
        ));
        let path = dir.join("Vault").join("vault-comic").join("fixture.cbz");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, b"archive fixture").unwrap();
        let (events, _receiver) = mpsc::channel();
        let mut jobs = HashMap::new();
        jobs.insert("vault-comic".into(), Placed { done: true, vault: Some(path.clone()), ..Default::default() });
        jobs.insert("vault-other".into(), Placed { done: true, vault: Some(path.clone()), ..Default::default() });
        jobs.insert("vault-pending".into(), Placed { done: false, vault: Some(path.clone()), ..Default::default() });
        let downloads = Downloads { events, shared: Arc::new(Mutex::new(Shared { folder: dir.clone(), jobs })) };
        assert_eq!(downloads.vault_comic_path("vault-comic"), Some(path.clone()));
        assert!(downloads.vault_file("vault-comic").is_none());
        for id in ["vault-pending", "vault-other", "vault-unknown", "vault-../fixture.cbz", "vault-"] {
            assert!(downloads.vault_comic_path(id).is_none());
        }
        fs::remove_file(&path).unwrap();
        assert!(downloads.vault_comic_path("vault-comic").is_none());
        fs::remove_dir_all(dir).unwrap();
        let mut comic = spec("https://example.org/comic.cbz", "Vault/vault-test/comic.cbz");
        comic.title = "comic.cbz".into();
        assert!(check(&comic).is_ok());
        comic.files[0].kind = FileKind::Video;
        assert!(check(&comic).is_err());
        for mime in ["application/zip", "application/vnd.comicbook+zip", "application/x-cbz", "application/octet-stream"] {
            assert!(vault_mime_allowed("cbz", mime));
        }
        assert!(!vault_mime_allowed("cbz", "text/html"));
    }
    #[test]
    fn missing_default_is_initialized_but_disconnected_custom_folder_is_never_created() {
        let dir = vault_reconnect_dir().canonicalize().unwrap();
        let state = dir.join("downloads.json");
        let default = dir.join("downloads");
        let custom = dir.join("external");
        assert!(!initialize_app_vault_root(&state, &default, &custom));
        assert!(!custom.exists() && !default.exists());
        assert!(!initialize_app_vault_root(&state, &custom, &custom));
        assert!(!custom.exists());
        assert!(initialize_app_vault_root(&state, &default, &default));
        assert!(default.is_dir());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn completed_vault_mp4_cannot_be_deleted_through_legacy_remove() {
        let dir = vault_reconnect_dir();
        let state = dir.join("downloads.json");
        let mut queue = persistence_fixture(state, dir.clone(), false);
        let path = dir.join("Vault/vault-test/fixture.mp4");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, b"\0\0\0\x10ftypisom\0\0\0\0").unwrap();
        let mut completed = spec("https://media.example.org/fixture.mp4", "Vault/vault-test/fixture.mp4");
        completed.title = "fixture.mp4".into();
        queue.jobs.push(Job { spec: completed, folder: dir.clone(), state: State::Done,
            bytes: 16, total: Some(16), error: None, reviewed_retry: None });
        queue.command(Command::Remove { id: "vault-test".into(), files: true });
        assert_eq!(queue.jobs.len(), 1);
        assert!(path.is_file());
        queue.command(Command::Remove { id: "vault-test".into(), files: false });
        assert!(queue.jobs.is_empty());
        assert!(path.is_file());
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn vault_mp4_refuses_redirected_job_directories() {
        let dir = vault_reconnect_dir();
        fs::create_dir(dir.join("Vault")).unwrap();
        fs::create_dir(dir.join("other")).unwrap();
        std::os::unix::fs::symlink(dir.join("other"), dir.join("Vault/vault-video")).unwrap();
        assert!(!ordinary_vault_video_directories(&dir.join("Vault/vault-video/fixture.mp4")));
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn public_mp4_requires_a_completed_exact_vault_job_and_real_container() {
        let dir = vault_reconnect_dir();
        let path = dir.join("Vault/vault-video/fixture.mp4");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, b"\0\0\0\x10ftypisom\0\0\0\0").unwrap();
        let (events, _receiver) = mpsc::channel();
        let mut jobs = HashMap::new();
        jobs.insert("vault-video".into(), Placed { done: true, vault: Some(path.clone()), ..Default::default() });
        jobs.insert("vault-other".into(), Placed { done: true, vault: Some(path.clone()), ..Default::default() });
        jobs.insert("vault-pending".into(), Placed { done: false, vault: Some(path.clone()), ..Default::default() });
        let downloads = Downloads { events, shared: Arc::new(Mutex::new(Shared { folder: dir.clone(), jobs })) };
        assert_eq!(downloads.vault_video_path("vault-video"), Some(path.clone()));
        assert!(downloads.vault_file("vault-video").is_none());
        for id in ["vault-other", "vault-unknown", "vault-pending", "vault-../fixture.mp4", "vault-"] {
            assert!(downloads.vault_video_path(id).is_none());
        }
        fs::write(&path, b"#EXTM3U fake playlist").unwrap();
        assert!(downloads.vault_video_path("vault-video").is_none());
        fs::remove_dir_all(dir).unwrap();

        let mut clip = spec("https://media.example.org/fixture.mp4", "Vault/vault-test/fixture.mp4");
        clip.title = "fixture.mp4".into();
        assert!(check(&clip).is_ok());
        for unsupported in [
            "https://127.0.0.1/fixture.mp4",
            "https://media.internal/fixture.mp4",
            "https://media.example.org:444/fixture.mp4",
            "https://media.example.org/fixture.mp4?token=fixture",
            "https://media.example.org/playlist.m3u8",
        ] {
            clip.files[0].url = unsupported.into();
            assert!(check(&clip).is_err(), "{unsupported}");
        }
        assert!(vault_mime_allowed("mp4", "video/mp4; charset=binary"));
        assert!(!vault_mime_allowed("mp4", "application/octet-stream"));
        assert!(!vault_mime_allowed("mp4", "application/vnd.apple.mpegurl"));
    }

    fn persistence_fixture(path: PathBuf, folder: PathBuf, read_blocked: bool) -> Queue {
        let (events, _) = mpsc::channel();
        Queue {
            folder, concurrent: 2, vault_rate_mib: 0, aria2_available: false,
            jobs: Vec::new(), running: HashMap::new(), removing: HashMap::new(),
            speeds: HashMap::new(), events, emit: Box::new(|_| {}),
            state_file: path, read_blocked, persistence_error: None,
            update_lease: Weak::new(),
            shared: Arc::new(Mutex::new(Shared::default())), agent: agent(),
        }
    }

    #[test]
    fn update_lease_requires_idle_checkpoint_and_blocks_changes_until_dropped() {
        let dir = vault_reconnect_dir();
        let path = dir.join("queue.json");
        let mut queue = persistence_fixture(path.clone(), dir.clone(), false);
        let job = Job {
            spec: spec("https://example.org/book.epub", "Vault/vault-test/book.epub"),
            folder: dir.clone(),
            state: State::Paused,
            bytes: 42,
            total: Some(84),
            error: None,
            reviewed_retry: None,
        };
        let lease = Arc::new(());
        let acquire = |queue: &mut Queue| queue.lock_for_update(Arc::downgrade(&lease));
        queue.jobs.push(job.clone());
        queue.jobs[0].state = State::Queued;
        assert!(!acquire(&mut queue));
        queue.jobs[0].state = State::Downloading;
        assert!(!acquire(&mut queue));
        let stop = Arc::new(AtomicBool::new(false));
        queue.running.insert(job.spec.id.clone(), stop.clone());
        assert!(!acquire(&mut queue));
        assert!(!stop.load(Ordering::Relaxed), "an update check cannot stop an active transfer");
        queue.command(Command::Pause(job.spec.id.clone()));
        assert!(!acquire(&mut queue), "paused still has an active worker");
        assert!(stop.load(Ordering::Relaxed));
        queue.finished(&job.spec.id, Err(Failure::Stopped));
        queue.removing.insert(job.spec.id.clone(), job);
        assert!(!acquire(&mut queue));
        queue.removing.clear();
        let (events, received) = mpsc::channel();
        let downloads = Downloads { events, shared: queue.shared.clone() };
        let guard = thread::scope(|scope| {
            let queue = &mut queue;
            scope.spawn(move || {
                let Event::PrepareUpdate { lease, answer } = received.recv().unwrap() else { panic!("missing update check"); };
                answer.send(queue.lock_for_update(lease)).unwrap();
            });
            downloads.prepare_update().unwrap()
        });
        assert!(!acquire(&mut queue), "a second request cannot replace the guard");
        queue.command(Command::SetConcurrent(4));
        queue.command(Command::List);
        assert_eq!(queue.concurrent, 2);
        let saved = load_saved(&path).unwrap();
        assert_eq!(saved.jobs[0].state, State::Paused);
        assert_eq!(saved.jobs[0].bytes, 42);
        drop(guard);
        queue.command(Command::SetConcurrent(4));
        assert_eq!(load_saved(&path).unwrap().concurrent, Some(4));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn update_lease_does_not_checkpoint_unhealthy_queue_or_survive_timeout() {
        let dir = vault_reconnect_dir();
        let path = dir.join("queue.json");
        fs::write(&path, b"unreadable saved queue").unwrap();
        let mut queue = persistence_fixture(path.clone(), dir.clone(), true);
        let lease = Arc::new(());
        assert!(!queue.lock_for_update(Arc::downgrade(&lease)));
        assert_eq!(fs::read(&path).unwrap(), b"unreadable saved queue");

        fs::remove_file(&path).unwrap();
        fs::create_dir(&path).unwrap();
        queue.read_blocked = false;
        assert!(!queue.lock_for_update(Arc::downgrade(&lease)));
        assert_eq!(queue.persistence_error, Some("write"));
        fs::remove_dir(&path).unwrap();
        assert!(!queue.lock_for_update(Arc::downgrade(&lease)), "Refresh must first clear a known write failure");
        queue.command(Command::List);

        let (events, received) = mpsc::channel();
        let downloads = Downloads { events, shared: queue.shared.clone() };
        assert_eq!(downloads.prepare_update().err(), Some(UPDATE_BLOCKED));
        let Event::PrepareUpdate { lease: expired, .. } = received.try_recv().unwrap() else { panic!("missing update check"); };
        assert!(!queue.lock_for_update(expired), "a late checkpoint cannot freeze the queue");
        assert!(queue.lock_for_update(Arc::downgrade(&lease)));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn unreadable_queue_never_overwrites_original_even_after_access_returns() {
        let dir = std::env::temp_dir().join(format!("tsugi-vault-read-fault-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("queue.json");
        assert!(load_saved(&path).is_ok());
        let legacy = path.with_extension("json.tmp");
        fs::write(&legacy, b"interrupted snapshot").unwrap();
        assert!(load_saved(&path).is_err());
        fs::remove_file(legacy).unwrap();
        fs::write(&path, b"malformed queue").unwrap();
        assert!(load_saved(&path).is_err());
        let mut queue = persistence_fixture(path.clone(), dir.clone(), true);
        queue.command(Command::List);
        assert_eq!(queue.persistence_error, Some("read"));
        assert_eq!(fs::read(&path).unwrap(), b"malformed queue");
        let original = Saved { concurrent: Some(3), ..Default::default() };
        save_snapshot(&path, &original).unwrap();
        let bytes = fs::read(&path).unwrap();
        queue.command(Command::SetConcurrent(4));
        queue.command(Command::List);
        assert_eq!(fs::read(&path).unwrap(), bytes);
        assert_eq!(load_saved(&path).unwrap().concurrent, Some(3));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn choosing_a_download_folder_preserves_existing_job_paths() {
        let dir = std::env::temp_dir().join(format!(
            "tsugi-vault-folder-{}-{}",
            std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
        ));
        let original = dir.join("original");
        let selected = dir.join("selected");
        fs::create_dir_all(&original).unwrap();
        fs::create_dir_all(&selected).unwrap();
        let path = dir.join("queue.json");
        let mut queue = persistence_fixture(path.clone(), original.clone(), false);
        queue.jobs.push(Job {
            spec: spec("https://example.org/book.epub", "Vault/vault-test/book.epub"),
            folder: original.clone(),
            state: State::Paused,
            bytes: 0,
            total: None,
            error: None,
            reviewed_retry: None,
        });
        // Occupy both slots so the new job is staged without network traffic.
        for id in ["fixture-slot-one", "fixture-slot-two"] {
            queue.running.insert(id.into(), Arc::new(AtomicBool::new(false)));
        }
        queue.command(Command::SetFolder(selected.clone()));
        let mut next = spec("https://example.org/next.epub", "Vault/vault-next/next.epub");
        next.id = "vault-next".into();
        next.title = "next.epub".into();
        queue.command(Command::Add(vec![next]));
        assert_eq!(queue.persistence_error, None);
        let saved = load_saved(&path).unwrap();
        assert_eq!(saved.folder, Some(selected.clone()));
        assert_eq!(saved.jobs.len(), 2);
        assert_eq!(saved.jobs[0].folder, original);
        assert_eq!(saved.jobs[0].state, State::Paused);
        assert_eq!(saved.jobs[1].folder, selected);
        assert_eq!(saved.jobs[1].state, State::Queued);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn queue_write_failure_blocks_start_and_can_retry_without_readding() {
        let dir = std::env::temp_dir().join(format!("tsugi-vault-write-fault-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("missing").join("queue.json");
        let mut queue = persistence_fixture(path.clone(), dir.clone(), false);
        let job = spec("https://example.org/book.epub", "Vault/vault-test/book.epub");
        queue.command(Command::Add(vec![job]));
        assert_eq!(queue.persistence_error, Some("write"));
        assert_eq!(queue.jobs.len(), 1);
        assert_eq!(queue.jobs[0].state, State::Queued);
        assert!(queue.running.is_empty());
        queue.command(Command::Remove { id: "vault-test".into(), files: true });
        assert_eq!(queue.jobs.len(), 1, "failed removal retains its record and files");
        queue.command(Command::Pause("vault-test".into()));
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        queue.command(Command::List);
        assert_eq!(queue.persistence_error, None);
        let saved = load_saved(&path).unwrap();
        assert_eq!(saved.jobs.len(), 1);
        assert_eq!(saved.jobs[0].state, State::Paused);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn native_queue_runs_two_transfers_and_waits_for_a_free_slot() {
        let dir = std::env::temp_dir().join(format!("tsugi-vault-concurrent-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let (events, received) = mpsc::channel();
        let (arrived, arrivals) = mpsc::channel();
        let mut servers = Vec::new();
        let mut releases = Vec::new();
        let mut jobs = Vec::new();
        let payload = b"%PDF-1.4\nTsugi concurrent fixture\n%%EOF\n".to_vec();
        for index in 0..3 {
            let (release, wait) = mpsc::channel();
            releases.push(release);
            let arrived = arrived.clone();
            let (url, server) = crate::test_http::response_after(200, "application/pdf", payload.clone(), move || {
                arrived.send(index).unwrap();
                wait.recv_timeout(Duration::from_secs(8)).unwrap();
            });
            servers.push(server);
            let id = format!("vault-concurrent-{index}");
            let mut spec = spec(&url, &format!("Vault/{id}/book.pdf"));
            spec.id = id;
            spec.title = "book.pdf".into();
            // Loopback HTTP is test-only; production Command::Add still applies
            // the existing HTTPS-only admission checks.
            jobs.push(Job { spec, folder: dir.clone(), state: State::Queued, bytes: 0, total: None, error: None, reviewed_retry: None });
        }
        let mut queue = Queue {
            folder: dir.clone(), concurrent: 2, vault_rate_mib: 0, aria2_available:false, jobs, running: HashMap::new(),
            removing: HashMap::new(), speeds: HashMap::new(), events,
            emit: Box::new(|_| {}), state_file: dir.join("queue.json"),
            read_blocked: false, persistence_error: None,
            update_lease: Weak::new(),
            shared: Arc::new(Mutex::new(Shared::default())), agent: agent(),
        };
        queue.changed();
        let mut first = vec![arrivals.recv_timeout(Duration::from_secs(5)).unwrap(), arrivals.recv_timeout(Duration::from_secs(5)).unwrap()];
        first.sort_unstable();
        assert_eq!(first, vec![0, 1], "both initial requests must reach their servers before either is released");
        assert_eq!(queue.running.len(), 2);
        assert_eq!(queue.jobs[2].state, State::Queued);
        assert!(arrivals.recv_timeout(Duration::from_millis(200)).is_err());
        releases[0].send(()).unwrap();
        let finish = |queue: &mut Queue| {
            loop {
                match received.recv_timeout(Duration::from_secs(5)).unwrap() {
                    Event::Progress { id, bytes, total } => {
                        let job = queue.jobs.iter_mut().find(|job| job.spec.id == id).unwrap();
                        job.bytes = bytes; job.total = total;
                    }
                    Event::Finished { id, result } => {
                        assert!(result.is_ok(), "fixture transfer failed: {id}");
                        queue.finished(&id, result);
                        return id;
                    }
                    Event::Command(_) | Event::PrepareUpdate { .. } => panic!("unexpected command"),
                }
            }
        };
        assert_eq!(finish(&mut queue), "vault-concurrent-0");
        assert_eq!(arrivals.recv_timeout(Duration::from_secs(5)).unwrap(), 2);
        releases[1].send(()).unwrap();
        releases[2].send(()).unwrap();
        finish(&mut queue);
        finish(&mut queue);
        assert!(queue.running.is_empty());
        let saved: Saved = serde_json::from_slice(&fs::read(&queue.state_file).unwrap()).unwrap();
        assert_eq!(saved.concurrent, Some(2));
        assert!(saved.jobs.iter().all(|job| job.state == State::Done));
        for index in 0..3 {
            let file = dir.join(format!("Vault/vault-concurrent-{index}/book.pdf"));
            assert_eq!(fs::read(&file).unwrap(), payload);
            assert!(!part_of(&file).exists());
        }
        for server in servers { server.join().unwrap(); }
        fs::remove_dir_all(dir).unwrap();
    }
    fn vault_reconnect_fixture(replies: Vec<Vec<u8>>) -> (String, thread::JoinHandle<Vec<String>>) {
        use std::{io::{BufRead, BufReader}, net::TcpListener};
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        listener.set_nonblocking(true).unwrap();
        let worker = thread::spawn(move || {
            let mut requests = Vec::new();
            for reply in replies {
                let deadline = Instant::now() + Duration::from_secs(8);
                let mut stream = loop {
                    match listener.accept() {
                        Ok((stream, _)) => break stream,
                        Err(e) if e.kind() == std::io::ErrorKind::WouldBlock && Instant::now() < deadline => {
                            thread::sleep(Duration::from_millis(10));
                        }
                        Err(e) => panic!("Vault reconnect fixture did not receive request: {e}"),
                    }
                };
                stream.set_nonblocking(false).unwrap();
                stream.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
                stream.set_write_timeout(Some(Duration::from_secs(3))).unwrap();
                let mut request = String::new();
                let mut reader = BufReader::new(&mut stream);
                loop {
                    let mut line = String::new();
                    assert!(reader.read_line(&mut line).unwrap() > 0);
                    if line == "\r\n" { break; }
                    request.push_str(&line);
                    assert!(request.len() < 8192);
                }
                requests.push(request.to_ascii_lowercase());
                stream.write_all(&reply).unwrap();
            }
            requests
        });
        (format!("http://{address}/"), worker)
    }

    fn vault_reconnect_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "tsugi-vault-reconnect-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        dir
    }

    #[test]
    fn vault_mp4_body_and_type_are_validated_before_atomic_publication() {
        let dir = vault_reconnect_dir();
        let stop = AtomicBool::new(false);
        let fixture = b"\0\0\0\x10ftypisom\0\0\0\0";
        // Loopback tests exercise the real writer after admission; production remains public HTTPS only.
        for (index, mime, body, accepted) in [
            (0, "video/mp4", fixture.as_slice(), true),
            (1, "video/mp4", b"#EXTM3U fixture bytes".as_slice(), false),
            (2, "text/html", fixture.as_slice(), false),
        ] {
            let path = dir.join(format!("Vault/vault-fixture-{index}/fixture.mp4"));
            let (url, server) = crate::test_http::response_after(200, mime, body.to_vec(), || {});
            let result = fetch_vault(&agent(), &url, &path, &stop, |_bytes, _total| {}, 0);
            assert_eq!(result.is_ok(), accepted);
            assert_eq!(path.is_file(), accepted);
            assert!(!part_of(&path).exists());
            assert!(!vault_checkpoint_path(&path).exists());
            if accepted { assert_eq!(fs::read(path).unwrap().as_slice(), body); }
            server.join().unwrap();
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn reviewed_vault_retry_requires_fresh_review_for_changed_partial_and_original_folder() {
        let dir = vault_reconnect_dir();
        let original = dir.join("original");
        let selected = dir.join("selected");
        fs::create_dir(&original).unwrap();
        fs::create_dir(&selected).unwrap();
        let spec = spec("https://example.org/book.epub", "Vault/vault-test/book.epub");
        let id = spec.id.clone();
        let file = place(&original, &spec.files[0].path).unwrap();
        let mut queue = persistence_fixture(dir.join("queue.json"), selected, false);
        queue.jobs.push(Job { spec: spec.clone(), folder: original.clone(), state: State::Failed, bytes: 42, total: Some(50),
            error: Some("interrupted".into()), reviewed_retry: None });
        for id in ["one", "two"] {
            queue.running.insert(id.into(), Arc::new(AtomicBool::new(false)));
        }
        queue.command(Command::Retry(id.clone()));
        queue.command(Command::Pause(id.clone()));
        queue.command(Command::Resume(id.clone()));
        assert_eq!(queue.jobs[0].state, State::Failed);
        let fresh = retry_snapshot(&spec, &original).unwrap();
        assert_eq!(fresh.bytes, 0);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(part_of(&file), b"keep me").unwrap();
        assert!(matches!(retry_snapshot(&spec, &original), Err("unverified-partial")));
        queue.vault_retry("confirm-old".into(), &id, Some(fresh.token));
        assert_eq!(queue.jobs[0].state, State::Failed);
        fs::write(vault_checkpoint_path(&file), serde_json::to_vec(&VaultCheckpoint {
            url: spec.files[0].url.clone(), etag: "\"fixture\"".into(), total: 99,
        }).unwrap()).unwrap();
        let reviewed = retry_snapshot(&spec, &original).unwrap();
        assert_eq!((reviewed.bytes, reviewed.total), (7, Some(99)));
        queue.vault_retry("check".into(), &id, None);
        assert_eq!(queue.jobs[0].state, State::Failed);
        queue.vault_retry("confirm".into(), &id, Some(reviewed.token.clone()));
        assert_eq!((queue.jobs[0].state, queue.jobs[0].bytes), (State::Queued, 7));
        let snapshot = load_saved(&dir.join("queue.json")).unwrap();
        assert_eq!(snapshot.jobs[0].reviewed_retry, Some(reviewed.token));
        assert_eq!(snapshot.jobs[0].folder, original);
        assert_eq!(fs::read(part_of(&file)).unwrap(), b"keep me");
        fs::rename(&original, dir.join("moved")).unwrap();
        assert!(matches!(retry_snapshot(&spec, &original), Err("missing-destination")));
        assert!(!original.exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn vault_priority_rotates_only_waiting_vault_slots_and_persists_without_pausing() {
        let dir = vault_reconnect_dir();
        let mut queue = persistence_fixture(dir.join("queue.json"), dir.clone(), false);
        let jobs = [
            ("vault-active", State::Downloading),
            ("vault-first", State::Queued),
            ("watch", State::Queued),
            ("vault-failed", State::Failed),
            ("vault-pick", State::Queued),
            ("vault-last", State::Queued),
        ];
        for (id, state) in jobs {
            let mut item = spec("https://example.org/book.epub", &format!("Vault/{id}/book.epub"));
            item.id = id.into();
            queue.jobs.push(Job { spec: item, folder: dir.clone(), state, bytes: 0, total: None, error: None, reviewed_retry: None });
        }
        let stop = Arc::new(AtomicBool::new(false));
        queue.running.insert("vault-active".into(), stop.clone());
        queue.running.insert("other".into(), Arc::new(AtomicBool::new(false)));
        queue.vault_prioritize("pick".into(), "vault-pick");
        let expected = ["vault-active", "vault-pick", "watch", "vault-failed", "vault-first", "vault-last"];
        let saved = load_saved(&dir.join("queue.json")).unwrap();
        assert_eq!(saved.jobs.iter().map(|j| j.spec.id.as_str()).collect::<Vec<_>>().as_slice(), &expected);
        queue.vault_prioritize("failed".into(), "vault-failed");
        assert_eq!(queue.jobs.iter().map(|j| j.spec.id.as_str()).collect::<Vec<_>>().as_slice(), &expected);
        assert!(!stop.load(Ordering::Relaxed));
        assert_eq!(queue.jobs[3].state, State::Failed);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn reviewed_vault_resume_preserves_partial_when_server_sends_a_different_representation() {
        let dir = vault_reconnect_dir();
        let path = dir.join("fixture.pdf");
        let body = b"%PDF-1.4\nA changed representation.\n%%EOF\n";
        let mut replacement = format!("HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nContent-Length: {}\r\nETag: \"fixture-v2\"\r\nConnection: close\r\n\r\n", body.len()).into_bytes();
        replacement.extend_from_slice(body);
        let partial = b"%PDF-1.4";
        let suffix = b"\nThe original representation.\n%%EOF\n";
        let offset = partial.len();
        let size = offset + suffix.len();
        let mut resumed = format!("HTTP/1.1 206 Partial Content\r\nContent-Type: application/pdf\r\nContent-Length: {}\r\nETag: \"fixture-v1\"\r\nContent-Range: bytes {offset}-{}/{size}\r\nConnection: close\r\n\r\n", suffix.len(), size-1).into_bytes();
        resumed.extend_from_slice(suffix);
        let (url, server) = vault_reconnect_fixture(vec![replacement, resumed]);
        fs::write(part_of(&path), partial).unwrap();
        fs::write(vault_checkpoint_path(&path), serde_json::to_vec(&VaultCheckpoint {
            url: url.clone(), etag: "\"fixture-v1\"".into(), total: size as u64,
        }).unwrap()).unwrap();
        let result = fetch_vault_with_policy(&agent(), &url, &path, &AtomicBool::new(false), |_, _| {}, 0, true);
        assert!(matches!(result, Err(Failure::Error(ref message)) if message.contains("No files were replaced")));

        assert_eq!(fs::read(part_of(&path)).unwrap(), partial);
        assert!(read_vault_checkpoint(&path, &url).is_some());
        assert!(!path.exists());
        assert!(fetch_vault_with_policy(&agent(), &url, &path, &AtomicBool::new(false), |_, _| {}, 0, true).is_ok());
        let requests = server.join().unwrap();
        assert!(requests.iter().all(|request| request.contains("\nrange: bytes=8-\r\n")));
        assert_eq!(fs::read(&path).unwrap(), [partial.as_slice(), suffix.as_slice()].concat());
        assert!(!part_of(&path).exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn native_vault_automatically_reconnects_with_verified_range_after_drop_and_502() {
        let dir = vault_reconnect_dir();
        let path = dir.join("fixture.pdf");
        let body = b"%PDF-1.4\nThis fixture must arrive byte for byte.\n%%EOF\n";
        let offset = 19;
        let size = body.len();
        let etag = "\"fixture-v1\"";
        let mut initial = format!("HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nContent-Length: {size}\r\nETag: {etag}\r\nConnection: close\r\n\r\n").into_bytes();
        initial.extend_from_slice(&body[..offset]);
        let unavailable = b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec();
        let mut resumed = format!("HTTP/1.1 206 Partial Content\r\nContent-Type: application/pdf\r\nContent-Length: {}\r\nContent-Range: bytes {offset}-{}/{size}\r\nETag: {etag}\r\nConnection: close\r\n\r\n", size-offset, size-1).into_bytes();
        resumed.extend_from_slice(&body[offset..]);
        let (url, server) = vault_reconnect_fixture(vec![initial, unavailable, resumed]);
        let high_water = std::cell::Cell::new(0);
        assert!(fetch_vault(&agent(), &url, &path, &AtomicBool::new(false), |bytes, total| {
            assert_eq!(total, Some(size as u64));
            assert!(bytes >= high_water.get());
            high_water.set(bytes);
        }, 0).is_ok());
        let requests = server.join().unwrap();
        assert!(!requests[0].contains("\nrange:"));
        for request in &requests[1..] {
            assert!(request.contains(&format!("\nrange: bytes={offset}-\r\n")));
            assert!(request.contains(&format!("\nif-range: {etag}\r\n")));
        }
        assert_eq!(fs::read(&path).unwrap(), body);
        assert_eq!(high_water.get(), size as u64);
        assert!(!part_of(&path).exists() && !vault_checkpoint_path(&path).exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn native_vault_does_not_keep_or_resume_an_unvalidated_truncated_file() {
        let dir = vault_reconnect_dir();
        let path = dir.join("unverified.pdf");
        let initial = b"HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nContent-Length: 80\r\nETag: W/\"weak\"\r\nConnection: close\r\n\r\n%PDF-truncated".to_vec();
        let (url, server) = vault_reconnect_fixture(vec![initial]);
        assert!(matches!(fetch_vault(&agent(), &url, &path, &AtomicBool::new(false), |_, _| {}, 0),
            Err(Failure::Error(_))));
        assert_eq!(server.join().unwrap().len(), 1);
        assert!(!path.exists() && !part_of(&path).exists() && !vault_checkpoint_path(&path).exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn native_vault_reconnect_budget_leaves_a_verified_checkpoint_for_manual_retry() {
        let dir = vault_reconnect_dir();
        let path = dir.join("fixture.pdf");
        let unavailable = b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec();
        let (url, server) = vault_reconnect_fixture(vec![unavailable; 5]);
        fs::write(part_of(&path), b"%PDF-").unwrap();
        fs::write(vault_checkpoint_path(&path), serde_json::to_vec(&VaultCheckpoint {
            url: url.clone(), etag: "\"fixture-v1\"".into(), total: 40
        }).unwrap()).unwrap();
        assert!(matches!(fetch_vault(&agent(), &url, &path, &AtomicBool::new(false), |_, _| {}, 0),
            Err(Failure::Error(_))));
        let requests = server.join().unwrap();
        assert_eq!(requests.len(), 5);
        assert!(requests.iter().all(|request| request.contains("\nrange: bytes=5-\r\n")));
        assert!(!path.exists());
        assert_eq!(read_vault_checkpoint(&path, &url).unwrap().1, 5);
        assert_eq!(fs::read(part_of(&path)).unwrap(), b"%PDF-");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn native_vault_pause_during_reconnect_preserves_the_checkpoint() {
        let dir = vault_reconnect_dir();
        let path = dir.join("fixture.pdf");
        let unavailable = b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec();
        let (url, server) = vault_reconnect_fixture(vec![unavailable]);
        fs::write(part_of(&path), b"%PDF-").unwrap();
        fs::write(vault_checkpoint_path(&path), serde_json::to_vec(&VaultCheckpoint {
            url: url.clone(), etag: "\"fixture-v1\"".into(), total: 40
        }).unwrap()).unwrap();
        let stop = AtomicBool::new(false);
        thread::scope(|scope| {
            let pause = scope.spawn(|| {
                let requests = server.join().unwrap();
                assert!(requests[0].contains("\nrange: bytes=5-\r\n"));
                thread::sleep(Duration::from_millis(50));
                stop.store(true, Ordering::Relaxed);
            });
            assert!(matches!(fetch_vault(&agent(), &url, &path, &stop, |_, _| {}, 0),
                Err(Failure::Stopped)));
            pause.join().unwrap();
        });
        assert!(!path.exists());
        assert_eq!(read_vault_checkpoint(&path, &url).unwrap().1, 5);
        assert_eq!(fs::read(part_of(&path)).unwrap(), b"%PDF-");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn native_vault_resume_validates_range_and_representation() {
        let dir = std::env::temp_dir().join(format!("tsugi-vault-resume-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let stop = AtomicBool::new(false);
        let payload = b"%PDF-1.4\nTsugi original fixture\n%%EOF\n";
        let offset = 10;
        let etag = "\"fixture-v1\"";
        for (status, headers, body, success) in [
            (206, format!("ETag: {etag}\r\nContent-Range: bytes {offset}-{}/{}\r\n",payload.len()-1,payload.len()), payload[offset..].to_vec(), true),
            (206, format!("ETag: \"changed\"\r\nContent-Range: bytes {offset}-{}/{}\r\n",payload.len()-1,payload.len()), payload[offset..].to_vec(), false),
            (200, "ETag: \"new\"\r\n".into(), payload.to_vec(), true),
        ] {
            let path = dir.join("fixture.pdf");
            let (url, server) = crate::test_http::response_with_headers(status,"application/pdf",body,headers,||{});
            fs::write(part_of(&path),&payload[..offset]).unwrap();
            fs::write(vault_checkpoint_path(&path),serde_json::to_vec(&VaultCheckpoint {url:url.clone(),etag:etag.into(),total:payload.len() as u64}).unwrap()).unwrap();
            assert_eq!(fetch_vault(&agent(),&url,&path,&stop,|_,_|{},0).is_ok(),success);
            let sent = server.join().unwrap().to_ascii_lowercase();
            assert!(sent.contains("range: bytes=10-"));
            assert!(sent.contains("if-range: \"fixture-v1\""));
            assert_eq!(path.exists(),success);
            if success { assert_eq!(fs::read(&path).unwrap(),payload); fs::remove_file(&path).unwrap(); }
            assert!(!part_of(&path).exists());
            assert!(!vault_checkpoint_path(&path).exists());
        }
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn native_vault_pause_keeps_only_validated_partial_bytes() {
        let dir = std::env::temp_dir().join(format!("tsugi-vault-pause-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("fixture.pdf");
        let payload = vec![b'X';512*1024];
        let (url, server) = crate::test_http::response_with_headers(200,"application/pdf",payload.clone(),"ETag: \"pause-v1\"\r\n".into(),||{});
        let stop = AtomicBool::new(false);
        assert!(matches!(fetch_vault(&agent(),&url,&path,&stop,|bytes,_|{if bytes>0 {stop.store(true,Ordering::Relaxed);}},0),Err(Failure::Stopped)));
        let (_, offset) = read_vault_checkpoint(&path,&url).unwrap();
        assert!(offset>0 && offset<payload.len() as u64);
        assert_eq!(fs::read(part_of(&path)).unwrap(),payload[..offset as usize]);
        assert!(!path.exists());
        // The sender can observe a closed socket after the intentional pause.
        let _ = server.join();
        discard_vault_partial(&path);
        assert!(!part_of(&path).exists()&&!vault_checkpoint_path(&path).exists());
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn native_direct_transfer_writes_real_bytes_and_rejects_html() {
        let dir = std::env::temp_dir().join(format!("tsugi-vault-http-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("fixture.pdf");
        let bytes = b"%PDF-1.4\nTsugi original transfer fixture\n%%EOF\n".to_vec();
        let (url, server) = crate::test_http::response(200, "application/pdf", bytes.clone());
        let stop = AtomicBool::new(false);
        let transferred = std::cell::Cell::new(0);
        assert!(fetch_vault(&agent(),&url,&path,&stop,|n,_|transferred.set(n),0).is_ok());
        assert_eq!(fs::read(&path).unwrap(),bytes);
        assert_eq!(transferred.get(),bytes.len() as u64);
        assert!(!part_of(&path).exists());
        server.join().unwrap();
        let bad = dir.join("bad.pdf");
        let (url, server) = crate::test_http::response(200,"text/html",b"<html>not a book</html>".to_vec());
        assert!(fetch_vault(&agent(),&url,&bad,&stop,|_,_|{},0).is_err());
        assert!(!bad.exists()&&!part_of(&bad).exists());
        server.join().unwrap();
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn audio_finalization_rejects_wrong_type_and_cancellation(){
        let dir=std::env::temp_dir().join(format!("tsugi-audio-final-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let part=dir.join("test.part");let path=dir.join("test.m4a");
        fs::write(&part,b"not an audio file at all").unwrap();
        assert!(finalize_media_part(&part,&path,&AtomicBool::new(false),|_,_|{}).is_err());
        assert!(!path.exists());
        fs::write(&part,b"\x00\x00\x00\x18ftypM4A \x00\x00\x00\x00").unwrap();
        assert!(matches!(finalize_media_part(&part,&path,&AtomicBool::new(true),|_,_|{}),Err(Failure::Stopped)));
        assert!(!path.exists());
        assert!(finalize_media_part(&part,&path,&AtomicBool::new(false),|n,t|assert_eq!(Some(n),t)).is_ok());
        assert!(path.exists()&&!part.exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn music_export_restarts_only_its_regular_partial_and_preserves_completed_files() {
        let dir = std::env::temp_dir().join(format!("tsugi-music-part-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let path = dir.join("track.m4a");
        let (part, mut file) = prepare_music_part(&path).unwrap_or_else(|_| panic!("prepare export"));
        file.write_all(b"incomplete prior transfer").unwrap();
        drop(file);
        let (again, file) = prepare_music_part(&path).unwrap_or_else(|_| panic!("restart export"));
        assert_eq!(again, part);
        assert_eq!(file.metadata().unwrap().len(), 0);
        drop(file);
        fs::write(&path, b"keep existing destination").unwrap();
        assert!(prepare_music_part(&path).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"keep existing destination");
        fs::remove_file(&path).unwrap();
        fs::remove_file(&part).unwrap();
        fs::create_dir(&part).unwrap();
        assert!(prepare_music_part(&path).is_err());
        assert!(part.is_dir());
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn music_export_refuses_a_symlink_without_modifying_its_target() {
        let dir = std::env::temp_dir().join(format!("tsugi-music-link-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("track.m4a");
        let target = dir.join("keep.txt");
        fs::write(&target, b"preserved").unwrap();
        std::os::unix::fs::symlink(&target, part_of(&path)).unwrap();
        assert!(prepare_music_part(&path).is_err());
        assert_eq!(fs::read(&target).unwrap(), b"preserved");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn audio_finalization_preserves_an_existing_destination() {
        let dir = std::env::temp_dir().join(format!("tsugi-music-collision-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("track.m4a");
        let part = part_of(&path);
        fs::write(&path, b"existing audio").unwrap();
        fs::write(&part, b"\x00\x00\x00\x18ftypM4A \x00\x00\x00\x00").unwrap();
        assert!(finalize_media_part(&part, &path, &AtomicBool::new(false), |_,_| panic!("must not publish")).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"existing audio");
        assert!(part.is_file());
        // Exercise the publication primitive directly: this represents a file
        // appearing after finalization's advisory exists() check.
        assert!(publish_music_part(&part, &path).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"existing audio");
        assert!(part.is_file());
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "Requires real YouTube access and pinned music-tools next to the test executable"]
    fn live_youtube_export_writes_m4a() {
        // Big Buck Bunny (c) 2008 Blender Foundation, CC BY 3.0.
        // https://peach.blender.org/about/ -- original public licensed test fixture.
        let dir = std::env::temp_dir().join(format!("tsugi-live-music-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("big-buck-bunny.m4a");
        let stop = AtomicBool::new(false);
        let result = fetch_vault_music("https://www.youtube.com/watch?v=YE7VzlLtp-4",&path,&Arc::new(stop),|_,_|{},0);
        let checked = match result {
            Ok(()) => {
                let data = fs::read(&path).unwrap();
                assert!(data.len()>1024);
                assert_eq!(data.get(4..8),Some(&b"ftyp"[..]));
                assert!(!part_of(&path).exists());
                println!("Live M4A export wrote {} bytes", data.len());
                Ok(())
            },
            Err(Failure::Error(e)) => Err(e),
            Err(Failure::Stopped) => Err("Unexpected cancellation".into()),
        };
        fs::remove_dir_all(dir).unwrap();
        checked.unwrap();
    }
    #[test]
    fn native_direct_transfer_obeys_rate_and_preserves_bytes() {
        let dir = std::env::temp_dir().join(format!("tsugi-vault-rate-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("rate.pdf");
        let payload = vec![42u8; 512 * 1024];
        let (url, server) = crate::test_http::response(200, "application/pdf", payload.clone());
        let started = Instant::now();
        assert!(fetch_vault(&agent(), &url, &path, &AtomicBool::new(false), |_,_|{}, 1).is_ok());
        assert!(started.elapsed() >= Duration::from_millis(480), "rate cap did not pace the actual transfer");
        assert_eq!(fs::read(&path).unwrap(), payload);
        server.join().unwrap();
        let saved: Saved = serde_json::from_str(r#"{"jobs":[]}"#).unwrap();
        assert_eq!(saved.vault_rate_mib, 0);
        let legacy: Saved = serde_json::from_str(r#"{"jobs":[],"aria2_enabled":false}"#).unwrap();
        assert!(legacy.jobs.is_empty());
        assert_eq!(vault_rate(3), 0);
        let stopped = AtomicBool::new(true);
        assert!(matches!(pace_vault_chunk(Instant::now(), 1024, 1, &stopped), Err(Failure::Stopped)));
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn validates_vault_mime_types() {
        assert!(vault_mime_allowed("epub", "application/epub+zip"));
        assert!(vault_mime_allowed("mp3", "audio/mpeg; charset=binary"));
        assert!(!vault_mime_allowed("pdf", "text/html"));
    }
}
