//! Giscus OAuth stays in an isolated WebView, with no TSUGI IPC or data routes.
use std::{borrow::Cow, path::PathBuf};

use aiostreams_desktop_core::community::{PAGE, permits_navigation};
use tao::{
    dpi::{LogicalSize, PhysicalSize}, event_loop::EventLoopWindowTarget,
    platform::windows::{WindowBuilderExtWindows, WindowExtWindows}, window::{Window, WindowBuilder},
};
use wry::{NewWindowResponse, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows, http::{Method, Response}};

use super::page_bounds;
use crate::{UserEvent, platform};

pub(super) struct CommunityWindow {
    webview: WebView,
    _context: WebContext,
    pub window: Window,
}

impl CommunityWindow {
    pub fn open(target: &EventLoopWindowTarget<UserEvent>, owner: &Window, html: String, profile: PathBuf) -> Result<Self, ()> {
        let min_size = LogicalSize::new(430.0, 320.0);
        let mut size = LogicalSize::new(940.0_f64, 760.0_f64);
        if let Some((_, area)) = platform::work_area(owner) {
            let area = area.to_logical::<f64>(owner.scale_factor());
            size.width = size.width.min((area.width - 64.0).max(min_size.width));
            size.height = size.height.min((area.height - 72.0).max(min_size.height));
        }
        let window = WindowBuilder::new()
            .with_title("Tsugi • Community")
            .with_owner_window(owner.hwnd())
            .with_inner_size(size)
            .with_min_inner_size(min_size)
            .with_window_icon(platform::window_icon())
            .with_taskbar_icon(platform::window_icon())
            .with_visible(false)
            .build(target).map_err(|_| ())?;
        let mut context = WebContext::new(Some(profile));
        let html = html.into_bytes();
        let webview = WebViewBuilder::new_with_web_context(&mut context)
            .with_bounds(page_bounds(window.inner_size()))
            .with_https_scheme(true)
            .with_custom_protocol("tsugi-community".into(), move |_, request| {
                let allowed = request.method() == Method::GET && request.uri().path() == "/discussion";
                Response::builder()
                    .status(if allowed { 200 } else { 404 })
                    .header("Content-Type", "text/html; charset=utf-8")
                    .header("X-Content-Type-Options", "nosniff")
                    .header("Cache-Control", "no-store")
                    .header("Referrer-Policy", "no-referrer")
                    .header("Content-Security-Policy", "default-src 'none'; script-src https://giscus.app/client.js; frame-src https://giscus.app; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
                    .body(Cow::Owned(if allowed { html.clone() } else { Vec::new() })).unwrap()
            })
            .with_devtools(false)
            .with_download_started_handler(|_, _| false)
            .with_navigation_handler(|url| permits_navigation(&url))
            .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
            .with_url(PAGE).build_as_child(&window).map_err(|_| ())?;
        window.set_visible(true);
        window.set_focus();
        let _ = webview.focus();
        Ok(Self { webview, _context: context, window })
    }

    pub fn focus(&self) {
        self.window.set_focus();
        let _ = self.webview.focus();
    }

    pub fn resize(&self, size: PhysicalSize<u32>) {
        let _ = self.webview.set_bounds(page_bounds(size));
    }
}
