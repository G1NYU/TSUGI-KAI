//! Preserve the painted Movies & TV catalogue frame while the Windows compositor
//! changes the host extent. Neither the catalogue nor the player is reloaded.
#[path = "window_frame_guard/surface.rs"]
mod surface;
#[path = "window_frame_guard/handoff_timing.rs"]
mod handoff_timing;

use std::cell::{Cell, RefCell};

use aiostreams_desktop_core::bridge::RestorePreviewInvalidation;
use std::io::Cursor;
use std::rc::Rc;
use std::time::{Duration, Instant};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use webview2_com::{CallDevToolsProtocolMethodCompletedHandler, CapturePreviewCompletedHandler};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, ICoreWebView2, ICoreWebView2Controller,
    ICoreWebView2Controller3,
};
use windows::Win32::Foundation::{HGLOBAL, HWND};
use windows::Win32::System::Com::StructuredStorage::CreateStreamOnHGlobal;
use windows::Win32::System::Com::{IStream, STREAM_SEEK_END, STREAM_SEEK_SET};
use windows::core::{Interface, w};
use windows_sys::Win32::Foundation::{POINT, RECT, SIZE};
use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_TRANSITIONS_FORCEDISABLED};
use windows_sys::Win32::Graphics::Gdi::{
    ClientToScreen, GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetClientRect, GetForegroundWindow, GetWindowPlacement, IsIconic, IsZoomed, KillTimer,
    SC_CLOSE, SC_MAXIMIZE, SC_MINIMIZE, SC_RESTORE, SIZE_MINIMIZED, SendMessageW, SetTimer,
    WA_INACTIVE, WINDOWPLACEMENT, WM_ACTIVATE, WM_CLOSE, WM_DPICHANGED, WM_MOVE, WM_SIZE,
    WM_SYSCOMMAND, WM_TIMER, WM_WINDOWPOSCHANGED,
};

use handoff_timing::{
    COMPOSITOR_SETTLE, HANDOFF_LIMIT, HandoffAction, ProbeIdentity, ReplacementTiming,
};
use surface::Surface;

const TIMER: usize = 0x5453_4652;
const TICK: u32 = 25;
const CAPTURE_BUDGET: Duration = Duration::from_millis(240);
const PREPARED_RESTORE_AGE: Duration = Duration::from_millis(1800);
const IDLE_RESTORE_AGE: Duration = Duration::from_secs(5);
const MAX_PIXELS: usize = 20_000_000;
const MAX_ENCODED: u64 = 32 * 1024 * 1024;

