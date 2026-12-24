//! Two-slot native playlist on one mpv handle. Only verified, format-compatible
//! audio can be appended; mpv itself retains the output and joins at natural EOF.
use std::ffi::CStr;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use crate::mpv::{Event, Kind, Mpv};
use crate::music_stream::{self, Source};

pub(crate) const OPTIONS: &[(&str, &str)] = &[("gapless-audio", "weak"), ("prefetch-playlist", "yes")];
const URI: &str = "tsugi-gapless://";
const STATE_ERROR: &str = "The native gapless playlist could not be updated.";

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Format {
    codec: String,
    samplerate: u32,
    layout: String,
    sample_format: String,
}

impl Format {
    pub(crate) fn read(mpv: &Mpv) -> Option<Self> {
        fn string(mpv: &Mpv, name: &str) -> Option<String> {
            let value = mpv.get_property(name, Kind::String)?;
            let text = value.as_str()?;
            (!text.is_empty() && text.len() <= 80
                && text.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b' ' | b'_' | b'-' | b'.' | b'+' | b'(' | b')')))
                .then(|| text.to_owned())
        }
        let samplerate = mpv.get_property("audio-params/samplerate", Kind::Double)?.as_f64()?;
        if !samplerate.is_finite() || !(8000.0..=768000.0).contains(&samplerate) {
            return None;
        }
        Some(Self {
            codec: string(mpv, "current-tracks/audio/codec")?,
            samplerate: samplerate as u32,
            layout: string(mpv, "audio-params/channels")?,
            sample_format: string(mpv, "audio-params/format")?,
        })
    }
}

struct Slot {
    id: u64,
    source: Arc<Source>,
}

struct Slots {
    current: Slot,
    next: Option<Slot>,
}

/// Callback cookies take an independent Arc, so clearing a prefetched entry
/// cannot invalidate a decoder's outstanding read.
pub(crate) struct StreamSlots(Mutex<Slots>);

impl StreamSlots {
    pub(crate) fn source(&self, uri: &CStr) -> Option<Arc<Source>> {
        let raw = uri.to_str().ok()?.strip_prefix(URI)?;
        let id: u64 = raw.parse().ok()?;
        if id.to_string() != raw { return None; }
        let slots = self.0.lock().ok()?;
        if slots.current.id == id {
            Some(slots.current.source.clone())
        } else {
            slots.next.as_ref().filter(|slot| slot.id == id).map(|slot| slot.source.clone())
        }
    }
}

pub(crate) struct Handoff<T> {
    pub(crate) target: T,
    pub(crate) source: Arc<Source>,
}

pub(crate) struct Gapless<T> {
    slots: Arc<StreamSlots>,
    current: u64,
    ticket: u64,
    waiting: Option<(u64, T)>,
}

fn uri(id: u64) -> String {
    format!("{URI}{id}")
}

fn current_uri_matches(mpv: &Mpv, id: u64) -> bool {
    mpv.get_property("path", Kind::String).is_some_and(|path| path.as_str().is_some_and(|path| path == uri(id)))
}

fn buffered(source: &Source) -> bool {
    source.transfer_verified() && source.failure().is_none()
        && source.retained_buffer_bytes().is_some_and(|bytes| bytes > 0)
}

/// Run on a bounded worker, not the playback event loop. This is a muted
/// decoder probe of the already verified buffer; it cannot start another stream.
pub(crate) fn probe(library: &Path, source: Arc<Source>) -> Option<Format> {
    if !buffered(&source) { return None; }
    let mpv = Mpv::new(library, &[
        ("config", "no"), ("idle", "yes"), ("vid", "no"), ("vo", "null"),
        ("ao", "null"), ("pause", "yes"), ("load-scripts", "no"), ("ytdl", "no"),
    ]).ok()?;
    // SAFETY: local drop order keeps source alive after mpv.
    unsafe { music_stream::register(&mpv, &source).ok()? };
    mpv.command(&["loadfile", "tsugi-audio://track", "replace"]).ok()?;
    let limit = Instant::now() + Duration::from_secs(2);
    while Instant::now() < limit {
        if let Some(format) = Format::read(&mpv) { return Some(format); }
        match mpv.wait_event(0.02, |_| false) {
            Some(Event::EndFile { .. } | Event::Shutdown) => break,
            _ => {}
        }
    }
    None
}

