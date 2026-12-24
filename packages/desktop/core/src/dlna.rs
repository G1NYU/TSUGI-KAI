//! An outbound-only UPnP AV control point. Never accepts media URLs, paths or peer
//! addresses over IPC, and never opens a receiver or a media proxy.
use serde::{Deserialize, Serialize};
use std::io;
use std::net::{Ipv4Addr, SocketAddr, UdpSocket};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use url::{Host, Url};

const RENDERER: &str = "urn:schemas-upnp-org:device:MediaRenderer:";
const TRANSPORT: &str = "urn:schemas-upnp-org:service:AVTransport:";
const SOAP: &str = "http://schemas.xmlsoap.org/soap/envelope/";
const XML_LIMIT: u64 = 65_536;
const MAX_DEVICES: usize = 8;
const SEARCH_TIME: Duration = Duration::from_secs(2);
const SCAN_VALIDITY: Duration = Duration::from_secs(120);
const TIMEOUT: Duration = Duration::from_secs(1);

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Station {
    DinamoDeep,
    IbizaGlobal,
    Kexp,
    Phonkio,
}

impl Station {
    fn public_stream(self) -> (&'static str, &'static str, &'static str) {
        // IDs match INK_STATIONS. Keeping the public URL in native code guarantees
        // signed addon URLs, credentials and any local resource cannot leave TSUGI.
        match self {
            Self::DinamoDeep => ("Dinamo FM Deep", "https://channels.dinamo.fm/deep-mp3", "audio/mpeg"),
            Self::IbizaGlobal => ("Ibiza Global Radio", "https://cdn-peer012.streaming-pro.com:8025/ibizaglobalradio.mp3", "audio/mpeg"),
            Self::Kexp => ("KEXP", "https://kexp.streamguys1.com/kexp160.aac", "audio/aac"),
            Self::Phonkio => ("Phonkio Radio", "https://stream.phonkioradio.com/listen/phonkio_radio/radio.mp3", "audio/mpeg"),
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum Action {
    Status {},
    Scan {},
    Cast { device: String, station: Station },
    Stop {},
}

#[derive(Clone, Debug, Serialize)]
pub struct DeviceLabel {
    id: String,
    name: String,
    address: Ipv4Addr,
}

#[derive(Clone, Debug, Serialize)]
pub struct ActiveCast {
    device: DeviceLabel,
    station: Station,
}

#[derive(Debug, Serialize)]
pub struct Status {
    devices: Vec<DeviceLabel>,
    active: Option<ActiveCast>,
}

#[derive(Clone)]
struct Device {
    label: DeviceLabel,
    control: Url,
    service: String,
}

#[derive(Default)]
struct Session {
    devices: Vec<Device>,
    scan_at: Option<Instant>,
    playing: Option<(Device, Station)>,
}

impl Session {
    fn ready_devices(&self) -> &[Device] {
        if self.scan_at.is_some_and(|at| at.elapsed() < SCAN_VALIDITY) { &self.devices } else { &[] }
    }
    fn status(&self) -> Status {
        Status {
            devices: self.ready_devices().iter().map(|device| device.label.clone()).collect(),
            active: self.playing.as_ref().map(|(device, station)| ActiveCast { device: device.label.clone(), station: *station }),
        }
    }
    fn apply(&mut self, action: Action) -> Result<Status, &'static str> {
        match action {
            Action::Status {} => {}
            Action::Scan {} => {
                self.devices.clear();
                self.scan_at = None;
                self.devices = discover().map_err(|_| "scan-failed")?;
                self.scan_at = Some(Instant::now());
            }
            Action::Cast { device, station } => {
                let found = self.ready_devices().iter().find(|row| row.label.id == device).cloned().ok_or("scan-required")?;
                if self.playing.is_some() {
                    return Err("stop-first");
                }
                let client = agent();
                play(&client, &found, station)?;
                self.playing = Some((found, station));
            }
            Action::Stop {} => {
                if let Some((device, _)) = &self.playing {
                    soap(&agent(), device, "Stop", "").map_err(|_| "stop-failed")?;
                    self.playing = None;
                }
            }
        }
        Ok(self.status())
    }
}

pub fn request(action: Action, reply: impl FnOnce(Result<Status, &'static str>) + Send + 'static) {
    use std::sync::atomic::{AtomicBool, Ordering};
    static SESSION: OnceLock<Mutex<Session>> = OnceLock::new();
    static BUSY: AtomicBool = AtomicBool::new(false);
    if BUSY.swap(true, Ordering::Acquire) {
        reply(Err("busy"));
        return;
    }
    // Preserve the callback when thread creation fails as well as when the LAN fails.
    let callback = std::sync::Arc::new(Mutex::new(Some(reply)));
    let worker_callback = callback.clone();
    if std::thread::Builder::new().name("music-dlna".into()).spawn(move || {
        let result = SESSION.get_or_init(Default::default).lock().map_err(|_| "unavailable")
            .and_then(|mut session| session.apply(action));
        BUSY.store(false, Ordering::Release);
        if let Some(reply) = worker_callback.lock().expect("DLNA callback mutex").take() { reply(result); }
    }).is_err() {
        BUSY.store(false, Ordering::Release);
        if let Some(reply) = callback.lock().expect("DLNA callback mutex").take() { reply(Err("unavailable")); }
    }
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .max_redirects(0).proxy(None).timeout_global(Some(TIMEOUT))
        .http_status_as_error(false).max_idle_connections(0)
        .build().into()
}

fn private_http(url: &Url, peer: Ipv4Addr) -> bool {
    peer.is_private() && url.scheme() == "http" && url.host() == Some(Host::Ipv4(peer))
        && url.username().is_empty() && url.password().is_none() && url.fragment().is_none()
        && url.as_str().len() <= 2048
}

fn location(datagram: &[u8], peer: Ipv4Addr) -> Option<Url> {
    let text = std::str::from_utf8(datagram).ok()?;
    let (headers, _) = text.split_once("\r\n\r\n")?;
    let mut lines = headers.lines();
    if lines.next()?.split_ascii_whitespace().take(2).ne(["HTTP/1.1", "200"]) { return None; }
    let mut locations = lines.filter_map(|line| {
        let (name, value) = line.split_once(':')?;
        name.eq_ignore_ascii_case("location").then_some(value.trim())
    });
    let parsed = Url::parse(locations.next()?).ok()?;
    (locations.next().is_none() && private_http(&parsed, peer)).then_some(parsed)
}

fn discover() -> io::Result<Vec<Device>> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0))?;
    socket.set_multicast_ttl_v4(1)?;
    let search = format!("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: {RENDERER}1\r\n\r\n");
    socket.send_to(search.as_bytes(), (Ipv4Addr::new(239, 255, 255, 250), 1900))?;
    let deadline = Instant::now() + SEARCH_TIME;
    let mut datagram = [0; 4096];
    let mut candidates = Vec::new();
    for _ in 0..64 {
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() || candidates.len() >= MAX_DEVICES { break; }
        socket.set_read_timeout(Some(left))?;
        match socket.recv_from(&mut datagram) {
            Ok((size, SocketAddr::V4(peer))) if size < datagram.len() => {
                if let Some(url) = location(&datagram[..size], *peer.ip()) {
                    if !candidates.iter().any(|(known, _)| known == &url) { candidates.push((url, *peer.ip())); }
                }
            }
            Ok(_) => {}
            Err(error) if matches!(error.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut) => break,
            Err(error) => return Err(error),
        }
    }
    drop(socket);
    let agent = agent();
    let mut devices: Vec<Device> = Vec::new();
    for (url, peer) in candidates {
        if let Ok(response) = agent.get(url.as_str()).call() {
            if let Some(device) = response_xml(response).and_then(|xml| renderer(&xml, &url, peer)) {
                if !devices.iter().any(|row| row.control == device.control) { devices.push(device); }
            }
        }
    }
    devices.sort_by(|a, b| a.label.name.cmp(&b.label.name).then(a.label.address.cmp(&b.label.address)));
    Ok(devices)
}

