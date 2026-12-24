//! A YouTube video's stream, asked of its player API as YouTube's apps ask. The
//! links only play from the address that asked, so the app resolves them itself.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde_json::{Map, Value, json};

struct Client {
    name: &'static str,
    id: &'static str,
    version: &'static str,
    user_agent: &'static str,
    fields: &'static [(&'static str, &'static str)],
    /// An HLS playlist of every size, where the muxed formats stop at 360p.
    hls: bool,
}

const CLIENTS: &[Client] = &[
    Client {
        name: "VISIONOS",
        id: "101",
        version: "1.02",
        user_agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
        fields: &[
            ("deviceMake", "Apple"),
            ("deviceModel", "RealityDevice17,1"),
            ("osName", "visionOS"),
            ("osVersion", "26.5.23O471"),
        ],
        hls: true,
    },
    Client {
        name: "ANDROID",
        id: "3",
        version: "20.10.41",
        user_agent: "com.google.android.youtube/20.10.41 (Linux; U; Android 11) gzip",
        fields: &[
            ("deviceMake", "Google"),
            ("deviceModel", "Pixel 5"),
            ("osName", "Android"),
            ("osVersion", "11"),
            ("androidSdkVersion", "30"),
            ("platform", "MOBILE"),
        ],
        hls: false,
    },
];

pub struct Stream {
    pub url: String,
    pub original_language: Option<String>,
    /// What mpv plays for `url`, which FFmpeg would open every variant of before playing.
    pub playable: Option<String>,
}

pub fn resolve(video_id: &str) -> Option<Stream> {
    resolve_kind(video_id, false, None)
}

/// Stories require the original picture and audio, never an audio-only fallback.
pub(crate) fn resolve_visual_story(video_id: &str, cancelled: &AtomicBool) -> Option<Stream> {
    resolve_kind(video_id, true, Some(cancelled))
}

fn stopped(cancelled: Option<&AtomicBool>) -> bool {
    cancelled.is_some_and(|flag| flag.load(Ordering::Acquire))
}

fn resolve_kind(video_id: &str, visual: bool, cancelled: Option<&AtomicBool>) -> Option<Stream> {
    let valid = video_id.len() == 11
        && video_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    if !valid || stopped(cancelled) {
        return None;
    }
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(10)))
        .build()
        .into();
    CLIENTS
        .iter()
        .find_map(|client| {
            if stopped(cancelled) { return None; }
            match ask(&agent, client, video_id, visual, cancelled) {
                Ok(url) if !stopped(cancelled) => url,
                Ok(_) => None,
                Err(e) => {
                    if visual { log::warn!("Story video resolution failed."); }
                    else { log::warn!("youtube {}: {e}", client.name); }
                    None
                }
            }
        })
}

/// Flat catalogue duration is only a discovery hint; recheck the exact video
/// identity and provider duration before resolving a story playback grant.
fn visual_story_metadata(answer: &Value, video_id: &str) -> bool {
    let details = &answer["videoDetails"];
    details["videoId"].as_str() == Some(video_id)
        && details["lengthSeconds"].as_str().and_then(|value| value.parse::<u64>().ok())
            .is_some_and(|seconds| (3600..=14 * 3600).contains(&seconds))
        && ["isLive", "isLiveContent", "isUpcoming"].iter().all(|key| {
            details.get(*key).is_none_or(|value| value.as_bool() == Some(false))
        })
        && answer["playabilityStatus"].get("liveStreamability").is_none()
}

fn ask(agent: &ureq::Agent, client: &Client, video_id: &str, visual: bool, cancelled: Option<&AtomicBool>) -> Result<Option<Stream>, String> {
    let mut visitor: Option<String> = None;
    for _ in 0..2 {
        if stopped(cancelled) { return Ok(None); }
        let answer = player(agent, client, video_id, visitor.as_deref())?;
        if stopped(cancelled) { return Ok(None); }
        if answer["playabilityStatus"]["status"] == "OK" {
            if visual && !visual_story_metadata(&answer, video_id) { return Ok(None); }
            let streaming = &answer["streamingData"];
            let url = if client.hls {
                streaming["hlsManifestUrl"].as_str()
            } else if visual {
                direct_visual_video(streaming)
            } else {
                streaming["formats"]
                    .as_array()
                    .and_then(|formats| formats.iter().find_map(|f| f["url"].as_str()))
            };
            let original = original_audio(streaming);
            let Some(url) = url else { return Ok(None); };
            if visual && !visual_media_url(url) { return Ok(None); }
            if stopped(cancelled) { return Ok(None); }
            let selected = client.hls.then(|| playable(agent, url, original, visual)).flatten();
            if stopped(cancelled) || (visual && client.hls && selected.is_none()) { return Ok(None); }
            return Ok(Some(Stream {
                url: url.to_string(),
                original_language: original
                    .and_then(|id| id.split('.').next())
                    .map(String::from),
                playable: selected,
            }));
        }
        // Without a visitor id YouTube refuses, but hands one out for the next ask.
        match answer["responseContext"]["visitorData"].as_str() {
            Some(id) => visitor = Some(id.to_string()),
            None => return Ok(None),
        }
    }
    Ok(None)
}

