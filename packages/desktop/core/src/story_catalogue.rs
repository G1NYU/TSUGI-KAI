//! Bounded, anonymous YouTube discovery for Reader stories and Watch AMVs.
//! Fixed themes, literal YouTube search queries, and exact single-video IDs; no arbitrary URLs or extractor flags.
use serde_json::{Value, json};
use std::{collections::HashSet, path::Path, process::Command};

const MAX_ROWS: usize = 100;
const MAX_PAGES: usize = 6;
const AMV_LIMIT: usize = 12;
const MAX_BYTES: usize = 2 * 1024 * 1024;
const MAX_STORY_SECONDS: u64 = 14 * 3600;
const REFERENCE_VIDEO_IDS: &str = include_str!("story_reference_ids.txt");

fn reference_video(id: &str) -> bool {
    REFERENCE_VIDEO_IDS.lines().any(|reference| reference == id)
}

/// Positive title evidence of narrative/visual-fiction tropes. This is a
/// discovery heuristic, not an AI-authorship or frame-analysis classifier.
/// The actual resolver separately requires picture and audio.
fn story_title_matches(id: &str, title: &str) -> bool {
    if reference_video(id) { return true; }
    let title = title.to_lowercase();
    let unrelated = ["how to make", "how to create", "how to generate",
        "ai video generator", "ai animation tutorial", "ai story tutorial",
        "prompt engineering", "relaxing music", "sleep music", "ambient music",
        "audiobook tutorial", "audiobook production", "full course"];
    if unrelated.iter().any(|term| title.contains(*term)) { return false; }
    let signals = ["manhwa", "manhua", "manga recap", "anime recap", "novel recap",
        "webnovel", "web novel", "reincarnat", "transmigrat", "isekai", "reborn",
        "kingdom build", "empire build", "built an empire", "stone age", "prehistoric",
        "apocalypse", "survival game", "cultivation", "leveling", "levelling", "litrpg",
        "lit rpg", "system awak", "cheat system", "motion comic", "animated story",
        "illustrated story", "ai story", "ai-generated story", "ai anime", "ai animation",
        "fantasy story", "full story", "story compilation", "story recap",
        "entire story", "dungeon", "regression", "regressor", "murim", "necromancer",
        "cultivator", "level up", "level-up", "another world", "in another world",
        "rebirth", "reborn as", "transmigration", "magic academy", "fantasy adventure"];
    signals.iter().any(|term| title.contains(*term))
}

#[derive(Clone, Copy)]
enum StoryRequest<'a> { Theme(&'static str), Search(&'a str), Import(&'a str), Amv(&'a str, &'static str) }

fn video_id(id: &str) -> bool {
    id.len() == 11 && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

/// Page requests are internal bounded selectors, never raw extractor flags or URLs.
fn request_page(value: &str) -> Result<(&str, usize), &'static str> {
    let Some(rest) = value.strip_prefix("page:") else { return Ok((value, 1)); };
    let (page, base) = rest.split_once(':').ok_or("Invalid story page.")?;
    let page = match page { "2" => 2, "3" => 3, "4" => 4, "5" => 5, "6" => 6, _ => return Err("Invalid story page.") };
    if page > MAX_PAGES || base.starts_with("page:") || base.starts_with("import:") {
        return Err("Invalid story page.");
    }
    Ok((base, page))
}

fn theme_queries(category: &str) -> Option<[&'static str; 3]> {
    Some(match category {
        "all-stories" => ["long form manhwa recap full story", "AI illustrated fantasy adventure full story", "manhua cultivation isekai story compilation"],
        "reincarnation" => ["reincarnation manhwa recap full story", "reborn isekai full story compilation", "transmigrated into another world manhua recap"],
        "kingdom-building" => ["kingdom building manhwa recap", "empire building fantasy full story", "lord territory kingdom development manhua recap"],
        "stone-age" => ["stone age survival illustrated story", "prehistoric civilization building fantasy story", "primitive world reincarnation full story"],
        "apocalypse" => ["apocalypse survival manhwa recap", "zombie apocalypse full story compilation", "post apocalyptic system survival manhua recap"],
        "system-progression" => ["system leveling manhwa full story", "cultivation murim manhua recap", "regressor litrpg progression fantasy full story"],
        "visual-stories" => ["animated illustrated fantasy full story", "long manhwa manhua recap compilation", "AI anime motion comic full story"],
        _ => return None,
    })
}

fn parse_request(value: &str) -> Result<StoryRequest<'_>, &'static str> {
    let (value, page) = request_page(value)?;
    if let Some(raw) = value.strip_prefix("amv-search:") {
        let (kind, anime) = raw.split_once(':').ok_or("Invalid AMV search.")?;
        let suffix = match kind { "amv" => "AMV", "edit" => "edit", _ => return Err("Invalid AMV search.") };
        let anime = anime.trim();
        if page != 1 || anime.encode_utf16().count() > 100 || !anime.chars().any(char::is_alphanumeric)
            || anime.chars().any(char::is_control) || anime.contains('|') {
            return Err("Invalid AMV search.");
        }
        return Ok(StoryRequest::Amv(anime, suffix));
    }
    if let Some(query) = value.strip_prefix("search:") {
        let query = query.trim();
        if query.is_empty() || query.encode_utf16().count() > 240 || query.chars().any(char::is_control) {
            return Err("Invalid story search.");
        }
        return Ok(StoryRequest::Search(query));
    }
    if let Some(id) = value.strip_prefix("import:") {
        return if video_id(id) { Ok(StoryRequest::Import(id)) } else { Err("Invalid YouTube video ID.") };
    }
    let themes = theme_queries(value).ok_or("Unknown story category.")?;
    Ok(StoryRequest::Theme(themes[(page - 1) % themes.len()]))
}

pub(crate) fn search_target(value: &str) -> Result<String, &'static str> {
    let (_, page) = request_page(value)?;
    Ok(match parse_request(value)? {
        // Three different query variants, then a deeper 100-result window
        // of each variant. Literal user search always keeps the same query.
        StoryRequest::Theme(query) => format!("ytsearch{}:{query}", ((page - 1) / 3 + 1) * MAX_ROWS),
        StoryRequest::Search(query) => format!("ytsearch{}:{query}", page * MAX_ROWS),
        StoryRequest::Import(id) => format!("https://www.youtube.com/watch?v={id}"),
        StoryRequest::Amv(anime, suffix) => format!("ytsearch{AMV_LIMIT}:{anime} {suffix}"),
    })
}