fn covers_system_command(command: u32) -> bool {
    matches!(command, SC_MAXIMIZE | SC_RESTORE)
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Bounds {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

impl Bounds {
    fn width(self) -> i32 {
        self.right - self.left
    }
    fn height(self) -> i32 {
        self.bottom - self.top
    }
    fn valid(self) -> bool {
        pixels(self.width(), self.height()).is_some()
    }
}

#[derive(Clone, Copy)]
struct Request {
    wp: usize,
    lp: isize,
    source: Bounds,
    scale: f64,
    target: Bounds,
    start: Instant,
}

impl Request {
    fn command(self) -> u32 {
        self.wp as u32 & 0xfff0
    }
}

struct Transition {
    surface: Rc<Surface>,
    waiting_to_reveal: bool,
    bounds: Bounds,
    epoch: u64,
    start: Instant,
    probing: bool,
    replacement_ready: bool,
    overlap: Option<Overlap>,
    dwm_restore: Option<ScopedDwmRestore>,
}

// TSUGI normally leaves DWM transition behavior to Windows on its own HWND.
// Its only override is this covered Movies Home Restore. Drop always releases
// the override before another native command can change the window.
struct ScopedDwmRestore(HWND);
impl ScopedDwmRestore {
    fn apply(parent: HWND) -> Option<Self> {
        (Self::set(parent, 1) >= 0).then(|| Self(parent))
    }

    fn set(parent: HWND, disabled: i32) -> i32 {
        // SAFETY: parent is TSUGI's owned HWND; attribute expects one BOOL.
        unsafe { DwmSetWindowAttribute(
            parent.0, DWMWA_TRANSITIONS_FORCEDISABLED as u32,
            (&disabled as *const i32).cast(), size_of::<i32>() as u32,
        ) }
    }
}

impl Drop for ScopedDwmRestore {
    fn drop(&mut self) {
        let hr = Self::set(self.0, 0);
        log::debug!("Watch Home scoped DWM Restore: restored default={}", hr >= 0);
    }
}

struct Overlap {
    timing: ReplacementTiming,
    replacement: Option<Saved>,
}

struct Frame {
    size: SIZE,
    bgra: Vec<u8>,
}

type CaptureCompletion = Rc<Cell<Option<Box<dyn FnOnce(&State, Option<Frame>)>>>>;

#[derive(Clone)]
struct Saved {
    frame: Rc<Frame>,
    scale: f64,
}

#[derive(Clone, Copy)]
struct RestorePreview {
    source: Bounds,
    scale: f64,
    started: Instant,
    opportunistic: bool,
}
impl RestorePreview {
    fn rejection(self, source: Bounds, scale: f64) -> Option<&'static str> {
        if self.source != source {
            Some("geometry")
        } else if (self.scale - scale).abs().partial_cmp(&0.001) != Some(std::cmp::Ordering::Less) {
            Some("scale")
        } else if self.started.elapsed() > if self.opportunistic { IDLE_RESTORE_AGE } else { PREPARED_RESTORE_AGE } {
            Some("age")
        } else {
            None
        }
    }

    fn matches(self, source: Bounds, scale: f64) -> bool {
        self.rejection(source, scale).is_none()
    }
}

pub(super) struct FrameGuard(Rc<State>);

struct State {
    parent: HWND,
    controller: ICoreWebView2Controller,
    active: Cell<bool>,
    overlap_replacement: Cell<bool>,
    suspended: Cell<bool>,
    showing_restore: Cell<bool>,
    replay: Cell<bool>,
    destroyed: Cell<bool>,
    epoch: Cell<u64>,
    normal: Cell<Option<Bounds>>,
    capture: Cell<Option<u64>>,
    awaiting: Cell<Option<Request>>,
    restore_pending: Cell<Option<RestorePreview>>,
    restore_ready: RefCell<Option<(RestorePreview, Saved)>>,
    last_painted: RefCell<Option<Saved>>,
    transition: RefCell<Option<Transition>>,
}

impl FrameGuard {
    pub(super) fn new(parent: HWND, controller: ICoreWebView2Controller) -> Self {
        Self(Rc::new(State {
            parent,
            controller,
            active: Cell::new(false),
            overlap_replacement: Cell::new(false),
            suspended: Cell::new(false),
            showing_restore: Cell::new(false),
            replay: Cell::new(false),
            destroyed: Cell::new(false),
            epoch: Cell::new(0),
            normal: Cell::new(None),
            capture: Cell::new(None),
            awaiting: Cell::new(None),
            restore_pending: Cell::new(None),
            restore_ready: RefCell::new(None),
            last_painted: RefCell::new(None),
            transition: RefCell::new(None),
        }))
    }

    pub(super) fn set_active(&self, active: bool, overlap_replacement: bool) {
        self.0.active.set(active);
        self.0.overlap_replacement.set(active && overlap_replacement);
        if active {
            self.0.remember_normal();
            if self.0.normal.get().is_none() {
                self.0.normal.set(restored_client(self.0.parent));
            }
        } else {
            self.0.clear(true);
        }
    }

    pub(super) fn invalidate_restore_preview(&self, reason: Option<RestorePreviewInvalidation>) {
        let state = &self.0;
        if !state.overlap_replacement.get() || state.awaiting.get().is_some()
            || state.transition.borrow().is_some()
        {
            return;
        }
        let ready = state.restore_ready.borrow_mut().take();
        let pending = state.restore_pending.take();
        if ready.is_some() || pending.is_some() {
            log::debug!(
                "Watch Home Restore reason: renderer={reason:?}; cached_age_ms={:?}; pending_age_ms={:?}",
                ready.as_ref().map(|(r, _)| r.started.elapsed().as_millis()),
                pending.map(|r| r.started.elapsed().as_millis()),
            );
        }
        if pending.is_some() {
            state.next_epoch();
            state.capture.set(None);
        }
    }

    pub(super) fn prepare_restore(&self, opportunistic: bool) {
        let state = &self.0;
        if (opportunistic && !state.overlap_replacement.get())
            || !state.enabled() || state.capture.get().is_some() || state.awaiting.get().is_some()
            || state.transition.borrow().is_some()
            || unsafe { IsZoomed(state.parent.0) == 0 || IsIconic(state.parent.0) != 0
                || GetForegroundWindow() != state.parent.0 }
        {
            return;
        }
        let Some(source) = client(state.parent) else { return };
        let request = RestorePreview { source, scale: state.scale(), started: Instant::now(), opportunistic };
        if state.restore_ready.borrow().as_ref().is_some_and(|(ready, _)| {
            ready.matches(source, request.scale)
                && (!opportunistic || ready.started.elapsed() < Duration::from_secs(3))
        }) {
            return;
        }
        let epoch = state.next_epoch();
        state.restore_pending.set(Some(request));
        if !state.capture_frame(epoch, source, move |state, frame| {
            state.restore_pending.set(None);
            let fresh = request.matches(source, state.scale()) && client(state.parent) == Some(source);
            let frame = frame.filter(|_| fresh);
            if state.awaiting.get().is_some_and(|action| {
                action.command() == SC_RESTORE && request.matches(action.source, action.scale)
            }) {
                // A fast click shares the already-running capture. It never waits
                // longer than the ordinary restore budget starting from that click.
                state.complete_request(frame);
            } else if let Some(frame) = frame {
                state.restore_ready.replace(Some((request, Saved { frame: Rc::new(frame), scale: request.scale })));
                if opportunistic {
                    log::debug!("Watch Home positioned Restore: current idle preview ready");
                }
            }
        }) {
            state.restore_pending.set(None);
        }
    }

    pub(super) fn holds_child_extent(&self) -> bool {
        self.0.showing_restore.get()
            || self.0.transition.borrow().as_ref().is_some_and(|s| s.waiting_to_reveal)
    }

    pub(super) fn suspend(&self, suspended: bool) {
        self.0.suspended.set(suspended);
        if suspended {
            self.0.clear(true);
        }
    }

    pub(super) fn shutdown(&self) {
        self.0.destroyed.set(true);
        self.0.clear(false);
    }

    pub(super) fn message(&self, msg: u32, wp: usize, lp: isize) -> bool {
        let state = &self.0;
        match msg {
            WM_TIMER if wp == TIMER => {
                state.tick();
                return true;
            }
            WM_SYSCOMMAND if !state.replay.get() => match wp as u32 & 0xfff0 {
                // A shrink to the taskbar does not expose a larger client area.
                // Cancel any in-flight cover and let Windows handle it immediately,
                // without waiting for a WebView2 capture or showing a stale cover later.
                SC_CLOSE | SC_MINIMIZE => state.clear(false),
                command if state.enabled() && covers_system_command(command) => {
                    return state.request(wp, lp);
                }
                _ => {}
            },
            WM_CLOSE => state.clear(false),
            WM_ACTIVATE if (wp & 0xffff) as u32 == WA_INACTIVE && !state.replay.get() => {
                // Don't leave a non-activating owned surface over the newly active window.
                state.remove_surface();
            }
            // DefWindowProc forwards WM_SIZE from WM_WINDOWPOSCHANGED.
            // If placement is already final here, show the cover first.
            WM_WINDOWPOSCHANGED if state.enabled() => {
                state.reveal_positioned_restore();
            }
            WM_SIZE if state.enabled() => {
                if wp as u32 == SIZE_MINIMIZED {
                    // Shell-initiated minimize can bypass WM_SYSCOMMAND as well.
                    state.clear(false);
                } else {
                    // WM_SIZE arrives after Windows has positioned the parent.
                    // Paint the prepared surface before resizing its WebView child.
                    state.reveal_positioned_restore();
                    state.drop_restore_ready("window-size");
                    state.invalidate_overlap_geometry(false);
                    state.remember_normal();
                }
            }
            WM_MOVE | WM_DPICHANGED if state.enabled() => {
                state.drop_restore_ready(if msg == WM_DPICHANGED { "window-dpi" } else { "window-move" });
                state.invalidate_overlap_geometry(msg == WM_DPICHANGED);
                state.remember_normal();
            }
            _ => {}
        }
        false
    }
}

impl State {
    fn drop_restore_ready(&self, reason: &'static str) {
        let ready = self.restore_ready.borrow_mut().take();
        if self.overlap_replacement.get() && let Some((preview, _)) = ready {
            log::debug!("Watch Home Restore reason: native={reason}; cached_age_ms={}", preview.started.elapsed().as_millis());
        }
    }

    fn enabled(&self) -> bool {
        self.active.get() && !self.suspended.get() && !self.destroyed.get()
    }

    fn remember_normal(&self) {
        if self.enabled()
            && !self.replay.get()
            && self.transition.borrow().is_none()
            && unsafe { IsZoomed(self.parent.0) == 0 && IsIconic(self.parent.0) == 0 }
            && let Some(bounds) = client(self.parent)
        {
            self.normal.set(Some(bounds));
        }
    }

    fn request(self: &Rc<Self>, wp: usize, lp: isize) -> bool {
        let command = wp as u32 & 0xfff0;
        if unsafe { IsIconic(self.parent.0) } != 0 {
            return false; // The native resize hook handles the restored client extent.
        }
        if self
            .awaiting
            .get()
            .is_some_and(|request| request.command() == command)
        {
            return true;
        }
        if let Some(prior) = self.awaiting.take() {
            self.forward(prior);
        }
        // A reversal must not inherit the previous Restore's DWM state.
        let prior_dwm = self.transition.borrow_mut().as_mut().and_then(|state| state.dwm_restore.take());
        drop(prior_dwm);

        if unsafe { GetForegroundWindow() } != self.parent.0 {
            return false;
        }
        let Some(source) = client(self.parent) else {
            return false;
        };
        let zoomed = unsafe { IsZoomed(self.parent.0) } != 0;
        let Some(target) = (match command {
            SC_MAXIMIZE if !zoomed => monitor_work_area(self.parent),
            SC_RESTORE if zoomed => self.normal.get().or_else(|| restored_client(self.parent)),
            _ => return false,
        }) else {
            return false;
        };
        let request = Request {
            wp,
            lp,
            source,
            target,
            scale: self.scale(),
            start: Instant::now(),
        };
        if command == SC_RESTORE {
            let ready = self.restore_ready.borrow_mut().take();
            if self.overlap_replacement.get() {
                let pending = self.restore_pending.get();
                let cached = ready.as_ref().map(|(r, _)| r.rejection(source, request.scale).unwrap_or("ready")).unwrap_or("absent");
                let pending = pending.map(|r| r.rejection(source, request.scale).unwrap_or("ready")).unwrap_or("absent");
                log::debug!("Watch Home Restore reason: click cached={cached}; pending={pending}; capturing={}", self.capture.get().is_some());
            }
            if let Some((preview, saved)) = ready
                && preview.matches(request.source, request.scale)
            {
                log::debug!("Watch Home positioned Restore: prepared source reused");
                self.cover(&saved.frame, saved.scale, request);
                self.forward(request);
                return true;
            }
        }
        if !self.start_timer() {
            return false;
        }
        self.awaiting.set(Some(request));
        if command == SC_RESTORE && self.restore_pending.get().is_some_and(|pending| pending.matches(source, request.scale)) {
            return true;
        }
        let next = self.next_epoch();
        if self.capture.get().is_some()
            || !self.capture_frame(next, source, |state, frame| {
                state.complete_request(frame);
            })
        {
            self.complete_request(None);
        }
        true
    }

    fn complete_request(&self, frame: Option<Frame>) {
        let Some(request) = self.awaiting.take() else {
            return;
        };
        if self.enabled() && unsafe { GetForegroundWindow() } == self.parent.0 {
            let frame = if let Some(frame) = frame {
                let saved = Saved {
                    frame: Rc::new(frame),
                    scale: request.scale,
                };
                self.last_painted.replace(Some(saved.clone()));
                Some(saved)
            } else {
                // A maximized preview can miss the time budget. Preserve the last
                // complete frame from this same catalogue rather than exposing the
                // stale/clipped parent while Windows restores or shrinks it.
                let saved = self.last_painted.borrow().clone();
                log::debug!(
                    "Watch frame guard: using retained frame={}; command={:#x}; source={}x{}",
                    saved.is_some(),
                    request.command(),
                    request.source.width(),
                    request.source.height()
                );
                saved
            };
            if let Some(saved) = frame {
                self.cover(&saved.frame, saved.scale, request);
            }
        }
        self.forward(request);
    }

    fn forward(&self, request: Request) {
        // The asynchronous preview has returned to the UI thread. Re-enter the actual
        // native command once; do not replace it with a synthetic browser click.
        self.replay.set(true);
        unsafe {
            SendMessageW(self.parent.0, WM_SYSCOMMAND, request.wp, request.lp);
        }
        self.replay.set(false);
        // Some window managers complete placement without a distinct WM_SIZE.
        // Never show a second window over a parent that stayed maximized.
        self.reveal_positioned_restore();
        let unpositioned = self.transition.borrow().as_ref().is_some_and(|s| s.waiting_to_reveal);
        if unpositioned {
            log::debug!("Watch Home positioned Restore: discarded unmatched target");
            self.remove_surface();
        }
    }

    fn reveal_positioned_restore(&self) {
        let surface = {
            let mut slot = self.transition.borrow_mut();
            let Some(state) = slot.as_mut().filter(|s| s.waiting_to_reveal) else {
                return;
            };
            if unsafe { IsZoomed(self.parent.0) != 0 || IsIconic(self.parent.0) != 0 }
                || client(self.parent) != Some(state.bounds)
            {
                return;
            }
            state.waiting_to_reveal = false;
            Rc::clone(&state.surface)
        };
        // ShowWindow may dispatch messages synchronously. Release the state's
        // borrow before entering Win32 and keep the surface alive for the call.
        self.showing_restore.set(true);
        surface.reveal();
        self.showing_restore.set(false);
        log::debug!("Watch Home positioned Restore: revealed at target");
    }

    fn cover(&self, frame: &Frame, scale: f64, request: Request) {
        let bounds = request.target;
        if !self.start_timer() {
            return;
        }
        if let Some(surface) = Surface::show(self.parent.0, frame, bounds, scale, self.scale()) {
            let wants_scoped = request.command() == SC_RESTORE && self.overlap_replacement.get();
            let dwm_restore = wants_scoped.then(|| ScopedDwmRestore::apply(self.parent)).flatten();
            let scoped = dwm_restore.is_some();
            if wants_scoped {
                log::debug!("Watch Home scoped DWM Restore: applied={scoped}");
            }
            let waiting_to_reveal = scoped;
            if !waiting_to_reveal {
                surface.reveal();
            }
            log::debug!(
                "Watch Home frame guard presented {}×{}",
                bounds.width(),
                bounds.height()
            );
            let epoch = self.next_epoch();
            self.transition.replace(Some(Transition {
                surface: Rc::new(surface),
                waiting_to_reveal,
                bounds,
                epoch,
                start: Instant::now(),
                probing: false,
                replacement_ready: false,
                overlap: self.overlap_replacement.get().then(|| Overlap {
                    timing: if scoped { ReplacementTiming::scoped_restore() }
                            else { ReplacementTiming::new(request.command() == SC_RESTORE) },
                    replacement: None,
                }),
                dwm_restore,
            }));
        }
    }

    fn tick(self: &Rc<Self>) {
        if let Some(request) = self.awaiting.get() {
            if request.start.elapsed() >= CAPTURE_BUDGET {
                self.restore_pending.set(None);
                self.next_epoch();
                self.complete_request(None);
            }
            return;
        }

        if self.transition.borrow().as_ref().is_some_and(|state| state.overlap.is_some()) {
            self.tick_overlap();
            return;
        }

        let mut retired = None;
        let next = {
            let mut slot = self.transition.borrow_mut();
            if let Some(state) = slot.as_mut() {
                let elapsed = state.start.elapsed();
                if (state.replacement_ready && !state.surface.accepts_press())
                    || elapsed >= HANDOFF_LIMIT
                {
                    // Fail open if WebView2 stops answering, or if Windows changes the
                    // expected size mid-transition. Never trap input under stale pixels.
                    retired = slot.take();
                    None
                } else if elapsed >= COMPOSITOR_SETTLE
                    && !state.probing
                    && self.capture.get().is_none()
                {
                    let actual = client(self.parent);
                    if actual.is_some_and(|actual| actual != state.bounds) {
                        retired = slot.take();
                        None
                    } else {
                        state.probing = true;
                        Some((state.epoch, state.bounds))
                    }
                } else {
                    return;
                }
            } else {
                None
            }
        };
        drop(retired);
        if let Some((epoch, bounds)) = next {
            if !self.capture_frame(epoch, bounds, move |state, frame| {
                let ready = frame.is_some();
                if let Some(transition) = state.transition.borrow_mut().as_mut()
                    && transition.epoch == epoch
                {
                    transition.probing = false;
                    transition.replacement_ready = ready;
                    if let Some(frame) = frame {
                        state.last_painted.replace(Some(Saved {
                            frame: Rc::new(frame),
                            scale: state.scale(),
                        }));
                    }
                }
            }) && let Some(transition) = self.transition.borrow_mut().as_mut()
            {
                transition.probing = false;
            }
        } else {
            unsafe {
                KillTimer(self.parent.0, TIMER);
            }
            self.remember_normal();
        }
    }

    fn invalidate_overlap_geometry(&self, dpi_changed: bool) {
        let bounds = self.transition.borrow().as_ref().and_then(|state| {
            state.overlap.as_ref().map(|_| state.bounds)
        });
        if let Some(bounds) = bounds
            && (dpi_changed || client(self.parent) != Some(bounds))
            && let Some(overlap) = self.transition.borrow_mut().as_mut().and_then(|s| s.overlap.as_mut())
        {
            overlap.timing.geometry_changed();
            overlap.replacement = None;
        }
    }

    fn replacement_geometry_is_current(&self, bounds: Bounds) -> bool {
        if client(self.parent) != Some(bounds) {
            return false;
        }
        // The parent can already report its destination while WebView2 is still
        // sized to the old client. Only start/accept a probe once both agree.
        let mut renderer = windows::Win32::Foundation::RECT::default();
        unsafe { self.controller.Bounds(&mut renderer) }.is_ok()
            && renderer.left == 0
            && renderer.top == 0
            && renderer.right == bounds.width()
            && renderer.bottom == bounds.height()
    }

    fn tick_overlap(self: &Rc<Self>) {
        let Some((epoch, bounds)) = self.transition.borrow().as_ref().map(|s| (s.epoch, s.bounds)) else {
            return;
        };
        // Query live geometry without holding a RefCell borrow across a COM call.
        let current = self.replacement_geometry_is_current(bounds);
        let mut retired = None;
        let next = {
            let mut slot = self.transition.borrow_mut();
            let Some(state) = slot.as_mut().filter(|s| s.epoch == epoch && s.bounds == bounds) else {
                return;
            };
            let Some(overlap) = state.overlap.as_mut() else { return };
            let elapsed = state.start.elapsed();
            let current = current && self.epoch.get() == epoch;
            if !current && (overlap.timing.probing() || overlap.replacement.is_some()) {
                // Invalidate a pending completion or a previously valid frame
                // when the live window moves off target between timer ticks.
                overlap.timing.geometry_changed();
                overlap.replacement = None;
            }
            match overlap.timing.action(
                elapsed,
                current,
                overlap.replacement.is_some(),
                state.surface.accepts_press(),
                self.capture.get().is_some(),
            ) {
                HandoffAction::Wait => return,
                HandoffAction::Probe => {
                    let token = overlap.timing.begin(epoch, elapsed);
                    log::debug!("Watch Home overlap probe at {} ms", elapsed.as_millis());
                    Some(token)
                }
                HandoffAction::Handoff => {
                    // This is the first point an early PNG may replace the
                    // retained frame. The native dwell, geometry and press
                    // checks are still required at retirement, not only callback.
                    self.last_painted.replace(overlap.replacement.take());
                    log::debug!("Watch Home overlap handoff at {} ms", elapsed.as_millis());
                    retired = slot.take();
                    None
                }
                HandoffAction::Timeout => {
                    // Keep the existing hard fail-open so a persistent mismatch,
                    // missing callback or held pointer cannot trap the window.
                    log::debug!("Watch Home overlap fail-open at {} ms", elapsed.as_millis());
                    retired = slot.take();
                    None
                }
            }
        };
        drop(retired);
        if let Some(token) = next {
            if !self.capture_frame(epoch, bounds, move |state, frame| {
                state.complete_overlap_probe(token, bounds, frame);
            }) {
                self.complete_overlap_probe(token, bounds, None);
            }
        } else {
            unsafe { KillTimer(self.parent.0, TIMER); }
            self.remember_normal();
        }
    }

    fn complete_overlap_probe(&self, token: ProbeIdentity, bounds: Bounds, frame: Option<Frame>) {
        // Recheck after read/decode as well as right before handoff. A PNG alone
        // does not prove the owning HWND is still using the captured geometry.
        let current = self.replacement_geometry_is_current(bounds);
        let scale = self.scale();
        let mut slot = self.transition.borrow_mut();
        if let Some(state) = slot.as_mut().filter(|s| s.epoch == token.epoch && s.bounds == bounds)
            && let Some(overlap) = state.overlap.as_mut()
        {
            let eligible = current && self.epoch.get() == token.epoch;
            if overlap.timing.complete(token, state.epoch, eligible) {
                overlap.replacement = frame.map(|frame| Saved { frame: Rc::new(frame), scale });
                log::debug!(
                    "Watch Home overlap probe {} at {} ms",
                    if overlap.replacement.is_some() { "accepted" } else { "rejected" },
                    state.start.elapsed().as_millis(),
                );
            }
        }
    }

    fn remove_surface(&self) {
        let retired = self.transition.borrow_mut().take();
        drop(retired);
    }

    fn start_timer(&self) -> bool {
        unsafe { SetTimer(self.parent.0, TIMER, TICK, None) != 0 }
    }

    fn next_epoch(&self) -> u64 {
        let next = self.epoch.get().wrapping_add(1);
        self.epoch.set(next);
        next
    }

    fn clear(&self, finish_native_action: bool) {
        self.next_epoch();
        self.restore_pending.set(None);
        self.drop_restore_ready("reset");
        self.remove_surface();
        unsafe {
            KillTimer(self.parent.0, TIMER);
        }
        if let Some(request) = self.awaiting.take()
            && finish_native_action
        {
            self.forward(request);
        }
    }

    fn scale(&self) -> f64 {
        let mut zoom = 1.;
        let mut raster = 1.;
        unsafe {
            let _ = self.controller.ZoomFactor(&mut zoom);
            if let Ok(controller3) = self.controller.cast::<ICoreWebView2Controller3>() {
                let _ = controller3.RasterizationScale(&mut raster);
            }
        }
        (zoom * raster).clamp(0.5, 6.)
    }

    fn capture_frame(
        self: &Rc<Self>,
        epoch: u64,
        bounds: Bounds,
        completed: impl FnOnce(&State, Option<Frame>) + 'static,
    ) -> bool {
        let Ok(core) = (unsafe { self.controller.CoreWebView2() }) else {
            return false;
        };
        let completed: CaptureCompletion = Rc::new(Cell::new(Some(Box::new(completed))));
        // Only Movies & TV Home opts into overlapped handoff. Preserve the
        // existing capture path for Discover and keep the same exact-frame gate.
        if self.overlap_replacement.get()
            && self.capture_fast_frame(&core, epoch, bounds, completed.clone())
        {
            return true;
        }
        self.capture_preview(&core, epoch, bounds, completed)
    }

    fn capture_fast_frame(
        self: &Rc<Self>,
        core: &ICoreWebView2,
        epoch: u64,
        bounds: Bounds,
        completed: CaptureCompletion,
    ) -> bool {
        let state = Rc::downgrade(self);
        let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |result, json| {
            if let Some(state) = state.upgrade()
                && state.finish_capture(epoch)
            {
                let frame = result.ok().and_then(|_| Frame::from_screenshot(&json, bounds));
                if frame.is_none()
                    && let Ok(core) = unsafe { state.controller.CoreWebView2() }
                    && state.capture_preview(&core, epoch, bounds, completed.clone())
                {
                    // A missing, unsupported or wrongly sized PNG is not a
                    // completed capture. Give CapturePreview the remaining budget.
                    return Ok(());
                }
                if let Some(completed) = completed.take() {
                    completed(&state, frame);
                }
            }
            Ok(())
        }));
        self.capture.set(Some(epoch));
        // This is an in-process WebView2 call, not a remote debugging connection.
        if unsafe {
            core.CallDevToolsProtocolMethod(
                w!("Page.captureScreenshot"),
                w!(r#"{"format":"png","fromSurface":true,"captureBeyondViewport":false,"optimizeForSpeed":true}"#),
                &handler,
            )
        }.is_err() {
            self.capture.set(None);
            return false;
        }
        true
    }

    fn capture_preview(
        self: &Rc<Self>,
        core: &ICoreWebView2,
        epoch: u64,
        bounds: Bounds,
        completed: CaptureCompletion,
    ) -> bool {
        let Ok(stream) = (unsafe { CreateStreamOnHGlobal(HGLOBAL::default(), true) }) else {
            return false;
        };
        let callback_stream = stream.clone();
        let state = Rc::downgrade(self);
        let handler = CapturePreviewCompletedHandler::create(Box::new(move |result| {
            if let Some(state) = state.upgrade()
                && state.finish_capture(epoch)
                && let Some(completed) = completed.take()
            {
                let frame = result.ok().and_then(|_| Frame::read(&callback_stream, bounds));
                completed(&state, frame);
            }
            Ok(())
        }));
        self.capture.set(Some(epoch));
        if unsafe {
            core.CapturePreview(
                COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
                &stream,
                &handler,
            )
        }
        .is_err()
        {
            self.capture.set(None);
            return false;
        }
        true
    }

    fn finish_capture(&self, epoch: u64) -> bool {
        if self.capture.get() != Some(epoch) {
            return false;
        }
        self.capture.set(None);
        self.enabled() && self.epoch.get() == epoch
    }
}