fn visual_media_url(raw: &str) -> bool {
    url::Url::parse(raw).ok().is_some_and(|url| {
        url.scheme() == "https" && url.username().is_empty() && url.password().is_none()
            && url.port_or_known_default() == Some(443) && url.fragment().is_none()
            && url.host_str().is_some_and(|host| host == "googlevideo.com" || host.ends_with(".googlevideo.com"))
    })
}

fn visual_codecs(codecs: &str) -> bool {
    codecs.split(',').map(str::trim).any(|codec| {
        ["avc1", "avc3", "hvc1", "hev1", "vp8", "vp9", "vp09", "av01"]
            .iter().any(|prefix| codec == *prefix || codec.strip_prefix(*prefix).is_some_and(|suffix| suffix.starts_with('.')))
    }) && codecs.split(',').map(str::trim).any(|codec| {
        ["mp4a", "opus", "vorbis", "ac-3", "ec-3"]
            .iter().any(|prefix| codec == *prefix || codec.strip_prefix(*prefix).is_some_and(|suffix| suffix.starts_with('.')))
    })
}

fn direct_visual_video(streaming: &Value) -> Option<&str> {
    streaming["formats"].as_array()?.iter().filter_map(|format| {
        let mime = format["mimeType"].as_str()?;
        let (kind, parameters) = mime.split_once(';')?;
        let codecs = parameters.split(';').find_map(|part| {
            part.trim().strip_prefix("codecs=\"")?.strip_suffix('"')
        })?;
        let height = format["height"].as_u64()?;
        let url = format["url"].as_str()?;
        if !kind.starts_with("video/") || height == 0 || !visual_codecs(codecs)
            || !visual_media_url(url) || format["audioTrack"]["audioIsDefault"] == false {
            return None;
        }
        Some(((height, format["bitrate"].as_u64().unwrap_or(0)), url))
    }).max_by_key(|(score, _)| *score).map(|(_, url)| url)
}

/// The original audio's id, such as `en-US.4`, which a manifest with dubs doesn't mark.
fn original_audio(streaming: &Value) -> Option<&str> {
    streaming["adaptiveFormats"]
        .as_array()?
        .iter()
        .map(|format| &format["audioTrack"])
        .find(|track| track["audioIsDefault"] == true)?["id"]
        .as_str()
}

fn playable(agent: &ureq::Agent, url: &str, original: Option<&str>, visual: bool) -> Option<String> {
    let master = agent
        .get(url)
        .call()
        .and_then(|mut response| response.body_mut().read_to_string())
        .inspect_err(|e| log::warn!("youtube playlist: {e}"))
        .ok()?;
    one_variant(&master, original, visual)
}

type Attributes<'a> = Vec<(&'a str, &'a str)>;

fn attributes(mut list: &str) -> Attributes<'_> {
    let mut all = Vec::new();
    while let Some((name, rest)) = list.split_once('=') {
        let (value, rest) = match rest.strip_prefix('"') {
            Some(quoted) => quoted.split_once('"').unwrap_or((quoted, "")),
            None => rest.split_once(',').unwrap_or((rest, "")),
        };
        all.push((name, value));
        list = rest.strip_prefix(',').unwrap_or(rest);
    }
    all
}

fn get<'a>(attributes: &Attributes<'a>, name: &str) -> Option<&'a str> {
    attributes.iter().find(|(n, _)| *n == name).map(|(_, v)| *v)
}

fn edl_value(value: &str) -> String {
    format!("%{}%{value}", value.len())
}

