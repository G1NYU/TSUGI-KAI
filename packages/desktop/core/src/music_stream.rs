//! Bounded, seekable media reader for the independent music decoder.
//! Windows reads a bounded progressive yt-dlp spool; other platforms retain HTTPS ranges.
//! Authentication errors remain terminal.
use std::ffi::{CStr, c_char, c_int, c_void};
use std::io::Read;
use std::sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}};
use std::time::Duration;

use crate::mpv::{Handle, Mpv};

const CHUNK: u64 = 512 * 1024;
const PROGRESSIVE_CHUNK: u64 = 64 * 1024;
const MAX_SIZE: u64 = 1024 * 1024 * 1024;
const URI: &CStr = c"tsugi-audio://track";
const LOAD_FAILED: c_int = -13;

enum NetworkRequest { Form(String), Get(Option<ureq::http::HeaderValue>) }
struct NetworkSession { request: NetworkRequest, active: Arc<AtomicBool> }

pub(crate) struct Source {
    url: String,
    headers: crate::music_resolver::MediaHeaders,
    agent: ureq::Agent,
    failure: Mutex<Option<&'static str>>,
    network: Option<NetworkSession>,
    buffered: Option<Vec<u8>>,
    progressive: Option<Arc<crate::music_resolver::ProgressiveAudio>>,
}

impl Source {
    pub(crate) fn new(url: &str, headers: crate::music_resolver::MediaHeaders) -> Arc<Self> {
        Self::with_buffer(url, headers, None)
    }

    pub(crate) fn network(url: &str, body: String, active: Arc<AtomicBool>, agent: ureq::Agent) -> Arc<Self> {
        Self::with_network(url, NetworkRequest::Form(body), active, agent)
    }

    pub(crate) fn network_get(url: &str, auth: Option<ureq::http::HeaderValue>, active: Arc<AtomicBool>, agent: ureq::Agent) -> Arc<Self> {
        Self::with_network(url, NetworkRequest::Get(auth), active, agent)
    }

    fn with_network(url: &str, request: NetworkRequest, active: Arc<AtomicBool>, agent: ureq::Agent) -> Arc<Self> {
        Arc::new(Self {
            url: url.to_owned(), headers: Vec::new(), agent,
            failure: Mutex::new(None), network: Some(NetworkSession { request, active }),
            buffered: None, progressive: None,
        })
    }

