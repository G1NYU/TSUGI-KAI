//! Metadata-only validation for NuvioDesktop-style repositories.
//! Never fetch or execute a scraper here. The eventual install review must
//! separately authorize exact script bytes and origins; DNS/redirect and OS
//! sandbox enforcement belong to the future isolated network/worker boundary.
use super::{text_valid, MANIFEST_LIMIT};
use serde::Deserialize;
use std::collections::BTreeSet;
use url::{Host, Url};

const MAX_SCRAPERS: usize = 128;
const MAX_FILENAME: usize = 2048;

#[derive(Deserialize)]
pub(super) struct Repository {
    pub(super) name: String,
    pub(super) version: String,
    description: Option<String>,
    author: Option<String>,
    pub(super) scrapers: Vec<Scraper>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Scraper {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) version: String,
    filename: String,
    description: Option<String>,
    pub(super) supported_types: Option<Vec<String>>,
    pub(super) supported_platforms: Option<Vec<String>>,
    pub(super) disabled_platforms: Option<Vec<String>>,
    content_language: Option<Vec<String>>,
    pub(super) enabled: Option<bool>,
    pub(super) has_settings: Option<bool>,
}

fn optional_text(value: &Option<String>, max: usize) -> bool {
    value.as_ref().is_none_or(|text| text.len() <= max && !text.chars().any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t')))
}

fn tags_valid(tags: &Option<Vec<String>>) -> bool {
    tags.as_ref().is_none_or(|values| values.len() <= 64
        && values.iter().all(|value| text_valid(value, 64)))
}

fn script_path_valid(path: &str) -> bool {
    !path.is_empty() && path.split('/').all(|part| !part.is_empty()
        && !matches!(part, "." | "..")
        && part.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~')))
}

// URL syntax is only an admission check, never a proof of a public address.
fn public_https_shape(url: &Url) -> bool {
    let Some(Host::Domain(host)) = url.host() else { return false; };
    let host = host.trim_end_matches('.');
    url.scheme() == "https" && host.contains('.') && !host.ends_with(".localhost")
        && !host.ends_with(".local") && host != "localhost"
        && url.username().is_empty() && url.password().is_none()
        && url.fragment().is_none()
}

enum ScriptLocation<'a> { Absolute(Url), Relative(&'a str) }

fn script_location(filename: &str) -> Option<ScriptLocation<'_>> {
    if filename.is_empty() || filename.len() > MAX_FILENAME
        || filename.chars().any(|c| c.is_whitespace() || c.is_control())
        || filename.contains('\\') { return None; }
    if let Some(rest) = filename.strip_prefix("https://") {
        // Validate the original path before Url can normalize dot segments.
        let (_, raw_path) = rest.split_once('/')?;
        let path = raw_path.split_once('?').map_or(raw_path, |(path, _)| path);
        if !script_path_valid(path) { return None; }
        let url = Url::parse(filename).ok()?;
        return public_https_shape(&url).then_some(ScriptLocation::Absolute(url));
    }
    // Nuvio accepts a repository-relative filename, including an optional
    // leading slash. It is relative to the manifest directory, not host root.
    let path = filename.strip_prefix('/').unwrap_or(filename);
    script_path_valid(path).then_some(ScriptLocation::Relative(path))
}

fn resolve_script(location: ScriptLocation<'_>, manifest: &Url) -> Option<Url> {
    if !public_https_shape(manifest) || !manifest.path().ends_with("/manifest.json") {
        return None;
    }
    match location {
        // An external HTTPS origin is metadata only and must be separately
        // authorized by the future install review before fetching bytes.
        ScriptLocation::Absolute(url) => Some(url),
        ScriptLocation::Relative(path) => {
            let mut base = manifest.clone();
            base.set_query(None);
            let url = base.join(path).ok()?;
            (public_https_shape(&url) && url.origin() == base.origin()).then_some(url)
        }
    }
}

impl Scraper {
    #[cfg(windows)]
    pub(super) fn source_url(&self, manifest: &Url) -> Option<Url> {
        resolve_script(script_location(&self.filename)?, manifest)
    }
}

fn source_valid(filename: &str, manifest: Option<&Url>) -> bool {
    let Some(location) = script_location(filename) else { return false; };
    manifest.is_none_or(|base| resolve_script(location, base).is_some())
}

/// The diagnostic path can validate without an endpoint. A real manifest
/// request must also resolve every filename relative to its actual URL.
pub(super) fn valid(bytes: &[u8], manifest: Option<&Url>) -> bool {
    parse_validated(bytes, manifest).is_some()
}