/// The largest H.264 variant of `master` with its group's audio as an EDL, each
/// audio opened only once mpv picks it by language.
fn one_variant(master: &str, original: Option<&str>, visual: bool) -> Option<String> {
    let mut audio = Vec::new();
    let mut best: Option<((u32, u64), Attributes, &str)> = None;
    let mut lines = master.lines();
    while let Some(line) = lines.next() {
        if let Some(list) = line.strip_prefix("#EXT-X-MEDIA:") {
            let media = attributes(list);
            if get(&media, "TYPE") == Some("AUDIO") {
                audio.push(media);
            }
        } else if let Some(list) = line.strip_prefix("#EXT-X-STREAM-INF:") {
            let variant = attributes(list);
            let uri = lines.next()?.trim();
            let height = get(&variant, "RESOLUTION")
                .and_then(|r| r.split_once('x')?.1.parse().ok())
                .unwrap_or(0);
            let bandwidth = get(&variant, "BANDWIDTH")
                .and_then(|b| b.parse().ok())
                .unwrap_or(0);
            let h264 = get(&variant, "CODECS").is_some_and(|c| c.starts_with("avc1"));
            let visual_ok = !visual || (height > 0 && visual_media_url(uri)
                && get(&variant, "CODECS").is_some_and(visual_codecs));
            if h264 && visual_ok
                && best
                    .as_ref()
                    .is_none_or(|(size, ..)| (height, bandwidth) > *size)
            {
                best = Some(((height, bandwidth), variant, uri));
            }
        }
    }
    let (_, variant, uri) = best?;
    let Some(group) = get(&variant, "AUDIO") else {
        return Some(uri.to_string());
    };
    if !get(&variant, "CODECS")?.contains("mp4a") {
        return None;
    }
    let mut tracks: Vec<_> = audio
        .iter()
        .filter(|media| get(media, "GROUP-ID") == Some(group)
            && get(media, "URI").is_some_and(|uri| !visual || visual_media_url(uri)))
        .collect();
    if let Some(original) = original {
        tracks.sort_by_key(|media| get(media, "YT-EXT-AUDIO-CONTENT-ID") != Some(original));
    }
    if tracks.is_empty() {
        return None;
    }
    // Otherwise each segment becomes a chapter titled with its URL.
    let mut edl = format!("edl://!no_chapters;{}", edl_value(uri));
    for media in tracks {
        edl.push_str(";!new_stream;!no_clip;!delay_open,media_type=audio,codec=aac");
        let meta: Vec<_> = [("lang", "LANGUAGE"), ("title", "NAME")]
            .into_iter()
            .filter_map(|(key, name)| Some(format!("{key}={}", edl_value(get(media, name)?))))
            .collect();
        if !meta.is_empty() {
            edl.push_str(&format!(";!track_meta,{}", meta.join(",")));
        }
        edl.push_str(&format!(";{}", edl_value(get(media, "URI")?)));
    }
    Some(edl)
}

fn player(
    agent: &ureq::Agent,
    client: &Client,
    video_id: &str,
    visitor: Option<&str>,
) -> Result<Value, String> {
    let mut fields = Map::new();
    fields.insert("clientName".into(), client.name.into());
    fields.insert("clientVersion".into(), client.version.into());
    fields.insert("hl".into(), "en".into());
    fields.insert("gl".into(), "US".into());
    if let Some(id) = visitor {
        fields.insert("visitorData".into(), id.into());
    }
    for (name, value) in client.fields {
        fields.insert((*name).into(), (*value).into());
    }
    let body = json!({
        "videoId": video_id,
        "context": { "client": fields },
        "contentCheckOk": true,
        "racyCheckOk": true,
    });
    let mut request = agent
        .post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false")
        .header("Content-Type", "application/json")
        .header("User-Agent", client.user_agent)
        .header("Origin", "https://www.youtube.com")
        .header("Referer", "https://www.youtube.com/")
        .header("X-YouTube-Client-Name", client.id)
        .header("X-YouTube-Client-Version", client.version);
    if let Some(id) = visitor {
        request = request.header("X-Goog-Visitor-Id", id);
    }
    let mut response = request.send(body.to_string()).map_err(|e| e.to_string())?;
    let text = response
        .body_mut()
        .read_to_string()
        .map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

const MUSIC_VERSION: &str = "1.20260213.01.00";

/// Anonymous music metadata and direct, provider-issued audio URLs only.
/// No account cookies, signature deciphering, or arbitrary request destinations.
pub fn music_request(operation: &str, value: &str) -> Result<Value, &'static str> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(10)))
        .build()
        .into();
    match operation {
        "home" if value.is_empty() => {
            music_metadata(&agent, "browse", json!({ "browseId": "FEmusic_home" }))
        }
        "search" if !value.trim().is_empty() && value.chars().count() <= 200 => {
            music_metadata(&agent, "search", json!({ "query": value.trim() }))
        }
        "search-by" => music_metadata(&agent, "search", music_search_body(value)?),
        "browse" if music_browse_id(value) => {
            music_metadata(&agent, "browse", json!({ "browseId": value }))
        }
        "radio" if music_video_id(value) => music_metadata(&agent, "next", music_radio_body(value)),
        "lyrics" if music_video_id(value) => music_lyrics(&agent, value),
        "audio" if music_video_id(value) => music_audio(&agent, value),
        _ => Err("Invalid YouTube Music request."),
    }
}

// Typed public search filters; the renderer never supplies arbitrary params,
// URLs or request bodies. Keep the existing anonymous WEB_REMIX context.
fn music_search_body(value: &str) -> Result<Value, &'static str> {
    let invalid = "Invalid YouTube Music search filter.";
    let (filter, query) = value.split_once('\n').ok_or(invalid)?;
    let query = query.trim();
    if query.is_empty() || query.chars().count() > 200 || query.chars().any(char::is_control) {
        return Err(invalid);
    }
    let params = match filter {
        "songs" => "EgWKAQIIAWoQEAkQBRAKEAMQBBAQEBUQEQ==",
        "videos" => "EgWKAQIQAWoQEAkQBRAKEAMQBBAQEBUQEQ==",
        "albums" => "EgWKAQIYAWoQEAkQBRAKEAMQBBAQEBUQEQ==",
        "artists" => "EgWKAQIgAWoQEAkQBRAKEAMQBBAQEBUQEQ==",
        "playlists" => "EgWKAQIoAWoQEAkQBRAKEAMQBBAQEBUQEQ==",
        _ => return Err(invalid),
    };
    Ok(json!({ "query": query, "params": params }))
}