pub(crate) fn search_command(resolver: &Path, directory: &Path, target: &str) -> Command {
    let mut command = Command::new(resolver);
    command.current_dir(directory).args([
        "--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-cookies",
        "--no-cookies-from-browser", "--no-js-runtimes", "--socket-timeout", "8",
        "--retries", "0", "--extractor-retries", "0", "--encoding", "utf-8",
        "--use-extractors", "youtube:search,youtube", "--skip-download", "--quiet",
    ]);
    if target.starts_with("https://www.youtube.com/watch?v=") {
        // Resolve only the canonical single-video metadata. No downloads or playlists.
        command.args(["--no-playlist", "--ignore-no-formats-error", "--print",
            "%(.{id,title,channel,channel_id,uploader,upload_date,chapters,duration,extractor_key,live_status,is_live,availability})j"]);
    } else {
        // search_target constructs the bounded prefix. yt-dlp consumes the
        // preceding ranked entries but emits only this window, keeping the
        // original subprocess byte/row/time limits intact.
        let end = target.strip_prefix("ytsearch").and_then(|v| v.split_once(':'))
            .and_then(|(n, _)| n.parse::<usize>().ok())
            .filter(|n| *n == AMV_LIMIT || (*n >= MAX_ROWS && *n <= MAX_ROWS * MAX_PAGES && *n % MAX_ROWS == 0))
            .unwrap_or(MAX_ROWS);
        let range = format!("{}:{}", end.saturating_sub(MAX_ROWS) + 1, end);
        command.args(["--flat-playlist", "--lazy-playlist", "--playlist-items", &range, "--dump-json"]);
    }
    command.args(["--", target]);
    command
}

fn label(value: &Value, limit: usize) -> Option<&str> {
    let value = value.as_str()?.trim();
    (!value.is_empty() && value.encode_utf16().count() <= limit &&
        !value.chars().any(char::is_control)).then_some(value)
}

fn story_channel(value: &str) -> bool {
    value.len() == 24 && value.starts_with("UC")
        && value.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

fn add_story_identity(row: &mut Value, item: &Value) {
    if let Some(channel) = item["channel_id"].as_str().filter(|v| story_channel(v)) {
        row["channelId"] = json!(channel);
    }
    if let Some(date) = item["upload_date"].as_str().filter(|v| v.len() == 8 && v.bytes().all(|b| b.is_ascii_digit())) {
        row["published"] = json!(date);
    }
}

fn add_story_chapters(row: &mut Value, item: &Value, duration: u64) {
    let Some(list) = item["chapters"].as_array().filter(|rows| (2..=100).contains(&rows.len())) else { return; };
    let mut chapters = Vec::new();
    let mut previous = None;
    for chapter in list {
        let Some(title) = label(&chapter["title"], 120) else { continue; };
        let Some(seconds) = chapter["start_time"].as_f64()
            .filter(|s| s.is_finite() && *s >= 0.0 && *s < duration as f64) else { continue; };
        let ms = (seconds * 1000.0).floor() as u64;
        if previous.is_some_and(|p| p >= ms) { continue; }
        previous = Some(ms);
        chapters.push(json!({"title":title,"startMs":ms}));
    }
    if chapters.len() >= 2 { row["chapters"] = json!(chapters); }
}

// Search ranking is not format or series evidence. Keep this independent of
// the Stories classifier and of uploader/channel names (which commonly say AMV
// even when a particular upload isn't one).
fn amv_words(text: &str) -> Vec<String> {
    let normalized: String = text.chars().map(|ch| match ch {
        '\u{ff01}'..='\u{ff5e}' => char::from_u32(u32::from(ch) - 0xfee0).unwrap_or(ch),
        '\u{2019}' => '\'',
        _ => ch,
    }).flat_map(char::to_lowercase).collect();
    normalized.split(|ch: char| !ch.is_alphanumeric()).filter(|part| !part.is_empty())
        .map(str::to_owned).collect()
}

fn amv_phrase(words: &[String], phrase: &[&str]) -> bool {
    words.windows(phrase.len()).any(|window| window.iter().zip(phrase).all(|(a, b)| a == b))
}

fn amv_explicit(words: &[String]) -> bool {
    words.iter().any(|word| matches!(word.as_str(), "amv" | "amvs" | "animeedit" | "animeedits"))
        || [&["anime", "music", "video"][..], &["anime", "edit"], &["anime", "edits"],
            &["anime", "fan", "edit"], &["anime", "fanedit"]]
            .iter().any(|phrase| amv_phrase(words, phrase))
}

fn amv_series_at(words: &[String], series: &[String]) -> bool {
    words.starts_with(series) || (series.len() > 1 && words.first().is_some_and(|word| *word == series.concat()))
}

fn amv_series_in(words: &[String], series: &[String]) -> bool {
    words.iter().enumerate().any(|(i, _)| amv_series_at(&words[i..], series))
}

fn amv_series_credit(snippet: &str, series: &[String]) -> Option<bool> {
    let lowercase = snippet.to_lowercase();
    let mut has_credit = false;
    for label in ["anime", "series"] {
        for (i, _) in lowercase.match_indices(label) {
            if lowercase[..i].chars().next_back().is_some_and(char::is_alphanumeric) {
                continue;
            }
            let rest = lowercase[i + label.len()..].trim_start();
            let Some(separator) = rest.chars().next() else { continue; };
            if !matches!(separator, ':' | '：' | '-' | '–' | '—') {
                continue;
            }
            let credit = rest[separator.len_utf8()..].split(['|', '/', ';', '\n', ',', '•'])
                .next().unwrap_or_default();
            let words = amv_words(credit);
            has_credit |= !words.is_empty();
            // The query may be a base name within a longer official title
            // ("Frieren" in "Sousou no Frieren"). Stop at separate credit fields.
            for i in 0..words.len().min(4) {
                if matches!(words[i].as_str(), "song" | "music" | "artist" | "also" | "with" | "from") {
                    break;
                }
                if amv_series_at(&words[i..], series) { return Some(true); }
            }
        }
    }
    has_credit.then_some(false)
}

fn amv_title_matches(title: &str, description: Option<&str>, series: &[String]) -> bool {
    let words = amv_words(title);
    let unrelated = [
        &["review"][..], &["reviews"], &["reaction"], &["reactions"], &["reacts"], &["tutorial"],
        &["tutorials"], &["recap"], &["recaps"], &["explained"], &["breakdown"], &["commentary"],
        &["gameplay"], &["cosplay"], &["mmv"], &["gmv"], &["ranking"], &["tier", "list"],
        &["how", "to"], &["editing", "guide"], &["editing", "tips"], &["why", "you", "should"],
        &["watch", "along"], &["first", "time", "watching"], &["real", "reason"],
        &["full", "episode"], &["episode", "in", "full"], &["full", "scene"], &["raw", "clip"],
        &["english", "dub"], &["english", "sub"], &["official", "trailer"], &["official", "opening"],
        &["best", "moments"], &["funny", "moments"], &["radio", "edit"], &["audio", "edit"],
        &["lyric", "video"], &["manga", "edit"], &["manhwa", "edit"], &["live", "action", "edit"],
        &["photo", "edit"], &["photo", "editing"], &["image", "edit"], &["fan", "art"],
        &["logo", "edit"], &["profile", "edit"], &["fanfiction"], &["edit", "preset"],
    ];
    if words.is_empty() || unrelated.iter().any(|phrase| amv_phrase(&words, phrase)) {
        return false;
    }

    // Only the bounded public search snippet is inspected; nothing is returned
    // to the UI except the original safe display fields. Require explicit
    // series credit in description; do not accept incidental title mentions.
    let snippet = description.map(|text| text.chars().take(1500).collect::<String>());
    let credit = snippet.as_deref().and_then(|text| amv_series_credit(text, series));
    // If the uploader explicitly credits another anime, the target could be
    // the song title or a passing reference rather than the depicted series.
    if credit == Some(false) { return false; }
    let series_credit = credit == Some(true);
    let description = snippet.as_deref().map(amv_words).unwrap_or_default();
    let contextual_format = amv_explicit(&description)
        && (series_credit || amv_series_in(&description, series));

    let series_in_title = amv_series_in(&words, series);
    if amv_explicit(&words) && (series_in_title || series_credit) {
        return true;
    }

    // A standalone Edit/Edits label has no meaning unless attached to the
    // requested series in the title or backed by explicit series/format credit.
    // Generic edits compilations need an explicit AMV/anime-edit title instead.
    if words.iter().any(|word| matches!(word.as_str(), "compilation" | "compilations")) {
        return false;
    }
    for (i, word) in words.iter().enumerate() {
        if !matches!(word.as_str(), "edit" | "edits" | "fanedit" | "fanedits") {
            continue;
        }
        let end = words[..i].iter().rposition(|word| {
            !matches!(word.as_str(), "4k" | "8k" | "hd" | "uhd" | "60fps" | "anime" | "fan")
        }).map_or(0, |index| index + 1);
        let adjacent = words[..end].ends_with(series) || (i == 0 && amv_series_at(&words[1..], series));
        if adjacent || (series_in_title && contextual_format) || series_credit {
            return true;
        }
    }
    false
}

fn parse_amv_rows(bytes: &[u8], anime: &str) -> Result<Value, &'static str> {
    if bytes.len() > MAX_BYTES { return Err("AMV search response exceeded its size limit."); }
    let series = amv_words(anime);
    if series.is_empty() { return Err("Invalid AMV search."); }
    let mut ids = HashSet::new();
    let mut rows = Vec::new();
    for (index, line) in bytes.split(|&b| b == b'\n').filter(|line| !line.iter().all(u8::is_ascii_whitespace)).enumerate() {
        if index >= AMV_LIMIT || line.len() > 128 * 1024 { return Err("AMV search response exceeded its row limit."); }
        let item: Value = serde_json::from_slice(line).map_err(|_| "Invalid AMV search response.")?;
        if !item.is_object() { return Err("Invalid AMV search response."); }
        if item["ie_key"].as_str() != Some("Youtube") || item["is_live"] == true
            || matches!(item["live_status"].as_str(), Some("is_live" | "is_upcoming" | "post_live"))
            || matches!(item["availability"].as_str(), Some("private" | "needs_auth" | "premium_only" | "subscriber_only"))
            || item["age_limit"].as_u64().is_some_and(|age| age >= 18)
            || item["duration"].as_f64().is_some_and(|duration| !(10.0..=1200.0).contains(&duration)) { continue; }
        let Some(id) = item["id"].as_str().filter(|id| video_id(id)) else { continue; };
        let Some(title) = label(&item["title"], 180) else { continue; };
        if !amv_title_matches(title, item["description"].as_str(), &series) { continue; }
        let Some(creator) = label(&item["channel"], 120).or_else(|| label(&item["uploader"], 120)) else { continue; };
        if ids.insert(id.to_owned()) {
            rows.push(json!({"id":id,"title":title,"creator":creator,"anime":anime}));
        }
    }
    Ok(Value::Array(rows))
}

