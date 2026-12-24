//! S27.1 evaluation only: an explicit playback grant from a loopback fixture
//! and one sequential response, using the existing native progressive spool.
//! This is not a YouTube client and is never compiled into the application.
//! Reference behavior: resident resolver ownership and pooled connections;
//! no third-party implementation, credentials, or provider URLs are copied.
#[cfg(all(windows, target_arch = "x86_64"))]
use super::{Session, Source, music_stream};
#[cfg(all(windows, target_arch = "x86_64"))]
use crate::mpv::Kind;
use crate::music_resolver::ProgressiveAudio;
use serde::Deserialize;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, SocketAddrV4, TcpListener, TcpStream};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

const A: &str = "Fixture0001";
const B: &str = "Fixture0002";
const MEDIA: &[u8] = include_bytes!("../tests/fixtures/progressive-tone.m4a");
const FIRST: usize = 64 * 1024;
const MAX_MEDIA: u64 = 64 * 1024 * 1024;
const CANCELLED: &str = "Native evaluation selection superseded.";

type Outcome = Result<(), &'static str>;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Grant {
    track: String,
    bytes: u64,
    wait_ms: u64,
    valid_ms: u64,
}

struct Selection {
    generation: u64,
    current: Arc<AtomicU64>,
}

impl Selection {
    fn check(&self) -> Outcome {
        if self.current.load(Ordering::Acquire) == self.generation {
            Ok(())
        } else {
            Err(CANCELLED)
        }
    }

    fn cancel(&self) {
        let _ = self.current.compare_exchange(
            self.generation,
            self.generation + 1,
            Ordering::AcqRel,
            Ordering::Acquire,
        );
    }
}

fn agent() -> ureq::Agent {
    // Loopback fixture only; production TLS and proxy settings are untouched.
    ureq::Agent::config_builder()
        .proxy(None)
        .max_redirects(0)
        .http_status_as_error(false)
        .max_idle_connections(2)
        .max_idle_connections_per_host(2)
        .timeout_connect(Some(Duration::from_secs(2)))
        .timeout_global(Some(Duration::from_secs(12)))
        .build()
        .into()
}

struct Resident {
    origin: String,
    agent: ureq::Agent,
    generation: Arc<AtomicU64>,
}

impl Resident {
    fn new(port: u16) -> Self {
        Self {
            origin: format!("http://{}", SocketAddrV4::new(Ipv4Addr::LOCALHOST, port)),
            agent: agent(),
            generation: Arc::new(AtomicU64::new(0)),
        }
    }

    fn reset_session(&mut self) {
        // Old selections become ineligible; a new session owns a new pool.
        self.generation.fetch_add(1, Ordering::AcqRel);
        self.agent = agent();
    }

    fn select(&self, track: &str) -> Result<Flight, &'static str> {
        if !crate::youtube::music_video_id(track) {
            return Err("Invalid native evaluation track.");
        }
        let selection = Arc::new(Selection {
            generation: self.generation.fetch_add(1, Ordering::AcqRel) + 1,
            current: Arc::clone(&self.generation),
        });
        let (origin, agent, track) = (self.origin.clone(), self.agent.clone(), track.to_owned());
        let audio = ProgressiveAudio::new();
        let (worker_audio, worker_selection) = (Arc::clone(&audio), Arc::clone(&selection));
        let worker = thread::spawn(move || {
            let result = transfer(&origin, &agent, &track, &worker_selection, &worker_audio);
            worker_audio.finish(result.err());
            result
        });
        Ok(Flight {
            selection,
            audio,
            worker: Some(worker),
        })
    }
}

struct Flight {
    selection: Arc<Selection>,
    audio: Arc<ProgressiveAudio>,
    worker: Option<JoinHandle<Outcome>>,
}

impl Flight {
    fn join(mut self) -> Outcome {
        self.worker.take().unwrap().join().expect("native evaluation worker")
    }
}

impl Drop for Flight {
    fn drop(&mut self) {
        if let Some(worker) = self.worker.take() {
            self.selection.cancel();
            self.audio.finish(Some(CANCELLED));
            let _ = worker.join();
        }
    }
}

fn status_ok(status: u16) -> Outcome {
    match status {
        200 => Ok(()),
        401 => Err("Native evaluation authorization required."),
        403 => Err("Native evaluation access refused."),
        429 => Err("Native evaluation rate limited."),
        _ => Err("Native evaluation provider response rejected."),
    }
}