// Same public anonymous watch-queue request as the existing WEB_REMIX
// metadata client. No account data or arbitrary playlist ID is accepted.
pub(crate) fn music_radio_body(video_id: &str) -> Value {
    json!({
        "videoId": video_id,
        "playlistId": format!("RDAMVM{video_id}"),
        "enablePersistentPlaylistPanel": true,
        "isAudioOnly": true,
        "tunerSettingValue": "AUTOMIX_SETTING_NORMAL",
        "params": "wAEB"
    })
}

pub(crate) fn music_video_id(id: &str) -> bool {
    id.len() == 11 && music_id_chars(id)
}

fn music_id_chars(id: &str) -> bool {
    id.bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

pub(crate) fn music_browse_id(id: &str) -> bool {
    id.len() <= 180
        && music_id_chars(id)
        && ["MPRE", "UC", "VL", "MPLA", "OLAK5uy_"]
            .iter()
            .any(|prefix| id.len() > prefix.len() && id.starts_with(*prefix))
}

fn music_metadata(
    agent: &ureq::Agent,
    operation: &str,
    body: Value,
) -> Result<Value, &'static str> {
    let data = music_metadata_response(agent, operation, body)?;
    if data["contents"].is_null() && data["header"].is_null() {
        return Err("YouTube Music returned no accessible results.");
    }
    Ok(json!({
        "contents": data["contents"],
        "header": data["header"],
    }))
}

// The caller selects only the fixed public browse/next/search operations.
// Pagination keeps continuation capabilities in the native process.
pub(crate) fn music_metadata_response(
    agent: &ureq::Agent,
    operation: &str,
    body: Value,
) -> Result<Value, &'static str> {
    music_metadata_response_inner(agent, operation, body, None)
}

/// Older provider release grids return a query-string continuation. Only the
/// native-owned, validated cursor is accepted, on the fixed browse endpoint.
pub(crate) fn music_grid_metadata_response(
    agent: &ureq::Agent, body: Value, token: &str,
) -> Result<Value, &'static str> {
    if token.is_empty() || token.len() > 8192 ||
        !token.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b,b'-'|b'_'|b'.'|b'~'|b'%'|b'='|b'+'|b'/')) {
        return Err("Invalid YouTube Music grid continuation.");
    }
    music_metadata_response_inner(agent, "browse", body, Some(token))
}

fn music_metadata_response_inner(
    agent: &ureq::Agent,
    operation: &str,
    mut body: Value,
    grid_token: Option<&str>,
) -> Result<Value, &'static str> {
    if !matches!(operation, "browse" | "next" | "search") {
        return Err("Invalid YouTube Music metadata operation.");
    }
    body["context"] = json!({
        "client": {
            "clientName": "WEB_REMIX",
            "clientVersion": MUSIC_VERSION,
            "hl": "en",
        }
    });
    let mut endpoint = format!("https://music.youtube.com/youtubei/v1/{operation}?prettyPrint=false");
    if let Some(token) = grid_token {
        let token = token.replace('+', "%2B");
        endpoint.push_str("&ctoken=");
        endpoint.push_str(&token);
        endpoint.push_str("&continuation=");
        endpoint.push_str(&token);
    }
    let mut response = agent
        .post(endpoint)
        .header("Content-Type", "application/json")
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .header("X-YouTube-Client-Name", "67")
        .header("X-YouTube-Client-Version", MUSIC_VERSION)
        .send(body.to_string())
        .map_err(|_| "YouTube Music did not answer.")?;
    let text = response
        .body_mut()
        .read_to_string()
        .map_err(|_| "Could not read the YouTube Music response.")?;
    if text.len() > 4 * 1024 * 1024 {
        return Err("YouTube Music returned too much data.");
    }
    serde_json::from_str(&text).map_err(|_| "Invalid YouTube Music response.")
}

