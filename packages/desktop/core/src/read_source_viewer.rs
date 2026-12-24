//! Scope the upstream manual viewer to one temporary loopback route. Credentials
//! stay in the native broker; WebView2 gets only a short-lived local capability.
//! No generic HTTP, GraphQL, proxy destination or third-party auth is exposed.
use super::{ReadClient, ReadJob, private_storage::CurrentUser, verify_listener};
use base64::{Engine, engine::general_purpose::STANDARD};
use std::{
    fs, io::{self, BufRead, BufReader, Read, Write}, net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream},
    os::windows::process::CommandExt, path::{Path, PathBuf}, process::{Command, Stdio},
    sync::{Arc, atomic::{AtomicBool, Ordering}}, time::{Duration, Instant},
};
use url::Url;

const ENDPOINT: &str = "/api/v1/webview";
const MAX_HEADERS: usize = 8192;
const MAX_VIEWER: u64 = 256 * 1024;
const IO_BOUND: Duration = Duration::from_secs(2);
const START_ERROR: &str = "Could not start the private source WebView.";

pub struct SourceWebview {
    pub name: String,
    url: Url,
    stopped: Arc<AtomicBool>,
}

impl std::fmt::Debug for SourceWebview {
    fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { out.write_str("SourceWebview(<private>)") }
}

impl SourceWebview {
    pub fn url(&self) -> &str { self.url.as_str() }
    pub fn permits_navigation(&self, target: &str) -> bool {
        Url::parse(target).is_ok_and(|url| url.origin() == self.url.origin()
            && url.path() == self.url.path() && url.query().is_none()
            && url.username().is_empty() && url.password().is_none())
    }
}

impl Drop for SourceWebview {
    fn drop(&mut self) { self.stopped.store(true, Ordering::Release); }
}

fn source_fragment(home: &str) -> Option<String> {
    if home.len() > 2048 || home.chars().any(|c| c.is_control() || c == '\\') { return None; }
    let mut source = Url::parse(home).ok()?;
    let url::Host::Domain(host) = source.host()? else { return None; };
    let host = host.trim_end_matches('.');
    if source.scheme() != "https" || source.port().is_some() || !source.username().is_empty()
        || source.password().is_some() || !host.contains('.')
        || [".localhost", ".local", ".lan", ".internal", ".home.arpa"].iter().any(|suffix| host.ends_with(suffix)) {
        return None;
    }
    source.set_fragment(None);
    Some(url::form_urlencoded::byte_serialize(source.as_str().as_bytes()).collect())
}

pub(super) fn validated_source(home: &str) -> Result<String, &'static str> {
    source_fragment(home).ok_or("This source does not provide a public HTTPS website for WebView.")
}

const INSTALL_PIN: &str = "22a9af5b857ab693240d7015955a5e49351c64f01f341876ba150d4f2721c2216ec7ac4997a38eb74caf8c2b85b2392aa3a6bfe0bf72955522d20f6f7f6dd827";
const ENGINE_VERSION: &str = "JCEF_VERSION_DETAILED=144.0.15-g72717cf-chromium-";

fn staged_engine(user: &CurrentUser, root: &Path) -> bool {
    user.verify_descendant(root, true).is_ok()
        && ["libcef.dll", "jcef.dll", "release", ".tsugi-source-webview-pin"].into_iter()
            .all(|file| user.verify_descendant(&root.join(file), false).is_ok())
        && fs::read_to_string(root.join(".tsugi-source-webview-pin")).is_ok_and(|value| value == INSTALL_PIN)
        && fs::read_to_string(root.join("release")).is_ok_and(|version| version.lines().any(|line| line.starts_with(ENGINE_VERSION)))
}

