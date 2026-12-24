//! Windows-only, lazy Reader worker. Runtime state and mutations stay on the
//! actor; bounded global catalogue requests can use its authenticated client.
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::fs;
use std::process::{Command, Stdio};
use std::os::windows::process::CommandExt;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
    mpsc::{self, RecvTimeoutError, SyncSender, TrySendError},
};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use aiostreams_desktop_core::bridge::{Outbound, ReadAction};
use aiostreams_desktop_core::read_engines::{EngineRoute, RedoRegistry, project_suwayomi_inventory};
use aiostreams_desktop_core::{read_redo, read_redo_repositories};
use aiostreams_desktop_core::read_redo_dispatch::{RedoController, RedoResponse};
use aiostreams_desktop_core::downloads::Downloads;
use aiostreams_desktop_core::read_tracker_provider::{TrackerActor, provider_from_id};
use aiostreams_desktop_core::read_runtime::{CatalogueMode, ChapterPages, DownloadCleanupReview, ImageCacheCleanupReview, LocalImportReview, MihonImportReview, SourcePreferencesReview, ReadJob, ReadOperation, ReadRuntime, GLOBAL_CATALOGUE_TIMEOUT};
use serde_json::{Value, json};

use crate::Args;

#[path = "reading_novels.rs"]
mod reading_novels;

fn kotatsu_registry<'a>(cache: &'a mut Option<RedoRegistry>, runtime: &Path,
    root: &Path, stopped: &AtomicBool) -> Result<&'a RedoRegistry, &'static str> {
    if cache.is_none() {
        *cache = Some(read_redo::packaged_registry(runtime, root, stopped)?);
    }
    cache.as_ref().ok_or("Could not load the bundled Kotatsu source registry.")
}

pub(crate) fn bundled_directory(args: &Args, web: Option<&Path>) -> Option<PathBuf> {
    if args.web.is_some() || args.web_dir.is_some() || args.devtools || args.debug_port.is_some()
        || std::env::var_os("AIOSTREAMS_WEB_DIR").is_some()
    {
        return None;
    }
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    let bundled_web = dir.join("web");
    if !bundled_web.join("index.html").is_file()
        || web?.canonicalize().ok()? != bundled_web.canonicalize().ok()?
    {
        return None;
    }
    Some(dir.to_path_buf())
}

fn runtime_ready(runtime: &Path) -> bool {
    ["jre/bin/java.exe", "bin/Suwayomi-Server.jar", "launcher/TsugiReadLauncher.class"]
        .iter().all(|path| runtime.join(path).is_file())
}

fn setup_assets(dir: &Path) -> bool {
    ["read-launcher/fetch-read-tools.ps1", "read-launcher/TsugiReadLauncher.class"]
        .iter().all(|path| dir.join(path).is_file())
}

/// A packaged Read destination remains visible even before Java is prepared.
pub fn bundled_read_section(args: &Args, web: Option<&Path>) -> bool {
    bundled_runtime_path(args, web).is_some()
}

pub fn bundled_runtime_path(args: &Args, web: Option<&Path>) -> Option<PathBuf> {
    let dir = bundled_directory(args, web)?;
    // Program Files is not writable during ordinary playback. Keep the
    // downloaded runtime with this Windows user's data in installed mode;
    // retain the existing adjacent runtime for portable/development copies.
    let runtime = if crate::installed_root().is_some() {
        crate::installed_data_dir().join("read-tools")
    } else {
        dir.join("read-tools")
    };
    (runtime_ready(&runtime) || setup_assets(&dir)).then_some(runtime)
}

pub fn bundled_runtime(args: &Args, web: Option<&Path>) -> Option<PathBuf> {
    bundled_runtime_path(args, web).filter(|path| runtime_ready(path))
}

/// Prepare only the pinned runtime bundled with the trusted local desktop
/// package. The fixed setup script is an internal implementation detail:
/// never execute user-supplied scripts, download URLs, or shell arguments.
pub fn prepare_runtime(runtime: &Path, stopped: &AtomicBool) -> Result<(), &'static str> {
    if runtime_ready(runtime) { return Ok(()); }
    if stopped.load(Ordering::Acquire) { return Err("Reading setup cancelled."); }
    if runtime.exists() {
        return Err("Reading runtime folder is incomplete. Keep your reading data and remove only the incomplete read-tools runtime before retrying.");
    }
    let dir = runtime.parent().ok_or("Reading runtime location is missing.")?;
    // Always source the fixed setup script and Java launcher from the
    // installed executable's bundled files, not the writable runtime path.
    let exe = std::env::current_exe().map_err(|_| "Could not locate reading setup files.")?;
    let assets = exe.parent().ok_or("Reading setup files are missing.")?;
    if !setup_assets(assets) { return Err("Reading setup files are missing."); }
    fs::create_dir_all(dir).map_err(|_| "Could not create the reading runtime parent directory.")?;
    let system = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows system directory is unavailable.")?);
    let powershell_dir = system.join("System32/WindowsPowerShell/v1.0");
    let powershell = powershell_dir.join("powershell.exe");
    if !powershell.is_file() { return Err("Windows reading setup component is unavailable."); }
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| "Could not create reading setup directory.")?.as_nanos();
    let stage = dir.join(format!("read-tools-setup-{}-{stamp}", std::process::id()));
    fs::create_dir(&stage).map_err(|_| "Could not create reading setup directory in the runtime location.")?;
    let result = (|| {
        let job = ReadJob::new()?;
        let mut child = Command::new(powershell)
            .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"])
            .arg(assets.join("read-launcher/fetch-read-tools.ps1"))
            .arg("-Destination").arg(&stage)
            .env("PSModulePath", powershell_dir.join("Modules"))
            .current_dir(dir)
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
            .creation_flags(0x08000000) // CREATE_NO_WINDOW
            .spawn().map_err(|_| "Could not start reading setup.")?;
        if let Err(error) = job.attach(&child) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
        let deadline = Instant::now() + Duration::from_secs(18 * 60);
        let status = loop {
            if stopped.load(Ordering::Acquire) || Instant::now() >= deadline {
                drop(job);
                let _ = child.kill();
                let _ = child.wait();
                return Err("Reading setup was cancelled or timed out.");
            }
            match child.try_wait() {
                Ok(Some(status)) => break status,
                Ok(None) => thread::sleep(Duration::from_millis(100)),
                Err(_) => {
                    drop(job);
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("Could not monitor reading setup.");
                }
            }
        };
        drop(job);
        if !status.success() {
            log::warn!("Reading setup exited with status {status}");
            return Err("Reading setup failed. Check your internet connection and available disk space, then retry.");
        }
        let launcher = stage.join("launcher");
        fs::create_dir(&launcher).map_err(|_| "Could not stage reading launcher.")?;
        fs::copy(assets.join("read-launcher/TsugiReadLauncher.class"), launcher.join("TsugiReadLauncher.class"))
            .map_err(|_| "Could not stage reading launcher.")?;
        if !runtime_ready(&stage) { return Err("Reading setup did not complete."); }
        // Never replace an existing runtime or touch the reading data.
        fs::rename(&stage, runtime).map_err(|_| "Could not activate prepared reading runtime.")?;
        Ok(())
    })();
    if stage.exists() {
        let _ = fs::remove_dir_all(&stage);
    }
    result
}

