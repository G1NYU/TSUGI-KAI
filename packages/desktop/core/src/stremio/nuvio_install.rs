//! Native Nuvio repository/source acquisition and disabled revision storage.
//! The profile actor owns the transient stages and commits approved bytes to
//! its existing protected snapshot. Never execute, auto-enable, fetch updates,
//! accept renderer-supplied code, or expose source bytes in display summaries.
use super::{
    nuvio_broker::{self, Broker},
    nuvio_repository::{self, Scraper},
    nuvio_review::{fingerprint, Invocation, Permit, Review, Revocation, Target},
    Result,
};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeSet, num::NonZeroU32, sync::atomic::{AtomicBool, Ordering}, time::{Duration, Instant}};
use url::Url;

const STAGE_TTL: Duration = Duration::from_secs(300);
const MAX_INSTALLED: usize = 24;
const MAX_SAVED_BYTES: usize = 768 * 1024;

fn live(cancelled: &AtomicBool) -> Result<()> {
    if cancelled.load(Ordering::Acquire) { Err("nuvio-install-cancelled") } else { Ok(()) }
}
fn canonical(raw: &str) -> Result<Url> {
    let url = nuvio_broker::https_url(raw).ok_or("nuvio-install-url")?;
    if url.as_str() != raw || url.query().is_some() { return Err("nuvio-install-url"); }
    Ok(url)
}
fn manifest_url(raw: &str) -> Result<Url> {
    let url = canonical(raw)?;
    if !url.path().ends_with("/manifest.json") { return Err("nuvio-install-url"); }
    Ok(url)
}
fn fetch_exact(url: &Url, cancelled: &AtomicBool) -> Result<Vec<u8>> {
    live(cancelled)?;
    let origin = url.origin().ascii_serialization();
    Broker::from_reviewed_origins(&[origin.as_str()])?.get(url.as_str(), cancelled)
}
fn current(expected: NonZeroU32, active: u32, created: Instant, cancelled: &AtomicBool) -> Result<()> {
    live(cancelled)?;
    if expected.get() != active { return Err("nuvio-install-profile"); }
    if created.elapsed() >= STAGE_TTL { return Err("nuvio-install-expired"); }
    Ok(())
}
fn platform_matches(tags: &Option<Vec<String>>) -> bool {
    tags.as_ref().is_some_and(|rows| rows.iter().any(|tag|
        ["desktop", "jvm", "windows"].iter().any(|platform| tag.eq_ignore_ascii_case(platform))))
}
fn supported_types(row: &Scraper) -> Vec<&'static str> {
    let Some(types) = &row.supported_types else { return vec!["movie", "tv"]; };
    ["movie", "tv"].into_iter().filter(|kind| types.iter().any(|tag| {
        tag.eq_ignore_ascii_case(kind) || (*kind == "tv" && ["series","show","other"].iter().any(|alias| tag.eq_ignore_ascii_case(alias)))
    })).collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScraperSummary {
    id: String,
    name: String,
    version: String,
    source_origin: Option<String>,
    supported_types: Vec<&'static str>,
    eligible: bool,
    has_settings: bool,
}

struct Candidate {
    summary: ScraperSummary,
    url: Option<Url>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositorySummary<'a> {
    name: &'a str,
    version: &'a str,
    scrapers: Vec<&'a ScraperSummary>,
}

pub struct RepositoryReview {
    profile: NonZeroU32,
    manifest: Url,
    name: String,
    version: String,
    candidates: Vec<Candidate>,
    created: Instant,
}