/// First use only, on explicit Open in WebView. This runs the trusted package
/// script in a brand-new staging directory under owner-only Reader storage.
/// Leave unrecognized or partial existing runtimes untouched and do not start
/// Suwayomi's own opportunistic downloader in the normal headless runtime.
pub(super) fn prepare(data: &Path, stopped: &AtomicBool) -> Result<(), &'static str> {
    let user = CurrentUser::get()?;
    user.verify(data, true)?;
    let bin = data.join("bin");
    user.create_root(&bin)?;
    user.verify_descendant(&bin, true)?;
    let destination = bin.join("kcef");
    if staged_engine(&user, &destination) { return Ok(()); }
    if destination.symlink_metadata().is_ok() { return Err("The existing source WebView runtime does not match this build."); }
    if stopped.load(Ordering::Acquire) { return Err("Source WebView setup cancelled."); }
    let executable = std::env::current_exe().map_err(|_| START_ERROR)?;
    let setup = executable.parent().ok_or(START_ERROR)?.join("read-launcher/fetch-read-tools.ps1");
    if !setup.is_file() { return Err("The bundled source WebView setup script is missing."); }
    let system = PathBuf::from(std::env::var_os("SystemRoot").ok_or(START_ERROR)?);
    let ps_dir = system.join("System32/WindowsPowerShell/v1.0");
    let mut entropy = [0; 16];
    getrandom::fill(&mut entropy).map_err(|_| START_ERROR)?;
    let suffix: String = entropy.iter().map(|byte| format!("{byte:02x}")).collect();
    let stage = bin.join(format!("tsugi-source-webview-{suffix}"));
    if !user.create_root(&stage)? { return Err(START_ERROR); }
    user.verify_descendant(&stage, true)?;
    let outcome = (|| {
        let job = ReadJob::new()?;
        let mut child = Command::new(ps_dir.join("powershell.exe"))
            .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"])
            .arg(setup).arg("-Destination").arg(&stage).arg("-SourceWebview")
            .env("PSModulePath", ps_dir.join("Modules"))
            .current_dir(&bin)
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
            .creation_flags(0x08000000).spawn().map_err(|_| START_ERROR)?;
        if job.attach(&child).is_err() {
            let _ = child.kill(); let _ = child.wait();
            return Err(START_ERROR);
        }
        let deadline = Instant::now() + Duration::from_secs(18 * 60);
        loop {
            if stopped.load(Ordering::Acquire) || Instant::now() >= deadline {
                drop(job); let _ = child.kill(); let _ = child.wait();
                return Err("Source WebView setup was cancelled or timed out.");
            }
            match child.try_wait() {
                Ok(Some(status)) if status.success() => break,
                Ok(None) => std::thread::sleep(Duration::from_millis(100)),
                _ => { drop(job); let _ = child.kill(); let _ = child.wait(); return Err("Source WebView setup failed. Check your internet connection and available disk space."); }
            }
        }
        drop(job);
        if !staged_engine(&user, &stage) { return Err("The source WebView download could not be verified."); }
        fs::rename(&stage, &destination).map_err(|_| "Could not activate the source WebView runtime.")?;
        Ok(())
    })();
    if user.verify_descendant(&stage, true).is_ok() && stage.parent() == Some(bin.as_path()) {
        let _ = fs::remove_dir_all(&stage);
    }
    outcome
}

pub(super) fn open(client: &ReadClient, name: String, fragment: String) -> Result<SourceWebview, &'static str> {
    verify_listener(client.port, client.owner_pid)?;
    let endpoint = format!("http://127.0.0.1:{}{ENDPOINT}", client.port);
    let mut page = client.agent.get(&endpoint).header("Authorization", &client.authorization)
        .call().map_err(|_| START_ERROR)?;
    if page.status() != 200 || !page.headers().get("Content-Type").and_then(|v| v.to_str().ok())
        .is_some_and(|s| s.starts_with("text/html")) {
        return Err("The Reader engine did not provide its source WebView.");
    }
    let mut html = Vec::new();
    (&mut page).body_mut().as_reader().take(MAX_VIEWER + 1).read_to_end(&mut html).map_err(|_| START_ERROR)?;
    if html.is_empty() || html.len() as u64 > MAX_VIEWER { return Err(START_ERROR); }
    let address = SocketAddr::from((Ipv4Addr::LOCALHOST, client.port));
    let owner = client.owner_pid;
    let authorization = client.authorization.clone();
    serve(name, fragment, html, address, authorization, move || verify_listener(address.port(), owner).is_ok())
}