const PAGE_PREFIX: &str = "/__tsugi_read/page/";
struct CachedImage {
    path: String,
    mime: &'static str,
    bytes: Vec<u8>,
}
type Cache = Arc<Mutex<Option<CachedImage>>>;
type Emit = Arc<dyn Fn(Outbound) + Send + Sync>;
const UPDATING: &str = "Reader is preparing to install an update.";
const GLOBAL_SEARCH_LIMIT: usize = 3;
const GLOBAL_SEARCH_BACKOFF: Duration = Duration::from_secs(30);
const READER_BUSY: &str = "Reader is busy. Finish the current operation before installing the update.";

#[derive(Debug, Default)]
struct Admission {
    pending: usize,
    searches: usize,
    search_backoff: HashMap<String, Instant>,
    updating: bool,
}

struct ReaderRequestPermit(Arc<Mutex<Admission>>, bool);

impl ReaderRequestPermit {
    fn record_search_timeout(&self, source: String) {
        if let Ok(mut state) = self.0.lock() {
            state.search_backoff.insert(source, Instant::now() + GLOBAL_SEARCH_BACKOFF);
        }
    }
}

impl Drop for ReaderRequestPermit {
    fn drop(&mut self) {
        if let Ok(mut state) = self.0.lock() {
            state.pending -= 1;
            state.searches -= usize::from(self.1);
        }
    }
}

#[derive(Debug)]
#[must_use = "Keep Reader quiescent until the updater commits to app exit"]
pub struct ReaderUpdateGuard(Arc<Mutex<Admission>>);

impl Drop for ReaderUpdateGuard {
    fn drop(&mut self) {
        if let Ok(mut state) = self.0.lock() { state.updating = false; }
    }
}

fn admit_request(gate: &Arc<Mutex<Admission>>, source: Option<&str>) -> Result<ReaderRequestPermit, &'static str> {
    let mut state = gate.lock().map_err(|_| READER_BUSY)?;
    if state.updating { return Err(UPDATING); }
    let search = source.is_some();
    if let Some(source) = source {
        let now = Instant::now();
        state.search_backoff.retain(|_, expiry| *expiry > now);
        // Suwayomi can keep working after the HTTP connection times out.
        if state.search_backoff.contains_key(source) { return Err(GLOBAL_CATALOGUE_TIMEOUT); }
        if state.searches >= GLOBAL_SEARCH_LIMIT { return Err("Manga search is busy. Try again."); }
    }
    state.pending += 1;
    state.searches += usize::from(search);
    Ok(ReaderRequestPermit(gate.clone(), search))
}

fn admit_update(gate: &Arc<Mutex<Admission>>) -> Result<ReaderUpdateGuard, &'static str> {
    let mut state = gate.lock().map_err(|_| READER_BUSY)?;
    if state.updating || state.pending != 0 { return Err(READER_BUSY); }
    state.updating = true;
    Ok(ReaderUpdateGuard(gate.clone()))
}

#[cfg(test)]
mod admission_tests {
    use super::*;

    #[test]
    fn pending_read_blocks_update_until_the_permit_is_released() {
        let gate = Arc::new(Mutex::new(Admission::default()));
        let read = admit_request(&gate, None).unwrap();
        assert_eq!(admit_update(&gate).unwrap_err(), READER_BUSY);
        drop(read);
        assert!(admit_update(&gate).is_ok());
    }

    #[test]
    fn update_guard_blocks_new_reads_and_another_update_then_reopens() {
        let gate = Arc::new(Mutex::new(Admission::default()));
        let guard = admit_update(&gate).unwrap();
        assert!(matches!(admit_request(&gate, None), Err(UPDATING)));
        assert_eq!(admit_update(&gate).unwrap_err(), READER_BUSY);
        drop(guard);
        assert!(admit_request(&gate, None).is_ok());
    }

    #[test]
    fn search_limit_does_not_block_ordinary_reads_and_keeps_update_guarded() {
        let gate = Arc::new(Mutex::new(Admission::default()));
        let mut searches = (0..GLOBAL_SEARCH_LIMIT).map(|_| admit_request(&gate, Some("99")).unwrap()).collect::<Vec<_>>();
        assert!(admit_request(&gate, Some("99")).is_err());
        let ordinary = admit_request(&gate, None).unwrap();
        drop(searches.pop());
        searches.push(admit_request(&gate, Some("99")).unwrap());
        drop(ordinary);
        assert_eq!(admit_update(&gate).unwrap_err(), READER_BUSY);
        drop(searches);
        assert!(admit_update(&gate).is_ok());
    }

    #[test]
    fn search_timeout_backs_off_one_source_until_expiry() {
        let gate = Arc::new(Mutex::new(Admission::default()));
        let search = admit_request(&gate, Some("12345")).unwrap();
        search.record_search_timeout("12345".to_owned());
        drop(search);
        assert!(matches!(admit_request(&gate, Some("12345")), Err(GLOBAL_CATALOGUE_TIMEOUT)));
        assert!(admit_request(&gate, Some("23456")).is_ok());
        assert!(admit_request(&gate, None).is_ok(), "ordinary catalogue does not use this backoff");
        gate.lock().unwrap().search_backoff.insert("12345".to_owned(), Instant::now());
        assert!(admit_request(&gate, Some("12345")).is_ok());
    }

    #[test]
    fn rejected_enqueue_does_not_leave_reader_frozen() {
        let gate = Arc::new(Mutex::new(Admission::default()));
        let (tx, rx) = mpsc::sync_channel::<Work>(1);
        drop(rx);
        let guard = admit_update(&gate).unwrap();
        assert!(tx.try_send(Work::PrepareUpdate(guard, Box::new(|_| panic!("not queued")))).is_err());
        assert!(admit_request(&gate, None).is_ok());
    }
}

