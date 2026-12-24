//! Native-only admission boundary for the experimental Nuvio worker reply.
//! This validates a bounded HTTPS stream subset, not DNS, redirect safety,
//! title matching, script trust, or permission to issue a playback grant.
//! No worker result is consumed by production stream selection yet.
use super::{items::stream_display, MAX_URL};
use crate::playback::is_header_value;
use serde::{Deserialize, Deserializer, de::{self, MapAccess, Visitor}};
use serde_json::{Value, json};
use std::{collections::BTreeMap, fmt};
use url::{Host, Url};

const REPLY_LIMIT: usize = 65_536;
const MAX_STREAMS: usize = 32;
const MAX_SUBTITLES: usize = 8;
const MAX_HEADERS: usize = 8;
const HEADER_LIMIT: usize = 2048;
type Result<T> = std::result::Result<T, &'static str>;

fn https_shape(raw: &str) -> Option<Url> {
    if raw.len() > MAX_URL || !raw.starts_with("https://")
        || raw.contains('\\') || raw.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return None;
    }
    let url = Url::parse(raw).ok()?;
    let Some(Host::Domain(host)) = url.host() else { return None; };
    let host = host.trim_end_matches('.');
    (url.scheme() == "https" && url.port_or_known_default() == Some(443)
        && url.username().is_empty() && url.password().is_none() && url.fragment().is_none()
        && host.contains('.') && !host.ends_with(".localhost") && !host.ends_with(".local")
        && !host.ends_with(".internal")).then_some(url)
}

#[derive(Default)]
struct Headers(BTreeMap<String, String>);