fn parse_rows(bytes: &[u8], request: &str) -> Result<Value, &'static str> {
    let request = parse_request(request)?;
    let is_theme = matches!(request, StoryRequest::Theme(_));
    let max_rows = if matches!(request, StoryRequest::Import(_)) { 1 } else { MAX_ROWS };
    if bytes.len() > MAX_BYTES { return Err("Story catalogue exceeded its size limit."); }
    let mut rows = Vec::new();
    let mut ids = HashSet::new();
    let mut count = 0;
    for line in bytes.split(|&b| b == b'\n').filter(|line| !line.iter().all(u8::is_ascii_whitespace)) {
        count += 1;
        if count > max_rows || line.len() > 256 * 1024 { return Err("Story catalogue exceeded its row limit."); }
        let item: Value = serde_json::from_slice(line).map_err(|_| "Invalid story catalogue response.")?;
        if !item.is_object() { return Err("Invalid story catalogue response."); }
        if item["is_live"] == true || matches!(item["live_status"].as_str(), Some("is_live" | "is_upcoming" | "post_live")) { continue; }
        let Some(id) = item["id"].as_str().filter(|id| video_id(id)) else { continue; };
        // Flat search entries use ie_key; resolved video metadata uses extractor_key.
        match request {
            StoryRequest::Import(expected) => {
                if id != expected || item["extractor_key"].as_str() != Some("Youtube") {
                    return Err("YouTube returned a different video.");
                }
            }
            _ => { if item["ie_key"].as_str() != Some("Youtube") { continue; } }
        }
        if matches!(item["availability"].as_str(), Some("private" | "needs_auth" | "premium_only" | "subscriber_only")) { continue; }
        let Some(title) = label(&item["title"], 300) else { continue; };
        // Apply keyword heuristics only to curated themes, never user-directed queries.
        if is_theme && !story_title_matches(id, title) { continue; }
        let Some(creator) = label(&item["channel"], 200).or_else(|| label(&item["uploader"], 200)) else { continue; };
        let Some(duration) = item["duration"].as_f64().filter(|d| d.is_finite() && *d >= 3600.0 && *d <= MAX_STORY_SECONDS as f64) else { continue; };
        if ids.insert(id.to_owned()) {
            let duration = duration.round() as u64;
            let mut row = json!({"id": id, "title": title, "creator": creator, "duration": duration});
            add_story_identity(&mut row, &item);
            if matches!(request, StoryRequest::Import(_)) { add_story_chapters(&mut row, &item, duration); }
            rows.push(row);
        }
    }
    // Keep provider order within each group; reference IDs rank first
    // when the search actually returns them with valid public metadata.
    if is_theme { rows.sort_by_key(|row| !row["id"].as_str().is_some_and(reference_video)); }
    Ok(Value::Array(rows))
}

/// Continuation is based on scanned provider candidates, not admitted rows.
/// A batch of only short videos must not masquerade as the end of discovery.
fn discovery_page(bytes: &[u8], request: &str) -> Result<Value, &'static str> {
    let (_, page) = request_page(request)?;
    let parsed = parse_request(request)?;
    if matches!(parsed, StoryRequest::Import(_)) { return Err("Invalid story page."); }
    let rows = parse_rows(bytes, request)?;
    let scanned = bytes.split(|&byte| byte == b'\n').filter(|line| !line.iter().all(u8::is_ascii_whitespace)).count();
    let has_more = page < MAX_PAGES && (matches!(parsed, StoryRequest::Theme(_)) || scanned == MAX_ROWS);
    Ok(json!({"rows":rows,"page":page,"scanned":scanned,"hasMore":has_more}))
}

/// An exact, successful detail lookup occasionally omits duration even though
/// the public search renderer has it. Do not retry failed/restricted lookups
/// or override a known duration. Only request metadata for the same identity.
struct ImportDurationProbe {
    id: String,
    title: String,
    creator: String,
    request: String,
    metadata: Value,
}
enum InitialCatalogue {
    Complete(Value),
    MissingImportDuration(ImportDurationProbe),
}

