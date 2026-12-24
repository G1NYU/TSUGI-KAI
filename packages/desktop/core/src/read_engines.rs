//! Qualified Reader requests. Existing Suwayomi database and session
//! identities remain unchanged; unavailable engines cannot fall through.
use crate::bridge::ReadAction;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ReaderEngine { Suwayomi, KotatsuRedo, Kaisoku }

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum ReaderIdentity {
    Source { engine: ReaderEngine, id: String },
    Manga { engine: ReaderEngine, id: String },
    Chapter { engine: ReaderEngine, id: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum IdentityKind { Source, Manga, Chapter }

const NOT_IMPLEMENTED: &str = "The selected Reader engine is not available in this build.";
const INVALID_ID: &str = "Invalid Reader identity.";
const WRONG_KIND: &str = "Reader identity has the wrong type.";
#[cfg(test)]
pub const REDO_REVIEWED_SOURCE: &str = "MANGADEX";

fn require_suwayomi(engine: ReaderEngine) -> Result<(), &'static str> {
    match engine {
        ReaderEngine::Suwayomi => Ok(()),
        ReaderEngine::KotatsuRedo | ReaderEngine::Kaisoku => Err(NOT_IMPLEMENTED),
    }
}

impl ReaderIdentity {
    fn engine(&self) -> ReaderEngine {
        match self { Self::Source { engine, .. } | Self::Manga { engine, .. }
            | Self::Chapter { engine, .. } => *engine }
    }

    fn redo_id(self, expected: IdentityKind) -> Result<String, &'static str> {
        let (engine, id, actual) = match self {
            Self::Source { engine, id } => (engine, id, IdentityKind::Source),
            Self::Manga { engine, id } => (engine, id, IdentityKind::Manga),
            Self::Chapter { engine, id } => (engine, id, IdentityKind::Chapter),
        };
        if actual != expected { return Err(WRONG_KIND); }
        if engine != ReaderEngine::KotatsuRedo { return Err(NOT_IMPLEMENTED); }
        let mut parts = id.split(':');
        if !parts.next().is_some_and(valid_redo_source_id) { return Err(INVALID_ID); }
        let count = match actual { IdentityKind::Source => 0, IdentityKind::Manga => 1, IdentityKind::Chapter => 2 };
        for _ in 0..count {
            let raw = parts.next().ok_or(INVALID_ID)?;
            let n = raw.parse::<i64>().map_err(|_| INVALID_ID)?;
            if n.to_string() != raw { return Err(INVALID_ID); }
        }
        if parts.next().is_some() { return Err(INVALID_ID); }
        Ok(id)
    }

    fn legacy_id(self, expected: IdentityKind) -> Result<String, &'static str> {
        let (engine, id, actual) = match self {
            Self::Source { engine, id } => (engine, id, IdentityKind::Source),
            Self::Manga { engine, id } => (engine, id, IdentityKind::Manga),
            Self::Chapter { engine, id } => (engine, id, IdentityKind::Chapter),
        };
        if actual != expected { return Err(WRONG_KIND); }
        require_suwayomi(engine)?;
        if id.len() > 20 { return Err(INVALID_ID); }
        match actual {
            IdentityKind::Source => {
                let value = id.parse::<i64>().map_err(|_| INVALID_ID)?;
                if value.to_string() != id { return Err(INVALID_ID); }
            }
            IdentityKind::Manga | IdentityKind::Chapter => {
                let value = id.parse::<i32>().map_err(|_| INVALID_ID)?;
                if value <= 0 || value.to_string() != id { return Err(INVALID_ID); }
            }
        }
        Ok(id)
    }
    fn source(self) -> Result<String, &'static str> {
        self.legacy_id(IdentityKind::Source)
    }
    fn manga(self) -> Result<i32, &'static str> {
        self.legacy_id(IdentityKind::Manga)?.parse().map_err(|_| INVALID_ID)
    }
    fn chapter(self) -> Result<i32, &'static str> {
        self.legacy_id(IdentityKind::Chapter)?.parse().map_err(|_| INVALID_ID)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EngineCatalogueMode { Popular, Latest, Search }

impl EngineCatalogueMode {
    fn as_str(self) -> &'static str {
        match self { Self::Popular => "popular", Self::Latest => "latest", Self::Search => "search" }
    }
}

/// Explicit operations only; never wrap arbitrary actions, URLs or installation authority.
#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum EngineReadRequest {
    Capabilities {},
    Sources { engine: ReaderEngine },
    SourceInventory { engine: ReaderEngine },
    Repositories { engine: ReaderEngine },
    AddRepository { engine: ReaderEngine, url: String },
    RefreshRepository { engine: ReaderEngine, url: String },
    RemoveRepository { engine: ReaderEngine, url: String },
    RepositorySources { engine: ReaderEngine, url: String },
    Library { engine: ReaderEngine },
    History { engine: ReaderEngine },
    Catalogue { source: ReaderIdentity, page: u32, mode: EngineCatalogueMode, query: Option<String> },
    Manga { manga: ReaderIdentity },
    Cover { manga: ReaderIdentity },
    SetLibrary { manga: ReaderIdentity, in_library: bool },
    Chapter { chapter: ReaderIdentity },
    CloseChapter { chapter: ReaderIdentity, session: String },
    Page { chapter: ReaderIdentity, index: usize },
    SessionPage { chapter: ReaderIdentity, session: String, index: usize },
    Progress { chapter: ReaderIdentity, session: String, index: usize, finished: bool },
}

/// A validated, explicit operation for the reviewed Redo backend. These IDs
/// never enter the legacy numeric database or its tracker/session machinery.
#[derive(Debug)]
pub enum RedoRepositoryAction {
    List,
    Add { url: String },
    Refresh { url: String },
    Remove { url: String },
    Open { url: String },
}