fn pixels(width: i32, height: i32) -> Option<usize> {
    (width > 0 && height > 0).then_some(())?;
    let count = (width as usize).checked_mul(height as usize)?;
    (count <= MAX_PIXELS).then_some(count)
}

fn client(parent: HWND) -> Option<Bounds> {
    let (mut client, mut origin) = (RECT::default(), POINT::default());
    unsafe {
        if GetClientRect(parent.0, &mut client) == 0 || ClientToScreen(parent.0, &mut origin) == 0 {
            return None;
        }
    }
    let b = Bounds {
        left: origin.x,
        top: origin.y,
        right: origin.x.checked_add(client.right)?,
        bottom: origin.y.checked_add(client.bottom)?,
    };
    b.valid().then_some(b)
}

fn restored_client(parent: HWND) -> Option<Bounds> {
    let mut placement = WINDOWPLACEMENT {
        length: size_of::<WINDOWPLACEMENT>() as u32,
        ..Default::default()
    };
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    unsafe {
        let monitor = MonitorFromWindow(parent.0, MONITOR_DEFAULTTONEAREST);
        if GetWindowPlacement(parent.0, &mut placement) == 0
            || monitor.is_null()
            || GetMonitorInfoW(monitor, &mut info) == 0
        {
            return None;
        }
    }
    // A normal application window stores its restored placement in workspace
    // coordinates. Convert the taskbar inset back to physical screen coordinates.
    let x = info.rcWork.left - info.rcMonitor.left;
    let y = info.rcWork.top - info.rcMonitor.top;
    let RECT {
        left,
        top,
        right,
        bottom,
    } = placement.rcNormalPosition;
    let bounds = Bounds {
        left: left + x,
        top: top + y,
        right: right + x,
        bottom: bottom + y,
    };
    bounds.valid().then_some(bounds)
}

