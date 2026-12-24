#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod links;
mod logging;
mod media;
#[cfg(windows)]
mod music_launch;
#[cfg(windows)]
mod music_drag;
mod placement;
mod platform;
mod shell;
mod updates;
#[cfg(windows)]
mod reading;
#[cfg(windows)]
mod tsugi_update;

use std::cell::RefCell;
use std::path::{Component, Path, PathBuf};
use std::rc::Rc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

use aiostreams_desktop_core::bridge::{Inbound, Outbound, PROTOCOL_VERSION, VideoFrame, origin};
#[cfg(windows)]
use aiostreams_desktop_core::bridge::RestorePreviewInvalidation;
use aiostreams_desktop_core::downloads::{self, Downloads};
use aiostreams_desktop_core::external::{self, External};
use aiostreams_desktop_core::playback::{self, PlayerState};
use aiostreams_desktop_core::player::Player;
use aiostreams_desktop_core::{discord, licenses, now_playing, thumbnails};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use updates::{Command, Updater};

#[cfg(windows)]
fn reader_webview_supported() -> bool { aiostreams_desktop_core::read_runtime::source_webview_available() }
#[cfg(not(windows))]
fn reader_webview_supported() -> bool { false }

#[derive(Debug)]
pub enum UserEvent {
    Emit(String),
    Fullscreen(Option<bool>),
    Pip(Option<bool>),
    MusicFloating(bool),
    MusicFloatingState(aiostreams_desktop_core::bridge::MusicFloatingSnapshot),
    #[cfg(windows)]
    MusicTaskbarState(Option<aiostreams_desktop_core::bridge::MusicTaskbarState>),
    #[cfg(windows)]
    MusicDesktopPreferences(Option<aiostreams_desktop_core::bridge::MusicDesktopPreferences>),
    #[cfg(windows)]
    ShowTrayMenu,
    #[cfg(windows)]
    RestoreFromTray,
    #[cfg(windows)]
    MusicBrowserMeter(String),
    #[cfg(windows)]
    MusicFloatingInput(u64, aiostreams_desktop_core::bridge::MusicFloatingRequest),
    #[cfg(windows)]
    OpenCommunity { request: String, key: String, html: String },
    #[cfg(windows)]
    ReadSourceWebview { request: String, viewer: aiostreams_desktop_core::read_runtime::SourceWebview },
    #[cfg(windows)]
    TsugiInstallRequested(String),
    #[cfg(windows)]
    TsugiInstallPrepared(String, Result<(tsugi_update::Handoff, Option<reading::ReaderUpdateGuard>), &'static str>),
    VideoFrame(Option<VideoFrame>),
    Minimize,
    Close,
    /// Explicit notification-area Exit never follows the window-close preference.
    #[cfg_attr(not(windows), allow(dead_code))]
    ForceClose,
    #[cfg(windows)]
    RestoreIfTrayUnavailable,
    /// The player closed after the window did.
    Closed,
    Sync,
    Drag,
    Resize(Edge),
    ToggleMaximize,
    #[cfg(windows)]
    WatchHomeWindowFrames { active: bool, overlap_replacement: bool },
    #[cfg(windows)]
    PrepareWindowRestore {
        opportunistic: bool,
        invalidate: bool,
        reason: Option<RestorePreviewInvalidation>,
    },
    WindowState,
    WindowButtons(bool),
    #[cfg(target_os = "macos")]
    FullscreenLeft,
    Link(String),
    LinksReady,
    #[cfg(windows)]
    WindowsLaunch(platform::Launch),
    #[cfg(windows)]
    MusicOriginal(String, aiostreams_desktop_core::bridge::MusicOriginalAction),
    ChoosePlayer(external::Kind),
    ChooseDownloadFolder,
}

/// The window edges the page resizes from; the system handles the others.
#[derive(Debug, Clone, Copy)]
pub enum Edge {
    North,
    NorthEast,
    NorthWest,
}

pub struct Args {
    web: Option<String>,
    web_dir: Option<PathBuf>,
    devtools: bool,
    debug_port: Option<u16>,
    link: Option<String>,
    #[cfg(windows)]
    music_file: Option<PathBuf>,
    check_reading_setup: bool,
}

fn args() -> Args {
    let mut args = Args {
        web: None,
        web_dir: None,
        devtools: cfg!(debug_assertions),
        debug_port: None,
        link: None,
        #[cfg(windows)]
        music_file: None,
        check_reading_setup: false,
    };
    let mut it = std::env::args_os().skip(1);
    while let Some(arg) = it.next() {
        match arg.to_str().unwrap_or("") {
            "--web" => args.web = it.next().and_then(|value| value.into_string().ok()),
            "--web-dir" => args.web_dir = it.next().map(PathBuf::from),
            "--devtools" => args.devtools = true,
            "--check-reading-setup" => args.check_reading_setup = true,
            "--prepare-reading" => {},
            "--remote-debugging-port" => args.debug_port = it.next().and_then(|p| p.to_str()?.parse().ok()),
            _ => {
                if let Some(link) = arg.to_str().and_then(links::accept) {
                    args.link = Some(link);
                    continue;
                }
                #[cfg(windows)]
                if args.music_file.is_none() && music_launch::is_audio_argument(Path::new(&arg)) {
                    args.music_file = Some(arg.into());
                    continue;
                }
                log::warn!("ignored an unsupported launch argument");
            }
        }
    }
    args
}

fn app_dir(base: Option<PathBuf>) -> PathBuf {
    base.unwrap_or_else(std::env::temp_dir)
        .join("TSUGI Kai")
}

/// A portable copy's own folder. Velopack runs the app from `<root>/current`,
/// which each update replaces, and marks a portable root with `.portable`.
fn portable_root() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let payload = exe.parent()?;
    if cfg!(windows) && !payload.file_name().is_some_and(|name| name == "current") { return None; }
    let root = payload.parent()?;
    (root.join(".portable").is_file() && aiostreams_desktop_core::release_check::local_identity(root).1.is_some()).then(|| root.to_path_buf())
}