#[derive(Debug)]
pub enum RedoAction {
    Catalogue { source: String, page: u32, mode: EngineCatalogueMode, query: Option<String> },
    Manga { id: String },
    Cover { id: String },
    SetLibrary { id: String, in_library: bool },
    Chapter { id: String },
    Page { id: String, session: String, index: usize },
    Progress { id: String, session: String, index: usize, finished: bool },
    CloseChapter { id: String, session: String },
    Saved { library_only: bool },
}

fn redo_token(session: String) -> Result<String, &'static str> {
    let valid = session.strip_prefix("redo-").is_some_and(|s| s.len() == 32
        && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)));
    if valid { Ok(session) } else { Err(INVALID_ID) }
}

/// Implemented operations, not runtime readiness; existing status/setup remains authoritative.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineCapabilities {
    engine: ReaderEngine,
    implemented: bool,
    inventory: bool,
    browse: bool,
    read: bool,
    library: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    reviewed_sources: Option<Vec<String>>,
}

fn capabilities(engine: ReaderEngine, redo_inventory: bool, redo_session: bool) -> EngineCapabilities {
    let legacy = engine == ReaderEngine::Suwayomi;
    let redo = engine == ReaderEngine::KotatsuRedo && redo_session;
    let full = legacy || redo;
    let inventory = legacy || (engine == ReaderEngine::KotatsuRedo && redo_inventory);
    EngineCapabilities { engine, implemented: inventory, inventory, browse: full, read: full, library: full,
        reviewed_sources: None }
}

// Common source inventory for engine-aware callers. Suwayomi already validates
// and bounds its two-pass inventory; project it into the common shape without
// carrying arbitrary backend response fields or rounding source identifiers.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineSource {
    identity: ReaderIdentity,
    name: String,
    lang: String,
    display_name: Option<String>,
    // None means the source was enumerated without invoking its parser.
    supports_latest: Option<bool>,
    is_configurable: Option<bool>,
    content_warning: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    content_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    upstream_broken: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineSourceInventory {
    engine: ReaderEngine,
    nodes: Vec<EngineSource>,
    total_count: u64,
    complete: bool,
}

const INVALID_INVENTORY: &str = "Invalid Reader engine source inventory.";

fn inventory_text(value: &serde_json::Value, limit: usize) -> Result<String, &'static str> {
    value.as_str().filter(|text| text.len() <= limit * 4
        && text.chars().count() <= limit && !text.chars().any(char::is_control))
        .map(str::to_owned).ok_or(INVALID_INVENTORY)
}

pub fn project_suwayomi_inventory(value: serde_json::Value) -> Result<serde_json::Value, &'static str> {
    let count = value["totalCount"].as_u64().filter(|count| *count <= 1000).ok_or(INVALID_INVENTORY)?;
    if value["complete"] != true { return Err(INVALID_INVENTORY); }
    let rows = value["nodes"].as_array().filter(|rows| rows.len() as u64 <= count).ok_or(INVALID_INVENTORY)?;
    let mut ids = std::collections::BTreeSet::new();
    let mut nodes = Vec::with_capacity(rows.len());
    for row in rows {
        let id = row["id"].as_str().ok_or(INVALID_INVENTORY)?.to_owned();
        let identity = ReaderIdentity::Source { engine: ReaderEngine::Suwayomi, id };
        let canonical = identity.clone().source().map_err(|_| INVALID_INVENTORY)?;
        if !ids.insert(canonical) { return Err(INVALID_INVENTORY); }
        let name = inventory_text(&row["name"], 500)?;
        let lang = inventory_text(&row["lang"], 64)?;
        let display_name = match row.get("displayName").filter(|v| !v.is_null()) {
            Some(value) => Some(inventory_text(value, 500)?),
            None => None,
        };
        let supports_latest = row["supportsLatest"].as_bool().ok_or(INVALID_INVENTORY)?;
        let is_configurable = match row.get("isConfigurable").filter(|v| !v.is_null()) {
            Some(value) => Some(value.as_bool().ok_or(INVALID_INVENTORY)?),
            None => None,
        };
        let content_warning = row["contentWarning"].as_str()
            .filter(|value| matches!(*value, "SAFE" | "MIXED" | "NSFW")).map(str::to_owned);
        nodes.push(EngineSource { identity, name, lang, display_name, supports_latest: Some(supports_latest),
            is_configurable, content_warning, content_type: None, upstream_broken: None });
    }
    serde_json::to_value(EngineSourceInventory { engine: ReaderEngine::Suwayomi, nodes,
        total_count: count, complete: true }).map_err(|_| INVALID_INVENTORY)
}

// The Redo JVM probe returns metadata only, not verified parser capabilities.
// Pin the wire format and reject unknown fields, inconsistent counts and wrong
// engines before any response can be forwarded to the webview.
const REDO_REVISION: &str = "d036a84e90";
const REDO_API_VERSION: u32 = 2;
const REDO_SOURCE_LIMIT: usize = 10_000;
const REDO_OUTPUT_LIMIT: usize = 8 * 1024 * 1024 + 1; // JSON plus newline

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RedoInventoryWire {
    engine: ReaderEngine,
    api_version: u32,
    revision: String,
    total_count: usize,
    complete: bool,
    nodes: Vec<RedoSourceWire>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RedoSourceWire {
    identity: ReaderIdentity,
    name: String,
    lang: String,
    content_type: String,
    upstream_broken: bool,
    domains: Vec<String>,
    supports_latest: Option<bool>,
    supports_search: Option<bool>,
}

fn valid_redo_text(text: &str, limit: usize, allow_empty: bool) -> bool {
    text.len() <= limit * 4 && text.chars().count() <= limit
        && !text.chars().any(char::is_control) && (allow_empty || !text.trim().is_empty())
}

pub(crate) fn valid_redo_source_id(id: &str) -> bool {
    // Match the pinned upstream KSP sourceNamePattern, not a title or a URL.
    (4..=256).contains(&id.len())
        && id.as_bytes().first().is_some_and(|c| c.is_ascii_uppercase() || *c == b'_')
        && id.bytes().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == b'_')
}