fn transfer(
    origin: &str,
    agent: &ureq::Agent,
    track: &str,
    selection: &Selection,
    audio: &ProgressiveAudio,
) -> Outcome {
    let started = Instant::now();
    selection.check()?;
    let mut response = agent
        .get(format!("{origin}/grant/{track}"))
        .header("Accept", "application/json")
        .call()
        .map_err(|_| "Native evaluation grant request failed.")?;
    status_ok(response.status().as_u16())?;
    let mut payload = Vec::new();
    response.body_mut().as_reader().take(4097).read_to_end(&mut payload)
        .map_err(|_| "Native evaluation grant read failed.")?;
    if payload.len() > 4096 {
        return Err("Native evaluation grant exceeds limit.");
    }
    let grant: Grant = serde_json::from_slice(&payload)
        .map_err(|_| "Native evaluation grant malformed.")?;
    if grant.track != track || grant.bytes < 8 || grant.bytes > MAX_MEDIA
        || grant.wait_ms >= grant.valid_ms || grant.valid_ms > 120_000
    {
        return Err("Native evaluation grant invalid.");
    }
    drop(response);
    selection.check()?;

    let received = Instant::now();
    let available = received + Duration::from_millis(grant.wait_ms);
    let expires = received + Duration::from_millis(grant.valid_ms);
    while Instant::now() < available {
        selection.check()?;
        thread::sleep(available.saturating_duration_since(Instant::now())
            .min(Duration::from_millis(10)));
    }
    selection.check()?;
    if Instant::now() >= expires {
        return Err("Native evaluation grant expired.");
    }

    // One authorized continuous response; no remote seek requests or fallback.
    let mut response = agent
        .get(format!("{origin}/media/{track}"))
        .header("Accept-Encoding", "identity")
        .call()
        .map_err(|_| "Native evaluation media request failed.")?;
    status_ok(response.status().as_u16())?;
    if response.headers().get("content-length")
        .and_then(|v| v.to_str().ok()).and_then(|v| v.parse::<u64>().ok()) != Some(grant.bytes)
        || response.headers().get("content-encoding").is_some_and(|v| v != "identity")
        || response.headers().get("content-type").and_then(|v| v.to_str().ok()) != Some("audio/mp4")
    {
        return Err("Native evaluation invalid media response.");
    }
    selection.check()?;
    audio.set_length(grant.bytes);
    let mut reader = response.body_mut().as_reader();
    let mut header = [0; 8];
    reader.read_exact(&mut header).map_err(|_| "Native evaluation missing media header.")?;
    if &header[4..8] != b"ftyp" {
        return Err("Native evaluation invalid audio header.");
    }
    selection.check()?;
    audio.append(&header)?;
    println!("NATIVE EVALUATION: first media bytes {} ms (fixture)", started.elapsed().as_millis());

    let mut count = 8u64;
    let mut buffer = [0; 32 * 1024];
    while count < grant.bytes {
        selection.check()?;
        let limit = (grant.bytes - count).min(buffer.len() as u64) as usize;
        let n = reader.read(&mut buffer[..limit])
            .map_err(|_| "Native evaluation media read failed.")?;
        if n == 0 {
            return Err("Native evaluation media truncated.");
        }
        selection.check()?;
        audio.append(&buffer[..n])?;
        count += n as u64;
    }
    // Consume the HTTP message boundary so the connection can be reused.
    if reader.read(&mut buffer[..1]).map_err(|_| "Native evaluation media read failed.")? != 0 {
        return Err("Native evaluation media exceeds grant.");
    }
    selection.check()?;
    println!("NATIVE EVALUATION: complete response {} bytes in {} ms (fixture)",
        count, started.elapsed().as_millis());
    Ok(())
}

struct Reply {
    path: String,
    status: u16,
    mime: &'static str,
    body: Vec<u8>,
    declared: usize,
    gate: Option<Receiver<()>>,
    sent: Option<Sender<()>>,
    close: bool,
}

impl Reply {
    fn new(path: String, status: u16, mime: &'static str, body: Vec<u8>) -> Self {
        Self {
            path, status, mime, declared: body.len(), body,
            gate: None, sent: None, close: false,
        }
    }
}

