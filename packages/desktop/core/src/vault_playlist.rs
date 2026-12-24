//! Metadata-only previews for public, finite YouTube playlists in Vault.
//! Never pass input URLs, user flags, or playlist entries back to the resolver.
use serde_json::{Value, json};
use std::collections::HashSet;
#[cfg(any(windows, test))]
use std::{path::Path, process::Command};

const PAGE_SIZE: usize = 100;
const LAST_PAGE: usize = 10;
const INVALID: &str = "Invalid YouTube playlist link.";
const BAD_RESPONSE: &str = "YouTube did not return this playlist.";

pub(crate) struct Spec<'a> {
    id: &'a str,
    page: usize,
}

impl<'a> Spec<'a> {
    pub(crate) fn parse(value: &'a str) -> Result<Self, &'static str> {
        let (page, id) = value.split_once(':').ok_or(INVALID)?;
        let number = page.parse::<usize>().ok().filter(|n| (1..=LAST_PAGE).contains(n));
        if !(12..=100).contains(&id.len())
            || !["PL", "OLAK5uy_", "UU", "FL"].iter().any(|prefix| id.starts_with(*prefix))
            || !id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_')) {
            return Err(INVALID);
        }
        let page = number.filter(|n| n.to_string() == page).ok_or(INVALID)?;
        Ok(Self { id, page })
    }

    fn offset(&self) -> usize { (self.page - 1) * PAGE_SIZE }

    #[cfg(any(windows, test))]
    pub(crate) fn command(&self, resolver: &Path, directory: &Path) -> Command {
        let mut command = Command::new(resolver);
        let range = format!("{}:{}", self.offset()+1, self.offset()+PAGE_SIZE+1);
        let target = format!("https://www.youtube.com/playlist?list={}", self.id);
        command.current_dir(directory).args([
            "--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-cookies",
            "--no-cookies-from-browser", "--no-js-runtimes", "--no-remote-components",
            "--no-progress", "--socket-timeout", "8", "--retries", "0", "--extractor-retries", "0",
            "--encoding", "utf-8", "--use-extractors", "^youtube:tab$", "--skip-download",
            "--flat-playlist", "--no-lazy-playlist", "--playlist-items", &range,
            "--dump-single-json", "--", &target,
        ]);
        command
    }

    fn preview(&self, bytes: &[u8]) -> Result<Value, &'static str> {
        let result: Value = serde_json::from_slice(bytes).map_err(|_| BAD_RESPONSE)?;
        if result["_type"] != "playlist" || result["extractor_key"] != "YoutubeTab"
            || result["id"].as_str() != Some(self.id) {
            return Err(BAD_RESPONSE);
        }
        let entries = result["entries"].as_array().filter(|rows| rows.len() <= PAGE_SIZE+1).ok_or(BAD_RESPONSE)?;
        let mut seen = HashSet::new();
        let mut skipped = 0;
        let mut tracks = Vec::new();
        for (index, item) in entries.iter().take(PAGE_SIZE).enumerate() {
            if let Some((id, title)) = track(item) {
                if seen.insert(id) {
                    let seconds = item["duration"].as_f64().filter(|n| (1.0..=7.0*86400.0).contains(n)).map(|n| n.round() as u32);
                    tracks.push(json!({"id": id, "title": title, "seconds": seconds, "position": self.offset()+index+1}));
                }
            } else {
                skipped += 1;
            }
        }
        Ok(json!({
            "id": self.id, "page": self.page,
            "title": label(&result["title"], 180),
            "tracks": tracks, "skipped": skipped,
            "more": entries.len() > PAGE_SIZE && self.page < LAST_PAGE,
            "limited": entries.len() > PAGE_SIZE && self.page == LAST_PAGE
        }))
    }
}