fn serve(name: String, fragment: String, html: Vec<u8>, upstream: SocketAddr, authorization: String,
    owned: impl Fn() -> bool + Send + Sync + 'static) -> Result<SourceWebview, &'static str> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(|_| START_ERROR)?;
    listener.set_nonblocking(true).map_err(|_| START_ERROR)?;
    let host = listener.local_addr().map_err(|_| START_ERROR)?.to_string();
    let origin = format!("http://{host}");
    let mut entropy = [0; 24];
    getrandom::fill(&mut entropy).map_err(|_| START_ERROR)?;
    let handle: String = entropy.iter().map(|byte| format!("{byte:02x}")).collect();
    let path = format!("/view/{handle}");
    let url = Url::parse(&format!("{origin}{path}#{fragment}")).map_err(|_| START_ERROR)?;
    let stopped = Arc::new(AtomicBool::new(false));
    let stop = stopped.clone();
    std::thread::Builder::new().name("tsugi-source-viewer".into()).spawn(move || {
        // Only one browser connection is served at a time; the document closes
        // before the socket upgrade. Drop of the window terminates the relay.
        while !stop.load(Ordering::Acquire) {
            match listener.accept() {
                Ok((mut stream, peer)) if peer.ip().is_loopback() => {
                    // Winsock can inherit the listener's nonblocking mode. Only
                    // accept polls. Header parsing must wait for fragmented reads.
                    if stream.set_nonblocking(false).is_err()
                        || stream.set_read_timeout(Some(IO_BOUND)).is_err()
                        || stream.set_write_timeout(Some(IO_BOUND)).is_err()
                    {
                        continue;
                    }
                    let mut reader = BufReader::new(&mut stream);
                    match request(&mut reader, &host, &origin, &path) {
                        Some(Visitor::Document) => {
                            let _ = write!(reader.get_mut(), "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' blob: data:; connect-src ws://{host}{path}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'\r\n\r\n", html.len());
                            let _ = reader.get_mut().write_all(&html);
                        }
                        Some(Visitor::Socket(key)) if owned() => {
                            let _ = socket(reader, upstream, &authorization, &key, &stop);
                        }
                        _ => { let _ = reader.get_mut().write_all(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); }
                    }
                }
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(20)),
                Ok(_) => {},
                Err(_) => break,
            }
        }
    }).map_err(|_| START_ERROR)?;
    Ok(SourceWebview { name, url, stopped })
}

fn headers(input: &mut impl BufRead) -> io::Result<String> {
    let mut out = String::new();
    while out.len() < MAX_HEADERS {
        let before = out.len();
        (&mut *input).take((MAX_HEADERS - before) as u64).read_line(&mut out)?;
        let tail = &out[before..];
        if tail == "\r\n" { return Ok(out); }
        if !tail.ends_with("\r\n") || !tail.is_ascii() { break; }
    }
    Err(io::Error::other("Invalid viewer headers"))
}

fn header<'a>(head: &'a str, wanted: &str) -> Option<&'a str> {
    let mut values = head.lines().skip(1).filter_map(|line| line.split_once(':'))
        .filter(|(key, _)| key.eq_ignore_ascii_case(wanted));
    let value = values.next()?.1.trim();
    if values.next().is_some() || value.bytes().any(|byte| byte.is_ascii_control()) { return None; }
    Some(value)
}