type UpdateReply = Box<dyn FnOnce(Result<ReaderUpdateGuard, &'static str>) + Send>;

enum Work {
    Read(String, ReadAction, ReaderRequestPermit),
    PrepareUpdate(ReaderUpdateGuard, UpdateReply),
}

pub struct Worker {
    tx: SyncSender<Work>,
    admission: Arc<Mutex<Admission>>,
    stop: Arc<AtomicBool>,
    thread: Mutex<Option<JoinHandle<()>>>,
    cache: Cache,
    emit: Emit,
}

impl Worker {
    pub fn new(runtime: PathBuf, data: PathBuf, owner: isize, downloads: Downloads, emit: impl Fn(Outbound) + Send + Sync + 'static,
        open_source: impl Fn(String, aiostreams_desktop_core::read_runtime::SourceWebview) -> bool + Send + 'static) -> Self {
        let (tx, rx) = mpsc::sync_channel::<Work>(4);
        let admission = Arc::new(Mutex::new(Admission::default()));
        let worker_admission = admission.clone();
        let stop = Arc::new(AtomicBool::new(false));
        let cache: Cache = Arc::new(Mutex::new(None));
        let emit: Emit = Arc::new(emit);
        let (stopped, images, reply) = (stop.clone(), cache.clone(), emit.clone());
        let thread = thread::spawn(move || {
            let mut reader: Option<ReadRuntime> = None;
            let mut searches: Vec<JoinHandle<()>> = Vec::new();
            let mut update_stopping = false;
            let mut redo = RedoController::default();
            let mut redo_registry = None;
            let redo_root = data.with_file_name("reading-redo");
            let mut novels = reading_novels::NovelAccess::new(data.join("novel-source-approvals.json"));
            let mut automatic: Option<TrackerActor> = None;
            let mut chapter = None;
            let mut cleanup = None;
            let mut image_cleanup = None;
            let mut preferences = None;
            let mut local_import = None;
            let mut mihon_import = None;
            let mut serial = 0u64;
            while !stopped.load(Ordering::Acquire) {
                let work = match rx.recv_timeout(Duration::from_millis(100)) {
                    Ok(item) => item,
                    Err(RecvTimeoutError::Timeout) => {
                        let can_tick = !update_stopping && worker_admission.lock().is_ok_and(|gate| !gate.updating);
                        if can_tick {
                            if let (Some(actor),Some(reader))=(automatic.as_mut(),reader.as_ref()) { actor.tick(reader); }
                        }
                        continue;
                    },
                    Err(RecvTimeoutError::Disconnected) => break,
                };
                let (request, action, permit) = match work {
                    Work::Read(request, action, permit) => (request, action, permit),
                    Work::PrepareUpdate(guard, callback) => {
                        let result = (|| {
                            if stopped.load(Ordering::Acquire) { return Err(READER_BUSY); }
                            if chapter.is_some() || redo.has_open_chapter() || novels.has_active_session() {
                                return Err("Close the current Reader chapter before installing the update.");
                            }
                            if let Some(actor) = &automatic {
                                let status = actor.status(None);
                                if status["busy"] != false || status["storageError"] != false { return Err(READER_BUSY); }
                            }
                            if !update_stopping {
                                if let Some(runtime) = &reader { runtime.require_empty_download_queue()?; }
                            }
                            redo.shutdown_for_update()?;
                            if let Some(runtime) = &mut reader {
                                update_stopping = true;
                                runtime.shutdown_for_update()?;
                                reader = None;
                                automatic = None;
                                update_stopping = false;
                            }
                            if stopped.load(Ordering::Acquire) { return Err(READER_BUSY); }
                            Ok(())
                        })();
                        callback(result.map(|()| guard));
                        continue;
                    }
                };
                if stopped.load(Ordering::Acquire) { break; }
                if update_stopping {
                    if reader.as_mut().is_some_and(|runtime| !runtime.owned_processes_exited()) {
                        answer(&reply, request, Err("Reader is still closing. Try again shortly."));
                        continue;
                    }
                    reader = None;
                    automatic = None;
                    update_stopping = false;
                }
                // Validate engine ownership before starting a backend or
                // entering the existing mutation and session guards.
                let (action, qualified_inventory) = match action {
                    ReadAction::EngineRead { request: engine_request } => match engine_request.route_with_redo_session(read_redo::inventory_configured(), read_redo::session_configured()) {
                        Ok(EngineRoute::Suwayomi(action)) => {
                            let inventory = matches!(&action, ReadAction::Sources | ReadAction::SourceInventory);
                            (action, inventory)
                        },
                        Ok(EngineRoute::RedoInventory) => {
                            // Redo has no access to the Suwayomi database, image
                            // cache, chapter session or tracker actor. Its root
                            // is a sibling of the existing reading data.
                            let result = kotatsu_registry(&mut redo_registry, &runtime, &redo_root, &stopped)
                                .and_then(RedoRegistry::project);
                            if !stopped.load(Ordering::Acquire) { answer(&reply, request, result); }
                            continue;
                        }
                        Ok(EngineRoute::RedoRepository(action)) => {
                            // A repository index is metadata, never a classpath,
                            // network grant for a source, or executable package.
                            let result = kotatsu_registry(&mut redo_registry, &runtime, &redo_root, &stopped)
                                .and_then(|registry| read_redo_repositories::execute(
                                    &data.with_file_name("reading-redo-repositories"), action, &stopped, registry));
                            if !stopped.load(Ordering::Acquire) { answer(&reply, request, result); }
                            continue;
                        }
                        Ok(EngineRoute::Redo(action)) => {
                            // Redo retains its own source session and state.
                            // Only validated binary image bytes use the common
                            // single-slot native image delivery mechanism.
                            let result = kotatsu_registry(&mut redo_registry, &runtime, &redo_root, &stopped)
                                .and_then(|registry| redo.execute(action, &runtime, &redo_root, registry, &stopped))
                                .and_then(|response| match response {
                                    RedoResponse::Data(value) => Ok(value),
                                    RedoResponse::Cover { image, id } => {
                                        let mut result = stage_image(&images, &mut serial, image)?;
                                        result["mangaId"] = json!(id);
                                        Ok(result)
                                    }
                                    RedoResponse::Image { image, index, session } => {
                                        let mut result = stage_image(&images, &mut serial, image)?;
                                        result["index"] = json!(index);
                                        result["session"] = json!(session);
                                        Ok(result)
                                    }
                                });
                            if !stopped.load(Ordering::Acquire) { answer(&reply, request, result); }
                            continue;
                        }
                        Ok(EngineRoute::Capabilities(engines)) => {
                            let result = serde_json::to_value(engines).map_err(|_| "Could not report Reader engine capabilities.");
                            if !stopped.load(Ordering::Acquire) { answer(&reply, request, result); }
                            continue;
                        }
                        Err(error) => {
                            if !stopped.load(Ordering::Acquire) { answer(&reply, request, Err(error)); }
                            continue;
                        }
                    },
                    legacy => (legacy, false),
                };
                if let ReadAction::GlobalCatalogue { source, query } = action {
                    searches.retain(|job| !job.is_finished());
                    let Some(reader) = &reader else {
                        answer(&reply, request, Err("Reader is not ready to search."));
                        continue;
                    };
                    let search = reader.global_catalogue();
                    let (request_id, emit, stop) = (request.clone(), reply.clone(), stopped.clone());
                    let job = thread::Builder::new().spawn(move || {
                        let result = if stop.load(Ordering::Acquire) { Err("Reading is closing.") } else { search(&source, &query) };
                        if result.as_ref().is_err_and(|error| *error == GLOBAL_CATALOGUE_TIMEOUT) {
                            permit.record_search_timeout(source);
                        }
                        drop(permit); // The next request can enter as soon as its reply is seen.
                        if !stop.load(Ordering::Acquire) { answer(&emit, request_id, result); }
                    });
                    match job {
                        Ok(job) => searches.push(job),
                        Err(_) => answer(&reply, request, Err("Could not start manga search.")),
                    }
                    continue;
                }
                // Do not race a runtime restart or a reviewed extension transaction.
                if matches!(&action, ReadAction::OpenSourceWebview { .. } | ReadAction::InstallExtension { .. }
                    | ReadAction::UninstallExtension { .. } | ReadAction::UpdateExtension { .. }
                    | ReadAction::ApplySourcePreference { .. } | ReadAction::ApplyImageCacheCleanup { .. }
                    | ReadAction::ApplyMihonImport { .. }) {
                    for job in searches.drain(..) { let _ = job.join(); }
                }
                if reading_novels::is_novel(&action) {
                    let result = novels.handle(action, &stopped, |message|
                        confirm(owner, "Tsugi novel extension", message) && !stopped.load(Ordering::Acquire));
                    if !stopped.load(Ordering::Acquire) { answer(&reply, request, result); }
                    continue;
                }
                if let ReadAction::OpenSourceWebview { source } = &action {
                    let result = if chapter.is_some() {
                        Err("Close the active chapter before opening a source in WebView.")
                    } else {
                        reader.as_mut().ok_or("Open the browsing source first.")
                            .and_then(|reader| reader.source_webview(source, &stopped))
                    };
                    if !stopped.load(Ordering::Acquire) {
                        match result {
                            Ok(viewer) => {
                                if !open_source(request.clone(), viewer) {
                                    answer(&reply, request, Err("Source WebView window is not available."));
                                }
                            }
                            Err(error) => answer(&reply, request, Err(error)),
                        }
                    }
                    continue;
                }
                // Preference recovery can deliberately leave the JVM stopped. An
                // inventory retry must not reuse its dead port or bypass ownership.
                if matches!(&action, ReadAction::Sources | ReadAction::SourceInventory)
                    && chapter.is_none()
                    && reader.as_mut().is_some_and(ReadRuntime::owned_processes_exited)
                    && automatic.as_ref().is_none_or(|actor| {
                        let status = actor.status(None);
                        status["busy"] == false && status["storageError"] == false
                    })
                {
                    for job in searches.drain(..) { let _ = job.join(); }
                    reader = None;
                    automatic = None;
                }
                let result = (|| {
                    let preparing = matches!(&action, ReadAction::Prepare);
                    if preparing {
                        prepare_runtime(&runtime, &stopped)?;
                    }
                    if reader.is_none() {
                        reader = Some(ReadRuntime::start(&runtime, &data)?);
                        automatic = match TrackerActor::open(&data) {
                            Ok(actor)=>Some(actor),
                            Err(_)=>{ log::warn!("Automatic tracking store unavailable; ordinary reading remains available."); None }
                        };
                    }
                    if preparing {
                        return Ok(json!({"ready": true}));
                    }
                    execute(reader.as_mut().unwrap(), &mut automatic, &mut chapter, &mut cleanup, &mut image_cleanup, &mut preferences, &mut local_import, &mut mihon_import, &images, &mut serial, owner, &stopped, &downloads, action)
                })();
                let result = if qualified_inventory { result.and_then(project_suwayomi_inventory) } else { result };
                if !stopped.load(Ordering::Acquire) {
                    answer(&reply, request, result);
                }
            }
            for job in searches { let _ = job.join(); }
            drop(redo);
            drop(local_import.take());
            drop(automatic.take());
            if let Some(mut reader) = reader {
                if let Err(error) = reader.shutdown() {
                    log::warn!("Reading shutdown: {error}");
                }
            }
        });
        Self { tx, admission, stop, thread: Mutex::new(Some(thread)), cache, emit }
    }

    pub fn request(&self, request: String, action: ReadAction) {
        if request.is_empty() || request.len() > 64
            || !request.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        {
            return;
        }
        if self.stop.load(Ordering::Acquire) {
            answer(&self.emit, request, Err("Reading is closing."));
            return;
        }
        let search_source = match &action { ReadAction::GlobalCatalogue { source, .. } => Some(source.as_str()), _ => None };
        let permit = match admit_request(&self.admission, search_source) {
            Ok(permit) => permit,
            Err(error) => { answer(&self.emit, request, Err(error)); return; }
        };
        if let Err(error) = self.tx.try_send(Work::Read(request.clone(), action, permit)) {
            let message = match error {
                TrySendError::Full(_) => "Reading is busy. Try again.",
                TrySendError::Disconnected(_) => "Reading is unavailable.",
            };
            answer(&self.emit, request, Err(message));
        }
    }

    pub fn prepare_update(&self, callback: impl FnOnce(Result<ReaderUpdateGuard, &'static str>) + Send + 'static)
        -> Result<(), &'static str> {
        if self.stop.load(Ordering::Acquire) { return Err(READER_BUSY); }
        let guard = admit_update(&self.admission)?;
        self.tx.try_send(Work::PrepareUpdate(guard, Box::new(callback))).map_err(|_| READER_BUSY)
    }

    pub fn image(&self, path: &str) -> Option<(&'static str, Vec<u8>)> {
        let cache = self.cache.lock().ok()?;
        let image = cache.as_ref().filter(|image| image.path == path)?;
        Some((image.mime, image.bytes.clone()))
    }

    pub fn close(&self) {
        self.stop.store(true, Ordering::Release);
        let Ok(mut thread) = self.thread.lock() else { return };
        let Some(handle) = thread.take() else { return };
        // Normal JVM shutdown can flush the DB. A blocked upstream operation
        // must not prevent the desktop process from closing forever.
        let deadline = Instant::now() + Duration::from_secs(18);
        while !handle.is_finished() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(50));
        }
        if handle.is_finished() {
            let _ = handle.join();
        } else {
            log::warn!("Reading worker did not stop within its closing deadline.");
        }
    }
}