// Metadata-only exact DNS host validation. The session HTTP transport must
// independently enforce public addresses, redirects and request bounds.
fn valid_redo_hostname(host: &str) -> bool {
    host.len() <= 253 && host.contains('.') && host.bytes().any(|b| b.is_ascii_lowercase())
        && host.split('.').all(|label| !label.is_empty() && label.len() <= 63
            && !label.starts_with('-') && !label.ends_with('-')
            && label.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'))
        && matches!(url::Host::parse(host), Ok(url::Host::Domain(domain)) if domain == host)
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum RedoMatch<'a> {
    Unmatched,
    Ambiguous,
    Unsupported,
    Matched(&'a str),
}

// Only the bundled JVM inventory, never imported JSON, constructs a registry.
#[derive(Debug, Default)]
pub struct RedoRegistry {
    nodes: Vec<RedoSourceWire>,
    ids: std::collections::BTreeMap<String, usize>,
    // Index just by host to bound the number of comparisons for an index
    // refresh. Source metadata still has to match title, locale and type.
    hosts: std::collections::BTreeMap<String, Vec<usize>>,
}

impl RedoRegistry {
    fn is_supported(row: &RedoSourceWire) -> bool {
        !row.upstream_broken && !row.domains.is_empty() && !matches!(row.content_type.as_str(), "BOOK" | "NOVEL")
    }

    fn id(row: &RedoSourceWire) -> &str {
        match &row.identity {
            ReaderIdentity::Source { id, .. } => id,
            _ => unreachable!("validated Redo registry identity"),
        }
    }

    pub fn source_ids(&self) -> impl Iterator<Item = &str> {
        self.nodes.iter().filter(|row| Self::is_supported(row)).map(Self::id)
    }

    pub fn supports(&self, id: &str) -> bool {
        self.ids.get(id).is_some_and(|&index| Self::is_supported(&self.nodes[index]))
    }

    pub fn domains(&self, id: &str) -> Option<&[String]> {
        self.ids.get(id).map(|&index| self.nodes[index].domains.as_slice())
    }

    pub(crate) fn match_site(&self, name: &str, lang: &str, url: &str, content_type: &str) -> RedoMatch<'_> {
        let Some(url) = url::Url::parse(url).ok().filter(|url|
            matches!(url.scheme(), "https" | "http") && url.port().is_none()
            && url.username().is_empty() && url.password().is_none()
            && url.query().is_none() && url.fragment().is_none()
        ) else { return RedoMatch::Unmatched; };
        let Some(url::Host::Domain(domain)) = url.host() else { return RedoMatch::Unmatched; };
        let Some(indices) = self.hosts.get(domain) else { return RedoMatch::Unmatched; };
        fn locale(value: &str) -> &str {
            if value.eq_ignore_ascii_case("all") { "" } else { value }
        }
        let name = name.trim().to_lowercase();
        let mut candidates = indices.iter().map(|&i| &self.nodes[i]).filter(|node|
            node.name.trim().to_lowercase() == name && locale(&node.lang).eq_ignore_ascii_case(locale(lang))
                && node.content_type == content_type
        );
        let Some(row) = candidates.next() else { return RedoMatch::Unmatched; };
        if candidates.next().is_some() { return RedoMatch::Ambiguous; }
        if Self::is_supported(row) { RedoMatch::Matched(Self::id(row)) } else { RedoMatch::Unsupported }
    }

    pub fn project(&self) -> Result<serde_json::Value, &'static str> {
        let nodes = self.nodes.iter().map(|row| {
            let mut node = serde_json::to_value(EngineSource {
                identity: row.identity.clone(), name: row.name.clone(), lang: row.lang.clone(), display_name: None,
                supports_latest: row.supports_latest, is_configurable: None, content_warning: None,
                content_type: Some(row.content_type.clone()), upstream_broken: Some(row.upstream_broken),
            }).map_err(|_| INVALID_INVENTORY)?;
            node["desktopReadable"] = Self::is_supported(row).into();
            if let Some(search) = row.supports_search {
                node["supportsSearch"] = search.into();
            }
            Ok(node)
        }).collect::<Result<Vec<_>, &'static str>>()?;
        Ok(serde_json::json!({"engine":ReaderEngine::KotatsuRedo,"totalCount":nodes.len(),
            "complete":true,"nodes":nodes}))
    }
}

/// Validate the bounded output of the separately pinned, native-owned JVM
/// inventory command. Its metadata must remain distinct from pasted indexes.
pub fn redo_registry(bytes: &[u8]) -> Result<RedoRegistry, &'static str> {
    if bytes.is_empty() || bytes.len() > REDO_OUTPUT_LIMIT { return Err(INVALID_INVENTORY); }
    let wire: RedoInventoryWire = serde_json::from_slice(bytes).map_err(|_| INVALID_INVENTORY)?;
    if wire.engine != ReaderEngine::KotatsuRedo || wire.api_version != REDO_API_VERSION
        || wire.revision != REDO_REVISION || !wire.complete
        || !(1..=REDO_SOURCE_LIMIT).contains(&wire.total_count)
        || wire.nodes.len() != wire.total_count {
        return Err(INVALID_INVENTORY);
    }
    let mut registry = RedoRegistry::default();
    for row in wire.nodes {
        let ReaderIdentity::Source { engine: ReaderEngine::KotatsuRedo, ref id } = row.identity else {
            return Err(INVALID_INVENTORY);
        };
        let index = registry.nodes.len();
        if !valid_redo_source_id(id) || registry.ids.insert(id.clone(), index).is_some()
            || !valid_redo_text(&row.name, 500, false) || !valid_redo_text(&row.lang, 64, true)
            || !matches!(row.content_type.as_str(),
                "MANGA" | "MANHWA" | "MANHUA" | "HENTAI" | "COMICS" | "NOVEL"
                | "ONE_SHOT" | "DOUJINSHI" | "IMAGE_SET" | "ARTIST_CG" | "GAME_CG" | "OTHER" | "BOOK")
            || row.domains.len() > 32 {
            return Err(INVALID_INVENTORY);
        }
        let mut domains = std::collections::BTreeSet::new();
        for host in &row.domains {
            if !valid_redo_hostname(host) || !domains.insert(host) { return Err(INVALID_INVENTORY); }
            registry.hosts.entry(host.clone()).or_default().push(index);
        }
        registry.nodes.push(row);
    }
    Ok(registry)
}

