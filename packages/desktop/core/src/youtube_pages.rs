//! Native-only, bounded capabilities for a single open collection or radio seed.
//! No caller-supplied continuation token, URL, endpoint, account or request body.
use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};
use serde_json::{Value, json};
use crate::youtube::{music_browse_id, music_video_id, music_radio_body, music_metadata_response, music_grid_metadata_response};

const MAX_SCOPES: usize = 8;
const MAX_PAGES: usize = 10;
const MAX_TOKEN: usize = 8192;
const TTL: Duration = Duration::from_secs(300);
const INVALID: &str = "Invalid YouTube Music pagination request.";
const EXPIRED: &str = "YouTube Music page expired. Refresh the collection or radio.";

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Kind { Collection, Radio, Discography(ReleaseSection) }
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum ReleaseSection { Albums, Singles, Eps, Compilations, Live }
impl ReleaseSection {
    fn matches(self, title: &str) -> bool {
        match self {
            Self::Albums => title.eq_ignore_ascii_case("albums"),
            Self::Singles => title.eq_ignore_ascii_case("singles") || title.eq_ignore_ascii_case("singles & eps"),
            Self::Eps => title.eq_ignore_ascii_case("eps"),
            Self::Compilations => title.eq_ignore_ascii_case("compilations"),
            Self::Live => title.eq_ignore_ascii_case("live albums"),
        }
    }
}
#[derive(Clone, Debug, PartialEq, Eq)]
struct DiscographyTarget { browse_id: String, params: String }
fn public_cursor(value: &str) -> bool {
    !value.is_empty() && value.len() <= MAX_TOKEN &&
        value.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b,b'-'|b'_'|b'.'|b'~'|b'%'|b'='|b'+'|b'/'))
}
fn artist_seed(id: &str) -> bool { id.starts_with("UC") && music_browse_id(id) }
fn validated_target(endpoint: &Value, seed: &str) -> Option<DiscographyTarget> {
    let id = endpoint["browseId"].as_str()?;
    let params = endpoint["params"].as_str()?;
    let channel = id.strip_prefix("MPAD").unwrap_or(id);
    let typed = endpoint["browseEndpointContextSupportedConfigs"]["browseEndpointContextMusicConfig"]["pageType"]
        .as_str() == Some("MUSIC_PAGE_TYPE_ARTIST_DISCOGRAPHY");
    if !artist_seed(channel) || (!typed && channel != seed) || !public_cursor(params) { return None; }
    Some(DiscographyTarget { browse_id:id.to_owned(), params:params.to_owned() })
}
fn primary_sections(data: &Value) -> Option<&Vec<Value>> {
    let contents = &data["contents"];
    let layout = match (contents.get("singleColumnBrowseResultsRenderer"), contents.get("twoColumnBrowseResultsRenderer")) {
        (Some(layout), None) | (None, Some(layout)) => layout,
        _ => return None,
    };
    let tabs = layout["tabs"].as_array()?;
    if tabs.len() != 1 { return None; }
    tabs[0]["tabRenderer"]["content"]["sectionListRenderer"]["contents"].as_array()
}
/// Resolve browse parameters exclusively from the requested artist's named carousel.
fn discography_target(data: &Value, seed: &str, section: ReleaseSection) -> Option<DiscographyTarget> {
    let mut matched = None;
    for row in primary_sections(data)?.iter().take(100) {
        let header = &row["musicCarouselShelfRenderer"]["header"]["musicCarouselShelfBasicHeaderRenderer"];
        let Some(runs) = header["title"]["runs"].as_array() else { continue; };
        let title: String = runs.iter().filter_map(|run| run["text"].as_str()).collect();
        if !section.matches(title.trim()) { continue; }
        if matched.is_some() { return None; }
        let mut endpoints: Vec<&Value> = runs.iter().filter_map(|run| run["navigationEndpoint"].get("browseEndpoint")).collect();
        if let Some(endpoint) = header["moreContentButton"]["buttonRenderer"]["navigationEndpoint"].get("browseEndpoint") {
            endpoints.push(endpoint);
        }
        let mut target = None;
        for endpoint in endpoints {
            let candidate = validated_target(endpoint, seed)?;
            if target.as_ref().is_some_and(|previous| previous != &candidate) { return None; }
            target = Some(candidate);
        }
        matched = Some(target?);
    }
    matched
}
fn release_panel(data: &Value) -> Option<&Value> {
    let sections = primary_sections(data)?;
    let panels: Vec<&Value> = sections.iter().flat_map(|row| ["gridRenderer", "musicCarouselShelfRenderer"]
        .into_iter().filter_map(move |key| row.get(key))).collect();
    if panels.len() != 1 { return None; }
    let panel = panels[0];
    let items = panel["items"].as_array().or_else(|| panel["contents"].as_array())?;
    if items.len() > 500 || !items.iter().all(release_row) { return None; }
    Some(panel)
}
fn release_row(row: &Value) -> bool {
    row.get("musicTwoRowItemRenderer").is_some() || row.get("musicResponsiveListItemRenderer").is_some()
        || row.get("continuationItemRenderer").is_some()
}

