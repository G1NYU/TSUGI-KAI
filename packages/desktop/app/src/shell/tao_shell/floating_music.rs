//! Independent Windows control surface. The main Music page remains the only player.
use std::{borrow::Cow, path::PathBuf};
use aiostreams_desktop_core::bridge::{origin, MusicFloatingAction, MusicFloatingRequest, MusicFloatingSnapshot};
use tao::{dpi::{LogicalSize, PhysicalSize}, event_loop::{EventLoopProxy, EventLoopWindowTarget}, window::{Window, WindowBuilder}};
use tao::platform::windows::{WindowBuilderExtWindows, WindowExtWindows};
use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND};
use wry::{WebView, WebViewBuilder, WebContext, NewWindowResponse, WebViewBuilderExtWindows};
use wry::http::{Request, Response};
use crate::{UserEvent, platform};
use super::page_bounds;

const ORIGIN: &str = "http://tsugi-float.localhost";
const PAGE: &str = "http://tsugi-float.localhost/";
const SCRIPT: &str = r#"
(() => {
    if (location.origin !== 'http://tsugi-float.localhost' || window.top !== window) return;
    let latest = null;
    const listeners = new Set();
    Object.defineProperty(window, '__tsugiFloatingMusicReceive', { value: message => {
        latest = message;
        for (const listener of listeners) listener(message);
    }});
    Object.defineProperty(window, '__tsugiFloatingMusic', { value: Object.freeze({
        send: message => window.ipc.postMessage(JSON.stringify(message)),
        subscribe: listener => {
            listeners.add(listener);
            if (latest) listener(latest);
            return () => listeners.delete(listener);
        }
    })});
})();
"#;

pub(super) struct FloatingMusic {
    webview: WebView,
    _context: WebContext,
    pub window: Window,
    pub generation: u64,
    latest: Option<MusicFloatingSnapshot>,
    ready: bool,
    pinned: bool,
}

impl FloatingMusic {
    pub fn open(target: &EventLoopWindowTarget<UserEvent>, proxy: EventLoopProxy<UserEvent>, root: PathBuf, profile: PathBuf, generation: u64, hardware_acceleration: bool) -> Result<Self, String> {
        let window = WindowBuilder::new()
            .with_title("Tsugi - Music")
            .with_window_icon(platform::window_icon())
            .with_taskbar_icon(platform::window_icon())
            .with_inner_size(LogicalSize::new(440.0, 234.0))
            .with_min_inner_size(LogicalSize::new(340.0, 228.0))
            .with_decorations(false)
            .with_undecorated_shadow(true)
            .with_maximizable(false)
            .with_always_on_top(true)
            .with_visible(false)
            .build(target).map_err(|error| error.to_string())?;
        // SAFETY: this is our live top-level HWND and the attribute takes one enum value.
        // Older compositors can ignore the preference without blocking the player.
        let preference = DWMWCP_ROUND;
        let _ = unsafe {
            DwmSetWindowAttribute(
                window.hwnd() as _,
                DWMWA_WINDOW_CORNER_PREFERENCE as u32,
                (&preference as *const i32).cast(),
                std::mem::size_of_val(&preference) as u32,
            )
        };
        // A Program Files install cannot write beside the executable. Keep the
        // restricted control surface separate from the primary WebView2 profile.
        let mut context = WebContext::new(Some(profile));
        let builder = WebViewBuilder::new_with_web_context(&mut context)
            .with_bounds(page_bounds(window.inner_size()));
        let builder = if hardware_acceleration {
            builder
        } else {
            builder.with_additional_browser_args("--disable-gpu".to_owned())
        };
        let webview = builder.with_initialization_script(SCRIPT)
            .with_custom_protocol("tsugi-float".into(), move |_, req: Request<Vec<u8>>| {
                let path = req.uri().path();
                // Only bundled frontend files, no main-window RPC, reader, download or thumbnail endpoints.
                let relative = if path == "/" { "index.html" } else { path.trim_start_matches('/') };
                let safe = req.method() == wry::http::Method::GET &&
                    (relative == "index.html" || relative.starts_with("static/")) &&
                    !relative.contains(['%', '\\', ':']) &&
                    relative.split('/').all(|part| !part.is_empty() && part != "." && part != "..");
                let file = root.join(relative);
                let body = if safe && file.is_file() { std::fs::read(&file).ok() } else { None };
                let (status, mime, body) = match body {
                    Some(body) => (200, crate::content_type(&file), body),
                    None => (404, "text/plain", Vec::new()),
                };
                Response::builder().status(status).header("Content-Type", mime)
                    .header("X-Content-Type-Options", "nosniff")
                    .header("Content-Security-Policy", "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: https://i.ytimg.com https://yt3.ggpht.com https://*.googleusercontent.com https://*.sndcdn.com; connect-src 'self'; base-uri 'none'; frame-src 'none'; object-src 'none'; form-action 'none'")
                    .body(Cow::Owned(body)).unwrap()
            })
            .with_navigation_handler(|url| url == PAGE)
            .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
            .with_ipc_handler(move |req: Request<String>| {
                if origin(&req.uri().to_string()).as_deref() != Some(ORIGIN) || req.body().len() > 2048 { return; }
                if let Ok(request) = serde_json::from_str::<MusicFloatingRequest>(req.body()) {
                    let _ = proxy.send_event(UserEvent::MusicFloatingInput(generation, request));
                }
            })
            .with_url(PAGE).build_as_child(&window).map_err(|error| error.to_string())?;
        window.set_visible(true);
        Ok(Self { webview, _context: context, window, generation, latest: None, ready: false, pinned: true })
    }

    pub fn resize(&self, size: PhysicalSize<u32>) {
        let _ = self.webview.set_bounds(page_bounds(size));
    }
    pub fn focus(&self) {
        if self.window.is_minimized() { self.window.set_minimized(false); }
        self.window.set_focus();
        let _ = self.webview.focus();
    }
    pub fn publish(&mut self, snapshot: MusicFloatingSnapshot) {
        if snapshot.valid() { self.latest = Some(snapshot); self.send(); }
    }
    pub fn ready(&mut self) { self.ready = true; self.send(); }
    pub fn pin(&mut self, pinned: bool) {
        self.pinned = pinned;
        self.window.set_always_on_top(pinned);
        self.send();
    }
    pub fn accepts(&self, epoch: u64, command: &MusicFloatingAction) -> bool {
        self.ready && self.latest.as_ref().is_some_and(|s| s.epoch == epoch && command.valid_for(s))
    }
    fn send(&self) {
        if self.ready {
            let value = serde_json::json!({ "snapshot": self.latest, "pinned": self.pinned });
            let _ = self.webview.evaluate_script(&format!("window.__tsugiFloatingMusicReceive?.({value})"));
        }
    }
}