enum Visitor { Document, Socket(String) }
fn request(reader: &mut impl BufRead, host: &str, origin: &str, path: &str) -> Option<Visitor> {
    let head = headers(reader).ok()?;
    let mut words = head.lines().next()?.split(' ');
    if words.next()? != "GET" || words.next()? != path || words.next()? != "HTTP/1.1" || words.next().is_some()
        || header(&head, "host")? != host || header(&head, "transfer-encoding").is_some()
        || header(&head, "content-length").is_some_and(|len| len != "0") { return None; }
    if header(&head, "upgrade").is_some_and(|value| value.eq_ignore_ascii_case("websocket")) {
        if header(&head, "origin")? != origin || header(&head, "sec-websocket-version")? != "13"
            || !header(&head, "connection")?.split(',').any(|value| value.trim().eq_ignore_ascii_case("upgrade")) { return None; }
        let key = header(&head, "sec-websocket-key")?;
        if STANDARD.decode(key).ok()?.len() != 16 { return None; }
        Some(Visitor::Socket(key.to_owned()))
    } else if header(&head, "origin").is_none_or(|value| value == origin)
        && header(&head, "sec-fetch-site").is_none_or(|value| matches!(value, "none"|"same-origin")) {
        Some(Visitor::Document)
    } else { None }
}

fn socket(mut downstream: BufReader<&mut TcpStream>, upstream: SocketAddr, auth: &str,
    key: &str, stop: &AtomicBool) -> io::Result<()> {
    let mut backend = TcpStream::connect_timeout(&upstream, IO_BOUND)?;
    backend.set_read_timeout(Some(IO_BOUND))?;
    backend.set_write_timeout(Some(IO_BOUND))?;
    write!(backend, "GET {ENDPOINT} HTTP/1.1\r\nHost: {upstream}\r\nOrigin: http://{upstream}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {key}\r\nAuthorization: {auth}\r\n\r\n")?;
    let mut upstream_read = BufReader::new(backend.try_clone()?);
    let head = headers(&mut upstream_read)?;
    if head.lines().next().and_then(|line| line.split(' ').nth(1)) != Some("101") {
        downstream.get_mut().write_all(b"HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")?;
        return Err(io::Error::other("Reader browser rejected the viewer socket"));
    }
    let accept = header(&head, "sec-websocket-accept").filter(|value| STANDARD.decode(value).is_ok_and(|buf| buf.len() == 20))
        .ok_or_else(|| io::Error::other("Invalid Reader browser response"))?;
    write!(downstream.get_mut(), "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: {accept}\r\n\r\n")?;
    let mut outgoing = downstream.get_ref().try_clone()?;
    let a = backend.try_clone()?;
    let b = outgoing.try_clone()?;
    std::thread::scope(|scope| {
        scope.spawn(|| {
            transfer(&mut downstream, &mut backend, stop);
            let _ = a.shutdown(std::net::Shutdown::Both);
            let _ = b.shutdown(std::net::Shutdown::Both);
        });
        transfer(&mut upstream_read, &mut outgoing, stop);
        let _ = outgoing.shutdown(std::net::Shutdown::Both);
    });
    Ok(())
}

fn transfer(from: &mut impl Read, to: &mut impl Write, stop: &AtomicBool) {
    let mut bytes = [0; 16 * 1024];
    while !stop.load(Ordering::Acquire) {
        match from.read(&mut bytes) {
            Ok(0) => break,
            Ok(length) => if to.write_all(&bytes[..length]).is_err() { break; },
            Err(err) if matches!(err.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut) => {},
            Err(_) => break,
        }
    }
}

#[cfg(test)]
mod source_webview_tests {
    use super::*;

    #[test]
    fn only_approved_source_metadata_opens_an_initial_page() {
        assert_eq!(source_fragment("https://source.example.org/browse?a=1&b=2#old").as_deref(), Some("https%3A%2F%2Fsource.example.org%2Fbrowse%3Fa%3D1%26b%3D2"));
        for invalid in ["file:///tmp/test", "http://source.example.org", "https://127.0.0.1/x", "https://[::1]/", "https://m.localhost./", "https://n:p@source.example.org/", "https://source.example.org:8443/", "https://router/", "https://read.home.arpa/"] {
            assert!(source_fragment(invalid).is_none());
        }
    }