#[derive(Clone, Debug)]
pub(crate) struct PageWork {
    scope: String,
    generation: u64,
    kind: Kind,
    seed: String,
    token: Option<String>,
    discography: Option<DiscographyTarget>,
    classic_grid: bool,
}

struct Scope {
    generation: u64,
    kind: Kind,
    seed: String,
    token: Option<String>,
    seen: HashSet<String>,
    target: Option<String>,
    discography: Option<DiscographyTarget>,
    classic_grid: bool,
    pages: usize,
    busy: bool,
    at: Instant,
}

#[derive(Default)]
pub(crate) struct MusicPages {
    scopes: HashMap<String, Scope>,
    generation: u64,
}

fn valid_scope(s: &str) -> bool {
    s.len() == 36 && s.bytes().enumerate().all(|(i, b)| {
        if matches!(i, 8 | 13 | 18 | 23) { b == b'-' }
        else { b.is_ascii_hexdigit() }
    })
}

impl MusicPages {
    pub(crate) fn clear(&mut self) { self.scopes.clear(); }
    pub(crate) fn stop(&mut self, scope: &str) { self.scopes.remove(scope); }

    pub(crate) fn begin(&mut self, operation: &str, value: &str) -> Result<PageWork, &'static str> {
        let now = Instant::now();
        self.scopes.retain(|_, entry| now.duration_since(entry.at) < TTL);
        if operation == "page-open" {
            let mut fields = value.split('\n');
            let scope = fields.next().filter(|s| valid_scope(s)).ok_or(INVALID)?;
            let kind = match fields.next() {
                Some("collection") => Kind::Collection,
                Some("radio") => Kind::Radio,
                Some("discography-albums") => Kind::Discography(ReleaseSection::Albums),
                Some("discography-singles") => Kind::Discography(ReleaseSection::Singles),
                Some("discography-eps") => Kind::Discography(ReleaseSection::Eps),
                Some("discography-compilations") => Kind::Discography(ReleaseSection::Compilations),
                Some("discography-live") => Kind::Discography(ReleaseSection::Live),
                _ => return Err(INVALID),
            };
            let seed = fields.next().ok_or(INVALID)?;
            if fields.next().is_some() || !match kind {
                Kind::Collection => music_browse_id(seed),
                Kind::Radio => music_video_id(seed),
                Kind::Discography(_) => artist_seed(seed),
            } || self.scopes.contains_key(scope) || self.scopes.len() >= MAX_SCOPES {
                return Err(INVALID);
            }
            self.generation = self.generation.wrapping_add(1);
            let generation = self.generation;
            self.scopes.insert(scope.to_owned(), Scope {
                generation, kind, seed: seed.to_owned(), token: None, seen: HashSet::new(),
                target: None, discography: None, classic_grid: false, pages: 0, busy: true, at: now,
            });
            return Ok(PageWork { scope: scope.to_owned(), generation, kind, seed: seed.to_owned(), token: None, discography: None, classic_grid: false });
        }
        if operation != "page-next" || !valid_scope(value) { return Err(INVALID); }
        let entry = self.scopes.get_mut(value).ok_or(EXPIRED)?;
        if entry.busy || entry.pages >= MAX_PAGES { return Err(EXPIRED); }
        let token = entry.token.clone().ok_or(EXPIRED)?;
        entry.busy = true;
        entry.at = now;
        Ok(PageWork {
            scope: value.to_owned(), generation: entry.generation, kind: entry.kind,
            seed: entry.seed.clone(), token: Some(token), discography: entry.discography.clone(), classic_grid: entry.classic_grid,
        })
    }

    pub(crate) fn complete(&mut self, work: PageWork, response: Result<Value, &'static str>)
        -> Result<Value, &'static str>
    {
        let entry = self.scopes.get_mut(&work.scope).filter(|entry| {
            entry.generation == work.generation && entry.kind == work.kind && entry.seed == work.seed
                && entry.busy && entry.token == work.token && entry.at.elapsed() < TTL
        }).ok_or(EXPIRED)?;
        entry.busy = false;
        entry.at = Instant::now();
        let first = work.token.is_none();
        let data = match response {
            Ok(data) => data,
            Err(error) => {
                if first { self.scopes.remove(&work.scope); }
                return Err(error);
            }
        };
        let panel = if first { initial_panel(&data, work.kind) }
            else { continued_panel(&data, work.kind, entry.target.as_deref()) };
        let discography = matches!(work.kind, Kind::Discography(_));
        if discography && panel.is_none() {
            if first { self.scopes.remove(&work.scope); }
            return Err("YouTube Music returned no unambiguous release grid.");
        }
        if first && discography {
            let Some(target) = validated_target(&data["_tsugiDiscographyTarget"], &work.seed) else {
                self.scopes.remove(&work.scope);
                return Err(INVALID);
            };
            entry.discography = Some(target);
        }
        let mut result = if discography {
            json!({"rows": panel.map(|p| rows(p, first, work.kind)).unwrap_or_default()})
        } else if first {
            if data["contents"].is_null() && data["header"].is_null() {
                self.scopes.remove(&work.scope);
                return Err("YouTube Music returned no accessible results.");
            }
            json!({"contents": data["contents"], "header": data["header"]})
        } else {
            // Unrecognized/ambiguous envelopes are terminal, not a license to
            // walk nested recommendation shelves or accept arbitrary rows.
            json!({"rows": panel.map(|p| rows(p, false, work.kind)).unwrap_or_default()})
        };
        if first {
            entry.target = panel.and_then(|p| p["targetId"].as_str())
                .filter(|s| s.len() <= 256 && !s.chars().any(char::is_control))
                .map(str::to_owned);
        }
        entry.pages += 1;
        if let Some(token) = work.token { entry.seen.insert(token); }
        let offered = panel.and_then(|p| next_token(p, work.kind, first));
        let next = offered.clone().filter(|token| !entry.seen.contains(token))
            .filter(|_| entry.pages < MAX_PAGES)
            .filter(|token| !discography || public_cursor(token));
        entry.classic_grid = discography && next.as_ref().is_some_and(|token| panel
            .and_then(|p| p["continuations"].as_array())
            .is_some_and(|items| items.iter().any(|item| item["nextContinuationData"]["continuation"].as_str()==Some(token.as_str()))));
        if discography {
            let hinted = panel.is_some_and(|p| p["continuations"].as_array().is_some_and(|items| !items.is_empty())
                || page_items(p, first, work.kind).as_array().and_then(|items| items.last())
                    .is_some_and(|row| row.get("continuationItemRenderer").is_some()));
            result["limited"] = json!((offered.is_some() || hinted) && next.is_none());
        }
        entry.token = next;
        result["more"] = json!(entry.token.is_some());
        if entry.token.is_none() { self.scopes.remove(&work.scope); }
        Ok(result)
    }
}

