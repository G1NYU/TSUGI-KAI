//! Read-only WebDAV browsing. Only entries from a successful same-scope listing can be opened.
use std::{collections::{HashSet, VecDeque}, io::Read, sync::{Arc, Mutex, atomic::Ordering}};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use percent_encoding::percent_decode_str;
use serde_json::{Value, json};
use ureq::http::{Request, header::{AUTHORIZATION, HeaderValue}};
use url::Url;
use roxmltree::{Document, Node, ParsingOptions};

use super::{Endpoint, EXPIRED, Protocol};

const FIND: &[u8] = br#"<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>"#;
const MAX_DOCUMENT: usize = 1_048_576;
const MAX_ROWS: usize = 500;
const MAX_HANDLES: usize = 4096;

pub(super) struct Server {
    pub endpoint: Endpoint,
    authorization: Option<HeaderValue>,
    handles: Mutex<Handles>,
}

#[derive(Default)]
struct Handles {
    serial: u64,
    rows: VecDeque<(u64, Entry)>,
}

struct Entry {
    url: Url,
    name: String,
    folder: bool,
}

impl Server {
    pub(super) fn new(url: &str, user: String, password: String) -> Result<Self, &'static str> {
        let endpoint = Endpoint::new(url, Protocol::Webdav)?;
        if path(&endpoint.base).is_none() {
            return Err("Enter a WebDAV folder URL without encoded separators.");
        }
        let authorization = if user.is_empty() && password.is_empty() {
            None
        } else {
            if user.trim().is_empty() || password.is_empty() || user.len() > 256 || password.len() > 512
                || user.contains(':') || user.chars().chain(password.chars()).any(char::is_control)
            {
                return Err("Enter a valid WebDAV username and password, or leave both blank for anonymous access.");
            }
            let mut value = HeaderValue::from_str(&format!("Basic {}", STANDARD.encode(format!("{user}:{password}"))))
                .map_err(|_| "Invalid WebDAV credentials.")?;
            value.set_sensitive(true);
            Some(value)
        };
        Ok(Self { endpoint, authorization, handles: Mutex::new(Handles::default()) })
    }

    fn lookup(&self, id: &str, folder: bool) -> Result<Url, &'static str> {
        let id = id.parse::<u64>().map_err(|_| EXPIRED)?;
        self.handles.lock().map_err(|_| EXPIRED)?.rows.iter()
            .find_map(|(key, entry)| (*key == id && entry.folder == folder).then(|| entry.url.clone()))
            .ok_or("This WebDAV entry has expired. Reopen its folder.")
    }

    pub(super) fn browse(&self, parent: Option<&str>) -> Result<Value, &'static str> {
        if !self.endpoint.active.load(Ordering::Acquire) { return Err(EXPIRED); }
        let url = match parent {
            Some(id) => self.lookup(id, true)?,
            None => self.endpoint.base.clone(),
        };
        let mut req = Request::builder().method("PROPFIND").uri(url.as_str())
            .header("Depth", "1")
            .header("Accept", "application/xml, text/xml")
            .header("Content-Type", "application/xml; charset=utf-8");
        if let Some(auth) = &self.authorization { req = req.header(AUTHORIZATION, auth.clone()); }
        let mut response = self.endpoint.agent.run(req.body(FIND).map_err(|_| "Invalid WebDAV folder.")?)
            .map_err(|_| "Could not connect to your WebDAV server.")?;
        match response.status().as_u16() {
            207 => {},
            401 | 403 => return Err("The WebDAV server refused access. Check your username, password and folder permissions."),
            404 | 405 => return Err("This URL did not accept WebDAV folder browsing."),
            300..=399 => return Err("Redirect blocked. Enter the final HTTPS WebDAV folder URL."),
            _ => return Err("The WebDAV server returned an unexpected response."),
        }
        let mut bytes = Vec::new();
        response.body_mut().as_reader().take(MAX_DOCUMENT as u64 + 1)
            .read_to_end(&mut bytes).map_err(|_| "Incomplete WebDAV folder response.")?;
        if bytes.len() > MAX_DOCUMENT { return Err("This WebDAV folder is too large to list. Enter a smaller folder URL."); }
        let (entries, truncated) = listing(&url, &bytes)?;
        if !self.endpoint.active.load(Ordering::Acquire) { return Err(EXPIRED); }
        let mut handles = self.handles.lock().map_err(|_| EXPIRED)?;
        let rows = entries.into_iter().map(|entry| {
            handles.serial = handles.serial.wrapping_add(1);
            let id = handles.serial;
            let row = json!({"id": id.to_string(), "name":entry.name, "folder":entry.folder});
            while handles.rows.len() >= MAX_HANDLES { handles.rows.pop_front(); }
            handles.rows.push_back((id, entry));
            row
        }).collect::<Vec<_>>();
        Ok(json!({"entries": rows, "truncated": truncated}))
    }

    pub(super) fn source(&self, url: &Url) -> Arc<crate::music_stream::Source> {
        crate::music_stream::Source::network_get(url.as_str(), self.authorization.clone(),
            self.endpoint.active.clone(), self.endpoint.agent.clone())
    }

    pub(super) fn track(&self, id: &str) -> Result<Url, &'static str> { self.lookup(id, false) }
}