/// A conventional installer retains the current/ payload but never marks
/// the installed application portable. Personal data lives outside it.
fn installed_root() -> Option<PathBuf> {
    if !cfg!(windows) { return None; }
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    if dir.file_name()?.to_str()? != "current" { return None; }
    let root = dir.parent()?;
    if root.join(".portable").exists() || aiostreams_desktop_core::release_check::local_identity(root).1.is_none() { return None; }
    let marker = std::fs::read(root.join(".tsugi-kai-installed")).ok()?;
    (marker.as_slice() == b"TSUGI-KAI-INSTALLATION-1\n").then(|| root.to_path_buf())
}

fn tsugi_package_root() -> Option<PathBuf> {
    portable_root().or_else(installed_root)
}

fn installed_data_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| platform::fatal("The Windows user data directory is unavailable."))
        .join("TSUGI Kai")
}

/// Beside the app or libmpv, or in a macOS bundle's Resources beside either.
fn licence_dirs() -> Vec<PathBuf> {
    let exe = std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(PathBuf::from));
    let libmpv = platform::libmpv_candidates()
        .into_iter()
        .filter_map(|p| p.parent().map(PathBuf::from));
    exe.into_iter()
        .chain(libmpv)
        .flat_map(|dir| [dir.join("../Resources"), dir])
        .collect()
}

fn web_dir(args: &Args) -> PathBuf {
    let mut candidates: Vec<PathBuf> = args.web_dir.iter().cloned().collect();
    candidates.extend(std::env::var_os("AIOSTREAMS_WEB_DIR").map(PathBuf::from));
    if let Some(dir) = std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(PathBuf::from))
    {
        candidates.push(dir.join("web"));
        // Inside a macOS app bundle, beside `Contents/MacOS`.
        candidates.push(dir.join("../Resources/web"));
    }
    if cfg!(debug_assertions) {
        candidates.push(PathBuf::from(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../web/dist-standalone"
        )));
    }
    candidates
        .iter()
        .find(|dir| dir.join("index.html").is_file())
        .cloned()
        .unwrap_or_else(|| {
            platform::fatal(&format!(
                "The web app was not found. Build it with `pnpm -F @aiostreams/web build:standalone`. Looked in:\n{}",
                candidates
                    .iter()
                    .map(|p| p.display().to_string())
                    .collect::<Vec<_>>()
                    .join("\n")
            ))
        })
}

fn content_type(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "wasm" => "application/wasm",
        "json" | "map" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        _ => "application/octet-stream",
    }
}

pub struct Served {
    pub status: u16,
    pub content_type: &'static str,
    pub body: Vec<u8>,
}

/// Serves the web app's files and thumbnails; a path without an extension is one of its routes.
pub fn serve(root: Option<&Path>, path: &str) -> Served {
    if let Some(body) = thumbnails::image(path) {
        return Served {
            status: 200,
            content_type: "image/jpeg",
            body,
        };
    }
    let not_found = Served {
        status: 404,
        content_type: "text/plain",
        body: Vec::new(),
    };
    let Some(root) = root else { return not_found };
    let relative = Path::new(path.trim_start_matches('/'));
    if relative
        .components()
        .any(|c| !matches!(c, Component::Normal(_)))
    {
        return not_found;
    }
    let mut file = root.join(relative);
    if !file.is_file() {
        if relative.extension().is_some() {
            return not_found;
        }
        file = root.join("index.html");
    }
    match std::fs::read(&file) {
        Ok(body) => Served {
            status: 200,
            content_type: content_type(&file),
            body,
        },
        Err(_) => not_found,
    }
}

pub fn allowed_navigation(url: &str, app_origin: &str) -> bool {
    origin(url).as_deref() == Some(app_origin)
        || url.starts_with("about:")
        || url.starts_with("blob:")
}

/// Where the app keeps its files, and the day's log.
pub struct Paths {
    mpv: PathBuf,
    logs: PathBuf,
    log_file: PathBuf,
    players: PathBuf,
    subtitles: PathBuf,
    /// The download queue, kept across restarts.
    downloads: PathBuf,
    /// Where downloads go until the user picks a folder.
    download_folder: PathBuf,
    /// The upscaling shader, which mpv only reads from a file.
    upscaling_hook: PathBuf,
}

pub struct App {
    pub args: Args,
    pub web: Option<PathBuf>,
    pub start_url: String,
    pub app_origin: String,
    pub data_dir: PathBuf,
    pub paths: Rc<Paths>,
    pub bridge: String,
}

fn about() -> String {
    format!(
        "version={} os=\"{}\" webview={}",
        env!("CARGO_PKG_VERSION"),
        platform::os_version(),
        shell::webview_version()
    )
}

fn media_planner_preview() -> bool {
    cfg!(windows) && option_env!("TSUGI_MEDIA_PLANNER_PREVIEW") == Some("1")
}

