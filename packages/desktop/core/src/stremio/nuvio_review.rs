//! Development-only execution review boundary for the Nuvio worker probe.
//! Native callers must establish actual consent before constructing a review.
//! No renderer commands, persisted approvals, downloaded scripts or grants.
use super::{nuvio_broker::{self, Broker}, nuvio_result};
use sha2::{Digest, Sha256};
use std::{
    num::NonZeroU32,
    sync::{Arc, atomic::{AtomicBool, Ordering}},
    time::{Duration, Instant},
};

type Result<T> = std::result::Result<T, &'static str>;
const MAX_SOURCE: usize = 32_768;
const REVIEW_LIFETIME: Duration = Duration::from_secs(60);
const EXECUTION_LIFETIME: Duration = Duration::from_secs(30);

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Movie,
    Tv { season: u32, episode: NonZeroU32 },
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Target {
    tmdb_id: NonZeroU32,
    kind: Kind,
}
impl Target {
    pub fn new(tmdb: &str, kind: &str, season: Option<u32>, episode: Option<u32>) -> Result<Self> {
        let tmdb_id = tmdb.parse::<NonZeroU32>().map_err(|_| "review-target")?;
        if tmdb_id.to_string() != tmdb { return Err("review-target"); }
        let kind = match (kind, season, episode) {
            ("movie", None, None) => Kind::Movie,
            ("tv", Some(season), Some(episode)) =>
                Kind::Tv { season, episode: NonZeroU32::new(episode).ok_or("review-target")? },
            _ => return Err("review-target"),
        };
        Ok(Self { tmdb_id, kind })
    }
    pub fn tmdb_id(&self) -> String { self.tmdb_id.to_string() }
    pub fn media_type(&self) -> &'static str {
        match self.kind { Kind::Movie => "movie", Kind::Tv { .. } => "tv" }
    }
    pub fn season(&self) -> Option<u32> {
        match self.kind { Kind::Movie => None, Kind::Tv { season, .. } => Some(season) }
    }
    pub fn episode(&self) -> Option<u32> {
        match self.kind { Kind::Movie => None, Kind::Tv { episode, .. } => Some(episode.get()) }
    }
}

/// Exact identity taken from the trusted native supervisor's current state.
/// Not deserializable from script or renderer input. Local profile IDs are
/// convenience boundaries, not Windows account or filesystem isolation.
#[derive(Clone, PartialEq, Eq)]
pub struct Invocation {
    profile: NonZeroU32,
    manifest: String,
    scraper: String,
    version: String,
    target: Target,
}
impl Invocation {
    pub fn new(profile: u32, manifest: &str, scraper: &str, version: &str, target: Target) -> Result<Self> {
        let profile = NonZeroU32::new(profile).ok_or("review-profile")?;
        let url = nuvio_broker::https_url(manifest).ok_or("review-repository")?;
        if url.as_str() != manifest || url.query().is_some() || !url.path().ends_with("/manifest.json") {
            return Err("review-repository");
        }
        if scraper.is_empty() || scraper.len() > 128 || matches!(scraper, "." | "..")
            || !scraper.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
            || version.is_empty() || version.len() > 64 || version.trim() != version
            || version.chars().any(char::is_control) {
            return Err("review-revision");
        }
        Ok(Self { profile, manifest: manifest.to_owned(), scraper: scraper.to_owned(),
            version: version.to_owned(), target })
    }
    pub fn target(&self) -> &Target { &self.target }
}

pub(super) fn fingerprint(source: &str) -> Result<[u8; 32]> {
    if source.is_empty() || source.len() > MAX_SOURCE { return Err("review-source-limit"); }
    Ok(Sha256::digest(source.as_bytes()).into())
}

/// Independent revocation handle held by the native supervisor. Revocation
/// is permanent; a new explicit review is required after a scope change.
#[derive(Clone)]
pub struct Revocation(Arc<AtomicBool>);
impl Revocation {
    pub fn revoke(&self) { self.0.store(true, Ordering::Release); }
    pub fn is_revoked(&self) -> bool { self.0.load(Ordering::Acquire) }
}