fn grant(track: &str, wait_ms: u64) -> Reply {
    Reply::new(
        format!("/grant/{track}"), 200, "application/json",
        serde_json::to_vec(&serde_json::json!({
            "track": track, "bytes": MEDIA.len(), "wait_ms": wait_ms, "valid_ms": 10_000
        })).unwrap(),
    )
}

fn media(track: &str) -> Reply {
    Reply::new(format!("/media/{track}"), 200, "audio/mp4", MEDIA.to_vec())
}

#[derive(Default)]
struct Stats {
    connections: usize,
    requests: Vec<(String, Instant)>,
}

fn fixture(script: Vec<Reply>) -> (u16, JoinHandle<Stats>) {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let port = listener.local_addr().unwrap().port();
    listener.set_nonblocking(true).unwrap();
    let worker = thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(25);
        let mut stats = Stats::default();
        let mut connection: Option<BufReader<TcpStream>> = None;
        for reply in script {
            loop {
                if connection.is_none() {
                    let stream = loop {
                        match listener.accept() {
                            Ok((stream, _)) => break stream,
                            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock
                                && Instant::now() < deadline => thread::sleep(Duration::from_millis(5)),
                            Err(e) => panic!("native evaluation accept: {e}"),
                        }
                    };
                    stream.set_nonblocking(false).unwrap();
                    stream.set_read_timeout(Some(Duration::from_secs(12))).unwrap();
                    stream.set_write_timeout(Some(Duration::from_secs(12))).unwrap();
                    connection = Some(BufReader::new(stream));
                    stats.connections += 1;
                }
                let reader = connection.as_mut().unwrap();
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap() == 0 {
                    connection = None;
                    continue;
                }
                assert_eq!(line.trim_end(), format!("GET {} HTTP/1.1", reply.path));
                let mut close = reply.close;
                let mut header_bytes = 0;
                loop {
                    line.clear();
                    assert!(reader.read_line(&mut line).unwrap() > 0);
                    if line == "\r\n" { break; }
                    header_bytes += line.len();
                    assert!(header_bytes < 16_384);
                    assert!(!line.to_ascii_lowercase().starts_with("range:"));
                    if line.trim().eq_ignore_ascii_case("connection: close") { close = true; }
                }
                stats.requests.push((reply.path.clone(), Instant::now()));
                let stream = reader.get_mut();
                write!(stream, "HTTP/1.1 {} Fixture\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: {}\r\n\r\n",
                    reply.status, reply.mime, reply.declared, if close { "close" } else { "keep-alive" }).unwrap();
                if let Some(gate) = &reply.gate {
                    stream.write_all(&reply.body[..FIRST]).unwrap();
                    stream.flush().unwrap();
                    gate.recv_timeout(Duration::from_secs(8)).expect("fixture gate release");
                    stream.write_all(&reply.body[FIRST..]).unwrap();
                } else {
                    stream.write_all(&reply.body).unwrap();
                }
                stream.flush().unwrap();
                if let Some(sent) = &reply.sent { let _ = sent.send(()); }
                if close { connection = None; }
                break;
            }
        }
        stats
    });
    (port, worker)
}

fn assert_complete(audio: &ProgressiveAudio) {
    assert!(audio.verified(), "entire media must be verified");
    assert_eq!(audio.length(), Some(MEDIA.len() as u64));
    let mut reconstructed = Vec::new();
    while reconstructed.len() < MEDIA.len() {
        let (part, size) = audio.read(reconstructed.len() as u64, FIRST).unwrap();
        assert_eq!(size, Some(MEDIA.len() as u64));
        assert!(!part.is_empty());
        reconstructed.extend_from_slice(&part);
    }
    assert_eq!(reconstructed, MEDIA);
    let last = MEDIA.len() - 1024;
    assert_eq!(audio.read(last as u64, 1024).unwrap().0, MEDIA[last..]);
}

#[test]
fn pooled_full_responses_across_distinct_tracks() {
    let (port, server) = fixture(vec![grant(A, 0), media(A), grant(B, 0), media(B)]);
    let resolver = Resident::new(port);
    for id in [A, B] {
        let flight = resolver.select(id).unwrap();
        let audio = Arc::clone(&flight.audio);
        flight.join().unwrap();
        assert_complete(&audio);
    }
    let stats = server.join().unwrap();
    assert_eq!(stats.connections, 1, "connection should survive track changes");
    assert_eq!(stats.requests.len(), 4);
}