// Research adapter: reuse the existing anonymous music access context. No
// alternative client identity, browser credentials, or modified source URLs.
#[cfg(any(test, all(windows, feature = "direct-music-experiment")))]
pub(crate) enum DirectResponseError {
    Compatibility,
    Refused(&'static str),
}

#[cfg(any(test, all(windows, feature = "direct-music-experiment")))]
pub(crate) fn music_direct_visitor(agent: &ureq::Agent) -> Result<String, DirectResponseError> {
    let value = music_direct_request(agent, "visitor_id", json!({}), None)?;
    if value.get("error").is_some() {
        return Err(DirectResponseError::Refused("YouTube refused anonymous session initialization."));
    }
    value["responseContext"]["visitorData"].as_str()
        .filter(|id| !id.is_empty() && id.len() <= 2048 && id.bytes().all(|b| b.is_ascii_graphic()))
        .map(str::to_owned)
        .ok_or(DirectResponseError::Refused("YouTube did not issue an anonymous visitor session."))
}

#[cfg(any(test, all(windows, feature = "direct-music-experiment")))]
pub(crate) fn music_direct_response(agent: &ureq::Agent, video_id: &str, visitor: &str)
    -> Result<Value, DirectResponseError>
{
    if !music_video_id(video_id) {
        return Err(DirectResponseError::Refused("Invalid YouTube Music track."));
    }
    music_direct_request(agent, "player", json!({"videoId":video_id}), Some(visitor))
}

#[cfg(any(test, all(windows, feature = "direct-music-experiment")))]
fn music_direct_request(agent: &ureq::Agent, operation: &str, mut body: Value, visitor: Option<&str>)
    -> Result<Value, DirectResponseError>
{
    use std::io::Read;
    body["context"] = json!({"client": {
        "clientName": "WEB_REMIX", "clientVersion": MUSIC_VERSION, "hl": "en"
    }});
    let mut request = agent
        .post(format!("https://music.youtube.com/youtubei/v1/{operation}?prettyPrint=false"))
        .header("Content-Type", "application/json")
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .header("X-YouTube-Client-Name", "67")
        .header("X-YouTube-Client-Version", MUSIC_VERSION);
    if let Some(id) = visitor {
        body["context"]["client"]["visitorData"] = json!(id);
        request = request.header("X-Goog-Visitor-Id", id);
    }
    let mut response = request.send(body.to_string()).map_err(|_| DirectResponseError::Compatibility)?;
    match response.status().as_u16() {
        200 => {}
        401 | 403 => return Err(DirectResponseError::Refused("YouTube requires authorization.")),
        429 => return Err(DirectResponseError::Refused("YouTube is rate limiting playback.")),
        408 | 500..=599 => return Err(DirectResponseError::Compatibility),
        _ => return Err(DirectResponseError::Refused("YouTube rejected the playback request.")),
    }
    let mut bytes = Vec::new();
    const LIMIT: u64 = 2 * 1024 * 1024;
    response.body_mut().as_reader().take(LIMIT + 1).read_to_end(&mut bytes)
        .map_err(|_| DirectResponseError::Compatibility)?;
    if bytes.len() as u64 > LIMIT { return Err(DirectResponseError::Compatibility); }
    serde_json::from_slice(&bytes).map_err(|_| DirectResponseError::Compatibility)
}


// Use the existing anonymous WEB_REMIX metadata context. It exposes plain
// lyrics, not verified timestamps. Never try mobile-client substitution,
// private accounts, alternate recording searches, or renderer-issued browse IDs.
fn lyric_browse_id<'a>(data: &'a Value, video_id: &str) -> Option<&'a str> {
    let current = &data["currentVideoEndpoint"]["watchEndpoint"]["videoId"];
    if current.as_str().is_some_and(|id| id != video_id) { return None; }
    let tabs = data["contents"]["singleColumnMusicWatchNextResultsRenderer"]["tabbedRenderer"]
        ["watchNextTabbedResultsRenderer"]["tabs"].as_array()?;
    let matching: Vec<_> = tabs.iter().map(|tab| &tab["tabRenderer"]).filter(|tab| {
        tab["endpoint"]["browseEndpoint"]["browseEndpointContextSupportedConfigs"]
            ["browseEndpointContextMusicConfig"]["pageType"] == "MUSIC_PAGE_TYPE_TRACK_LYRICS"
    }).collect();
    if matching.len() != 1 || matching[0]["unselectable"] == true { return None; }
    let id = matching[0]["endpoint"]["browseEndpoint"]["browseId"].as_str()?;
    if id.starts_with("MPLYt") && id.len() > 5 && id.len() <= 180 && music_id_chars(id) { Some(id) }
    else { None }
}

fn lyric_runs(value: &Value, limit: usize) -> Option<String> {
    let mut result = String::new();
    for run in value["runs"].as_array()? {
        let part = run["text"].as_str()?;
        if result.len() + part.len() > limit { return None; }
        result.push_str(part);
    }
    let result = result.trim();
    if result.is_empty() { None } else { Some(result.to_owned()) }
}