impl RepositoryReview {
    /// An explicit native manifest request. No script requests occur here.
    pub fn fetch(profile: u32, raw: &str, cancelled: &AtomicBool) -> Result<Self> {
        Self::fetch_with(profile, raw, cancelled, fetch_exact)
    }
    fn fetch_with(profile: u32, raw: &str, cancelled: &AtomicBool,
        fetcher: impl FnOnce(&Url, &AtomicBool) -> Result<Vec<u8>>) -> Result<Self> {
        let profile = NonZeroU32::new(profile).ok_or("nuvio-install-profile")?;
        let manifest = manifest_url(raw)?;
        let created = Instant::now();
        live(cancelled)?;
        let bytes = fetcher(&manifest, cancelled)?;
        current(profile, profile.get(), created, cancelled)?;
        let repo = nuvio_repository::parse_validated(&bytes, Some(&manifest)).ok_or("nuvio-install-manifest")?;
        let candidates = repo.scrapers.into_iter().map(|row| {
            // Mirror NuvioDesktop desktop/jvm/windows platform matching,
            // but never honor the remote default-enabled value as consent.
            let supported = row.supported_platforms.as_ref().is_none_or(|rows| rows.is_empty())
                || platform_matches(&row.supported_platforms);
            let types = supported_types(&row);
            let url = row.source_url(&manifest).and_then(|url| canonical(url.as_str()).ok());
            let version_valid = row.version.trim() == row.version;
            let eligible = supported && !platform_matches(&row.disabled_platforms)
                && row.enabled != Some(false) && !types.is_empty() && version_valid && url.is_some();
            let summary = ScraperSummary {
                id: row.id, name: row.name, version: row.version,
                source_origin: url.as_ref().map(|url| url.origin().ascii_serialization()),
                supported_types: types, eligible, has_settings: row.has_settings.unwrap_or(false),
            };
            Candidate { summary, url }
        }).collect();
        Ok(Self { profile, manifest, name: repo.name, version: repo.version, candidates, created })
    }
    pub(super) fn expired(&self) -> bool { self.created.elapsed() >= STAGE_TTL }
    pub fn summary(&self) -> RepositorySummary<'_> {
        RepositorySummary { name: &self.name, version: &self.version,
            scrapers: self.candidates.iter().map(|row| &row.summary).collect() }
    }
    /// Called only following an explicit native selection and exact origin
    /// confirmation. Consumes the reviewed manifest; never follows a URL
    /// supplied by a scraper, auto-downloads its siblings or starts a worker.
    pub fn stage(self, active: u32, scraper_id: &str, confirmed_origin: &str,
        cancelled: &AtomicBool) -> Result<PreparedRevision> {
        self.stage_with(active, scraper_id, confirmed_origin, cancelled, fetch_exact)
    }
    fn stage_with(self, active: u32, scraper_id: &str, confirmed_origin: &str,
        cancelled: &AtomicBool, fetcher: impl FnOnce(&Url, &AtomicBool) -> Result<Vec<u8>>) -> Result<PreparedRevision> {
        current(self.profile, active, self.created, cancelled)?;
        let row = self.candidates.into_iter().find(|row| row.summary.id == scraper_id)
            .ok_or("nuvio-install-selection")?;
        if !row.summary.eligible { return Err("nuvio-install-unsupported"); }
        let url = row.url.ok_or("nuvio-install-url")?;
        if row.summary.source_origin.as_deref() != Some(confirmed_origin) { return Err("nuvio-install-origin"); }
        let bytes = fetcher(&url, cancelled)?;
        current(self.profile, active, self.created, cancelled)?;
        let source = String::from_utf8(bytes).map_err(|_| "nuvio-install-source")?;
        let digest = fingerprint(&source)?;
        if source.trim().is_empty() || source.contains('\0') { return Err("nuvio-install-source"); }
        Ok(PreparedRevision { profile: self.profile, manifest: self.manifest, repository_name: self.name,
            repository_version: self.version, source_url: url, summary: row.summary, source, digest, created: Instant::now() })
    }
}