    pub(crate) fn from_bytes(bytes: Vec<u8>) -> Result<Arc<Self>, &'static str> {
        if !media_header(&bytes) || bytes.len() as u64 > MAX_SIZE {
            return Err("Music transfer did not return recognized audio container.");
        }
        Ok(Self::with_buffer("", Vec::new(), Some(bytes)))
    }

    pub(crate) fn from_progressive(audio: Arc<crate::music_resolver::ProgressiveAudio>) -> Arc<Self> {
        let mut source = Self::with_buffer("", Vec::new(), None);
        Arc::get_mut(&mut source).expect("new audio source").progressive = Some(audio);
        source
    }

    fn with_buffer(
        url: &str,
        headers: crate::music_resolver::MediaHeaders,
        buffered: Option<Vec<u8>>,
    ) -> Arc<Self> {
        Arc::new(Self {
            url: url.to_owned(),
            headers,
            agent: ureq::Agent::config_builder()
                .timeout_global(Some(Duration::from_secs(8)))
                .https_only(true)
                .max_redirects(0)
                .http_status_as_error(false)
                .build()
                .into(),
            failure: Mutex::new(None),
            network: None,
            buffered,
            progressive: None,
        })
    }

    fn fail(&self, message: &'static str) {
        if let Ok(mut failure) = self.failure.lock() {
            *failure = Some(message);
        }
    }

    pub(crate) fn failure(&self) -> Option<&'static str> {
        if self.network.as_ref().is_some_and(|session| !session.active.load(Ordering::Acquire)) {
            return Some("Network music was disconnected.");
        }
        self.failure.lock().ok().and_then(|value| *value)
            .or_else(|| self.progressive.as_ref().and_then(|audio| audio.failure()))
    }

    pub(crate) fn transfer_verified(&self) -> bool {
        self.progressive.as_ref().is_none_or(|audio| audio.verified())
    }

    pub(crate) fn retained_buffer_bytes(&self) -> Option<usize> {
        if self.failure().is_some() { return None; }
        if let Some(audio) = &self.progressive { return audio.retained_buffer_bytes(); }
        self.buffered.as_ref().map(Vec::capacity)
    }

    #[cfg(test)]
    pub(crate) fn initial_network_bytes(&self) -> Result<Vec<u8>, &'static str> {
        self.fetch(0, None).map(|chunk| chunk.bytes)
    }

    fn fetch(&self, start: u64, total: Option<u64>) -> Result<Chunk, &'static str> {
        if self.failure().is_some() {
            return Err("The media reader has stopped.");
        }
        if let Some(audio) = &self.progressive {
            let (bytes, length) = audio.read(start, PROGRESSIVE_CHUNK as usize)?;
            if start == 0 && !media_header(&bytes) { return Err("Music transfer did not return recognized audio container."); }
            return Ok(Chunk { start, size: length.unwrap_or(64 * 1024 * 1024), bytes });
        }
        if let Some(bytes) = &self.buffered {
            let size = bytes.len() as u64;
            if start >= size || total.is_some_and(|known| known != size) {
                return Err("Invalid buffered audio range.");
            }
            let end = (start + CHUNK).min(size);
            return Ok(Chunk {
                start,
                size,
                bytes: bytes[start as usize..end as usize].to_vec(),
            });
        }
        let end = (start + CHUNK - 1).min(total.unwrap_or(MAX_SIZE) - 1);
        let range = format!("bytes={start}-{end}");
        let mut response = if let Some(NetworkSession { request: NetworkRequest::Form(body), .. }) = &self.network {
            self.agent.post(&self.url)
                .header("Range", &range)
                .header("Accept-Encoding", "identity")
                .header("Content-Type", "application/x-www-form-urlencoded")
                .send(body.as_bytes())
        } else {
            let request = self.agent.get(&self.url)
                .header("Range", &range)
                .header("Accept-Encoding", "identity");
            let request = match &self.network {
                Some(NetworkSession { request: NetworkRequest::Get(Some(auth)), .. }) =>
                    request.header("Authorization", auth.clone()),
                Some(_) => request,
                // Preserve the established provider transport behavior.
                None => request.header("Connection", "close"),
            };
            self.headers.iter().fold(request, |req, (name, value)| {
                req.header(name.as_str(), value.as_str())
            }).call()
        }.map_err(|_| "Music HTTPS transport could not connect.")?;
        let status = response.status().as_u16();
        if status != 206 {
            return Err(match status {
                200 => "Stream server did not honor the audio byte range (HTTP 200).",
                401 => "The stream server requires authorization (HTTP 401).",
                403 => "The stream server refused access (HTTP 403).",
                404 => "The stream is not available (HTTP 404).",
                410 => "The stream has expired (HTTP 410).",
                416 => "The stream rejected the byte range (HTTP 416).",
                429 => "The stream server is rate limiting playback (HTTP 429).",
                300..=399 => "The stream server returned an unsupported redirect.",
                _ => "The stream server returned an unexpected HTTP status.",
            });
        }
        let header = response
            .headers()
            .get("content-range")
            .and_then(|value| value.to_str().ok())
            .ok_or("Stream response has no Content-Range.")?;
        let (actual_start, actual_end, size) =
            parse_range(header).ok_or("Stream response has an invalid Content-Range.")?;
        if actual_start != start
            || actual_end != end.min(size - 1)
            || total.is_some_and(|known| known != size)
        {
            return Err("Stream response returned an inconsistent byte range.");
        }
        if response
            .headers()
            .get("content-encoding")
            .is_some_and(|value| value != "identity")
        {
            return Err("Stream response used an unsupported content encoding.");
        }
        let expected = (actual_end - start + 1) as usize;
        let mut bytes = Vec::with_capacity(expected);
        response
            .body_mut()
            .as_reader()
            .take(expected as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| "Music HTTPS transport could not read the audio bytes.")?;
        if bytes.len() != expected {
            return Err("Stream response contained incomplete audio bytes.");
        }
        if start == 0 && !media_header(&bytes) {
            return Err("HTTPS response does not contain a recognized audio header.");
        }
        Ok(Chunk { start, size, bytes })
    }
}

fn parse_range(header: &str) -> Option<(u64, u64, u64)> {
    let (range, size) = header.strip_prefix("bytes ")?.split_once('/')?;
    let (start, end) = range.split_once('-')?;
    let (start, end, size) = (start.parse().ok()?, end.parse().ok()?, size.parse().ok()?);
    if start <= end && end < size && size <= MAX_SIZE && end - start < CHUNK {
        Some((start, end, size))
    } else {
        None
    }
}