fn lyric_payload(data: &Value, video_id: &str) -> Option<Value> {
    let content = &data["contents"];
    let mut sections = Vec::new();
    if let Some(items) = content["sectionListRenderer"]["contents"].as_array() {
        sections.extend(items);
    }
    if let Some(tabs) = content["singleColumnBrowseResultsRenderer"]["tabs"].as_array() {
        for tab in tabs {
            if let Some(items) = tab["tabRenderer"]["content"]["sectionListRenderer"]["contents"].as_array() {
                sections.extend(items);
            }
        }
    }
    let shelves: Vec<_> = sections.into_iter().filter_map(|row| row.get("musicDescriptionShelfRenderer")).collect();
    if shelves.len() != 1 { return None; }
    let shelf = shelves[0];
    let text = lyric_runs(&shelf["description"], 25_000)?;
    let plain: Vec<_> = text.lines().map(str::trim).filter(|line| !line.is_empty()).take(250).collect();
    if plain.is_empty() { return None; }
    let attribution = lyric_runs(&shelf["footer"], 512);
    Some(json!({"videoId":video_id,"plain":plain,"attribution":attribution}))
}

fn music_lyrics(agent: &ureq::Agent, video_id: &str) -> Result<Value, &'static str> {
    let data = music_metadata_response(agent, "next", json!({"videoId":video_id}))?;
    let Some(browse_id) = lyric_browse_id(&data, video_id) else {
        return Ok(json!({"videoId":video_id,"plain":[]}));
    };
    let page = music_metadata_response(agent, "browse", json!({"browseId":browse_id}))?;
    Ok(lyric_payload(&page, video_id).unwrap_or_else(|| json!({"videoId":video_id,"plain":[]})))
}

fn direct_music_audio(streaming: &Value) -> Option<Value> {
    streaming["adaptiveFormats"]
        .as_array()?
        .iter()
        .filter_map(|format| {
            let mime = format["mimeType"].as_str()?;
            if !mime.starts_with("audio/mp4") && !mime.starts_with("audio/webm") {
                return None;
            }
            if format["audioTrack"]["audioIsDefault"] == false {
                return None;
            }
            let url = url::Url::parse(format["url"].as_str()?).ok()?;
            let host = url.host_str()?;
            if url.scheme() != "https"
                || !url.username().is_empty()
                || url.password().is_some()
                || url.port_or_known_default() != Some(443)
                || !(host == "googlevideo.com" || host.ends_with(".googlevideo.com"))
            {
                return None;
            }
            let bitrate = format["bitrate"].as_u64().unwrap_or(0);
            Some((
                bitrate,
                json!({
                    "url": url.as_str(),
                    "format": mime.split(';').next(),
                    "quality": format!("{} kbps", bitrate / 1000),
                }),
            ))
        })
        .max_by_key(|(bitrate, _)| *bitrate)
        .map(|(_, stream)| stream)
}

fn music_audio(agent: &ureq::Agent, video_id: &str) -> Result<Value, &'static str> {
    // Reuse the existing desktop resolver's direct-format client; do not
    // change the video resolver or try to unlock restricted content.
    let client = CLIENTS
        .iter()
        .find(|client| !client.hls)
        .ok_or("YouTube audio is unavailable.")?;
    let answer = player(agent, client, video_id, None)
        .map_err(|_| "YouTube audio could not be resolved.")?;
    music_playability(&answer["playabilityStatus"])?;
    direct_music_audio(&answer["streamingData"])
        .ok_or("YouTube did not supply a directly playable audio stream.")
}

// Fixed messages only: the upstream reason may include account-specific data.
fn music_playability(status: &Value) -> Result<(), &'static str> {
    match status["status"].as_str() {
        Some("OK") => Ok(()),
        Some("LOGIN_REQUIRED") => {
            let reason = status["reason"].as_str().unwrap_or("").to_ascii_lowercase();
            if reason.contains("bot") {
                Err("YouTube requires bot verification on this network (LOGIN_REQUIRED).")
            } else {
                Err("YouTube requires sign-in for this track (LOGIN_REQUIRED).")
            }
        }
        Some("AGE_CHECK_REQUIRED" | "CONTENT_CHECK_REQUIRED") => {
            Err("YouTube requires content or age verification.")
        }
        Some("UNPLAYABLE") => Err("YouTube reports this track is unavailable (UNPLAYABLE)."),
        Some("ERROR") => Err("YouTube reports a playback error (ERROR)."),
        Some("LIVE_STREAM_OFFLINE") => Err("YouTube reports that this live stream is offline."),
        _ => Err("YouTube returned an unsupported playback status."),
    }
}

#[cfg(test)]
mod music_tests {
    use super::*;

    #[test]
    fn classifies_playability_without_leaking_provider_reasons() {
        assert_eq!(music_playability(&json!({"status": "OK"})), Ok(()));
        assert_eq!(
            music_playability(&json!({
                "status": "LOGIN_REQUIRED",
                "reason": "Sign in to confirm you're not a bot"
            })),
            Err("YouTube requires bot verification on this network (LOGIN_REQUIRED).")
        );
        assert_eq!(
            music_playability(
                &json!({"status": "LOGIN_REQUIRED", "reason": "private account data"})
            ),
            Err("YouTube requires sign-in for this track (LOGIN_REQUIRED).")
        );
        assert!(music_playability(&json!({"status": "UNPLAYABLE"})).is_err());
        assert!(music_playability(&Value::Null).is_err());
    }