/// A one-use, short-lived approval of exact source bytes and origins.
/// Only the trusted caller may establish whether consent was actually given.
/// There is intentionally no Serialize, Deserialize, Clone or Debug.
pub struct Review {
    invocation: Invocation,
    fingerprint: [u8; 32],
    origins: Vec<String>,
    issued: Instant,
    revocation: Revocation,
}
impl Review {
    pub fn from_native_review(invocation: Invocation, source: &str, origins: &[&str]) -> Result<(Self, Revocation)> {
        let fingerprint = fingerprint(source)?;
        // Empty means offline. Reuse the broker's exact origin validator.
        // The real broker session starts only when the review is consumed.
        if !origins.is_empty() { Broker::from_reviewed_origins(origins)?; }
        let revocation = Revocation(Arc::new(AtomicBool::new(false)));
        let review = Self { invocation, fingerprint, origins: origins.iter().map(|origin| (*origin).to_owned()).collect(),
            issued: Instant::now(), revocation: revocation.clone() };
        Ok((review, revocation))
    }

    pub fn start(self, current: &Invocation, source: String) -> Result<Permit> {
        if self.revocation.is_revoked() { return Err("review-revoked"); }
        if self.issued.elapsed() >= REVIEW_LIFETIME {
            self.revocation.revoke();
            return Err("review-expired");
        }
        if &self.invocation != current {
            self.revocation.revoke();
            return Err("review-scope-changed");
        }
        if fingerprint(&source).ok() != Some(self.fingerprint) {
            self.revocation.revoke();
            return Err("review-source-changed");
        }
        let origins: Vec<_> = self.origins.iter().map(String::as_str).collect();
        let broker = if origins.is_empty() { None } else { Some(Broker::from_reviewed_origins(&origins)?) };
        let permit = Permit { invocation: self.invocation, source, broker, started: Instant::now(),
            revocation: self.revocation };
        permit.ensure_current(current)?;
        Ok(permit)
    }
}

/// The supervisor must still terminate the actual child on revocation and
/// check current scope atomically when publishing future playback grants.
pub struct Permit {
    invocation: Invocation,
    source: String,
    broker: Option<Broker>,
    started: Instant,
    revocation: Revocation,
}
impl Permit {
    pub(super) fn revocation(&self)->Revocation{self.revocation.clone()}
    fn ensure_current(&self, current: &Invocation) -> Result<()> {
        if self.revocation.is_revoked() { return Err("review-revoked"); }
        if self.started.elapsed() >= EXECUTION_LIFETIME {
            self.revocation.revoke();
            return Err("review-expired");
        }
        if &self.invocation != current {
            self.revocation.revoke();
            return Err("review-scope-changed");
        }
        Ok(())
    }

    pub fn source(&self, current: &Invocation) -> Result<&str> {
        self.ensure_current(current)?;
        Ok(&self.source)
    }
    pub fn target(&self, current: &Invocation) -> Result<&Target> {
        self.ensure_current(current)?;
        Ok(self.invocation.target())
    }
    pub fn get(&mut self, current: &Invocation, url: &str) -> Result<Vec<u8>> {
        self.ensure_current(current)?;
        let result = self.broker.as_mut().ok_or("review-offline")?.get(url, &self.revocation.0);
        self.ensure_current(current)?;
        result
    }