pub struct PreparedRevision {
    profile: NonZeroU32,
    manifest: Url,
    repository_name: String,
    repository_version: String,
    source_url: Url,
    summary: ScraperSummary,
    source: String,
    digest: [u8; 32],
    created: Instant,
}
fn hex(digest: &[u8; 32]) -> String {
    digest.iter().map(|b| format!("{b:02x}")).collect()
}
impl PreparedRevision {
    pub(super) fn expired(&self) -> bool { self.created.elapsed() >= STAGE_TTL }
    /// No raw JS, private endpoint path, headers or secrets cross this view.
    pub fn summary(&self) -> serde_json::Value {
        serde_json::json!({"repositoryName":self.repository_name,"repositoryVersion":self.repository_version,
            "scraper":self.summary,"sha256":hex(&self.digest),"sourceBytes":self.source.len(),
            "activationAvailable":false})
    }
    /// Stage is consumed exactly once. This method is not UI consent by
    /// itself; a native actor must bind it to a real confirmation and current
    /// profile, and keep execution unavailable until production gates pass.
    pub fn approve(self, active: u32, confirmed_sha256: &str, origins: &[&str],
        cancelled: &AtomicBool) -> Result<ApprovedRevision> {
        current(self.profile, active, self.created, cancelled)?;
        if hex(&self.digest) != confirmed_sha256 { return Err("nuvio-install-revision"); }
        if !origins.is_empty() { Broker::from_reviewed_origins(origins)?; }
        Ok(ApprovedRevision { staged: self, origins: origins.iter().map(|origin| (*origin).to_owned()).collect() })
    }
}

/// Volatile reviewed bytes. Only the native actor can consume them into a
/// disabled installed revision. The production execution gate is still shut.
pub struct ApprovedRevision {
    staged: PreparedRevision,
    origins: Vec<String>,
}
impl ApprovedRevision {
    /// Construct the existing one-use invocation permit for the exact title
    /// and revision. No worker or network request is started by this method.
    pub fn invocation(&self, active: u32, target: Target, cancelled: &AtomicBool)
        -> Result<(Invocation, Permit, Revocation)> {
        current(self.staged.profile, active, self.staged.created, cancelled)?;
        if !self.staged.summary.supported_types.contains(&target.media_type()) {
            return Err("nuvio-install-unsupported");
        }
        let scope = Invocation::new(active, self.staged.manifest.as_str(), &self.staged.summary.id,
            &self.staged.summary.version, target)?;
        let origins: Vec<_> = self.origins.iter().map(String::as_str).collect();
        let (review, revoke) = Review::from_native_review(scope.clone(), &self.staged.source, &origins)?;
        let permit = review.start(&scope, self.staged.source.clone())?;
        Ok((scope, permit, revoke))
    }
}


impl ApprovedRevision {
    fn into_saved(self, active: u32, plugin_id: u32, cancelled: &AtomicBool) -> Result<SavedRevision> {
        current(self.staged.profile, active, self.staged.created, cancelled)?;
        let stage = self.staged;
        let row = SavedRevision {
            plugin_id, profile_id: active,
            manifest: stage.manifest.as_str().to_owned(),
            repository_name: stage.repository_name, repository_version: stage.repository_version,
            scraper_id: stage.summary.id, name: stage.summary.name, version: stage.summary.version,
            source_url: stage.source_url.as_str().to_owned(),
            supported_types: stage.summary.supported_types.into_iter().map(str::to_owned).collect(),
            has_settings: stage.summary.has_settings,
            origins: self.origins, sha256: hex(&stage.digest), source: stage.source,
        };
        row.validate(active)?;
        Ok(row)
    }
}

