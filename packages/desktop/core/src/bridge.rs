//! Messages between the page and the shell.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::discord::Presence;
use crate::licenses::LicenseList;
use crate::now_playing::{self, MediaKey};
use crate::playback::{Change, Chapter, Load, PlayerState, Settings, Style, SubtitleLine, Track};

/// A narrow display mirror of the authoritative main Music player.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MusicFloatingSnapshot {
    pub epoch: u64,
    pub available: bool,
    pub title: String,
    pub artist: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub catalogue_artist: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub catalogue_album: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seek_theme: Option<MusicSeekTheme>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seek_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transport_theme: Option<MusicTransportTheme>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transport_accent: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub surface_theme: Option<MusicFrostedChoice>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub volume_theme: Option<MusicFrostedChoice>,
    pub artwork: Option<String>,
    pub paused: bool,
    pub loading: bool,
    pub duration: f64,
    pub position: f64,
    pub volume: f64,
    pub shuffle: bool,
    pub repeat: MusicFloatingRepeat,
    pub palette: MusicFloatingPalette,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MusicFloatingRepeat { Off, All, One }

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MusicSeekTheme {
    Pixel,
    Wave,
    #[serde(rename = "wave-line", alias = "phantom")]
    WaveLine,
    Regular,
    Dots,
    Ferric,
    Glass,
    Frosted,
    Splice,
    #[serde(rename = "kinetic-soundwave")]
    KineticSoundwave,
    #[serde(rename = "heatmap-energy-ribbon")]
    HeatmapEnergyRibbon,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MusicTransportTheme { Classic, Trace, Mercury, Keys, Halo, Split, Rocker, Clutch, Float, Prism, Inkline, Frosted }

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MusicFrostedChoice { Frosted }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MusicFloatingPalette {
    pub foreground: String,
    pub surface: String,
    pub canvas: String,
    pub panel: String,
    pub accent: String,
    pub accent_text: String,
    pub muted: String,
}

fn is_rgb_hex(color: &str) -> bool {
    color.len() == 7 && color.starts_with('#') && color.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)
}

impl MusicFloatingSnapshot {
    pub fn valid(&self) -> bool {
        self.epoch <= 9_007_199_254_740_991 && self.title.len() <= 2048 &&
        self.artist.len() <= 2048 &&
        [&self.catalogue_artist, &self.catalogue_album, &self.source_label].iter().all(|label|
            label.as_ref().is_none_or(|value| !value.trim().is_empty() && value.len() <= 2048)) &&
        self.seek_color.as_deref().is_none_or(is_rgb_hex) &&
        self.transport_accent.as_deref().is_none_or(is_rgb_hex) &&
        self.duration.is_finite() &&
        (0.0..=864000.0).contains(&self.duration) && self.position.is_finite() &&
        (0.0..=self.duration.max(0.0)).contains(&self.position) &&
        self.volume.is_finite() && (0.0..=1.0).contains(&self.volume) &&
        self.artwork.as_ref().is_none_or(|value| {
            value.len() <= 2048 && url::Url::parse(value).is_ok_and(|url| {
                url.scheme() == "https" && url.username().is_empty() &&
                url.password().is_none() && url.port().is_none() && url.query().is_none() &&
                url.fragment().is_none() && matches!(url.host_str(),
                    Some("i.ytimg.com" | "yt3.ggpht.com" | "lh3.googleusercontent.com" |
                    "lh4.googleusercontent.com" | "lh5.googleusercontent.com" | "lh6.googleusercontent.com" |
                    "i1.sndcdn.com" | "i2.sndcdn.com" | "i3.sndcdn.com" | "i4.sndcdn.com"))
            })
        }) && [&self.palette.foreground, &self.palette.surface, &self.palette.canvas,
            &self.palette.panel, &self.palette.accent, &self.palette.accent_text,
            &self.palette.muted].iter().all(|color| is_rgb_hex(color))
    }
}