impl Drop for Worker {
    fn drop(&mut self) {
        self.close();
    }
}

fn answer(emit: &Emit, request: String, result: Result<Value, &'static str>) {
    let (data, error) = match result {
        Ok(data) => (Some(data), None),
        Err(error) => (None, Some(error.to_owned())),
    };
    emit(Outbound::ReadResult { request, data, error });
}

// Every executable install requires a native dialog. A web message is
// insufficient consent, even if it came from the bundled origin.
fn confirm(owner: isize, title: &str, message: &str) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        IDYES, MB_DEFBUTTON2, MB_ICONWARNING, MB_SETFOREGROUND, MB_YESNO, MessageBoxW,
    };
    let message: Vec<u16> = message.encode_utf16().chain([0]).collect();
    let title: Vec<u16> = title.encode_utf16().chain([0]).collect();
    // SAFETY: NUL-terminated UTF-16 strings live for the duration of the dialog.
    unsafe { MessageBoxW(owner as windows_sys::Win32::Foundation::HWND, message.as_ptr(), title.as_ptr(), MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2 | MB_SETFOREGROUND) == IDYES }
}

fn confirm_store(owner: isize, index: &str) -> bool {
    if index.len() > 2048 || index.chars().any(char::is_control) { return false; }
    confirm(owner, "Tsugi reading repository", &format!("Register this reading repository?\n\n{index}\n\nOnly add repositories you trust. Registering a store does not install its extensions."))
}