fn media_header(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3])
        || bytes.get(4..8).is_some_and(|kind| kind == b"ftyp")
        || bytes.starts_with(b"OggS\0")
        || bytes.starts_with(b"fLaC")
        || (bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WAVE"))
        || (bytes.starts_with(b"ID3") && bytes.get(3).is_some_and(|v|(2..=4).contains(v))
            && bytes.get(6..10).is_some_and(|v|v.iter().all(|b|b&0x80==0)))
        || bytes.get(..4).is_some_and(|h|h[0]==0xff && h[1]&0xe0==0xe0
            && h[1]&0x18!=0x08 && h[1]&0x06!=0 && h[2]&0xf0!=0xf0
            && h[2]&0x0c!=0x0c)
}

struct Chunk {
    start: u64,
    size: u64,
    bytes: Vec<u8>,
}

struct Reader {
    source: Arc<Source>,
    chunk: Chunk,
    position: u64,
}

impl Reader {
    fn read(&mut self, output: &mut [u8]) -> Result<usize, &'static str> {
        if self.position >= self.chunk.size || output.is_empty() {
            return Ok(0);
        }
        if self.position < self.chunk.start
            || self.position - self.chunk.start >= self.chunk.bytes.len() as u64
        {
            let start = if self.source.progressive.is_some() { self.position } else { self.position / CHUNK * CHUNK };
            self.chunk = self.source.fetch(start, Some(self.chunk.size))?;
        }
        if self.position >= self.chunk.size || self.chunk.bytes.is_empty() { return Ok(0); }
        let offset = (self.position - self.chunk.start) as usize;
        let count = output.len().min(self.chunk.bytes.len() - offset);
        output[..count].copy_from_slice(&self.chunk.bytes[offset..offset + count]);
        self.position += count as u64;
        Ok(count)
    }
}

// ABI prefix shared by the old and current stream_cb.h. mpv initializes the
// optional trailing cancel_fn to null. Only the common fields are written.
#[repr(C)]
struct StreamInfo {
    cookie: *mut c_void,
    read: unsafe extern "C" fn(*mut c_void, *mut c_char, u64) -> i64,
    seek: unsafe extern "C" fn(*mut c_void, i64) -> i64,
    size: unsafe extern "C" fn(*mut c_void) -> i64,
    close: unsafe extern "C" fn(*mut c_void),
}

type Open = unsafe extern "C" fn(*mut c_void, *mut c_char, *mut StreamInfo) -> c_int;
type Register = unsafe extern "C" fn(Handle, *const c_char, *mut c_void, Open) -> c_int;

/// # Safety
/// Keep a strong reference to source alive until mpv has been destroyed.
pub(crate) unsafe fn register(mpv: &Mpv, source: &Arc<Source>) -> Result<(), String> {
    // SAFETY: matches mpv_stream_cb_add_ro in stream_cb.h. Arc keeps the
    // allocation at a stable address, owned by Session for the mpv lifetime.
    let register: Register = unsafe { mpv.symbol("mpv_stream_cb_add_ro")? };
    let code = unsafe {
        register(
            mpv.handle(),
            c"tsugi-audio".as_ptr(),
            Arc::as_ptr(source).cast_mut().cast(),
            open,
        )
    };
    if code < 0 {
        Err("Could not register the native HTTPS media reader.".into())
    } else {
        Ok(())
    }
}

/// # Safety
/// Keep the slots alive until mpv has been destroyed.
pub(crate) unsafe fn register_gapless(
    mpv: &Mpv, slots: &Arc<crate::music_gapless::StreamSlots>,
) -> Result<(), String> {
    let register: Register = unsafe { mpv.symbol("mpv_stream_cb_add_ro")? };
    let code = unsafe {
        register(mpv.handle(), c"tsugi-gapless".as_ptr(), Arc::as_ptr(slots).cast_mut().cast(), open_gapless)
    };
    if code < 0 { Err("Could not register the native gapless media reader.".into()) }
    else { Ok(()) }
}

unsafe extern "C" fn open_gapless(context: *mut c_void, uri: *mut c_char, info: *mut StreamInfo) -> c_int {
    if context.is_null() || uri.is_null() || info.is_null() { return LOAD_FAILED; }
    // SAFETY: the decoder owner retains the registered slots and mpv owns uri/info.
    let slots = unsafe { &*context.cast::<crate::music_gapless::StreamSlots>() };
    let Some(source) = slots.source(unsafe { CStr::from_ptr(uri) }) else { return LOAD_FAILED; };
    unsafe { open_source(source, info) }
}