impl<T> Gapless<T> {
    /// # Safety
    /// Drop mpv before this value, which owns its registered callback context.
    pub(crate) unsafe fn attach(mpv: &Mpv, source: Arc<Source>) -> Result<Self, String> {
        let slots = Arc::new(StreamSlots(Mutex::new(Slots { current: Slot { id: 1, source }, next: None })));
        // SAFETY: the owner keeps this value after mpv and Session destroys mpv first.
        unsafe { music_stream::register_gapless(mpv, &slots)? };
        Ok(Self { slots, current: 1, ticket: 1, waiting: None })
    }

    pub(crate) fn open_first(&self, mpv: &Mpv) -> Result<(), String> {
        mpv.command(&["loadfile", uri(self.current).as_str(), "replace"])
    }

    pub(crate) fn is_armed(&self) -> bool {
        self.waiting.is_some()
    }

    pub(crate) fn target(&self) -> Option<&T> {
        self.waiting.as_ref().map(|(_, target)| target)
    }

    /// Probe the candidate independently; never use catalog codec/bitrate as proof.
    pub(crate) fn arm(&mut self, mpv: &Mpv, candidate: Arc<Source>, format: &Format, target: T) -> Result<bool, String> {
        if self.is_armed() || !buffered(&candidate) || !current_uri_matches(mpv, self.current)
            || Format::read(mpv).as_ref() != Some(format)
            || !self.slots.0.lock().ok().is_some_and(|slots| buffered(&slots.current.source))
        {
            return Ok(false);
        }
        self.ticket = self.ticket.checked_add(1).ok_or(STATE_ERROR)?;
        let id = self.ticket;
        self.slots.0.lock().map_err(|_| STATE_ERROR)?.next = Some(Slot { id, source: candidate });
        // Do not hold the slots mutex while dispatching to mpv.
        if let Err(error) = mpv.command(&["loadfile", uri(id).as_str(), "append"]) {
            self.slots.0.lock().map_err(|_| STATE_ERROR)?.next = None;
            return Err(error);
        }
        self.waiting = Some((id, target));
        Ok(true)
    }

    /// Cancel shuffle/repeat/seek/queue changes before their next intentional
    /// action. False means a switch raced cancellation, so stop the handle.
    pub(crate) fn cancel(&mut self, mpv: &Mpv) -> Result<bool, String> {
        if !self.is_armed() { return Ok(true); }
        mpv.command(&["playlist-clear"])?;
        if !current_uri_matches(mpv, self.current) { return Ok(false); }
        self.waiting = None;
        self.slots.0.lock().map_err(|_| STATE_ERROR)?.next = None;
        Ok(true)
    }