    #[test]
    fn music_search_filters_are_closed_and_never_accept_external_parameters() {
        let filters = [
            ("songs", "EgWKAQIIAWoQEAkQBRAKEAMQBBAQEBUQEQ=="),
            ("videos", "EgWKAQIQAWoQEAkQBRAKEAMQBBAQEBUQEQ=="),
            ("albums", "EgWKAQIYAWoQEAkQBRAKEAMQBBAQEBUQEQ=="),
            ("artists", "EgWKAQIgAWoQEAkQBRAKEAMQBBAQEBUQEQ=="),
            ("playlists", "EgWKAQIoAWoQEAkQBRAKEAMQBBAQEBUQEQ=="),
        ];
        for (filter, params) in filters {
            assert_eq!(music_search_body(&format!("{filter}\n  演奏  ")).unwrap(),
                json!({"query":"演奏","params":params}));
        }
        for bad in ["songs", "all\nquery", "https://example.test\nquery", "songs\n", "songs\nq\nextra",
            "songs\nq\u{0000}", "arbitrary-params\nquery"] {
            assert!(music_search_body(bad).is_err());
            assert!(music_request("search-by", bad).is_err());
        }
        assert!(music_search_body(&format!("songs\n{}", "x".repeat(201))).is_err());
    }

    #[test]
    fn music_radio_uses_only_the_exact_video_seed() {
        let id = "abcdefghijk";
        assert!(music_video_id(id));
        let body = music_radio_body(id);
        assert_eq!(body["videoId"], id);
        assert_eq!(body["playlistId"], "RDAMVMabcdefghijk");
        assert_eq!(body["isAudioOnly"], true);
        assert_eq!(body["params"], "wAEB");
        for bad in ["https://example.invalid", "abc", "abcdefghij/", "RDAMVMabcdefghijk"] {
            assert!(!music_video_id(bad));
            assert_eq!(music_request("radio", bad), Err("Invalid YouTube Music request."));
        }
    }

    #[test]
    fn lyrics_follow_only_the_exact_selectable_typed_tab() {
        let video = "abcdefghijk";
        let tab = json!({"tabRenderer":{"endpoint":{"browseEndpoint":{
            "browseId":"MPLYtExact",
            "browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_TRACK_LYRICS"}}
        }}}});
        let mut data = json!({"currentVideoEndpoint":{"watchEndpoint":{"videoId":video}},
            "contents":{"singleColumnMusicWatchNextResultsRenderer":{"tabbedRenderer":{"watchNextTabbedResultsRenderer":{"tabs":[tab.clone()]}}}}});
        assert_eq!(lyric_browse_id(&data, video), Some("MPLYtExact"));
        assert_eq!(lyric_browse_id(&data, "abcdefghijl"), None);
        let tabs = &mut data["contents"]["singleColumnMusicWatchNextResultsRenderer"]["tabbedRenderer"]["watchNextTabbedResultsRenderer"]["tabs"];
        tabs[0]["tabRenderer"]["unselectable"] = true.into();
        assert_eq!(lyric_browse_id(&data, video), None);
        let tabs = &mut data["contents"]["singleColumnMusicWatchNextResultsRenderer"]["tabbedRenderer"]["watchNextTabbedResultsRenderer"]["tabs"];
        *tabs = json!([tab.clone(), tab]);
        assert_eq!(lyric_browse_id(&data, video), None);
    }
    #[test]
    fn lyrics_return_plain_lines_and_attribution_without_inventing_timing() {
        let row = json!({"musicDescriptionShelfRenderer":{"description":{"runs":[{"text":"Original first line\nSecond original line"}]},
            "footer":{"runs":[{"text":"Original source credit"}]}}});
        let data = json!({"contents":{"sectionListRenderer":{"contents":[row.clone()]}}});
        let plain = lyric_payload(&data, "abcdefghijk").unwrap();
        assert_eq!(plain, json!({"videoId":"abcdefghijk","plain":["Original first line","Second original line"],"attribution":"Original source credit"}));
        assert!(lyric_payload(&json!({"contents":{"sectionListRenderer":{"contents":[row.clone(),row]}}}), "abcdefghijk").is_none());
    }

    #[test]
    fn restricts_music_targets() {
        assert!(music_video_id("abcDEF_1234"));
        assert!(!music_video_id("https://example.test"));
        assert!(music_browse_id("MPREtest"));
        assert!(!music_browse_id("FEmusic_library"));
        assert!(!music_browse_id("VL../secret"));
    }

    #[test]
    fn picks_only_direct_audio_on_youtube_media_hosts() {
        let data = json!({
            "adaptiveFormats": [
                {"mimeType": "video/mp4", "bitrate": 900000, "url": "https://a.googlevideo.com/v"},
                {"mimeType": "audio/mp4", "bitrate": 128000, "url": "https://a.googlevideo.com/a"},
                {"mimeType": "audio/webm", "bitrate": 160000, "url": "https://b.googlevideo.com/b"},
                {"mimeType": "audio/webm", "bitrate": 500000, "url": "https://googlevideo.com.evil.test/c"},
                {"mimeType": "audio/mp4", "bitrate": 600000, "signatureCipher": "not-a-direct-url"},
                {"mimeType": "audio/mp4", "bitrate": 800000, "url": "https://a.googlevideo.com/d", "audioTrack": {"audioIsDefault": false}}
            ]
        });
        let result = direct_music_audio(&data).unwrap();
        assert_eq!(result["url"], "https://b.googlevideo.com/b");
        assert_eq!(result["quality"], "160 kbps");
        assert!(direct_music_audio(&json!({"adaptiveFormats": []})).is_none());
    }
}