unsafe extern "C" fn open(context: *mut c_void, uri: *mut c_char, info: *mut StreamInfo) -> c_int {
    if context.is_null() || uri.is_null() || info.is_null() {
        return LOAD_FAILED;
    }
    // SAFETY: mpv passes the registered source pointer and a NUL-terminated URI.
    if unsafe { CStr::from_ptr(uri) } != URI {
        return LOAD_FAILED;
    }
    let source = context.cast::<Source>();
    // SAFETY: registration guarantees a live Arc allocation. The increment
    // transfers one strong reference to the new stream cookie.
    let source = unsafe {
        Arc::increment_strong_count(source);
        Arc::from_raw(source)
    };
    unsafe { open_source(source, info) }
}

unsafe fn open_source(source: Arc<Source>, info: *mut StreamInfo) -> c_int {
    let chunk = match source.fetch(0, None) {
        Ok(chunk) => chunk,
        Err(message) => {
            source.fail(message);
            return LOAD_FAILED;
        }
    };
    let reader = Box::new(Reader {
        source,
        chunk,
        position: 0,
    });
    // SAFETY: mpv provides writable callback storage; only ABI prefix fields
    // are touched. close() releases the cookie once mpv is finished.
    unsafe {
        std::ptr::write(
            info,
            StreamInfo {
                cookie: Box::into_raw(reader).cast(),
                read,
                seek,
                size,
                close,
            },
        );
    }
    0
}

unsafe extern "C" fn read(cookie: *mut c_void, buffer: *mut c_char, length: u64) -> i64 {
    if cookie.is_null() || buffer.is_null() {
        return -1;
    }
    // SAFETY: mpv serializes read/seek/size/close for each stream cookie and
    // supplies a writable buffer of length bytes. Limit each short read.
    let reader = unsafe { &mut *cookie.cast::<Reader>() };
    let output =
        unsafe { std::slice::from_raw_parts_mut(buffer.cast::<u8>(), length.min(CHUNK) as usize) };
    match reader.read(output) {
        Ok(count) => count as i64,
        Err(message) => {
            reader.source.fail(message);
            -1
        }
    }
}

unsafe extern "C" fn seek(cookie: *mut c_void, offset: i64) -> i64 {
    if cookie.is_null() || offset < 0 {
        return -1;
    }
    // SAFETY: cookie belongs to this stream until close.
    let reader = unsafe { &mut *cookie.cast::<Reader>() };
    if offset as u64 > reader.chunk.size {
        return -1;
    }
    reader.position = offset as u64;
    offset
}

unsafe extern "C" fn size(cookie: *mut c_void) -> i64 {
    if cookie.is_null() {
        return -1;
    }
    // SAFETY: cookie belongs to this stream until close.
    let reader = unsafe { &*cookie.cast::<Reader>() };
    if let Some(audio) = &reader.source.progressive { audio.length().map_or(-1, |length| length as i64) }
    else { reader.chunk.size as i64 }
}