fn response_xml(mut response: ureq::http::Response<ureq::Body>) -> Option<String> {
    if !response.status().is_success() { return None; }
    response.body_mut().with_config().limit(XML_LIMIT).read_to_string().ok()
}

fn parse_xml(xml: &str) -> Option<roxmltree::Document<'_>> {
    roxmltree::Document::parse_with_options(xml, roxmltree::ParsingOptions { allow_dtd: false, nodes_limit: 2048, ..Default::default() }).ok()
}

fn named(node: roxmltree::Node<'_, '_>, name: &str) -> bool {
    node.is_element() && node.tag_name().name() == name
}

fn renderer(xml: &str, description: &Url, peer: Ipv4Addr) -> Option<Device> {
    fn field<'a>(parent: roxmltree::Node<'a, '_>, name: &str) -> Option<&'a str> {
        parent.children().find(|node| named(*node, name))?.text().map(str::trim)
    }
    let doc = parse_xml(xml)?;
    let root = doc.root_element();
    if !named(root, "root") || !matches!(root.tag_name().namespace(), None | Some("urn:schemas-upnp-org:device-1-0")) { return None; }
    // Reject a foreign URLBase even when all other fields are present.
    let base = match field(root, "URLBase") { Some(raw) => Url::parse(raw).ok()?, None => description.clone() };
    if !private_http(&base, peer) || base.port_or_known_default() != description.port_or_known_default() { return None; }
    let device = root.descendants().find(|node| named(*node, "device")
        && field(*node, "deviceType").is_some_and(|kind| version(kind, RENDERER)))?;
    let name: String = field(device, "friendlyName")?.chars()
        .filter(|ch| !ch.is_control() && !matches!(*ch, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')).take(80).collect();
    if name.trim().is_empty() { return None; }
    let list = device.children().find(|node| named(*node, "serviceList"))?;
    let svc = list.children().find(|node| named(*node, "service")
        && field(*node, "serviceType").is_some_and(|kind| version(kind, TRANSPORT)))?;
    let service = field(svc, "serviceType")?.to_owned();
    let raw = field(svc, "controlURL")?;
    if raw.is_empty() || raw.len() > 1024 { return None; }
    let control = base.join(raw).ok()?;
    if !private_http(&control, peer) || control.origin() != base.origin() { return None; }
    let mut token = [0; 16];
    getrandom::fill(&mut token).ok()?;
    let id = token.iter().map(|byte| format!("{byte:02x}")).collect();
    Some(Device { label: DeviceLabel { id, name, address: peer }, control, service })
}

fn version(kind: &str, prefix: &str) -> bool {
    matches!(kind.strip_prefix(prefix), Some("1" | "2" | "3"))
}

fn xml_escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

fn play(client: &ureq::Agent, device: &Device, station: Station) -> Result<(), &'static str> {
    let (name, url, mime) = station.public_stream();
    let metadata = format!(r#"<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="station" parentID="0" restricted="1"><dc:title>{}</dc:title><upnp:class>object.item.audioItem.audioBroadcast</upnp:class><res protocolInfo="http-get:*:{mime}:*">{}</res></item></DIDL-Lite>"#, xml_escape(name), xml_escape(url));
    let args = format!("<CurrentURI>{}</CurrentURI><CurrentURIMetaData>{}</CurrentURIMetaData>", xml_escape(url), xml_escape(&metadata));
    soap(client, device, "SetAVTransportURI", &args)?;
    if let Err(error) = soap(client, device, "Play", "<Speed>1</Speed>") {
        let _ = soap(client, device, "Stop", "");
        return Err(error);
    }
    Ok(())
}

fn soap(client: &ureq::Agent, device: &Device, action: &str, args: &str) -> Result<(), &'static str> {
    let service = &device.service;
    let payload = format!(r#"<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="{SOAP}" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:{action} xmlns:u="{service}"><InstanceID>0</InstanceID>{args}</u:{action}></s:Body></s:Envelope>"#);
    let response = client.post(device.control.as_str())
        .header("Content-Type", "text/xml; charset=\"utf-8\"")
        .header("SOAPAction", format!("\"{service}#{action}\""))
        .send(payload).map_err(|_| "device-unreachable")?;
    let xml = response_xml(response).ok_or("renderer-refused")?;
    let doc = parse_xml(&xml).ok_or("renderer-refused")?;
    let expected = format!("{action}Response");
    let envelope = doc.root_element();
    let success = envelope.has_tag_name((SOAP, "Envelope")) && envelope.children()
        .find(|node| node.has_tag_name((SOAP, "Body"))).is_some_and(|body| body.children()
            .any(|node| node.has_tag_name((service.as_str(), expected.as_str()))));
    if success { Ok(()) } else { Err("renderer-refused") }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;

    const PEER: Ipv4Addr = Ipv4Addr::new(192, 168, 1, 200);

    #[test]
    fn ssdp_accepts_only_single_same_private_numeric_peer() {
        let response = |headers: &str| format!("HTTP/1.1 200 OK\r\n{headers}\r\n\r\n");
        assert!(location(response("lOcaTION: http://192.168.1.200:5050/description.xml").as_bytes(), PEER).is_some());
        for headers in [
            "Location: http://192.168.1.100/other.xml",
            "Location: http://127.0.0.1/localhost.xml",
            "Location: http://speaker.local/look.xml",
            "Location: http://1.1.1.1/cloud.xml",
            "Location: http://user:pass@192.168.1.200/private.xml",
            "Location: https://192.168.1.200/unpinned.xml",
            "Location: http://192.168.1.200/with#fragment",
            "Location: http://192.168.1.200/first\r\nLocation: http://192.168.1.200/second",
        ] {
            assert!(location(response(headers).as_bytes(), PEER).is_none());
        }
        let public_peer = Ipv4Addr::new(1, 1, 1, 1);
        assert!(location(response("Location: http://1.1.1.1/self.xml").as_bytes(), public_peer).is_none());
    }

    fn description(control: &str, extra: &str) -> String {
        format!(r#"<root xmlns="urn:schemas-upnp-org:device-1-0">{extra}
            <device><deviceType>{RENDERER}1</deviceType><friendlyName>Living &amp; Room</friendlyName>
            <serviceList><service><serviceType>{TRANSPORT}1</serviceType>
            <controlURL>{control}</controlURL></service></serviceList></device></root>"#)
    }

    #[test]
    fn renderer_description_pins_origin_and_rejects_dtd() {
        let here = Url::parse("http://192.168.1.200:5050/nested/description.xml").unwrap();
        let valid = renderer(&description("transport", ""), &here, PEER).unwrap();
        assert_eq!(valid.label.name, "Living & Room");
        assert_eq!(valid.control.as_str(), "http://192.168.1.200:5050/nested/transport");
        assert!(renderer(&description("//192.168.1.100/other", ""), &here, PEER).is_none());
        assert!(renderer(&description("http://192.168.1.200:5051/other", ""), &here, PEER).is_none());
        assert!(renderer(&description("/transport", "<URLBase>http://192.168.1.100:5050/</URLBase>"), &here, PEER).is_none());
        let dtd = format!("<!DOCTYPE root [<!ENTITY x 'test'>]>{}", description("/transport", ""));
        assert!(renderer(&dtd, &here, PEER).is_none());
    }

    #[test]
    fn ipc_accepts_station_ids_but_never_paths_or_provider_urls() {
        assert!(matches!(serde_json::from_str::<Action>(r#"{"kind":"cast","device":"id","station":"kexp"}"#), Ok(Action::Cast { station: Station::Kexp, .. })));
        for source in [
            r#"{"kind":"cast","device":"id","station":"kexp","url":"https://provider/signed?secret=x"}"#,
            r#"{"kind":"cast","device":"id","station":"file:///home/user/music.mp3"}"#,
            r#"{"kind":"cast","device":"id","station":"https://provider/audio"}"#,
            r#"{"kind":"scan","location":"http://192.168.1.1"}"#,
        ] {
            assert!(serde_json::from_str::<Action>(source).is_err(), "{source}");
        }
        let mut state = Session::default();
        assert_eq!(state.apply(Action::Cast { device: "id".into(), station: Station::Kexp }).unwrap_err(), "scan-required");
    }

    #[test]
    fn cast_sends_public_url_and_named_commands_without_redirects() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let control = Url::parse(&format!("http://{}/transport", listener.local_addr().unwrap())).unwrap();
        let device = Device { label: DeviceLabel { id: "fixture".into(), name: "Fixture speaker".into(), address: Ipv4Addr::LOCALHOST },
            control, service: format!("{TRANSPORT}1") };
        // Explicit fixture-only endpoint: production peer validation rejects loopback.
        let worker = std::thread::spawn(move || {
            for action in ["SetAVTransportURI", "Play", "Stop", "Stop"] {
                let (mut stream, _) = listener.accept().unwrap();
                stream.set_read_timeout(Some(TIMEOUT)).unwrap();
                let mut reader = BufReader::new(&mut stream);
                let mut first = String::new();
                reader.read_line(&mut first).unwrap();
                assert_eq!(first, "POST /transport HTTP/1.1\r\n");
                let mut length = 0;
                let mut soap_action = String::new();
                loop {
                    let mut line = String::new();
                    reader.read_line(&mut line).unwrap();
                    if line == "\r\n" || line.is_empty() { break; }
                    if let Some((name, value)) = line.split_once(':') {
                        if name.eq_ignore_ascii_case("content-length") { length = value.trim().parse().unwrap(); }
                        if name.eq_ignore_ascii_case("soapaction") { soap_action = value.trim().into(); }
                    }
                }
                assert_eq!(soap_action, format!("\"{TRANSPORT}1#{action}\""));
                let mut body = vec![0; length];
                reader.read_exact(&mut body).unwrap();
                let body = String::from_utf8(body).unwrap();
                assert!(body.contains("<InstanceID>0</InstanceID>"));
                if action == "SetAVTransportURI" {
                    assert!(body.contains("<CurrentURI>https://kexp.streamguys1.com/kexp160.aac</CurrentURI>"));
                    assert!(body.contains("&lt;DIDL-Lite"));
                }
                if action == "Play" { assert!(body.contains("<Speed>1</Speed>")); }
                if action == "Stop" && body.contains("RedirectTest") {
                    write!(stream, "HTTP/1.1 307 Temporary Redirect\r\nLocation: http://127.0.0.1:1/other\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
                } else {
                    let reply = format!(r#"<s:Envelope xmlns:s="{SOAP}"><s:Body><u:{action}Response xmlns:u="{TRANSPORT}1"/></s:Body></s:Envelope>"#);
                    write!(stream, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}", reply.len()).unwrap();
                }
            }
        });
        let client = agent();
        play(&client, &device, Station::Kexp).unwrap();
        soap(&client, &device, "Stop", "").unwrap();
        assert_eq!(soap(&client, &device, "Stop", "<RedirectTest/>"), Err("renderer-refused"));
        worker.join().unwrap();
    }
}