pub(crate) fn fetch(work: &PageWork) -> Result<Value, &'static str> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(10))).build().into();
    if let Kind::Discography(section) = work.kind {
        if let Some(token) = &work.token {
            if !public_cursor(token) { return Err(INVALID); }
            if work.classic_grid {
                let target = work.discography.as_ref().ok_or(INVALID)?;
                return music_grid_metadata_response(&agent, json!({"browseId":target.browse_id,"params":target.params}), token);
            }
            return music_metadata_response(&agent, "browse", json!({"continuation":token}));
        }
        let artist = music_metadata_response(&agent, "browse", json!({"browseId":work.seed}))?;
        let target = discography_target(&artist, &work.seed, section)
            .ok_or("YouTube Music did not provide this release section.")?;
        let mut data = music_metadata_response(&agent, "browse", json!({"browseId":target.browse_id,"params":target.params}))?;
        if !data.is_object() { return Err(INVALID); }
        // Native-only request descriptor. complete() returns rows, never this envelope.
        data["_tsugiDiscographyTarget"] = json!({"browseId":target.browse_id,"params":target.params,
            "browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_ARTIST_DISCOGRAPHY"}}});
        return Ok(data);
    }
    let endpoint = if work.kind == Kind::Collection { "browse" } else { "next" };
    let body = if let Some(token) = &work.token { json!({"continuation": token}) }
        else if work.kind == Kind::Collection { json!({"browseId": work.seed}) }
        else { music_radio_body(&work.seed) };
    music_metadata_response(&agent, endpoint, body)
}