/// Native snapshot field only. Do not serialize this type into a response,
/// portable export, log, or worker input. There is deliberately no enabled
/// field or method that constructs a runtime permit from stored state yet.
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct SavedRevision {
    plugin_id: u32,
    profile_id: u32,
    manifest: String,
    repository_name: String,
    repository_version: String,
    scraper_id: String,
    name: String,
    version: String,
    source_url: String,
    supported_types: Vec<String>,
    has_settings: bool,
    origins: Vec<String>,
    sha256: String,
    source: String,
}
impl SavedRevision {
    pub(super) fn id(&self) -> u32 { self.plugin_id }
    fn validate(&self, active: u32) -> Result<()> {
        if self.plugin_id == 0 || self.profile_id != active || active == 0
            || !super::text_valid(&self.repository_name, 256)
            || !super::text_valid(&self.repository_version, 64)
            || !super::text_valid(&self.name, 256)
            || self.source.trim().is_empty() || self.source.contains('\0')
            || hex(&fingerprint(&self.source)?) != self.sha256
            || self.supported_types.is_empty() || self.supported_types.len() > 2
            || self.supported_types.iter().any(|kind| !matches!(kind.as_str(), "movie" | "tv"))
            || self.supported_types.iter().collect::<BTreeSet<_>>().len() != self.supported_types.len()
        { return Err("nuvio-install-revision"); }
        manifest_url(&self.manifest)?;
        canonical(&self.source_url)?;
        // Reuse the exact invocation revision grammar. The placeholder target
        // is validated and discarded; this never constructs a permit.
        Invocation::new(active, &self.manifest, &self.scraper_id, &self.version,
            Target::new("1", "movie", None, None)?)?;
        let origins: Vec<_> = self.origins.iter().map(String::as_str).collect();
        if !origins.is_empty() { Broker::from_reviewed_origins(&origins)?; }
        Ok(())
    }
    fn summary(&self) -> serde_json::Value {
        // Already validated on admission and restore. No endpoint paths,
        // query values, source text or arbitrary provider headers leave.
        serde_json::json!({
            "pluginId":self.plugin_id, "repositoryName":self.repository_name,
            "repositoryVersion":self.repository_version, "scraperId":self.scraper_id,
            "name":self.name, "version":self.version, "sha256":self.sha256,
            "sourceBytes":self.source.len(), "supportedTypes":self.supported_types,
            "sourceOrigin":canonical(&self.source_url).ok().map(|url|url.origin().ascii_serialization()),
            "repositoryOrigin":manifest_url(&self.manifest).ok().map(|url|url.origin().ascii_serialization()),
            "approvedOrigins":self.origins, "hasSettings":self.has_settings, "enabled":false
        })
    }
}

/// Small, profile-local disabled collection. The actor clones the snapshot
/// and commits to memory only after the encrypted store succeeds.
#[derive(Clone, Default)]
pub(super) struct Installations {
    rows: Vec<SavedRevision>,
}
impl Installations {
    pub(super) fn saved(&self) -> Vec<SavedRevision> { self.rows.clone() }
    pub(super) fn restore(profile: u32, rows: Vec<SavedRevision>) -> Result<Self> {
        if rows.len() > MAX_INSTALLED { return Err("nuvio-install-limit"); }
        let mut ids = BTreeSet::new();
        let mut identities = BTreeSet::new();
        for row in &rows {
            row.validate(profile)?;
            if !ids.insert(row.plugin_id) || !identities.insert((row.manifest.as_str(), row.scraper_id.as_str())) {
                return Err("nuvio-install-duplicate");
            }
        }
        // Bound escaped JSON too, not just individual raw scripts. Six
        // profiles cannot consume the existing 16 MiB snapshot by themselves.
        if serde_json::to_vec(&rows).map_err(|_|"nuvio-install-revision")?.len() > MAX_SAVED_BYTES {
            return Err("nuvio-install-limit");
        }
        Ok(Self { rows })
    }
    pub(super) fn list(&self) -> serde_json::Value {
        serde_json::json!({"plugins":self.rows.iter().map(SavedRevision::summary).collect::<Vec<_>>(),
            "activationAvailable":false})
    }
    pub(super) fn install(&mut self, profile: u32, plugin_id: u32, revision: ApprovedRevision,
        replace_id: Option<u32>, cancelled: &AtomicBool) -> Result<serde_json::Value> {
        let row = revision.into_saved(profile, plugin_id, cancelled)?;
        let old = self.rows.iter().position(|old|old.manifest == row.manifest && old.scraper_id == row.scraper_id);
        let mut next = self.rows.clone();
        match (old, replace_id) {
            (None, None) => next.push(row),
            (Some(index), Some(id)) if self.rows[index].plugin_id == id => next[index] = row,
            (Some(_), None) => return Err("nuvio-install-duplicate"),
            _ => return Err("nuvio-install-replacement"),
        }
        *self = Self::restore(profile, next)?;
        Ok(self.list())
    }
    pub(super) fn remove(&mut self, id: u32) -> Result<serde_json::Value> {
        let index = self.rows.iter().position(|row|row.plugin_id == id).ok_or("nuvio-install-selection")?;
        self.rows.remove(index);
        Ok(self.list())
    }
}