fn initial_catalogue(bytes: &[u8], request: &str) -> Result<InitialCatalogue, &'static str> {
    let rows = parse_rows(bytes, request)?;
    let StoryRequest::Import(expected) = parse_request(request)? else {
        return Ok(InitialCatalogue::Complete(rows));
    };
    if rows.as_array().is_some_and(|rows| !rows.is_empty()) {
        return Ok(InitialCatalogue::Complete(rows));
    }
    // parse_rows already enforces the single-record, size and ID/extractor
    // contract. Repeat the admission predicates so this fallback is strictly
    // limited to an absent/null duration, not a rejected or invalid value.
    let mut records = bytes.split(|&byte| byte == b'\n')
        .filter(|line| !line.iter().all(u8::is_ascii_whitespace));
    let Some(line) = records.next() else { return Ok(InitialCatalogue::Complete(rows)); };
    let item: Value = serde_json::from_slice(line).map_err(|_| "Invalid story catalogue response.")?;
    if records.next().is_some()
        || item["id"].as_str() != Some(expected)
        || item["extractor_key"].as_str() != Some("Youtube")
        || !item["duration"].is_null()
        || item["is_live"] == true
        || matches!(item["live_status"].as_str(), Some("is_live" | "is_upcoming" | "post_live"))
        || matches!(item["availability"].as_str(), Some("private" | "needs_auth" | "premium_only" | "subscriber_only"))
    { return Ok(InitialCatalogue::Complete(rows)); }
    let Some(title) = label(&item["title"], 300) else { return Ok(InitialCatalogue::Complete(rows)); };
    let Some(creator) = label(&item["channel"], 200).or_else(|| label(&item["uploader"], 200))
        else { return Ok(InitialCatalogue::Complete(rows)); };
    // Use the exact provider-returned title, bounded in UTF-16 as for the
    // user search. Never hand a provider-supplied URL or flag to the tool.
    let mut query = String::new();
    let mut units = 0;
    for ch in title.chars() {
        if units + ch.len_utf16() > 240 { break; }
        units += ch.len_utf16();
        query.push(ch);
    }
    let request = format!("search:{}", query.trim());
    search_target(&request)?;
    let mut metadata = json!({});
    add_story_identity(&mut metadata, &item);
    Ok(InitialCatalogue::MissingImportDuration(ImportDurationProbe {
        id: expected.to_owned(), title: title.to_owned(), creator: creator.to_owned(), request, metadata,
    }))
}

impl ImportDurationProbe {
    fn complete(&self, bytes: &[u8]) -> Result<Value, &'static str> {
        // Use the same public search admission checks, including the 1–14h
        // window. Independently refuse duplicate exact IDs (even if one would
        // otherwise be filtered out). Other search hits cannot supply duration.
        let rows = parse_rows(bytes, &self.request)?;
        let mut exact_count = 0;
        for line in bytes.split(|&byte| byte == b'\n').filter(|line| !line.iter().all(u8::is_ascii_whitespace)) {
            let item: Value = serde_json::from_slice(line).map_err(|_| "Invalid story catalogue response.")?;
            if item["id"].as_str() == Some(self.id.as_str()) { exact_count += 1; }
        }
        if exact_count != 1 { return Ok(json!([])); }
        let Some(row) = rows.as_array().and_then(|rows| rows.iter().find(|row| row["id"].as_str() == Some(self.id.as_str())))
            else { return Ok(json!([])); };
        let duration = row["duration"].as_u64().ok_or("Invalid story duration.")?;
        let mut exact = json!({"id":self.id,"title":self.title,"creator":self.creator,"duration":duration});
        for key in ["channelId", "published"] {
            if let Some(value) = self.metadata.get(key).or_else(||row.get(key)) { exact[key] = value.clone(); }
        }
        Ok(json!([exact]))
    }
}

#[cfg(windows)]
mod worker {
    use super::*;
    use crate::{bridge::Outbound, music_resolver::Transfer, player::Emit};
    use std::sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}};
    use std::thread::{self, JoinHandle};
    use std::time::{Duration, Instant};

    #[derive(Clone, PartialEq, Eq)]
    struct Intent { request: String, category: String }
    pub(crate) struct Searches {
        desired: Arc<Mutex<Option<Intent>>>,
        quit: Arc<AtomicBool>,
        worker: Option<JoinHandle<()>>,
    }
    fn deliver(emit: &Emit, desired: &Mutex<Option<Intent>>, intent: &Intent, outcome: Result<Value, &'static str>) {
        let current = desired.lock().ok().is_some_and(|mut slot| {
            if slot.as_ref() != Some(intent) { return false; }
            *slot = None;
            true
        });
        if !current { return; }
        let (data, error) = match outcome {
            Ok(data) => (Some(data), None),
            Err(error) => (None, Some(error.to_owned())),
        };
        emit(Outbound::YoutubeMusicResult { request: intent.request.clone(), data, error });
    }
    impl Searches {
        pub(crate) fn new(emit: Emit) -> Result<Self, &'static str> {
            let desired: Arc<Mutex<Option<Intent>>> = Arc::new(Mutex::new(None));
            let quit = Arc::new(AtomicBool::new(false));
            let (slot, stopped) = (desired.clone(), quit.clone());
            let worker = thread::Builder::new().name("tsugi-story-catalogue".into()).spawn(move || {
                let mut active: Option<(Intent, Transfer, Instant, Option<ImportDurationProbe>)> = None;
                while !stopped.load(Ordering::Acquire) {
                    let next = match slot.lock() { Ok(slot) => slot.clone(), Err(_) => return };
                    if active.as_ref().map(|(intent, _, _, _)| intent) != next.as_ref() {
                        active.take(); // terminate the previous owned subprocess
                        if let Some(intent) = next {
                            if stopped.load(Ordering::Acquire) { break; }
                            // Recheck after dropping an earlier process; a disabled
                            // or replaced request must not launch from a stale slot.
                            if slot.lock().ok().is_some_and(|s| s.as_ref() == Some(&intent)) {
                                let deadline = Instant::now() + Duration::from_secs(30);
                                match Transfer::start_story_search(&intent.category) {
                                    Ok(transfer) => active = Some((intent, transfer, deadline, None)),
                                    Err(error) => deliver(&emit, &slot, &intent, Err(error)),
                                }
                            }
                        }
                    }
                    if active.as_ref().is_some_and(|(_, _, deadline, _)| Instant::now() >= *deadline) {
                        if let Some((intent, transfer, _, _)) = active.take() {
                            drop(transfer);
                            deliver(&emit, &slot, &intent, Err("Story search timed out."));
                        }
                    }
                    if let Some((_, transfer, _, _)) = &mut active
                        && let Some(outcome) = transfer.poll().transpose()
                    {
                        let (intent, transfer, deadline, probe) = active.take().expect("active story search");
                        drop(transfer);
                        let result = outcome.and_then(|bytes| {
                            if let Some(probe) = probe {
                                probe.complete(&bytes).map(InitialCatalogue::Complete)
                            } else if let Ok(StoryRequest::Amv(anime, _)) = parse_request(&intent.category) {
                                parse_amv_rows(&bytes, anime).map(InitialCatalogue::Complete)
                            } else if matches!(parse_request(&intent.category), Ok(StoryRequest::Import(_))) {
                                initial_catalogue(&bytes, &intent.category)
                            } else {
                                discovery_page(&bytes, &intent.category).map(InitialCatalogue::Complete)
                            }
                        });
                        match result {
                            Ok(InitialCatalogue::Complete(rows)) => deliver(&emit, &slot, &intent, Ok(rows)),
                            Err(error) => deliver(&emit, &slot, &intent, Err(error)),
                            Ok(InitialCatalogue::MissingImportDuration(probe)) => {
                                // A single fallback shares the original deadline
                                // and desired intent. Cancel/replace/disable still
                                // drops the matching owned subprocess.
                                if stopped.load(Ordering::Acquire) { break; }
                                if !slot.lock().ok().is_some_and(|s| s.as_ref() == Some(&intent)) { continue; }
                                if Instant::now() >= deadline {
                                    deliver(&emit, &slot, &intent, Err("Story search timed out."));
                                    continue;
                                }
                                match Transfer::start_story_search(&probe.request) {
                                    Ok(transfer) => active = Some((intent, transfer, deadline, Some(probe))),
                                    Err(error) => deliver(&emit, &slot, &intent, Err(error)),
                                }
                            }
                        }
                    }
                    thread::sleep(Duration::from_millis(40));
                }
            }).map_err(|_| "Could not start the story catalogue worker.")?;
            Ok(Self { desired, quit, worker: Some(worker) })
        }
        pub(crate) fn start(&self, request: String, category: String) -> bool {
            if request.is_empty() || request.len() > 100 || search_target(&category).is_err() { return false; }
            self.desired.lock().ok().is_some_and(|mut slot| {
                *slot = Some(Intent { request, category });
                true
            })
        }
        pub(crate) fn cancel(&self, request: &str) {
            if let Ok(mut slot) = self.desired.lock() && slot.as_ref().is_some_and(|i| i.request == request) { *slot = None; }
        }
    }
    impl Drop for Searches {
        fn drop(&mut self) {
            self.quit.store(true, Ordering::Release);
            if let Some(worker) = self.worker.take() { let _ = worker.join(); }
        }
    }
}
#[cfg(windows)]
pub(crate) use worker::Searches;