    #[test]
    fn rejects_other_routes_origins_and_second_socket_keys() {
        let host = "127.0.0.1:12345";
        let origin = "http://127.0.0.1:12345";
        let path = "/view/fixture";
        let document = format!("GET {path} HTTP/1.1\r\nHost: {host}\r\nSec-Fetch-Site: none\r\n\r\n");
        let entry = format!("GET {path} HTTP/1.1\r\nHost: {host}\r\nOrigin: {origin}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\r\n");
        assert!(matches!(request(&mut document.as_bytes(), host, origin, path), Some(Visitor::Document)));
        assert!(matches!(request(&mut entry.as_bytes(), host, origin, path), Some(Visitor::Socket(_))));
        for bad in [document.replace(path, "/api/graphql"), document.replace("Sec-Fetch-Site: none", "Sec-Fetch-Site: cross-site"), entry.replace(origin, "https://other.invalid"), entry.replace("\r\n\r\n", "\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\r\n")] {
            assert!(request(&mut bad.as_bytes(), host, origin, path).is_none());
        }
    }

    #[test]
    fn relay_keeps_private_auth_native_and_passes_viewer_socket_bytes() {
        let backend = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let dest = backend.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let (mut client, _) = backend.accept().unwrap();
            client.set_read_timeout(Some(IO_BOUND)).unwrap();
            let mut reader = BufReader::new(&mut client);
            let handshake = headers(&mut reader).unwrap();
            assert_eq!(handshake.lines().next(), Some("GET /api/v1/webview HTTP/1.1"));
            assert_eq!(header(&handshake, "authorization"), Some("Basic only-native"));
            assert_eq!(header(&handshake, "cookie"), None);
            reader.get_mut().write_all(b"HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n\r\n").unwrap();
            let mut input = [0; 4];
            reader.read_exact(&mut input).unwrap();
            assert_eq!(&input, b"ping");
            reader.get_mut().write_all(b"pong").unwrap();
        });
        let view = serve("fixture".into(), "test".into(), b"local fixture".to_vec(), dest, "Basic only-native".into(), || true).unwrap();
        let parsed = Url::parse(view.url()).unwrap();
        let host = format!("127.0.0.1:{}", parsed.port().unwrap());
        let origin = format!("http://{host}");
        let path = parsed.path();
        assert!(view.permits_navigation(view.url()));
        assert!(!view.permits_navigation(&format!("{origin}/api/graphql")));
        assert!(!format!("{view:?}").contains("only-native"));
        let make = || {
            let sock = TcpStream::connect(&host).unwrap();
            sock.set_read_timeout(Some(IO_BOUND)).unwrap();
            sock
        };
        let mut unrelated = make();
        write!(unrelated, "GET /api/graphql HTTP/1.1\r\nHost: {host}\r\n\r\n").unwrap();
        let mut unrelated_body = String::new();
        unrelated.read_to_string(&mut unrelated_body).unwrap();
        assert!(unrelated_body.starts_with("HTTP/1.1 404"));
        let mut doc = make();
        write!(doc, "GET {path} HTTP/1.1\r\nHost: {host}\r\nSec-Fetch-Site: none\r\n\r\n").unwrap();
        let mut response = String::new();
        doc.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 200") && response.ends_with("local fixture"));
        assert!(!response.contains("only-native"));
        let mut browser = make();
        // A browser may deliver the upgrade headers in separate TCP reads.
        // Leave the request incomplete across multiple listener polls.
        write!(browser, "GET {path} HTTP/1.1\r\n").unwrap();
        std::thread::sleep(Duration::from_millis(60));
        browser.write_all(format!("Host: {host}\r\nOrigin: {origin}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n").as_bytes()).unwrap();
        let mut reader = BufReader::new(browser);
        let response = headers(&mut reader).unwrap();
        assert!(response.starts_with("HTTP/1.1 101"));
        assert!(!response.contains("only-native"));
        reader.get_mut().write_all(b"ping").unwrap();
        let mut message = [0; 4];
        reader.read_exact(&mut message).unwrap();
        assert_eq!(&message, b"pong");
        drop(view);
        server.join().unwrap();
    }

}
