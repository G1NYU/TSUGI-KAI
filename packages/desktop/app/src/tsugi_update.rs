//! Windows setup handoff, available only to the exact bundled TSUGI origin.
use aiostreams_desktop_core::{bridge::Outbound, release_check, release_download::{self, VerifiedInstaller}};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Write};
use std::os::windows::{ffi::OsStringExt, process::CommandExt};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}};
use std::time::{Duration, Instant};
use tao::event_loop::EventLoopProxy;
use crate::{UserEvent, receive_script};

const RELEASE_RECHECK_AFTER: Duration = Duration::from_secs(60);

pub fn valid_request(request: &str) -> bool {
    !request.is_empty() && request.len() <= 128
        && request.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

pub fn result(request: String, data: Result<Value, &'static str>) -> Outbound {
    let (data, error) = match data {
        Ok(value) => (Some(value), None),
        Err(error) => (None, Some(error.into())),
    };
    Outbound::TsugiUpdateResult { request, data, error }
}

#[derive(Clone)]
pub struct State {
    stage: Arc<Mutex<Option<Arc<Ready>>>>,
    busy: Arc<AtomicBool>,
    install_root: PathBuf,
    cache: PathBuf,
}

struct Ready {
    file: VerifiedInstaller,
    tag: String,
    sha256: String,
    commit: String,
    checked_at: Instant,
    helper: Mutex<Option<Child>>,
}

struct DownloadLease(Arc<AtomicBool>);
impl Drop for DownloadLease {
    fn drop(&mut self) { self.0.store(false, Ordering::Release); }
}

impl State {
    pub fn new(install_root: PathBuf, data_root: &Path) -> Self {
        Self {
            stage: Default::default(), busy: Default::default(), install_root,
            cache: data_root.to_path_buf(),
        }
    }

    pub fn download(&self, request: String, proxy: EventLoopProxy<UserEvent>) {
        if self.busy.swap(true, Ordering::AcqRel) {
            let _ = proxy.send_event(UserEvent::Emit(receive_script(&result(request, Err("update-busy")))));
            return;
        }
        let lease = DownloadLease(self.busy.clone());
        let this = self.clone();
        let reply = proxy.clone();
        let job = request.clone();
        if std::thread::Builder::new().name("tsugi-update-download".into()).spawn(move || {
            let data = (|| {
                let mut stage = this.stage.lock().map_err(|_| "update-setup-unavailable")?;
                *stage = None;
                drop(stage);
                let release = release_check::check(&this.install_root).inspect_err(|error| {
                    log::warn!("TSUGI updater: release recheck failed ({error})");
                })?;
                let checked_at = Instant::now();
                let tag = release["latestTag"].as_str().ok_or("update-not-ready")?.to_owned();
                let sha256 = release["sha256"].as_str().ok_or("update-integrity")?.to_owned();
                let commit = release["latestCommit"].as_str().ok_or("update-integrity")?.to_owned();
                // Warm the trusted helper while the package is on the wire. It has
                // no installer path or permission to act yet.
                let helper = Handoff::warm().ok();
                let installer = release_download::download(&release, &this.cache, |event| {
                    let phase = if event.phase == "downloading" { "downloading" } else { "verifying-hash" };
                    let _ = reply.send_event(UserEvent::Emit(receive_script(&Outbound::TsugiUpdateProgress {
                        request: job.clone(), bytes_downloaded: event.bytes_downloaded,
                        total_bytes: event.total_bytes, speed: event.speed, phase,
                    })));
                }).inspect_err(|error| log::warn!("TSUGI updater: download failed ({error})"))?;
                let data = json!({"stage":"ready-to-restart","tag":tag,"sha256":sha256});
                *this.stage.lock().map_err(|_| "update-setup-unavailable")? =
                    Some(Arc::new(Ready { file: installer, tag, sha256, commit, checked_at, helper: Mutex::new(helper) }));
                Ok(data)
            })();
            drop(lease);
            let _ = reply.send_event(UserEvent::Emit(receive_script(&result(job, data))));
        }).is_err() {
            let _ = proxy.send_event(UserEvent::Emit(receive_script(&result(request, Err("update-setup-unavailable")))));
        }
    }

    pub fn can_install(&self) -> Result<(), &'static str> {
        if self.busy.load(Ordering::Acquire) { return Err("update-busy"); }
        if self.stage.lock().map_err(|_| "update-setup-unavailable")?.is_none() {
            return Err("update-not-ready");
        }
        Ok(())
    }

    pub fn prepare(&self) -> Result<Handoff, &'static str> {
        self.can_install()?;
        let ready = self.stage.lock().map_err(|_| "update-setup-unavailable")?
            .as_ref().cloned().ok_or("update-not-ready")?;
        // A delayed retry or slow download must revalidate the offer; the normal
        // immediate handoff uses the release already checked for this download.
        if ready.checked_at.elapsed() >= RELEASE_RECHECK_AFTER {
            let release = release_check::check(&self.install_root)?;
            if release["canDownload"] != true || release["latestTag"] != ready.tag
                || release["sha256"] != ready.sha256 || release["latestCommit"] != ready.commit {
                if let Ok(mut stage) = self.stage.lock() { *stage = None; }
                return Err("update-integrity");
            }
        } else {
            log::info!("TSUGI updater: handing off with a fresh release check");
        }
        let handoff = Handoff::start(&self.install_root, &ready);
        if matches!(handoff, Err("update-integrity")) {
            if let Ok(mut stage) = self.stage.lock() { *stage = None; }
        }
        handoff
    }
}