impl<'de> Deserialize<'de> for Headers {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> std::result::Result<Self, D::Error> {
        struct HeaderVisitor;
        impl<'de> Visitor<'de> for HeaderVisitor {
            type Value = Headers;
            fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str("bounded supported HTTP headers")
            }
            fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> std::result::Result<Headers, M::Error> {
                let mut headers = BTreeMap::new();
                while let Some((name, value)) = map.next_entry::<String, String>()? {
                    let key = name.to_ascii_lowercase();
                    if headers.len() >= MAX_HEADERS || value.is_empty() || value.len() > HEADER_LIMIT
                        || !is_header_value(&value) || value.ends_with('\\') {
                        return Err(de::Error::custom("invalid-worker-header"));
                    }
                    // No credentials, Host, Range, connection/proxy headers or
                    // arbitrary plugin-controlled request-header names.
                    let supported = match key.as_str() {
                        "user-agent" | "accept" | "accept-language" => true,
                        "referer" => https_shape(&value).is_some(),
                        "origin" => https_shape(&value).is_some_and(|url| url.origin().ascii_serialization() == value),
                        _ => false,
                    };
                    if !supported || headers.insert(key, value).is_some() {
                        return Err(de::Error::custom("invalid-worker-header"));
                    }
                }
                Ok(Headers(headers))
            }
        }
        deserializer.deserialize_map(HeaderVisitor)
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UrlObject { url: String }

#[derive(Deserialize)]
#[serde(untagged)]
enum RawUrl { Text(String), Object(UrlObject) }
impl RawUrl {
    fn into_text(self) -> String {
        match self { Self::Text(url) => url, Self::Object(value) => value.url }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawSubtitle {
    url: String,
    language: Option<String>,
    name: Option<String>,
    headers: Option<Headers>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RawStream {
    title: Option<String>,
    name: Option<String>,
    url: RawUrl,
    quality: Option<String>,
    size: Option<String>,
    language: Option<String>,
    provider: Option<String>,
    #[serde(rename = "type")]
    kind: Option<String>,
    seeders: Option<i64>,
    peers: Option<i64>,
    info_hash: Option<String>,
    headers: Option<Headers>,
    subtitles: Option<Vec<RawSubtitle>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawReply { version: u32, streams: Vec<RawStream> }

fn label(value: Option<String>, max: usize) -> Option<String> {
    value.and_then(|value| stream_display(Some(&Value::String(value)), max))
}

// Deliberately no Debug or Serialize. Signed URLs and per-stream/subtitle
// request headers never enter a display-only response.
pub struct Subtitle {
    url: String,
    headers: Headers,
    language: String,
    name: Option<String>,
}
impl Subtitle {
    pub fn url(&self) -> &str { &self.url }
    pub fn headers(&self) -> &BTreeMap<String, String> { &self.headers.0 }
    pub fn language(&self) -> &str { &self.language }
    pub fn name(&self) -> Option<&str> { self.name.as_deref() }
}

pub struct Stream {
    title: String,
    detail: Option<String>,
    quality: Option<String>,
    size: Option<String>,
    language: Option<String>,
    provider: Option<String>,
    url: String,
    headers: Headers,
    subtitles: Vec<Subtitle>,
}
impl Stream {
    pub fn url(&self) -> &str { &self.url }
    pub fn headers(&self) -> &BTreeMap<String, String> { &self.headers.0 }
    pub fn subtitles(&self) -> &[Subtitle] { &self.subtitles }
    pub fn summary(&self) -> Value {
        json!({"name": self.title, "detail": self.detail, "quality": self.quality,
            "size": self.size, "language": self.language, "provider": self.provider,
            "subtitleCount": self.subtitles.len()})
    }
}

pub struct Reply {
    streams: Vec<Stream>,
    rejected: usize,
}
impl Reply {
    pub fn streams(&self) -> &[Stream] { &self.streams }
    pub fn rejected(&self) -> usize { self.rejected }
}

fn review_subtitle(raw: RawSubtitle) -> Result<Subtitle> {
    https_shape(&raw.url).ok_or("invalid-worker-subtitle")?;
    Ok(Subtitle { url: raw.url, headers: raw.headers.unwrap_or_default(),
        language: label(raw.language, 64).unwrap_or_else(|| "Unknown".into()),
        name: label(raw.name, 128) })
}

fn review_stream(raw: RawStream) -> Result<Stream> {
    // Initial subset: directly playable HTTPS files or playlists. A worker
    // cannot substitute a torrent, magnet, external action or proxy request.
    if raw.info_hash.is_some() || raw.seeders.is_some() || raw.peers.is_some()
        || raw.kind.as_deref().is_some_and(|kind| !matches!(kind, "direct" | "hls" | "https")) {
        return Err("unsupported-worker-transport");
    }
    let url = raw.url.into_text();
    https_shape(&url).ok_or("invalid-worker-url")?;
    let title = label(raw.title, 512);
    let name = label(raw.name, 512);
    let (title, detail) = match (title, name) {
        (Some(title), name) => { let detail = name.filter(|value| value != &title); (title, detail) }
        (None, Some(name)) => (name, None),
        (None, None) => ("Stream".into(), None),
    };
    let raw_subtitles = raw.subtitles.unwrap_or_default();
    if raw_subtitles.len() > MAX_SUBTITLES { return Err("worker-subtitle-limit"); }
    let subtitles = raw_subtitles.into_iter().map(review_subtitle).collect::<Result<Vec<_>>>()?;
    Ok(Stream { title, detail, quality: label(raw.quality, 128), size: label(raw.size, 128),
        language: label(raw.language, 64), provider: label(raw.provider, 128),
        url, headers: raw.headers.unwrap_or_default(), subtitles })
}

/// An invalid envelope, field type, duplicate recognized field, header map,
/// or excessive input fails closed. Syntactically valid unsupported rows
/// are counted and omitted; their raw data never crosses the host boundary.
pub fn parse(bytes: &[u8]) -> Result<Reply> {
    if bytes.is_empty() || bytes.len() > REPLY_LIMIT { return Err("worker-reply-limit"); }
    let raw: RawReply = serde_json::from_slice(bytes).map_err(|_| "invalid-worker-reply")?;
    if raw.version != 1 { return Err("invalid-worker-version"); }
    if raw.streams.len() > MAX_STREAMS { return Err("worker-stream-limit"); }
    let mut streams = Vec::new();
    let mut rejected = 0;
    for raw in raw.streams {
        match review_stream(raw) {
            Ok(stream) => streams.push(stream),
            Err(_) => rejected += 1,
        }
    }
    Ok(Reply { streams, rejected })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn row(url: Value) -> Value { json!({"title":"Original stream", "url":url}) }
    fn reply(rows: Vec<Value>) -> Vec<u8> { serde_json::to_vec(&json!({"version":1,"streams":rows})).unwrap() }

    #[test]
    fn direct_and_object_urls_preserve_exact_native_values_and_project_only_display_data() {
        let url = "https://media.example.org/video?token=fixture-private";
        let sub_url = "https://subs.example.org/track.vtt?token=fixture-sub";
        let mut item = row(json!({"url":url}));
        item["name"] = json!("HD\n1080p");
        item["quality"] = json!("1080p");
        item["headers"] = json!({"User-Agent":"Fixture UA","Referer":"https://example.org/watch?token=fixture-ref","Origin":"https://example.org"});
        item["subtitles"] = json!([{"url":sub_url,"language":"eng","name":"English","headers":{"User-Agent":"Fixture subtitle UA"}}]);
        let parsed = parse(&reply(vec![item, row(json!("https://media.example.org/other"))])).unwrap();
        assert_eq!(parsed.rejected(),0);
        assert_eq!(parsed.streams().len(),2);
        let stream = &parsed.streams()[0];
        assert_eq!(stream.url(),url);
        assert_eq!(stream.headers()["user-agent"],"Fixture UA");
        assert_eq!(stream.headers()["origin"],"https://example.org");
        assert_eq!(stream.subtitles()[0].url(),sub_url);
        assert_eq!(stream.subtitles()[0].language(),"eng");
        assert_eq!(stream.subtitles()[0].name(),Some("English"));
        assert_eq!(stream.subtitles()[0].headers()["user-agent"],"Fixture subtitle UA");
        let summary = stream.summary();
        assert_eq!(summary["detail"],"HD\n1080p");
        assert_eq!(summary["subtitleCount"],1);
        assert!(!summary.to_string().contains("fixture-private"));
        assert!(!summary.to_string().contains("fixture-sub"));
        assert!(!summary.to_string().contains("fixture-ref"));
        assert!(!summary.to_string().contains("User-Agent"));
        assert!(!summary.to_string().contains("media.example.org"));
    }

    #[test]
    fn rejects_unsupported_transports_and_unsafe_url_shapes_without_losing_valid_siblings() {
        let mut rows = Vec::new();
        for url in ["file:///private", "magnet:?xt=fixture", "http://example.org/video",
            "https://127.0.0.1/video", "https://[::1]/video", "https://2130706433/video",
            "https://localhost/video", "https://host.local/video", "https://host.internal/video",
            "https://user@example.org/video", "https://example.org:8443/video",
            "https://example.org/video#fragment", "https://example.org/a b",
            "https://example.org\\video", "https://example.org/a\nb"] {
            rows.push(row(json!(url)));
        }
        let mut torrent = row(json!("https://media.example.org/video"));
        torrent["infoHash"] = json!("synthetic");
        rows.push(torrent);
        let mut unsupported = row(json!("https://media.example.org/video"));
        unsupported["type"] = json!("torrent");
        rows.push(unsupported);
        let mut invalid_sub = row(json!("https://media.example.org/video"));
        invalid_sub["subtitles"] = json!([{"url":"file:///private","language":"eng"}]);
        rows.push(invalid_sub);
        let bad_count = rows.len();
        rows.push(row(json!("https://media.example.org/video")));
        let parsed = parse(&reply(rows)).unwrap();
        assert_eq!(parsed.rejected(),bad_count);
        assert_eq!(parsed.streams().len(),1);
    }

    #[test]
    fn rejects_header_injection_credentials_duplicates_and_ambiguous_fields() {
        for headers in [
            json!({"Authorization":"Bearer fixture"}), json!({"Cookie":"fixture=1"}),
            json!({"Host":"other.example.org"}), json!({"Range":"bytes=0-"}),
            json!({"User-Agent":"header\r\nInjected: fixture"}), json!({"User-Agent":"trailing\\"}),
            json!({"User-Agent":123}), json!({"Origin":"https://example.org/path"}),
            json!({"Referer":"https://127.0.0.1/private"}), json!({"User-Agent":"x".repeat(HEADER_LIMIT+1)}),
        ] {
            let mut item = row(json!("https://media.example.org/video"));
            item["headers"] = headers;
            assert!(parse(&reply(vec![item])).is_err());
        }
        for raw in [
            r#"{"version":1,"streams":[{"url":"https://media.example.org/video","headers":{"User-Agent":"one","user-agent":"two"}}]}"#,
            r#"{"version":1,"streams":[{"url":"https://media.example.org/video","headers":{"User-Agent":"one","User-Agent":"two"}}]}"#,
            r#"{"version":1,"streams":[{"url":"https://media.example.org/video","url":"https://other.example.org/video"}]}"#,
            r#"{"version":1,"version":1,"streams":[]}"#,
            r#"{"version":1,"streams":[{"url":"https://media.example.org/video","externalUrl":"https://example.org"}]}"#,
            r#"{"version":1,"streams":[{"url":{"url":"https://media.example.org/video","headers":{"Cookie":"fixture"}}}]}"#,
        ] {
            assert!(parse(raw.as_bytes()).is_err());
        }
    }

    #[test]
    fn bounded_envelope_and_subtitles_fail_closed() {
        assert!(parse(br#"{"version":2,"streams":[]}"#).is_err());
        assert!(parse(br#"{"version":1,"streams":null}"#).is_err());
        assert!(parse(b"").is_err());
        assert!(parse(&vec![b' ';REPLY_LIMIT+1]).is_err());
        assert!(parse(&reply(vec![row(json!("https://media.example.org/video"));MAX_STREAMS+1])).is_err());
        let mut item = row(json!("https://media.example.org/video"));
        item["subtitles"] = json!(vec![json!({"url":"https://subs.example.org/track.vtt"});MAX_SUBTITLES+1]);
        let parsed = parse(&reply(vec![item])).unwrap();
        assert_eq!(parsed.rejected(),1);
        assert!(parsed.streams().is_empty());
        let mut item = row(json!("https://media.example.org/video"));
        item["title"] = json!("https://media.example.org/?token=fixture");
        let parsed = parse(&reply(vec![item])).unwrap();
        assert_eq!(parsed.streams()[0].summary()["name"],"Stream");
    }
}