unsafe extern "C" fn close(cookie: *mut c_void) {
    if !cookie.is_null() {
        // SAFETY: cookie was allocated by open and is closed exactly once by mpv.
        drop(unsafe { Box::from_raw(cookie.cast::<Reader>()) });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_range_bounds_and_total() {
        assert_eq!(parse_range("bytes 0-511/512"), Some((0, 511, 512)));
        assert_eq!(
            parse_range("bytes 524288-524300/524301"),
            Some((524288, 524300, 524301))
        );
        for header in [
            "bytes 9-0/10",
            "bytes 0-10/10",
            "bytes 0-0/*",
            "bytes 0-524288/524289",
            "bytes 0-0/99999999999",
        ] {
            assert!(parse_range(header).is_none());
        }
    }

    #[test]
    fn rejects_non_media_responses() {
        assert!(media_header(b"\x00\x00\x00\x18ftypM4A "));
        assert!(media_header(&[0x1a, 0x45, 0xdf, 0xa3]));
        assert!(media_header(b"OggS\0\x02\0\0\0\0"));
        assert!(media_header(b"ID3\x04\0\0\0\0\0\x15"));
        assert!(media_header(&[0xff,0xfb,0x90,0x64]));
        assert!(!media_header(b"OggS\x01"));
        assert!(!media_header(b"<html>not audio</html>"));
        assert!(!media_header(b""));
    }

    #[test]
    fn transferred_media_supports_multiple_ranges_and_seeking() {
        let mut bytes = vec![0; CHUNK as usize + 8];
        bytes[..4].copy_from_slice(&[0x1a, 0x45, 0xdf, 0xa3]);
        bytes[CHUNK as usize..].copy_from_slice(b"endbytes");
        let source = Source::from_bytes(bytes).expect("valid media header");
        let chunk = source.fetch(0, None).expect("first chunk");
        assert_eq!(chunk.size, CHUNK + 8);
        assert_eq!(chunk.bytes.len(), CHUNK as usize);
        let mut reader = Reader {
            source,
            chunk,
            position: CHUNK,
        };
        let mut out = [0; 8];
        assert_eq!(reader.read(&mut out), Ok(8));
        assert_eq!(&out, b"endbytes");
        reader.position = 0;
        assert_eq!(reader.read(&mut out), Ok(8));
        assert_eq!(&out[..4], &[0x1a, 0x45, 0xdf, 0xa3]);
        assert!(Source::from_bytes(b"not media".to_vec()).is_err());
    }

    #[test]
    fn fragmented_mp4_spool_preserves_exact_bytes_before_and_after_eof() {
        // Original synthetic AAC silence in a fragmented MP4, with an actual
        // initialization segment followed by successive movie fragments.
        let bytes = &include_bytes!("../tests/fixtures/fragmented-silence.m4a")[..];
        let initial = 1733;
        assert_eq!(&bytes[4..8], b"ftyp");
        assert_eq!(&bytes[712..716], b"moof");
        let audio = crate::music_resolver::ProgressiveAudio::new();
        audio.append(&bytes[..initial]).unwrap();
        assert_eq!(audio.length(), None);
        let source = Source::from_progressive(audio.clone());
        let chunk = source.fetch(0, None).unwrap();
        assert_eq!(chunk.bytes, bytes[..initial]);
        let mut reader = Reader { source, chunk, position: 0 };
        let mut received = vec![0; bytes.len()];
        let first = reader.read(&mut received).unwrap();
        assert_eq!(first, initial);
        assert!(!audio.verified());
        audio.append(&bytes[initial..]).unwrap();
        audio.finish(None);
        assert!(audio.verified());
        assert_eq!(reader.read(&mut received[first..]).unwrap(), bytes.len()-first);
        assert_eq!(received, bytes);
        assert_eq!(reader.read(&mut [0; 1]), Ok(0));
        reader.position = 0;
        let mut header = [0; 8];
        assert_eq!(reader.read(&mut header), Ok(8));
        assert_eq!(&header, &bytes[..8]);
    }

    #[test]
    fn open_subsonic_posts_ranges_without_a_key_in_the_url_and_rejects_non_audio() {
        let (url, wire) = crate::test_http::response_with_headers(206, "audio/flac", b"fLaCfixture".to_vec(),
            "Content-Range: bytes 0-10/11\r\n".into(), || {});
        let source = Source::network(&url, "v=1.16.1&apiKey=fixture-secret&id=one".into(), Arc::new(AtomicBool::new(true)), ureq::Agent::new_with_defaults());
        assert_eq!(source.fetch(0, None).unwrap().bytes, b"fLaCfixture");
        let wire = wire.join().unwrap();
        assert!(wire.starts_with("POST / HTTP/1.1"));
        assert!(wire.to_ascii_lowercase().contains("range: bytes=0-524287"));
        assert!(wire.ends_with("apiKey=fixture-secret&id=one"));

        let body = b"<error/>".to_vec();
        let (url, wire) = crate::test_http::response_with_headers(206, "application/xml", body,
            "Content-Range: bytes 0-7/8\r\n".into(), || {});
        let source = Source::network(&url, "v=1.16.1".into(), Arc::new(AtomicBool::new(true)), ureq::Agent::new_with_defaults());
        assert!(source.fetch(0, None).is_err());
        wire.join().unwrap();
    }

    #[test]
    fn buffered_reads_and_seeks_need_no_network() {
        let source = Source::new("https://example.test/unused", Vec::new());
        let mut reader = Reader {
            source,
            chunk: Chunk {
                start: 0,
                size: 6,
                bytes: b"abcdef".to_vec(),
            },
            position: 2,
        };
        let mut out = [0; 3];
        assert_eq!(reader.read(&mut out), Ok(3));
        assert_eq!(&out, b"cde");
        reader.position = 0;
        assert_eq!(reader.read(&mut out), Ok(3));
        assert_eq!(&out, b"abc");
        reader.position = 6;
        assert_eq!(reader.read(&mut out), Ok(0));
    }
}
