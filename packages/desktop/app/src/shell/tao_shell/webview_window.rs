use std::cell::Cell;
use super::window_frame_guard::FrameGuard;

use aiostreams_desktop_core::bridge::RestorePreviewInvalidation;
use tao::dpi::PhysicalSize;
use tao::platform::windows::WindowExtWindows;
use tao::window::Window;
use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Controller;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClientRect, IsIconic, IsZoomed, PostMessageW, SC_MAXIMIZE, SC_MINIMIZE, SC_RESTORE, SWP_NOACTIVATE,
    SWP_NOZORDER, SetWindowPos, SIZE_MINIMIZED, WM_NCDESTROY, WM_SIZE, WM_SYSCOMMAND,
};
use wry::{WebView, WebViewExtWindows};

#[derive(Default)]
pub(super) struct WindowWebview {
    hidden_for_minimize: bool,
    _native_resize: Option<NativeResize>,
}

const NATIVE_RESIZE_SUBCLASS: usize = 0x5453_5756;

struct NativeResize {
    // The box keeps the subclass reference stable when WindowWebview moves into Tao's event loop.
    state: Box<NativeResizeState>,
}

struct NativeResizeState {
    parent: Cell<HWND>,
    child: HWND,
    controller: ICoreWebView2Controller,
    resizing: Cell<bool>,
    needs_fit: Cell<bool>,
    frames: FrameGuard,
}

impl NativeResize {
    fn attach(window: &Window, webview: &WebView) -> Option<Self> {
        let parent = HWND(window.hwnd() as _);
        let hook = Self {
            state: Box::new(NativeResizeState {
                parent: Cell::new(parent),
                child: webview.hwnd(),
                controller: webview.controller(),
                resizing: Cell::new(false),
                needs_fit: Cell::new(false),
                frames: FrameGuard::new(parent, webview.controller()),
            }),
        };
        let data = (&*hook.state as *const NativeResizeState) as usize;
        if !unsafe { SetWindowSubclass(parent, Some(native_resize_proc), NATIVE_RESIZE_SUBCLASS, data) }.as_bool() {
            log::warn!("could not attach the native WebView2 resize hook");
            return None;
        }
        Some(hook)
    }
}

impl Drop for NativeResize {
    fn drop(&mut self) {
        let hwnd = self.state.parent.get();
        if !hwnd.0.is_null() {
            self.state.frames.shutdown();
            unsafe { RemoveWindowSubclass(hwnd, Some(native_resize_proc), NATIVE_RESIZE_SUBCLASS) };
        }
    }
}

unsafe extern "system" fn native_resize_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    id: usize,
    data: usize,
) -> LRESULT {
    // Only the owning UI thread calls this subclass, and Drop removes it before freeing state.
    let state = unsafe { &*(data as *const NativeResizeState) };
    if state.frames.message(msg, wparam.0, lparam.0) {
        // A nested WM_SIZE may have been held while the protected Restore
        // was in flight. If the cover was abandoned, fit the actual extent.
        if state.needs_fit.get() {
            state.fit_if_ready(hwnd);
        }
        return LRESULT(0);
    }
    if msg == WM_NCDESTROY {
        state.frames.shutdown();
        state.parent.set(HWND::default());
        unsafe { RemoveWindowSubclass(hwnd, Some(native_resize_proc), id) };
    } else if msg == WM_SIZE
        && wparam.0 != SIZE_MINIMIZED as usize
        && !unsafe { IsIconic(hwnd) }.as_bool()
    {
        state.fit_if_ready(hwnd);
    }
    unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
}

impl NativeResizeState {
    fn fit_if_ready(&self, hwnd: HWND) {
        if self.frames.holds_child_extent() {
            // Retain the current frame while the parent is between native
            // extents. Only the scoped Restore can hold an ordinary fit.
            self.needs_fit.set(true);
            return;
        }
        if unsafe { IsIconic(hwnd) }.as_bool() || self.resizing.replace(true) {
            return;
        }
        self.needs_fit.set(false);
        let mut client = RECT::default();
        if unsafe { GetClientRect(hwnd, &mut client) }.is_ok()
            && client.right > 0 && client.bottom > 0
            && let Err(error) = fit_webview(self.child, &self.controller, client)
        {
            log::warn!("could not fit WebView2 during native resize: {error}");
        }
        self.resizing.set(false);
    }
}

pub(super) fn minimize(window: &Window) -> windows::core::Result<()> {
    system_command(HWND(window.hwnd() as _), SC_MINIMIZE)
}