fn bridge_script(reading: bool, reading_setup: bool, backup_store: bool, tsugi_release_check: bool, tsugi_release_install: bool) -> String {
    let identity = tsugi_release_check.then(tsugi_package_root).flatten()
        .map(|root| aiostreams_desktop_core::release_check::local_identity(&root)).unwrap_or_default();
    include_str!("bridge.js")
        .replace("__PROTOCOL__", &PROTOCOL_VERSION.to_string())
        .replace(
            "__VERSION__",
            &serde_json::to_string(env!("CARGO_PKG_VERSION")).unwrap(),
        )
        .replace(
            "__PLATFORM__",
            &serde_json::to_string(platform::PLATFORM).unwrap(),
        )
        .replace("__PIP__", &platform::PIP.to_string())
        .replace("__READING__", &reading.to_string())
        .replace("__READING_WEBVIEW__", if cfg!(windows) && reader_webview_supported() { "true" } else { "false" })
        .replace("__READING_SETUP__", &reading_setup.to_string())
        .replace("__BACKUP_STORE__", &backup_store.to_string())
        .replace("__MEDIA_PLANNER_PREVIEW__", &media_planner_preview().to_string())
        .replace("__TRAKT_TRACKING__", {
            #[cfg(windows)]
            { if backup_store && aiostreams_desktop_core::trakt::Client::configured().is_some() { "true" } else { "false" } }
            #[cfg(not(windows))]
            { "false" }
        })
        .replace("__TRAKT_HYPE__", {
            #[cfg(windows)]
            { if backup_store && aiostreams_desktop_core::trakt_hype::client_id().is_some() { "true" } else { "false" } }
            #[cfg(not(windows))]
            { "false" }
        })
        .replace("__COMMUNITY_MEDIA_THREADS__", if cfg!(windows) && backup_store &&
            aiostreams_desktop_core::community::Community::configured().is_some_and(|config| config.media_threads()) { "true" } else { "false" })
        .replace("__COMMUNITY_THREADS__", &serde_json::to_string(&if cfg!(windows) && backup_store {
            aiostreams_desktop_core::community::Community::configured().map(|config| config.thread_keys().map(str::to_owned).collect::<Vec<_>>()).unwrap_or_default()
        } else { Vec::new() }).unwrap())
        .replace("__TSUGI_RELEASE_CHECK__", &tsugi_release_check.to_string())
        .replace("__TSUGI_RELEASE_INSTALL__", &tsugi_release_install.to_string())
        .replace("__TSUGI_INSTALLED_VERSION__", &serde_json::to_string(&identity.0).unwrap())
        .replace("__TSUGI_INSTALLED_COMMIT__", &serde_json::to_string(&identity.1).unwrap())
        .replace(
            "__DEVICE__",
            &serde_json::to_string(&platform::device_name()).unwrap(),
        )
        .replace(
            "__HOURS24__",
            &platform::hours24().map_or("undefined".into(), |on| on.to_string()),
        )
}

fn main() {
    // Check the actual process AppUserModelID without opening a window,
    // changing user data, acquiring a lock or starting an updater.
    #[cfg(windows)]
    {
        let mut probe_args = std::env::args_os().skip(1);
        if probe_args.by_ref().any(|arg| arg == "--check-windows-app-id") {
            let matches = probe_args.next().is_some_and(|expected| {
                expected.to_str().is_some_and(|id| platform::claim_app_id() && platform::current_app_id_matches(id))
            });
            std::process::exit(if matches { 0 } else { 2 });
        }
    }
    #[cfg(windows)]
    if std::env::args_os().any(|arg| arg == "--check-tsugi-installation") {
        std::process::exit(if installed_root().is_some() && dirs::data_local_dir().is_some() { 0 } else { 2 });
    }
    #[cfg(windows)]
    if std::env::args_os().any(|arg| arg == "--check-media-tools") {
        std::process::exit(if aiostreams_desktop_core::media_tools::installed_ready() { 0 } else { 2 });
    }
    #[cfg(windows)]
    if std::env::args_os().any(|arg| arg == "--check-vault-engine") {
        std::process::exit(if aiostreams_desktop_core::vault_engine::installed_binary().is_some() { 0 } else { 2 });
    }
    // Diagnostic used by the portable launcher and CI. It uses the same
    // eligibility and path checks as the real shell, without starting a JVM
    // or acquiring a data-directory lock.
    #[cfg(windows)]
    if std::env::args_os().any(|arg| arg == "--check-reading-setup") {
        let args = args();
        let web = args.web.is_none().then(|| web_dir(&args));
        let code = if reading::bundled_runtime(&args, web.as_deref()).is_some() {
            0
        } else if reading::bundled_read_section(&args, web.as_deref()) {
            2
        } else {
            3
        };
        std::process::exit(code);
    }
    // Assert the same capability the desktop bridge advertises, before
    // opening any window or reading a profile.
    #[cfg(windows)]
    if std::env::args_os().any(|arg| arg == "--check-reader-webview") {
        std::process::exit(if reader_webview_supported() { 0 } else { 2 });
    }
    // Validate the embedded Kotatsu registry using the actual executable's
    // adjacent JARs and the same pinned Java setup as the Reader. Do not
    // start a source session, read any profile, or accept a data path.
    #[cfg(windows)]
    if std::env::args_os().any(|arg| arg == "--check-kotatsu-read-setup") {
        let args = args();
        let web = args.web.is_none().then(|| web_dir(&args));
        let code = if let Some(runtime) = reading::bundled_runtime(&args, web.as_deref()) {
            let time = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos();
            let temporary = std::env::temp_dir()
                .join(format!("tsugi-kotatsu-package-check-{}-{time}", std::process::id()));
            if std::fs::create_dir(&temporary).is_err() {
                3
            } else {
                let stopped = std::sync::atomic::AtomicBool::new(false);
                let result = aiostreams_desktop_core::read_redo::packaged_registry(
                    &runtime, &temporary.join("reader-redo"), &stopped,
                ).and_then(|registry| registry.project());
                let verified = result.is_ok_and(|value| {
                    let total = value.get("totalCount").and_then(serde_json::Value::as_u64);
                    let count = value.get("nodes").and_then(serde_json::Value::as_array)
                        .map(|nodes| nodes.len() as u64);
                    total.is_some_and(|total| total > 1000 && count == Some(total))
                });
                let cleaned = std::fs::remove_dir_all(&temporary).is_ok();
                if verified && cleaned { 0 } else { 3 }
            }
        } else {
            2
        };
        std::process::exit(code);
    }
    // CI exercises the same hidden native preparation operation used by the
    // Read setup button. This never runs arbitrary arguments as commands.
    #[cfg(windows)]
    if std::env::args_os().any(|arg| arg == "--prepare-reading") {
        let args = args();
        let web = args.web.is_none().then(|| web_dir(&args));
        let result = reading::bundled_runtime_path(&args, web.as_deref())
            .ok_or("Reading is unavailable in this package.")
            .and_then(|runtime| reading::prepare_runtime(&runtime, &std::sync::atomic::AtomicBool::new(false)));
        std::process::exit(if result.is_ok() { 0 } else { 1 });
    }
    // Runs Velopack's install and update hooks, which exit when they are the reason for this launch.
    // Kai is an Inno package. Never take the shared AIOStreams URL handler
    // away from an existing regular TSUGI or AIOStreams installation.
    velopack::VelopackApp::build().run();
    #[cfg(windows)]
    let app_id_claimed = platform::claim_app_id();
    let portable = portable_root();
    let installed = installed_root();
    let (config_dir, data_dir) = match (&portable, &installed) {
        (Some(root), _) => (root.join("data"), root.join("data")),
        (None, Some(_)) => {
            let data = installed_data_dir();
            (data.clone(), data)
        }
        (None, None) => (app_dir(dirs::config_dir()), app_dir(dirs::data_local_dir())),
    };
    let download_folder = match (&portable, &installed, dirs::video_dir()) {
        (None, None, Some(videos)) => videos.join("TSUGI Kai"),
        _ => data_dir.join("downloads"),
    };
    let logs = data_dir.join("logs");
    let log_file = logging::init(&logs);
    #[cfg(windows)]
    if !app_id_claimed {
        log::warn!("Could not set the Windows application identity");
    }
    log::info!("starting {}", about());
    let args = args();
    #[cfg(windows)]
    let instance = platform::claim_instance(&data_dir, args.link.as_deref(), args.music_file.as_deref());
    #[cfg(not(windows))]
    let instance = platform::claim_instance(&data_dir, args.link.as_deref());
    let Some(_instance) = instance else {
        log::info!("already running; brought its window forward");
        return;
    };
    platform::check_super_resolution();
    #[cfg(target_os = "linux")]
    platform::check_web_sandbox();
    #[cfg(target_os = "linux")]
    if let Some(port) = args.debug_port {
        // SAFETY: set before the web view starts, which is what reads it.
        unsafe { std::env::set_var("WEBKIT_INSPECTOR_HTTP_SERVER", format!("127.0.0.1:{port}")) };
    }

    let web = args.web.is_none().then(|| web_dir(&args));
    let start_url = args.web.clone().unwrap_or_else(|| platform::APP_URL.into());
    log::info!(
        "paths web={} data={}",
        web.as_ref()
            .map(|dir| dir.display().to_string())
            .unwrap_or_else(|| start_url.clone()),
        data_dir.display()
    );
    let app_origin =
        origin(&start_url).unwrap_or_else(|| platform::fatal("--web: not a valid address"));
    let subtitles = data_dir.join("subtitles");
    let _ = std::fs::remove_dir_all(&subtitles);
    let paths = Rc::new(Paths {
        mpv: mpv_config_dir(&config_dir),
        logs,
        log_file,
        players: config_dir.join("players.json"),
        subtitles,
        downloads: data_dir.join("downloads.json"),
        download_folder,
        upscaling_hook: data_dir.join("upscaling.glsl"),
    });
    // Reading is available only to the exact bundled page, not a remote
    // --web page, a replacement web directory, or a debug session.
    #[cfg(windows)]
    let reading = reading::bundled_runtime(&args, web.as_deref()).is_some();
    #[cfg(windows)]
    let reading_setup = reading::bundled_read_section(&args, web.as_deref());
    #[cfg(windows)]
    let backup_store = reading::bundled_directory(&args, web.as_deref()).is_some();
    #[cfg(not(windows))]
    let (reading, reading_setup, backup_store) = (false, false, false);
    let tsugi_release_check = backup_store && (portable.is_some() || installed.is_some()) && cfg!(target_arch = "x86_64");
    log::info!("reading section={reading_setup} runtime_ready={reading}");
    shell::run(App {
        args,
        web,
        start_url,
        app_origin,
        data_dir,
        paths,
        bridge: bridge_script(reading, reading_setup, backup_store, tsugi_release_check, tsugi_release_check && installed.is_some()),
    });
}