#[test]
fn wait_is_respected_and_refusal_is_terminal() {
    let (port, server) = fixture(vec![grant(A, 120),
        Reply::new(format!("/media/{A}"), 403, "text/plain", Vec::new())]);
    let resolver = Resident::new(port);
    let flight = resolver.select(A).unwrap();
    let audio = Arc::clone(&flight.audio);
    assert_eq!(flight.join(), Err("Native evaluation access refused."));
    assert!(!audio.ready());
    assert!(!audio.verified());
    let stats = server.join().unwrap();
    assert_eq!(stats.requests.len(), 2);
    assert!(stats.requests[1].1.duration_since(stats.requests[0].1) >= Duration::from_millis(120));
}

#[test]
fn session_reset_revokes_pending_selection_and_pool() {
    let (sent, received) = mpsc::channel();
    let mut first = grant(A, 1_000);
    first.sent = Some(sent);
    let (port, server) = fixture(vec![first, grant(B, 0), media(B)]);
    let mut resolver = Resident::new(port);
    let old = resolver.select(A).unwrap();
    let old_audio = Arc::clone(&old.audio);
    received.recv_timeout(Duration::from_secs(3)).unwrap();
    resolver.reset_session();
    assert_eq!(old.join(), Err(CANCELLED));
    assert!(!old_audio.verified());
    let flight = resolver.select(B).unwrap();
    let audio = Arc::clone(&flight.audio);
    flight.join().unwrap();
    assert_complete(&audio);
    let stats = server.join().unwrap();
    assert_eq!(stats.connections, 2);
    assert_eq!(stats.requests.iter().map(|(p, _)| p.as_str()).collect::<Vec<_>>(),
        vec!["/grant/Fixture0001", "/grant/Fixture0002", "/media/Fixture0002"]);
}

#[test]
fn rapid_selection_revokes_old_grant_without_waiting_for_it() {
    let (sent, received) = mpsc::channel();
    let mut first = grant(A, 2_000);
    first.sent = Some(sent);
    first.close = true;
    let (port, server) = fixture(vec![first, grant(B, 0), media(B)]);
    let resolver = Resident::new(port);
    let old = resolver.select(A).unwrap();
    let old_audio = Arc::clone(&old.audio);
    received.recv_timeout(Duration::from_secs(3)).unwrap();
    let next = resolver.select(B).unwrap();
    let audio = Arc::clone(&next.audio);
    assert_eq!(old.join(), Err(CANCELLED));
    assert!(!old_audio.verified());
    next.join().unwrap();
    assert_complete(&audio);
    let stats = server.join().unwrap();
    assert_eq!(stats.requests.iter().map(|(p, _)| p.as_str()).collect::<Vec<_>>(),
        vec!["/grant/Fixture0001", "/grant/Fixture0002", "/media/Fixture0002"]);
}

#[test]
fn truncated_response_is_not_a_completed_track() {
    let mut short = media(A);
    short.body.truncate(FIRST);
    short.close = true;
    let (port, server) = fixture(vec![grant(A, 0), short]);
    let resolver = Resident::new(port);
    let flight = resolver.select(A).unwrap();
    let audio = Arc::clone(&flight.audio);
    assert!(flight.join().is_err());
    assert!(!audio.verified());
    assert!(audio.failure().is_some());
    assert_eq!(server.join().unwrap().requests.len(), 2);
}

#[test]
fn malformed_grant_never_opens_media() {
    let (port, server) = fixture(vec![Reply::new(
        format!("/grant/{A}"), 200, "application/json",
        serde_json::to_vec(&serde_json::json!({
            "track": B, "bytes": MEDIA.len(), "wait_ms": 0, "valid_ms": 1000,
        })).unwrap(),
    )]);
    let resolver = Resident::new(port);
    assert!(resolver.select("invalid").is_err());
    assert_eq!(resolver.select(A).unwrap().join(), Err("Native evaluation grant invalid."));
    assert_eq!(server.join().unwrap().requests.len(), 1);
}