fn choose_cbz(owner: isize) -> Result<Option<PathBuf>, &'static str> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::UI::Controls::Dialogs::{
        CommDlgExtendedError, GetOpenFileNameW, OPENFILENAMEW, OFN_DONTADDTORECENT,
        OFN_FILEMUSTEXIST, OFN_NOCHANGEDIR, OFN_NODEREFERENCELINKS, OFN_PATHMUSTEXIST,
    };
    let filter = "CBZ comic archives\0*.cbz\0\0".encode_utf16().collect::<Vec<_>>();
    let title = "Choose a local CBZ comic\0".encode_utf16().collect::<Vec<_>>();
    let mut path = vec![0u16; 32768];
    let mut dialog = OPENFILENAMEW { lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: owner as _, lpstrFilter: filter.as_ptr(), lpstrTitle: title.as_ptr(),
        lpstrFile: path.as_mut_ptr(), nMaxFile: path.len() as u32,
        Flags: OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR | OFN_DONTADDTORECENT | OFN_NODEREFERENCELINKS,
        ..Default::default() };
    // SAFETY: the fixed buffers outlive this modal call; the API is bounded by nMaxFile.
    if unsafe { GetOpenFileNameW(&mut dialog) } == 0 {
        // A cancelled picker is distinct from a Windows dialog failure.
        return if unsafe { CommDlgExtendedError() } == 0 { Ok(None) } else { Err("The CBZ file picker could not be opened.") };
    }
    let length = path.iter().position(|unit| *unit == 0).ok_or("The CBZ file selection is invalid.")?;
    if length == 0 { return Err("The CBZ file selection is invalid."); }
    Ok(Some(OsString::from_wide(&path[..length]).into()))
}

fn stage_image(cache: &Cache, serial: &mut u64, image: aiostreams_desktop_core::read_runtime::PageImage) -> Result<Value, &'static str> {
    *serial = serial.checked_add(1).ok_or("Reading image counter exhausted.")?;
    let path = format!("{PAGE_PREFIX}{serial}");
    *cache.lock().map_err(|_| "Reading image cache unavailable.")? = Some(CachedImage {
        path: path.clone(), mime: image.mime, bytes: image.bytes,
    });
    Ok(json!({"path": path}))
}