#[cfg(test)]
mod tests {
    use super::*;
    fn row(id: &str, duration: f64) -> Value {
        json!({"id": id, "ie_key":"Youtube","title":"Example illustrated story","channel":"Example creator",
            "duration":duration,"url":"https://example.invalid/private","description":"untrusted"})
    }
    fn bytes(rows: &[Value]) -> Vec<u8> {
        rows.iter().map(|row| row.to_string()).collect::<Vec<_>>().join("\n").into_bytes()
    }
    #[test]
    fn amv_search_is_one_bounded_metadata_request_and_has_its_own_result_shape() {
        assert_eq!(search_target("amv-search:edit:Cowboy Bebop").unwrap(), "ytsearch12:Cowboy Bebop edit");
        assert!(search_target("amv-search:other:Cowboy Bebop").is_err());
        assert!(search_target("amv-search:amv:Frieren|other").is_err());
        assert!(search_target("page:2:amv-search:amv:Frieren").is_err());
        let target = search_target("amv-search:amv:Frieren").unwrap();
        let scoped = search_command(Path::new("yt-dlp"), Path::new("."), &target);
        let args: Vec<_> = scoped.get_args().map(|arg| arg.to_string_lossy()).collect();
        assert!(args.iter().any(|arg| arg.as_ref() == "--skip-download"));
        assert!(args.iter().any(|arg| arg.as_ref() == "1:12"));
        let mut good = row("abcdefghijk", 160.0);
        good["title"] = json!("Frieren [AMV] – Still Here");
        let mut restricted = good.clone();
        restricted["id"] = json!("abcdefghijl");
        restricted["availability"] = json!("needs_auth");
        let mut adult = good.clone();
        adult["id"] = json!("abcdefghijm");
        adult["age_limit"] = json!(18);
        let mut long = good.clone();
        long["id"] = json!("abcdefghijn");
        long["duration"] = json!(7200.0);
        let data = parse_amv_rows(&bytes(&[good.clone(), good.clone(), restricted, adult, long]), "Frieren").unwrap();
        assert_eq!(data, json!([{"id":"abcdefghijk","title":"Frieren [AMV] – Still Here","creator":"Example creator","anime":"Frieren"}]));
        assert!(parse_amv_rows(&bytes(&vec![good;13]), "Frieren").is_err());
    }

    #[test]
    fn amv_search_admits_labelled_music_videos_and_actual_series_edits() {
        let cases = [
            ("Frieren", "LIKE THAT || Frieren AMV", "Pretty cool..."),
            ("Frieren", "Frieren Beyond Journey’s End「AMV」 - Still Here [4K-Edit]", ""),
            ("Frieren", "「ＡＭＶ」Fault Lines", "Subscribe! Anime: Sousou no Frieren 2nd Season"),
            ("Frieren", "Stark - Burn [AMV/Edit]", "Anime : Frieren - Beyond Journey's End Song: Burn"),
            ("Frieren", "Frieren Season 2 — Fever (Edit)", "Frieren: Beyond Journey's End - fever amv"),
            ("Frieren", "@JVKE Hired Me for This Frieren Edit!!", "Project file available"),
            ("Naruto", "Song Title | Naruto [4K Fan Edit]", ""),
            ("Cowboy Bebop", "Starboy [Cowboy Bebop AMV]", "Anime: Cowboy Bebop by Studio Sunrise"),
            ("Jujutsu Kaisen", "Dracula - Tame Impala | Jujutsu Kaisen EDIT", ""),
            ("Jujutsu Kaisen", "Epic Battle [Anime Fan Edit]", "Anime — Jujutsu Kaisen"),
            ("Frieren", "Frieren AMV compilation", ""),
            ("進撃の巨人", "【AMV】進撃の巨人｜Final Battle", ""),
        ];
        for (anime, title, description) in cases {
            let mut item = row("abcdefghijk", 56.0);
            item["title"] = json!(title);
            item["description"] = json!(description);
            let result = parse_amv_rows(&bytes(&[item]), anime).unwrap();
            assert_eq!(result, json!([{"id":"abcdefghijk","title":title,"creator":"Example creator","anime":anime}]), "{title}");
        }
    }