pub(super) fn toggle_maximize(window: &Window) -> windows::core::Result<()> {
    let hwnd = HWND(window.hwnd() as _);
    let command = if unsafe { IsZoomed(hwnd) }.as_bool() { SC_RESTORE } else { SC_MAXIMIZE };
    system_command(hwnd, command)
}

fn system_command(hwnd: HWND, command: u32) -> windows::core::Result<()> {
    // Let Windows animate the standard caption command. Tao's programmatic
    // maximize also reapplies the frame styles after ShowWindow.
    unsafe { PostMessageW(Some(hwnd), WM_SYSCOMMAND, WPARAM(command as usize), LPARAM(0)) }
}

impl WindowWebview {
    pub(super) fn attach(window: &Window, webview: &WebView) -> Self {
        Self {
            hidden_for_minimize: false,
            _native_resize: NativeResize::attach(window, webview),
        }
    }

    pub(super) fn watch_home(&self, active: bool, overlap_replacement: bool) {
        if let Some(native) = &self._native_resize {
            native.state.frames.set_active(active, overlap_replacement);
        }
    }

    pub(super) fn prepare_restore(&self, opportunistic: bool, invalidate: bool, reason: Option<RestorePreviewInvalidation>) {
        if let Some(native) = &self._native_resize {
            if invalidate {
                native.state.frames.invalidate_restore_preview(reason);
            } else {
                native.state.frames.prepare_restore(opportunistic);
            }
        }
    }

    pub(super) fn suspend_frames(&self, suspended: bool) {
        if let Some(native) = &self._native_resize { native.state.frames.suspend(suspended); }
    }

    pub(super) fn parent_moved(&self, webview: &WebView) {
        // Wry doesn't install its host-window resize/move subclass for child views.
        let _ = unsafe { webview.controller().NotifyParentWindowPositionChanged() };
    }

    pub(super) fn sync(&mut self, window: &Window, webview: &WebView) -> Option<PhysicalSize<u32>> {
        if self._native_resize.as_ref().is_some_and(|native| native.state.frames.holds_child_extent()) {
            return None;
        }
        if window.is_minimized() {
            // DWM still needs the old WebView surface for the shrinking frame.
            // A minimized parent has no useful new content size.
            return None;
        }

        // A queued resize may describe the intermediate restored size, not the live client rect.
        let size = window.inner_size();
        if size.width == 0 || size.height == 0 {
            return None;
        }
        let bounds = RECT {
            left: 0,
            top: 0,
            right: size.width as i32,
            bottom: size.height as i32,
        };
        if let Err(error) = fit_webview(webview.hwnd(), &webview.controller(), bounds) {
            log::warn!("could not fit WebView2 to the main window: {error}");
        }
        if self.hidden_for_minimize {
            // Restore visibility only after applying the current geometry. Retry on the next
            // geometry or focus event if the controller does not accept the state yet.
            match unsafe { webview.controller().SetIsVisible(true) } {
                Ok(()) => self.hidden_for_minimize = false,
                Err(error) => log::warn!("could not restore WebView2 visibility: {error}"),
            }
        }
        Some(size)
    }

    pub(super) fn settle_minimize(&mut self, window: &Window, webview: &WebView) {
        if window.is_minimized() && !self.hidden_for_minimize {
            // The native transition has had the window-settle interval. Throttle
            // rendering without hiding the child HWND or erasing its last bounds.
            match unsafe { webview.controller().SetIsVisible(false) } {
                Ok(()) => self.hidden_for_minimize = true,
                Err(error) => log::warn!("could not throttle minimized WebView2: {error}"),
            }
        }
    }
}

fn fit_webview(
    child: HWND,
    controller: &ICoreWebView2Controller,
    expected: RECT,
) -> windows::core::Result<()> {
    unsafe {
        // The controller bounds are limited by its parent HWND. Resize Wry's child
        // synchronously *before* resizing the controller so it cannot retain the old
        // host extent in either direction of a maximize/restore or fullscreen transition.
        let mut current = RECT::default();
        GetClientRect(child, &mut current)?;
        if current != expected {
            SetWindowPos(child, None, 0, 0, expected.right, expected.bottom, SWP_NOACTIVATE | SWP_NOZORDER)?;
        }
        controller.Bounds(&mut current)?;
        if current != expected {
            controller.SetBounds(expected)?;
        }
        Ok(())
    }
}