pub(super) fn parse_validated(bytes: &[u8], manifest: Option<&Url>) -> Option<Repository> {
    if bytes.is_empty() || bytes.len() > MANIFEST_LIMIT { return None; }
    let repo = serde_json::from_slice::<Repository>(bytes).ok()?;
    if !text_valid(&repo.name, 256) || !text_valid(&repo.version, 64)
        || !optional_text(&repo.description, 4096) || !optional_text(&repo.author, 256)
        || repo.scrapers.is_empty() || repo.scrapers.len() > MAX_SCRAPERS {
        return None;
    }
    let mut ids = BTreeSet::new();
    let valid = repo.scrapers.iter().all(|row| {
        // Source enablement is metadata only; TSUGI must never auto-enable it.
        let _ = (row.enabled, row.has_settings);
        text_valid(&row.id, 128) && row.id.bytes().all(|b| b.is_ascii_alphanumeric()
            || matches!(b, b'-' | b'_' | b'.')) && !matches!(row.id.as_str(), "." | "..")
            && ids.insert(row.id.as_str())
            && text_valid(&row.name, 256) && text_valid(&row.version, 64)
            && optional_text(&row.description, 4096)
            && tags_valid(&row.supported_types) && tags_valid(&row.supported_platforms)
            && tags_valid(&row.disabled_platforms) && tags_valid(&row.content_language)
            && source_valid(&row.filename, manifest)
    });
    valid.then_some(repo)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn scraper(id: &str, filename: &str) -> serde_json::Value {
        json!({"id":id,"name":"Fixture","version":"1.0","filename":filename,
               "supportedTypes":["movie","tv"],"supportedPlatforms":["desktop","windows"]})
    }
    fn repository(rows: Vec<serde_json::Value>) -> Vec<u8> {
        serde_json::to_vec(&json!({"name":"Fixture repository","version":"1","scrapers":rows})).unwrap()
    }
    #[test]
    fn validates_metadata_and_resolves_only_reviewable_https_paths() {
        let manifest = Url::parse("https://example.org/repo/manifest.json?fixture=1").unwrap();
        let rows = vec![scraper("one","providers/one.js"),scraper("two","/two.js"),
            scraper("three","https://cdn.example.org/scripts/three.js")];
        assert!(valid(&repository(rows), Some(&manifest)));
        assert_eq!(resolve_script(script_location("providers/one.js").unwrap(),&manifest).unwrap().as_str(),
            "https://example.org/repo/providers/one.js");
        assert_eq!(resolve_script(script_location("/two.js").unwrap(),&manifest).unwrap().as_str(),
            "https://example.org/repo/two.js");
        for path in ["../other.js","a/../other.js","%2e%2e/a.js","//other.example.org/x.js",
            "a\\b.js","http://example.org/a.js","file:///tmp/a.js","https://127.0.0.1/a.js",
            "https://localhost/a.js","https://host.local/a.js","https://user@example.org/a.js",
            "https://example.org/a/../b.js","https://example.org/%2e%2e/a.js",
            "https://example.org/a.js#fragment","a.js?token=fixture",""] {
            assert!(!valid(&repository(vec![scraper("one",path)]), Some(&manifest)), "{path}");
        }
    }
    #[test]
    fn rejects_duplicate_id_invalid_types_and_unbounded_inputs() {
        assert!(!valid(&repository(vec![scraper("same","a.js"),scraper("same","b.js")]), None));
        assert!(!valid(&repository(vec![]),None));
        assert!(!valid(&repository((0..=MAX_SCRAPERS).map(|i|scraper(&format!("id{i}"),"a.js")).collect()),None));
        assert!(!valid(&vec![b' '; MANIFEST_LIMIT+1],None));
        let duplicate = br#"{"name":"first","name":"second","version":"1","scrapers":[{"id":"a","name":"A","version":"1","filename":"a.js"}]}"#;
        assert!(!valid(duplicate,None));
        let wrong_type = br#"{"name":"Fixture","version":"1","scrapers":[{"id":"a","name":"A","version":"1","filename":"a.js","supportedPlatforms":true}]}"#;
        assert!(!valid(wrong_type,None));
        assert!(valid(br#"{"name":"Fixture","version":"1","scrapers":[{"id":"a","name":"A","version":"1","filename":"a.js"}]}"#,None));
    }
}