    #[test]
    fn amv_search_rejects_adjacent_formats_unrelated_edits_and_bare_keywords() {
        let cases = [
            ("Frieren", "Example illustrated story", ""),
            ("Frieren", "Frieren reaction to the BEST AMV", "Anime: Frieren"),
            ("Frieren", "Frieren Review — AMV", ""),
            ("Frieren", "How To Make a Frieren AMV in CapCut", ""),
            ("Frieren", "Frieren AMV Tutorial for Beginners", ""),
            ("Frieren", "Frieren Full Episode 8 [AMV]", ""),
            ("Frieren", "Frieren Ep 8 english dub | edit", ""),
            ("Frieren", "Frieren Season 2 Episode 8", "Anime: Frieren"),
            ("Frieren", "The REAL Reason Frieren TikTok Edits Are So Addictive", ""),
            ("Frieren", "Frieren edits | Viral Tik Tok compilation", ""),
            ("Frieren", "Frieren best moments compilation", ""),
            ("Frieren", "Avengers Fan Edit / Anime Music Video", "Did you see the anime Frieren?"),
            ("Frieren", "A Thousand Years (Lyrics / AMV)", "Listen to the song here!"),
            ("Frieren", "New Song — Naruto AMV", "More anime I like: Frieren and One Piece"),
            ("Frieren", "Taylor Swift favorite editor's edit // Frieren mentioned", ""),
            ("Frieren", "Frierenish [AMV]", ""),
            ("Frieren", "Frieren - photo edit", "Anime: Frieren"),
            ("Frieren", "Frieren — A Thousand Years (Radio Edit)", "Anime: Frieren"),
            ("Frieren", "Frieren Manga Edit", "Anime: Frieren"),
            ("Frieren", "Elden Ring Gameplay — Frieren Edit", ""),
            ("Jujutsu Kaisen", "Epic Battle [Hunter x Hunter AMV]", "I also love Jujutsu Kaisen"),
            ("Jujutsu Kaisen", "A regular EDIT of some fan art", "Anime: Jujutsu Kaisen"),
            ("Monster", "Monster [AMV] - Official Track", "Anime: One Piece Song: Monster"),
        ];
        for (anime, title, description) in cases {
            let mut item = row("abcdefghijk", 56.0);
            item["title"] = json!(title);
            item["description"] = json!(description);
            item["channel"] = json!("Testing AMV Channel");
            assert_eq!(parse_amv_rows(&bytes(&[item]), anime).unwrap(), json!([]), "{title}");
        }
    }

    #[test]
    fn admits_only_bounded_public_long_form_metadata() {
        let valid = row("abcdefghijk", 7200.0);
        let mut upcoming = row("abcdefghijl", 7200.0);
        upcoming["live_status"] = json!("is_upcoming");
        let mut other = row("abcdefghijm", 7200.0);
        other["ie_key"] = json!("Other");
        let parsed = parse_rows(&bytes(&[valid.clone(), valid, upcoming, other,
            row("abcdefghijn",3599.0),row("abcdefghijo",50401.0)]), "visual-stories").unwrap();
        assert_eq!(parsed,json!([{"id":"abcdefghijk","title":"Example illustrated story","creator":"Example creator","duration":7200}]));
        assert!(parse_rows(&bytes(&vec![row("abcdefghijk",7200.0);101]), "visual-stories").is_err());
        assert!(parse_rows(b"not json", "visual-stories").is_err());
        assert!(parse_rows(&vec![b' ';MAX_BYTES+1], "visual-stories").is_err());
    }

    #[test]
    fn fourteen_hour_catalogue_import_and_verified_upload_identity() {
        let id = "abcdefghijk";
        let channel = "UCq0dmizYYTl_QcBuHTPOLMQ";
        let mut item = row(id, 50400.0);
        item["channel_id"] = json!(channel);
        item["upload_date"] = json!("20261014");
        item["chapters"] = json!([
            {"title":"Opening","start_time":0},
            {"title":"Part two","start_time":3600.5},
            {"title":"Duplicate","start_time":3600.5},
            {"title":"Past the end","start_time":50400}
        ]);
        let search = parse_rows(&bytes(&[item.clone()]), "search:illustrated story").unwrap();
        assert_eq!(search[0]["channelId"], json!(channel));
        assert_eq!(search[0]["published"], json!("20261014"));
        assert!(search[0].get("chapters").is_none());
        item["extractor_key"] = json!("Youtube");
        let detail = parse_rows(&bytes(&[item]), "import:abcdefghijk").unwrap();
        assert_eq!(detail[0]["duration"], json!(50400));
        assert_eq!(detail[0]["chapters"], json!([{"title":"Opening","startMs":0},{"title":"Part two","startMs":3600500}]));
    }
    #[test]
    fn reference_examples_and_visual_narrative_signals_drive_discovery() {
        let refs: Vec<_> = REFERENCE_VIDEO_IDS.lines().collect();
        assert_eq!(refs.len(), 41);
        assert_eq!(refs.iter().copied().collect::<HashSet<_>>().len(), 41);
        assert!(refs.iter().all(|id|id.len()==11 && id.bytes().all(|b|b.is_ascii_alphanumeric() || matches!(b,b'-'|b'_'))));
        assert!(story_title_matches("oPvh1TMswr8", "Title without genre metadata"));
        assert!(story_title_matches("vaTqngvMjy0", "Title without genre metadata"));
        for title in ["I Built an Empire | Manhwa Recap", "Reincarnated as a Farmer",
            "After 10 Years in a Zombie Apocalypse", "AI animated story compilation"] {
            assert!(story_title_matches("abcdefghijk",title), "{title}");
        }
        for title in ["How to make an AI animated story", "AI video generator full course",
            "10 hours of relaxing music", "Unrelated long documentary"] {
            assert!(!story_title_matches("abcdefghijk",title), "{title}");
        }
        let mut reference = row("oPvh1TMswr8", 7200.0);
        reference["title"] = json!("Title without genre metadata");
        let mut irrelevant = row("abcdefghijl", 7200.0);
        irrelevant["title"] = json!("AI animation tutorial");
        let result = parse_rows(&bytes(&[row("abcdefghijk",7200.0),irrelevant,reference.clone()]), "visual-stories").unwrap();
        assert_eq!(result.as_array().unwrap().len(),2);
        assert_eq!(result[0]["id"],"oPvh1TMswr8");
        reference["duration"] = json!(3599.0);
        assert_eq!(parse_rows(&bytes(&[reference]), "visual-stories").unwrap(),json!([]));
    }
    #[test]
    fn fixed_categories_never_accept_an_address_or_command() {
        for category in ["all-stories","reincarnation","kingdom-building","stone-age","apocalypse","system-progression","visual-stories"] {
            let target = search_target(category).unwrap();
            let command = search_command(Path::new("yt-dlp.exe"),Path::new("."),&target);
            let args = command.get_args().map(|v|v.to_string_lossy().into_owned()).collect::<Vec<_>>();
            assert!(args.iter().any(|arg|arg=="--skip-download"));
            assert!(args.iter().any(|arg|arg=="--no-cookies-from-browser"));
            assert!(args.iter().any(|arg|arg=="--no-plugin-dirs"));
            assert_eq!(args.last().map(String::as_str),Some(target.as_str()));
            assert!(target.starts_with("ytsearch100:"));
        }
        for invalid in ["","https://example.org","--exec","reincarnation\nfoo"] {
            assert!(search_target(invalid).is_err());
        }
    }
    #[test]
    fn explicit_query_preserves_provider_order_and_chapter_titles() {
        let query = "search:The Wandering Emperor Chapter 37";
        assert_eq!(search_target(query).unwrap(), "ytsearch100:The Wandering Emperor Chapter 37");
        let mut chapter = row("abcdefghijk", 7200.0);
        chapter["title"] = json!("The Wandering Emperor Chapter 37");
        let mut next = row("oPvh1TMswr8", 7200.0);
        next["title"] = json!("Chapter 38");
        let parsed = parse_rows(&bytes(&[chapter.clone(), next, row("abcdefghijl",3599.0)]),query).unwrap();
        assert_eq!(parsed[0]["id"], "abcdefghijk");
        assert_eq!(parsed[1]["id"], "oPvh1TMswr8");
        assert_eq!(parsed.as_array().unwrap().len(),2);
        assert_eq!(parse_rows(&bytes(&[chapter]),"visual-stories").unwrap(),json!([]));
        for bad in ["search:", "search:  ", "search:chapter\n--exec", "import:../../etc/passwd", "import:https://example.org"] {
            assert!(search_target(bad).is_err());
        }
        assert!(search_target(&format!("search:{}", "x".repeat(241))).is_err());
        let target = search_target("search:--exec https://example.org").unwrap();
        let command = search_command(Path::new("yt-dlp.exe"), Path::new("."), &target);
        let args = command.get_args().map(|v| v.to_string_lossy().into_owned()).collect::<Vec<_>>();
        assert_eq!(&args[args.len()-2..], &["--".to_owned(),target]);
        assert!(!args.iter().any(|arg| arg == "--exec"));
        let mut candidates = (0..45).map(|i| row(&format!("v{i:010}"),3599.0)).collect::<Vec<_>>();
        candidates.push(row("abcdefghijk",7200.0));
        assert_eq!(parse_rows(&bytes(&candidates),query).unwrap().as_array().unwrap().len(),1);
    }

