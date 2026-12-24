//! Audio-only playback, separate from the video player's mpv handle.
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use crate::bridge::Outbound;
use crate::mpv::{Event, Kind, Mpv};
use crate::music_gapless::{self, Gapless};
use crate::music_resolver::{PlaybackTransport, PlaybackTransfer};
use crate::music_stream::{self, Source};
use crate::player::Emit;

mod output;
pub use output::{AudioOutput, AudioOutputDevice};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ReplayGain {
    #[default]
    Off,
    Track,
    Album,
}

impl ReplayGain {
    fn option(self) -> &'static str {
        match self {
            Self::Off => "no",
            Self::Track => "track",
            Self::Album => "album",
        }
    }
}

#[derive(Clone)]
struct AudioOptions {
    volume: f64,
    replay_gain: ReplayGain,
    output: AudioOutput,
}

pub enum Command {
    Load {
        request: String,
        url: String,
        volume: f64,
        replay_gain: ReplayGain,
        output: AudioOutput,
        fade_from: Option<String>,
        fade_epoch: u32,
    },
    Outputs { request: String },
    Prefetch {
        request: String,
        url: Option<String>,
        crossfade_seconds: u8,
        fade_epoch: u32,
        gapless_epoch: u32,
    },
    Control {
        request: String,
        action: String,
        value: f64,
    },
    #[cfg(all(windows, feature = "resident-music-experiment"))]
    Warm,
    #[cfg(windows)]
    CheckUpdateIdle(Sender<bool>),
    Stop,
}

pub struct MusicAudio {
    sender: Option<Sender<Command>>,
    worker: Option<JoinHandle<()>>,
}

impl MusicAudio {
    pub fn new(library: PathBuf, emit: Emit) -> Result<Self, String> {
        let (sender, inbox) = mpsc::channel();
        let worker = std::thread::Builder::new()
            .name("tsugi-music-audio".into())
            .spawn(move || run(&library, &emit, &inbox))
            .map_err(|_| "Could not start native music engine.".to_string())?;
        Ok(Self {
            sender: Some(sender),
            worker: Some(worker),
        })
    }

    #[cfg(windows)]
    pub fn idle_for_update(&self) -> bool {
        let (reply, result) = mpsc::channel();
        self.send(Command::CheckUpdateIdle(reply))
            && result.recv_timeout(Duration::from_millis(250)) == Ok(true)
    }

    pub fn send(&self, command: Command) -> bool {
        self.sender
            .as_ref()
            .is_some_and(|sender| sender.send(command).is_ok())
    }
}

impl Drop for MusicAudio {
    fn drop(&mut self) {
        self.sender.take();
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

fn allowed_url(value: &str) -> bool {
    if value.len() > 16384 || value.contains('\0') {
        return false;
    }
    let Ok(url) = url::Url::parse(value) else {
        return false;
    };
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port_or_known_default() == Some(443)
        && url
            .host_str()
            .is_some_and(|host| host == "googlevideo.com" || host.ends_with(".googlevideo.com"))
}

fn probe_status(status: u16) -> &'static str {
    match status {
        200 | 206 => "HTTPS stream responds; native decoder or transport failed.",
        401 => "The stream server requires authorization (HTTP 401).",
        403 => "The stream server refused access (HTTP 403).",
        404 => "The stream is not available (HTTP 404).",
        410 => "The stream has expired or been removed (HTTP 410).",
        416 => "The stream rejected the byte range (HTTP 416).",
        429 => "The stream server is rate limiting playback (HTTP 429).",
        300..=399 => "The stream server returned a redirect.",
        500..=599 => "The stream server returned a server error.",
        _ => "The stream server returned an unexpected HTTP status.",
    }
}

// Recognize only fixed categories; never return a raw log, URL or query.
fn classify_log(text: &str) -> Option<&'static str> {
    let line = text.to_ascii_lowercase();
    for (code, phrase) in [
        (401, "401 unauthorized"),
        (403, "403 forbidden"),
        (404, "404 not found"),
        (410, "410 gone"),
        (416, "416 range"),
        (429, "429 too many requests"),
    ] {
        if line.contains(phrase)
            || line.contains(&format!("http error {code}"))
            || line.contains(&format!("response code: {code}"))
            || line.contains(&format!("returned error: {code}"))
        {
            return Some(probe_status(code));
        }
    }
    if line.contains("certificate") || line.contains("tls handshake") {
        return Some("Native audio HTTPS certificate or TLS handshake failed.");
    }
    if line.contains("audio device") || line.contains("audio output") {
        return Some("Native audio output could not initialize.");
    }
    if line.contains("decoder") || line.contains("unrecognized file format") {
        return Some("Native audio could not decode the returned media.");
    }
    None
}

fn report(
    emit: &Emit,
    request: &str,
    status: &str,
    position: f64,
    duration: f64,
    error: Option<&str>,
) {
    emit(Outbound::MusicAudioState {
        request: request.to_string(),
        status: status.to_string(),
        position,
        duration,
        error: error.map(String::from),
    });
}