// Traverse only the provider's layout containers, never menus, suggestions,
// headers, navigation endpoints or arbitrary descendants of a track row.
fn collect_owned<'a>(node: &'a Value, found: &mut Vec<&'a Value>, depth: usize, visited: &mut usize) {
    *visited += 1;
    if depth > 24 || *visited > 30000 || found.len() > 1 { return; }
    if let Some(shelf) = node.get("musicPlaylistShelfRenderer") {
        if shelf["contents"].is_array() { found.push(shelf); }
        return;
    }
    if let Some(items) = node.as_array() {
        for item in items { collect_owned(item, found, depth + 1, visited); }
        return;
    }
    for key in ["contents", "secondaryContents", "tabs", "tabRenderer", "content",
        "sectionListRenderer", "singleColumnBrowseResultsRenderer", "twoColumnBrowseResultsRenderer"] {
        if let Some(child) = node.get(key) { collect_owned(child, found, depth + 1, visited); }
    }
}

fn initial_panel(data: &Value, kind: Kind) -> Option<&Value> {
    if matches!(kind, Kind::Discography(_)) { return release_panel(data); }
    let mut found = Vec::new();
    if kind == Kind::Collection {
        let mut visited = 0;
        collect_owned(&data["contents"], &mut found, 0, &mut visited);
        if visited > 30000 { return None; }
    } else {
        let tabs = data["contents"]["singleColumnMusicWatchNextResultsRenderer"]["tabbedRenderer"]
            ["watchNextTabbedResultsRenderer"]["tabs"].as_array()?;
        for tab in tabs {
            let panel = &tab["tabRenderer"]["content"]["musicQueueRenderer"]["content"]["playlistPanelRenderer"];
            if panel["contents"].is_array() { found.push(panel); }
        }
    }
    if found.len() == 1 { Some(found[0]) } else { None }
}

