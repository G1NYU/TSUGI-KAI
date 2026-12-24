mod pip;
#[cfg(windows)]
mod floating_music;
#[cfg(windows)]
mod reader_source_webview;
#[cfg(windows)]
mod community_window;
#[cfg(windows)]
mod taskbar_music;
#[cfg(windows)]
mod tray_menu;
#[cfg(windows)]
mod tray_menu_model;
#[cfg(windows)]
mod browser_meter;
#[cfg(windows)]
mod desktop_music;
#[cfg(windows)]
mod webview_window;
#[cfg(windows)]
mod window_frame_guard;

use std::borrow::Cow;
use std::cell::RefCell;
use std::rc::Rc;
#[cfg(windows)]
use std::sync::{Arc, Mutex};
use std::time::Instant;

use aiostreams_desktop_core::bridge::{self, Outbound, origin};
use aiostreams_desktop_core::discord;
use tao::dpi::{LogicalSize, PhysicalPosition, PhysicalSize};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopWindowTarget};
use tao::monitor::MonitorHandle;
#[cfg(target_os = "macos")]
use tao::platform::macos::WindowBuilderExtMacOS;
#[cfg(windows)]
use tao::platform::windows::{WindowBuilderExtWindows, WindowExtWindows};
use tao::window::{Fullscreen, ResizeDirection, Window, WindowBuilder};
#[cfg(windows)]
use wry::WebViewBuilderExtWindows;
use wry::http::{Request, Response};
use wry::{NewWindowResponse, PageLoadEvent, Rect, WebContext, WebViewBuilder};

use self::pip::Pip;
use crate::links::Inbox;
use crate::media;
use crate::placement::{self, MIN_SIZE, Placement, SETTLE};
use crate::updates::Updater;
use crate::{
    App, Edge, UserEvent, allowed_navigation, handle, platform, receive_script, serve,
    start_downloads, start_external, start_player,
};
use aiostreams_desktop_core::downloads::Command as DownloadCommand;

#[cfg(target_os = "macos")]
const CLOSE_WAIT: std::time::Duration = std::time::Duration::from_secs(3);

pub fn webview_version() -> String {
    wry::webview_version().unwrap_or_else(|_| "missing".into())
}

fn page_bounds(size: PhysicalSize<u32>) -> Rect {
    Rect {
        position: PhysicalPosition::new(0, 0).into(),
        size: size.into(),
    }
}

#[cfg(windows)]
fn sync_window(
    layout: &mut webview_window::WindowWebview,
    window: &Window,
    webview: &wry::WebView,
    video: &platform::VideoSurface,
) -> Option<()> {
    let size = layout.sync(window, webview)?;
    video.resize(size.width, size.height);
    Some(())
}

fn report_window_state(window: &Window, fullscreen: &mut bool, maximized: &mut bool, emit: impl Fn(Outbound)) {
    let now = window.fullscreen().is_some();
    if now != *fullscreen {
        *fullscreen = now;
        emit(Outbound::Fullscreen { value: now });
    }
    let now = window.is_maximized();
    if now != *maximized {
        *maximized = now;
        emit(Outbound::WindowState { maximized: now });
    }
}

fn settle_window(save_at: &mut Option<Instant>, flow: &mut ControlFlow) {
    let at = Instant::now() + SETTLE;
    *save_at = Some(at);
    *flow = ControlFlow::WaitUntil(at);
}

/// tao keeps a maximized frameless window's content off the taskbar even in
/// fullscreen, so the window leaves maximized first and goes back after.
fn set_fullscreen(window: &Window, value: Option<bool>, remaximize: &mut bool) {
    let on = value.unwrap_or(window.fullscreen().is_none());
    if on == window.fullscreen().is_some() {
        return;
    }
    if on {
        *remaximize = window.is_maximized();
        if *remaximize {
            window.set_maximized(false);
        }
        window.set_fullscreen(Some(Fullscreen::Borderless(None)));
    } else {
        window.set_fullscreen(None);
        if std::mem::take(remaximize) {
            window.set_maximized(true);
        }
    }
}

/// Whether the top middle of a window `width` logical pixels wide at `(x, y)` is on a screen.
fn on_screen(
    mut monitors: impl Iterator<Item = MonitorHandle>,
    (x, y): (i32, i32),
    width: u32,
) -> bool {
    monitors.any(|m| {
        let (origin, size) = (m.position(), m.size());
        let middle = x + (width as f64 * m.scale_factor() / 2.0) as i32;
        (origin.x..origin.x + size.width as i32).contains(&middle)
            && (origin.y..origin.y + size.height as i32).contains(&(y + 16))
    })
}

fn start_position(
    target: &EventLoopWindowTarget<UserEvent>,
    saved: &Placement,
) -> Option<PhysicalPosition<i32>> {
    if let Some(at) = saved.position
        && on_screen(target.available_monitors(), at, saved.width)
    {
        return Some(PhysicalPosition::new(at.0, at.1));
    }
    let m = target.primary_monitor()?;
    let (origin, size, scale) = (m.position(), m.size(), m.scale_factor());
    let width = (saved.width as f64 * scale) as i32;
    let height = (saved.height as f64 * scale) as i32;
    Some(PhysicalPosition::new(
        origin.x + ((size.width as i32 - width) / 2).max(0),
        origin.y + ((size.height as i32 - height) / 2).max(0),
    ))
}

/// Read once the window settles, since a maximize reports its new bounds before its new state.
fn record(window: &Window, placement: &mut Placement) {
    if window.fullscreen().is_some() || window.is_minimized() {
        return;
    }
    placement.maximized = window.is_maximized();
    if !placement.maximized {
        let size = window.inner_size().to_logical::<f64>(window.scale_factor());
        placement.width = size.width.round() as u32;
        placement.height = size.height.round() as u32;
        if let Ok(p) = window.outer_position() {
            placement.position = Some((p.x, p.y));
        }
    }
}

fn direction(edge: Edge) -> ResizeDirection {
    match edge {
        Edge::North => ResizeDirection::North,
        Edge::NorthEast => ResizeDirection::NorthEast,
        Edge::NorthWest => ResizeDirection::NorthWest,
    }
}