pub fn project_redo_inventory(bytes: &[u8]) -> Result<serde_json::Value, &'static str> {
    redo_registry(bytes)?.project()
}

#[derive(Debug)]
pub enum EngineRoute {
    Capabilities(Vec<EngineCapabilities>),
    Suwayomi(ReadAction),
    RedoInventory,
    RedoRepository(RedoRepositoryAction),
    Redo(RedoAction),
}

impl EngineReadRequest {
    pub fn route(self) -> Result<EngineRoute, &'static str> {
        self.route_with_redo_inventory(false)
    }

    /// The native caller determines whether a reviewed Redo package was
    /// compiled into this build. No renderer field grants this capability.
    pub fn route_with_redo_inventory(self, redo_inventory: bool) -> Result<EngineRoute, &'static str> {
        self.route_with_redo_session(redo_inventory, false)
    }

    pub fn route_with_redo_session(self, redo_inventory: bool, redo_session: bool) -> Result<EngineRoute, &'static str> {
        let redo_session = redo_inventory && redo_session;
        let action = match self {
            Self::Capabilities {} => return Ok(EngineRoute::Capabilities(
                [ReaderEngine::Suwayomi, ReaderEngine::KotatsuRedo, ReaderEngine::Kaisoku]
                    .into_iter().map(|engine| capabilities(engine, redo_inventory, redo_session)).collect(),
            )),
            Self::Sources { engine: ReaderEngine::KotatsuRedo }
            | Self::SourceInventory { engine: ReaderEngine::KotatsuRedo } if redo_inventory => {
                return Ok(EngineRoute::RedoInventory);
            }
            Self::Repositories { engine: ReaderEngine::KotatsuRedo } if redo_inventory =>
                return Ok(EngineRoute::RedoRepository(RedoRepositoryAction::List)),
            Self::AddRepository { engine: ReaderEngine::KotatsuRedo, url } if redo_inventory =>
                return Ok(EngineRoute::RedoRepository(RedoRepositoryAction::Add { url })),
            Self::RefreshRepository { engine: ReaderEngine::KotatsuRedo, url } if redo_inventory =>
                return Ok(EngineRoute::RedoRepository(RedoRepositoryAction::Refresh { url })),
            Self::RemoveRepository { engine: ReaderEngine::KotatsuRedo, url } if redo_inventory =>
                return Ok(EngineRoute::RedoRepository(RedoRepositoryAction::Remove { url })),
            Self::RepositorySources { engine: ReaderEngine::KotatsuRedo, url } if redo_inventory =>
                return Ok(EngineRoute::RedoRepository(RedoRepositoryAction::Open { url })),
            Self::Repositories { .. } | Self::AddRepository { .. } | Self::RefreshRepository { .. }
            | Self::RemoveRepository { .. } | Self::RepositorySources { .. } => return Err(NOT_IMPLEMENTED),
            Self::Library { engine: ReaderEngine::KotatsuRedo } if redo_session =>
                return Ok(EngineRoute::Redo(RedoAction::Saved { library_only: true })),
            Self::History { engine: ReaderEngine::KotatsuRedo } if redo_session =>
                return Ok(EngineRoute::Redo(RedoAction::Saved { library_only: false })),
            Self::Catalogue { source, page, mode, query }
                if redo_session && source.engine() == ReaderEngine::KotatsuRedo => {
                let source = source.redo_id(IdentityKind::Source)?;
                if !(1..=10_000).contains(&page) { return Err(INVALID_ID); }
                let query = match (mode, query) {
                    (EngineCatalogueMode::Search, Some(query)) if valid_redo_text(query.trim(), 300, false) =>
                        Some(query.trim().to_owned()),
                    (EngineCatalogueMode::Search, _) => return Err(INVALID_ID),
                    (_, None) => None,
                    _ => return Err(INVALID_ID),
                };
                return Ok(EngineRoute::Redo(RedoAction::Catalogue { source, page, mode, query }));
            }
            Self::Manga { manga } if redo_session && manga.engine() == ReaderEngine::KotatsuRedo =>
                return Ok(EngineRoute::Redo(RedoAction::Manga { id: manga.redo_id(IdentityKind::Manga)? })),
            Self::Cover { manga } if redo_session && manga.engine() == ReaderEngine::KotatsuRedo =>
                return Ok(EngineRoute::Redo(RedoAction::Cover { id: manga.redo_id(IdentityKind::Manga)? })),
            Self::SetLibrary { manga, in_library } if redo_session && manga.engine() == ReaderEngine::KotatsuRedo =>
                return Ok(EngineRoute::Redo(RedoAction::SetLibrary { id: manga.redo_id(IdentityKind::Manga)?, in_library })),
            Self::Chapter { chapter } if redo_session && chapter.engine() == ReaderEngine::KotatsuRedo =>
                return Ok(EngineRoute::Redo(RedoAction::Chapter { id: chapter.redo_id(IdentityKind::Chapter)? })),
            Self::SessionPage { chapter, session, index } if redo_session && chapter.engine() == ReaderEngine::KotatsuRedo => {
                if index >= 2000 { return Err(INVALID_ID); }
                return Ok(EngineRoute::Redo(RedoAction::Page { id: chapter.redo_id(IdentityKind::Chapter)?,
                    session: redo_token(session)?, index }));
            }
            Self::Progress { chapter, session, index, finished } if redo_session && chapter.engine() == ReaderEngine::KotatsuRedo => {
                if index >= 2000 { return Err(INVALID_ID); }
                return Ok(EngineRoute::Redo(RedoAction::Progress { id: chapter.redo_id(IdentityKind::Chapter)?,
                    session: redo_token(session)?, index, finished }));
            }
            Self::CloseChapter { chapter, session } if redo_session && chapter.engine() == ReaderEngine::KotatsuRedo =>
                return Ok(EngineRoute::Redo(RedoAction::CloseChapter { id: chapter.redo_id(IdentityKind::Chapter)?,
                    session: redo_token(session)? })),
            Self::SessionPage { .. } => return Err(NOT_IMPLEMENTED),
            Self::Library { engine } => { require_suwayomi(engine)?; ReadAction::Library }
            Self::History { engine } => { require_suwayomi(engine)?; ReadAction::History }
            Self::Sources { engine } => { require_suwayomi(engine)?; ReadAction::Sources }
            Self::SourceInventory { engine } => { require_suwayomi(engine)?; ReadAction::SourceInventory }
            Self::Catalogue { source, page, mode, query } => ReadAction::Catalogue {
                source: source.source()?, page, mode: mode.as_str().to_owned(), query,
            },
            Self::Manga { manga } => ReadAction::Manga { id: manga.manga()? },
            Self::Cover { manga } => ReadAction::Cover { id: manga.manga()? },
            Self::SetLibrary { manga, in_library } => ReadAction::SetLibrary { id: manga.manga()?, in_library },
            Self::Chapter { chapter } => ReadAction::Chapter { id: chapter.chapter()? },
            Self::CloseChapter { chapter, session } => ReadAction::CloseChapter { chapter_id: chapter.chapter()?, session },
            Self::Page { chapter, index } => ReadAction::Page { chapter_id: chapter.chapter()?, index },
            Self::Progress { chapter, session, index, finished } => ReadAction::Progress {
                chapter_id: chapter.chapter()?, session, index, finished,
            },
        };
        Ok(EngineRoute::Suwayomi(action))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    fn identity(kind: &str, engine: &str, id: &str) -> Value {
        json!({"kind":kind,"engine":engine,"id":id})
    }
    fn route(request: Value) -> Result<EngineRoute, &'static str> {
        let wire: ReadAction = serde_json::from_value(json!({"kind":"engine-read","request":request})).unwrap();
        match wire { ReadAction::EngineRead { request } => request.route(), _ => panic!("engine-read was not decoded") }
    }

    #[test]
    fn exact_signed_source_ids_and_local_source() {
        for id in ["9007199254740993", "-9223372036854775808", "9223372036854775807", "0"] {
            assert!(matches!(route(json!({"kind":"catalogue","source":identity("source","suwayomi",id),"page":3,"mode":"search","query":"original fixture"})).unwrap(),
                EngineRoute::Suwayomi(ReadAction::Catalogue{source,page:3,mode,query:Some(query)}) if source==id && mode=="search" && query=="original fixture"));
        }
        for id in ["+1","01","-0","9223372036854775808","-9223372036854775809"," 42","https://example.invalid",""] {
            assert_eq!(route(json!({"kind":"catalogue","source":identity("source","suwayomi",id),"page":1,"mode":"popular"})).unwrap_err(),INVALID_ID);
        }
    }

    #[test]
    fn legacy_operations_preserve_database_ids_and_sessions() {
        let manga=identity("manga","suwayomi","2147483647");
        let chapter=identity("chapter","suwayomi","71");
        assert!(matches!(route(json!({"kind":"sources","engine":"suwayomi"})).unwrap(),EngineRoute::Suwayomi(ReadAction::Sources)));
        assert!(matches!(route(json!({"kind":"source-inventory","engine":"suwayomi"})).unwrap(),EngineRoute::Suwayomi(ReadAction::SourceInventory)));
        assert!(matches!(route(json!({"kind":"manga","manga":manga.clone()})).unwrap(),EngineRoute::Suwayomi(ReadAction::Manga{id:2147483647})));
        assert!(matches!(route(json!({"kind":"cover","manga":manga.clone()})).unwrap(),EngineRoute::Suwayomi(ReadAction::Cover{id:2147483647})));
        assert!(matches!(route(json!({"kind":"set-library","manga":manga,"inLibrary":true})).unwrap(),EngineRoute::Suwayomi(ReadAction::SetLibrary{id:2147483647,in_library:true})));
        assert!(matches!(route(json!({"kind":"chapter","chapter":chapter.clone()})).unwrap(),EngineRoute::Suwayomi(ReadAction::Chapter{id:71})));
        assert!(matches!(route(json!({"kind":"page","chapter":chapter.clone(),"index":4})).unwrap(),EngineRoute::Suwayomi(ReadAction::Page{chapter_id:71,index:4})));
        assert!(matches!(route(json!({"kind":"progress","chapter":chapter.clone(),"session":"chapter-9","index":4,"finished":false})).unwrap(),
            EngineRoute::Suwayomi(ReadAction::Progress{chapter_id:71,session,index:4,finished:false}) if session=="chapter-9"));
        assert!(matches!(route(json!({"kind":"close-chapter","chapter":chapter,"session":"chapter-9"})).unwrap(),
            EngineRoute::Suwayomi(ReadAction::CloseChapter{chapter_id:71,session}) if session=="chapter-9"));
        let legacy: ReadAction=serde_json::from_value(json!({"kind":"manga","id":71})).unwrap();
        assert!(matches!(legacy,ReadAction::Manga{id:71}));
    }

    #[test]
    fn foreign_engine_ids_never_fall_through() {
        for engine in ["kotatsu-redo","kaisoku"] {
            let source=identity("source",engine,"71");
            let manga=identity("manga",engine,"71");
            let chapter=identity("chapter",engine,"71");
            for request in [
                json!({"kind":"sources","engine":engine}),
                json!({"kind":"source-inventory","engine":engine}),
                json!({"kind":"catalogue","source":source,"page":1,"mode":"popular"}),
                json!({"kind":"manga","manga":manga.clone()}),
                json!({"kind":"cover","manga":manga.clone()}),
                json!({"kind":"set-library","manga":manga,"inLibrary":true}),
                json!({"kind":"chapter","chapter":chapter.clone()}),
                json!({"kind":"page","chapter":chapter.clone(),"index":0}),
                json!({"kind":"progress","chapter":chapter.clone(),"session":"chapter-1","index":0,"finished":true}),
                json!({"kind":"close-chapter","chapter":chapter,"session":"chapter-1"}),
            ] { assert_eq!(route(request).unwrap_err(),NOT_IMPLEMENTED); }
        }
    }

    #[test]
    fn kinds_and_database_ranges_are_enforced() {
        assert_eq!(route(json!({"kind":"manga","manga":identity("chapter","suwayomi","71")})).unwrap_err(),WRONG_KIND);
        assert_eq!(route(json!({"kind":"chapter","chapter":identity("source","suwayomi","71")})).unwrap_err(),WRONG_KIND);
        for id in ["0","-1","2147483648","9007199254740993","00071","71.0"] {
            assert_eq!(route(json!({"kind":"manga","manga":identity("manga","suwayomi",id)})).unwrap_err(),INVALID_ID);
            assert_eq!(route(json!({"kind":"chapter","chapter":identity("chapter","suwayomi",id)})).unwrap_err(),INVALID_ID);
        }
    }

    #[test]
    fn wire_rejects_unknown_engines_operations_and_authority() {
        for request in [
            json!({"kind":"sources","engine":"aidoku"}),
            json!({"kind":"sources","engine":"suwayomi","url":"https://example.invalid"}),
            json!({"kind":"manga","manga":{"kind":"manga","engine":"suwayomi","id":71}}),
            json!({"kind":"manga","manga":{"kind":"manga","engine":"suwayomi","id":"71","url":"file:///fixture"}}),
            json!({"kind":"install-extension","package":"example"}),
            json!({"kind":"engine-read","request":{"kind":"sources","engine":"suwayomi"}}),
            json!({"kind":"catalogue","source":identity("source","suwayomi","71"),"page":1,"mode":"arbitrary"}),
        ] { assert!(serde_json::from_value::<ReadAction>(json!({"kind":"engine-read","request":request})).is_err()); }
    }

    #[test]
    fn qualified_inventory_keeps_declared_language_and_signed_ids() {
        let raw = json!({"totalCount":6,"complete":true,"nodes":[
            {"id":"-9223372036854775808","name":"Fixture French","lang":"fr","supportsLatest":true,"isConfigurable":false,"contentWarning":"MIXED","displayName":"Fixture French (FR)","private":"not a public field"},
            {"id":"9007199254740993","name":"Fixture Portuguese","lang":"pt-BR","supportsLatest":false,"contentWarning":"FUTURE"},
            {"id":"9223372036854775807","name":"Fixture multilingual","lang":"all","supportsLatest":true},
            {"id":"0","name":"Fixture local","lang":"","supportsLatest":false}
        ]});
        let projected = project_suwayomi_inventory(raw).unwrap();
        assert_eq!(projected["engine"],"suwayomi");
        assert_eq!(projected["totalCount"],6);
        assert_eq!(projected["complete"],true);
        let rows = projected["nodes"].as_array().unwrap();
        assert_eq!(rows.len(),4);
        for (row, (id, lang)) in rows.iter().zip([
            ("-9223372036854775808","fr"),("9007199254740993","pt-BR"),
            ("9223372036854775807","all"),("0","")
        ]) {
            assert_eq!(row["identity"], identity("source","suwayomi",id));
            assert_eq!(row["lang"],lang);
            assert!(row.get("id").is_none());
            assert!(row.get("private").is_none());
        }
        assert_eq!(rows[0]["contentWarning"],"MIXED");
        assert!(rows[1]["contentWarning"].is_null());
        assert_eq!(rows[0]["isConfigurable"],false);
        assert!(rows[1]["isConfigurable"].is_null());
    }

    #[test]
    fn malformed_or_duplicate_source_inventory_is_not_partially_accepted() {
        let row = json!({"id":"71","name":"Fixture","lang":"tr","supportsLatest":true});
        for raw in [
            json!({"totalCount":1,"complete":false,"nodes":[row.clone()]}),
            json!({"totalCount":1,"complete":true,"nodes":[row.clone(),row.clone()]}),
            json!({"totalCount":2,"complete":true,"nodes":[row.clone(),row.clone()]}),
            json!({"totalCount":1001,"complete":true,"nodes":[]}),
            json!({"totalCount":1,"complete":true,"nodes":[{"id":71,"name":"Fixture","lang":"tr","supportsLatest":true}]}),
            json!({"totalCount":1,"complete":true,"nodes":[{"id":"71","name":"Fixture","lang":null,"supportsLatest":true}]})
        ] {
            assert_eq!(project_suwayomi_inventory(raw).unwrap_err(),INVALID_INVENTORY);
        }
    }

    fn redo_row(id: &str, lang: &str, content_type: &str, broken: bool) -> Value {
        json!({"identity":identity("source","kotatsu-redo",id),"name":"Original fixture",
            "lang":lang,"contentType":content_type,"upstreamBroken":broken,"domains":["reader.example.org"]})
    }

    fn redo_envelope(nodes: Vec<Value>) -> Value {
        json!({"engine":"kotatsu-redo","apiVersion":2,"revision":REDO_REVISION,
            "totalCount":nodes.len(),"complete":true,"nodes":nodes})
    }

    fn project_redo(raw: &Value) -> Result<Value, &'static str> {
        project_redo_inventory(&serde_json::to_vec(raw).unwrap())
    }

    #[test]
    fn redo_inventory_keeps_language_provenance_and_unknown_capabilities() {
        let projected = project_redo(&redo_envelope(vec![
            redo_row("FIXTURE_EN","en","COMICS",false),
            redo_row("FIXTURE_BR","pt-BR","MANHWA",true),
            redo_row("FIXTURE_ALL","all","MANGA",false),
            redo_row("FIXTURE_UNKNOWN","","BOOK",false),
        ])).unwrap();
        assert_eq!(projected["engine"],"kotatsu-redo");
        assert_eq!(projected["totalCount"],4);
        assert_eq!(projected["complete"],true);
        let rows = projected["nodes"].as_array().unwrap();
        assert_eq!(rows[1]["identity"],identity("source","kotatsu-redo","FIXTURE_BR"));
        assert_eq!(rows[1]["lang"],"pt-BR");
        assert_eq!(rows[1]["contentType"],"MANHWA");
        assert_eq!(rows[1]["upstreamBroken"],true);
        assert_eq!(rows[0]["desktopReadable"],true);
        assert_eq!(rows[1]["desktopReadable"],false);
        assert_eq!(rows[3]["desktopReadable"],false);
        assert_eq!(rows[2]["lang"],"all");
        assert_eq!(rows[3]["lang"],"");
        for row in rows {
            assert!(row["supportsLatest"].is_null());
            assert!(row["isConfigurable"].is_null());
            assert!(row["contentWarning"].is_null());
            assert!(row.get("domains").is_none());
        }
    }

    #[test]
    fn redo_inventory_supports_the_larger_catalogue_without_truncation() {
        let nodes = (0..1201).map(|i| redo_row(&format!("FIXTURE_{i}"),"fr","MANGA",false)).collect();
        let projected = project_redo(&redo_envelope(nodes)).unwrap();
        assert_eq!(projected["totalCount"],1201);
        assert_eq!(projected["nodes"].as_array().unwrap().len(),1201);
    }

    #[test]
    fn redo_inventory_rejects_malformed_or_cross_engine_output() {
        let valid = redo_envelope(vec![redo_row("FIXTURE_EN","en","COMICS",false)]);
        for (field, value) in [
            ("engine",json!("kaisoku")),("apiVersion",json!(1)),("revision",json!("unreviewed")),
            ("totalCount",json!(2)),("totalCount",json!(10001)),("complete",json!(false)),
            ("untrusted",json!("https://example.invalid"))
        ] {
            let mut raw = valid.clone();
            raw[field] = value;
            assert_eq!(project_redo(&raw).unwrap_err(),INVALID_INVENTORY);
        }
        for (field, value) in [
            ("identity",identity("source","suwayomi","1234")),
            ("identity",identity("chapter","kotatsu-redo","FIXTURE_EN")),
            ("identity",identity("source","kotatsu-redo","https://example.invalid")),
            ("identity",identity("source","kotatsu-redo","abc")),
            ("name",json!(" ")),("lang",json!("\n")),("contentType",json!("UNKNOWN_TYPE")),
            ("upstreamBroken",json!(null)),("private",json!("fixture")),
            ("domains",json!(["127.0.0.1"])),("domains",json!(["0x7f.0.0.1"])),
            ("domains",json!(["login@reader.example.org"])),
            ("domains",json!(["reader.example.org","reader.example.org"]))
        ] {
            let mut raw = valid.clone();
            raw["nodes"][0][field] = value;
            assert_eq!(project_redo(&raw).unwrap_err(),INVALID_INVENTORY);
        }
        assert_eq!(project_redo(&redo_envelope(vec![])).unwrap_err(),INVALID_INVENTORY);
        let row = redo_row("FIXTURE_EN","en","COMICS",false);
        assert_eq!(project_redo(&redo_envelope(vec![row.clone(),row])).unwrap_err(),INVALID_INVENTORY);
        assert_eq!(project_redo_inventory(b"not-json").unwrap_err(),INVALID_INVENTORY);
        assert_eq!(project_redo_inventory(&vec![b' '; REDO_OUTPUT_LIMIT + 1]).unwrap_err(),INVALID_INVENTORY);
    }

    #[test]
    fn redo_inventory_route_requires_native_package_and_grants_no_other_operations() {
        let dispatch = |request: Value, enabled: bool| {
            let request: EngineReadRequest = serde_json::from_value(request).unwrap();
            request.route_with_redo_inventory(enabled)
        };
        for kind in ["sources","source-inventory"] {
            let request = json!({"kind":kind,"engine":"kotatsu-redo"});
            assert_eq!(dispatch(request.clone(),false).unwrap_err(),NOT_IMPLEMENTED);
            assert!(matches!(dispatch(request,true).unwrap(),EngineRoute::RedoInventory));
            assert_eq!(dispatch(json!({"kind":kind,"engine":"kaisoku"}),true).unwrap_err(),NOT_IMPLEMENTED);
        }
        for request in [
            json!({"kind":"catalogue","source":identity("source","kotatsu-redo","FIXTURE_SOURCE"),"page":1,"mode":"popular"}),
            json!({"kind":"manga","manga":identity("manga","kotatsu-redo","71")}),
            json!({"kind":"set-library","manga":identity("manga","kotatsu-redo","71"),"inLibrary":true}),
            json!({"kind":"chapter","chapter":identity("chapter","kotatsu-redo","71")}),
        ] {
            assert_eq!(dispatch(request,true).unwrap_err(),NOT_IMPLEMENTED);
        }
        let EngineRoute::Capabilities(rows) = dispatch(json!({"kind":"capabilities"}),true).unwrap()
            else { panic!("expected capabilities"); };
        let rows = serde_json::to_value(rows).unwrap();
        assert_eq!(rows[1],json!({"engine":"kotatsu-redo","implemented":true,"inventory":true,"browse":false,"read":false,"library":false}));
        assert_eq!(rows[2]["inventory"],false);
    }

    #[test]
    fn redo_repositories_are_metadata_only_and_native_gated() {
        let route = |kind: &str, engine: &str, inventory: bool| {
            let mut raw = json!({"kind":kind,"engine":engine});
            if kind != "repositories" { raw["url"] = json!("https://example.org/index.json"); }
            serde_json::from_value::<EngineReadRequest>(raw).unwrap().route_with_redo_inventory(inventory)
        };
        for kind in ["repositories","add-repository","refresh-repository","remove-repository","repository-sources"] {
            assert!(matches!(route(kind,"kotatsu-redo",true).unwrap(),EngineRoute::RedoRepository(_)));
            assert_eq!(route(kind,"kotatsu-redo",false).unwrap_err(),NOT_IMPLEMENTED);
            assert_eq!(route(kind,"suwayomi",true).unwrap_err(),NOT_IMPLEMENTED);
            assert_eq!(route(kind,"kaisoku",true).unwrap_err(),NOT_IMPLEMENTED);
        }
        let raw=json!({"kind":"add-repository","engine":"kotatsu-redo","url":"https://example.org/index.json",
            "jar":"https://example.org/unknown.jar"});
        assert!(serde_json::from_value::<EngineReadRequest>(raw).is_err());
    }

    #[test]
    fn redo_session_routes_canonical_syntax_without_granting_capabilities() {
        let dispatch = |request: Value, enabled: bool| {
            let request: EngineReadRequest = serde_json::from_value(request).unwrap();
            request.route_with_redo_session(true, enabled)
        };
        let request = json!({"kind":"catalogue","source":identity("source","kotatsu-redo","MANGADEX"),
            "page":1,"mode":"search","query":" Original "});
        assert_eq!(dispatch(request.clone(),false).unwrap_err(),NOT_IMPLEMENTED);
        assert!(matches!(dispatch(request,true).unwrap(),EngineRoute::Redo(RedoAction::Catalogue {
            source,page:1,mode:EngineCatalogueMode::Search,query:Some(query)
        }) if source=="MANGADEX" && query=="Original"));
        for bad in ["lower_source","MANGADEX:1","https://example.invalid"] {
            assert!(dispatch(json!({"kind":"catalogue","source":identity("source","kotatsu-redo",bad),
                "page":1,"mode":"popular"}),true).is_err());
        }
        for bad in ["MANGADEX:+1","MANGADEX:01","MANGADEX:-0","MANGADEX:1:2","lower_source:1"] {
            assert!(dispatch(json!({"kind":"manga","manga":identity("manga","kotatsu-redo",bad)}),true).is_err());
        }
        assert!(matches!(dispatch(json!({"kind":"manga","manga":identity("manga","kotatsu-redo","MANGADEX:-9223372036854775808")}),true).unwrap(),
            EngineRoute::Redo(RedoAction::Manga { .. })));
        let chapter=identity("chapter","kotatsu-redo","MANGADEX:1:-2");
        assert!(dispatch(json!({"kind":"page","chapter":chapter.clone(),"index":0}),true).is_err());
        let token="redo-0123456789abcdef0123456789abcdef";
        assert!(matches!(dispatch(json!({"kind":"session-page","chapter":chapter.clone(),"session":token,"index":0}),true).unwrap(),
            EngineRoute::Redo(RedoAction::Page { index:0, .. })));
        assert!(dispatch(json!({"kind":"session-page","chapter":chapter,"session":"chapter-1","index":0}),true).is_err());
        assert!(matches!(dispatch(json!({"kind":"library","engine":"kotatsu-redo"}),true).unwrap(),
            EngineRoute::Redo(RedoAction::Saved { library_only:true })));
        assert!(matches!(dispatch(json!({"kind":"history","engine":"suwayomi"}),true).unwrap(),
            EngineRoute::Suwayomi(ReadAction::History)));
        let EngineRoute::Capabilities(rows)=dispatch(json!({"kind":"capabilities"}),true).unwrap()
            else { panic!("expected capabilities"); };
        let rows=serde_json::to_value(rows).unwrap();
        assert!(rows[1].get("reviewedSources").is_none());
        assert!(matches!(dispatch(json!({"kind":"manga","manga":identity("manga","kotatsu-redo","OTHER_SOURCE:1")}),true).unwrap(),
            EngineRoute::Redo(RedoAction::Manga { .. })));
        assert_eq!(rows[1]["read"],true);
        assert_eq!(rows[2]["read"],false);
    }

    #[test]
    fn capabilities_do_not_claim_unimplemented_engines() {
        let EngineRoute::Capabilities(rows)=route(json!({"kind":"capabilities"})).unwrap() else { panic!("expected capabilities"); };
        assert_eq!(serde_json::to_value(rows).unwrap(),json!([
            {"engine":"suwayomi","implemented":true,"inventory":true,"browse":true,"read":true,"library":true},
            {"engine":"kotatsu-redo","implemented":false,"inventory":false,"browse":false,"read":false,"library":false},
            {"engine":"kaisoku","implemented":false,"inventory":false,"browse":false,"read":false,"library":false}
        ]));
    }
}