#[cfg(test)]
pub(super) fn fixture_prepared(profile: u32, version: &str, code: &str) -> PreparedRevision {
    let cancel = AtomicBool::new(false);
    let bytes = serde_json::to_vec(&serde_json::json!({
        "name":"Synthetic repository","version":"1","scrapers":[
            {"id":"fixture","name":"Synthetic scraper","version":version,"filename":"private-fixture.js"}
        ]
    })).unwrap();
    RepositoryReview::fetch_with(profile, "https://example.org/repository/manifest.json", &cancel,
        |_,_|Ok(bytes)).unwrap()
        .stage_with(profile,"fixture","https://example.org",&cancel,|_,_|Ok(code.as_bytes().to_vec())).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    const MANIFEST: &str = "https://example.org/repository/manifest.json";
    const CODE: &str = "module.exports.getStreams = () => [];";
    fn manifest() -> Vec<u8> {
        br#"{"name":"Fixture","version":"1","scrapers":[
        {"id":"one","name":"Movie fixture","version":"1","filename":"plugins/one.js","supportedTypes":["movie"],"supportedPlatforms":["DESKTOP"],"enabled":true},
        {"id":"two","name":"TV fixture","version":"2","filename":"https://cdn.example.org/two.js","supportedTypes":["series"],"supportedPlatforms":["jvm"]},
        {"id":"three","name":"Disabled","version":"1","filename":"three.js","disabledPlatforms":["WINDOWS"]},
        {"id":"four","name":"Remote disabled","version":"1","filename":"four.js","enabled":false},
        {"id":"five","name":"Private","version":"1","filename":"https://cdn.example.org/five.js?key=fixture-private"},
        {"id":"six","name":"Defaults","version":"1","filename":"/six.js"},
        {"id":"seven","name":"Other platform","version":"1","filename":"seven.js","supportedPlatforms":["android"]}]}"#.to_vec()
    }
    fn repository(cancel: &AtomicBool) -> RepositoryReview {
        RepositoryReview::fetch_with(1, MANIFEST, cancel, |url, _| {
            assert_eq!(url.as_str(), MANIFEST);
            Ok(manifest())
        }).unwrap()
    }
    fn stage(cancel: &AtomicBool) -> PreparedRevision {
        repository(cancel).stage_with(1, "two", "https://cdn.example.org", cancel, |url, _| {
            assert_eq!(url.as_str(), "https://cdn.example.org/two.js");
            Ok(CODE.as_bytes().to_vec())
        }).unwrap()
    }
    #[test]
    fn preflight_uses_manifest_only_and_reports_platform_type_and_remote_disable() {
        let cancel = AtomicBool::new(false);
        let review = repository(&cancel);
        let summary = serde_json::to_value(review.summary()).unwrap();
        assert_eq!(summary["scrapers"][0]["eligible"], true);
        assert_eq!(summary["scrapers"][1]["supportedTypes"], serde_json::json!(["tv"]));
        for index in [2,3,4,6] { assert_eq!(summary["scrapers"][index]["eligible"], false); }
        assert_eq!(summary["scrapers"][5]["supportedTypes"], serde_json::json!(["movie","tv"]));
        assert!(!summary.to_string().contains("fixture-private"));
        assert!(!summary.to_string().contains("plugins/one.js"));
        assert_eq!(summary["scrapers"][1]["sourceOrigin"], "https://cdn.example.org");
        for invalid in ["http://example.org/manifest.json", "https://127.0.0.1/manifest.json",
            "https://example.org/manifest.json?key=fixture", "https://example.org/repository",
            "https://EXAMPLE.org/manifest.json"] {
            assert!(RepositoryReview::fetch_with(1, invalid, &cancel, |_,_| panic!("invalid fetch")).is_err());
        }
    }
    #[test]
    fn selection_checks_profile_origin_and_platform_before_any_source_fetch() {
        let cancel = AtomicBool::new(false);
        for (profile, id, origin) in [(2,"two","https://cdn.example.org"),
            (1,"two","https://example.org"),(1,"missing","https://example.org"),
            (1,"three","https://example.org"),(1,"five","https://cdn.example.org")] {
            assert!(repository(&cancel).stage_with(profile,id,origin,&cancel,|_,_| panic!("unapproved fetch")).is_err());
        }
        let mut review = repository(&cancel);
        review.created = Instant::now() - STAGE_TTL;
        assert!(review.stage_with(1,"two","https://cdn.example.org",&cancel,|_,_| panic!("expired fetch")).is_err());
        let review = repository(&cancel);
        cancel.store(true, Ordering::Release);
        assert!(review.stage_with(1,"two","https://cdn.example.org",&cancel,|_,_| panic!("cancelled fetch")).is_err());
    }
    #[test]
    fn rejects_invalid_oversized_and_cancelled_source_without_stage() {
        let cancel = AtomicBool::new(false);
        for bytes in [vec![], vec![0xff], vec![0;2], vec![b'x';32769], b" ".to_vec()] {
            assert!(repository(&cancel).stage_with(1,"two","https://cdn.example.org",&cancel,|_,_| Ok(bytes)).is_err());
        }
        let repo = repository(&cancel);
        assert!(repo.stage_with(1,"two","https://cdn.example.org",&cancel,|_,flag| {
            flag.store(true, Ordering::Release);
            Ok(CODE.as_bytes().to_vec())
        }).is_err());
    }
    #[test]
    fn exact_revision_and_reviewed_origins_required_and_source_not_serialized() {
        let cancel = AtomicBool::new(false);
        let prepared = stage(&cancel);
        let summary = prepared.summary();
        let digest = summary["sha256"].as_str().unwrap().to_owned();
        assert_eq!(digest.len(),64);
        assert!(!summary.to_string().contains(CODE));
        assert_eq!(summary["activationAvailable"],false);
        assert!(stage(&cancel).approve(2,&digest,&[],&cancel).is_err());
        assert!(stage(&cancel).approve(1,"wrong",&[],&cancel).is_err());
        assert!(stage(&cancel).approve(1,&digest,&["https://*.example.org"],&cancel).is_err());
        let revision = prepared.approve(1,&digest,&[],&cancel).unwrap();
        assert!(revision.invocation(2,Target::new("42","tv",Some(1),Some(2)).unwrap(),&cancel).is_err());
        assert!(revision.invocation(1,Target::new("42","movie",None,None).unwrap(),&cancel).is_err());
        let (scope, mut permit, revocation) = revision.invocation(1,Target::new("42","tv",Some(0),Some(2)).unwrap(),&cancel).unwrap();
        assert_eq!(permit.source(&scope).unwrap(),CODE);
        assert_eq!(permit.target(&scope).unwrap().season(),Some(0));
        assert_eq!(permit.get(&scope,"https://cdn.example.org/data").err(),Some("review-offline"));
        revocation.revoke();
        assert!(permit.admit(&scope,br#"{"version":1,"streams":[]}"#).is_err());
    }
}