fn monitor_work_area(parent: HWND) -> Option<Bounds> {
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    unsafe {
        let monitor = MonitorFromWindow(parent.0, MONITOR_DEFAULTTONEAREST);
        if monitor.is_null() || GetMonitorInfoW(monitor, &mut info) == 0 {
            return None;
        }
    }
    let RECT {
        left,
        top,
        right,
        bottom,
    } = info.rcWork;
    let bounds = Bounds {
        left,
        top,
        right,
        bottom,
    };
    bounds.valid().then_some(bounds)
}

impl Frame {
    fn from_screenshot(response: &str, bounds: Bounds) -> Option<Self> {
        if response.len() > (MAX_ENCODED as usize).div_ceil(3) * 4 + 128 {
            return None;
        }
        #[derive(serde::Deserialize)]
        struct Screenshot<'a> {
            data: &'a str,
        }
        let screenshot: Screenshot<'_> = serde_json::from_str(response).ok()?;
        let bytes = STANDARD.decode(screenshot.data).ok()?;
        if bytes.len() as u64 > MAX_ENCODED {
            return None;
        }
        Self::decode(&bytes, bounds.width(), bounds.height())
    }

    fn read(stream: &IStream, bounds: Bounds) -> Option<Self> {
        let mut length = 0;
        unsafe {
            stream.Seek(0, STREAM_SEEK_END, Some(&mut length)).ok()?;
            if length == 0 || length > MAX_ENCODED {
                return None;
            }
            stream.Seek(0, STREAM_SEEK_SET, None).ok()?;
        }
        let mut bytes = vec![0u8; length as usize];
        let mut count = 0;
        unsafe {
            stream
                .Read(bytes.as_mut_ptr().cast(), length as u32, Some(&mut count))
                .ok()
                .ok()?;
        }
        if count as u64 != length {
            return None;
        }
        Self::decode(&bytes, bounds.width(), bounds.height())
    }

    fn decode(bytes: &[u8], width: i32, height: i32) -> Option<Self> {
        let count = pixels(width, height)?;
        let mut decoder = png::Decoder::new(Cursor::new(bytes));
        decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
        let mut reader = decoder.read_info().ok()?;
        if reader.info().width as i32 != width || reader.info().height as i32 != height {
            return None;
        }
        let mut image = vec![0; reader.output_buffer_size()];
        let info = reader.next_frame(&mut image).ok()?;
        let channels = match info.color_type {
            png::ColorType::Rgb => 3,
            png::ColorType::Rgba => 4,
            _ => return None,
        };
        let image = image.get(..info.buffer_size())?;
        if image.len() != count * channels {
            return None;
        }
        let mut bgra = Vec::with_capacity(count * 4);
        for px in image.chunks_exact(channels) {
            // The Movies Home frame is opaque. Don't present an empty transparent
            // capture as a successful replacement.
            if channels == 4 && px[3] < 255 {
                return None;
            }
            bgra.extend_from_slice(&[px[2], px[1], px[0], 255]);
        }
        Some(Self {
            size: SIZE {
                cx: width,
                cy: height,
            },
            bgra,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn minimize_passes_through_without_a_frame_capture() {
        assert!(!covers_system_command(SC_MINIMIZE));
        assert!(!covers_system_command(SC_CLOSE));
        assert!(covers_system_command(SC_MAXIMIZE));
        assert!(covers_system_command(SC_RESTORE));
    }

    #[test]
    fn prepared_frame_is_bound_to_its_window_geometry_scale_and_age() {
        let source = Bounds { left: 10, top: 20, right: 1210, bottom: 820 };
        let valid = RestorePreview { source, scale: 1.25, started: Instant::now(), opportunistic: false };
        assert!(valid.matches(source, 1.25));
        assert!(!valid.matches(source, 1.5));
        assert!(!valid.matches(Bounds { left: 11, ..source }, 1.25));
        let stale = RestorePreview { started: Instant::now() - PREPARED_RESTORE_AGE - Duration::from_millis(20), ..valid };
        let still_idle = RestorePreview { opportunistic: true, ..stale };
        assert!(still_idle.matches(source, 1.25));
        let expired_idle = RestorePreview { started: Instant::now() - IDLE_RESTORE_AGE - Duration::from_millis(20), ..still_idle };
        assert!(!expired_idle.matches(source, 1.25));
        assert!(!stale.matches(source, 1.25));
    }

    fn rgba_png(alpha: u8) -> Vec<u8> {
        let mut bytes = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut bytes, 2, 1);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            encoder
                .write_header()
                .unwrap()
                .write_image_data(&[24, 50, 80, 255, 7, 9, 8, alpha])
                .unwrap();
        }
        bytes
    }

    #[test]
    fn only_a_complete_matching_frame_can_replace_the_live_view() {
        let bytes = rgba_png(255);
        let frame = Frame::decode(&bytes, 2, 1).unwrap();
        assert_eq!(frame.bgra, [80, 50, 24, 255, 8, 9, 7, 255]);
        assert!(Frame::decode(&bytes, 1, 2).is_none());
        assert!(Frame::decode(&bytes[..22], 2, 1).is_none());
        assert!(Frame::decode(&rgba_png(0), 2, 1).is_none());
        assert!(Frame::decode(&bytes, 7680, 4320).is_none());
    }

    #[test]
    fn speed_optimized_screenshot_requires_a_valid_opaque_png_at_the_expected_size() {
        let bounds = Bounds { left: 10, top: 20, right: 12, bottom: 21 };
        let message = |bytes: Vec<u8>| serde_json::json!({ "data": STANDARD.encode(bytes) }).to_string();
        let opaque = message(rgba_png(255));
        let frame = Frame::from_screenshot(&opaque, bounds).unwrap();
        assert_eq!(frame.bgra, [80, 50, 24, 255, 8, 9, 7, 255]);
        assert!(Frame::from_screenshot(&opaque, Bounds { right: 13, ..bounds }).is_none());
        assert!(Frame::from_screenshot(&message(rgba_png(0)), bounds).is_none());
        assert!(Frame::from_screenshot(r#"{"data":"%%%%"}"#, bounds).is_none());
        assert!(Frame::from_screenshot(r#"{"error":"unsupported"}"#, bounds).is_none());
    }
}