pub fn receive_script(message: &Outbound) -> String {
    format!("window.__aiostreamsAppReceive?.({})", message.to_json())
}

fn mpv_config_dir(config_dir: &Path) -> PathBuf {
    let dir = config_dir.join("mpv");
    let _ = std::fs::create_dir_all(&dir);
    let conf = dir.join("mpv.conf");
    if !conf.exists() {
        let _ = std::fs::write(&conf, include_str!("mpv.conf"));
    }
    dir
}

/// `emit` is called on mpv's event thread.
static VIDEO_ASPECT: Mutex<Option<f64>> = Mutex::new(None);

#[cfg(not(target_os = "linux"))]
pub fn video_aspect() -> Option<f64> {
    VIDEO_ASPECT.lock().ok().and_then(|aspect| *aspect)
}

pub fn start_player(
    video: &platform::VideoSurface,
    paths: &Paths,
    emit: impl Fn(Outbound) + Send + Sync + 'static,
) -> Player {
    let mpv_dir = &paths.mpv;
    let mut defaults: Vec<(&str, String)> = vec![
        ("config-dir", mpv_dir.to_string_lossy().into_owned()),
        ("config", "yes".into()),
        ("audio-client-name", "TSUGI Kai".into()),
        // `%23%` quotes the next 23 characters, whose commas would split the option.
        (
            "stream-lavf-o",
            "reconnect=1,reconnect_on_http_error=%23%408,429,500,502,503,504,reconnect_delay_max=15".into(),
        ),
    ];
    defaults.extend(platform::mpv_options(video));
    let defaults: Vec<(&str, &str)> = defaults.iter().map(|(k, v)| (*k, v.as_str())).collect();
    // The page drives playback, so these hold whatever mpv.conf says.
    let required = [
        ("idle", "yes"),
        ("keep-open", "no"),
        // With the render API, mpv's output needs the app's OpenGL context first.
        ("force-window", if cfg!(windows) { "yes" } else { "no" }),
        ("input-default-bindings", "no"),
        ("input-vo-keyboard", "no"),
        ("input-cursor", "no"),
        ("osc", "no"),
        ("osd-bar", "no"),
        ("background", "color"),
        ("background-color", "#000000"),
        ("ytdl", "no"),
    ];

    let candidates = platform::libmpv_candidates();
    let Some(library) = candidates.iter().find(|p| p.exists()) else {
        platform::fatal(&format!(
            "libmpv was not found. Looked in:\n{}",
            candidates
                .iter()
                .map(|p| p.display().to_string())
                .collect::<Vec<_>>()
                .join("\n")
        ));
    };
    log::info!(
        "mpv library={} config={}",
        library.display(),
        mpv_dir.display()
    );
    #[cfg(windows)]
    platform::load_vulkan_loader(library);
    let awake = Mutex::new(Awake::default());
    let emit = move |message: Outbound| {
        if let Outbound::PlayerState { state, .. } = &message
            && let Ok(mut awake) = awake.lock()
        {
            awake.update(state);
        }
        if let Outbound::VideoColour { gamma, primaries } = message {
            platform::update_hdr(gamma, primaries);
            return;
        }
        if let Outbound::VideoAspect { aspect } = message {
            if let Ok(mut shown) = VIDEO_ASPECT.lock() {
                *shown = aspect;
            }
            return;
        }
        now_playing::observe(&message);
        emit(message)
    };
    let sized = std::fs::read_to_string(mpv_dir.join("mpv.conf"))
        .is_ok_and(|c| c.contains("demuxer-max-bytes"));
    let auto_cache = (!sized).then(|| playback::auto_cache(platform::total_memory()));
    Player::start(
        library,
        &defaults,
        &required,
        auto_cache,
        paths.upscaling_hook.clone(),
        platform::display_probe(video),
        Arc::new(emit),
    )
    .unwrap_or_else(|e| platform::fatal(&format!("mpv failed to start: {e}")))
}