fn execute(
    reader: &mut ReadRuntime,
    automatic: &mut Option<TrackerActor>,
    chapter: &mut Option<(i32, String, ChapterPages)>,
    cleanup: &mut Option<DownloadCleanupReview>,
    image_cleanup: &mut Option<ImageCacheCleanupReview>,
    preferences: &mut Option<SourcePreferencesReview>,
    local_import: &mut Option<LocalImportReview>,
    mihon_import: &mut Option<MihonImportReview>,
    cache: &Cache,
    serial: &mut u64,
    owner: isize,
    stopped: &AtomicBool,
    downloads: &Downloads,
    action: ReadAction,
) -> Result<Value, &'static str> {
    // Conflicting local mutations cannot pass an already authorized remote
    // write. Revoke lookup first; never silently reuse a changed local link.
    if matches!(&action, ReadAction::TrackerLogin{..}|ReadAction::TrackerLogout{..}|
        ReadAction::TrackerBind{..}|ReadAction::TrackerUnbind{..}|ReadAction::CopyTrackerBinding{..}|
        ReadAction::TrackerSync{..}|ReadAction::SetLibrary{..}|ReadAction::ChapterFlags{..}|
        ReadAction::RestoreMangaProgress{..}|ReadAction::ApplyMihonImport{..}|ReadAction::ApplyLocalImport{..}|
        ReadAction::UpdateExtension{..}|ReadAction::UninstallExtension{..}|ReadAction::ApplySourcePreference{..}) {
        if let Some(actor)=automatic.as_ref() { actor.guard_change()?; }
    }
    const AUTO_UNAVAILABLE:&str="Automatic tracking storage is unavailable. Existing reading and manual tracking remain available.";
    match action {
        ReadAction::EngineRead { .. } | ReadAction::GlobalCatalogue { .. } => Err("Invalid Reader routing state."),
        ReadAction::OpenSourceWebview { .. } => Err("Source WebView requires the desktop window."),
        ReadAction::AutoTrackerStatus { manga_id } => Ok(automatic.as_ref().ok_or(AUTO_UNAVAILABLE)?.status(manga_id)),
        ReadAction::AutoTrackerConnect { id, token } => {
            let provider=provider_from_id(id)?;
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            automatic.as_mut().ok_or(AUTO_UNAVAILABLE)?.connect(provider,token.into_inner(),|message|
                confirm(owner,"Tsugi automatic tracker",message)&&!stopped.load(Ordering::Acquire))
        }
        ReadAction::AutoTrackerEnable { id, enabled } => {
            let provider=provider_from_id(id)?;
            if enabled && !confirm(owner,"Tsugi automatic tracking","Enable automatic progress updates for explicitly linked manga on this verified account? Pending updates will resume. Only confirmed whole chapters are sent.") { return Err("Automatic tracking unchanged."); }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            automatic.as_mut().ok_or(AUTO_UNAVAILABLE)?.enable(provider,enabled)
        }
        ReadAction::AutoTrackerDisconnect { id } => {
            let provider=provider_from_id(id)?;
            if !confirm(owner,"Tsugi automatic tracker","Disconnect this automatic tracker and discard its pending automatic updates and bindings? Existing remote entries and manual Reader tracking are retained.") { return Err("Automatic tracker disconnect cancelled."); }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            automatic.as_mut().ok_or(AUTO_UNAVAILABLE)?.disconnect(provider)
        }
        ReadAction::AutoTrackerBind { manga_id, record_id, id } => {
            automatic.as_mut().ok_or(AUTO_UNAVAILABLE)?.bind(reader,manga_id,record_id,provider_from_id(id)?,|message|
                confirm(owner,"Tsugi automatic manga tracking",message)&&!stopped.load(Ordering::Acquire))
        }
        ReadAction::AutoTrackerUnbind { manga_id, record_id } => {
            if !confirm(owner,"Tsugi automatic tracker","Remove this automatic binding and its pending updates? The remote list entry and manual binding are retained.") { return Err("Automatic tracker unlink cancelled."); }
            automatic.as_mut().ok_or(AUTO_UNAVAILABLE)?.unbind(manga_id,record_id)
        }
        ReadAction::AutoTrackerRetry { id } => automatic.as_mut().ok_or(AUTO_UNAVAILABLE)?.retry(provider_from_id(id)?),
        ReadAction::Prepare => Err("Invalid reading setup state."),
        ReadAction::NovelApprove { .. } | ReadAction::NovelRevoke { .. } | ReadAction::NovelBegin { .. } |
        ReadAction::NovelGet { .. } | ReadAction::NovelMadaraIndex { .. } | ReadAction::NovelEnd { .. } => Err("Invalid novel request state."),
        ReadAction::ReviewMihonImport { input } => {
            *mihon_import = None;
            if chapter.is_some() { return Err("Close the current chapter before reviewing a Mihon import."); }
            let review = reader.review_mihon_import(input)?;
            let preview = review.preview(); *mihon_import = Some(review); Ok(preview)
        }
        ReadAction::CancelMihonImport { review_id } => {
            let cancelled = mihon_import.as_ref().is_some_and(|review| review.id() == review_id);
            if cancelled { *mihon_import = None; }
            Ok(json!({"cancelled": cancelled}))
        }
        ReadAction::ApplyMihonImport { review_id } => {
            let review = mihon_import.take().filter(|review| review.id() == review_id)
                .ok_or("The Mihon import review expired. Review the backup again.")?;
            if chapter.is_some() { return Err("Close the current chapter before importing a Mihon backup."); }
            if !confirm(owner, "Tsugi Mihon import", &review.description()) {
                return Ok(json!({"status": "cancelled", "reviewId": review_id}));
            }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            *cleanup = None; *preferences = None; *local_import = None;
            if let Ok(mut cache) = cache.lock() { *cache = None; }
            reader.apply_mihon_import(review)
        }
        ReadAction::BeginLocalImport {} => {
            *local_import = None;
            let Some(path) = choose_cbz(owner)? else { return Ok(json!({"cancelled": true})); };
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            let review = reader.review_local_import(&path, stopped)?;
            let preview = review.preview(); *local_import = Some(review); Ok(preview)
        }
        ReadAction::BeginVaultComicImport { job_id } => {
            *local_import = None;
            if chapter.is_some() { return Err("Close the current chapter before reviewing a Vault comic."); }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            let path = downloads.vault_comic_path(&job_id).ok_or("The completed Vault CBZ is unavailable. Check the original download and review it again.")?;
            let review = reader.review_local_import(&path, stopped)?;
            let preview = review.preview(); *local_import = Some(review); Ok(preview)
        }
        ReadAction::CancelLocalImport { review_id } => {
            if review_id.len() != 32 || !review_id.bytes().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)) {
                return Err("The CBZ import review expired or changed. Choose the archive again.");
            }
            let cancelled = local_import.as_ref().is_some_and(|review| review.id() == review_id);
            if cancelled { *local_import = None; }
            Ok(json!({"reviewId": review_id, "cancelled": cancelled}))
        }
        ReadAction::ApplyLocalImport { review_id } => {
            if !local_import.as_ref().is_some_and(|review| review.id() == review_id) {
                return Err("The CBZ import review expired or changed. Choose the archive again.");
            }
            let review = local_import.take().unwrap();
            if !confirm(owner, "Tsugi local comic import", review.description()) {
                return Ok(json!({"reviewId": review_id, "status": "cancelled"}));
            }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            *cleanup = None; *preferences = None;
            reader.apply_local_import(review)
        }
        ReadAction::SourcePreferences { source } => {
            *preferences = None;
            if chapter.is_some() { return Err("Close the open manga chapter before loading source settings."); }
            let review = reader.load_source_preferences(&source)?;
            let preview = review.preview(); *preferences = Some(review); Ok(preview)
        }
        ReadAction::CancelSourcePreferences { review_id } => {
            if review_id.len() != 32 || !review_id.bytes().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)) {
                return Err("The source settings review expired or changed. Load settings again.");
            }
            let cancelled = preferences.as_ref().is_some_and(|review| review.id() == review_id);
            if cancelled { *preferences = None; }
            Ok(json!({"reviewId": review_id, "cancelled": cancelled}))
        }
        ReadAction::ApplySourcePreference { review_id, control_id, value } => {
            if !preferences.as_ref().is_some_and(|review| review.id() == review_id) {
                return Err("The source settings review expired or changed. Load settings again.");
            }
            let review = preferences.take().unwrap();
            if chapter.is_some() { return Err("Close the open manga chapter before changing source settings."); }
            let change = reader.review_source_preference_change(review, &control_id, value)?;
            if !confirm(owner, "Tsugi source setting change", change.description()) {
                return Ok(json!({"reviewId": review_id, "controlId": control_id, "status": "cancelled"}));
            }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            if chapter.is_some() { return Err("Close the open manga chapter before changing source settings."); }
            *cleanup = None;
            if let Ok(mut cache) = cache.lock() { *cache = None; }
            reader.apply_reviewed_source_preference(change)
        }
        ReadAction::DownloadCleanupCandidates { offset } => reader.download_cleanup_candidates(offset),
        ReadAction::DownloadStatus {} => reader.download_status(),
        ReadAction::EnqueueDownloads { ids } => { *cleanup = None; *preferences = None; reader.enqueue_downloads(&ids) },
        ReadAction::CancelDownloads { ids } => { *cleanup = None; *preferences = None; reader.cancel_downloads(&ids) },
        ReadAction::RetryDownloads { ids } => { *cleanup = None; *preferences = None; reader.retry_downloads(&ids) },
        ReadAction::PauseDownloads {} => reader.pause_downloads(),
        ReadAction::ResumeDownloads {} => { *cleanup = None; *preferences = None; reader.resume_downloads() },
        ReadAction::ReviewDownloadCleanup { ids } => {
            *cleanup = None;
            if chapter.is_some() { return Err("Close the open manga chapter before reviewing downloaded media."); }
            let review = reader.review_download_cleanup(&ids)?;
            let preview = review.preview();
            *cleanup = Some(review);
            Ok(preview)
        }
        ReadAction::CancelDownloadCleanup { review_id } => {
            if !cleanup.as_ref().is_some_and(|review| review.id() == review_id) {
                return Err("The download cleanup review is no longer available. Review the downloads again.");
            }
            *cleanup = None;
            Ok(json!({"reviewId": review_id, "cancelled": true}))
        }
        ReadAction::ApplyDownloadCleanup { review_id } => {
            let review = cleanup.take().filter(|review| review.id() == review_id)
                .ok_or("The download cleanup review is no longer available. Review the downloads again.")?;
            if chapter.is_some() { return Err("Close the open manga chapter before removing downloaded media."); }
            if !confirm(owner, "Tsugi downloaded chapter removal", review.description()) {
                return Ok(json!({"reviewId": review_id, "cancelled": true}));
            }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            if chapter.is_some() { return Err("Close the open manga chapter before removing downloaded media."); }
            reader.apply_reviewed_download_cleanup(review)
        }
        ReadAction::ReviewImageCacheCleanup {} => {
            *image_cleanup = None;
            if chapter.is_some() { return Err("Close the open manga chapter before reviewing cached images. No images were removed."); }
            let review = reader.review_image_cache_cleanup()?;
            let preview = review.preview();
            *image_cleanup = Some(review);
            Ok(preview)
        }
        ReadAction::CancelImageCacheCleanup { review_id } => {
            if !image_cleanup.as_ref().is_some_and(|review| review.id() == review_id) {
                return Err("The Reader image cache review is no longer available. Review the cache again. No images were removed.");
            }
            *image_cleanup = None;
            Ok(json!({"reviewId": review_id, "status": "cancelled"}))
        }
        ReadAction::ApplyImageCacheCleanup { review_id } => {
            let review = image_cleanup.take().filter(|review| review.id() == review_id)
                .ok_or("The Reader image cache review is no longer available. Review the cache again. No images were removed.")?;
            if chapter.is_some() { return Err("Close the open manga chapter before clearing cached images. No images were removed."); }
            if !confirm(owner, "Tsugi Reader image cache cleanup", review.description()) {
                return Ok(json!({"reviewId": review_id, "status": "cancelled"}));
            }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing. No images were removed."); }
            // These process-bound reviews cannot survive the intentional JVM
            // restart. Never leave an old staged image or capability usable.
            *cleanup = None; *preferences = None; *local_import = None; *mihon_import = None;
            if let Ok(mut cache) = cache.lock() { *cache = None; }
            reader.apply_reviewed_image_cache_cleanup(review)
        }
        ReadAction::Status => reader.query(ReadOperation::Status),
        ReadAction::Sources => reader.query(ReadOperation::Sources),
        ReadAction::SourceInventory => reader.source_inventory(),
        ReadAction::Library => reader.query(ReadOperation::Library),
        ReadAction::LibraryPage { offset } => reader.library_page(offset),
        ReadAction::History => reader.query(ReadOperation::History),
        ReadAction::Updates => reader.query(ReadOperation::Updates),
        ReadAction::Categories => reader.query(ReadOperation::Categories),
        ReadAction::SaveCategory { id, name } => reader.save_category(id, &name),
        ReadAction::DeleteCategory { id } => reader.delete_category(id),
        ReadAction::AssignCategory { manga_id, category_id, assigned } => reader.assign_category(manga_id, category_id, assigned),
        ReadAction::CachedManga { id } => reader.cached_manga(id),
        ReadAction::BackupManga { id } => reader.backup_manga(id),
        ReadAction::RestoreMangaProgress { id, identity, changes } => {
            *chapter = None;
            if let Ok(mut cache) = cache.lock() { *cache = None; }
            reader.restore_manga_progress(id, &identity, &changes)
        }
        ReadAction::LibraryUpdateStatus => reader.library_update_status(),
        ReadAction::StartLibraryUpdate => reader.start_library_update(),
        ReadAction::Trackers => reader.query(ReadOperation::Trackers),
        ReadAction::TrackerLogin { id } => {
            if !matches!(id, 1 | 2) { return Err("This tracker login is not enabled yet."); }
            if !confirm(owner, "Tsugi tracker", "Connect this tracker account in your default browser?") { return Err("Tracker connection cancelled."); }
            reader.login_tracker(id, crate::platform::open_external, stopped)
        }
        ReadAction::TrackerLogout { id } => reader.logout_tracker(id),
        ReadAction::TrackRecords { manga_id } => reader.track_records(manga_id),
        ReadAction::TrackerSearch { id, query } => reader.search_tracker(id, &query),
        ReadAction::TrackerBind { manga_id, id, remote_id } => {
            let id_value = remote_id.parse::<i64>().map_err(|_| "Invalid tracker match.")?;
            if id_value <= 0 || id_value.to_string() != remote_id { return Err("Invalid tracker match."); }
            reader.bind_tracker(manga_id, id, id_value)
        }
        ReadAction::TrackerUnbind { manga_id, record_id } => reader.unbind_tracker(manga_id, record_id),
        ReadAction::CopyTrackerBinding {original_id,replacement_id,original_identity,replacement_identity,record_id,tracker_id,remote_id} =>
            reader.copy_tracker_binding(original_id,replacement_id,&original_identity,&replacement_identity,record_id,tracker_id,&remote_id),
        ReadAction::TrackerSync { manga_id } => reader.sync_tracker_progress(manga_id),
        ReadAction::ChapterFlags { ids, read, bookmarked } => reader.update_chapter_flags(&ids, read, bookmarked),
        ReadAction::Stores => reader.query(ReadOperation::Stores),
        ReadAction::AddStore { index } => {
            if !confirm_store(owner, &index) { return Err("Repository registration cancelled."); }
            reader.add_store(&index)
        }
        ReadAction::RemoveStore { index } => reader.remove_store(&index),
        ReadAction::RefreshExtensions => reader.refresh_extensions().map(|()| json!({"ok": true})),
        ReadAction::InstallExtension { package } => {
            let review = reader.review_fresh_extension(&package)?;
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            let message = format!("Install executable extension code?\n\n{}\n\nExtensions run with your Windows account permissions, not inside a security sandbox. Package signatures are not independently verified, and the repository may redirect downloads. Only continue if you trust the publisher.", review.description());
            if !confirm(owner, "Tsugi extension installation", &message) {
                return Err("Extension installation cancelled.");
            }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            reader.install_reviewed_extension(review)
        }
        ReadAction::UpdateExtension { package } => {
            let review = reader.review_extension_update(&package)?;
            let message = format!("Update executable extension code?\n\n{}\n\nThe reviewed file will be applied after saving a private recovery copy. If source identities or library data change unexpectedly, the previous Reader state will be restored. Only continue if you trust this publisher. Package signatures are not independently verified.", review.description());
            if !confirm(owner, "Tsugi extension update", &message) {
                return Err("Extension update cancelled.");
            }
            if stopped.load(Ordering::Acquire) { return Err("Reading is closing."); }
            reader.require_empty_download_queue()?;
            *chapter = None;
            if let Ok(mut cache) = cache.lock() { *cache = None; }
            reader.apply_reviewed_extension_update(review)
        }
        ReadAction::UninstallExtension { package } => {
            if package.len() > 200 || package.chars().any(char::is_control) {
                return Err("Invalid extension package.");
            }
            reader.require_empty_download_queue()?;
            if !confirm(owner, "Tsugi extension removal", &format!("Uninstall {package}?")) {
                return Err("Extension removal cancelled.");
            }
            reader.require_empty_download_queue()?;
            *chapter = None;
            if let Ok(mut cache) = cache.lock() { *cache = None; }
            reader.uninstall_extension(&package)
        }
        ReadAction::ExtensionWebsiteStatus { package, version, store } => reader.extension_website_status(&package, &version, &store, stopped),
        ReadAction::Extensions { offset, query, store, language, languages, installed, updates_only, obsolete_only, content_warning } => {
            let query = query.as_deref().unwrap_or("");
            if let Some(languages) = languages {
                reader.extensions_for_source_languages(offset, query, store.as_deref(), &languages, installed, updates_only, obsolete_only, content_warning)
            } else {
                reader.filter_extensions_with_metadata(offset, query, store.as_deref(), language.as_deref(), installed, updates_only, obsolete_only, content_warning)
            }
        },
        ReadAction::Catalogue { source, page, mode, query } => {
            let mode = match mode.as_str() {
                "popular" => CatalogueMode::Popular,
                "latest" => CatalogueMode::Latest,
                "search" => CatalogueMode::Search(query.as_deref().ok_or("Missing search query.")?),
                _ => return Err("Invalid reading catalogue mode."),
            };
            reader.catalogue(&source, page, mode)
        }
        ReadAction::Manga { id } => reader.manga(id),
        ReadAction::Cover { id } => {
            let image = reader.thumbnail(id)?;
            stage_image(cache, serial, image)
        }
        ReadAction::ExtensionIcon { package } => {
            let image = reader.extension_icon(&package)?;
            stage_image(cache, serial, image)
        }
        ReadAction::SetLibrary { id, in_library } => reader.set_library(id, in_library),
        ReadAction::Chapter { id } => {
            let pages = reader.chapter(id)?;
            let count = pages.len();
            *serial = serial.checked_add(1).ok_or("Reading session counter exhausted.")?;
            let session = format!("chapter-{}", *serial);
            *chapter = Some((id, session.clone(), pages));
            if let Ok(mut cache) = cache.lock() { *cache = None; }
            Ok(json!({"id": id, "pageCount": count, "session": session}))
        }
        ReadAction::CloseChapter { chapter_id, session } => {
            if chapter_id <= 0 || session.len() > 28 || !session.starts_with("chapter-") {
                return Err("Invalid reading session release.");
            }
            // Closing an old component must not release a newer opening of
            // the same chapter. The per-open native session binds the release.
            let matches = chapter.as_ref().is_some_and(|(id, current, _)| *id == chapter_id && *current == session);
            if matches {
                *chapter = None;
                if let Ok(mut cache) = cache.lock() { *cache = None; }
            }
            Ok(json!({"closed": matches}))
        }
        ReadAction::Page { chapter_id, index } => {
            let (_, _, pages) = chapter.as_ref().filter(|(id, _, _)| *id == chapter_id)
                .ok_or("Open the reading chapter first.")?;
            let image = reader.page(pages, index)?;
            let mut result = stage_image(cache, serial, image)?;
            result["index"] = json!(index);
            Ok(result)
        }
        ReadAction::Progress { chapter_id, session, index, finished } => {
            let (_, _, pages) = chapter.as_ref().filter(|(id, current, _)| *id == chapter_id && *current == session)
                .ok_or("Reading session changed. Open the chapter again.")?;
            let result=reader.save_progress(pages, index, finished)?;
            if finished && let Some(actor)=automatic.as_mut() {
                actor.completed(reader,pages,index).map_err(|_|"Chapter saved locally, but automatic tracking could not queue it. Retry the completion.")?;
            }
            Ok(result)
        }
    }
}