    #[test]
    fn bounded_story_pages_use_distinct_theme_queries_and_ranked_windows() {
        let first = search_target("kingdom-building").unwrap();
        let second = search_target("page:2:kingdom-building").unwrap();
        let third = search_target("page:3:kingdom-building").unwrap();
        assert_ne!(first, second);
        assert_ne!(second, third);
        assert_eq!(search_target("page:4:kingdom-building").unwrap(), first.replacen("ytsearch100:", "ytsearch200:", 1));
        let target = search_target("page:3:search:The Wandering Emperor").unwrap();
        assert_eq!(target, "ytsearch300:The Wandering Emperor");
        let command = search_command(Path::new("yt-dlp.exe"), Path::new("."), &target);
        let args = command.get_args().map(|arg| arg.to_string_lossy().into_owned()).collect::<Vec<_>>();
        let range = args.iter().position(|arg| arg == "--playlist-items").unwrap();
        assert_eq!(args[range + 1], "201:300");
        assert_eq!(args.last().unwrap(), &target);
        for bad in ["page:0:search:x", "page:1:search:x", "page:7:search:x", "page:02:search:x",
            "page:2:import:abcdefghijk", "page:2:page:2:search:x", "page:2:https://example.org"] {
            assert!(search_target(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn sparse_and_empty_pages_preserve_real_continuation() {
        let rejected = vec![row("abcdefghijk",3599.0);MAX_ROWS];
        let first = discovery_page(&bytes(&rejected), "search:original story").unwrap();
        assert_eq!(first, json!({"rows":[],"page":1,"scanned":100,"hasMore":true}));
        assert_eq!(discovery_page(&bytes(&[row("abcdefghijk",7200.0)]), "page:2:search:original story").unwrap()["hasMore"], false);
        assert_eq!(discovery_page(b"", "all-stories").unwrap()["hasMore"], true);
        assert_eq!(discovery_page(&bytes(&rejected), "page:6:search:original story").unwrap()["hasMore"], false);
        assert_eq!(discovery_page(b"", "page:6:all-stories").unwrap()["hasMore"], false);
        assert!(discovery_page(b"", "import:abcdefghijk").is_err());
    }

    #[test]
    fn import_requires_exact_single_youtube_video_metadata() {
        let request = "import:abcdefghijk";
        let target = search_target(request).unwrap();
        assert_eq!(target,"https://www.youtube.com/watch?v=abcdefghijk");
        let command = search_command(Path::new("yt-dlp.exe"),Path::new("."),&target);
        let args = command.get_args().map(|v| v.to_string_lossy().into_owned()).collect::<Vec<_>>();
        for required in ["--no-playlist","--skip-download","--no-cookies","--print"] {
            assert!(args.iter().any(|arg| arg==required));
        }
        assert!(!args.iter().any(|arg| arg=="--dump-json" || arg=="--flat-playlist"));
        let mut metadata = row("abcdefghijk",7200.0);
        metadata.as_object_mut().unwrap().remove("ie_key");
        metadata["extractor_key"] = json!("Youtube");
        metadata["title"] = json!("The Wandering Emperor Chapter 37");
        metadata["availability"] = json!("public");
        let parsed = parse_rows(&bytes(&[metadata.clone()]),request).unwrap();
        assert_eq!(parsed[0]["id"],"abcdefghijk");
        assert!(parsed[0].get("url").is_none());
        assert!(parse_rows(&bytes(&[metadata.clone(),metadata.clone()]),request).is_err());
        assert!(parse_rows(&bytes(&[metadata.clone()]),"import:abcdefghijl").is_err());
        let mut foreign = metadata.clone(); foreign["extractor_key"] = json!("Other");
        assert!(parse_rows(&bytes(&[foreign]),request).is_err());
        for duration in [3599.0,50401.0] {
            let mut invalid = metadata.clone(); invalid["duration"] = json!(duration);
            assert_eq!(parse_rows(&bytes(&[invalid]),request).unwrap(),json!([]));
        }
        metadata["availability"] = json!("needs_auth");
        assert_eq!(parse_rows(&bytes(&[metadata]),request).unwrap(),json!([]));
    }



    #[test]
    fn exact_missing_import_duration_can_use_only_the_same_public_search_row() {
        let request = "import:abcdefghijk";
        let mut detail = row("abcdefghijk", 7200.0);
        detail["extractor_key"] = json!("Youtube");
        detail["duration"] = Value::Null;
        detail["title"] = json!("Original exact story title");
        detail["availability"] = json!("public");
        let probe = match initial_catalogue(&bytes(&[detail.clone()]), request).unwrap() {
            InitialCatalogue::MissingImportDuration(probe) => probe,
            _ => panic!("missing duration must request one bounded exact-title probe"),
        };
        assert_eq!(probe.request, "search:Original exact story title");
        let matching = row("abcdefghijk", 7200.0);
        let other = row("abcdefghijl", 10800.0);
        let result = probe.complete(&bytes(&[other.clone(), matching.clone()])).unwrap();
        assert_eq!(result, json!([{"id":"abcdefghijk","title":"Original exact story title","creator":"Example creator","duration":7200}]));
        assert_eq!(probe.complete(&bytes(&[other])).unwrap(), json!([]));
        assert_eq!(probe.complete(&bytes(&[matching.clone(), row("abcdefghijk", 9000.0)])).unwrap(), json!([]));
        for duration in [3599.0, 50401.0] {
            assert_eq!(probe.complete(&bytes(&[row("abcdefghijk", duration)])).unwrap(), json!([]));
        }
        for (field, invalid) in [("availability",json!("private")),("live_status",json!("is_upcoming")),
            ("ie_key",json!("Other")),("duration",Value::Null),("is_live",json!(true))]
        {
            let mut denied = matching.clone();
            denied[field] = invalid;
            assert_eq!(probe.complete(&bytes(&[denied])).unwrap(), json!([]));
        }
        // A detail result with any known duration, malformed metadata, access
        // restriction, or wrong identity never takes the alternate path.
        for (field, invalid) in [("duration",json!(3599)),("duration",json!(50401)),
            ("duration",json!("7200")),("availability",json!("needs_auth")),("is_live",json!(true)),
            ("live_status",json!("post_live")),("title",json!("")),("channel",json!(""))]
        {
            let mut denied = detail.clone();
            denied[field] = invalid;
            assert!(matches!(initial_catalogue(&bytes(&[denied]), request).unwrap(), InitialCatalogue::Complete(_)));
        }
        assert!(initial_catalogue(&bytes(&[detail.clone()]), "import:abcdefghijl").is_err());
        assert!(initial_catalogue(&bytes(&[detail.clone(),detail.clone()]), request).is_err());
        detail["title"] = json!("界".repeat(300));
        let long = match initial_catalogue(&bytes(&[detail]),request).unwrap() {
            InitialCatalogue::MissingImportDuration(probe) => probe,
            _ => panic!("bounded long title must remain searchable"),
        };
        assert_eq!(long.request.strip_prefix("search:").unwrap().encode_utf16().count(), 240);
        assert!(search_target(&long.request).is_ok());
    }

    /// Opt-in external metadata smoke only. Ordinary CI is deterministic.
    /// Report rejection predicates, not raw provider responses or URLs.
    #[cfg(windows)]
    #[test]
    #[ignore = "requires live anonymous YouTube access and bundled music tools"]
    fn live_story_search_and_import_metadata() {
        use crate::music_resolver::Transfer;
        use std::{thread, time::{Duration, Instant}};

        fn fetch(intent: &str, deadline: Instant) -> Result<Vec<u8>, &'static str> {
            if Instant::now() >= deadline { return Err("Story search timed out."); }
            let mut transfer = Transfer::start_story_search(intent)?;
            loop {
                if Instant::now() >= deadline { return Err("Story search timed out."); }
                match transfer.poll()? {
                    Some(bytes) => return Ok(bytes),
                    None => thread::sleep(Duration::from_millis(40)),
                }
            }
        }

        fn request(intent: &str) -> Result<Value, &'static str> {
            let deadline = Instant::now() + Duration::from_secs(30);
            let bytes = fetch(intent, deadline)?;
            if let Some(expected) = intent.strip_prefix("import:") {
                let mut count = 0usize;
                for line in bytes.split(|&b| b == b'\n').filter(|line| !line.iter().all(u8::is_ascii_whitespace)) {
                    count += 1;
                    // No raw titles, creator names, URLs, cookies, or provider
                    // error strings in CI. Only admission predicates.
                    if count == 1 && let Ok(item) = serde_json::from_slice::<Value>(line) {
                        let duration = item["duration"].as_f64();
                        println!("Live import predicates: exact_id={} youtube_extractor={} title_valid={} creator_valid={} duration_seconds={:?} duration_valid={} restricted_availability={} live_or_upcoming={}",
                            item["id"].as_str() == Some(expected),
                            item["extractor_key"].as_str() == Some("Youtube"),
                            label(&item["title"],300).is_some(),
                            label(&item["channel"],200).or_else(||label(&item["uploader"],200)).is_some(),
                            duration,
                            duration.is_some_and(|d|d.is_finite()&&(3600.0..=50400.0).contains(&d)),
                            matches!(item["availability"].as_str(),Some("private"|"needs_auth"|"premium_only"|"subscriber_only")),
                            item["is_live"] == true || matches!(item["live_status"].as_str(),Some("is_live"|"is_upcoming"|"post_live")));
                    }
                }
                println!("Live import metadata record count: {count}");
            }
            match initial_catalogue(&bytes, intent)? {
                InitialCatalogue::Complete(rows) => Ok(rows),
                InitialCatalogue::MissingImportDuration(probe) => {
                    println!("Exact detail duration absent; checking the public search renderer for the same video.");
                    let rows = probe.complete(&fetch(&probe.request, deadline)?)?;
                    println!("Exact fallback admitted {} rows", rows.as_array().map_or(0, Vec::len));
                    Ok(rows)
                }
            }
        }

        // The original first maintainer reference remains in the probe,
        // even if it is now unavailable. Two additional original references
        // distinguish one stale/out-of-window video from general failure.
        let mut admitted = None;
        for (index,id) in REFERENCE_VIDEO_IDS.lines().take(3).enumerate() {
            println!("Checking original reference {}",index+1);
            match request(&format!("import:{id}")) {
                Ok(rows) => {
                    let rows = rows.as_array().expect("Imported catalogue is not an array");
                    if rows.len()==1 && rows[0]["id"].as_str()==Some(id) {
                        println!("PASS exact original reference {} metadata",index+1);
                        if admitted.is_none(){admitted=Some(rows[0].clone());}
                    }else{
                        println!("Original reference {} not admitted",index+1);
                    }
                }
                Err(error)=>println!("Original reference {} resolver refused: {error}",index+1),
            }
        }

        // Exercise explicit search even when all three original references
        // fail admission. Use actual provider output, never a fixture.
        let query = if let Some(row)=admitted.as_ref() {
            let title=row["title"].as_str().expect("Imported title missing");
            if title.encode_utf16().count()<=240{title.to_owned()}else{title.chars().take(120).collect()}
        }else{
            "kingdom building manhwa recap full story".to_owned()
        };
        let found=request(&format!("search:{query}"))
            .expect("Live explicit title search resolver failed");
        let results=found.as_array().expect("Search catalogue is not an array");
        println!("Live explicit search admitted {} long-form results",results.len());
        assert!(!results.is_empty(),"YouTube returned no admissible long-form search results");
        assert!(results.iter().all(|row|row["duration"].as_u64().is_some_and(|d|(3600..=50400).contains(&d))));
        if let Some(row)=admitted {
            let id=row["id"].as_str().expect("Imported identity missing");
            assert!(results.iter().any(|candidate|candidate["id"].as_str()==Some(id)),
                "Literal title query did not return the admitted original reference");
            println!("PASS live explicit YouTube title search found the exact imported original reference");
        }else{
            // Distinguish functional live search/import from acceptance of
            // the maintainer's original reference set. Do not hide the latter.
            let id=results[0]["id"].as_str().expect("Search result identity missing");
            let imported=request(&format!("import:{id}"))
                .expect("Live search-result import resolver failed");
            assert!(imported.as_array().is_some_and(|rows|rows.len()==1&&rows[0]["id"].as_str()==Some(id)),
                "Live search result could not be imported by exact identity");
            println!("PASS live explicit search and exact import of a current provider result");
            panic!("Original-reference acceptance remains open: none of the first three original examples were admitted");
        }
    }

}