/// Metadata-free state for the Windows thumbnail and notification area, owned by Music.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MusicTaskbarState {
    pub epoch: u64,
    pub paused: bool,
    pub loading: bool,
    pub next: bool,
    /// Elapsed track progress in 1/100ths of a percent; absent on unknown durations.
    #[serde(default)]
    pub progress: Option<u16>,
    #[serde(default)]
    pub volume_percent: Option<u8>,
}
impl MusicTaskbarState {
    pub fn valid(&self) -> bool {
        self.epoch <= 9_007_199_254_740_991
            && self.progress.is_none_or(|value| value <= 10_000)
            && self.volume_percent.is_none_or(|value| value <= 100)
    }
    pub fn allows(&self, action: &MusicFloatingAction) -> bool {
        self.valid() && !self.loading && match action {
            MusicFloatingAction::Toggle | MusicFloatingAction::Previous => true,
            MusicFloatingAction::Next => self.next,
            _ => false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct MusicDesktopPreferences {
    pub close_to_tray: bool,
    pub minimize_to_tray: bool,
    pub prevent_sleep: bool,
    pub hardware_acceleration: bool,
    pub previous_key: Option<char>,
    pub play_pause_key: Option<char>,
    pub next_key: Option<char>,
}
impl Default for MusicDesktopPreferences {
    fn default() -> Self {
        Self {
            close_to_tray: false, minimize_to_tray: false, prevent_sleep: false,
            hardware_acceleration: true, previous_key: None, play_pause_key: None, next_key: None,
        }
    }
}
impl MusicDesktopPreferences {
    pub fn keys(self) -> [Option<char>; 3] {
        [self.previous_key, self.play_pause_key, self.next_key]
    }

    pub fn valid(self) -> bool {
        let keys = self.keys();
        keys.iter().enumerate().all(|(index, key)| {
            key.is_none_or(|key| key.is_ascii_uppercase() && !keys[..index].contains(&Some(key)))
        })
    }
}

/// Only an opaque session grant accompanies these actions, never a path.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum MusicOriginalAction { Drag, Reveal }

/// No URLs, queue contents, credentials or arbitrary native commands cross this bridge.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "action", rename_all = "kebab-case", deny_unknown_fields)]
pub enum MusicFloatingAction {
    Toggle, Next, Previous, Shuffle, Repeat,
    // Struct variants make serde enforce deny_unknown_fields for these intents.
    OpenArtist {}, OpenAlbum {},
    Seek { value: f64 }, Volume { value: f64 },
}

impl MusicFloatingAction {
    pub fn valid_for(&self, snapshot: &MusicFloatingSnapshot) -> bool {
        snapshot.available && !snapshot.loading && match self {
            Self::OpenArtist {} => snapshot.catalogue_artist.is_some(),
            Self::OpenAlbum {} => snapshot.catalogue_album.is_some(),
            Self::Seek { value } => value.is_finite() && (0.0..=snapshot.duration).contains(value),
            Self::Volume { value } => value.is_finite() && (0.0..=1.0).contains(value),
            _ => true,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case", deny_unknown_fields)]
pub enum MusicFloatingRequest {
    Ready,
    Close,
    Pin { value: bool },
    Drag {},
    Minimize {},
    Resize { edge: MusicFloatingResizeEdge },
    Control { epoch: u64, command: MusicFloatingAction },
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MusicFloatingResizeEdge {
    N,
    Ne,
    Nw,
}

/// Bumped when a message changes shape, so pages can tell shells apart.
pub const PROTOCOL_VERSION: u32 = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    Stable,
    Nightly,
}

/// Where the page's mini player leaves room for the video, in the page's pixels.
#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoFrame {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// Dragged by the app, which then says where it let go.
    #[serde(default)]
    pub draggable: bool,
    /// Under something the page shows over it.
    #[serde(default)]
    pub hidden: bool,
    /// Moves there as the page's card does.
    #[serde(default)]
    pub animate: bool,
    /// The top corners' and the bottom corners'.
    #[serde(default)]
    pub radius: f64,
    #[serde(default)]
    pub bottom_radius: f64,
    /// Subtitles show while small.
    #[serde(default = "shown")]
    pub subtitles: bool,
}

fn shown() -> bool {
    true
}

/// Reviewed additive restore against an exact cached chapter identity and state.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MangaProgressPatch {
    pub identity: String,
    pub expected_read: bool,
    pub expected_bookmarked: bool,
    pub expected_last_page: u32,
    pub expected_page_count: u32,
    pub expected_last_read_at: String,
    pub mark_read: bool,
    pub bookmark: bool,
    pub page: Option<u32>,
}

/// Publisher-declared engine metadata, not a per-title safety assessment.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ReadContentWarning { Safe, Mixed, Nsfw }

#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum SourcePreferenceValue { Bool(bool), Choice(u32) }

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MihonImportInput {
    pub manga: Vec<MihonImportManga>, pub categories: Vec<String>,
    pub include_partial_pages: bool, pub include_trackers: bool,
}
impl std::fmt::Debug for MihonImportInput {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("MihonImportInput(<private library metadata>)")
    }
}
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MihonImportManga {
    pub source_id: String, pub url: String, pub title: String, pub categories: Vec<String>,
    pub chapters: Vec<MihonImportChapter>, pub trackers: Vec<MihonImportTracker>,
}
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MihonImportChapter {
    pub url: String, pub name: String, pub read: bool, pub bookmark: bool,
    pub page: i32, pub chapter_number: f32, pub source_order: i32, pub last_read_at: String,
}
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MihonImportTracker { pub tracker_id: i32, pub remote_id: String }

/// A separately entered direct-provider OAuth access token. Never log it,
/// echo it in responses or use it as a Reader engine credential.
#[derive(Deserialize)]
#[serde(transparent)]
pub struct TrackerAccessToken(String);
impl std::fmt::Debug for TrackerAccessToken {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str("[redacted]") }
}
impl TrackerAccessToken { pub fn into_inner(self) -> String { self.0 } }

/// Fixed reading operations; no arbitrary GraphQL, local paths or upstream
/// page URLs. The dedicated direct tracker connection accepts only a token.
#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum ReadAction {
    EngineRead { request: crate::read_engines::EngineReadRequest },
    NovelApprove { digest: String, origin: String, artwork_origin: Option<String> },
    NovelRevoke { digest: String },
    NovelBegin { digest: String },
    NovelGet { session: String, url: String, image: bool },
    NovelMadaraIndex { session: String, url: String, post_id: Option<u32> },
    NovelEnd { session: String },
    Prepare,
    Status,
    Sources,
    SourceInventory,
    OpenSourceWebview { source: String },
    SourcePreferences { source: String },
    ApplySourcePreference { review_id: String, control_id: String, value: SourcePreferenceValue },
    CancelSourcePreferences { review_id: String },
    Library,
    LibraryPage { offset: u32 },
    History,
    Updates,
    Categories,
    SaveCategory { id: Option<i32>, name: String },
    DeleteCategory { id: i32 },
    AssignCategory { manga_id: i32, category_id: i32, assigned: bool },
    CachedManga { id: i32 },
    BackupManga { id: i32 },
    RestoreMangaProgress { id: i32, identity: String, changes: Vec<MangaProgressPatch> },
    LibraryUpdateStatus,
    StartLibraryUpdate,
    Stores,
    AddStore { index: String },
    RemoveStore { index: String },
    RefreshExtensions,
    ExtensionWebsiteStatus { package: String, version: String, store: String },
    Extensions { offset: u32, query: Option<String>, store: Option<String>, language: Option<String>, #[serde(default)] languages: Option<Vec<String>>, installed: Option<bool>, #[serde(default)] updates_only: bool, #[serde(default)] obsolete_only: bool, content_warning: Option<ReadContentWarning> },
    InstallExtension { package: String },
    UpdateExtension { package: String },
    UninstallExtension { package: String },
    GlobalCatalogue { source: String, query: String },
    Catalogue { source: String, page: u32, mode: String, query: Option<String> },
    Manga { id: i32 },
    Cover { id: i32 },
    ExtensionIcon { package: String },
    SetLibrary { id: i32, in_library: bool },
    Chapter { id: i32 },
    CloseChapter { chapter_id: i32, session: String },
    DownloadStatus {},
    EnqueueDownloads { ids: Vec<i32> },
    CancelDownloads { ids: Vec<i32> },
    RetryDownloads { ids: Vec<i32> },
    PauseDownloads {},
    ResumeDownloads {},
    BeginLocalImport {},
    BeginVaultComicImport { job_id: String },
    ApplyLocalImport { review_id: String },
    CancelLocalImport { review_id: String },
    ReviewMihonImport { input: MihonImportInput },
    ApplyMihonImport { review_id: String },
    CancelMihonImport { review_id: String },
    Page { chapter_id: i32, index: usize },
    Progress { chapter_id: i32, session: String, index: usize, finished: bool },
    DownloadCleanupCandidates { offset: u32 },
    ReviewDownloadCleanup { ids: Vec<i32> },
    ApplyDownloadCleanup { review_id: String },
    CancelDownloadCleanup { review_id: String },
    ReviewImageCacheCleanup {},
    ApplyImageCacheCleanup { review_id: String },
    CancelImageCacheCleanup { review_id: String },
    Trackers,
    TrackerLogin { id: i32 },
    TrackerLogout { id: i32 },
    TrackRecords { manga_id: i32 },
    TrackerSearch { id: i32, query: String },
    TrackerBind { manga_id: i32, id: i32, remote_id: String },
    TrackerUnbind { manga_id: i32, record_id: i32 },
    CopyTrackerBinding {
        original_id: i32, replacement_id: i32, original_identity: String, replacement_identity: String,
        record_id: i32, tracker_id: i32, remote_id: String,
    },
    TrackerSync { manga_id: i32 },
    AutoTrackerStatus { manga_id: Option<i32> },
    AutoTrackerConnect { id: i32, token: TrackerAccessToken },
    AutoTrackerEnable { id: i32, enabled: bool },
    AutoTrackerDisconnect { id: i32 },
    AutoTrackerBind { manga_id: i32, record_id: i32, id: i32 },
    AutoTrackerUnbind { manga_id: i32, record_id: i32 },
    AutoTrackerRetry { id: i32 },
    ChapterFlags { ids: Vec<i32>, read: Option<bool>, bookmarked: Option<bool> },
}

#[cfg(test)]
mod reading_metadata_tests {
    use super::*;

    #[test]
    fn automatic_tracker_bridge_redacts_credentials_and_refuses_extra_authority() {
        let action: ReadAction=serde_json::from_value(serde_json::json!({"kind":"auto-tracker-connect","id":1,"token":"synthetic-only-credential"})).unwrap();
        assert!(!format!("{action:?}").contains("synthetic-only-credential"));
        for invalid in [serde_json::json!({"kind":"auto-tracker-connect","id":1,"token":"fixture","url":"https://example.invalid"}),
            serde_json::json!({"kind":"auto-tracker-bind","id":1,"mangaId":2,"recordId":3,"remoteId":4}),
            serde_json::json!({"kind":"auto-tracker-enable","id":1,"enabled":true,"chapter":5})] {
            assert!(serde_json::from_value::<ReadAction>(invalid).is_err());
        }
    }

    #[test]
    fn image_cache_cleanup_bridge_accepts_only_review_capabilities() {
        assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":"review-image-cache-cleanup"})).is_ok());
        for extra in ["path", "url", "downloadedThumbnails", "cachedPages", "deleteFiles"] {
            let mut input = serde_json::json!({"kind":"review-image-cache-cleanup"});
            input[extra] = serde_json::json!(true);
            assert!(serde_json::from_value::<ReadAction>(input).is_err());
        }
        for kind in ["apply-image-cache-cleanup", "cancel-image-cache-cleanup"] {
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":kind,"reviewId":"a".repeat(32)})).is_ok());
            for invalid in [serde_json::json!({"kind":kind}), serde_json::json!({"kind":kind,"reviewId":3}),
                serde_json::json!({"kind":kind,"reviewId":"a".repeat(32),"path":"C:/outside"})] {
                assert!(serde_json::from_value::<ReadAction>(invalid).is_err());
            }
        }
    }

    #[test]
    fn extension_metadata_filters_preserve_old_defaults_and_accept_only_known_labels() {
        let action: ReadAction = serde_json::from_value(serde_json::json!({"kind": "extensions", "offset": 0})).unwrap();
        assert!(matches!(action, ReadAction::Extensions { updates_only: false, obsolete_only: false, content_warning: None, .. }));
        for (label, expected) in [("SAFE", ReadContentWarning::Safe), ("MIXED", ReadContentWarning::Mixed), ("NSFW", ReadContentWarning::Nsfw)] {
            let action: ReadAction = serde_json::from_value(serde_json::json!({"kind": "extensions", "offset": 100,
                "contentWarning": label, "obsoleteOnly": true})).unwrap();
            assert!(matches!(action, ReadAction::Extensions { offset: 100, obsolete_only: true, content_warning: Some(value), .. } if value == expected));
        }
        for value in [serde_json::json!("safe"), serde_json::json!("UNKNOWN"), serde_json::json!(true), serde_json::json!(0)] {
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind": "extensions", "offset": 0, "contentWarning": value})).is_err());
        }
        assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind": "extensions", "offset": 0, "isNsfw": true})).is_err());
        assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind": "extensions", "offset": 0, "obsoleteOnly": "true"})).is_err());
    }

    #[test]
    fn source_setting_bridge_accepts_only_boolean_or_nonnegative_choice_index() {
        for value in [serde_json::json!(false), serde_json::json!(true), serde_json::json!(0), serde_json::json!(63)] {
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":"apply-source-preference","reviewId":"a".repeat(32),"controlId":"b".repeat(32),"value":value})).is_ok());
        }
        for value in [serde_json::json!("raw value"), serde_json::json!(-1), serde_json::json!(1.5), serde_json::json!([]), Value::Null] {
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":"apply-source-preference","reviewId":"a".repeat(32),"controlId":"b".repeat(32),"value":value})).is_err());
        }
        assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":"source-preferences","source":"12345","key":"private"})).is_err());
    }

    #[test]
    fn chapter_download_bridge_exposes_only_fixed_controls_and_integer_ids() {
        for kind in ["download-status", "pause-downloads", "resume-downloads"] {
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":kind})).is_ok());
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":kind,"url":"https://example.invalid"})).is_err());
        }
        for kind in ["enqueue-downloads", "cancel-downloads", "retry-downloads"] {
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":kind,"ids":[1,2147483647]})).is_ok());
            for ids in [serde_json::json!(["1"]),serde_json::json!([1.5]),serde_json::json!([true]),serde_json::json!([2147483648u64])] {
                assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":kind,"ids":ids})).is_err());
            }
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":kind,"ids":[1],"deleteFiles":true})).is_err());
        }
    }

    #[test]
    fn local_import_bridge_accepts_only_native_picker_and_review_capability() {
        assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":"begin-local-import"})).is_ok());
        for extra in ["path", "url", "archive", "title"] {
            let mut value = serde_json::json!({"kind":"begin-local-import"});
            value[extra] = serde_json::json!("untrusted");
            assert!(serde_json::from_value::<ReadAction>(value).is_err());
        }
        assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":"begin-vault-comic-import","jobId":"vault-comic"})).is_ok());
        for extra in ["path", "url", "archive", "title"] {
            let mut value = serde_json::json!({"kind":"begin-vault-comic-import","jobId":"vault-comic"});
            value[extra] = serde_json::json!("untrusted");
            assert!(serde_json::from_value::<ReadAction>(value).is_err());
        }
        assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":"begin-vault-comic-import","jobId":42})).is_err());
        for kind in ["apply-local-import", "cancel-local-import"] {
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":kind,"reviewId":"a".repeat(32)})).is_ok());
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":kind,"reviewId":42})).is_err());
            assert!(serde_json::from_value::<ReadAction>(serde_json::json!({"kind":kind,"reviewId":"a".repeat(32),"path":"C:/outside.cbz"})).is_err());
        }
    }
}

/// Managed backup operations accept no arbitrary paths.
#[derive(Debug, Deserialize)]
#[serde(tag="kind",rename_all="kebab-case",deny_unknown_fields)]
pub enum BackupAction {
    List,
    Storage { #[serde(default)] detailed: bool },
    Save { archive: String },
    SaveScheduled { archive: String, keep: usize },
    Open { name: String },
}

/// Bounded, content-free reason labels for disposable Restore timing runs.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RestorePreviewInvalidation {
    Caption,
    Content,
    CaptionAtClick,
    ContentAtClick,
    NativeState,
    Scroll,
    Resize,
    Focus,
    Visibility,
    Load,
    Input,
    Fonts,
    Scope,
    Ineligible,
    MotionAtClick,
}


#[derive(Debug, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Inbound {
    #[cfg(windows)]
    GithubProgressExport { request: String, export: crate::github_progress_export::Export },
    OpenCommunity { request: String, key: String, context: Option<String> },
    MediaPlannerRequest { request: String, query: crate::media_planner::Query },
    MusicFloating { value: bool },
    MusicFloatingState { snapshot: MusicFloatingSnapshot },
    MusicTaskbarState { state: Option<MusicTaskbarState> },
    #[cfg(windows)]
    GetMusicDesktopPreferences {},
    #[cfg(windows)]
    SetMusicDesktopPreferences { preferences: MusicDesktopPreferences },
    // Request a single bounded level sample from the owning WebView process group.
    MusicBrowserMeter { request: String },
    /// `external` messages go to the player started with `external-open`.
    PlayerLoad {
        #[serde(flatten)]
        load: Load,
        #[serde(default)]
        external: bool,
    },
    PlayerStop {
        #[serde(default)]
        external: bool,
    },
    /// Drops the files queued after the playing one.
    PlayerUnqueue {
        #[serde(default)]
        external: bool,
    },
    PlayerSet {
        #[serde(flatten)]
        change: Change,
        #[serde(default)]
        external: bool,
    },
    PlayerSeek {
        position_ms: f64,
        #[serde(default)]
        external: bool,
    },
    /// Adds a subtitle from the server and shows it, in place of track `replace`.
    PlayerSubtitleAdd {
        url: String,
        title: String,
        language: String,
        replace: Option<u64>,
        #[serde(default)]
        external: bool,
    },
    /// The app's own player only: the user's player keeps its own look.
    PlayerStyle(Style),
    #[cfg(windows)]
    SubtitleFontRequest { request: String, action: crate::subtitle_fonts::Action },
    #[cfg(windows)]
    ReaderPocketRequest { request: String, action: crate::reader_pocket::Action },
    /// mpv's stats overlay, on one of its pages or off.
    PlayerStatsOverlay {
        page: Option<String>,
        #[serde(default)]
        external: bool,
    },
    /// Reports the lines of one of the file's own subtitles as mpv reads them, or stops with `None`.
    PlayerSubtitleLines {
        track: Option<String>,
    },
    /// Answered with `player-subtitle-index` once the file's index has been read.
    PlayerSubtitleIndex,
    /// Answered with `player-thumbnail`s for the keyframe at or before the position, newest asked
    /// first, except the one at `showing_ms` the page has; without a position, reads the file's
    /// index ahead of the first.
    PlayerThumbnail {
        url: String,
        #[serde(default)]
        headers: BTreeMap<String, String>,
        position_ms: Option<f64>,
        showing_ms: Option<f64>,
    },
    /// Reports the player's whole state again.
    PlayerSync {
        #[serde(default)]
        external: bool,
    },
    PlayerSettings(Settings),
    /// A key the page left alone, in mpv's name for it, for the user's own key bindings.
    PlayerKey {
        key: String,
    },
    /// Answered with `youtube-resolved` carrying the same `request`.
    YoutubeResolve {
        request: String,
        id: String,
    },
    YoutubeMusicRequest {
        request: String,
        operation: String,
        value: String,
    },
    #[serde(rename = "music-brainz-album-lookup")]
    MusicBrainzAlbumLookup { request: String, title: String, artist: String },
    #[serde(rename = "music-brainz-catalogue-lookup")]
    MusicBrainzCatalogueLookup { request: String, lookup: crate::musicbrainz::Lookup },
    #[serde(rename = "music-brainz-cancel")]
    MusicBrainzCancel { request: String },
    #[serde(rename = "music-network")]
    MusicNetwork { request: String, #[serde(rename = "profileId")] profile_id: u32, action: crate::music_network::Action },
    #[serde(rename = "music-dlna")]
    MusicDlna { request: String, action: crate::dlna::Action },
    DeezerMetadataLookup { request: String, lookup: crate::deezer_metadata::Lookup },
    SoundcloudSearch { request: String, query: String },
    SoundcloudCancel { request: String },
    TorboxRequest { request: String, operation: String, value: String },
    StremioRequest { request: String, action: crate::stremio::registry::Action },
    StremioConsumeGrant { request: String, grant_id: u32 },
    ReadRequest {
        request: String,
        action: ReadAction,
    },
    BackupRequest { request: String, action: BackupAction },
    TsugiReleaseCheck { request: String },
    TsugiUpdateDownload { request: String },
    TsugiUpdateInstall { request: String },
    MusicAudioLoad {
        request: String,
        url: String,
        volume: f64,
        #[serde(default)]
        replay_gain: crate::music_audio::ReplayGain,
        #[serde(default)]
        output: crate::music_audio::AudioOutput,
        #[serde(default)]
        fade_from: Option<String>,
        #[serde(default)]
        fade_epoch: u32,
    },
    MusicAudioOutputs { request: String },
    MusicAudioPrefetch {
        request: String,
        url: Option<String>,
        #[serde(default)]
        crossfade_seconds: u8,
        #[serde(default)]
        fade_epoch: u32,
        #[serde(default)]
        gapless_epoch: u32,
    },
    MusicAudioControl {
        request: String,
        action: String,
        value: f64,
    },
    /// Asks for an `audio-devices` answer.
    AudioDevices,
    /// A subtitle file the user dropped or picked, base64-encoded.
    SubtitleFile {
        name: String,
        data: String,
        #[serde(default)]
        external: bool,
    },
    /// Asks for an `external-players` answer.
    ExternalPlayers,
    /// Lets the user pick where a player is installed.
    ExternalChoose {
        player: String,
    },
    /// Starts the player, or keeps the one already open, for the next `loadfile`.
    ExternalOpen {
        player: String,
        title: Option<String>,
    },
    ExternalClose,
    Fullscreen {
        value: Option<bool>,
    },
    /// Shrinks the window to the video, over other windows; `None` toggles.
    Pip {
        value: Option<bool>,
    },
    /// The video small over the page, where its mini player leaves room; none fills the window
    /// behind the page again.
    PlayerFrame {
        frame: Option<VideoFrame>,
    },
    Minimize,
    Close,
    /// Moves the window with the mouse, from a press on the page's title strip.
    WindowDrag,
    /// Resizes from the top edge, which the page covers: `n`, `ne` or `nw`.
    WindowResize {
        edge: String,
    },
    WindowMaximize,
    /// Protective window framing on the standalone Movies & TV surfaces.
    WatchHomeWindowFrames {
        active: bool,
        // Lab-only opt-in for the Home route. Older web and native bundles retain
        // their previous behavior when this optional hint isn't understood.
        #[serde(default)]
        overlap_replacement: bool,
    },
    /// Opportunistically prepares the guarded restore frame without changing the window.
    PrepareWindowRestore {
        #[serde(default)]
        opportunistic: bool,
        #[serde(default)]
        invalidate: bool,
        reason: Option<RestorePreviewInvalidation>,
    },
    /// Asks for a `window-state` answer.
    WindowState,
    /// Shows or hides the system's own window buttons, where it draws them over the page.
    WindowButtons {
        visible: bool,
    },
    AppInfo,
    /// Picks the output that draws the video from the next start, then answers with a
    /// `video-output`; `None` only asks.
    VideoOutput {
        output: Option<String>,
    },
    /// Quits and opens the app again.
    Restart,
    OpenMpvConfig,
    OpenLogs,
    /// Versions, paths and the recent log, for a bug report; the page names its own build and the server's.
    Diagnostics {
        web: Option<String>,
        server: Option<String>,
    },
    /// The licences of what the app ships besides the page.
    Licenses,
    /// Checks for an update and downloads it; `None` keeps the installed channel.
    UpdateCheck {
        channel: Option<UpdateChannel>,
    },
    /// Restarts into a downloaded update.
    UpdateApply,
    /// An error from the page: uncaught, or passed to `console.error`.
    WebError {
        message: String,
    },
    /// A line the page writes to the app's log.
    Log {
        level: PageLogLevel,
        message: String,
    },
    /// What Discord shows the user doing; `None` clears it.
    Presence {
        presence: Option<Presence>,
    },
    /// Explicit opt-in policy; disabled until configured by this page session.
    DiscordConfigure { config: crate::discord::Config },
    /// Connects to Discord if enabled and answers with a `discord-status`.
    DiscordCheck,
    DiscordAccount { action: DiscordAccountAction },
    /// The title the player shows; `None` once it closes.
    NowPlaying {
        item: Option<now_playing::Item>,
    },
    /// The page can take `link` messages, and any that arrived before it loaded.
    LinksReady,
    MusicOriginal { token: String, action: MusicOriginalAction },
    /// Downloads to fetch; one already known keeps its state.
    DownloadAdd {
        jobs: Vec<DownloadJob>,
    },
    /// `pause`, `resume` or `retry`.
    DownloadControl {
        id: String,
        action: String,
    },
    VaultRetry { request: String, id: String, review: Option<String> },
    VaultPrioritize { request: String, id: String },
    VaultVideoOpen { request: String, id: String, start_ms: u32 },
    /// Forgets a download, and with `files` deletes what it saved.
    DownloadRemove {
        id: String,
        files: bool,
    },
    /// Asks for a `download-state` answer.
    DownloadList,
    /// Lets the user pick the folder new downloads go to.
    DownloadFolder,
    /// Shows the downloads folder, or one download's, in the file manager.
    DownloadOpen {
        id: Option<String>,
    },
    DownloadConfig {
        concurrent: u32,
    },
    VaultRate {
        mib: u32,
    },
}

static REFUSED: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());

/// A page message, or `None` for one this version can't read, logged once per type.
pub fn parse(body: &str) -> Option<Inbound> {
    let error = match serde_json::from_str(body) {
        Ok(message) => return Some(message),
        Err(e) => e.to_string(),
    };
    let kind = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| v["type"].as_str().map(String::from))
        .unwrap_or_default();
    if REFUSED.lock().is_ok_and(|mut r| r.insert(kind.clone())) {
        if kind == "media-planner-request" {
            log::warn!("ignored a malformed media planner request");
        } else if kind == "github-progress-export" {
            log::warn!("ignored a malformed GitHub progress export request");
        } else if kind == "subtitle-font-request" {
            log::warn!("ignored a malformed subtitle font request");
        } else if kind == "backup-request" {
            log::warn!("ignored a malformed managed backup request");
        } else if kind == "stremio-request" {
            log::warn!("ignored a malformed Stremio addon request");
        } else if kind == "reader-pocket-request" {
            // Do not include book text from a malformed request in the app log.
            log::warn!("ignored a malformed offline narration request");
        } else if kind == "read-request" {
            // A malformed serde field may include submitted credential text.
            log::warn!("ignored a malformed reading request");
        } else if error.starts_with("unknown variant") {
            log::warn!("ignored {kind} messages, which this version doesn't know");
        } else {
            log::warn!("ignored a {kind} message: {error}");
        }
    }
    None
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DiscordAccountAction { Status, Connect, Cancel, Disconnect }

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PageLogLevel {
    Info,
    Warn,
}

impl From<PageLogLevel> for log::Level {
    fn from(level: PageLogLevel) -> Self {
        match level {
            PageLogLevel::Info => log::Level::Info,
            PageLogLevel::Warn => log::Level::Warn,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FileKind {
    Video,
    Subtitle,
    Image,
    Vault,
}

/// A file to fetch, at a path relative to the downloads folder.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadFile {
    pub url: String,
    pub path: String,
    pub kind: FileKind,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub headers: BTreeMap<String, String>,
}

/// A file the page writes itself, such as the item's details.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadText {
    pub path: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadJob {
    pub id: String,
    pub title: String,
    pub files: Vec<DownloadFile>,
    #[serde(default)]
    pub texts: Vec<DownloadText>,
}

#[derive(Debug, Serialize)]
pub struct DownloadStatus {
    pub id: String,
    /// `queued`, `downloading`, `paused`, `failed` or `done`.
    pub state: &'static str,
    pub bytes: u64,
    pub total: Option<u64>,
    pub error: Option<String>,
    /// Where a finished download's video and subtitles are, for playing it.
    pub video: Option<String>,
    pub subtitles: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vault_title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vault_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vault_direct: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum Outbound {
    GithubProgressExportResult { request: String, file: Option<String>, error: Option<&'static str> },
    OpenCommunityResult { request: String, opened: bool },
    MediaPlannerResult { request: String, data: Option<Value>, error: Option<String> },
    MusicFloating { value: bool },
    MusicFloatingCommand { epoch: u64, command: MusicFloatingAction },
    #[cfg(windows)]
    MusicDesktopPreferences {
        preferences: MusicDesktopPreferences,
        #[serde(rename = "hardwareAccelerationActive")]
        hardware_acceleration_active: bool,
        error: Option<&'static str>,
    },
    YoutubeResolved {
        request: String,
        url: Option<String>,
        #[serde(rename = "originalLanguage", skip_serializing_if = "Option::is_none")]
        original_language: Option<String>,
    },
    YoutubeMusicResult {
        request: String,
        data: Option<Value>,
        error: Option<String>,
    },
    #[serde(rename = "music-brainz-catalogue-result")]
    MusicBrainzCatalogueResult { request: String, data: Option<Value>, error: Option<String> },
    #[serde(rename = "music-brainz-album-result")]
    MusicBrainzAlbumResult { request: String, data: Option<Value>, error: Option<String> },
    #[serde(rename = "music-network-result")]
    MusicNetworkResult { request: String, data: Option<Value>, error: Option<String> },
    #[serde(rename = "music-dlna-result")]
    MusicDlnaResult { request: String, data: Option<crate::dlna::Status>, error: Option<String> },
    DeezerMetadataResult { request: String, data: Option<Value>, error: Option<String> },
    SoundcloudSearchResult { request: String, tracks: Vec<Value>, complete: bool, error: Option<String> },
    TorboxResult { request: String, data: Option<Value>, error: Option<String> },
    StremioResult { request: String, data: Option<Value>, error: Option<String> },
    RefractStatusChanged { #[serde(rename="profileId")] profile_id:u32, data:Option<Value>, error:Option<String> },
    BackupResult { request: String, data: Option<Value>, error: Option<String> },
    TsugiReleaseResult { request: String, data: Option<Value>, error: Option<String> },
    TsugiUpdateResult { request: String, data: Option<Value>, error: Option<String> },
    #[serde(rename_all = "camelCase")]
    TsugiUpdateProgress { request: String, bytes_downloaded: u64, total_bytes: u64, speed: u64, phase: &'static str },
    SubtitleFontResult { request: String, data: Option<Value>, error: Option<String> },
    ReaderPocketResult { request: String, data: Option<Value>, error: Option<String> },
    ReadResult {
        request: String,
        data: Option<Value>,
        error: Option<String>,
    },
    // Only canonical public track identity, never a resolved/signed URL.
    MusicAudioCrossfadeReady {
        request: String,
        url: String,
        seconds: u8,
        epoch: u32,
    },
    MusicAudioMeter {
        request: String,
        level: f64,
    },
    // Optional source/decoder facts, scoped to the current logical load.
    MusicAudioFormat {
        request: String,
        codec: Option<String>,
        #[serde(rename = "sampleRate")]
        sample_rate: Option<u32>,
        bitrate: Option<u32>,
        channels: Option<u32>,
    },
    MusicBrowserMeter {
        request: String,
        level: Option<f64>,
    },
    MusicAudioDsp {
        request: String,
        error: Option<String>,
    },
    MusicAudioGaplessTransition { request: String, epoch: u32 },
    MusicAudioOutputs {
        request: String,
        devices: Vec<crate::music_audio::AudioOutputDevice>,
        error: Option<String>,
    },
    MusicAudioState {
        request: String,
        status: String,
        position: f64,
        duration: f64,
        error: Option<String>,
    },
    PlayerState {
        #[serde(flatten)]
        state: PlayerState,
        #[serde(skip_serializing_if = "is_false")]
        external: bool,
    },
    PlayerTracks {
        tracks: Vec<Track>,
        #[serde(skip_serializing_if = "is_false")]
        external: bool,
    },
    PlayerChapters {
        chapters: Vec<Chapter>,
        #[serde(skip_serializing_if = "is_false")]
        external: bool,
    },
    PlayerSubtitleLines {
        track: String,
        lines: Vec<SubtitleLine>,
    },
    /// Each of the file's own subtitles' lines from its index by mpv id, or none without one.
    PlayerSubtitleIndex {
        tracks: Option<BTreeMap<String, Vec<SubtitleLine>>>,
    },
    /// Where the page loads the JPEG of the keyframe at `position_ms`; without a `src` the file
    /// has no thumbnails.
    PlayerThumbnail {
        url: String,
        #[serde(rename = "positionMs", skip_serializing_if = "Option::is_none")]
        position_ms: Option<u64>,
        src: Option<String>,
    },
    /// `start`, `loaded` or `restart`.
    PlayerEvent {
        name: &'static str,
        #[serde(skip_serializing_if = "is_false")]
        external: bool,
    },
    /// For the app's own HDR output; never sent to the page.
    VideoColour {
        gamma: Option<String>,
        primaries: Option<String>,
    },
    /// For the app's picture-in-picture window; never sent to the page.
    VideoAspect {
        aspect: Option<f64>,
    },
    PlayerEnded {
        reason: &'static str,
        error: Option<String>,
        /// The HTTP status a failed load answered with.
        #[serde(skip_serializing_if = "Option::is_none")]
        status: Option<u16>,
        #[serde(skip_serializing_if = "Option::is_none")]
        cause: Option<String>,
        #[serde(skip_serializing_if = "is_false")]
        external: bool,
    },
    /// The players this computer can start; empty where the app may not start programs.
    ExternalPlayers {
        players: Vec<ExternalPlayer>,
    },
    /// The external player closed, or with `error`, never started.
    ExternalEnded {
        error: Option<String>,
    },
    Fullscreen {
        value: bool,
    },
    Pip {
        value: bool,
    },
    /// A click on the small video (`tap`), a drag of it starting (`grabbed`), where it is as it
    /// drags (`moving`), or where the drag let go (`moved`), in the page's pixels.
    PlayerFrame {
        event: &'static str,
        #[serde(skip_serializing_if = "Option::is_none")]
        x: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        y: Option<f64>,
    },
    WindowState {
        maximized: bool,
    },
    AppInfo {
        app: &'static str,
        platform: &'static str,
        mpv: Option<String>,
        ffmpeg: Option<String>,
        #[serde(rename = "ac3Encoder")]
        ac3_encoder: bool,
        /// The graphics card can upscale video itself.
        #[serde(rename = "superResolution")]
        super_resolution: bool,
    },
    /// `outputs` is empty where there is no choice.
    VideoOutput {
        outputs: Vec<&'static str>,
        running: &'static str,
        chosen: &'static str,
    },
    /// mpv's `audio-device-list`.
    AudioDevices {
        devices: Value,
    },
    Diagnostics {
        text: String,
    },
    Licenses(LicenseList),
    /// `checking`, `downloading`, `ready`, `current`, `error`, or `off` for a
    /// copy Velopack did not install.
    UpdateState {
        state: &'static str,
        channel: Option<UpdateChannel>,
        version: Option<String>,
        error: Option<String>,
    },
    /// `connected`, `not-found`, `failed` or `refused`, with the reason for the last two.
    DiscordAccount {
        state: &'static str,
        account: Option<Value>,
        error: Option<&'static str>,
    },
    DiscordStatus {
        state: &'static str,
        message: Option<String>,
    },
    /// An `aiostreams://` link the app was opened with.
    Link {
        url: String,
    },
    MusicOpenedFile { token: String, name: String },
    MusicOriginalUnavailable,
    MediaKey {
        key: MediaKey,
    },
    Error {
        message: String,
    },
    DownloadState {
        folder: String,
        vault_rate_mib: u32,
        aria2_available: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        persistence_error: Option<&'static str>,
        jobs: Vec<DownloadStatus>,
    },
    VaultRetryResult {
        request: String,
        outcome: &'static str,
        review: Option<String>,
        destination: Option<String>,
        bytes: u64,
    },
    VaultPrioritizeResult { request: String, outcome: &'static str },
    VaultVideoOpened { request: String, accepted: bool },
    /// The running download's video; `speed` in bytes a second.
    DownloadProgress {
        id: String,
        bytes: u64,
        total: Option<u64>,
        speed: u64,
    },
}

#[derive(Debug, Serialize)]
pub struct ExternalPlayer {
    pub id: &'static str,
    pub path: Option<String>,
}

fn is_false(value: &bool) -> bool {
    !value
}

impl Outbound {
    pub fn to_json(&self) -> String {
        serde_json::to_string(self).unwrap_or_default()
    }
}

pub fn origin(url: &str) -> Option<String> {
    let url = url::Url::parse(url).ok()?;
    let origin = url.origin();
    // A custom scheme's origin is opaque, "null" for every such page, so it is spelled out.
    if origin.is_tuple() {
        Some(origin.ascii_serialization())
    } else {
        Some(format!("{}://{}", url.scheme(), url.host_str()?))
    }
}

#[cfg(test)]
mod floating_music_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn frameless_floating_window_accepts_only_scoped_window_commands() {
        for message in [
            r#"{"type":"drag"}"#,
            r#"{"type":"minimize"}"#,
            r#"{"type":"resize","edge":"n"}"#,
            r#"{"type":"resize","edge":"nw"}"#,
            r#"{"type":"resize","edge":"ne"}"#,
        ] {
            assert!(serde_json::from_str::<MusicFloatingRequest>(message).is_ok(), "{message}");
        }
        for message in [
            r#"{"type":"resize","edge":"south"}"#,
            r#"{"type":"resize","edge":"n","window":"main"}"#,
            r#"{"type":"drag","window":"main"}"#,
            r#"{"type":"minimize","window":"main"}"#,
            r#"{"type":"window-maximize"}"#,
        ] {
            assert!(serde_json::from_str::<MusicFloatingRequest>(message).is_err(), "{message}");
        }
    }

    #[test]
    fn desktop_preferences_are_opt_in_and_reject_duplicate_or_non_ascii_keys() {
        let defaults = MusicDesktopPreferences::default();
        assert!(defaults.hardware_acceleration);
        assert!(!defaults.close_to_tray && !defaults.minimize_to_tray && !defaults.prevent_sleep);
        assert_eq!(defaults.keys(), [None; 3]);
        assert!(MusicDesktopPreferences { previous_key: Some('J'), ..defaults }.valid());
        assert!(!MusicDesktopPreferences { previous_key: Some('J'), next_key: Some('J'), ..defaults }.valid());
        assert!(!MusicDesktopPreferences { previous_key: Some('é'), ..defaults }.valid());
        assert_eq!(serde_json::from_str::<MusicDesktopPreferences>(r#"{}"#).unwrap(), defaults);
        assert!(serde_json::from_str::<MusicDesktopPreferences>(r#"{"unknown":true}"#).is_err());
    }
    #[test]
    fn taskbar_commands_are_epoch_bounded_and_transport_only(){
        let mut state=MusicTaskbarState{epoch:9,paused:true,loading:false,next:false,progress:Some(7500),volume_percent:Some(70)};
        assert!(state.allows(&MusicFloatingAction::Toggle));
        assert!(state.allows(&MusicFloatingAction::Previous));
        assert!(!state.allows(&MusicFloatingAction::Next));
        assert!(!state.allows(&MusicFloatingAction::Volume{value:0.5}));
        state.next=true;
        assert!(state.allows(&MusicFloatingAction::Next));
        state.loading=true;
        assert!(!state.allows(&MusicFloatingAction::Toggle));
        state.loading=false;state.epoch=u64::MAX;
        assert!(!state.valid());
        assert!(!state.allows(&MusicFloatingAction::Next));
        state.epoch = 9;
        state.progress = Some(10_001);
        assert!(!state.valid());
        state.progress = None;
        state.volume_percent = Some(101);
        assert!(!state.valid());
        let old = serde_json::from_str::<MusicTaskbarState>(
            r#"{"epoch":9,"paused":true,"loading":false,"next":false}"#,
        ).unwrap();
        assert!(old.valid());
        assert_eq!((old.progress, old.volume_percent), (None, None));
    }
    #[test]
    fn browser_meter_protocol_has_no_capture_or_provider_parameters() {
        assert!(matches!(parse(r#"{"type":"music-browser-meter","request":"browser-meter-1"}"#),
            Some(Inbound::MusicBrowserMeter { request }) if request == "browser-meter-1"));
        let level = Outbound::MusicBrowserMeter { request: "browser-meter-1".into(), level: Some(0.25) };
        assert_eq!(serde_json::from_str::<Value>(&level.to_json()).unwrap(),
            json!({"type":"music-browser-meter","request":"browser-meter-1","level":0.25}));
        let unavailable = Outbound::MusicBrowserMeter { request: "browser-meter-1".into(), level: None };
        assert_eq!(serde_json::from_str::<Value>(&unavailable.to_json()).unwrap()["level"], Value::Null);
    }
    fn snapshot() -> MusicFloatingSnapshot {
        serde_json::from_value(json!({
            "epoch":9,"available":true,"title":"Track","artist":"Artist","artwork":null,
            "paused":false,"loading":false,"duration":180.0,"position":15.0,"volume":0.7,
            "shuffle":false,"repeat":"off","palette":{"foreground":"#EFEEE8","surface":"#17191E",
            "canvas":"#0C0D10","panel":"#202228","accent":"#F17960","accentText":"#0C0D10","muted":"#969AA5"}
        })).unwrap()
    }
    #[test]
    fn floating_seek_theme_accepts_only_built_in_display_choices() {
        let baseline = serde_json::to_value(snapshot()).unwrap();
        assert!(baseline.get("seekTheme").is_none());
        for theme in ["pixel", "wave", "wave-line", "regular", "dots", "ferric", "glass", "splice", "kinetic-soundwave", "heatmap-energy-ribbon", "frosted"] {
            let mut raw = baseline.clone();
            raw["seekTheme"] = json!(theme);
            let item: MusicFloatingSnapshot = serde_json::from_value(raw).unwrap();
            assert!(item.valid());
            assert_eq!(serde_json::to_value(item).unwrap()["seekTheme"], theme);
        }
        let mut raw = baseline;
        raw["seekTheme"] = json!("phantom");
        let legacy: MusicFloatingSnapshot = serde_json::from_value(raw.clone()).unwrap();
        assert_eq!(legacy.seek_theme, Some(MusicSeekTheme::WaveLine));
        assert_eq!(serde_json::to_value(legacy).unwrap()["seekTheme"], "wave-line");
        raw["seekTheme"] = json!("url(https://example.test/)");
        assert!(serde_json::from_value::<MusicFloatingSnapshot>(raw).is_err());
    }
    #[test]
    fn floating_frosted_choices_are_optional_and_allowlisted() {
        let baseline = serde_json::to_value(snapshot()).unwrap();
        for field in ["surfaceTheme", "volumeTheme"] {
            assert!(baseline.get(field).is_none());
            let mut raw = baseline.clone();
            raw[field] = json!("frosted");
            let item: MusicFloatingSnapshot = serde_json::from_value(raw.clone()).unwrap();
            assert!(item.valid());
            assert_eq!(serde_json::to_value(item).unwrap()[field], "frosted");
            raw[field] = json!("remote");
            assert!(serde_json::from_value::<MusicFloatingSnapshot>(raw).is_err());
        }
    }
    #[test]
    fn floating_seek_color_is_optional_and_rgb_only() {
        let baseline = serde_json::to_value(snapshot()).unwrap();
        assert!(baseline.get("seekColor").is_none());
        let mut raw = baseline;
        raw["seekColor"] = json!("#33c1dd");
        let custom: MusicFloatingSnapshot = serde_json::from_value(raw.clone()).unwrap();
        assert!(custom.valid());
        assert_eq!(serde_json::to_value(custom).unwrap()["seekColor"], "#33c1dd");
        for invalid in ["#fff", "#000000ff", "url(https://example.test/)", "#xxyyzz", " #22aacc"] {
            raw["seekColor"] = json!(invalid);
            let custom: MusicFloatingSnapshot = serde_json::from_value(raw.clone()).unwrap();
            assert!(!custom.valid());
        }
    }
    #[test]
    fn floating_transport_appearance_is_optional_and_allowlisted() {
        let baseline = serde_json::to_value(snapshot()).unwrap();
        assert!(baseline.get("transportTheme").is_none());
        assert!(baseline.get("transportAccent").is_none());
        for theme in ["classic", "trace", "mercury", "keys", "halo", "split", "rocker", "clutch", "float", "prism", "inkline", "frosted"] {
            let mut raw = baseline.clone();
            raw["transportTheme"] = json!(theme);
            raw["transportAccent"] = json!("#B395FB");
            let item: MusicFloatingSnapshot = serde_json::from_value(raw).unwrap();
            assert!(item.valid());
            let roundtrip = serde_json::to_value(item).unwrap();
            assert_eq!(roundtrip["transportTheme"], theme);
            assert_eq!(roundtrip["transportAccent"], "#B395FB");
        }
        let mut raw = baseline.clone();
        raw["transportAccent"] = json!("red");
        assert!(!serde_json::from_value::<MusicFloatingSnapshot>(raw).unwrap().valid());
        let mut raw = baseline;
        raw["transportTheme"] = json!("remote");
        assert!(serde_json::from_value::<MusicFloatingSnapshot>(raw).is_err());
    }
    #[test]
    fn watch_home_overlap_hint_preserves_old_bridge_messages() {
        #[derive(Deserialize)]
        #[serde(tag = "type", rename_all = "kebab-case", rename_all_fields = "camelCase")]
        enum DeliveredInbound {
            WatchHomeWindowFrames { active: bool },
        }
        let home = r#"{"type":"watch-home-window-frames","active":true,"overlapReplacement":true}"#;
        let older_web = r#"{"type":"watch-home-window-frames","active":true}"#;
        let discover = r#"{"type":"watch-home-window-frames","active":true,"overlapReplacement":false}"#;
        assert!(matches!(serde_json::from_str::<DeliveredInbound>(home).unwrap(),
            DeliveredInbound::WatchHomeWindowFrames { active: true }));
        assert!(matches!(serde_json::from_str::<Inbound>(home).unwrap(),
            Inbound::WatchHomeWindowFrames { active: true, overlap_replacement: true }));
        for json in [older_web, discover] {
            assert!(matches!(serde_json::from_str::<Inbound>(json).unwrap(),
                Inbound::WatchHomeWindowFrames { active: true, overlap_replacement: false }));
        }
    }

    #[test]
    fn floating_commands_are_bounded_and_display_only() {
        let mut state = snapshot();
        assert!(state.valid());
        assert!(MusicFloatingAction::Seek { value: 180.0 }.valid_for(&state));
        assert!(!MusicFloatingAction::Seek { value: 180.1 }.valid_for(&state));
        assert!(!MusicFloatingAction::OpenArtist {}.valid_for(&state));
        state.catalogue_artist = Some("Artist".into());
        assert!(MusicFloatingAction::OpenArtist {}.valid_for(&state));
        assert!(!MusicFloatingAction::OpenAlbum {}.valid_for(&state));
        assert!(serde_json::from_str::<MusicFloatingRequest>(r#"{"type":"control","epoch":9,"command":{"action":"open-artist"}}"#).is_ok());
        assert!(serde_json::from_str::<MusicFloatingRequest>(r#"{"type":"control","epoch":9,"command":{"action":"open-album"}}"#).is_ok());
        assert!(serde_json::from_str::<MusicFloatingRequest>(r#"{"type":"control","epoch":9,"command":{"action":"open-artist","id":"UCInjected"}}"#).is_err());
        assert!(serde_json::from_str::<MusicFloatingRequest>(r#"{"type":"control","epoch":9,"command":{"action":"open-album","url":"https://example.test"}}"#).is_err());
        assert!(!MusicFloatingAction::Volume { value: f64::NAN }.valid_for(&state));
        state.loading = true;
        assert!(!MusicFloatingAction::Next.valid_for(&state));
        state.loading = false;
        state.artwork = Some("https://i.ytimg.com/art?token=private".into());
        assert!(!state.valid());
        state.artwork = None;
        state.palette.accent = "url(private)".into();
        assert!(!state.valid());
        assert!(serde_json::from_str::<MusicFloatingRequest>(r#"{"type":"control","epoch":9,"command":{"action":"seek","value":12}}"#).is_ok());
        assert!(serde_json::from_str::<MusicFloatingRequest>(r#"{"type":"control","epoch":9,"command":{"action":"load","url":"https://example.test"}}"#).is_err());
        assert!(serde_json::from_str::<MusicFloatingRequest>(r#"{"type":"read-request","request":"x"}"#).is_err());
    }
}

#[cfg(test)]
#[test]
fn restore_preview_bridge_remains_backwards_compatible() {
    assert!(matches!(serde_json::from_str::<Inbound>(r#"{"type":"prepare-window-restore"}"#).unwrap(),
        Inbound::PrepareWindowRestore { opportunistic: false, invalidate: false, reason: None }));
    assert!(matches!(serde_json::from_str::<Inbound>(r#"{"type":"prepare-window-restore","opportunistic":true}"#).unwrap(),
        Inbound::PrepareWindowRestore { opportunistic: true, invalidate: false, reason: None }));
    assert!(matches!(serde_json::from_str::<Inbound>(r#"{"type":"prepare-window-restore","invalidate":true}"#).unwrap(),
        Inbound::PrepareWindowRestore { opportunistic: false, invalidate: true, reason: None }));
    assert!(matches!(serde_json::from_str::<Inbound>(r#"{"type":"prepare-window-restore","invalidate":true,"reason":"caption-at-click"}"#).unwrap(),
        Inbound::PrepareWindowRestore { reason: Some(RestorePreviewInvalidation::CaptionAtClick), .. }));
    assert!(serde_json::from_str::<Inbound>(r#"{"type":"prepare-window-restore","invalidate":true,"reason":"arbitrary"}"#).is_err());
}