fn path(url: &Url) -> Option<Vec<String>> {
    if url.path() == "/" { return Some(Vec::new()); }
    let raw = url.path().strip_prefix('/')?;
    let raw = raw.strip_suffix('/').unwrap_or(raw);
    raw.split('/').map(|segment| {
        let name = percent_decode_str(segment).decode_utf8().ok()?;
        // Closing the double-encoding case prevents a second server normalization escaping the folder.
        if name.is_empty() || name.len() > 255 || name == "." || name == ".."
            || name.chars().any(|c| matches!(c, '/' | '\\' | '%') || c.is_control())
        {
            return None;
        }
        Some(name.into_owned())
    }).collect()
}

fn is_audio(name: &str) -> bool {
    name.rsplit_once('.').is_some_and(|(_, ext)| matches!(ext.to_ascii_lowercase().as_str(),
        "mp3" | "flac" | "wav" | "m4a" | "m4b" | "ogg" | "opus" | "oga" | "weba"))
}

fn child<'a, 'input>(node: Node<'a, 'input>, name: &str) -> Option<Node<'a, 'input>> {
    node.children().find(|child| child.has_tag_name(("DAV:", name)))
}

fn ok_status(text: &str) -> bool {
    let mut parts = text.split_whitespace();
    parts.next().is_some_and(|v| v.starts_with("HTTP/"))
        && parts.next().and_then(|code| code.parse::<u16>().ok()).is_some_and(|code| (200..300).contains(&code))
}

fn listed_resource<'a>(row: Node<'a, '_>) -> Option<(&'a str, bool)> {
    if child(row, "status").is_some_and(|status| !status.text().is_some_and(ok_status)) { return None; }
    let href = child(row, "href")?.text()?.trim();
    let resource = row.children().filter(|propstat| propstat.has_tag_name(("DAV:", "propstat")))
        .find_map(|propstat| {
            if !child(propstat, "status")?.text().is_some_and(ok_status) { return None; }
            child(child(propstat, "prop")?, "resourcetype")
        })?;
    Some((href, child(resource, "collection").is_some()))
}