    /// Only call on FileLoaded. EndFile by itself is not a successful handoff.
    pub(crate) fn handoff(&mut self, mpv: &Mpv) -> Result<Option<Handoff<T>>, String> {
        let Some((id, _)) = self.waiting.as_ref() else { return Ok(None); };
        if !current_uri_matches(mpv, *id) { return Ok(None); }
        let (id, target) = self.waiting.take().ok_or(STATE_ERROR)?;
        let source = {
            let mut slots = self.slots.0.lock().map_err(|_| STATE_ERROR)?;
            let next = slots.next.take().filter(|slot| slot.id == id).ok_or(STATE_ERROR)?;
            let source = next.source.clone();
            slots.current = next;
            source
        };
        self.current = id;
        // Remove past items now; the active file and its device are unchanged.
        mpv.command(&["playlist-clear"])?;
        Ok(Some(Handoff { target, source }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(target_os = "linux")]
    use std::path::PathBuf;

    fn tone(rate: u32, amplitude: i16) -> Arc<Source> {
        let frames = rate * 6 / 5;
        let size = frames * 4;
        let mut bytes = Vec::with_capacity((44 + size) as usize);
        bytes.extend(b"RIFF");
        bytes.extend((36 + size).to_le_bytes());
        bytes.extend(b"WAVEfmt ");
        bytes.extend(16_u32.to_le_bytes());
        bytes.extend(1_u16.to_le_bytes());
        bytes.extend(2_u16.to_le_bytes());
        bytes.extend(rate.to_le_bytes());
        bytes.extend((rate * 4).to_le_bytes());
        bytes.extend(4_u16.to_le_bytes());
        bytes.extend(16_u16.to_le_bytes());
        bytes.extend(b"data");
        bytes.extend(size.to_le_bytes());
        for frame in 0..frames {
            let n = if frame / 24 % 2 == 0 { -amplitude } else { amplitude };
            bytes.extend(n.to_le_bytes());
            bytes.extend(n.to_le_bytes());
        }
        Source::from_bytes(bytes).expect("PCM fixture")
    }

    #[test]
    fn rejects_stale_and_noncanonical_slot_paths() {
        let first = tone(48000, 11000);
        let second = tone(48000, 23000);
        let slots = StreamSlots(Mutex::new(Slots {
            current: Slot { id: 1, source: first.clone() },
            next: Some(Slot { id: 2, source: second.clone() }),
        }));
        assert!(Arc::ptr_eq(&slots.source(c"tsugi-gapless://1").unwrap(), &first));
        assert!(Arc::ptr_eq(&slots.source(c"tsugi-gapless://2").unwrap(), &second));
        for uri in [c"tsugi-audio://track", c"tsugi-gapless://1?x", c"tsugi-gapless://+1",
            c"tsugi-gapless://01", c"tsugi-gapless://3"] {
            assert!(slots.source(uri).is_none());
        }
        slots.0.lock().unwrap().next = None;
        assert!(slots.source(c"tsugi-gapless://2").is_none());
    }

    /// The isolated PulseAudio monitor records callbacks from the TSUGI source
    /// router. Set TSUGI_GAPLESS_CASE to no, weak, cancel, or cancel-race to select the A/B case.
    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "requires the isolated PulseAudio output fixture and libmpv"]
    fn native_gapless_real_output() {
        let library = PathBuf::from(std::env::var_os("TSUGI_MPV_TEST_LIBRARY").expect("local libmpv"));
        let case = std::env::var("TSUGI_GAPLESS_CASE").expect("A/B case");
        let (first, next) = (tone(48000, 11000), tone(48000, 23000));
        let format = probe(&library, next.clone()).expect("real decoder reported candidate format");
        let mismatch = probe(&library, tone(44100, 23000)).expect("real decoder reports mismatched rate");
        let options = [
            ("config", "no"), ("idle", "yes"), ("vid", "no"), ("ao", "pulse"), ("pause", "yes"),
            ("audio-client-name", "TSUGI GAPLESS TEST"),
        ];
        // Match Session's runtime options and critical drop order.
        struct Sample { mpv: Mpv, chain: Gapless<&'static str> }
        let mpv = Mpv::new(&library, &options).unwrap();
        for (key, value) in OPTIONS {
            let value = if case == "no" && *key == "gapless-audio" { "no" } else { value };
            mpv.set_property(key, value).expect("runtime gapless option");
        }
        let chain = unsafe { Gapless::attach(&mpv, first).unwrap() };
        let mut audio = Sample { mpv, chain };
        audio.chain.open_first(&audio.mpv).unwrap();
        let start = Instant::now();
        while Format::read(&audio.mpv).is_none() {
            assert!(start.elapsed() < Duration::from_secs(3), "foreground format missing");
            audio.mpv.wait_event(0.02, |_| false);
        }
        assert!(!audio.chain.arm(&audio.mpv, next.clone(), &mismatch, "unexpected").unwrap());
        assert!(audio.chain.arm(&audio.mpv, next.clone(), &format, "next recording").unwrap());
        assert!(!audio.chain.arm(&audio.mpv, next.clone(), &format, "duplicate").unwrap());
        if case == "cancel" {
            assert!(audio.chain.cancel(&audio.mpv).unwrap());
            assert!(!audio.chain.is_armed());
        }
        audio.mpv.set_property("pause", "no").unwrap();
        let mut ended = 0;
        let mut handoffs = 0;
        let end_target = if case == "cancel" { 1 } else { 2 };
        while ended < end_target && start.elapsed() < Duration::from_secs(10) {
            match audio.mpv.wait_event(0.05, |_| false) {
                Some(Event::EndFile { reason, .. }) => {
                    assert_eq!(reason, "eof");
                    ended += 1;
                }
                Some(Event::FileLoaded) => {
                    if case == "cancel-race" && ended == 1 {
                        assert!(!audio.chain.cancel(&audio.mpv).unwrap(),
                            "an already-loaded successor requires stopping the stale handle");
                        return;
                    }
                    if let Some(handoff) = audio.chain.handoff(&audio.mpv).unwrap() {
                        assert_eq!(ended, 1, "do not announce the next file before its predecessor ends");
                        assert_eq!(handoff.target, "next recording");
                        assert!(Arc::ptr_eq(&handoff.source, &next));
                        handoffs += 1;
                    }
                }
                _ => {}
            }
        }
        assert_ne!(case, "cancel-race", "the successor never reached its cancellation race");
        assert_eq!(ended, end_target, "each intended recording decoded to EOF");
        assert_eq!(handoffs, end_target - 1, "exact ownership handoff used");
        assert!(!audio.chain.is_armed());
    }
}