// Sample only after actual decoder progress. The container values may be
// absent; never derive encoded bit depth from the decoder output format.
fn decoder_format(request: &str, mpv: &Mpv) -> Outbound {
    let codec = mpv.get_property("current-tracks/audio/codec", Kind::String)
        .and_then(|value| value.as_str().map(str::to_owned))
        .filter(|value| !value.is_empty() && value.len() <= 64
            && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.')));
    let number = |name, min: f64, max: f64| {
        mpv.get_property(name, Kind::Double).and_then(|value| value.as_f64())
            .filter(|value| value.is_finite() && *value >= min && *value <= max)
            .map(|value| value.round() as u32)
    };
    Outbound::MusicAudioFormat {
        request: request.to_owned(),
        codec,
        sample_rate: number("current-tracks/audio/demux-samplerate", 8000.0, 768000.0)
            .or_else(|| number("audio-params/samplerate", 8000.0, 768000.0)),
        bitrate: number("current-tracks/audio/demux-bitrate", 1000.0, 50000000.0)
            .or_else(|| number("audio-bitrate", 1000.0, 50000000.0)),
        channels: number("audio-params/channel-count", 1.0, 32.0),
    }
}

fn fail(emit: &Emit, request: &str, message: &str) {
    // Never log a signed stream URL or raw network diagnostic.
    log::warn!("native music: {message}");
    report(emit, request, "error", 0.0, 0.0, Some(message));
}

// The bridge sends a closed numeric enum, never arbitrary filter strings.
const METER_FLAG: u8 = 8;
const METER_PROPERTY: &str = "af-metadata/tsugi-meter/by-key/lavfi.astats.Overall.RMS_level";
fn dsp_mode(value: f64) -> Option<u8> {
    if !value.is_finite() || value.fract() != 0.0 || !(0.0..=13.0).contains(&value) { return None; }
    let mode = value as u8;
    (mode & 7 <= 5).then_some(mode)
}
fn dsp_filters(mode: u8) -> String {
    let gains = match mode & 7 {
        2 => Some((2, 0, -1)),
        3 => Some((5, -1, -1)),
        4 => Some((-1, 3, 1)),
        5 => Some((-1, 0, 4)),
        _ => None,
    };
    let mut filters = Vec::new();
    if let Some((low, mid, high)) = gains {
        filters.push(format!("@tsugi-eq:lavfi=[volume=-6dB,bass=f=140:g={low},equalizer=f=1100:t=q:w=0.8:g={mid},treble=f=6500:g={high}]"));
    }
    if mode & METER_FLAG != 0 {
        filters.push("@tsugi-meter:astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level".into());
    }
    filters.join(",")
}
fn meter_level(value: &str) -> Option<f64> {
    if value == "-inf" { return Some(0.0); }
    let db: f64 = value.parse().ok()?;
    db.is_finite().then(|| ((db + 55.0) / 55.0).clamp(0.0, 1.0))
}

#[cfg(all(test, windows, target_arch = "x86_64", feature = "direct-music-experiment"))]
pub(crate) fn prepare_direct_test_decoder(library: &Path) -> Result<Mpv, String> {
    Session::prepare_decoder(library)
}

const PAUSE_FADE: Duration = Duration::from_millis(150);

#[derive(Clone, Copy, PartialEq, Eq)]
enum FadeIntent { Pause, Stop }

struct ManualFade {
    intent: FadeIntent,
    started: Instant,
    volume: f64,
}

impl ManualFade {
    fn gain(&self, now: Instant) -> f64 {
        let progress = now.duration_since(self.started).as_secs_f64() / PAUSE_FADE.as_secs_f64();
        self.volume * (1.0 - progress.min(1.0))
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct GaplessTarget {
    owner: String,
    url: String,
    epoch: u32,
}

struct Session {
    // Field order matters: destroy mpv before the registered callback context.
    mpv: Mpv,
    gapless: Option<Gapless<GaplessTarget>>,
    gapless_boundary: Option<Instant>,
    gapless_transitioned: bool,
    source: Arc<Source>,
    request: String,
    started: Instant,
    request_started: Instant,
    decoder_started: Instant,
    first_audio_reported: bool,
    format_reported: bool,
    loaded: bool,
    position: f64,
    duration: f64,
    last_report: Instant,
    failure: Option<&'static str>,
    finished: bool,
    drained: bool,
    timing_reported: bool,
    cache_key: Option<String>,
    cache_recorded: bool,
    replay_gain: ReplayGain,
    manual_fade: Option<ManualFade>,
    output: Option<output::Guard>,
    stopped: bool,
    dsp: u8,
    last_meter: Instant,
}

impl Session {
    // Initialize a private, idle decoder without any source or callback.
    // A cold Windows YouTube request can do this while its child transport
    // extracts the media, instead of serializing it after the first bytes.
    fn prepare_decoder(library: &Path) -> Result<Mpv, String> {
        let mpv = Mpv::new(
            library,
            &[
                ("config", "no"),
                ("idle", "yes"),
                ("keep-open", "no"),
                ("force-window", "no"),
                ("vid", "no"),
                ("vo", "null"),
                ("audio-display", "no"),
                ("ytdl", "no"),
                ("load-scripts", "no"),
                ("input-default-bindings", "no"),
                ("network-timeout", "12"),
                ("tls-verify", "yes"),
                ("audio-client-name", "Tsugi"),
                // CI must exercise real decoding without requiring a physical audio device.
                #[cfg(test)]
                ("ao", "null"),
            ],
        )?;
        mpv.request_log_messages("warn")?;
        Ok(mpv)
    }

    fn new(
        library: &Path,
        request: String,
        source: Arc<Source>,
        options: AudioOptions,
        request_started: Instant,
        start_paused: bool,
    ) -> Result<Self, String> {
        let decoder_started = Instant::now();
        let mpv = Self::prepare_decoder(library)?;
        Self::open_decoder(mpv, request, source, options, request_started, decoder_started, start_paused)
    }

    fn open_decoder(
        mpv: Mpv,
        request: String,
        source: Arc<Source>,
        options: AudioOptions,
        request_started: Instant,
        decoder_started: Instant,
        start_paused: bool,
    ) -> Result<Self, String> {
        // The Arc allocation remains stable across Session moves. Keep the
        // decoder in a local declared after source, so an error destroys it
        // before the callback context is dropped.
        let mpv = mpv;
        let output = output::Guard::bind(&mpv, &options.output)?;
        mpv.set_property("volume", &(options.volume.clamp(0.0, 1.0) * 100.0).to_string())?;
        if options.replay_gain != ReplayGain::Off {
            mpv.set_property("replaygain", options.replay_gain.option())?;
        }
        if start_paused { mpv.set_property("pause", "yes")?; }
        let gapless = if cfg!(windows) && options.output == AudioOutput::default()
            && music_gapless::OPTIONS.iter().all(|(key,value)| mpv.set_property(key,value).is_ok())
        {
            // SAFETY: Session subsequently drops mpv before its registered slots.
            Some(unsafe { Gapless::attach(&mpv, source.clone())? })
        } else {
            // SAFETY: source is created before mpv and lives after it in Session.
            unsafe { music_stream::register(&mpv, &source)? };
            None
        };
        let now = Instant::now();
        let session = Self {
            mpv,
            gapless,
            gapless_boundary: None,
            gapless_transitioned: false,
            source,
            request,
            started: now,
            request_started,
            decoder_started,
            first_audio_reported: false,
            format_reported: false,
            loaded: false,
            position: 0.0,
            duration: 0.0,
            last_report: now,
            failure: None,
            finished: false,
            drained: false,
            timing_reported: false,
            cache_key: None,
            cache_recorded: false,
            replay_gain: options.replay_gain,
            manual_fade: None,
            output,
            stopped: false,
            dsp: 0,
            last_meter: now,
        };
        if let Some(chain) = &session.gapless {
            chain.open_first(&session.mpv)?;
        } else {
            session.mpv.command(&["loadfile", "tsugi-audio://track", "replace"])?;
        }
        Ok(session)
    }

    fn invalidate_gapless(&mut self, keep: Option<&GaplessTarget>, emit: &Emit) -> bool {
        let Some(chain) = &mut self.gapless else { return true; };
        if chain.target().is_none() || chain.target() == keep { return true; }
        if chain.cancel(&self.mpv) == Ok(true) && self.gapless_boundary.is_none() { return true; }
        // A queue edit may race natural EOF; do not identify stale audio as a new track.
        self.end_without_gapless(emit);
        false
    }

    fn end_without_gapless(&mut self, emit: &Emit) {
        self.finished = true;
        report(emit, &self.request, "ended", self.duration, self.duration, None);
    }

    fn update(&mut self, emit: &Emit) -> bool {
        if self.stopped { return false; }
        if self.output.as_mut().is_some_and(|guard| !guard.healthy(&self.mpv)) {
            return self.output_lost(emit);
        }
        if let Some(message) = self.source.failure() {
            if self.stopping() { self.complete_stop(emit); }
            else { fail(emit, &self.request, message); }
            return false;
        }
        if self.update_manual_fade(Instant::now(), emit).is_err() {
            if self.stopping() { self.complete_stop(emit); }
            else { fail(emit, &self.request, "Native audio control failed."); }
            return false;
        }
        if self.stopped { return false; }
        if self.drained {
            if !self.source.transfer_verified() { return true; }
            self.finished = true;
            report(emit, &self.request, "ended", self.duration, self.duration, None);
            return false;
        }
        for _ in 0..64 {
            let Some(event) = self.mpv.wait_event(0.0, |_| false) else {
                break;
            };
            match event {
                Event::FileLoaded => {
                    if self.gapless_boundary.is_some() {
                        let handoff = self.gapless.as_mut().and_then(|chain| chain.handoff(&self.mpv).ok().flatten());
                        let Some(published) = handoff else {
                            self.end_without_gapless(emit);
                            return false;
                        };
                        self.source = published.source;
                        self.cache_key = Some(published.target.url);
                        self.cache_recorded = false;
                        self.first_audio_reported = false;
                        self.format_reported = false;
                        self.failure = None;
                        self.position = 0.0;
                        self.duration = 0.0;
                        self.last_report = Instant::now() - Duration::from_secs(1);
                        self.gapless_boundary = None;
                        self.gapless_transitioned = true;
                        log::info!("native music: gapless handoff on retained output");
                        emit(Outbound::MusicAudioGaplessTransition { request: self.request.clone(), epoch: published.target.epoch });
                    }
                    self.loaded = true;
                },
                Event::Log { prefix, level, text } => {
                    if self.output.is_some()
                        && (prefix == "ao" || prefix.starts_with("ao/"))
                        && matches!(level.as_str(), "error" | "fatal")
                    {
                        return self.output_lost(emit);
                    }
                    if let Some(message) = classify_log(&text) {
                        self.failure = Some(message);
                    }
                }
                Event::EndFile { reason, .. } => {
                    if self.stopping() {
                        self.complete_stop(emit);
                        return false;
                    }
                    if self.output.as_ref().is_some_and(|guard| !guard.present(&self.mpv)) {
                        return self.output_lost(emit);
                    }
                    if self.gapless_boundary.is_some() {
                        self.end_without_gapless(emit);
                        return false;
                    }
                    if reason == "eof" && self.loaded && self.source.failure().is_none() {
                        if self.gapless.as_ref().is_some_and(Gapless::is_armed) && self.source.transfer_verified() {
                            self.gapless_boundary = Some(Instant::now());
                            continue;
                        }
                        if !self.source.transfer_verified() {
                            self.drained = true;
                            return true;
                        }
                        self.finished = true;
                        report(
                            emit,
                            &self.request,
                            "ended",
                            self.duration,
                            self.duration,
                            None,
                        );
                    } else {
                        let message = self.source.failure().or(self.failure).unwrap_or(
                            "Native decoder could not open or complete validated audio.",
                        );
                        fail(emit, &self.request, message);
                    }
                    return false;
                }
                Event::Shutdown => {
                    if self.stopping() { self.complete_stop(emit); }
                    else { fail(emit, &self.request, "Native music engine stopped."); }
                    return false;
                }
                _ => {}
            }
        }
        if let Some(boundary) = self.gapless_boundary {
            if boundary.elapsed() < Duration::from_millis(650) { return true; }
            self.end_without_gapless(emit);
            return false;
        }
        if !self.loaded && self.started.elapsed() > Duration::from_secs(20) {
            let message = self
                .source
                .failure()
                .or(self.failure)
                .unwrap_or("Native audio timed out opening the stream.");
            fail(emit, &self.request, message);
            return false;
        }
        if self.loaded && self.dsp & METER_FLAG != 0 && self.last_meter.elapsed() >= Duration::from_millis(80) {
            if let Some(level) = self.mpv.get_property(METER_PROPERTY, Kind::String)
                .and_then(|value| value.as_str().and_then(meter_level))
            {
                emit(Outbound::MusicAudioMeter { request: self.request.clone(), level });
            }
            self.last_meter = Instant::now();
        }
        if self.loaded && self.last_report.elapsed() >= Duration::from_millis(200) {
            let number = |name| {
                self.mpv
                    .get_property(name, Kind::Double)
                    .and_then(|value| value.as_f64())
                    .filter(|value| value.is_finite() && *value >= 0.0)
            };
            let flag = |name| {
                self.mpv
                    .get_property(name, Kind::Flag)
                    .and_then(|value| value.as_bool())
                    .unwrap_or(false)
            };
            self.position = number("time-pos").unwrap_or(self.position);
            self.duration = number("duration").unwrap_or(self.duration);
            let status = if self.manual_fade.is_some() || flag("pause") {
                "paused"
            } else if flag("paused-for-cache") {
                "loading"
            } else {
                "playing"
            };
            if status == "playing" && !self.timing_reported {
                self.timing_reported = true;
                log::info!("native music: decoder ready in {} ms", self.decoder_started.elapsed().as_millis());
            }
            if status == "playing" && !self.first_audio_reported && self.position > 0.05 {
                self.first_audio_reported = true;
                // Decoder position, not a measurement of physical speaker output.
                log::info!("native music: first advancing audio position in {} ms from native load ({} ms from decoder open)",
                    self.request_started.elapsed().as_millis(), self.decoder_started.elapsed().as_millis());
            }
            report(
                emit,
                &self.request,
                status,
                self.position,
                self.duration,
                None,
            );
            if self.first_audio_reported && !self.format_reported {
                self.format_reported = true;
                emit(decoder_format(&self.request, &self.mpv));
            }
            self.last_report = Instant::now();
        }
        true
    }

    fn number(&self, name: &str) -> Option<f64> {
        self.mpv.get_property(name, Kind::Double).and_then(|value| value.as_f64())
            .filter(|value| value.is_finite() && *value >= 0.0)
    }

    fn flag(&self, name: &str) -> Option<bool> {
        self.mpv.get_property(name, Kind::Flag).and_then(|value| value.as_bool())
    }

    fn crossfade_remaining(&self) -> Option<f64> {
        if !self.loaded || !self.first_audio_reported || self.finished || self.drained
            || self.manual_fade.is_some() || self.output.is_some()
            || self.failure.is_some() || !self.source.transfer_verified() || self.source.failure().is_some()
            || self.flag("pause") != Some(false) || self.flag("paused-for-cache") == Some(true)
            || !self.cache_key.as_deref().is_some_and(crate::music_resolver::is_target)
        { return None; }
        let duration = self.number("duration")?;
        let position = self.number("time-pos")?;
        (position >= 2.0 && duration > position).then_some(duration - position)
    }

    fn configure_dsp(&mut self, value: f64, emit: &Emit) {
        let Some(mode) = dsp_mode(value) else { return; };
        if !self.loaded || self.dsp == mode { return; }
        match self.mpv.set_property("af", &dsp_filters(mode)) {
            Ok(()) => {
                self.dsp = mode;
                emit(Outbound::MusicAudioDsp { request: self.request.clone(), error: None });
            }
            Err(_) => {
                // Optional DSP must never enter the fatal transport/control path.
                let _ = self.mpv.set_property("af", &dsp_filters(self.dsp));
                emit(Outbound::MusicAudioDsp { request: self.request.clone(), error: Some("Native audio effects could not be applied.".into()) });
            }
        }
    }

    fn output_lost(&mut self, emit: &Emit) -> bool {
        if self.stopping() {
            self.complete_stop(emit);
        } else {
            let _ = self.control("pause", 1.0);
            let position = self.number("time-pos").unwrap_or(self.position);
            let duration = self.number("duration").unwrap_or(self.duration);
            report(emit, &self.request, "output-unavailable", position, duration, Some(output::UNAVAILABLE));
        }
        false
    }

    fn stopping(&self) -> bool {
        self.manual_fade.as_ref().is_some_and(|fade| fade.intent == FadeIntent::Stop)
    }

    fn complete_stop(&mut self, emit: &Emit) {
        self.stopped = true;
        self.manual_fade = None;
        report(emit, &self.request, "stopped", 0.0, self.duration, None);
    }

    fn update_manual_fade(&mut self, now: Instant, emit: &Emit) -> Result<(), String> {
        if let Some(fade) = &self.manual_fade {
            let gain = fade.gain(now);
            self.control("volume", gain)?;
            if gain == 0.0 {
                if self.stopping() { self.complete_stop(emit); }
                else { self.finish_pause(true)?; }
            }
        }
        Ok(())
    }

    fn finish_pause(&mut self, paused: bool) -> Result<(), String> {
        if paused { self.control("pause", 1.0)?; }
        if let Some(fade) = self.manual_fade.take() {
            self.control("volume", fade.volume)?;
        }
        if !paused { self.control("pause", 0.0)?; }
        Ok(())
    }

    fn fade(&mut self, intent: FadeIntent, emit: &Emit) -> Result<(), String> {
        let volume = self.number("volume").unwrap_or(0.0) / 100.0;
        let near_end = self.number("duration").zip(self.number("time-pos"))
            .is_some_and(|(duration, position)| duration - position <= PAUSE_FADE.as_secs_f64());
        if !self.loaded || self.flag("pause") != Some(false) || self.flag("paused-for-cache") == Some(true)
            || volume == 0.0 || near_end
        {
            if intent == FadeIntent::Stop { self.complete_stop(emit); return Ok(()); }
            return self.finish_pause(true);
        }
        self.manual_fade = Some(ManualFade { intent, started: Instant::now(), volume });
        if intent == FadeIntent::Pause {
            report(emit, &self.request, "paused", self.position, self.duration, None);
            self.last_report = Instant::now();
        }
        Ok(())
    }

    fn manual_control(&mut self, action: &str, value: f64, emit: &Emit) -> Result<(), String> {
        if self.stopping() { return Ok(()); }
        match action {
            "stop-fade" => self.fade(FadeIntent::Stop, emit),
            "pause-fade" if value > 0.0 && self.manual_fade.is_some() => Ok(()),
            "pause-fade" if value > 0.0 => self.fade(FadeIntent::Pause, emit),
            "pause" | "pause-fade" => self.finish_pause(value > 0.0),
            "volume" => {
                if let Some(fade) = &mut self.manual_fade {
                    fade.volume = value.clamp(0.0, 1.0);
                    Ok(())
                } else {
                    self.control(action, value)
                }
            }
            _ => self.control(action, value),
        }
    }

    fn control(&self, action: &str, value: f64) -> Result<(), String> {
        match action {
            "pause" => self
                .mpv
                .set_property("pause", if value > 0.0 { "yes" } else { "no" }),
            "volume" => self
                .mpv
                .set_property("volume", &(value.clamp(0.0, 1.0) * 100.0).to_string()),
            "seek" => self.mpv.command(&[
                "seek",
                &value.clamp(0.0, 86400.0).to_string(),
                "absolute",
                "exact",
            ]),
            _ => Ok(()),
        }
    }
}

struct Pending {
    request: String,
    url: String,
    options: AudioOptions,
    transfer: PlaybackTransfer,
    started: Instant,
    decoding: bool,
    first_byte_reported: bool,
    startup_retries: u8,
    prepared_decoder: Option<Mpv>,
}

// Startup is bounded separately from the full transfer. Only the same public
// YouTube target/session can be retried, before any decoder was started.
const YOUTUBE_STARTUP_LIMIT: Duration = Duration::from_secs(60);
fn retry_youtube_start(url: &str, decoding: bool, retries: u8, elapsed: Duration, message: &str) -> bool {
    crate::music_resolver::is_target(url)
        && !decoding && retries == 0 && elapsed < Duration::from_secs(45)
        && message == crate::music_resolver::TRANSIENT_YOUTUBE_NETWORK
}

// A single, short-lived, in-memory buffer. No signed URLs, disk cache or
// additional provider requests. It shares the active player's allocation.
const REPLAY_TTL: Duration = Duration::from_secs(120);
struct Replay {
    url: String,
    source: Arc<Source>,
    stored: Instant,
}
impl Replay {
    fn usable(&self, url: &str, now: Instant) -> bool {
        self.url == url
            && crate::music_resolver::is_playback_target(url)
            && now.saturating_duration_since(self.stored) < REPLAY_TTL
            && self.source.transfer_verified()
            && self.source.failure().is_none()
    }
}

// Optional, process-only history of already verified and actually played
// native YouTube buffers. The default immediate replay slot is unchanged.
const HISTORY_ENTRIES: usize = 3;
const HISTORY_BYTES: usize = 64 * 1024 * 1024;
static RECENT_AUDIO: AtomicU64 = AtomicU64::new(0);

fn update_recent_audio(state: &AtomicU64, value: &str) -> Result<bool, &'static str> {
    let mut revision = state.load(Ordering::Acquire);
    loop {
        let enabled = revision & 1 == 1;
        let wanted = match value {
            "status" => return Ok(enabled),
            "enable" => true,
            "disable" => false,
            "clear" => enabled,
            _ => return Err("Invalid recent audio cache choice."),
        };
        if wanted == enabled && value != "clear" { return Ok(enabled); }
        let next = (revision.wrapping_add(2) & !1) | if wanted { 1 } else { 0 };
        match state.compare_exchange_weak(revision, next, Ordering::AcqRel, Ordering::Acquire) {
            Ok(_) => return Ok(wanted),
            Err(actual) => revision = actual,
        }
    }
}

pub(crate) fn recent_audio_request(value: &str) -> Result<bool, &'static str> {
    update_recent_audio(&RECENT_AUDIO, value)
}

struct ReplayHistory {
    entries: Vec<Replay>,
    max_entries: usize,
    max_bytes: usize,
}

impl ReplayHistory {
    fn new(max_entries: usize, max_bytes: usize) -> Self {
        Self { entries: Vec::new(), max_entries, max_bytes }
    }

    fn clear(&mut self) { self.entries.clear(); }

    fn prune(&mut self, now: Instant) {
        self.entries.retain(|item| crate::music_resolver::is_target(&item.url)
            && item.usable(&item.url, now)
            && item.source.retained_buffer_bytes().is_some_and(|bytes| bytes > 0));
    }

    fn contains(&mut self, url: &str, now: Instant) -> bool {
        self.prune(now);
        self.entries.iter().any(|item| item.url == url)
    }

    fn take(&mut self, url: &str, now: Instant) -> Option<Replay> {
        self.prune(now);
        let index = self.entries.iter().position(|item| item.url == url)?;
        Some(self.entries.remove(index))
    }

    fn remember(&mut self, item: Replay, now: Instant) {
        self.prune(now);
        if !crate::music_resolver::is_target(&item.url) || !item.usable(&item.url, now)
            || !item.source.retained_buffer_bytes().is_some_and(|bytes| bytes > 0 && bytes <= self.max_bytes)
        { return; }
        self.entries.retain(|old| old.url != item.url);
        self.entries.push(item);
        // Count allocated capacity, not just logical media length. Active and
        // speculative buffers retain their existing independent transport caps.
        while self.entries.len() > self.max_entries || self.entries.iter().fold(0usize, |total, entry|
            total.saturating_add(entry.source.retained_buffer_bytes().unwrap_or(usize::MAX))) > self.max_bytes
        {
            self.entries.remove(0);
        }
    }
}

// At most one speculative transfer; bounded by the same 64 MiB transport cap.
const PREFETCH_TTL: Duration = Duration::from_secs(600);
struct Prefetch {
    owner: String,
    url: String,
    started: Instant,
    transfer: Option<PlaybackTransfer>,
    source: Option<Arc<Source>>,
    crossfade_seconds: u8,
    fade_epoch: u32,
    gapless_epoch: u32,
    standby_attempted: bool,
}
impl Prefetch {
    fn gapless_target(&self) -> Option<GaplessTarget> {
        (self.gapless_epoch != 0 && self.crossfade_seconds == 0).then(|| GaplessTarget {
            owner: self.owner.clone(), url: self.url.clone(), epoch: self.gapless_epoch,
        })
    }

    fn matches(&self, url: &str, now: Instant) -> bool {
        self.url == url && crate::music_resolver::is_target(url)
            && now.saturating_duration_since(self.started) < PREFETCH_TTL
    }

    // One deferred intent may exist while foreground audio is still arriving.
    // A new provider transfer cannot compete with an unverified foreground spool.
    fn can_start(&self, owner: &str, source: &Source, decoder_ready: bool) -> bool {
        self.owner == owner && self.transfer.is_none() && self.source.is_none()
            && decoder_ready && source.transfer_verified() && source.failure().is_none()
    }
}

// Closed session-only choices. No extra speculative network requests: only
// the existing verified next-track prefetch can supply a standby decoder.
fn crossfade_seconds(value: u8) -> u8 {
    if matches!(value, 3 | 5 | 8) { value } else { 0 }
}

fn in_crossfade_window(remaining: f64, seconds: u8) -> bool {
    crossfade_seconds(seconds) != 0 && remaining.is_finite()
        && remaining >= 0.35 && remaining <= f64::from(seconds) + 0.25
}

fn crossfade_gains(progress: f64, volume: f64) -> (f64, f64) {
    let angle = progress.clamp(0.0, 1.0) * std::f64::consts::FRAC_PI_2;
    (volume * angle.cos(), volume * angle.sin())
}

struct Standby {
    owner: String,
    url: String,
    seconds: u8,
    epoch: u32,
    player: Session,
    offered: bool,
}
impl Standby {
    fn matches(&self, item: &Prefetch) -> bool {
        self.owner == item.owner && self.url == item.url && self.seconds == item.crossfade_seconds && self.epoch == item.fade_epoch
            && item.matches(&self.url, Instant::now())
    }
    fn ready(&self) -> bool {
        self.player.loaded && self.player.failure.is_none()
            && self.player.source.transfer_verified() && self.player.source.failure().is_none()
            && self.player.flag("pause") == Some(true)
            && self.player.number("duration").is_some_and(|duration| duration > f64::from(self.seconds) + 1.0)
    }
}

// The incoming request owns UI/history/presence from adoption. The outgoing
// decoder is silent to the bridge, and its lifetime is bounded. Ramp using
// actual incoming media position rather than elapsed wall-clock alone.
struct FadeTail {
    player: Session,
    started: Instant,
    seconds: f64,
    volume: f64,
}
impl FadeTail {
    fn tick(&mut self, active: &Session, silent: &Emit) -> Result<bool, String> {
        let position = active.number("time-pos").unwrap_or(0.0);
        let done = self.started.elapsed() >= Duration::from_secs_f64(self.seconds + 1.0)
            || (position < 0.05 && self.started.elapsed() >= Duration::from_secs(1))
            || active.flag("pause") != Some(false) || active.flag("paused-for-cache") == Some(true)
            || active.failure.is_some() || active.source.failure().is_some()
            || !self.player.update(silent) || position >= self.seconds;
        if done {
            // Mute the outgoing handle before restoring the foreground level.
            let _ = self.player.control("volume", 0.0);
            active.control("volume", self.volume)?;
            return Ok(false);
        }
        let (outgoing, incoming) = crossfade_gains(position / self.seconds, self.volume);
        if self.player.control("volume", outgoing).is_err() {
            active.control("volume", self.volume)?;
            return Ok(false);
        }
        active.control("volume", incoming)?;
        Ok(true)
    }
}

fn start_session(
    library: &Path,
    emit: &Emit,
    request: String,
    source: Arc<Source>,
    options: AudioOptions,
    request_started: Instant,
) -> Option<Session> {
    start_session_prepared(library, emit, request, source, options, request_started, None)
}

fn start_session_prepared(
    library: &Path,
    emit: &Emit,
    request: String,
    source: Arc<Source>,
    options: AudioOptions,
    request_started: Instant,
    prepared: Option<Mpv>,
) -> Option<Session> {
    let result = if let Some(mpv) = prepared {
        log::info!("native music: opening prepared decoder");
        Session::open_decoder(mpv, request.clone(), source, options, request_started, Instant::now(), false)
    } else {
        Session::new(library, request.clone(), source, options, request_started, false)
    };
    match result {
        Ok(player) => Some(player),
        Err(error) if error == output::UNAVAILABLE => {
            report(emit, &request, "output-unavailable", 0.0, 0.0, Some(output::UNAVAILABLE));
            None
        }
        Err(_) => {
            fail(
                emit,
                &request,
                "Could not initialize native audio playback.",
            );
            None
        }
    }
}

fn run(library: &Path, emit: &Emit, inbox: &Receiver<Command>) {
    let mut transport = PlaybackTransport::new();
    let mut session: Option<Session> = None;
    let mut pending: Option<Pending> = None;
    let mut replay: Option<Replay> = None;
    let mut history = ReplayHistory::new(HISTORY_ENTRIES, HISTORY_BYTES);
    let mut cache_revision = RECENT_AUDIO.load(Ordering::Acquire);
    let mut prefetch: Option<Prefetch> = None;
    let mut standby: Option<Standby> = None;
    let mut gapless_probe: Option<(GaplessTarget, Receiver<Option<music_gapless::Format>>)> = None;
    let mut tail: Option<FadeTail> = None;
    let silent: Emit = Arc::new(|_| {});
    let mut youtube_session = crate::music_resolver::session_revision();
    let mut youtube_quality = crate::music_resolver::youtube_quality_revision();
    let mut foreground_quality = youtube_quality;
    loop {
        let current_quality = crate::music_resolver::youtube_quality_revision();
        if youtube_quality != current_quality {
            // Keep the current song, but don't play a buffer prepared under the old quality.
            if prefetch.as_ref().is_some_and(|item| crate::music_resolver::is_target(&item.url)) {
                prefetch = None;
                standby = None;
            }
            if replay.as_ref().is_some_and(|item| crate::music_resolver::is_target(&item.url)) { replay = None; }
            history.clear();
            youtube_quality = current_quality;
        }
        let current_cache = RECENT_AUDIO.load(Ordering::Acquire);
        if current_cache != cache_revision {
            history.clear();
            cache_revision = current_cache;
        }
        history.prune(Instant::now());
        let current_session = crate::music_resolver::session_revision();
        if youtube_session != current_session {
            standby = None;
            tail = None;
            // Opting out must discard already downloaded authenticated audio as
            // well as pending extraction. A later Play starts a fresh request.
            if pending.as_ref().is_some_and(|item| crate::music_resolver::is_target(&item.url))
                && let Some(item) = pending.take()
            { fail(emit, &item.request, "YouTube session changed. Play the track again."); }
            if session.as_ref().is_some_and(|player| player.cache_key.as_deref().is_some_and(crate::music_resolver::is_target))
                && let Some(player) = session.take()
            { fail(emit, &player.request, "YouTube session changed. Play the track again."); }
            if replay.as_ref().is_some_and(|item| crate::music_resolver::is_target(&item.url)) { replay = None; }
            history.clear();
            prefetch = None;
            youtube_session = current_session;
        }
        transport.tick(current_session);
        if prefetch.as_ref().is_some_and(|item| !item.matches(&item.url, Instant::now())) {
            prefetch = None;
        }
        if standby.as_ref().is_some_and(|next| prefetch.as_ref().is_none_or(|item| !next.matches(item))) {
            standby = None;
        }
        if session.is_none() { tail = None; }
        if replay.as_ref().is_some_and(|item| !item.usable(&item.url, Instant::now())) {
            replay = None;
        }
        let tick_ms = if session.as_ref().is_some_and(|player| player.manual_fade.is_some()) { 10 } else { 50 };
        match inbox.recv_timeout(Duration::from_millis(tick_ms)) {
            Ok(Command::Load {
                request,
                url,
                volume,
                replay_gain,
                output,
                fade_from,
                fade_epoch,
            }) => {
                let started = Instant::now();
                foreground_quality = crate::music_resolver::youtube_quality_revision();
                let same_quality = foreground_quality == youtube_quality || !crate::music_resolver::is_target(&url);
                // A normal load still isolates queued EOF/property events. Only
                // a matching native offer can adopt an already paused decoder.
                pending.take();
                tail.take();
                let mut outgoing = session.take();
                let mut candidate = standby.take();
                let prepared = prefetch.take().filter(|item| item.matches(&url, Instant::now()));
                if !volume.is_finite() {
                    fail(emit, &request, "Invalid native music stream.");
                    continue;
                }
                if !output.supported() {
                    report(emit, &request, "output-unavailable", 0.0, 0.0, Some(output::UNAVAILABLE));
                    continue;
                }
                let options = AudioOptions { volume, replay_gain, output };
                report(emit, &request, "loading", 0.0, 0.0, None);
                if crate::music_network::supports_target(&url) {
                    drop(candidate);
                    drop(outgoing);
                    replay = None;
                    history.clear();
                    match crate::music_network::source(&url) {
                        Ok(source) => session = start_session(library, emit, request, source, options, started),
                        Err(error) => fail(emit, &request, error),
                    }
                    continue;
                }
                if cfg!(windows) {
                    let same_session = youtube_session == crate::music_resolver::session_revision();
                    // A session change can arrive while the actor waits for a
                    // command. Do not adopt a buffer prepared under the old authorization.
                    let prepared = if same_session && same_quality { prepared } else { None };
                    // An automatic handoff may consume only the verified offer's
                    // buffer. If revocation cleared that offer, never resolve a
                    // fresh stream under a different authorization session.
                    if let Some(owner) = &fade_from
                        && (fade_epoch == 0 || prepared.as_ref().is_none_or(|item|
                            item.owner != *owner || item.fade_epoch != fade_epoch || item.crossfade_seconds == 0
                            || item.source.as_ref().is_none_or(|source| !source.transfer_verified() || source.failure().is_some())))
                    {
                        fail(emit, &request, "Native crossfade offer expired. Play the track again.");
                        replay = None;
                        history.clear();
                        continue;
                    }
                    let cache_allowed = cache_revision & 1 == 1
                        && cache_revision == RECENT_AUDIO.load(Ordering::Acquire)
                        && same_session && same_quality && crate::music_resolver::is_target(&url);
                    if !cache_allowed { history.clear(); }
                    if options.output == AudioOutput::default() && same_session && let Some(mut next) = candidate.take()
                        && next.offered && next.ready() && next.url == url && next.player.replay_gain == replay_gain
                        && fade_from.as_deref() == Some(next.owner.as_str()) && fade_epoch != 0 && fade_epoch == next.epoch
                        && prepared.as_ref().is_some_and(|item| next.matches(item))
                        && let Some(previous) = outgoing.as_ref()
                        && previous.request == next.owner
                        && let Some(remaining) = previous.crossfade_remaining()
                        && in_crossfade_window(remaining, next.seconds)
                    {
                        let previous = outgoing.take().expect("checked foreground");
                        // Reuse the already loaded decoder; never start a second
                        // provider transfer or emit a second logical play for it.
                        next.player.request = request.clone();
                        next.player.format_reported = false;
                        next.player.request_started = started;
                        next.player.last_report = Instant::now();
                        next.player.cache_key = Some(url.clone());
                        next.player.configure_dsp(f64::from(previous.dsp), &silent);
                        if next.player.dsp == previous.dsp && next.player.control("pause", 0.0).is_ok() {
                            if let Some(item) = replay.take() && cache_allowed { history.remember(item, started); }
                            tail = Some(FadeTail { player: previous, started: Instant::now(),
                                seconds: remaining.min(f64::from(next.seconds)), volume: volume.clamp(0.0, 1.0) });
                            session = Some(next.player);
                            log::info!("native music: adopted verified crossfade standby");
                            continue;
                        }
                        // Failed optional adoption falls through to the normal
                        // exact-track load using the same verified prefetch.
                    }
                    drop(candidate);
                    drop(outgoing);
                    if same_quality && (same_session || !crate::music_resolver::is_target(&url))
                        && replay.as_ref().is_some_and(|item| item.usable(&url, Instant::now())) {
                        let item = replay.take().expect("checked replay");
                        log::info!("native music: reused a validated audio buffer");
                        session = start_session(library, emit, request, item.source, options, started);
                        if let Some(player) = &mut session {
                            player.cache_key = Some(url);
                        }
                        continue;
                    }
                    // Remove the requested item before adding the displaced
                    // immediate replay buffer so a full history cannot evict it.
                    let recent = if cache_allowed { history.take(&url, started) } else { None };
                    if let Some(item) = replay.take() && cache_allowed {
                        history.remember(item, started);
                    }
                    if let Some(item) = recent {
                        drop(prepared);
                        log::info!("native music: reused recent verified audio");
                        session = start_session(library, emit, request, item.source, options, started);
                        if let Some(player) = &mut session { player.cache_key = Some(url); }
                        continue;
                    }
                    let mut prepared = prepared;
                    if let Some(source) = prepared.as_mut().and_then(|item| item.source.take()) {
                        log::info!("native music: used prefetched audio");
                        session = start_session(library, emit, request, source, options, started);
                        if let Some(player) = &mut session { player.cache_key = Some(url); }
                        continue;
                    }
                    let transfer = match prepared.and_then(|mut item| item.transfer.take()) {
                        Some(transfer) => Ok(transfer),
                        None => transport.start(&url),
                    };
                    match transfer {
                        Ok(transfer) => {
                            log::info!("native music: transport started in {} ms from native load ({})",
                                started.elapsed().as_millis(), transfer.backend_name());
                            // The subprocess is already running. Initialization is
                            // not a second media request and registers no callbacks.
                            let prepared_decoder = if crate::music_resolver::is_target(&url) {
                                let init = Instant::now();
                                let decoder = Session::prepare_decoder(library).ok();
                                if decoder.is_some() {
                                    log::info!("native music: decoder initialized while transport runs in {} ms", init.elapsed().as_millis());
                                }
                                decoder
                            } else { None };
                            pending = Some(Pending {
                                request,
                                url,
                                options,
                                transfer,
                                started,
                                decoding: false,
                                first_byte_reported: false,
                                startup_retries: 0,
                                prepared_decoder,
                            });
                        }
                        Err(message) => fail(emit, &request, message),
                    }
                } else if allowed_url(&url) {
                    drop(candidate);
                    drop(outgoing);
                    session = start_session(
                        library,
                        emit,
                        request,
                        Source::new(&url, Vec::new()),
                        options,
                        started,
                    );
                } else {
                    fail(emit, &request, "Invalid native music stream.");
                }
            }
            Ok(Command::Outputs { request }) => {
                let devices = if !cfg!(windows) { Err(output::UNAVAILABLE) }
                else if let Some(player) = &session { output::list(&player.mpv) }
                else { Session::prepare_decoder(library).map_err(|_| output::UNAVAILABLE)
                    .and_then(|mpv| output::list(&mpv)) };
                let (devices, error) = match devices {
                    Ok(devices) => (devices, None),
                    Err(message) => (Vec::new(), Some(message.to_owned())),
                };
                emit(Outbound::MusicAudioOutputs { request, devices, error });
            }
            Ok(Command::Prefetch { request, url, crossfade_seconds: seconds, fade_epoch, gapless_epoch }) => {
                let gapless_epoch = if seconds == 0 { gapless_epoch } else { 0 };
                let seconds = if fade_epoch == 0 { 0 } else { crossfade_seconds(seconds) };
                // A stale frontend request cannot replace another session's slot.
                if prefetch.as_ref().is_some_and(|item| item.owner == request)
                    && url.as_ref().is_none_or(|target| prefetch.as_ref().is_some_and(|item| item.url != *target))
                { prefetch = None; standby = None; }
                if let Some(item) = &mut prefetch && item.owner == request && (item.crossfade_seconds != seconds || item.fade_epoch != fade_epoch || item.gapless_epoch != gapless_epoch) {
                    item.crossfade_seconds = seconds;
                    item.fade_epoch = fade_epoch;
                    item.gapless_epoch = gapless_epoch;
                    item.standby_attempted = false;
                    standby = None;
                }
                if cfg!(windows) && let Some(url) = url
                    && crate::music_resolver::is_target(&url)
                    && session.as_ref().is_some_and(|player| player.request == request
                        && player.timing_reported && player.failure.is_none()
                        && player.cache_key.as_deref() != Some(url.as_str()))
                    && prefetch.is_none()
                    && !(cache_revision & 1 == 1 && history.contains(&url, Instant::now()))
                {
                    // Store the intent even if the foreground transfer is still
                    // running. Start it below only once that transfer is verified.
                    prefetch = Some(Prefetch { owner: request, url, started: Instant::now(), transfer: None, source: None,
                        crossfade_seconds: seconds, fade_epoch, gapless_epoch, standby_attempted: false });
                }
            }
            Ok(Command::Control {
                request,
                action,
                value,
            }) => {
                if action == "stop" && (session.as_ref().is_some_and(|player| player.request == request)
                    || pending.as_ref().is_some_and(|item| item.request == request)) { history.clear(); transport.stop(); }
                if matches!(action.as_str(), "stop" | "stop-fade") && prefetch.as_ref().is_some_and(|item| item.owner == request) {
                    prefetch = None;
                    standby = None;
                }
                if pending.as_ref().is_some_and(|item| item.request == request) {
                    if action == "stop" || action == "advance" {
                        pending.take();
                    } else if action == "stop-fade" && session.as_ref().is_none_or(|player| player.request != request) {
                        pending.take();
                        replay = None;
                        history.clear();
                        transport.stop();
                        report(emit, &request, "stopped", 0.0, 0.0, None);
                    } else if action == "volume"
                        && value.is_finite()
                        && let Some(item) = &mut pending
                    {
                        item.options.volume = value;
                    }
                }
                if session
                    .as_ref()
                    .is_some_and(|player| player.request == request)
                {
                    if matches!(action.as_str(), "pause" | "pause-fade" | "seek" | "fade-off" | "stop" | "stop-fade" | "advance") {
                        standby = None;
                        if let Some(item) = &mut prefetch && item.owner == request {
                            item.crossfade_seconds = 0;
                            item.fade_epoch = 0;
                            item.gapless_epoch = 0;
                            item.standby_attempted = true;
                        }
                        if let Some(fade) = tail.take() {
                            drop(fade.player);
                            if let Some(player) = &session && player.control("volume", fade.volume).is_err() {
                                fail(emit, &request, "Native audio control failed.");
                                session.take(); replay = None; history.clear(); prefetch = None;
                                continue;
                            }
                        }
                    }
                    if matches!(action.as_str(), "pause" | "pause-fade" | "seek" | "fade-off" | "stop-fade")
                        && session.as_mut().is_some_and(|player| !player.invalidate_gapless(None, emit))
                    {
                        session.take();
                        continue;
                    }
                    if action == "stop" || action == "advance" {
                        if action == "stop" { replay = None; }
                        session.take();
                    } else if action == "dsp" {
                        if let Some(player) = &mut session { player.configure_dsp(value, emit); }
                        if let Some(fade) = &mut tail { fade.player.configure_dsp(value, &silent); }
                    } else if action == "volume" && value.is_finite() && tail.is_some() {
                        if let Some(fade) = &mut tail { fade.volume = value.clamp(0.0, 1.0); }
                    } else if value.is_finite()
                        && let Some(player) = &mut session
                        && player.manual_control(&action, value, emit).is_err()
                    {
                        fail(emit, &request, "Native audio control failed.");
                        if pending.as_ref().is_some_and(|item| item.request == request) { pending.take(); }
                        session.take();
                        replay = None;
                        history.clear();
                        prefetch = None;
                        standby = None;
                        tail = None;
                    }
                }
            }
            #[cfg(all(windows, feature = "resident-music-experiment"))]
            Ok(Command::Warm) => transport.warm(),
            #[cfg(windows)]
            Ok(Command::CheckUpdateIdle(reply)) => {
                let _ = reply.send(pending.is_none() && prefetch.is_none() && tail.is_none()
                    && session.is_none());
            }
            Ok(Command::Stop) => {
                standby = None;
                tail = None;
                pending.take();
                session.take();
                replay = None;
                history.clear();
                prefetch = None;
                transport.stop();
            }
            Err(RecvTimeoutError::Disconnected) => return,
            Err(RecvTimeoutError::Timeout) => {}
        }
        let speculative = prefetch.as_mut().and_then(|item| item.transfer.as_mut())
            .and_then(|transfer| transfer.poll().transpose().map(|result| (result, transfer.progressive_audio())));
        if let Some((result, audio)) = speculative {
            match result.and_then(|bytes| match audio {
                Some(audio) => Ok(Source::from_progressive(audio)),
                None => Source::from_bytes(bytes),
            }) {
                Ok(source) => if let Some(item) = &mut prefetch {
                    item.transfer.take();
                    item.source = Some(source);
                },
                Err(_) => { prefetch = None; }
            }
        }
        if let Some(item) = &mut pending
            && !item.first_byte_reported && item.transfer.received_bytes() > 0
        {
            item.first_byte_reported = true;
            log::info!("native music: first observed media bytes in {} ms from native load", item.started.elapsed().as_millis());
        }
        let mut failed_start = false;
        if let Some(item) = &mut pending
            && !item.decoding
            && let Some(audio) = item.transfer.progressive_audio()
            && audio.ready()
        {
            // The downloader continues producing in parallel. Decoding is no
            // longer gated on the end of the track's transfer.
            log::info!("native music: first audio buffer ready in {} ms", item.started.elapsed().as_millis());
            session = start_session_prepared(library, emit, item.request.clone(), Source::from_progressive(audio), item.options.clone(), item.started, item.prepared_decoder.take());
            if let Some(player) = &mut session { player.cache_key = Some(item.url.clone()); }
            item.decoding = session.is_some();
            failed_start = session.is_none();
        }
        if failed_start { pending.take(); }
        let ready = pending
            .as_mut()
            .and_then(|item| item.transfer.poll().transpose());
        if let Some(result) = ready
            && let Some(mut item) = pending.take()
        {
            match result {
                Ok(bytes) => {
                    log::info!("native music: resolver and transfer completed in {} ms", item.started.elapsed().as_millis());
                    if !item.decoding {
                        let source = match item.transfer.progressive_audio() {
                            Some(audio) => Ok(Source::from_progressive(audio)),
                            None => Source::from_bytes(bytes),
                        };
                        match source {
                            Ok(source) => {
                                session = start_session_prepared(library, emit, item.request, source, item.options, item.started, item.prepared_decoder.take());
                                if let Some(player) = &mut session { player.cache_key = Some(item.url); }
                            }
                            Err(message) => fail(emit, &item.request, message),
                        }
                    }
                }
                Err(message) => {
                    if session.as_ref().is_some_and(|player| player.request == item.request) { session.take(); }
                    replay = None;
                    history.clear();
                    prefetch = None;
                    standby = None;
                    tail = None;
                    let retry = youtube_session == crate::music_resolver::session_revision()
                        && retry_youtube_start(&item.url, item.decoding, item.startup_retries, item.started.elapsed(), message);
                    if retry {
                        // Drop the failed transfer first. Never keep its partial
                        // bytes or retry a refusal using a different session.
                        drop(item.transfer);
                        match transport.start(&item.url) {
                            Ok(transfer) => {
                                log::info!("native music: retrying transient initial network failure");
                                pending = Some(Pending {
                                    request: item.request, url: item.url, options: item.options,
                                    transfer, started: item.started, decoding: false, first_byte_reported: false, startup_retries: 1,
                                    prepared_decoder: item.prepared_decoder.take(),
                                });
                            }
                            Err(error) => fail(emit, &item.request, error),
                        }
                    } else { fail(emit, &item.request, message); }
                },
            }
        }
        if pending.as_ref().is_some_and(|item| crate::music_resolver::is_target(&item.url)
            && !item.decoding && item.started.elapsed() >= YOUTUBE_STARTUP_LIMIT)
            && let Some(item) = pending.take()
        {
            fail(emit, &item.request, "YouTube Music timed out waiting for initial audio. Retry the track.");
        }
        let wanted = prefetch.as_ref().and_then(Prefetch::gapless_target);
        if let Some(player) = &mut session {
            let alive = player.invalidate_gapless(wanted.as_ref(), emit) && player.update(emit);
            if std::mem::take(&mut player.gapless_transitioned) { prefetch = None; }
            if (alive || player.finished) && player.timing_reported && !player.cache_recorded && player.failure.is_none()
                && player.source.transfer_verified() && player.source.failure().is_none()
                && let Some(url) = &player.cache_key
                && (!crate::music_resolver::is_target(url) || foreground_quality == crate::music_resolver::youtube_quality_revision())
            {
                replay = Some(Replay { url: url.clone(), source: player.source.clone(), stored: Instant::now() });
                player.cache_recorded = true;
            }
            if !alive {
                if player.stopped || player.output.is_some() && !player.finished { transport.stop(); }
                if pending.as_ref().is_some_and(|item| item.request == player.request) { pending.take(); }
                if !player.finished { replay = None; history.clear(); prefetch = None; }
                standby = None;
                tail = None;
                session.take();
            }
        }
        if let Some(fade) = &mut tail && let Some(active) = &session {
            match fade.tick(active, &silent) {
                Ok(true) => {},
                Ok(false) => { tail = None; },
                Err(_) => {
                    fail(emit, &active.request, "Native audio crossfade control failed.");
                    tail = None; standby = None; session = None; replay = None; history.clear(); prefetch = None;
                }
            }
        }
        if let Some((tag, receiver)) = &gapless_probe {
            match receiver.try_recv() {
                Ok(format) => {
                    if let Some(format) = format
                        && let Some(item) = &prefetch
                        && item.gapless_target().as_ref() == Some(tag)
                        && foreground_quality == youtube_quality && tail.is_none() && pending.is_none()
                        && let Some(player) = &mut session && player.request == tag.owner
                        && player.crossfade_remaining().is_some_and(|remaining| remaining >= 0.65)
                        && player.mpv.get_property("current-ao", Kind::String).as_ref().and_then(|value| value.as_str()) == Some("wasapi")
                        && let (Some(chain), Some(source)) = (&mut player.gapless, &item.source)
                    {
                        let _ = chain.arm(&player.mpv, source.clone(), &format, tag.clone());
                    }
                    gapless_probe = None;
                }
                Err(mpsc::TryRecvError::Disconnected) => { gapless_probe = None; }
                Err(mpsc::TryRecvError::Empty) => {}
            }
        }
        if cfg!(windows) && gapless_probe.is_none() && standby.is_none() && tail.is_none() && pending.is_none()
            && let (Some(item), Some(player)) = (&mut prefetch, &session)
            && !item.standby_attempted && foreground_quality == youtube_quality
            && let Some(tag) = item.gapless_target() && player.request == tag.owner
            && player.crossfade_remaining().is_some_and(|remaining| (1.3..=12.0).contains(&remaining))
            && player.gapless.as_ref().is_some_and(|chain| !chain.is_armed())
            && player.mpv.get_property("current-ao", Kind::String).as_ref().and_then(|value| value.as_str()) == Some("wasapi")
            && let Some(source) = item.source.clone()
        {
            item.standby_attempted = true;
            let (send, receive) = mpsc::channel();
            let library = library.to_owned();
            if std::thread::Builder::new().name("tsugi-gapless-probe".into()).spawn(move || {
                let _ = send.send(music_gapless::probe(&library, source));
            }).is_ok() { gapless_probe = Some((tag, receive)); }
        }
        // Preload only from the existing verified buffer and only close to the
        // end of a verified, audible foreground. Never overlap three decoders.
        if cfg!(windows) && tail.is_none() && pending.is_none() && gapless_probe.is_none()
            && youtube_session == crate::music_resolver::session_revision()
        {
            if let Some(next) = &mut standby {
                if !next.player.update(&silent) { standby = None; }
            }
            if let Some(item) = &mut prefetch && let Some(active) = &session
                && item.owner == active.request && item.crossfade_seconds != 0
                && let Some(remaining) = active.crossfade_remaining()
            {
                if standby.is_none() && !item.standby_attempted && remaining <= f64::from(item.crossfade_seconds) + 5.0
                    && remaining >= 0.35 && let Some(source) = &item.source
                    && source.transfer_verified() && source.failure().is_none()
                {
                    item.standby_attempted = true;
                    let options = AudioOptions { volume: 0.0, replay_gain: active.replay_gain, output: AudioOutput::default() };
                    if let Ok(player) = Session::new(library, item.owner.clone(), source.clone(), options, Instant::now(), true) {
                        standby = Some(Standby { owner: item.owner.clone(), url: item.url.clone(),
                            seconds: item.crossfade_seconds, epoch: item.fade_epoch, player, offered: false });
                    }
                }
                if let Some(next) = &mut standby && !next.offered && next.matches(item) && next.ready()
                    && in_crossfade_window(remaining, next.seconds)
                {
                    next.offered = true;
                    emit(Outbound::MusicAudioCrossfadeReady { request: next.owner.clone(), url: next.url.clone(), seconds: next.seconds, epoch: next.epoch });
                }
            }
        }
        if cfg!(windows) && youtube_session == crate::music_resolver::session_revision()
            && let Some(item) = &mut prefetch
            && let Some(player) = &session
            && player.failure.is_none()
            && item.can_start(&player.request, &player.source, player.timing_reported)
        {
            match transport.start(&item.url) {
                Ok(transfer) => {
                    item.transfer = Some(transfer);
                    log::info!("native music: preparing next track after verified foreground audio");
                }
                Err(_) => { prefetch = None; }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn verify_progressive_decoder(library: &Path) {
        use crate::music_resolver::ProgressiveAudio;
        for (name, bytes) in [
            ("WebM/Opus", &include_bytes!("../tests/fixtures/progressive-tone.webm")[..]),
            ("M4A/AAC", &include_bytes!("../tests/fixtures/progressive-tone.m4a")[..]),
        ] {
            let initial = 64 * 1024;
            let audio = ProgressiveAudio::new();
            if name == "M4A/AAC" {
                assert_eq!(bytes.get(4..8), Some(b"ftyp".as_slice()));
                audio.set_length(bytes.len() as u64);
                assert_eq!(audio.length(), Some(bytes.len() as u64));
            } else {
                assert!(bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]));
                assert_eq!(audio.length(), None);
            }
            // Exercise the same idle-decoder preparation used on a cold
            // Windows request, before any media bytes or callback are supplied.
            assert!(!audio.ready());
            let decoder_init = Instant::now();
            let mpv = Session::prepare_decoder(library).expect("prepare real mpv for progressive playback");
            assert!(!audio.ready(), "decoder preparation does not consume media");
            println!("STARTUP FIXTURE: {name} decoder initialization {} ms", decoder_init.elapsed().as_millis());
            audio.append(&bytes[..initial]).unwrap();
            let source = Source::from_progressive(audio.clone());
            // SAFETY: source remains alive until this mpv instance is dropped.
            unsafe { music_stream::register(&mpv, &source).unwrap(); }
            let result = (|| -> Result<(), String> {
                let started = Instant::now();
                mpv.command(&["loadfile", "tsugi-audio://track", "replace"])?;
                let deadline = Instant::now() + Duration::from_secs(3);
                let position = || mpv.get_property("time-pos", Kind::Double).and_then(|value| value.as_f64());
                let mut decoded = false;
                while Instant::now() < deadline {
                    mpv.wait_event(0.02, |_| false);
                    if position().is_some_and(|value| value > 0.05) { decoded = true; break; }
                }
                if !decoded { return Err(format!("{name} did not decode from its initial {initial} bytes before producer EOF")); }
                match decoder_format("fixture", &mpv) {
                    Outbound::MusicAudioFormat { request, codec, sample_rate, channels, .. } => {
                        assert_eq!(request, "fixture");
                        assert_eq!(codec.as_deref(), Some(if name == "M4A/AAC" { "aac" } else { "opus" }));
                        assert!(sample_rate.is_some_and(|value| value >= 8000));
                        assert!(channels.is_some_and(|value| value >= 1));
                    }
                    _ => unreachable!("decoder format must emit its own event"),
                }
                if audio.verified() { return Err("fixture ended the producer before asserting startup".into()); }
                println!("PASS: {name} decoded before transfer completion in {} ms ({initial} / {} bytes)", started.elapsed().as_millis(), bytes.len());
                let partial_end = bytes.len() * 3 / 4;
                let future_bytes = bytes[initial..partial_end].to_vec();
                let producer = audio.clone();
                let fill = std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(100));
                    producer.append(&future_bytes).unwrap();
                });
                mpv.command(&["seek", "12", "absolute", "exact"])?;
                let deadline = Instant::now() + Duration::from_secs(3);
                let mut sought = false;
                while Instant::now() < deadline {
                    mpv.wait_event(0.02, |_| false);
                    if position().is_some_and(|value| value >= 11.5) { sought = true; break; }
                }
                fill.join().map_err(|_| "future-byte producer failed".to_owned())?;
                if !sought { return Err(format!("{name} did not seek to newly arriving bytes before producer EOF")); }
                if audio.verified() { return Err("producer reached EOF before seek acceptance".into()); }
                audio.append(&bytes[partial_end..]).map_err(str::to_owned)?;
                audio.finish(None);
                Ok(())
            })();
            audio.finish(Some("Progressive fixture ended."));
            drop(mpv);
            result.expect("real progressive native decode and seek");
        }
    }

    #[cfg(all(windows, target_arch = "x86_64"))]
    #[test]
    fn native_progressive_audio_decodes_before_transfer_completion() {
        let library = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../vendor/x86_64/libmpv-2.dll");
        if !library.is_file() {
            assert!(std::env::var_os("CI").is_none(), "CI did not stage the pinned mpv DLL");
            return;
        }
        let library = library.canonicalize().expect("resolve pinned mpv");
        let _vulkan = unsafe { libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll")) }
            .expect("load pinned Vulkan dependency for progressive fixture");
        verify_progressive_decoder(&library);
    }

    #[cfg(unix)]
    #[test]
    #[ignore = "requires an explicitly supplied local libmpv test runtime"]
    fn local_progressive_audio_decodes_before_transfer_completion() {
        let library = PathBuf::from(std::env::var_os("TSUGI_MPV_TEST_LIBRARY").expect("set local libmpv test runtime"));
        verify_progressive_decoder(&library);
    }

    #[test]
    fn native_replay_gain_bridge_defaults_to_off_and_rejects_unknown_mode() {
        use crate::bridge::Inbound;
        let mut message = serde_json::json!({
            "type": "music-audio-load", "request": "fixture",
            "url": "https://example.test/fixture", "volume": 0.6
        });
        for (setting, expected) in [(None, ReplayGain::Off), (Some("track"), ReplayGain::Track), (Some("album"), ReplayGain::Album)] {
            if let Some(mode) = setting {
                message["replayGain"] = serde_json::json!(mode);
            }
            assert!(matches!(serde_json::from_value::<Inbound>(message.clone()),
                Ok(Inbound::MusicAudioLoad { replay_gain, .. }) if replay_gain == expected));
        }
        message["replayGain"] = serde_json::json!("unsupported");
        assert!(serde_json::from_value::<Inbound>(message).is_err());
    }

    fn verify_manual_pause_and_replay_gain(library: &Path) {
        let silent: Emit = Arc::new(|_| {});
        let source = Source::from_bytes(include_bytes!("../tests/fixtures/progressive-tone.m4a").to_vec()).unwrap();
        let absent = AudioOutput::WasapiShared { device: "wasapi/{00000000-0000-0000-0000-000000000000}".into() };
        let (emit, rx) = mpsc::channel();
        let receiver: Emit = Arc::new(move |message| { let _ = emit.send(message); });
        let explicit = AudioOptions { volume: 0.6, replay_gain: ReplayGain::Off, output: absent };
        assert!(start_session(library, &receiver, "absent".into(), source.clone(), explicit, Instant::now()).is_none());
        assert!(matches!(rx.try_recv(), Ok(Outbound::MusicAudioState { status, position, .. })
            if status == "output-unavailable" && position == 0.0));

        let options = AudioOptions { volume: 0.6, replay_gain: ReplayGain::Album, output: AudioOutput::default() };
        let mut player = Session::new(library, "fixture".into(), source, options, Instant::now(), false).unwrap();
        let deadline = Instant::now() + Duration::from_secs(8);
        while Instant::now() < deadline {
            assert!(player.update(&silent));
            if player.first_audio_reported { break; }
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!(player.first_audio_reported);
        assert_eq!(player.mpv.get_property("replaygain", Kind::String).unwrap().as_str(), Some("album"));

        player.manual_control("pause-fade", 1.0, &silent).unwrap();
        let start = player.manual_fade.as_ref().unwrap().started;
        player.update_manual_fade(start + Duration::from_millis(75), &silent).unwrap();
        assert_eq!(player.flag("pause"), Some(false));
        assert_eq!(player.number("volume"), Some(30.0));

        player.manual_control("volume", 0.4, &silent).unwrap();
        player.update_manual_fade(start + Duration::from_millis(150), &silent).unwrap();
        assert_eq!(player.flag("pause"), Some(true));
        assert_eq!(player.number("volume"), Some(40.0));

        player.manual_control("pause-fade", 0.0, &silent).unwrap();
        player.manual_control("pause-fade", 1.0, &silent).unwrap();
        let second_start = player.manual_fade.as_ref().unwrap().started;
        player.manual_control("pause-fade", 0.0, &silent).unwrap();
        player.update_manual_fade(second_start + Duration::from_millis(200), &silent).unwrap();
        assert_eq!(player.flag("pause"), Some(false));
        assert_eq!(player.number("volume"), Some(40.0));

        let (events, rx) = mpsc::channel();
        let emit: Emit = Arc::new(move |message| { let _ = events.send(message); });
        player.manual_control("stop-fade", 0.0, &emit).unwrap();
        let stop_start = player.manual_fade.as_ref().unwrap().started;
        player.update_manual_fade(stop_start + Duration::from_millis(75), &emit).unwrap();
        assert_eq!(player.number("volume"), Some(20.0));
        assert!(rx.try_recv().is_err());
        player.update_manual_fade(stop_start + Duration::from_millis(150), &emit).unwrap();
        assert!(matches!(rx.try_recv(), Ok(Outbound::MusicAudioState { status, position, .. })
            if status == "stopped" && position == 0.0));
        assert!(player.stopped);
        assert_eq!(player.number("volume"), Some(0.0));
    }

    #[cfg(all(windows, target_arch = "x86_64"))]
    #[test]
    fn native_manual_pause_and_replay_gain_on_pinned_mpv() {
        let library = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../vendor/x86_64/libmpv-2.dll");
        if !library.is_file() {
            assert!(std::env::var_os("CI").is_none(), "CI did not stage the pinned mpv DLL");
            return;
        }
        let library = library.canonicalize().expect("resolve pinned mpv");
        let _vulkan = unsafe { libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll")) }.ok();
        verify_manual_pause_and_replay_gain(&library);
    }

    #[cfg(unix)]
    #[test]
    #[ignore = "requires an explicitly supplied local libmpv test runtime"]
    fn local_native_manual_pause_and_replay_gain() {
        let library = PathBuf::from(std::env::var_os("TSUGI_MPV_TEST_LIBRARY").expect("set local libmpv test runtime"));
        verify_manual_pause_and_replay_gain(&library);
    }

    #[test]
    fn native_crossfade_choices_window_and_equal_power_are_bounded() {
        for value in [0, 1, 2, 4, 6, 9, 255] { assert_eq!(crossfade_seconds(value), 0); }
        for seconds in [3, 5, 8] {
            assert_eq!(crossfade_seconds(seconds), seconds);
            assert!(in_crossfade_window(f64::from(seconds), seconds));
            assert!(!in_crossfade_window(f64::from(seconds) + 0.5, seconds));
        }
        for bad in [f64::NAN, f64::INFINITY, -1.0, 0.1] { assert!(!in_crossfade_window(bad, 3)); }
        for i in 0..=100 {
            let (out, incoming) = crossfade_gains(f64::from(i) / 100.0, 0.8);
            assert!((out * out + incoming * incoming - 0.64).abs() < 1e-10);
            assert!((0.0..=0.8).contains(&out) && (0.0..=0.8).contains(&incoming));
        }
        assert_eq!(crossfade_gains(0.0, 0.0), (0.0, 0.0));
    }

    #[cfg(all(windows, target_arch = "x86_64"))]
    #[test]
    fn native_crossfade_two_pinned_decoders_overlap_and_restore_volume() {
        let library = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../vendor/x86_64/libmpv-2.dll");
        if !library.is_file() {
            assert!(std::env::var_os("CI").is_none(), "CI did not stage the pinned mpv DLL");
            return;
        }
        let library = library.canonicalize().expect("resolve pinned mpv");
        let _vulkan = unsafe { libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll")) }.ok();
        let silent: Emit = Arc::new(|_| {});
        let first = Source::from_bytes(include_bytes!("../tests/fixtures/progressive-tone.webm").to_vec()).unwrap();
        let second = Source::from_bytes(include_bytes!("../tests/fixtures/progressive-tone.m4a").to_vec()).unwrap();
        let mut old = Session::new(&library, "old".into(), first, AudioOptions { volume: 0.8, replay_gain: ReplayGain::Off, output: AudioOutput::default() }, Instant::now(), false).unwrap();
        let mut next = Session::new(&library, "new".into(), second, AudioOptions { volume: 0.0, replay_gain: ReplayGain::Off, output: AudioOutput::default() }, Instant::now(), true).unwrap();
        let deadline = Instant::now() + Duration::from_secs(8);
        while Instant::now() < deadline {
            assert!(old.update(&silent) && next.update(&silent));
            if old.first_audio_reported && next.loaded && next.number("duration").is_some_and(|v| v > 1.0) { break; }
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(old.first_audio_reported && next.loaded);
        assert_eq!(next.flag("pause"), Some(true));
        assert_eq!(next.number("volume"), Some(0.0));
        next.control("pause", 0.0).unwrap();
        let previous_position = old.number("time-pos").unwrap();
        let mut tail = FadeTail { player: old, started: Instant::now(), seconds: 1.0, volume: 0.8 };
        let deadline = Instant::now() + Duration::from_secs(4);
        let mut overlap = false;
        let mut completed = false;
        while Instant::now() < deadline {
            assert!(next.update(&silent));
            if !tail.tick(&next, &silent).unwrap() { completed = true; break; }
            if tail.player.number("volume").is_some_and(|v| v > 2.0 && v < 79.0)
                && next.number("volume").is_some_and(|v| v > 2.0 && v < 79.0)
                && tail.player.number("time-pos").is_some_and(|v| v > previous_position + 0.05)
                && next.number("time-pos").is_some_and(|v| v > 0.05)
            { overlap = true; }
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(overlap && completed, "both real decoders must advance during the bounded ramp");
        assert!((next.number("volume").unwrap() - 80.0).abs() < 0.1);
        assert!(next.number("time-pos").unwrap() > 0.05);
    }

    #[test]
    fn native_dsp_is_a_closed_enum_and_meter_is_bounded() {
        for value in [-1.0, 1.5, 6.0, 7.0, 14.0, f64::NAN, f64::INFINITY] { assert!(dsp_mode(value).is_none()); }
        assert_eq!(dsp_mode(11.0), Some(11));
        assert_eq!(dsp_filters(0), "");
        assert_eq!(dsp_filters(1), "");
        assert!(dsp_filters(3).contains("bass=f=140:g=5"));
        assert!(!dsp_filters(3).contains("astats"));
        assert!(dsp_filters(11).contains("RMS_level"));
        assert_eq!(meter_level("-inf"), Some(0.0));
        assert_eq!(meter_level("-55"), Some(0.0));
        assert_eq!(meter_level("2"), Some(1.0));
        assert_eq!(meter_level("NaN"), None);
    }

    // Exercise the real pinned mpv DLL on the existing Windows validation
    // runner with a generated sine, null audio output and no network access.
    #[cfg(all(windows, target_arch = "x86_64"))]
    #[test]
    fn native_dsp_filters_and_metadata_on_pinned_mpv() {
        let library = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../vendor/x86_64/libmpv-2.dll");
        if !library.is_file() {
            assert!(std::env::var_os("CI").is_none(), "CI did not stage the pinned mpv DLL");
            return;
        }
        let library = library.canonicalize().expect("resolve pinned mpv");
        let _vulkan = unsafe { libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll")) }.ok();
        let mpv = Mpv::new(&library, &[("config","no"),("idle","yes"),("vid","no"),("vo","null"),("ao","null"),("audio-display","no"),("load-scripts","no"),("ytdl","no")]).expect("load pinned mpv");
        let path = std::env::temp_dir().join(format!("tsugi-dsp-test-{}.wav", std::process::id()));
        let samples = 48_000u32 * 4;
        let size = samples * 2;
        let mut wav = Vec::with_capacity((size + 44) as usize);
        wav.extend(b"RIFF"); wav.extend((36 + size).to_le_bytes()); wav.extend(b"WAVEfmt ");
        wav.extend(16u32.to_le_bytes()); wav.extend(1u16.to_le_bytes()); wav.extend(1u16.to_le_bytes());
        wav.extend(48_000u32.to_le_bytes()); wav.extend(96_000u32.to_le_bytes());
        wav.extend(2u16.to_le_bytes()); wav.extend(16u16.to_le_bytes()); wav.extend(b"data"); wav.extend(size.to_le_bytes());
        for i in 0..samples {
            let value = (6000.0 * (i as f64 * 440.0 * std::f64::consts::TAU / 48_000.0).sin()) as i16;
            wav.extend(value.to_le_bytes());
        }
        std::fs::write(&path, wav).expect("write fixture");
        let result = (|| -> Result<f64, String> {
            mpv.command(&["loadfile", path.to_str().ok_or("invalid fixture path")?, "replace"])?;
            let deadline = Instant::now() + Duration::from_secs(8);
            while Instant::now() < deadline {
                match mpv.wait_event(0.05, |_| false) {
                    Some(Event::FileLoaded) => { mpv.set_property("af", &dsp_filters(11))?; }
                    Some(Event::EndFile { .. }) => break,
                    _ => {}
                }
                if let Some(level) = mpv.get_property(METER_PROPERTY, Kind::String).and_then(|value| value.as_str().and_then(meter_level))
                    && level > 0.0
                {
                    mpv.set_property("af", "")?;
                    return Ok(level);
                }
            }
            Err("No real RMS metadata from pinned mpv".into())
        })();
        drop(mpv);
        let _ = std::fs::remove_file(&path);
        assert!(result.is_ok(), "{result:?}");
    }

    #[test]
    fn classifies_failures_without_exposing_stream_urls() {
        assert_eq!(
            classify_log("https: HTTP error 403 https://example.test/?private=hidden"),
            Some(probe_status(403))
        );
        assert_eq!(
            classify_log("The requested URL returned error: 429"),
            Some(probe_status(429))
        );
        assert_eq!(classify_log("https://example.test/?private=hidden"), None);
        assert!(probe_status(206).contains("responds"));
        assert!(probe_status(416).contains("416"));
    }

    #[test]
    fn replay_is_exact_target_bounded_by_time_and_reuses_allocation() {
        let source = Source::from_bytes(b"\x00\x00\x00\x18ftypM4A ".to_vec()).unwrap_or_else(|_| panic!("fixture header"));
        let now = Instant::now();
        let url = "https://www.youtube.com/watch?v=abcdefghijk";
        let replay = Replay { url: url.into(), source: source.clone(), stored: now };
        assert!(replay.usable(url, now));
        assert!(Arc::ptr_eq(&source, &replay.source));
        assert!(!replay.usable("https://www.youtube.com/watch?v=abcdefghijl", now));
        assert!(!replay.usable(url, now + REPLAY_TTL));
        assert!(!replay.usable("file:///test", now));
    }

    #[test]
    fn replay_requires_a_verified_complete_transfer() {
        let now = Instant::now();
        let url = "https://www.youtube.com/watch?v=abcdefghijk";
        let audio = crate::music_resolver::ProgressiveAudio::new();
        audio.append(b"test audio").unwrap();
        let source = Source::from_progressive(audio.clone());
        let replay = Replay { url: url.into(), source, stored: now };
        assert!(!replay.usable(url, now));
        audio.finish(None);
        assert!(replay.usable(url, now));
        let failed = crate::music_resolver::ProgressiveAudio::new();
        failed.append(b"partial audio").unwrap();
        failed.finish(Some("failed"));
        let replay = Replay { url: url.into(), source: Source::from_progressive(failed), stored: now };
        assert!(!replay.usable(url, now));
    }

    #[test]
    fn startup_retry_is_bounded_and_excludes_refusals_and_active_decoders() {
        let url = "https://www.youtube.com/watch?v=abcdefghijk";
        let transient = crate::music_resolver::TRANSIENT_YOUTUBE_NETWORK;
        let elapsed = Duration::from_secs(3);
        assert!(retry_youtube_start(url, false, 0, elapsed, transient));
        assert!(!retry_youtube_start(url, true, 0, elapsed, transient));
        assert!(!retry_youtube_start(url, false, 1, elapsed, transient));
        assert!(!retry_youtube_start(url, false, 0, Duration::from_secs(45), transient));
        assert!(!retry_youtube_start("https://soundcloud.com/example/track", false, 0, elapsed, transient));
        for message in ["YouTube refused access to this stream (HTTP 403).", "YouTube is rate limiting playback (HTTP 429).", "YouTube requires verification.", "cancelled"] {
            assert!(!retry_youtube_start(url, false, 0, elapsed, message));
        }
    }

    #[test]
    fn prefetched_audio_is_exact_target_and_expires() {
        let now = Instant::now();
        let url = "https://www.youtube.com/watch?v=abcdefghijk";
        let item = Prefetch { owner: "first".into(), url: url.into(), started: now, transfer: None, source: None, crossfade_seconds: 0, fade_epoch: 0, gapless_epoch: 0, standby_attempted: false };
        assert!(item.matches(url, now));
        assert!(!item.matches("https://www.youtube.com/watch?v=abcdefghijl", now));
        assert!(!item.matches(url, now + PREFETCH_TTL));
    }

    #[test]
    fn prefetch_waits_for_the_matching_verified_foreground_and_decoder() {
        use crate::music_resolver::ProgressiveAudio;
        let url = "https://www.youtube.com/watch?v=abcdefghijk";
        let mut item = Prefetch { owner: "first".into(), url: url.into(), started: Instant::now(), transfer: None, source: None, crossfade_seconds: 0, fade_epoch: 0, gapless_epoch: 0, standby_attempted: false };
        let audio = ProgressiveAudio::new();
        audio.append(b"test audio").unwrap();
        let source = Source::from_progressive(audio.clone());
        assert!(!item.can_start("first", &source, true), "foreground bytes still arriving");
        audio.finish(None);
        assert!(!item.can_start("first", &source, false), "decoder not playing");
        assert!(!item.can_start("other", &source, true), "stale owner");
        assert!(item.can_start("first", &source, true));
        let failed = ProgressiveAudio::new();
        failed.append(b"partial audio").unwrap();
        failed.finish(Some("failed"));
        assert!(!item.can_start("first", &Source::from_progressive(failed), true));
        item.source = Some(source.clone());
        assert!(!item.can_start("first", &source, true), "do not prepare a second copy");
    }

    #[test]
    fn recent_audio_opt_in_is_process_only_and_revision_invalidates_clear() {
        let state = AtomicU64::new(0);
        assert_eq!(update_recent_audio(&state, "status"), Ok(false));
        assert_eq!(update_recent_audio(&state, "enable"), Ok(true));
        let enabled = state.load(Ordering::Acquire);
        assert_eq!(update_recent_audio(&state, "enable"), Ok(true));
        assert_eq!(state.load(Ordering::Acquire), enabled);
        assert_eq!(update_recent_audio(&state, "clear"), Ok(true));
        assert_ne!(state.load(Ordering::Acquire), enabled);
        assert_eq!(update_recent_audio(&state, "disable"), Ok(false));
        assert_eq!(update_recent_audio(&state, "status"), Ok(false));
        assert!(update_recent_audio(&state, "enable:disk").is_err());
    }

    #[test]
    fn recent_audio_is_exact_bounded_verified_and_expires() {
        use crate::music_resolver::ProgressiveAudio;
        let now = Instant::now();
        let make = |id: &str, verified: bool, failed: bool| {
            let audio = ProgressiveAudio::new();
            audio.append(b"fixture bytes").unwrap();
            if verified { audio.finish(failed.then_some("fixture failure")); }
            Replay { url: format!("https://www.youtube.com/watch?v={id}"),
                source: Source::from_progressive(audio), stored: now }
        };
        let mut history = ReplayHistory::new(2, 1024);
        let first = make("abcdefghijk", true, false);
        let first_url = first.url.clone();
        let second = make("abcdefghijl", true, false);
        let second_url = second.url.clone();
        let third = make("abcdefghijm", true, false);
        let third_url = third.url.clone();
        history.remember(make("abcdefghijn", false, false), now);
        history.remember(make("abcdefghijo", true, true), now);
        assert!(history.entries.is_empty());
        history.remember(first, now);
        history.remember(second, now);
        history.remember(third, now);
        assert!(!history.contains(&first_url, now));
        assert!(history.contains(&second_url, now));
        assert!(history.take(&third_url, now).is_some());
        assert!(!history.contains(&third_url, now));
        assert!(history.take(&second_url, now + REPLAY_TTL).is_none());
        let mut tiny = ReplayHistory::new(3, 1);
        tiny.remember(make("abcdefghijk", true, false), now);
        assert!(tiny.entries.is_empty());
        let mut bytes = ReplayHistory::new(3, 1024);
        let item = make("abcdefghijk", true, false);
        let capacity = item.source.retained_buffer_bytes().unwrap();
        bytes.max_bytes = capacity;
        bytes.remember(item, now);
        bytes.remember(make("abcdefghijl", true, false), now);
        assert_eq!(bytes.entries.len(), 1);
        assert!(bytes.contains(&second_url, now));
        bytes.remember(make("abcdefghijl", true, false), now);
        assert_eq!(bytes.entries.len(), 1);
        bytes.clear();
        assert!(bytes.entries.is_empty());
    }

    #[test]
    fn only_direct_https_media_hosts_are_accepted() {
        assert!(allowed_url("https://rr1.googlevideo.com/videoplayback?x=1"));
        for url in [
            "file:///C:/test.mp3",
            "http://rr1.googlevideo.com/test",
            "https://googlevideo.com.evil.test/a",
            "https://user:pass@googlevideo.com/a",
            "https://googlevideo.com:8443/a",
        ] {
            assert!(!allowed_url(url));
        }
    }
}

#[cfg(test)]
#[path = "music_native_evaluation.rs"]
mod native_evaluation;