fn page_items(panel: &Value, first: bool, kind: Kind) -> &Value {
    if !first && panel["continuationItems"].is_array() { &panel["continuationItems"] }
    else if matches!(kind, Kind::Discography(_)) && panel["items"].is_array() { &panel["items"] }
    else { &panel["contents"] }
}
fn rows(panel: &Value, first: bool, kind: Kind) -> Vec<Value> {
    page_items(panel, first, kind).as_array().map(|items| items.iter().take(500)
        .filter(|row| row.get("continuationItemRenderer").is_none()).cloned().collect()).unwrap_or_default()
}

fn continued_panel<'a>(data: &'a Value, kind: Kind, target: Option<&str>) -> Option<&'a Value> {
    let key = match kind {
        Kind::Collection => "musicPlaylistShelfContinuation",
        Kind::Radio => "playlistPanelContinuation",
        Kind::Discography(_) => "gridContinuation",
    };
    let classic = data["continuationContents"].get(key).filter(|p| p["contents"].is_array()
        || (matches!(kind, Kind::Discography(_)) && p["items"].is_array()));
    let mut found: Vec<&Value> = classic.into_iter().collect();
    for envelope in ["onResponseReceivedActions", "onResponseReceivedEndpoints"] {
        if let Some(actions) = data[envelope].as_array() {
            for action in actions {
                if let Some(append) = action.get("appendContinuationItemsAction").filter(|p| p["continuationItems"].is_array()) {
                    found.push(append);
                }
            }
        }
    }
    if found.len() != 1 { return None; }
    let panel = found[0];
    if target.is_some_and(|expected| panel["targetId"].as_str().is_some_and(|actual| actual != expected)) {
        return None;
    }
    let items = page_items(panel, false, kind).as_array()?;
    if items.len() > 500 || !items.iter().all(|row| {
        if row.get("continuationItemRenderer").is_some() { return true; }
        match kind {
            Kind::Collection => row.get("musicResponsiveListItemRenderer").is_some() || row.get("musicTwoRowItemRenderer").is_some(),
            Kind::Radio => row.get("playlistPanelVideoRenderer").is_some() || row.get("playlistPanelVideoWrapperRenderer").is_some(),
            Kind::Discography(_) => release_row(row),
        }
    }) { return None; }
    Some(panel)
}

fn next_token(panel: &Value, kind: Kind, first: bool) -> Option<String> {
    let mut candidates = HashSet::new();
    let mut invalid = false;
    let mut add = |value: &Value| {
        if value.is_null() { return; }
        if let Some(token) = value.as_str().filter(|s| !s.is_empty() && s.len() <= MAX_TOKEN
            && s.bytes().all(|b| b.is_ascii_graphic())) {
            candidates.insert(token.to_owned());
        } else { invalid = true; }
    };
    if let Some(continuations) = panel["continuations"].as_array() {
        for item in continuations {
            add(&item["nextContinuationData"]["continuation"]);
            if kind == Kind::Radio { add(&item["nextRadioContinuationData"]["continuation"]); }
            add(&item["continuationEndpoint"]["continuationCommand"]["token"]);
        }
    }
    if let Some(last) = page_items(panel, first, kind).as_array().and_then(|items| items.last()) {
        add(&last["continuationItemRenderer"]["continuationEndpoint"]["continuationCommand"]["token"]);
    }
    if invalid || candidates.len() != 1 { return None; }
    candidates.into_iter().next()
}