/// `emit` is called on the player's own threads.
pub fn start_external(paths: &Paths, emit: impl Fn(Outbound) + Send + Sync + 'static) -> External {
    External::new(
        paths.players.clone(),
        Arc::new(move |message: Outbound| {
            now_playing::observe(&message);
            emit(message)
        }),
    )
}

/// `emit` is called on the download queue's thread.
pub fn start_downloads(paths: &Paths, emit: impl Fn(Outbound) + Send + 'static) -> Downloads {
    Downloads::start(paths.downloads.clone(), paths.download_folder.clone(), emit)
}

const SUBTITLE_TYPES: &[&str] = &["srt", "vtt", "ass", "ssa", "sub", "sup"];
const MAX_SUBTITLE_BYTES: usize = 10 << 20;
const MAX_PAGE_TEXT: usize = 4000;

/// The page never names a path for mpv to open, so the app writes the file itself.
fn save_subtitle(dir: &Path, name: &str, data: &str) -> Result<PathBuf, String> {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    let extension = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .filter(|e| SUBTITLE_TYPES.contains(&e.as_str()))
        .ok_or("not a subtitle file")?;
    let bytes = BASE64.decode(data).map_err(|e| e.to_string())?;
    if bytes.len() > MAX_SUBTITLE_BYTES {
        return Err("too big".into());
    }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!(
        "{}.{extension}",
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path)
}

/// Keeps the display on while a file plays.
struct Awake {
    paused: bool,
    idle: bool,
    on: bool,
}

impl Default for Awake {
    fn default() -> Self {
        Self {
            paused: false,
            idle: true,
            on: false,
        }
    }
}

impl Awake {
    fn update(&mut self, state: &PlayerState) {
        if state.paused.is_none() && state.idle.is_none() {
            return;
        }
        self.paused = state.paused.unwrap_or(self.paused);
        self.idle = state.idle.unwrap_or(self.idle);
        let on = !self.paused && !self.idle;
        if on != self.on {
            self.on = on;
            platform::keep_awake(on);
        }
    }
}

/// Replacing Watch playback is a consequence of an accepted load, not of its request.
fn vault_video_open_reply(
    request: String,
    attempt: impl FnOnce() -> bool,
    on_accepted: impl FnOnce(),
) -> Option<Outbound> {
    if request.is_empty() || request.len() > 128 ||
        !request.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-') {
        return None;
    }
    let accepted = attempt();
    if accepted { on_accepted(); }
    Some(Outbound::VaultVideoOpened { request, accepted })
}

#[cfg(windows)]
fn try_open_vault_video(player: Option<&Player>, downloads: &Downloads, id: &str, start_ms: u32) -> bool {
    if start_ms > 604_800_000 { return false; }
    (|| {
        let p = player?;
        let path = downloads.vault_video_path(id)?;
        let url = path.to_str()?.to_owned();
        let load = playback::Load { url: url.clone(), headers: Default::default(), start_ms: f64::from(start_ms),
            append: false, live: false, audio_languages: Vec::new(), subtitle_languages: Vec::new(),
            subtitle_mode: playback::SubtitleMode::Default };
        p.load(&load, &|candidate| candidate == url.as_str()).ok()?;
        p.stop_music_audio();
        Some(())
    })().is_some()
}

#[cfg(test)]
mod vault_video_handoff_tests {
    use super::{Outbound, vault_video_open_reply};
    use std::cell::{Cell, RefCell};

    #[test]
    fn refused_vault_open_keeps_watch_identity_and_pending_subtitle_grant() {
        let active_watch = Cell::new(Some((3, "series", "episode")));
        let pending_grant = Cell::new(true);
        let response = vault_video_open_reply("vault-request".into(), || false, || {
            active_watch.set(None);
            pending_grant.set(false);
        });
        assert!(matches!(response, Some(Outbound::VaultVideoOpened { accepted: false, .. })));
        assert_eq!(active_watch.get(), Some((3, "series", "episode")));
        assert!(pending_grant.get());
    }

    #[test]
    fn successful_load_hands_off_before_acknowledgement() {
        let order = RefCell::new(Vec::new());
        let reply = vault_video_open_reply("vault-request".into(), || {
            order.borrow_mut().push("load");
            true
        }, || order.borrow_mut().push("clear-watch"));
        assert!(matches!(reply, Some(Outbound::VaultVideoOpened { request, accepted: true }) if request == "vault-request"));
        assert_eq!(*order.borrow(), ["load", "clear-watch"]);
    }

    #[test]
    fn malformed_request_never_loads_or_changes_watch() {
        let reply = vault_video_open_reply("not a request token".into(), || panic!("attempted load"), || panic!("cleared Watch"));
        assert!(reply.is_none());
    }
}