fn listing(folder: &Url, bytes: &[u8]) -> Result<(Vec<Entry>, bool), &'static str> {
    const BAD: &str = "The server did not return a valid WebDAV folder.";
    let text = std::str::from_utf8(bytes).map_err(|_| BAD)?;
    let document = Document::parse_with_options(text,
        ParsingOptions { allow_dtd: false, nodes_limit: 16_384, ..Default::default() }).map_err(|_| BAD)?;
    let root = document.root_element();
    if !root.has_tag_name(("DAV:", "multistatus")) { return Err(BAD); }
    let base_path = path(folder).ok_or(BAD)?;
    let mut self_listed = false;
    let mut truncated = false;
    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    for row in root.children().filter(|row| row.has_tag_name(("DAV:", "response"))) {
        let Some((href, collection)) = listed_resource(row) else { continue; };
        if href.is_empty() || href.len() > 2048 || href.contains('\\') || href.chars().any(char::is_control) { continue; }
        let Ok(mut url) = folder.join(href) else { continue; };
        if url.origin() != folder.origin() || !url.username().is_empty() || url.password().is_some()
            || url.query().is_some() || url.fragment().is_some()
        {
            continue;
        }
        let Some(url_path) = path(&url) else { continue; };
        match url_path.strip_prefix(base_path.as_slice()) {
            Some([]) if collection => self_listed = true,
            Some([name]) if (collection || is_audio(name)) && seen.insert(name.clone()) => {
                if entries.len() >= MAX_ROWS { truncated = true; }
                else {
                    if collection { super::folder_slash(&mut url); }
                    entries.push(Entry { url, name: name.clone(), folder: collection });
                }
            }
            _ => {}
        }
    }
    if !self_listed { return Err(BAD); }
    entries.sort_by_cached_key(|entry| (!entry.folder, entry.name.to_lowercase()));
    Ok((entries, truncated))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::{BufRead, BufReader, Write}, net::TcpListener, thread, time::Duration};

    const ROOT_DOC: &str = r#"<D:multistatus xmlns:D="DAV:" xmlns:X="urn:untrusted">
      <D:response><D:href>/music/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
      <D:response><D:href>/music/Night%20Records/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
      <D:response><D:href>/music/A%2BB%20%26%20C.flac</D:href><D:propstat><D:prop><D:resourcetype/></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
      <D:response><D:href>/music/provider.html</D:href><D:propstat><D:prop><D:resourcetype/></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
      <D:response><D:href>https://unrelated.invalid/music/cross.flac</D:href><D:propstat><D:prop><D:resourcetype/></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
      <D:response><D:href>/music-ish/other.flac</D:href><D:propstat><D:prop><D:resourcetype/></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
      <D:response><D:href>/music/%252e%252e%252Foverflow.flac</D:href><D:propstat><D:prop><D:resourcetype/></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
      <D:response><D:href>/music/multi%2fsegment.flac</D:href><D:propstat><D:prop><D:resourcetype/></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
      <D:response><D:href>/music/forbidden.flac</D:href><D:propstat><D:prop><D:resourcetype/></D:prop><D:status>HTTP/1.1 403 Forbidden</D:status></D:propstat></D:response>
      <D:response><D:href>/music/spoof.flac</D:href><D:propstat><D:prop><X:resourcetype/></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
    </D:multistatus>"#;
    const CHILD_DOC: &str = r#"<multistatus xmlns="DAV:">
      <response><href>/music/Night%20Records/</href><propstat><prop><resourcetype><collection/></resourcetype></prop><status>HTTP/1.1 200 OK</status></propstat></response>
      <response><href>Night%20Walk.m4a</href><propstat><status>HTTP/1.1 200 OK</status><prop><resourcetype/></prop></propstat></response>
    </multistatus>"#;

    #[test]
    fn rejects_dtd_non_dav_and_unauthorized_resources_and_keeps_good_direct_children() {
        let folder = Url::parse("https://nas.invalid/music/").unwrap();
        let (rows, truncated) = listing(&folder, ROOT_DOC.as_bytes()).unwrap();
        assert_eq!(rows.iter().map(|e| (e.name.as_str(), e.folder)).collect::<Vec<_>>(),
            [("Night Records", true), ("A+B & C.flac", false)]);
        assert!(!truncated);
        assert!(listing(&folder, format!("<!DOCTYPE x [<!ENTITY z 'x'>]>{ROOT_DOC}").as_bytes()).is_err());
        assert!(listing(&folder, b"<multistatus xmlns='made-up'/>").is_err());
        assert!(listing(&folder, b"<html>not WebDAV</html>").is_err());
        assert!(listing(&folder, b"<D:multistatus xmlns:D='DAV:'/>").is_err());
        assert!(Server::new("https://username:secret@nas.invalid/music", "".into(), "".into()).is_err());
        assert!(Server::new("https://nas.invalid/music", "user:instead".into(), "fixture".into()).is_err());
    }

    fn listen() -> (String, thread::JoinHandle<Vec<String>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let address = listener.local_addr().unwrap();
        let worker = thread::spawn(move || {
            let tone = include_bytes!("../../tests/fixtures/progressive-tone.m4a");
            let mut observed = Vec::new();
            for reply in [ROOT_DOC.as_bytes(), CHILD_DOC.as_bytes(), tone] {
                let deadline = std::time::Instant::now() + Duration::from_secs(8);
                let mut stream = loop {
                    match listener.accept() {
                        Ok((stream, _)) => break stream,
                        Err(err) if err.kind() == std::io::ErrorKind::WouldBlock && std::time::Instant::now() < deadline =>
                            thread::sleep(Duration::from_millis(5)),
                        Err(err) => panic!("test accept: {err}"),
                    }
                };
                stream.set_nonblocking(false).unwrap();
                stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
                let mut reader = BufReader::new(&mut stream);
                let mut headers = String::new();
                loop {
                    let mut line = String::new();
                    assert!(reader.read_line(&mut line).unwrap() > 0);
                    if line == "\r\n" { break; }
                    headers.push_str(&line);
                    assert!(headers.len() < 16384);
                }
                let length: usize = headers.lines().find_map(|line| {
                    let (name, value) = line.split_once(':')?;
                    name.eq_ignore_ascii_case("content-length").then(|| value.trim().parse().unwrap())
                }).unwrap_or(0);
                assert!(length < 16384);
                let mut request = vec![0; length];
                reader.read_exact(&mut request).unwrap();
                drop(reader);
                observed.push(headers + "\r\n" + std::str::from_utf8(&request).unwrap());
                let (code, extra) = if observed.len() == 3 {
                    ("206 Partial Content", format!("Content-Range: bytes 0-{}/{}\r\nContent-Type: audio/mp4\r\n", reply.len()-1, reply.len()))
                } else { ("207 Multi-Status", "Content-Type: application/xml\r\n".into()) };
                write!(stream, "HTTP/1.1 {code}\r\n{extra}Connection: close\r\nContent-Length: {}\r\n\r\n", reply.len()).unwrap();
                stream.write_all(reply).unwrap();
            }
            observed
        });
        (format!("http://{address}/music/"), worker)
    }

    #[test]
    fn connects_browses_and_reads_real_audio_bytes_in_scope_using_the_native_grant() {
        use super::super::{Action, handle, source};
        let profile = 91;
        let (url, wire) = listen();
        let root = handle(profile, Action::WebdavConnect { url, username:"will".into(), password:"fixture".into() }).unwrap();
        assert_eq!(root["entries"].as_array().unwrap().len(),2);
        let id = root["entries"][0]["id"].as_str().unwrap();
        assert!(handle(profile, Action::WebdavPrepare { id: id.into() }).is_err(), "folders cannot be opened as audio");
        assert!(handle(profile + 1, Action::WebdavBrowse { folder: Some(id.into()) }).is_err(), "other profiles have no entry access");
        let folder = handle(profile, Action::WebdavBrowse { folder: Some(id.into()) }).unwrap();
        assert_eq!(folder["entries"][0]["name"], "Night Walk.m4a");
        let song = folder["entries"][0]["id"].as_str().unwrap();
        let grant = handle(profile, Action::WebdavPrepare { id: song.into() }).unwrap();
        let grant = grant["url"].as_str().unwrap();
        assert!(grant.starts_with("tsugi-network://"));
        assert!(!grant.contains("fixture"));
        let source = source(grant).unwrap();
        assert_eq!(source.initial_network_bytes().unwrap(), include_bytes!("../../tests/fixtures/progressive-tone.m4a"));
        handle(profile, Action::WebdavDisconnect).unwrap();
        assert!(source.failure().is_some());
        let requests = wire.join().unwrap();
        for request in &requests {
            assert!(request.contains("Basic d2lsbDpmaXh0dXJl"));
            assert!(!request.lines().next().unwrap().contains("fixture"));
        }
        assert!(requests[0].starts_with("PROPFIND /music/ HTTP/1.1"));
        assert!(requests[1].starts_with("PROPFIND /music/Night%20Records/ HTTP/1.1"));
        assert!(requests[..2].iter().all(|req| req.to_lowercase().contains("depth: 1")));
        assert!(requests[2].starts_with("GET /music/Night%20Records/Night%20Walk.m4a HTTP/1.1"));
        assert!(requests[2].to_lowercase().contains("range: bytes=0-524287"));
    }

    #[test]
    fn refuses_redirect_instead_of_sending_basic_auth_to_another_url() {
        let (root, wire) = crate::test_http::response_with_headers(307, "text/plain", vec![],
            "Location: https://unrelated.invalid/new/\r\n".into(), || {});
        let server = Server::new(&root, "scoped".into(), "fixture".into()).unwrap();
        assert!(server.browse(None).unwrap_err().contains("Redirect blocked"));
        assert!(wire.join().unwrap().starts_with("PROPFIND / HTTP/1.1"));
    }
}