#[cfg(all(windows, target_arch = "x86_64"))]
#[test]
fn native_decoder_starts_before_eof_then_seeks_into_complete_response() {
    use std::path::PathBuf;
    let library = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../vendor/x86_64/libmpv-2.dll")
        .canonicalize().expect("pinned mpv must be staged");
    let _vulkan = unsafe { libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll")) }
        .expect("pinned Vulkan dependency");
    let prepared = Session::prepare_decoder(&library).expect("prepare pinned native decoder");
    let (release, gate) = mpsc::channel();
    let mut first = media(A);
    first.gate = Some(gate);
    let (port, server) = fixture(vec![grant(A, 0), first]);
    let resolver = Resident::new(port);
    let flight = resolver.select(A).unwrap();
    let audio = Arc::clone(&flight.audio);
    let source = Source::from_progressive(Arc::clone(&audio));
    let mpv = prepared;
    let ready_deadline = Instant::now() + Duration::from_secs(4);
    while !audio.ready() && Instant::now() < ready_deadline {
        thread::sleep(Duration::from_millis(10));
    }
    assert!(audio.ready());
    assert!(!audio.verified());
    // Keep source alive until mpv drops. Release the producer before any assertion
    // of decoder success so an unexpected decoder failure cannot strand the fixture.
    unsafe { music_stream::register(&mpv, &source).unwrap(); }
    let started = Instant::now();
    mpv.command(&["loadfile", "tsugi-audio://track", "replace"]).unwrap();
    let position = || mpv.get_property("time-pos", Kind::Double).and_then(|v| v.as_f64());
    let deadline = Instant::now() + Duration::from_secs(3);
    let mut advanced = false;
    while Instant::now() < deadline {
        mpv.wait_event(0.02, |_| false);
        if position().is_some_and(|p| p > 0.05) { advanced = true; break; }
    }
    let elapsed = started.elapsed().as_millis();
    let before_eof = !audio.verified();
    release.send(()).unwrap();
    flight.join().unwrap();
    assert!(advanced && before_eof, "decoder must advance before provider EOF");
    println!("NATIVE EVALUATION: initial decoder advance in {elapsed} ms (fixture)");
    assert_complete(&audio);
    mpv.command(&["seek", "12", "absolute", "exact"]).unwrap();
    let deadline = Instant::now() + Duration::from_secs(3);
    while Instant::now() < deadline {
        mpv.wait_event(0.02, |_| false);
        if position().is_some_and(|p| p >= 11.5) { break; }
    }
    assert!(position().is_some_and(|p| p >= 11.5));
    drop(mpv);
    assert_eq!(server.join().unwrap().requests.len(), 2);
}

// Exercise the same Load command as a manual click, with the normal Windows
// transport and a new actor (empty replay/history/prefetch). No fallback comparisons.
#[cfg(all(windows, target_arch = "x86_64",
    not(any(feature = "direct-music-experiment", feature = "resident-music-experiment"))))]
#[test]
#[ignore = "requires a selected recording and the staged Windows music tools"]
fn selected_track_normal_cold_start() {
    use crate::bridge::Outbound;
    use super::{Command, MusicAudio};

    let id = std::env::var("TSUGI_NATIVE_TEST_TRACK").unwrap();
    let url = crate::music_resolver::target(&id).unwrap();
    let library = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../vendor/x86_64/libmpv-2.dll").canonicalize().unwrap();
    let _vulkan = unsafe {
        libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll"))
    }.unwrap();
    let (events, rx) = mpsc::channel();
    let actor = MusicAudio::new(library, Arc::new(move |message| {
        if let Outbound::MusicAudioState { status, position, error, .. } = message {
            let _ = events.send((status, position, error));
        }
    })).unwrap();
    let start = Instant::now();
    assert!(actor.send(Command::Load {
        request: "music-audio-1".into(), url, volume: 0.5,
        replay_gain: crate::music_audio::ReplayGain::Off,
        output: crate::music_audio::AudioOutput::default(),
        fade_from: None, fade_epoch: 0,
    }));
    let deadline = start + Duration::from_secs(90);
    loop {
        let (status, position, error) = rx.recv_timeout(
            deadline.saturating_duration_since(Instant::now())
        ).expect("normal playback produced no advancing state before deadline");
        assert_ne!(status, "error", "normal playback at {} ms: {}",
            start.elapsed().as_millis(), error.as_deref().unwrap_or("unknown failure"));
        if position > 0.0 {
            println!("NORMAL COLD PLAYBACK: first advancing state at {} ms", start.elapsed().as_millis());
            break;
        }
    }
    assert!(actor.send(Command::Stop));
}

// Research-only; compiled inside the existing native evaluation test module.
include!("music_resident_pipe_evaluation.rs");