pub fn handle(
    message: Inbound,
    player: &RefCell<Option<Player>>,
    external: &External,
    send: &dyn Fn(UserEvent),
    paths: &Paths,
    updater: &Option<Updater>,
    downloads: &Downloads,
) {
    let emit = |message: Outbound| send(UserEvent::Emit(receive_script(&message)));
    let fail = |message: String| {
        log::warn!("{message}");
        emit(Outbound::Error { message });
    };
    let player = player.borrow();
    match message {
        #[cfg(windows)]
        Inbound::GithubProgressExport { request, .. } => emit(Outbound::GithubProgressExportResult { request, file: None, error: Some("unavailable") }),
        Inbound::OpenCommunity { request, .. } => emit(Outbound::OpenCommunityResult { request, opened: false }),
        Inbound::PlayerLoad {
            load,
            external: to_external,
        } => {
            if let Some(p) = player.as_ref() {
                p.stop_music_audio();
            }
            let local = |path: &str| downloads.is_local(path);
            let done = if to_external {
                Some(external.load(&load, &local))
            } else {
                player.as_ref().map(|p| p.load(&load, &local))
            };
            if let Some(Err(e)) = done {
                fail(format!("player-load: {e}"));
            }
        }
        Inbound::PlayerStop { external: true } => external.stop(),
        Inbound::PlayerStop { external: false } => {
            if let Some(p) = player.as_ref() {
                p.stop();
            }
        }
        Inbound::PlayerUnqueue { external: true } => external.unqueue(),
        Inbound::PlayerUnqueue { external: false } => {
            if let Some(p) = player.as_ref() {
                p.unqueue();
            }
        }
        Inbound::PlayerSet {
            change,
            external: to_external,
        } => {
            let done = if to_external {
                Some(external.change(&change))
            } else {
                player.as_ref().map(|p| p.change(&change))
            };
            if let Some(Err(e)) = done {
                fail(format!("player-set: {e}"));
            }
        }
        Inbound::PlayerSeek {
            position_ms,
            external: true,
        } => external.seek(position_ms),
        Inbound::PlayerSeek { position_ms, .. } => {
            if let Some(p) = player.as_ref() {
                p.seek(position_ms);
            }
        }
        Inbound::PlayerSubtitleAdd {
            url,
            title,
            language,
            replace,
            external: to_external,
        } => {
            let local = |path: &str| downloads.is_local(path);
            let done = if to_external {
                Some(external.add_subtitle_url(&url, &title, &language, replace, &local))
            } else {
                player
                    .as_ref()
                    .map(|p| p.add_subtitle_url(&url, &title, &language, replace, &local))
            };
            if let Some(Err(e)) = done {
                fail(format!("player-subtitle-add: {e}"));
            }
        }
        #[cfg(windows)]
        Inbound::SubtitleFontRequest { request, .. } => emit(Outbound::SubtitleFontResult {
            request, data: None, error: Some("font-unavailable".into()),
        }),
        #[cfg(windows)]
        Inbound::ReaderPocketRequest { request, .. } => emit(Outbound::ReaderPocketResult {
            request, data: None, error: Some("unsupported".into()),
        }),
        Inbound::PlayerStyle(mut style) => {
            style.fit = platform::fit_video(style.fit);
            if let Some(Err(e)) = player.as_ref().map(|p| p.style(&style)) {
                fail(format!("player-style: {e}"));
            }
        }
        Inbound::PlayerStatsOverlay {
            page,
            external: to_external,
        } => {
            let done = if to_external {
                Some(external.stats_overlay(page.as_deref()))
            } else {
                player.as_ref().map(|p| p.stats_overlay(page.as_deref()))
            };
            if let Some(Err(e)) = done {
                fail(format!("player-stats-overlay: {e}"));
            }
        }
        Inbound::PlayerSubtitleLines { track } => {
            if let Some(Err(e)) = player.as_ref().map(|p| p.subtitle_lines(track.as_deref())) {
                fail(format!("player-subtitle-lines: {e}"));
            }
        }
        Inbound::PlayerSubtitleIndex => match player.as_ref() {
            Some(p) => p.subtitle_index(),
            None => emit(Outbound::PlayerSubtitleIndex { tracks: None }),
        },
        Inbound::PlayerThumbnail {
            url,
            headers,
            position_ms,
            showing_ms,
        } => {
            let local = |path: &str| downloads.is_local(path);
            let done = player
                .as_ref()
                .map(|p| p.thumbnail(&url, &headers, position_ms, showing_ms, &local));
            if let Some(Err(e)) = done {
                fail(format!("player-thumbnail: {e}"));
            }
        }
        Inbound::PlayerSync { external: true } => external.sync(),
        Inbound::PlayerSync { external: false } => send(UserEvent::Sync),
        Inbound::PlayerKey { key } => {
            if let Some(Err(e)) = player.as_ref().map(|p| p.keypress(&key)) {
                fail(format!("player-key: {e}"));
            }
        }
        Inbound::PlayerSettings(settings) => {
            if let Some(p) = player.as_ref() {
                p.settings(&settings);
            }
        }
        Inbound::YoutubeResolve { request, id } => {
            if let Some(p) = player.as_ref() {
                p.resolve_youtube(request, id);
            }
        }
        Inbound::YoutubeMusicRequest {
            request,
            operation,
            value,
        } => {
            if let Some(p) = player.as_ref() {
                p.youtube_music_request(request, operation, value);
            } else {
                emit(Outbound::YoutubeMusicResult {
                    request,
                    data: None,
                    error: Some("Desktop music engine is unavailable.".into()),
                });
            }
        }
        Inbound::MusicBrainzAlbumLookup { request, .. } => emit(Outbound::MusicBrainzAlbumResult {
            request, data: None, error: Some("unavailable".into()),
        }),
        Inbound::MusicBrainzCatalogueLookup { request, .. } => emit(Outbound::MusicBrainzCatalogueResult {
            request, data: None, error: Some("unavailable".into()),
        }),
        Inbound::MusicBrainzCancel { .. } => {},
        Inbound::MediaPlannerRequest { request, .. } => emit(Outbound::MediaPlannerResult {
            request, data: None, error: Some("unavailable".into()),
        }),
        Inbound::DeezerMetadataLookup { request, lookup } => {
            if let Some(p) = player.as_ref() {
                p.deezer_metadata_lookup(request, lookup);
            } else {
                emit(Outbound::DeezerMetadataResult { request, data: None, error: Some("Desktop music engine is unavailable.".into()) });
            }
        }
        Inbound::SoundcloudSearch { request, query } => {
            if let Some(p) = player.as_ref() { p.search_soundcloud(request, query); }
            else { emit(Outbound::SoundcloudSearchResult { request, tracks: vec![], complete: true,
                error: Some("Desktop music engine is unavailable.".into()) }); }
        }
        Inbound::SoundcloudCancel { request } => {
            if let Some(p) = player.as_ref() { p.cancel_soundcloud_search(request); }
        }
        Inbound::TorboxRequest { request, .. } => emit(Outbound::TorboxResult { request, data: None, error: Some("unsupported".into()) }),
        Inbound::StremioRequest { request, .. } | Inbound::StremioConsumeGrant { request, .. } => emit(Outbound::StremioResult { request, data: None, error: Some("unsupported".into()) }),
        Inbound::TsugiUpdateDownload { request } | Inbound::TsugiUpdateInstall { request } => emit(Outbound::TsugiUpdateResult { request, data: None, error: Some("update-setup-unavailable".into()) }),
        Inbound::TsugiReleaseCheck { request } => emit(Outbound::TsugiReleaseResult { request, data: None, error: Some("Tsugi release discovery is unavailable in this session.".into()) }),
        Inbound::BackupRequest { request, .. } => emit(Outbound::BackupResult { request, data: None, error: Some("Managed backups are unavailable in this desktop session.".into()) }),
        Inbound::ReadRequest { request, .. } => {
            emit(Outbound::ReadResult {
                request,
                data: None,
                error: Some("Reading is unavailable in this desktop session.".into()),
            });
        }
        Inbound::MusicDlna { request, .. } => emit(Outbound::MusicDlnaResult {
            request, data: None, error: Some("unavailable".into()),
        }),
        Inbound::MusicNetwork { request, .. } => emit(Outbound::MusicNetworkResult {
            request, data: None, error: Some("Network music is unavailable in this session.".into()),
        }),
        Inbound::MusicBrowserMeter { .. } => {}, // The bundled Windows WebView shell handles this narrow query.
        Inbound::MusicAudioLoad {
            request,
            url,
            volume,
            replay_gain,
            output,
            fade_from,
            fade_epoch,
        } => {
            if let Some(p) = player.as_ref() {
                p.load_music_audio(request, url, volume, replay_gain, output, fade_from, fade_epoch);
            } else {
                emit(Outbound::MusicAudioState {
                    request,
                    status: "error".into(),
                    position: 0.0,
                    duration: 0.0,
                    error: Some("Native music engine is unavailable.".into()),
                });
            }
        }
        Inbound::MusicAudioOutputs { request } => {
            if let Some(p) = player.as_ref() {
                p.music_audio_outputs(request);
            } else {
                emit(Outbound::MusicAudioOutputs { request, devices: vec![], error: Some("Native music engine is unavailable.".into()) });
            }
        }
        Inbound::MusicAudioPrefetch { request, url, crossfade_seconds, fade_epoch, gapless_epoch } => {
            if let Some(p) = player.as_ref() {
                p.prefetch_music_audio(request, url, crossfade_seconds, fade_epoch, gapless_epoch);
            }
        }
        Inbound::MusicAudioControl {
            request,
            action,
            value,
        } => {
            if let Some(p) = player.as_ref() {
                p.control_music_audio(request, action, value);
            }
        }
        Inbound::AudioDevices => {
            if let Some(p) = player.as_ref() {
                p.audio_devices();
            }
        }
        Inbound::SubtitleFile {
            name,
            data,
            external: to_external,
        } => {
            let title: String = name.chars().take(200).collect();
            match save_subtitle(&paths.subtitles, &name, &data) {
                Ok(path) if to_external => external.add_subtitle(&path, &title),
                Ok(path) => {
                    if let Some(p) = player.as_ref() {
                        p.add_subtitle(&path, &title);
                    }
                }
                Err(e) => fail(format!("subtitle file {title}: {e}")),
            }
        }
        Inbound::ExternalPlayers => emit(external.players()),
        Inbound::ExternalChoose { player } => match external::Kind::parse(&player) {
            Some(kind) => send(UserEvent::ChoosePlayer(kind)),
            None => log::warn!("external-choose: unknown player {player}"),
        },
        Inbound::ExternalOpen { player, title } => match external::Kind::parse(&player) {
            Some(kind) => external.open(kind, title.as_deref()),
            None => log::warn!("external-open: unknown player {player}"),
        },
        Inbound::ExternalClose => external.close(),
        Inbound::Fullscreen { value } => send(UserEvent::Fullscreen(value)),
        Inbound::Pip { value } => send(UserEvent::Pip(value)),
        Inbound::MusicFloating { value } => send(UserEvent::MusicFloating(value)),
        Inbound::MusicFloatingState { snapshot } => {
            if snapshot.valid() { send(UserEvent::MusicFloatingState(snapshot)); }
        }
        Inbound::MusicTaskbarState { state } => {
            #[cfg(windows)]
            if state.as_ref().is_none_or(|value|value.valid()) { send(UserEvent::MusicTaskbarState(state)); }
            #[cfg(not(windows))]
            let _=state;
        }
        #[cfg(windows)]
        Inbound::GetMusicDesktopPreferences {} => send(UserEvent::MusicDesktopPreferences(None)),
        #[cfg(windows)]
        Inbound::SetMusicDesktopPreferences { preferences } =>
            send(UserEvent::MusicDesktopPreferences(Some(preferences))),
        Inbound::PlayerFrame { frame } => {
            if let Some(p) = player.as_ref() {
                let shown = frame.is_none_or(|frame| frame.subtitles);
                let _ = p
                    .mpv()
                    .set_property_async("sub-visibility", if shown { "yes" } else { "no" });
            }
            send(UserEvent::VideoFrame(frame));
        }
        Inbound::Minimize => send(UserEvent::Minimize),
        Inbound::WindowDrag => send(UserEvent::Drag),
        Inbound::WindowResize { edge } => match edge.as_str() {
            "n" => send(UserEvent::Resize(Edge::North)),
            "ne" => send(UserEvent::Resize(Edge::NorthEast)),
            "nw" => send(UserEvent::Resize(Edge::NorthWest)),
            _ => log::warn!("window-resize: unknown edge {edge}"),
        },
        Inbound::WindowMaximize => send(UserEvent::ToggleMaximize),
        Inbound::WatchHomeWindowFrames { active, overlap_replacement } => {
            #[cfg(windows)]
            send(UserEvent::WatchHomeWindowFrames { active, overlap_replacement });
            #[cfg(not(windows))]
            let _ = (active, overlap_replacement);
        }
        Inbound::PrepareWindowRestore { opportunistic, invalidate, reason } => {
            #[cfg(windows)]
            send(UserEvent::PrepareWindowRestore { opportunistic, invalidate, reason });
            #[cfg(not(windows))]
            let _ = (opportunistic, invalidate, reason);
        }
        Inbound::WindowState => send(UserEvent::WindowState),
        Inbound::WindowButtons { visible } => send(UserEvent::WindowButtons(visible)),
        Inbound::Close => send(UserEvent::Close),
        Inbound::AppInfo => {
            let (mpv, ffmpeg) = player.as_ref().map(Player::versions).unwrap_or_default();
            emit(Outbound::AppInfo {
                app: env!("CARGO_PKG_VERSION"),
                platform: platform::PLATFORM,
                mpv,
                ffmpeg,
                ac3_encoder: player.as_ref().is_some_and(Player::ac3_encoder),
                super_resolution: platform::super_resolution(),
            });
        }
        Inbound::VideoOutput { output } => {
            if let Some(output) = output {
                platform::choose_video_output(&output);
            }
            let (outputs, running, chosen) = platform::video_outputs();
            emit(Outbound::VideoOutput {
                outputs,
                running,
                chosen,
            });
        }
        Inbound::Restart => {
            if platform::relaunch() {
                send(UserEvent::Close);
            }
        }
        Inbound::OpenMpvConfig => platform::open_external(&paths.mpv.to_string_lossy()),
        Inbound::OpenLogs => platform::open_external(&paths.logs.to_string_lossy()),
        Inbound::Diagnostics { web, server } => {
            let (mpv, ffmpeg) = player.as_ref().map(Player::versions).unwrap_or_default();
            let text = format!(
                "TSUGI Kai {}\nweb=\"{}\" server=\"{}\"\nmpv=\"{}\" ffmpeg={}\nlog={}\n\n{}",
                about(),
                web.unwrap_or_default(),
                server.unwrap_or_default(),
                mpv.unwrap_or_default(),
                ffmpeg.unwrap_or_default(),
                paths.log_file.display(),
                logging::tail(&paths.log_file, 300)
            );
            emit(Outbound::Diagnostics { text });
        }
        Inbound::Licenses => emit(Outbound::Licenses(licenses::read(&licence_dirs()))),
        Inbound::UpdateCheck { channel } => match updater {
            Some(updater) => updater.send(Command::Check(channel)),
            None => emit(Outbound::UpdateState {
                state: "off",
                channel: None,
                version: None,
                error: None,
            }),
        },
        Inbound::UpdateApply => {
            if let Some(updater) = updater {
                updater.send(Command::Apply);
            }
        }
        Inbound::Presence { presence } => now_playing::browsing(presence),
        Inbound::NowPlaying { item } => now_playing::set_item(item),
        Inbound::DiscordCheck => discord::check(),
        Inbound::DiscordAccount { .. } => emit(Outbound::DiscordAccount { state: "unavailable", account: None, error: None }),
        Inbound::DiscordConfigure { config } => discord::configure(config),
        Inbound::LinksReady => send(UserEvent::LinksReady),
        Inbound::MusicOriginal { token, action } => {
            #[cfg(windows)]
            if token.len() == 32 && token.bytes().all(|byte| byte.is_ascii_hexdigit()) {
                send(UserEvent::MusicOriginal(token, action));
            }
            #[cfg(not(windows))]
            let _ = (token, action);
        }
        Inbound::DownloadAdd { jobs } => downloads.send(downloads::Command::Add(jobs)),
        Inbound::DownloadControl { id, action } => match action.as_str() {
            "pause" => downloads.send(downloads::Command::Pause(id)),
            "resume" => downloads.send(downloads::Command::Resume(id)),
            "retry" => downloads.send(downloads::Command::Retry(id)),
            _ => log::warn!("download-control: unknown action {action}"),
        },
        Inbound::VaultRetry { request, id, review } => {
            downloads.send(downloads::Command::VaultRetry { request, id, review })
        }
        Inbound::VaultPrioritize { request, id } => {
            downloads.send(downloads::Command::VaultPrioritize { request, id })
        }
        Inbound::VaultVideoOpen { request, .. } => {
            // Unsupported shells acknowledge the request without changing the player.
            if let Some(reply) = vault_video_open_reply(request, || false, || {}) {
                emit(reply);
            }
        }
        Inbound::DownloadRemove { id, files } => {
            downloads.send(downloads::Command::Remove { id, files })
        }
        Inbound::DownloadList => downloads.send(downloads::Command::List),
        Inbound::DownloadFolder => send(UserEvent::ChooseDownloadFolder),
        Inbound::DownloadOpen { id } => {
            let folder = id
                .and_then(|id| downloads.job_folder(&id))
                .unwrap_or_else(|| downloads.folder());
            let _ = std::fs::create_dir_all(&folder);
            platform::open_external(&folder.to_string_lossy());
        }
        Inbound::DownloadConfig { concurrent } => {
            downloads.send(downloads::Command::SetConcurrent(concurrent))
        }
        Inbound::VaultRate { mib } => downloads.send(downloads::Command::SetVaultRate(mib)),
        Inbound::WebError { message } => log::error!(target: "web", "{}", page_text(&message)),
        Inbound::Log { level, message } => {
            log::log!(target: "web", log::Level::from(level), "{}", page_text(&message))
        }
    }
}

fn page_text(message: &str) -> String {
    message.chars().take(MAX_PAGE_TEXT).collect()
}
