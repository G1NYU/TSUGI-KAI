//! The upstream manual source viewer in a standalone window. It does not get
//! the app IPC bridge, our restricted web protocols, or the main browser profile.
use std::{path::PathBuf, rc::Rc};

use aiostreams_desktop_core::read_runtime::SourceWebview;
use tao::{
    dpi::{LogicalSize, PhysicalSize}, event_loop::EventLoopWindowTarget,
    platform::windows::WindowBuilderExtWindows, window::{Window, WindowBuilder},
};
use wry::{NewWindowResponse, WebContext, WebView, WebViewBuilder};

use super::page_bounds;
use crate::{UserEvent, platform};

pub(super) struct ReaderSourceWindow {
    webview: WebView,
    _context: WebContext,
    pub window: Window,
}

impl ReaderSourceWindow {
    pub fn open(target: &EventLoopWindowTarget<UserEvent>, viewer: SourceWebview, profile: PathBuf) -> Result<Self, ()> {
        let window = WindowBuilder::new()
            .with_title(format!("Tsugi • {} • Source WebView", viewer.name))
            .with_inner_size(LogicalSize::new(970.0, 740.0))
            .with_min_inner_size(LogicalSize::new(430.0, 320.0))
            .with_window_icon(platform::window_icon())
            .with_taskbar_icon(platform::window_icon())
            .with_visible(false)
            .build(target).map_err(|_| ())?;
        let mut context = WebContext::new(Some(profile));
        let viewer = Rc::new(viewer);
        let policy = viewer.clone();
        let webview = WebViewBuilder::new_with_web_context(&mut context)
            .with_bounds(page_bounds(window.inner_size()))
            .with_incognito(true)
            .with_devtools(false)
            .with_download_started_handler(|_, _| false)
            .with_navigation_handler(move |url| policy.permits_navigation(&url))
            .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
            .build_as_child(&window).map_err(|_| ())?;
        window.set_visible(true);
        webview.load_url(viewer.url()).map_err(|_| ())?;
        window.set_focus();
        let _ = webview.focus();
        Ok(Self { webview, _context: context, window })
    }

    pub fn resize(&self, size: PhysicalSize<u32>) {
        let _ = self.webview.set_bounds(page_bounds(size));
    }
}