#[cfg(test)]
mod tests {
    use super::*;
    const A: &str = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    const B: &str = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    fn shelf(token: &str) -> Value {
        json!({"contents":{"sectionListRenderer":{"contents":[
            {"musicShelfRenderer":{"contents":[],"continuations":[{"nextContinuationData":{"continuation":"unrelated"}}]}},
            {"musicPlaylistShelfRenderer":{"targetId":"owned","contents":[{"musicResponsiveListItemRenderer":{}}],
                "continuations":[{"nextContinuationData":{"continuation":token}}]}}
        ]}}})
    }
    fn continuation(token: &str) -> Value {
        json!({"onResponseReceivedActions":[{"appendContinuationItemsAction":{
            "targetId":"owned","continuationItems":[{"musicResponsiveListItemRenderer":{}},
                {"continuationItemRenderer":{"continuationEndpoint":{"continuationCommand":{"token":token}}}}]
        }}]})
    }
    #[test]
    fn scoped_collection_uses_only_owned_provider_token_and_stops_repeats() {
        let mut pages = MusicPages::default();
        assert!(pages.begin("page-next", "provider-token").is_err());
        let initial = pages.begin("page-open", &format!("{A}\ncollection\nVLfixture")).unwrap();
        assert!(pages.begin("page-next", A).is_err());
        assert_eq!(pages.complete(initial, Ok(shelf("first"))).unwrap()["more"], true);
        let next = pages.begin("page-next", A).unwrap();
        assert_eq!(next.token.as_deref(), Some("first"));
        assert!(pages.begin("page-next", B).is_err());
        assert!(pages.begin("page-next", A).is_err());
        let result = pages.complete(next, Ok(continuation("first"))).unwrap();
        assert_eq!(result["rows"].as_array().unwrap().len(), 1);
        assert_eq!(result["more"], false);
        assert!(pages.begin("page-next", A).is_err());
    }
    #[test]
    fn cancelled_and_replaced_scopes_cannot_commit_late_responses() {
        let mut pages = MusicPages::default();
        let old = pages.begin("page-open", &format!("{A}\ncollection\nVLold")).unwrap();
        pages.stop(A);
        let fresh = pages.begin("page-open", &format!("{A}\ncollection\nVLnew")).unwrap();
        assert!(pages.complete(old, Ok(shelf("old"))).is_err());
        assert_eq!(pages.complete(fresh, Ok(shelf("new"))).unwrap()["more"], true);
        let pending = pages.begin("page-next", A).unwrap();
        pages.clear();
        assert!(pages.complete(pending, Ok(continuation("late"))).is_err());
        assert!(pages.begin("page-next", A).is_err());
    }
    #[test]
    fn radio_is_scoped_to_primary_queue_and_next_endpoint() {
        let mut pages = MusicPages::default();
        assert!(pages.begin("page-open", &format!("{A}\nradio\nRDAMVMabcdefghijk")).is_err());
        let initial = pages.begin("page-open", &format!("{A}\nradio\nabcdefghijk")).unwrap();
        let response = json!({"contents":{"singleColumnMusicWatchNextResultsRenderer":{"tabbedRenderer":{"watchNextTabbedResultsRenderer":{"tabs":[
            {"tabRenderer":{"content":{"musicQueueRenderer":{"content":{"playlistPanelRenderer":{"contents":[{"playlistPanelVideoRenderer":{}}],
                "continuations":[{"nextRadioContinuationData":{"continuation":"radio-one"}}]}}}}}}
        ]}}}}});
        assert_eq!(pages.complete(initial, Ok(response)).unwrap()["more"], true);
        let next = pages.begin("page-next", A).unwrap();
        assert_eq!(next.kind, Kind::Radio);
        assert_eq!(next.seed, "abcdefghijk");
        assert_eq!(next.token.as_deref(), Some("radio-one"));
        let wrong = continuation("collection-only");
        let done = pages.complete(next, Ok(wrong)).unwrap();
        assert_eq!(done["more"], false);
        assert_eq!(done["rows"], json!([]));
    }
    #[test]
    fn limits_and_retry_do_not_advance_cursor_on_failure() {
        let mut pages = MusicPages::default();
        let initial = pages.begin("page-open", &format!("{A}\ncollection\nVLfixture")).unwrap();
        pages.complete(initial, Ok(shelf("one"))).unwrap();
        let next = pages.begin("page-next", A).unwrap();
        assert!(pages.complete(next, Err("offline")).is_err());
        for i in 1..MAX_PAGES {
            let next = pages.begin("page-next", A).unwrap();
            let result = pages.complete(next, Ok(continuation(&format!("token-{i}")))).unwrap();
            assert_eq!(result["more"], i + 1 < MAX_PAGES);
        }
        assert!(pages.begin("page-next", A).is_err());
    }
    fn artist_profile(albums: &str, singles: &str) -> Value {
        let carousel = |title: &str, params: &str| json!({"musicCarouselShelfRenderer":{"header":{"musicCarouselShelfBasicHeaderRenderer":{
            "title":{"runs":[{"text":title}]},
            "moreContentButton":{"buttonRenderer":{"navigationEndpoint":{"browseEndpoint":{
                "browseId":"MPADUCfixture","params":params,
                "browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_ARTIST_DISCOGRAPHY"}}
            }}}}
        }},"contents":[] }});
        json!({"contents":{"singleColumnBrowseResultsRenderer":{"tabs":[{"tabRenderer":{"content":{"sectionListRenderer":{"contents":[
            carousel("Albums",albums),carousel("Singles & EPs",singles),carousel("Recommended albums","unrelated")
        ]}}}}]}}})
    }
    fn release_grid(token: &str) -> Value {
        json!({"_tsugiDiscographyTarget":{"browseId":"MPADUCfixture","params":"albums%3D"},
            "contents":{"singleColumnBrowseResultsRenderer":{"tabs":[{"tabRenderer":{"content":{"sectionListRenderer":{"contents":[
                {"gridRenderer":{"targetId":"discography","items":[{"musicTwoRowItemRenderer":{}}],
                    "continuations":[{"nextContinuationData":{"continuation":token}}]}}
            ]}}}}]}}})
    }
    #[test]
    fn discography_uses_only_the_named_artist_endpoint_and_rejects_untrusted_inputs() {
        let data=artist_profile("albums%3D","singles%3D");
        assert_eq!(discography_target(&data,"UCfixture",ReleaseSection::Albums).unwrap().params,"albums%3D");
        assert_eq!(discography_target(&data,"UCfixture",ReleaseSection::Singles).unwrap().params,"singles%3D");
        assert!(discography_target(&data,"UCfixture",ReleaseSection::Compilations).is_none());
        assert!(discography_target(&artist_profile("albums&other=bad","singles"),"UCfixture",ReleaseSection::Albums).is_none());
        let mut pages=MusicPages::default();
        assert!(pages.begin("page-open",&format!("{A}\ndiscography-albums\nMPADUCfixture")).is_err());
        assert!(pages.begin("page-open",&format!("{A}\ndiscography-albums\nUCfixture\ncaller-params")).is_err());
        let initial=pages.begin("page-open",&format!("{A}\ndiscography-albums\nUCfixture")).unwrap();
        let data=pages.complete(initial,Ok(release_grid("grid%3D"))).unwrap();
        assert_eq!(data["rows"].as_array().unwrap().len(),1);
        assert!(data.get("_tsugiDiscographyTarget").is_none());
        assert!(data.get("contents").is_none());
        assert_eq!(data["more"],true);
        let work=pages.begin("page-next",A).unwrap();
        assert!(work.classic_grid);
        assert_eq!(work.discography.as_ref().unwrap().params,"albums%3D");
        let wrong=json!({"onResponseReceivedActions":[{"appendContinuationItemsAction":{"targetId":"recommendations","continuationItems":[{"musicTwoRowItemRenderer":{}}]}}]});
        assert!(pages.complete(work,Ok(wrong)).is_err());
        let work=pages.begin("page-next",A).unwrap();
        let result=pages.complete(work,Ok(json!({"continuationContents":{"gridContinuation":{"items":[{"musicTwoRowItemRenderer":{}}]}}}))).unwrap();
        assert_eq!(result["rows"].as_array().unwrap().len(),1);
        assert_eq!(result["more"],false);
        assert!(pages.begin("page-next",A).is_err());
    }

}