    /// Consume the permit when reviewing the final bounded worker output.
    /// No playback grant or UI response is issued here.
    pub fn admit(self, current: &Invocation, bytes: &[u8]) -> Result<nuvio_result::Reply> {
        self.ensure_current(current)?;
        let result = nuvio_result::parse(bytes)?;
        self.ensure_current(current)?;
        Ok(result)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const CODE: &str = "module.exports.getStreams = () => [];";
    const REPLY: &[u8] = br#"{"version":1,"streams":[]}"#;
    fn scope(profile: u32, version: &str, episode: u32) -> Invocation {
        Invocation::new(profile, "https://example.invalid/repo/manifest.json", "fixture",
            version, Target::new("42", "tv", Some(0), Some(episode)).unwrap()).unwrap()
    }

    #[test]
    fn target_keeps_exact_movie_or_episode_identity() {
        for (id, kind, season, episode) in [
            ("0", "movie", None, None), ("042", "movie", None, None), ("+42", "movie", None, None),
            ("42", "movie", Some(1), Some(2)), ("42", "tv", None, Some(1)),
            ("42", "tv", Some(0), Some(0)), ("42", "anime", None, None),
        ] {
            assert!(Target::new(id, kind, season, episode).is_err());
        }
        let target = Target::new("42", "tv", Some(0), Some(7)).unwrap();
        assert_eq!(target.tmdb_id(), "42");
        assert_eq!(target.media_type(), "tv");
        assert_eq!(target.season(), Some(0));
        assert_eq!(target.episode(), Some(7));
        let target = Target::new("603", "movie", None, None).unwrap();
        assert_eq!(target.season(), None);
        assert_eq!(target.episode(), None);
    }

    #[test]
    fn refuses_invalid_repository_revision_and_profile() {
        let target = Target::new("42", "movie", None, None).unwrap();
        let valid = "https://example.invalid/repo/manifest.json";
        for invalid in ["https://example.invalid/repo/manifest.json?key=fixture",
            "https://example.invalid/repo/manifest.json#fixture", "https://127.0.0.1/repo/manifest.json",
            "https://example.invalid/repo/script.js", "http://example.invalid/repo/manifest.json"] {
            assert!(Invocation::new(1, invalid, "fixture", "1", target).is_err());
        }
        assert!(Invocation::new(0, valid, "fixture", "1", target).is_err());
        assert!(Invocation::new(1, valid, "../fixture", "1", target).is_err());
        assert!(Invocation::new(1, valid, "fixture", " ", target).is_err());
    }

    #[test]
    fn exact_bytes_and_scope_required_before_start() {
        let original = scope(1, "1", 7);
        for changed in [scope(2, "1", 7), scope(1, "2", 7), scope(1, "1", 8)] {
            let (review, revoke) = Review::from_native_review(original.clone(), CODE, &[]).unwrap();
            assert_eq!(review.start(&changed, CODE.into()).err(), Some("review-scope-changed"));
            assert!(revoke.is_revoked());
        }
        let (review, revoke) = Review::from_native_review(original.clone(), CODE, &[]).unwrap();
        assert_eq!(review.start(&original, format!("{CODE} ")).err(), Some("review-source-changed"));
        assert!(revoke.is_revoked());
        assert!(Review::from_native_review(original.clone(), "", &[]).is_err());
        assert!(Review::from_native_review(original.clone(), &"x".repeat(MAX_SOURCE+1), &[]).is_err());
        assert!(Review::from_native_review(original, CODE, &["https://*.example.invalid"]).is_err());
    }

    #[test]
    fn offline_permit_uses_reviewed_bytes_and_admits_one_final_reply() {
        let current = scope(1, "1", 7);
        let (review, revoke) = Review::from_native_review(current.clone(), CODE, &[]).unwrap();
        let mut permit = review.start(&current, CODE.into()).unwrap();
        assert!(!revoke.is_revoked());
        assert_eq!(permit.source(&current), Ok(CODE));
        assert_eq!(permit.target(&current).unwrap().episode(), Some(7));
        assert_eq!(permit.get(&current, "https://example.invalid/x").err(), Some("review-offline"));
        assert!(permit.admit(&current, REPLY).is_ok());
    }

    #[test]
    fn expiry_revocation_and_scope_switches_refuse_late_results() {
        let current = scope(1, "1", 7);
        let (mut review, revoke) = Review::from_native_review(current.clone(), CODE, &[]).unwrap();
        review.issued = Instant::now() - REVIEW_LIFETIME;
        assert_eq!(review.start(&current, CODE.into()).err(), Some("review-expired"));
        assert!(revoke.is_revoked());
        let (review, revoke) = Review::from_native_review(current.clone(), CODE, &[]).unwrap();
        revoke.revoke();
        assert_eq!(review.start(&current, CODE.into()).err(), Some("review-revoked"));
        let (review, revoke) = Review::from_native_review(current.clone(), CODE, &[]).unwrap();
        let mut permit = review.start(&current, CODE.into()).unwrap();
        permit.started = Instant::now() - EXECUTION_LIFETIME;
        assert_eq!(permit.admit(&current, REPLY).err(), Some("review-expired"));
        assert!(revoke.is_revoked());
        let (review, revoke) = Review::from_native_review(current.clone(), CODE, &[]).unwrap();
        let permit = review.start(&current, CODE.into()).unwrap();
        revoke.revoke();
        assert_eq!(permit.admit(&current, REPLY).err(), Some("review-revoked"));
        let (review, revoke) = Review::from_native_review(current.clone(), CODE, &[]).unwrap();
        let permit = review.start(&current, CODE.into()).unwrap();
        assert_eq!(permit.source(&scope(2, "1", 7)), Err("review-scope-changed"));
        assert_eq!(permit.admit(&current, REPLY).err(), Some("review-revoked"));
        assert!(revoke.is_revoked());
    }
}