#[cfg(test)]
mod visual_story_tests {
    use super::*;

    #[test]
    fn visual_story_metadata_rechecks_identity_duration_and_live_state() {
        let id = "abcdefghijk";
        let make = |duration: &str| json!({"videoDetails":{"videoId":id,"lengthSeconds":duration},"playabilityStatus":{"status":"OK"}});
        for duration in ["3600", "7200", "49926", "50400"] { assert!(visual_story_metadata(&make(duration),id)); }
        for duration in ["3599","50401","0","-1","1.5","999999999999999999999999",""] {
            assert!(!visual_story_metadata(&make(duration),id));
        }
        assert!(!visual_story_metadata(&make("7200"),"abcdefghijl"));
        assert!(!visual_story_metadata(&Value::Null,id));
        let mut wrong = make("7200");
        wrong["videoDetails"]["lengthSeconds"] = json!(7200);
        assert!(!visual_story_metadata(&wrong,id));
        for key in ["isLive","isLiveContent","isUpcoming"] {
            let mut live = make("7200");
            live["videoDetails"][key] = json!(true);
            assert!(!visual_story_metadata(&live,id));
            live["videoDetails"][key] = json!("false");
            assert!(!visual_story_metadata(&live,id));
        }
        let mut live = make("7200");
        live["playabilityStatus"]["liveStreamability"] = json!({});
        assert!(!visual_story_metadata(&live,id));
        let flag = AtomicBool::new(true);
        // Already-cancelled work must return without a network request.
        assert!(resolve_visual_story(id,&flag).is_none());
    }
    #[test]
    fn stories_require_muxed_picture_and_audio_on_a_provider_media_host() {
        let good = json!({"mimeType":"video/mp4; codecs=\"avc1.64001f, mp4a.40.2\"","height":720,"bitrate":2000000,"url":"https://a.googlevideo.com/combined"});
        let audio = json!({"mimeType":"audio/mp4; codecs=\"mp4a.40.2\"","height":2160,"bitrate":9999999,"url":"https://a.googlevideo.com/audio"});
        let silent = json!({"mimeType":"video/mp4; codecs=\"avc1.640033\"","height":2160,"url":"https://a.googlevideo.com/silent"});
        let mut external = good.clone();
        external["url"] = json!("https://googlevideo.com.evil.invalid/media");
        let mut dub = good.clone();
        dub["audioTrack"] = json!({"audioIsDefault":false});
        assert!(direct_visual_video(&json!({"formats":[audio.clone(),silent.clone(),external.clone(),dub.clone()]})).is_none());
        assert_eq!(direct_visual_video(&json!({"formats":[audio,silent,external,dub,good]})), Some("https://a.googlevideo.com/combined"));
        assert!(!visual_codecs("avc1.640033"));
        assert!(!visual_codecs("mp4a.40.2"));
        assert!(!visual_codecs("avc1fake,mp4afake"));
    }
    #[test]
    fn story_hls_refuses_audio_only_silent_and_untrusted_audio_groups() {
        let audio = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=100000,CODECS=\"mp4a.40.2\"\nhttps://a.googlevideo.com/audio\n";
        let silent = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1920x1080,CODECS=\"avc1.640033\"\nhttps://a.googlevideo.com/video\n";
        let combined = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1920x1080,CODECS=\"avc1.640033,mp4a.40.2\"\nhttps://a.googlevideo.com/video\n";
        assert!(one_variant(audio,None,true).is_none());
        assert!(one_variant(silent,None,true).is_none());
        assert_eq!(one_variant(combined,None,true).as_deref(),Some("https://a.googlevideo.com/video"));
        let split = "#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"aud\",NAME=\"Original\",URI=\"https://a.googlevideo.com/audio\"\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1920x1080,CODECS=\"avc1.640033,mp4a.40.2\",AUDIO=\"aud\"\nhttps://a.googlevideo.com/video\n";
        let actual = one_variant(split,None,true).unwrap();
        assert!(actual.starts_with("edl://") && actual.contains("https://a.googlevideo.com/video") && actual.contains("https://a.googlevideo.com/audio"));
        assert!(one_variant(&split.replace("a.googlevideo.com/audio","evil.invalid/audio"),None,true).is_none());
    }
}