fn label(value: &Value, limit: usize) -> Option<String> {
    let source = value.as_str()?;
    let clean: String = source.trim().chars()
        .filter(|ch| !ch.is_control() && !matches!(ch, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
        .take(limit).collect();
    (!clean.trim().is_empty()).then_some(clean)
}

fn track(item: &Value) -> Option<(&str, String)> {
    let id = item["id"].as_str()?;
    if item["ie_key"] != "Youtube" || crate::music_resolver::target(id).is_err()
        || matches!(item["availability"].as_str(), Some("private" | "needs_auth" | "subscriber_only" | "premium_only"))
        || matches!(item["live_status"].as_str(), Some("is_live" | "is_upcoming")) {
        return None;
    }
    let url = item["url"].as_str()?;
    if url != id && url.strip_prefix("https://www.youtube.com/watch?v=") != Some(id)
        && url.strip_prefix("https://www.youtube.com/shorts/") != Some(id) { return None; }
    let title = label(&item["title"], 180)?;
    if ["[private video]", "[deleted video]", "[unavailable video]"].contains(&title.to_ascii_lowercase().as_str()) {
        return None;
    }
    Some((id, title))
}

#[cfg(windows)]
mod worker {
    use super::*;
    use crate::{bridge::Outbound, music_resolver::Transfer, player::Emit};
    use std::{sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}, thread, time::Duration};

    #[derive(Clone, PartialEq, Eq)]
    struct Intent { request: String, value: String }

    pub(crate) struct Previews {
        desired: Arc<Mutex<Option<Intent>>>,
        quit: Arc<AtomicBool>,
        worker: Option<thread::JoinHandle<()>>,
    }

    fn deliver(emit: &Emit, desired: &Mutex<Option<Intent>>, intent: Intent, outcome: Result<Value, &'static str>) {
        if !desired.lock().ok().is_some_and(|mut slot| {
            if slot.as_ref() != Some(&intent) { return false; }
            *slot = None;
            true
        }) { return; }
        let (data, error) = match outcome {
            Ok(data) => (Some(data), None),
            Err(error) => (None, Some(error.to_owned())),
        };
        emit(Outbound::YoutubeMusicResult { request: intent.request, data, error });
    }

    impl Previews {
        pub(crate) fn new(emit: Emit) -> Result<Self, std::io::Error> {
            let desired: Arc<Mutex<Option<Intent>>> = Arc::default();
            let quit = Arc::new(AtomicBool::new(false));
            let (slot, stopped) = (desired.clone(), quit.clone());
            let worker = thread::Builder::new().name("vault-playlist".into()).spawn(move || {
                let mut active: Option<(Intent, Transfer)> = None;
                while !stopped.load(Ordering::Acquire) {
                    let next = match slot.lock() { Ok(slot) => slot.clone(), Err(_) => return };
                    if active.as_ref().map(|(intent, _)| intent) != next.as_ref() {
                        active.take();
                        if let Some(intent) = next
                            && !stopped.load(Ordering::Acquire)
                            && slot.lock().ok().is_some_and(|s| s.as_ref() == Some(&intent)) {
                            match Transfer::start_vault_playlist(&intent.value) {
                                Ok(transfer) => active = Some((intent, transfer)),
                                Err(error) => deliver(&emit, &slot, intent, Err(error)),
                            }
                        }
                    }
                    if let Some((_, transfer)) = &mut active
                        && let Some(outcome) = transfer.poll().transpose() {
                        let (intent, transfer) = active.take().expect("active Vault playlist");
                        drop(transfer);
                        let result = outcome.and_then(|bytes| Spec::parse(&intent.value)?.preview(&bytes));
                        deliver(&emit, &slot, intent, result);
                    }
                    thread::sleep(Duration::from_millis(40));
                }
            })?;
            Ok(Self { desired, quit, worker: Some(worker) })
        }

        pub(crate) fn start(&self, request: String, value: String) -> bool {
            if request.is_empty() || request.len() > 100 || Spec::parse(&value).is_err() { return false; }
            self.desired.lock().ok().is_some_and(|mut slot| {
                *slot = Some(Intent { request, value });
                true
            })
        }

        pub(crate) fn cancel(&self, request: &str) {
            if let Ok(mut slot) = self.desired.lock()
                && slot.as_ref().is_some_and(|i| i.request == request) { *slot = None; }
        }
    }

    impl Drop for Previews {
        fn drop(&mut self) {
            self.quit.store(true, Ordering::Release);
            if let Some(worker) = self.worker.take() { let _ = worker.join(); }
        }
    }
}

#[cfg(windows)]
pub(crate) use worker::Previews;

#[cfg(test)]
mod tests {
    use super::*;
    const ID: &str = "PLfixture1234567890";

    fn item(id: &str, title: &str) -> Value {
        json!({"_type":"url","id":id,"ie_key":"Youtube","url":format!("https://www.youtube.com/watch?v={id}"),"title":title,"duration":185.2})
    }

    fn dump(items: Vec<Value>) -> Vec<u8> {
        serde_json::to_vec(&json!({"_type":"playlist","extractor_key":"YoutubeTab","id":ID,"title":"Mix tape","entries":items})).unwrap()
    }

    #[test]
    fn uses_exact_playlist_urls_and_only_metadata() {
        for value in ["0:PLfixture123456", "11:PLfixture123456", "+1:PLfixture123456", "01:PLfixture123456",
            "1:RDAMVMabcdefghijk", "1:PLfixture123456;--", "1:PLfixture123456&v=abc", "1:https://www.youtube.com/playlist?list=PLabc"] {
            assert!(Spec::parse(value).is_err(), "{value}");
        }
        let value = format!("2:{ID}");
        let command = Spec::parse(&value).unwrap().command(Path::new("yt-dlp.exe"), Path::new("owned"));
        let args: Vec<_> = command.get_args().map(|arg| arg.to_str().unwrap()).collect();
        for flag in ["--skip-download", "--flat-playlist", "--no-plugin-dirs", "--no-cookies-from-browser", "--ignore-config", "--no-remote-components", "^youtube:tab$", "101:201"] {
            assert!(args.contains(&flag), "{flag}");
        }
        let target = format!("https://www.youtube.com/playlist?list={ID}");
        assert_eq!(&args[args.len()-2..], &["--", target.as_str()]);
    }

    #[test]
    fn preserves_usable_entries_and_ignores_nested_unavailable_and_duplicate_rows() {
        let input = format!("1:{ID}");
        let spec = Spec::parse(&input).unwrap();
        let mut alien = item("abcdefghijk","Alien");
        alien["url"] = json!("https://example.test/other/abcdefghijk");
        let mut short = item("cdefghijklm","Second track");
        short["url"] = json!("https://www.youtube.com/shorts/cdefghijklm");
        let preview = spec.preview(&dump(vec![
            item("abcdefghijk","First track"), item("abcdefghijk","Duplicate"), Value::Null,
            item("bcdefghijkl","[Private video]"), alien, short,
        ])).unwrap();
        assert_eq!(preview, json!({
            "id":ID,"page":1,"title":"Mix tape","tracks":[
                {"id":"abcdefghijk","title":"First track","position":1,"seconds":185},
                {"id":"cdefghijklm","title":"Second track","position":6,"seconds":185}
            ],"skipped":3,"more":false,"limited":false
        }));
        let other = Spec::parse("1:PLsomethingelse").unwrap();
        assert!(other.preview(&dump(vec![])).is_err());
    }

    #[test]
    fn look_ahead_and_bounds_are_explicit_even_with_skipped_rows() {
        let data = dump(vec![Value::Null; PAGE_SIZE+1]);
        let early = format!("1:{ID}");
        let last = format!("{LAST_PAGE}:{ID}");
        let a = Spec::parse(&early).unwrap().preview(&data).unwrap();
        let b = Spec::parse(&last).unwrap().preview(&data).unwrap();
        assert_eq!(a["more"], true);
        assert_eq!(a["skipped"], PAGE_SIZE);
        assert_eq!(b["more"], false);
        assert_eq!(b["limited"], true);
        assert!(Spec::parse(&early).unwrap().preview(&dump(vec![Value::Null; PAGE_SIZE+2])).is_err());
    }
}
