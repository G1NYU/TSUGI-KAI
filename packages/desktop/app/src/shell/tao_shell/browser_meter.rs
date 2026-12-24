//! Read only peak levels of single-process Windows render sessions belonging
//! to this WebView2 environment. No media capture, native URL loading, device
//! master meter, other-process samples, or system audio recording.
use std::sync::mpsc::{self, Receiver, SyncSender};
use std::time::{Duration, Instant};
use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Environment8;
use windows::Win32::Media::Audio::{
    AudioSessionStateActive, DEVICE_STATE_ACTIVE, IAudioSessionControl2,
    IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator, eRender,
};
use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
use windows::Win32::System::Com::{CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize};
use windows::core::Interface;
use wry::WebViewExtWindows;

const REFRESH: Duration = Duration::from_millis(500);
const MIN_POLL: Duration = Duration::from_millis(65);
const MAX_AGE: Duration = Duration::from_millis(350);

pub fn valid_request(request: &str) -> bool {
    request.len() <= 128 && request.starts_with("browser-meter-")
        && request.len() > "browser-meter-".len()
        && request.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

struct Poll {
    request: String,
    processes: Vec<u32>,
    issued: Instant,
}

pub struct BrowserMeter {
    sender: SyncSender<Poll>,
    snapshot: Option<(Instant, Vec<u32>)>,
    last_poll: Option<Instant>,
}

impl BrowserMeter {
    pub fn new(emit: impl Fn(String, Option<f64>) + Send + 'static) -> Option<Self> {
        // At most one outstanding queued sample. COM and endpoint queries
        // stay off the UI thread, and an unavailable meter cannot block audio.
        let (sender, inbox) = mpsc::sync_channel(1);
        std::thread::Builder::new().name("tsugi-browser-meter".into())
            .spawn(move || run(inbox, emit)).ok()?;
        Some(Self { sender, snapshot: None, last_poll: None })
    }

    pub fn request(&mut self, webview: &wry::WebView, request: String) {
        let now = Instant::now();
        if !valid_request(&request) || self.last_poll.is_some_and(|last| now.duration_since(last) < MIN_POLL) {
            return;
        }
        self.last_poll = Some(now);
        // GetProcessInfos is the WebView2-owned environment's process set,
        // never a list of arbitrary PIDs supplied by the renderer.
        if self.snapshot.as_ref().is_none_or(|(at, _)| now.duration_since(*at) >= REFRESH) {
            self.snapshot = Some((now, webview_processes(webview).unwrap_or_default()));
        }
        let processes = self.snapshot.as_ref().map(|(_, pids)| pids.clone()).unwrap_or_default();
        let _ = self.sender.try_send(Poll { request, processes, issued: now });
    }
}

fn webview_processes(webview: &wry::WebView) -> Option<Vec<u32>> {
    let environment = webview.environment().cast::<ICoreWebView2Environment8>().ok()?;
    let infos = unsafe { environment.GetProcessInfos() }.ok()?;
    let mut count = 0;
    unsafe { infos.Count(&mut count) }.ok()?;
    if count == 0 || count > 256 { return None; }
    let mut pids = Vec::with_capacity(count as usize);
    for index in 0..count {
        let info = unsafe { infos.GetValueAtIndex(index) }.ok()?;
        let mut pid = 0i32;
        unsafe { info.ProcessId(&mut pid) }.ok()?;
        if pid > 0 { pids.push(pid as u32); }
    }
    pids.sort_unstable();
    pids.dedup();
    Some(pids)
}

struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) { unsafe { CoUninitialize() }; }
}

struct Meter {
    control: IAudioSessionControl2,
    peak: IAudioMeterInformation,
}

// The generated GetProcessId wrapper also accepts the positive
// AUDCLNT_S_NO_SINGLE_PROCESS result. Require S_OK exactly: a shared
// cross-process session cannot prove that all of its audio belongs to us.
fn single_process_id(control: &IAudioSessionControl2) -> Option<u32> {
    let mut pid = 0u32;
    let result = unsafe {
        (Interface::vtable(control).GetProcessId)(Interface::as_raw(control), &mut pid)
    };
    (result.0 == 0 && pid != 0).then_some(pid)
}

fn owned(control: &IAudioSessionControl2, pids: &[u32]) -> bool {
    single_process_id(control).is_some_and(|pid| pids.binary_search(&pid).is_ok())
}

fn normalized_peak(value: f32) -> Option<f64> {
    value.is_finite().then(|| f64::from(value.clamp(0.0, 1.0)))
}

fn find_meters(pids: &[u32]) -> Vec<Meter> {
    if pids.is_empty() { return Vec::new(); }
    let enumerator: windows::core::Result<IMMDeviceEnumerator> =
        unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) };
    let Ok(enumerator) = enumerator else { return Vec::new(); };
    let Ok(devices) = (unsafe { enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) }) else { return Vec::new(); };
    let mut result = Vec::new();
    let count = unsafe { devices.GetCount() }.unwrap_or(0).min(32);
    for index in 0..count {
        let Ok(device) = (unsafe { devices.Item(index) }) else { continue; };
        let Ok(manager) = (unsafe { device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) }) else { continue; };
        let Ok(sessions) = (unsafe { manager.GetSessionEnumerator() }) else { continue; };
        let count = unsafe { sessions.GetCount() }.unwrap_or(0).clamp(0, 512);
        for index in 0..count {
            let Ok(session) = (unsafe { sessions.GetSession(index) }) else { continue; };
            let Ok(control) = session.cast::<IAudioSessionControl2>() else { continue; };
            if !owned(&control, pids) || unsafe { control.GetState() }.ok() != Some(AudioSessionStateActive) { continue; }
            if let Ok(peak) = session.cast::<IAudioMeterInformation>() {
                result.push(Meter { control, peak });
            }
        }
    }
    result
}

fn run(inbox: Receiver<Poll>, emit: impl Fn(String, Option<f64>)) {
    if unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_err() {
        while let Ok(poll) = inbox.recv() { emit(poll.request, None); }
        return;
    }
    let _apartment = Apartment;
    let mut meters: Vec<Meter> = Vec::new();
    let mut processes = Vec::new();
    let mut refreshed: Option<Instant> = None;
    while let Ok(poll) = inbox.recv() {
        if poll.issued.elapsed() > MAX_AGE { continue; }
        if processes != poll.processes || refreshed.is_none_or(|at| at.elapsed() >= REFRESH) {
            processes = poll.processes;
            meters = find_meters(&processes);
            refreshed = Some(Instant::now());
        }
        let level = meters.iter().filter(|meter| owned(&meter.control, &processes))
            .filter_map(|meter| unsafe { meter.peak.GetPeakValue() }.ok().and_then(normalized_peak))
            .reduce(f64::max);
        if poll.issued.elapsed() <= MAX_AGE { emit(poll.request, level); }
    }
}