pub fn run(app: App) {
    let App {
        args,
        web,
        start_url,
        app_origin,
        data_dir,
        paths,
        bridge,
    } = app;
    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let inbox = Rc::new(RefCell::new(Inbox::default()));
    if let Some(link) = args.link.clone() {
        inbox.borrow_mut().receive(link);
    }
    #[cfg(windows)]
    let music_inbox = Arc::new(Mutex::new(crate::music_launch::Inbox::default()));
    #[cfg(windows)]
    platform::listen_links(&data_dir, {
        let proxy = proxy.clone();
        move |launch| {
            let _ = proxy.send_event(UserEvent::WindowsLaunch(launch));
        }
    });
    #[cfg(target_os = "macos")]
    platform::load_video_output(&data_dir);
    #[cfg(target_os = "macos")]
    let _menu = platform::install_menu({
        let proxy = proxy.clone();
        move || {
            let _ = proxy.send_event(UserEvent::Close);
        }
    });
    let mut placement = placement::load(&data_dir);
    let builder = WindowBuilder::new()
        .with_title("Tsugi Kai")
        .with_window_icon(platform::window_icon())
        .with_inner_size(LogicalSize::new(placement.width, placement.height))
        .with_min_inner_size(LogicalSize::new(MIN_SIZE.0, MIN_SIZE.1))
        .with_maximized(placement.maximized);
    let builder = match start_position(&event_loop, &placement) {
        Some(position) => builder.with_position(position),
        None => builder,
    };
    // macOS keeps its own window buttons, drawn over the page.
    #[cfg(target_os = "macos")]
    let builder = builder
        .with_titlebar_transparent(true)
        .with_title_hidden(true)
        .with_fullsize_content_view(true);
    // tao shows a visible window at its restored size before maximizing it.
    #[cfg(windows)]
    let builder = builder
        .with_visible(false)
        .with_decorations(false)
        .with_undecorated_shadow(true)
        .with_window_classname(platform::WINDOW_CLASS)
        .with_taskbar_icon(platform::window_icon());
    let window = builder
        .build(&event_loop)
        .unwrap_or_else(|e| platform::fatal(&format!("could not open a window: {e}")));
    let size = window.inner_size();
    #[cfg(target_os = "macos")]
    let _fullscreen_left = platform::on_fullscreen_left(&window, {
        let proxy = proxy.clone();
        move || {
            let _ = proxy.send_event(UserEvent::FullscreenLeft);
        }
    });

    let video = platform::VideoSurface::new(&window).unwrap_or_else(|e| platform::fatal(&e));
    let started = start_player(&video, &paths, {
        let proxy = proxy.clone();
        move |message: Outbound| {
            let _ = proxy.send_event(UserEvent::Emit(receive_script(&message)));
        }
    });
    video.attach(started.mpv());
    video.on_input({
        let proxy = proxy.clone();
        move |message: Outbound| {
            let _ = proxy.send_event(UserEvent::Emit(receive_script(&message)));
        }
    });
    let player = Rc::new(RefCell::new(Some(started)));
    let external = Rc::new(start_external(&paths, {
        let proxy = proxy.clone();
        move |message: Outbound| {
            let _ = proxy.send_event(UserEvent::Emit(receive_script(&message)));
        }
    }));
    let updater = Rc::new(Updater::start({
        let proxy = proxy.clone();
        move |message: Outbound| {
            let _ = proxy.send_event(UserEvent::Emit(receive_script(&message)));
        }
    }));
    let downloads = Rc::new(start_downloads(&paths, {
        let proxy = proxy.clone();
        move |message: Outbound| {
            let _ = proxy.send_event(UserEvent::Emit(receive_script(&message)));
        }
    }));
    let keys = {
        let proxy = proxy.clone();
        move |key| {
            let _ = proxy.send_event(UserEvent::Emit(receive_script(&Outbound::MediaKey { key })));
        }
    };
    #[cfg(windows)]
    media::start(window.hwnd(), keys);
    #[cfg(target_os = "macos")]
    media::start(keys);
    discord::start({
        let proxy = proxy.clone();
        move |message: Outbound| {
            let _ = proxy.send_event(UserEvent::Emit(receive_script(&message)));
        }
    });

    #[cfg(windows)]
    let reading = crate::reading::bundled_runtime_path(&args, web.as_deref()).map(|runtime| {
        let emit_proxy = proxy.clone();
        let source_proxy = proxy.clone();
        std::sync::Arc::new(crate::reading::Worker::new(runtime, data_dir.join("reading"), window.hwnd() as isize,
            downloads.as_ref().clone(),
            move |message| { let _ = emit_proxy.send_event(UserEvent::Emit(receive_script(&message))); },
            move |request, viewer| source_proxy.send_event(UserEvent::ReadSourceWebview { request, viewer }).is_ok(),
        ))
    });
    #[cfg(windows)]
    let backup_root = crate::reading::bundled_directory(&args, web.as_deref()).map(|_| data_dir.clone());
    #[cfg(windows)]
    let mut desktop_music = desktop_music::DesktopMusic::open(data_dir.join("music-desktop.json"));
    #[cfg(windows)]
    let music_open_allowed = backup_root.is_some();
    #[cfg(windows)]
    if music_open_allowed
        && let Some(file) = args.music_file.as_deref()
        && let Ok(mut inbox) = music_inbox.lock()
    {
        inbox.receive(file);
    }

    #[cfg(windows)]
    let pocket = backup_root.as_deref().map(aiostreams_desktop_core::reader_pocket::Desk::new);
    #[cfg(windows)]
    let backup_busy = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    #[cfg(windows)]
    let github_export_busy = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    #[cfg(windows)]
    let release_root = if backup_root.is_some() && cfg!(target_arch = "x86_64") { crate::tsugi_package_root() } else { None };
    #[cfg(windows)]
    let release_busy = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    #[cfg(windows)]
    let tsugi_update = release_root.as_ref().and_then(|_| crate::installed_root())
        .map(|root| crate::tsugi_update::State::new(root, &data_dir));
    #[cfg(windows)]
    let tsugi_installing = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));

    #[cfg(windows)]
    let discord_account = backup_root.as_ref().map(|root| Rc::new(aiostreams_desktop_core::discord_account::Worker::start(
        root.clone(), crate::platform::open_external, {
            let proxy = proxy.clone();
            move |message| { let _ = proxy.send_event(UserEvent::Emit(receive_script(&message))); }
        },
    )));
    // The same exact bundled Windows origin gate as managed backups.
    #[cfg(windows)]
    let stremio = backup_root.as_ref().map(|root| Rc::new(aiostreams_desktop_core::stremio::registry::Worker::start(root.clone(), crate::platform::open_external_checked, {
        let proxy = proxy.clone();
        move |message| { let _ = proxy.send_event(UserEvent::Emit(receive_script(&message))); }
    })));
    let torbox = Rc::new(aiostreams_desktop_core::torbox::Worker::start({
        let proxy = proxy.clone();
        move |message| { let _ = proxy.send_event(UserEvent::Emit(receive_script(&message))); }
    }));
    // Native artwork responses are bounded and asynchronous. The renderer only
    // receives random, expiring handles, never addon credentials or remote URLs.
    #[cfg(windows)]
    let art_queue = stremio.as_ref().map(|_| {
        type Job=(String,wry::RequestAsyncResponder);
        let (tx,rx)=std::sync::mpsc::sync_channel::<Job>(256);
        let shared=std::sync::Arc::new(std::sync::Mutex::new(rx));
        for _ in 0..6 {
            let shared=shared.clone();
            std::thread::spawn(move||loop{
                let job=match shared.lock(){Ok(rx)=>rx.recv(),Err(_)=>return};
                let Ok((token,responder))=job else{return;};
                let image=aiostreams_desktop_core::stremio::artwork::load(&token);
                respond_addon_art(responder,image);
            });
        }
        tx
    });
    let ebook_web = web.clone();
    #[cfg(windows)]
    let floating_web = web.clone().filter(|_| backup_root.is_some());
    let mut context = WebContext::new(Some(data_dir.join(platform::WEB_DATA_DIR)));
    let builder = WebViewBuilder::new_with_web_context(&mut context)
        .with_bounds(page_bounds(size))
        .with_transparent(true)
        .with_devtools(args.devtools)
        .with_initialization_script(bridge)
        .with_custom_protocol("aiostreams".into(), {
            let vault_downloads = downloads.as_ref().clone();
            #[cfg(windows)]
            let (reading, music_inbox) = (reading.clone(), Arc::clone(&music_inbox));
            move |_, req: Request<Vec<u8>>| {
            #[cfg(windows)]
            if let Some(token) = req.uri().path().strip_prefix("/__tsugi_music/open/") {
                if music_open_allowed && req.method() == wry::http::Method::GET && req.uri().query().is_none()
                    && req.headers().get("X-Tsugi-Music-Open").and_then(|v| v.to_str().ok()) == Some("1")
                    && token.len() == 32 && token.bytes().all(|byte| byte.is_ascii_hexdigit()) {
                    let grant = music_inbox.lock().ok().and_then(|mut inbox| inbox.take(token));
                    if let Some(((mime, body), original)) = grant.and_then(|(mime, file, original)|
                        crate::music_launch::read_grant(mime, file).map(|audio| (audio, original))) {
                        let mut response = Response::builder()
                            .status(200)
                            .header("Content-Type", mime)
                            .header("Content-Disposition", "attachment")
                            .header("Cache-Control", "no-store")
                            .header("X-Content-Type-Options", "nosniff")
                            .header("Content-Security-Policy", "default-src 'none'; sandbox");
                        if let Some(drag) = original.and_then(|file| music_inbox.lock().ok()?.remember_original(file)) {
                            response = response.header("X-Tsugi-Music-Original", drag);
                        }
                        return response.body(Cow::Owned(body)).unwrap();
                    }
                }
                return Response::builder().status(404).body(Cow::Owned(Vec::new())).unwrap();
            }
            #[cfg(windows)]
            if req.uri().path().starts_with("/__tsugi_read/page/") {
                if let Some((mime, body)) = reading.as_ref().and_then(|worker| worker.image(req.uri().path())) {
                    return Response::builder()
                        .status(200)
                        .header("Content-Type", mime)
                        .header("Cache-Control", "no-store")
                        .header("X-Content-Type-Options", "nosniff")
                        .body(Cow::Owned(body)).unwrap();
                }
                return Response::builder().status(404).body(Cow::Owned(Vec::new())).unwrap();
            }
            if let Some(id) = req.uri().path().strip_prefix("/__tsugi_vault/file/") {
                // Require a same-origin fetch with an explicit header.
                if req.method() == wry::http::Method::GET &&
                    req.headers().get("X-Tsugi-Vault-Import").and_then(|v| v.to_str().ok()) == Some("1") {
                    if let Some((mime, body)) = vault_downloads.vault_file(id) {
                        return Response::builder().status(200)
                            .header("Content-Type", mime)
                            .header("Content-Disposition", "attachment")
                            .header("Cache-Control", "no-store")
                            .header("X-Content-Type-Options", "nosniff")
                            .header("Content-Security-Policy", "default-src 'none'; sandbox")
                            .body(Cow::Owned(body)).unwrap();
                    }
                }
                return Response::builder().status(404).body(Cow::Owned(Vec::new())).unwrap();
            }
            // Ebook assets are never served from the privileged application origin.
            if req.uri().path().starts_with("/tsugi-books/") {
                return Response::builder().status(404).body(Cow::Owned(Vec::new())).unwrap();
            }
            let served = serve(web.as_deref(), req.uri().path());
            Response::builder()
                .status(served.status)
                .header("Content-Type", served.content_type)
                .body(Cow::Owned(served.body))
                .unwrap()
            }
        })
        .with_custom_protocol("tsugi-books".into(), move |_, req: Request<Vec<u8>>| {
            let path = req.uri().path();
            let safe = path.strip_prefix("/tsugi-books/").is_some_and(|relative| {
                !relative.is_empty() && !relative.contains(['%', '\\', ':']) &&
                    relative.split('/').all(|part| !part.is_empty() && part != "." && part != "..") &&
                    std::path::Path::new(relative).extension().is_some()
            });
            if req.method() != wry::http::Method::GET || !safe {
                return Response::builder().status(404).body(Cow::Owned(Vec::new())).unwrap();
            }
            let served = serve(ebook_web.as_deref(), path);
            Response::builder()
                .status(served.status)
                .header("Content-Type", served.content_type)
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "no-store")
                .header("Content-Security-Policy", "default-src 'none'; script-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' blob:; img-src 'self' blob: data:; font-src 'self' blob: data:; frame-src blob: about:; connect-src 'self' blob:; media-src blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors http://aiostreams.localhost")
                .body(Cow::Owned(served.body)).unwrap()
        })
        .with_asynchronous_custom_protocol("tsugi-addon-art".into(),move|_,req:Request<Vec<u8>>,responder|{
            #[cfg(windows)]
            if req.method()==wry::http::Method::GET && req.uri().query().is_none(){
                if let (Some(queue),Some(token))=(&art_queue,req.uri().path().strip_prefix("/poster/")){
                    if aiostreams_desktop_core::stremio::artwork::valid_request(token){
                        match queue.try_send((token.to_owned(),responder)){
                            Ok(())=>return,
                            Err(std::sync::mpsc::TrySendError::Full((_,r))|std::sync::mpsc::TrySendError::Disconnected((_,r)))=>{respond_addon_art(r,None);return;}
                        }
                    }
                }
            }
            #[cfg(not(windows))]
            let _=req;
            respond_addon_art(responder,None);
        })
        .with_ipc_handler({
            let (player, proxy, app_origin) = (player.clone(), proxy.clone(), app_origin.clone());
            let (external, paths, updater) = (external.clone(), paths.clone(), updater.clone());
            let downloads = downloads.clone();
            let torbox = torbox.clone();
            #[cfg(windows)]
            let stremio = stremio.clone();
            #[cfg(windows)]
            let discord_account = discord_account.clone();
            #[cfg(windows)]
            let imported_font = RefCell::new(None::<(String, String, String)>);
            #[cfg(windows)]
            let reading = reading.clone();
            #[cfg(windows)]
            let pocket = pocket.clone();
            #[cfg(windows)]
            let (backup_root, backup_busy) = (backup_root.clone(), backup_busy.clone());
            #[cfg(windows)]
            let musicbrainz_lookup = RefCell::new(aiostreams_desktop_core::musicbrainz::ViewRequest::default());
            #[cfg(windows)]
            let github_export_busy = github_export_busy.clone();
            #[cfg(windows)]
            let media_planner_busy = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
            #[cfg(windows)]
            let (release_root, release_busy) = (release_root.clone(), release_busy.clone());
            #[cfg(windows)]
            let (tsugi_update, tsugi_installing) = (tsugi_update.clone(), tsugi_installing.clone());

            move |req: Request<String>| {
                let from = origin(&req.uri().to_string()).unwrap_or_default();
                if from != app_origin {
                    return log::warn!("ignored a message from {from}");
                }
                let send = |event: UserEvent| {
                    let _ = proxy.send_event(event);
                };
                if let Some(message) = bridge::parse(req.body()) {
                    // Once the user commits to an install, keep the app quiet
                    // while its owned workers checkpoint or refuse the handoff.
                    #[cfg(windows)]
                    if tsugi_installing.load(std::sync::atomic::Ordering::Acquire) {
                        if let bridge::Inbound::TsugiUpdateInstall { request } | bridge::Inbound::TsugiUpdateDownload { request } = message {
                            if crate::tsugi_update::valid_request(&request) {
                                send(UserEvent::Emit(receive_script(&crate::tsugi_update::result(request, Err("update-busy")))));
                            }
                        }
                        return;
                    }
                    let message = match message {
                        bridge::Inbound::TorboxRequest { request, operation, value } => {
                            if !torbox.request(request.clone(), operation, value) {
                                let _ = proxy.send_event(UserEvent::Emit(receive_script(&Outbound::TorboxResult {
                                    request, data: None, error: Some("busy".into()),
                                })));
                            }
                            return;
                        }
                        other => other,
                    };
                    #[cfg(windows)]
                    let message = match message {
                        bridge::Inbound::DiscordAccount { action } => {
                            let emit = |message| { let _ = proxy.send_event(UserEvent::Emit(receive_script(&message))); };
                            if let Some(worker) = &discord_account { worker.request(action, emit); }
                            else { emit(Outbound::DiscordAccount { state: "unavailable", account: None, error: None }); }
                            return;
                        }
                        message @ (bridge::Inbound::PlayerLoad { .. } | bridge::Inbound::PlayerStop { .. }) => {
                            if let Some(worker)=&stremio{worker.invalidate_grant();}
                            message
                        }
                        bridge::Inbound::VaultVideoOpen { request, id, start_ms } => {
                            let reply = crate::vault_video_open_reply(request, || {
                                crate::try_open_vault_video(player.borrow().as_ref(), &downloads, &id, start_ms)
                            }, || {
                                if let Some(worker) = &stremio { worker.invalidate_grant(); }
                            });
                            if let Some(reply) = reply { send(UserEvent::Emit(receive_script(&reply))); }
                            return;
                        }
                        bridge::Inbound::StremioConsumeGrant { request, .. } => {
                            if request.is_empty()||request.len()>128||!request.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'){return;}
                            send(UserEvent::Emit(receive_script(&Outbound::StremioResult{request,data:None,error:Some("unsupported".into())})));
                            return;
                        }
                        bridge::Inbound::StremioRequest { request, action } => {
                            if request.is_empty()||request.len()>128||!request.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'){return;}
                            if !aiostreams_desktop_core::stremio::registry::kai_action_allowed(&action) {
                                send(UserEvent::Emit(receive_script(&Outbound::StremioResult{request,data:None,error:Some("unsupported".into())})));
                                return;
                            }
                            let error = match &stremio {
                                Some(worker) => {
                                    if worker.request(request.clone(), action) { return; }
                                    "busy"
                                },
                                None => "unsupported",
                            };
                            send(UserEvent::Emit(receive_script(&Outbound::StremioResult { request, data:None,error:Some(error.into()) })));
                            return;
                        }
                        bridge::Inbound::ReaderPocketRequest { request, action } => {
                            if !aiostreams_desktop_core::reader_pocket::valid_id(&request) { return; }
                            let response_id = request.clone();
                            let worker = proxy.clone();
                            let reply = move |result: Result<serde_json::Value, &'static str>| {
                                let (data, error) = match result {
                                    Ok(value) => (Some(value), None),
                                    Err(error) => (None, Some(error.to_owned())),
                                };
                                let _ = worker.send_event(UserEvent::Emit(receive_script(&Outbound::ReaderPocketResult { request: response_id, data, error })));
                            };
                            let result = pocket.as_ref().ok_or("unsupported").and_then(|desk| desk.request(&request, action, reply));
                            if let Err(error) = result {
                                send(UserEvent::Emit(receive_script(&Outbound::ReaderPocketResult { request, data: None, error: Some(error.into()) })));
                            }
                            return;
                        }
                        bridge::Inbound::SubtitleFontRequest { request, action } => {
                            if request.is_empty() || request.len() > 128 || !request.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') { return; }
                            let result = backup_root.as_ref().ok_or("font-unavailable").and_then(|root| {
                                // Restore the original font directory before deleting an active file.
                                if let aiostreams_desktop_core::subtitle_fonts::Action::Remove { id } = &action {
                                    let mut imported = imported_font.borrow_mut();
                                    if let Some((_, _, previous)) = imported.as_ref().filter(|(active, _, _)| active == id) {
                                        let owner = player.borrow();
                                        let Some(p) = owner.as_ref() else { return Err("font-unavailable"); };
                                        p.mpv().set_property("sub-fonts-dir", previous).map_err(|_| "font-unavailable")?;
                                        *imported = None;
                                    }
                                }
                                aiostreams_desktop_core::subtitle_fonts::execute(root, action)
                            });
                            let (data, error) = match result {
                                Ok(value) => (Some(value), None),
                                Err(error) => (None, Some(error.to_owned())),
                            };
                            send(UserEvent::Emit(receive_script(&Outbound::SubtitleFontResult { request, data, error })));
                            return;
                        }
                        bridge::Inbound::PlayerStyle(mut style) => {
                            let mut imported = imported_font.borrow_mut();
                            let selection = style.subtitles.font_file_id.as_deref().zip(style.subtitles.font_name.as_deref());
                            if let Some(p) = player.borrow().as_ref() {
                                let mpv = p.mpv();
                                let unchanged = matches!((selection, imported.as_ref()), (Some((id, family)), Some((active, known, _))) if id == active && family == known);
                                if !unchanged {
                                    let selected = selection.and_then(|(id, family)| {
                                        let base = backup_root.as_ref()?;
                                        let dir = aiostreams_desktop_core::subtitle_fonts::selected_directory(base, id, family).ok()?;
                                        let previous = imported.as_ref().map(|(_, _, old)| old.clone()).or_else(|| {
                                            mpv.get_property("sub-fonts-dir", aiostreams_desktop_core::mpv::Kind::String)
                                                .and_then(|v| v.as_str().map(str::to_owned))
                                        }).unwrap_or_default();
                                        mpv.set_property("sub-fonts-dir", dir.to_str()?).ok()?;
                                        Some((id.to_owned(), family.to_owned(), previous))
                                    });
                                    if let Some(selected) = selected {
                                        *imported = Some(selected);
                                    } else {
                                        if let Some((_, _, previous)) = imported.as_ref()
                                            && mpv.set_property("sub-fonts-dir", previous).is_ok()
                                        {
                                            *imported = None;
                                        }
                                        if selection.is_some() {
                                            style.subtitles.font_name = None;
                                        }
                                    }
                                }
                            }
                            bridge::Inbound::PlayerStyle(style)
                        }
                        #[cfg(windows)]
                        bridge::Inbound::TsugiUpdateDownload { request } => {
                            if !crate::tsugi_update::valid_request(&request) { return; }
                            if let Some(update) = &tsugi_update {
                                update.download(request, proxy.clone());
                            } else {
                                send(UserEvent::Emit(receive_script(&crate::tsugi_update::result(request, Err("update-setup-unavailable")))));
                            }
                            return;
                        }
                        #[cfg(windows)]
                        bridge::Inbound::TsugiUpdateInstall { request } => {
                            if crate::tsugi_update::valid_request(&request) {
                                send(UserEvent::TsugiInstallRequested(request));
                            }
                            return;
                        }
                        bridge::Inbound::TsugiReleaseCheck { request } => {
                            use std::sync::atomic::Ordering;
                            if request.is_empty() || request.len() > 128 || !request.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') { return; }
                            let Some(root) = release_root.clone() else {
                                send(UserEvent::Emit(receive_script(&Outbound::TsugiReleaseResult { request, data: None, error: Some("Tsugi release discovery is unavailable in this session.".into()) })));
                                return;
                            };
                            if release_busy.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_err() {
                                send(UserEvent::Emit(receive_script(&Outbound::TsugiReleaseResult { request, data: None, error: Some("Release check already running.".into()) })));
                                return;
                            }
                            let busy = release_busy.clone();
                            let worker_proxy = proxy.clone();
                            let worker_request = request.clone();
                            let started = std::thread::Builder::new().name("tsugi-release-check".into()).spawn(move || {
                                let result = aiostreams_desktop_core::release_check::check(&root);
                                let message = match result {
                                    Ok(data) => Outbound::TsugiReleaseResult { request: worker_request, data: Some(data), error: None },
                                    Err(error) => Outbound::TsugiReleaseResult { request: worker_request, data: None, error: Some(error.into()) },
                                };
                                busy.store(false, Ordering::Release);
                                let _ = worker_proxy.send_event(UserEvent::Emit(receive_script(&message)));
                            });
                            if started.is_err() {
                                release_busy.store(false, Ordering::Release);
                                send(UserEvent::Emit(receive_script(&Outbound::TsugiReleaseResult { request, data: None, error: Some("Could not start release check.".into()) })));
                            }
                            return;
                        }
                        bridge::Inbound::BackupRequest { request, action } => {
                            use std::sync::atomic::Ordering;
                            if request.is_empty() || request.len() > 128 || !request.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') { return; }
                            let Some(root) = backup_root.clone() else {
                                send(UserEvent::Emit(receive_script(&Outbound::BackupResult { request, data: None, error: Some("Managed backups are unavailable in this desktop session.".into()) })));
                                return;
                            };
                            if backup_busy.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_err() {
                                send(UserEvent::Emit(receive_script(&Outbound::BackupResult { request, data: None, error: Some("Another managed backup operation is running.".into()) })));
                                return;
                            }
                            let busy = backup_busy.clone();
                            let worker_proxy = proxy.clone();
                            let worker_request = request.clone();
                            let started = std::thread::Builder::new().name("tsugi-backup".into()).spawn(move || {
                                let result = aiostreams_desktop_core::backup_store::execute(&root, action);
                                let message = match result {
                                    Ok(data) => Outbound::BackupResult { request: worker_request, data: Some(data), error: None },
                                    Err(error) => Outbound::BackupResult { request: worker_request, data: None, error: Some(error.into()) },
                                };
                                busy.store(false, Ordering::Release);
                                let _ = worker_proxy.send_event(UserEvent::Emit(receive_script(&message)));
                            });
                            if started.is_err() {
                                backup_busy.store(false, Ordering::Release);
                                send(UserEvent::Emit(receive_script(&Outbound::BackupResult { request, data: None, error: Some("Could not start managed backup operation.".into()) })));
                            }
                            return;
                        }
                        other => other,
                    };
                    #[cfg(windows)]
                    let message = match message {
                        bridge::Inbound::GithubProgressExport { request, export } => {
                            use std::sync::atomic::Ordering;
                            if !aiostreams_desktop_core::community::request_id(&request) { return; }
                            let refuse = || send(UserEvent::Emit(receive_script(&Outbound::GithubProgressExportResult {
                                request: request.clone(), file: None, error: Some("unavailable"),
                            })));
                            if backup_root.is_none() || reading.is_none()
                                || github_export_busy.swap(true, Ordering::AcqRel) {
                                refuse();
                                return;
                            }
                            let (busy, worker_proxy, request_id) = (github_export_busy.clone(), proxy.clone(), request.clone());
                            if std::thread::Builder::new().name("tsugi-github-progress".into()).spawn(move || {
                                let (file, error) = match export.run(&request_id) {
                                    Ok(file) => (Some(file), None),
                                    Err(error) => (None, Some(error)),
                                };
                                busy.store(false, Ordering::Release);
                                let _ = worker_proxy.send_event(UserEvent::Emit(receive_script(&Outbound::GithubProgressExportResult {
                                    request: request_id, file, error,
                                })));
                            }).is_err() {
                                github_export_busy.store(false, Ordering::Release);
                                refuse();
                            }
                            return;
                        }
                        bridge::Inbound::OpenCommunity { request, key, context } => {
                            if !aiostreams_desktop_core::community::request_id(&request) { return; }
                            let html = if backup_root.is_some() && key.len() <= 200 {
                                aiostreams_desktop_core::community::Community::configured().and_then(|config| config.page(&key, context.as_deref()))
                            } else { None };
                            if let Some(html) = html {
                                send(UserEvent::OpenCommunity { request, key, html });
                            } else {
                                send(UserEvent::Emit(receive_script(&Outbound::OpenCommunityResult { request, opened: false })));
                            }
                            return;
                        }
                        bridge::Inbound::MediaPlannerRequest { request, query } => {
                            use std::sync::atomic::Ordering;
                            if !aiostreams_desktop_core::media_planner::valid_request(&request) { return; }
                            let refuse = || send(UserEvent::Emit(receive_script(&Outbound::MediaPlannerResult {
                                request: request.clone(), data: None, error: Some("unavailable".into()),
                            })));
                            if !crate::media_planner_preview() || backup_root.is_none() || media_planner_busy.swap(true, Ordering::AcqRel) {
                                refuse();
                                return;
                            }
                            let (busy, worker_proxy, request_id) = (media_planner_busy.clone(), proxy.clone(), request.clone());
                            if std::thread::Builder::new().name("tsugi-media-planner".into()).spawn(move || {
                                let (data, error) = match query.run() {
                                    Ok(data) => (Some(data), None),
                                    Err(error) => (None, Some(error.into())),
                                };
                                busy.store(false, Ordering::Release);
                                let _ = worker_proxy.send_event(UserEvent::Emit(receive_script(&Outbound::MediaPlannerResult {
                                    request: request_id, data, error,
                                })));
                            }).is_err() {
                                media_planner_busy.store(false, Ordering::Release);
                                refuse();
                            }
                            return;
                        }
                        lookup_message @ (bridge::Inbound::MusicBrainzAlbumLookup { .. } |
                            bridge::Inbound::MusicBrainzCatalogueLookup { .. }) => {
                            use aiostreams_desktop_core::musicbrainz::{self, Admission, Lookup, LookupError};
                            use std::sync::atomic::Ordering;
                            let (request, lookup, legacy) = match lookup_message {
                                bridge::Inbound::MusicBrainzAlbumLookup { request, title, artist } =>
                                    (request, Lookup::ReleaseGroup { title, artist }, true),
                                bridge::Inbound::MusicBrainzCatalogueLookup { request, lookup } =>
                                    (request, lookup, false),
                                _ => unreachable!(),
                            };
                            if backup_root.is_none() || !musicbrainz::valid_request(&request) { return; }
                            let result_message = move |request, data, error| {
                                if legacy { Outbound::MusicBrainzAlbumResult { request, data, error } }
                                else { Outbound::MusicBrainzCatalogueResult { request, data, error } }
                            };
                            let reply = |data, error: Option<&str>| send(UserEvent::Emit(receive_script(
                                &result_message(request.clone(), data, error.map(str::to_owned)),
                            )));
                            match musicbrainz::admit_catalogue(&lookup) {
                                Ok(Admission::Cached(data)) => reply(Some(data), None),
                                Ok(Admission::Start(job)) => {
                                    let cancelled = musicbrainz_lookup.borrow_mut().replace(request.clone());
                                    let request_id = request.clone();
                                    let worker_proxy = proxy.clone();
                                    let started = std::thread::Builder::new().name("tsugi-musicbrainz".into()).spawn(move || {
                                        let stopped = || cancelled.load(Ordering::Acquire);
                                        let result = job.run(stopped);
                                        if stopped() { return; }
                                        let (data, error) = match result {
                                            Ok(data) => (Some(data), None),
                                            Err(_) => (None, Some("unavailable".into())),
                                        };
                                        let _ = worker_proxy.send_event(UserEvent::Emit(receive_script(
                                            &result_message(request_id, data, error),
                                        )));
                                    });
                                    if started.is_err() { reply(None, Some("unavailable")); }
                                }
                                Err(LookupError::Busy) => reply(None, Some("busy")),
                                Err(_) => reply(None, Some("unavailable")),
                            }
                            return;
                        }
                        bridge::Inbound::MusicNetwork { request, profile_id, action } => {
                            #[cfg(windows)]
                            if request.len() <= 100 && backup_root.is_some() {
                                let proxy = proxy.clone();
                                aiostreams_desktop_core::music_network::request(profile_id, action, move |result| {
                                    let (data, error) = match result {
                                        Ok(data) => (Some(data), None),
                                        Err(error) => (None, Some(error.to_owned())),
                                    };
                                    let _ = proxy.send_event(UserEvent::Emit(receive_script(
                                        &Outbound::MusicNetworkResult { request, data, error })));
                                });
                            }
                            #[cfg(not(windows))]
                            let _ = (request, profile_id, action);
                            return;
                        }
                        bridge::Inbound::MusicDlna { request, action } => {
                            #[cfg(windows)]
                            if request.len() <= 100 && backup_root.is_some() {
                                let proxy = proxy.clone();
                                aiostreams_desktop_core::dlna::request(action, move |result| {
                                    let (data, error) = match result {
                                        Ok(data) => (Some(data), None),
                                        Err(error) => (None, Some(error.to_owned())),
                                    };
                                    let _ = proxy.send_event(UserEvent::Emit(receive_script(
                                        &Outbound::MusicDlnaResult { request, data, error })));
                                });
                            }
                            #[cfg(not(windows))]
                            let _ = (request, action);
                            return;
                        }
                        bridge::Inbound::MusicBrainzCancel { request } => {
                            if backup_root.is_some() && aiostreams_desktop_core::musicbrainz::valid_request(&request) {
                                musicbrainz_lookup.borrow_mut().cancel_exact(&request);
                            }
                            return;
                        }
                        bridge::Inbound::MusicBrowserMeter { request } => {
                            if backup_root.is_some() && browser_meter::valid_request(&request) {
                                send(UserEvent::MusicBrowserMeter(request));
                            }
                            return;
                        }
                        bridge::Inbound::ReadRequest { request, action } => {
                            if let Some(worker) = &reading {
                                worker.request(request, action);
                                return;
                            }
                            bridge::Inbound::ReadRequest { request, action }
                        }
                        other => other,
                    };
                    handle(
                        message, &player, &external, &send, &paths, &updater, &downloads,
                    );
                }
            }
        })
        .with_navigation_handler({
            let app_origin = app_origin.clone();
            move |url| {
                let allowed = allowed_navigation(&url, &app_origin) || url == "http://tsugi-books.localhost/tsugi-books/index.html";
                if !allowed {
                    platform::open_external(&url);
                }
                allowed
            }
        })
        .with_new_window_req_handler({
            let app_origin = app_origin.clone();
            move |url, _| {
                if !allowed_navigation(&url, &app_origin) {
                    platform::open_external(&url);
                }
                NewWindowResponse::Deny
            }
        })
        .with_on_page_load_handler({
            let (player, external, inbox) = (player.clone(), external.clone(), inbox.clone());
            #[cfg(windows)]
            let (pocket, music_inbox) = (pocket.clone(), Arc::clone(&music_inbox));
            let proxy = proxy.clone();
            move |event, _| {
                if let PageLoadEvent::Started = event {
                    inbox.borrow_mut().page_loading();
                    #[cfg(windows)]
                    if let Ok(mut inbox) = music_inbox.lock() {
                        inbox.page_loading();
                    }
                    #[cfg(windows)]
                    if let Some(desk) = &pocket { desk.cancel_all(); }
                    let _ = proxy.send_event(UserEvent::Pip(Some(false)));
                    let _ = proxy.send_event(UserEvent::MusicFloating(false));
                    #[cfg(windows)]
                    let _ = proxy.send_event(UserEvent::MusicTaskbarState(None));
                    // A new page never owns the video the last one started.
                    if let Some(p) = player.borrow().as_ref() {
                        p.stop();
                    }
                    external.close();
                }
            }
        })
        .with_url(start_url);
    #[cfg(windows)]
    let webview = {
        let mut browser_args =
            "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection".to_string();
        if !desktop_music.hardware_acceleration_active {
            browser_args.push_str(" --disable-gpu");
        }
        if let Some(port) = args.debug_port {
            browser_args.push_str(&format!(" --remote-debugging-port={port}"));
        }
        builder
            .with_additional_browser_args(browser_args)
            .build_as_child(&window)
    };
    #[cfg(not(windows))]
    let webview = builder.build_as_child(&window);
    let webview =
        webview.unwrap_or_else(|e| platform::fatal(&format!("could not start the web view: {e}")));
    #[cfg(windows)]
    let taskbar=if backup_root.is_some(){
        let proxy=proxy.clone();
        taskbar_music::TaskbarMusic::attach(window.hwnd(),move |epoch,command|{
            let _=proxy.send_event(UserEvent::Emit(receive_script(&Outbound::MusicFloatingCommand{epoch,command})));
        })
    }else{None};
    #[cfg(windows)]
    let tray = if backup_root.is_some() {
        let proxy = proxy.clone();
        tray_menu::TrayMenu::attach(move |activation| {
            let event = match activation {
                tray_menu::Activation::Open => UserEvent::RestoreFromTray,
                tray_menu::Activation::Menu => UserEvent::ShowTrayMenu,
                tray_menu::Activation::Unavailable => UserEvent::RestoreIfTrayUnavailable,
            };
            let _ = proxy.send_event(event);
        })
    } else {
        None
    };
    #[cfg(windows)]
    let mut webview_window = webview_window::WindowWebview::attach(&window, &webview);
    #[cfg(windows)]
    let mut tray_hidden = false;
    #[cfg(windows)]
    let set_music_keys = |toolbar: Option<&taskbar_music::TaskbarMusic>, desired| {
        toolbar.map_or(desired == [None; 3], |toolbar| toolbar.set_hotkeys(desired))
    };
    #[cfg(windows)]
    desktop_music.restore_shortcuts(|keys| set_music_keys(taskbar.as_ref(), keys));
    #[cfg(windows)]
    {
        window.set_visible(true);
        let _ = sync_window(&mut webview_window, &window, &webview, &video);
    }
    #[cfg(not(windows))]
    {
        let size = window.inner_size();
        let _ = webview.set_bounds(page_bounds(size));
        video.resize(size.width, size.height);
    }

    let mut fullscreen = false;
    let mut maximized = window.is_maximized();
    let mut remaximize = false;
    let mut pip: Option<Pip> = None;
    let mut save_at: Option<Instant> = None;
    #[cfg(target_os = "macos")]
    let mut exit_at: Option<Instant> = None;
    #[cfg(windows)]
    let mut floating: Option<floating_music::FloatingMusic> = None;
    #[cfg(windows)]
    let mut community_window: Option<(String, community_window::CommunityWindow)> = None;
    #[cfg(windows)]
    let mut source_window: Option<reader_source_webview::ReaderSourceWindow> = None;
    #[cfg(windows)]
    let mut floating_generation = 0u64;
    #[cfg(windows)]
    let mut browser_meter: Option<browser_meter::BrowserMeter> = None;
    #[cfg(windows)]
    let mut download_guard = None::<aiostreams_desktop_core::downloads::UpdateDownloadGuard>;
    #[cfg(windows)]
    let mut reader_guard = None::<crate::reading::ReaderUpdateGuard>;
    event_loop.run(move |event, _target, flow| {
        let emit = |message: Outbound| {
            let _ = webview.evaluate_script(&receive_script(&message));
        };
        if save_at.is_some_and(|at| Instant::now() >= at) {
            save_at = None;
            // Fullscreen and monitor transitions may deliver several intermediate sizes.
            #[cfg(windows)]
            webview_window.settle_minimize(&window, &webview);
            #[cfg(windows)]
            if sync_window(&mut webview_window, &window, &webview, &video).is_some() {
                report_window_state(&window, &mut fullscreen, &mut maximized, emit);
            }
            match &pip {
                Some(small) => small.record(&window, &mut placement),
                None => record(&window, &mut placement),
            }
            placement::save(&data_dir, &placement);
        }
        *flow = save_at.map_or(ControlFlow::Wait, ControlFlow::WaitUntil);
        #[cfg(target_os = "macos")]
        if let Some(at) = exit_at {
            *flow = if Instant::now() >= at {
                ControlFlow::Exit
            } else {
                ControlFlow::WaitUntil(at)
            };
        }
        match event {
            #[cfg(windows)]
            Event::WindowEvent { window_id, event, .. } if window_id != window.id() => {
                if community_window.as_ref().is_some_and(|(_, viewer)| viewer.window.id() == window_id) {
                    match event {
                        WindowEvent::CloseRequested => {
                            community_window.take();
                            window.set_focus();
                            let _ = webview.focus();
                        }
                        WindowEvent::Resized(size) => {
                            if let Some((_, viewer)) = &community_window { viewer.resize(size); }
                        }
                        _ => {}
                    }
                } else if source_window.as_ref().is_some_and(|viewer| viewer.window.id() == window_id) {
                    match event {
                        WindowEvent::CloseRequested => {
                            source_window.take();
                            window.set_focus();
                            let _ = webview.focus();
                        }
                        WindowEvent::Resized(size) => {
                            if let Some(viewer) = &source_window { viewer.resize(size); }
                        }
                        _ => {}
                    }
                } else if floating.as_ref().is_some_and(|view| view.window.id() == window_id) {
                    match event {
                        WindowEvent::CloseRequested => {
                            floating.take();
                            emit(Outbound::MusicFloating { value: false });
                            window.set_focus();
                            let _ = webview.focus();
                        }
                        WindowEvent::Resized(size) => {
                            if let Some(view) = &floating { view.resize(size); }
                        }
                        WindowEvent::ScaleFactorChanged { new_inner_size, .. } => {
                            if let Some(view) = &floating { view.resize(*new_inner_size); }
                        }
                        WindowEvent::Focused(true) => {
                            if let Some(view) = &floating { view.focus(); }
                        }
                        _ => {}
                    }
                }
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::OpenCommunity { request, key, html }) => {
                let opened = if let Some((current_key, viewer)) = &community_window {
                    if current_key == &key { viewer.focus(); true } else { false }
                } else if tsugi_installing.load(std::sync::atomic::Ordering::Acquire) {
                    false
                } else {
                    community_window = community_window::CommunityWindow::open(_target, &window, html, data_dir.join("community-webview"))
                        .ok().map(|viewer| (key, viewer));
                    community_window.is_some()
                };
                emit(Outbound::OpenCommunityResult { request, opened });
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::ReadSourceWebview { request, viewer }) => {
                source_window.take();
                let (data, error) = match reader_source_webview::ReaderSourceWindow::open(_target, viewer, data_dir.join("reader-source-webview")) {
                    Ok(view) => { source_window = Some(view); (Some(serde_json::json!({"opened": true})), None) }
                    Err(_) => (None, Some("Could not open the reading source WebView.".to_owned())),
                };
                emit(Outbound::ReadResult { request, data, error });
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::MusicFloating(on)) => {
                if on {
                    if let Some(view) = &floating { view.focus(); }
                    else if let Some(root) = &floating_web {
                        floating_generation = floating_generation.wrapping_add(1);
                        match floating_music::FloatingMusic::open(_target, proxy.clone(), root.clone(), data_dir.join("webview-music-floating"), floating_generation, desktop_music.hardware_acceleration_active) {
                            Ok(view) => floating = Some(view),
                            Err(error) => log::warn!("floating music window: {error}"),
                        }
                    }
                } else if floating.take().is_some() {
                    window.set_focus();
                    let _ = webview.focus();
                }
                emit(Outbound::MusicFloating { value: floating.is_some() });
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::MusicBrowserMeter(request)) => {
                if browser_meter.is_none() && backup_root.is_some() {
                    let worker_proxy = proxy.clone();
                    browser_meter = browser_meter::BrowserMeter::new(move |request, level| {
                        let _ = worker_proxy.send_event(UserEvent::Emit(receive_script(&Outbound::MusicBrowserMeter { request, level })));
                    });
                }
                if let Some(meter) = &mut browser_meter { meter.request(&webview, request); }
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::MusicTaskbarState(state)) => {
                if let Some(toolbar)=&taskbar { toolbar.publish(state); }
                if let Some(tray) = &tray { tray.publish(state); }
                desktop_music.playback(state.is_some_and(|state| !state.loading && !state.paused));
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::MusicDesktopPreferences(next)) => {
                if backup_root.is_none() { return; }
                let error = next.and_then(|next| desktop_music.configure(
                    next,
                    tray.as_ref().is_some_and(tray_menu::TrayMenu::is_registered),
                    |keys| set_music_keys(taskbar.as_ref(), keys),
                ).err());
                emit(Outbound::MusicDesktopPreferences {
                    preferences: desktop_music.preferences,
                    hardware_acceleration_active: desktop_music.hardware_acceleration_active,
                    error: error.or_else(|| desktop_music.shortcut_error()),
                });
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::ShowTrayMenu) => {
                match tray.as_ref().and_then(tray_menu::TrayMenu::show) {
                    Some(tray_menu::Command::Open) => {
                        let _ = proxy.send_event(UserEvent::RestoreFromTray);
                    }
                    Some(tray_menu::Command::Exit) => {
                        let _ = proxy.send_event(UserEvent::ForceClose);
                    }
                    Some(tray_menu::Command::Media(epoch, command)) => {
                        emit(Outbound::MusicFloatingCommand { epoch, command });
                    }
                    None => {}
                }
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::RestoreIfTrayUnavailable) if tray_hidden => {
                let _ = proxy.send_event(UserEvent::RestoreFromTray);
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::RestoreFromTray) => {
                tray_hidden = false;
                window.set_visible(true);
                if window.is_minimized() {
                    window.set_minimized(false);
                }
                window.set_focus();
                let _ = webview.focus();
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::MusicFloatingState(snapshot)) => {
                if let Some(view) = &mut floating { view.publish(snapshot); }
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::MusicFloatingInput(generation, request)) => {
                if let Some(view) = floating.as_mut().filter(|view| view.generation == generation) {
                    use bridge::MusicFloatingRequest::*;
                    match request {
                        Ready => view.ready(),
                        Pin { value } => view.pin(value),
                        Drag {} => { let _ = view.window.drag_window(); }
                        Minimize {} => view.window.set_minimized(true),
                        Resize { edge } => {
                            use bridge::MusicFloatingResizeEdge;
                            let edge = match edge {
                                MusicFloatingResizeEdge::N => Edge::North,
                                MusicFloatingResizeEdge::Ne => Edge::NorthEast,
                                MusicFloatingResizeEdge::Nw => Edge::NorthWest,
                            };
                            let _ = view.window.drag_resize_window(direction(edge));
                        }
                        Control { epoch, command } => {
                            if view.accepts(epoch, &command) {
                                if matches!(command, bridge::MusicFloatingAction::OpenArtist {} | bridge::MusicFloatingAction::OpenAlbum {}) {
                                    window.set_minimized(false);
                                    window.set_focus();
                                    let _ = webview.focus();
                                }
                                emit(Outbound::MusicFloatingCommand { epoch, command });
                            }
                        }
                        Close => {
                            floating.take();
                            emit(Outbound::MusicFloating { value: false });
                            window.set_focus();
                            let _ = webview.focus();
                        }
                    }
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Resized(_size),
                ..
            } => {
                #[cfg(windows)]
                if window.is_minimized()
                    && desktop_music.preferences.minimize_to_tray
                    && tray.as_ref().is_some_and(tray_menu::TrayMenu::is_registered)
                {
                    if !tray_hidden { window.set_visible(false); }
                    tray_hidden = true;
                    settle_window(&mut save_at, flow);
                    return;
                }
                #[cfg(windows)]
                if sync_window(&mut webview_window, &window, &webview, &video).is_none() {
                    // This includes taskbar and system-menu minimize, not just TSUGI's button.
                    settle_window(&mut save_at, flow);
                    return;
                }
                #[cfg(not(windows))]
                {
                    video.resize(_size.width, _size.height);
                    let _ = webview.set_bounds(page_bounds(_size));
                }
                report_window_state(&window, &mut fullscreen, &mut maximized, emit);
                #[cfg(target_os = "macos")]
                video.refresh_hdr();
                settle_window(&mut save_at, flow);
            }
            Event::WindowEvent {
                event: WindowEvent::Moved(_),
                ..
            } => {
                #[cfg(windows)]
                webview_window.parent_moved(&webview);
                // Another screen may take over the window, with its own EDR headroom.
                #[cfg(target_os = "macos")]
                video.refresh_hdr();
                settle_window(&mut save_at, flow);
            }
            #[cfg(windows)]
            Event::WindowEvent { event: WindowEvent::ScaleFactorChanged { .. }, .. } => {
                webview_window.parent_moved(&webview);
                settle_window(&mut save_at, flow);
            }
            // Keys go to the page, which a window brought back does not focus.
            Event::WindowEvent {
                event: WindowEvent::Focused(true),
                ..
            } => {
                #[cfg(windows)]
                let _ = sync_window(&mut webview_window, &window, &webview, &video);
                let _ = webview.focus();
            }
            #[cfg(windows)]
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. }
            | Event::UserEvent(UserEvent::Close)
                if desktop_music.preferences.close_to_tray
                    && !tsugi_installing.load(std::sync::atomic::Ordering::Acquire)
                    && tray.as_ref().is_some_and(tray_menu::TrayMenu::is_registered) =>
            {
                if !tray_hidden { window.set_visible(false); }
                tray_hidden = true;
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            }
            | Event::UserEvent(UserEvent::Close | UserEvent::ForceClose) => {
                #[cfg(windows)]
                if let Some(desk) = &pocket { desk.cancel_all(); }
                #[cfg(target_os = "macos")]
                if exit_at.is_some() {
                    return;
                }
                #[cfg(windows)]
                floating.take();
                log::info!("closing");
                match &pip {
                    Some(small) => small.record(&window, &mut placement),
                    None => record(&window, &mut placement),
                }
                placement::save(&data_dir, &placement);
                video.shutdown();
                let player = player.borrow_mut().take();
                // mpv's AVFoundation output tears down on the main thread, so the loop runs until it has.
                #[cfg(target_os = "macos")]
                {
                    window.set_visible(false);
                    let proxy = proxy.clone();
                    std::thread::spawn(move || {
                        drop(player);
                        let _ = proxy.send_event(UserEvent::Closed);
                    });
                    external.close();
                    let at = Instant::now() + CLOSE_WAIT;
                    exit_at = Some(at);
                    *flow = ControlFlow::WaitUntil(at);
                }
                #[cfg(not(target_os = "macos"))]
                {
                    #[cfg(windows)]
                    if let Some(worker) = &reading {
                        window.set_visible(false);
                        if reader_guard.is_none() { worker.close(); }
                    }
                    drop(player);
                    external.close();
                    *flow = ControlFlow::Exit;
                }
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::TsugiInstallRequested(request)) => {
                use std::sync::atomic::Ordering;
                use crate::tsugi_update::result;
                if tsugi_installing.swap(true, Ordering::AcqRel) {
                    emit(result(request, Err("update-busy")));
                    return;
                }
                let prepared = (|| {
                    let update = tsugi_update.clone().ok_or("update-setup-unavailable")?;
                    update.can_install()?;
                    if window.fullscreen().is_some() || pip.is_some() || source_window.is_some() || community_window.is_some()
                        || github_export_busy.load(Ordering::Acquire)
                        || backup_busy.load(Ordering::Acquire) || !external.idle_for_update()
                        || !player.borrow().as_ref().is_none_or(|p| p.idle_for_update()) {
                        return Err("update-shutdown-blocked");
                    }
                    let hold = downloads.prepare_update()?;
                    let target = proxy.clone();
                    let job = request.clone();
                    let reader = reading.clone();
                    std::thread::Builder::new().name("tsugi-update-prepare".into()).spawn(move || {
                        let handoff = match update.prepare() {
                            Ok(handoff) => handoff,
                            Err(error) => {
                                let _ = target.send_event(UserEvent::TsugiInstallPrepared(job, Err(error)));
                                return;
                            }
                        };
                        if let Some(reader) = reader {
                            let started = Instant::now();
                            let replied = target.clone();
                            let complete = job.clone();
                            if let Err(error) = reader.prepare_update(move |guard| {
                                log::info!("TSUGI updater handoff: reader_ms={}", started.elapsed().as_millis());
                                let _ = replied.send_event(UserEvent::TsugiInstallPrepared(complete, guard.map(|g| (handoff, Some(g)))));
                            }) {
                                let _ = target.send_event(UserEvent::TsugiInstallPrepared(job, Err(error)));
                            }
                        } else {
                            let _ = target.send_event(UserEvent::TsugiInstallPrepared(job, Ok((handoff, None))));
                        }
                    }).map_err(|_| "update-setup-unavailable")?;
                    Ok(hold)
                })();
                match prepared {
                    Ok(hold) => download_guard = Some(hold),
                    Err(error) => {
                        tsugi_installing.store(false, Ordering::Release);
                        emit(result(request, Err(error)));
                    }
                }
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::TsugiInstallPrepared(request, outcome)) => {
                use std::sync::atomic::Ordering;
                let install = outcome.and_then(|(handoff, guard)| {
                    if window.fullscreen().is_some() || pip.is_some() || source_window.is_some() || community_window.is_some()
                        || github_export_busy.load(Ordering::Acquire)
                        || !external.idle_for_update()
                        || !player.borrow().as_ref().is_none_or(|p| p.idle_for_update()) {
                        return Err("update-shutdown-blocked");
                    }
                    handoff.commit()?;
                    reader_guard = guard;
                    Ok(serde_json::json!({"stage":"installing"}))
                });
                let handed_off = install.is_ok();
                if !handed_off {
                    drop(download_guard.take());
                    tsugi_installing.store(false, Ordering::Release);
                }
                emit(crate::tsugi_update::result(request, install));
                if handed_off { let _ = proxy.send_event(UserEvent::Close); }
            }
            Event::UserEvent(UserEvent::Closed) => *flow = ControlFlow::Exit,
            Event::UserEvent(UserEvent::Emit(script)) => {
                let _ = webview.evaluate_script(&script);
            }
            Event::UserEvent(UserEvent::Fullscreen(value)) => {
                let left = pip::set(&mut pip, false, &window, &mut placement, &mut remaximize);
                if left {
                    placement::save(&data_dir, &placement);
                    emit(Outbound::Pip { value: false });
                }
                // From the small window, a toggle means full screen.
                let value = if left {
                    Some(value.unwrap_or(true))
                } else {
                    value
                };
                #[cfg(windows)]
                webview_window.suspend_frames(true);
                set_fullscreen(&window, value, &mut remaximize);
                #[cfg(windows)]
                webview_window.suspend_frames(window.fullscreen().is_some());
                #[cfg(windows)]
                settle_window(&mut save_at, flow);
            }
            Event::UserEvent(UserEvent::Pip(value)) => {
                let on = value.unwrap_or(pip.is_none());
                #[cfg(windows)]
                webview_window.suspend_frames(true);
                if pip::set(&mut pip, on, &window, &mut placement, &mut remaximize) {
                    placement::save(&data_dir, &placement);
                }
                #[cfg(windows)]
                webview_window.suspend_frames(pip.is_some() || window.fullscreen().is_some());
                emit(Outbound::Pip {
                    value: pip.is_some(),
                });
            }
            #[cfg(target_os = "macos")]
            Event::UserEvent(UserEvent::FullscreenLeft) => {
                if pip
                    .as_mut()
                    .is_some_and(|small| small.shrink(&window, &mut placement))
                {
                    placement::save(&data_dir, &placement);
                }
            }
            Event::UserEvent(UserEvent::Minimize) => {
                #[cfg(windows)]
                if let Err(error) = webview_window::minimize(&window) {
                    log::warn!("could not post the Windows minimize command: {error}");
                    window.set_minimized(true);
                }
                #[cfg(not(windows))]
                window.set_minimized(true);
                #[cfg(windows)]
                settle_window(&mut save_at, flow);
            }
            Event::UserEvent(UserEvent::VideoFrame(frame)) => {
                #[cfg(windows)]
                let scale = platform::page_scale(&webview).unwrap_or(window.scale_factor());
                #[cfg(not(windows))]
                let scale = window.scale_factor();
                video.frame(frame, scale);
            }
            Event::UserEvent(UserEvent::Drag) => {
                let _ = window.drag_window();
            }
            Event::UserEvent(UserEvent::Resize(edge)) => {
                let _ = window.drag_resize_window(direction(edge));
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::WatchHomeWindowFrames { active, overlap_replacement }) => {
                webview_window.watch_home(active, overlap_replacement);
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::PrepareWindowRestore { opportunistic, invalidate, reason }) => {
                if pip.is_none() {
                    webview_window.prepare_restore(opportunistic, invalidate, reason);
                }
            }
            Event::UserEvent(UserEvent::ToggleMaximize) => {
                if pip.is_none() {
                    #[cfg(windows)]
                    if let Err(error) = webview_window::toggle_maximize(&window) {
                        log::warn!("could not post the Windows maximize/restore command: {error}");
                        window.set_maximized(!window.is_maximized());
                    }
                    #[cfg(not(windows))]
                    window.set_maximized(!window.is_maximized());
                    #[cfg(windows)]
                    settle_window(&mut save_at, flow);
                }
            }
            Event::UserEvent(UserEvent::WindowState) => emit(Outbound::WindowState {
                maximized: window.is_maximized(),
            }),
            #[cfg(target_os = "macos")]
            Event::UserEvent(UserEvent::WindowButtons(visible)) => {
                if pip.is_none() {
                    platform::set_window_buttons(&window, visible)
                }
            }
            #[cfg(target_os = "macos")]
            Event::Opened { urls } => {
                for link in urls.iter().filter_map(|u| crate::links::accept(u.as_str())) {
                    if let Some(link) = inbox.borrow_mut().receive(link) {
                        emit(Outbound::Link { url: link });
                    }
                }
            }
            Event::UserEvent(UserEvent::Link(link)) => {
                if let Some(link) = inbox.borrow_mut().receive(link) {
                    emit(Outbound::Link { url: link });
                }
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::MusicOriginal(token, action)) => {
                if music_open_allowed {
                    let original = music_inbox.lock().ok().and_then(|inbox| inbox.original(&token));
                    let owner = ::windows::Win32::Foundation::HWND(window.hwnd() as _);
                    if matches!(crate::music_drag::perform(owner, original, action), crate::music_drag::Outcome::Unavailable) {
                        emit(Outbound::MusicOriginalUnavailable);
                    }
                }
            }
            #[cfg(windows)]
            Event::UserEvent(UserEvent::WindowsLaunch(launch)) => {
                tray_hidden = false;
                window.set_visible(true);
                if window.is_minimized() { window.set_minimized(false); }
                window.set_focus();
                match launch {
                    platform::Launch::Activate => {}
                    platform::Launch::Link(link) => {
                        if let Some(link) = inbox.borrow_mut().receive(link) {
                            emit(Outbound::Link { url: link });
                        }
                    }
                    platform::Launch::Music(path) if music_open_allowed => {
                        let message = music_inbox.lock().ok().and_then(|mut inbox| inbox.receive(&path));
                        if let Some(message) = message { emit(message); }
                    }
                    platform::Launch::Music(_) => {}
                }
            }
            Event::UserEvent(UserEvent::LinksReady) => {
                for link in inbox.borrow_mut().ready() {
                    emit(Outbound::Link { url: link });
                }
                #[cfg(windows)]
                {
                    let messages = music_inbox.lock().map(|mut inbox| inbox.ready()).unwrap_or_default();
                    for message in messages { emit(message); }
                }
            }
            Event::UserEvent(UserEvent::ChoosePlayer(kind)) => {
                let title = format!("Choose {}", kind.id());
                if let Some(path) = platform::choose_program(&window, &title) {
                    external.set_program(kind, path);
                }
                emit(external.players());
            }
            Event::UserEvent(UserEvent::ChooseDownloadFolder) => {
                if let Some(folder) = platform::choose_folder(&window, "Choose where downloads go")
                {
                    downloads.send(DownloadCommand::SetFolder(folder));
                }
            }
            Event::UserEvent(UserEvent::Sync) => {
                if let Some(p) = player.borrow().as_ref() {
                    p.sync();
                }
                emit(Outbound::Fullscreen { value: fullscreen });
                emit(Outbound::Pip {
                    value: pip.is_some(),
                });
            }
            _ => {}
        }
    });
}

// The image protocol is a separate unprivileged origin, with a fixed raster MIME.
fn respond_addon_art(responder:wry::RequestAsyncResponder,image:Option<(&'static str,Vec<u8>)>){
    let (status,mime,body)=match image{Some((mime,body))=>(200,mime,body),None=>(404,"text/plain",Vec::new())};
    responder.respond(Response::builder().status(status).header("Content-Type",mime)
        .header("Access-Control-Allow-Origin","http://aiostreams.localhost")
        .header("Cache-Control","no-store").header("X-Content-Type-Options","nosniff")
        .header("Content-Security-Policy","default-src 'none'; sandbox")
        .body(Cow::Owned(body)).unwrap());
}