/// A canceled handoff closes stdin without the permit byte. The helper exits
/// without starting the installer; the running app and its profile stay open.
#[derive(Debug)]
pub struct Handoff {
    permit: ChildStdin,
}

impl Handoff {
    fn warm() -> Result<Child, &'static str> {
        let encoded = STANDARD.encode(include_str!("tsugi_update_bootstrap.ps1")
            .encode_utf16().flat_map(u16::to_le_bytes).collect::<Vec<_>>());
        // The small bootstrap is the only script on the Windows command line.
        let script = STANDARD.encode(include_bytes!("tsugi_update_handoff.ps1"));
        Command::new(powershell().ok_or("update-setup-unavailable")?)
            .env("TSUGI_HANDOFF_SCRIPT", script)
            .args(["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", &encoded])
            .current_dir(std::env::temp_dir()).creation_flags(0x0800_0000)
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
            .spawn().map_err(|_| "update-setup-unavailable")
    }

    fn start(root: &Path, ready: &Ready) -> Result<Self, &'static str> {
        let started = Instant::now();
        let installer = ready.file.path().to_str().ok_or("update-setup-unavailable")?;
        let install_root = root.to_str().ok_or("update-setup-unavailable")?;
        let payload = json!({"parent":std::process::id(),"installer":installer,
            "root":install_root,"sha256":ready.sha256,"commit":ready.commit,"tag":ready.tag});
        let payload = STANDARD.encode(payload.to_string());
        let warm = ready.helper.lock().map_err(|_| "update-setup-unavailable")?.take();
        let (mut child, prewarmed) = match warm {
            Some(mut child) => match child.try_wait() {
                Ok(None) => (child, true),
                _ => (Self::warm()?, false),
            },
            None => (Self::warm()?, false),
        };
        let mut permit = child.stdin.take().ok_or("update-setup-unavailable")?;
        writeln!(permit, "{payload}").map_err(|_| "update-setup-unavailable")?;
        // Closing the pipe on failure leaves the helper without the permit byte.
        ready.file.reverify().map_err(|_| "update-integrity")?;
        let verified_ms = started.elapsed().as_millis();
        if !await_ready(&mut child) { return Err("update-setup-unavailable"); }
        log::info!("TSUGI updater handoff: helper_prewarmed={prewarmed} verified_ms={verified_ms} ready_ms={}", started.elapsed().as_millis());
        Ok(Self { permit })
    }

    pub fn commit(mut self) -> Result<(), &'static str> {
        self.permit.write_all(&[1]).map_err(|_| "update-setup-unavailable")
    }
}

fn await_ready(child: &mut Child) -> bool {
    let Some(stdout) = child.stdout.take() else { return false };
    let (send, receive) = std::sync::mpsc::channel();
    if std::thread::Builder::new().name("tsugi-setup-ready".into()).spawn(move || {
        use std::io::Read;
        let mut line = Vec::new();
        let _ = BufReader::new(stdout).take(16).read_until(b'\n', &mut line);
        let _ = send.send(matches!(line.as_slice(), b"READY\r\n" | b"READY\n"));
    }).is_err() { return false; }
    receive.recv_timeout(Duration::from_secs(8)) == Ok(true)
}

fn powershell() -> Option<PathBuf> {
    use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;
    let mut buffer = [0u16; 260];
    // SAFETY: Windows writes at most the length passed in UTF-16 code units.
    let len = unsafe { GetSystemDirectoryW(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if len == 0 || len >= buffer.len() { return None; }
    Some(PathBuf::from(std::ffi::OsString::from_wide(&buffer[..len]))
        .join("WindowsPowerShell").join("v1.0").join("powershell.exe"))
}
