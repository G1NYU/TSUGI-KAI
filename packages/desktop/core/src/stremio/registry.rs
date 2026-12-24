//! Native addon review and source registry. Profile scoping and Windows
//! protected persistence are handled in the profiles and store modules.
use super::{Endpoint, Manifest, Declaration, Result, ItemResource, items::OptionSummary};
use crate::bridge::Outbound;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{collections::{BTreeMap, BTreeSet}, fmt, sync::{mpsc, Arc, Mutex}, thread, time::{Duration, Instant}};

mod accounts;
mod browse;
mod stream_progress;
mod mdblist;
mod simkl;
mod tmdb;
mod history;
mod collections;
mod refract;
mod mal_anime;
pub use mal_anime::Entry as MalAnimeEntry;
pub use history::Progress as WatchProgress;
pub use refract::WatchHint as RefractWatchHint;
pub use collections::Entry as WatchCollectionEntry;
pub use accounts::Provider as ImportProvider;
mod profiles;
pub mod discord_webhook;
#[cfg(windows)]
mod store;
#[cfg(windows)]
mod refract_delivery;
#[cfg(windows)]
mod simkl_delivery;
#[cfg(windows)]
mod trakt_delivery;
#[cfg(windows)]
mod nuvio_lifecycle;

const MAX_SOURCES: usize = 128;
const MAX_STREAM_ROUTES:usize=3;
const STREAM_PROVIDER_BUDGET:Duration=Duration::from_secs(20);

// Official Cinemeta fallback for movie/series browsing when a profile only
// installs stream addons. Not an installed source and never a stream provider.
fn public_catalog_source()->Result<Source>{
    let manifest=Manifest::parse(br#"{"id":"com.linvo.cinemeta","name":"Cinemeta","version":"3.0.14","types":["movie","series"],"idPrefixes":["tt"],"resources":["catalog","meta"],"catalogs":[{"type":"movie","id":"top","name":"Popular movies","extra":[{"name":"search"},{"name":"skip"}]},{"type":"series","id":"top","name":"Popular series","extra":[{"name":"search"},{"name":"skip"}]},{"type":"movie","id":"imdbRating","name":"Featured movies","extra":[{"name":"skip"}]},{"type":"series","id":"imdbRating","name":"Featured series","extra":[{"name":"skip"}]}]}"#)?;
    Ok(Source{id:0,endpoint:Endpoint::parse("https://v3-cinemeta.strem.io/manifest.json")?,manifest,enabled:true})
}
// Fixed public metadata only: no installed addon, catalog or stream capabilities.
fn public_anime_source()->Result<Source>{
    let manifest=Manifest::parse(br#"{"id":"community.anime.kitsu","name":"Anime Kitsu","version":"0.0.10","types":["anime","movie","series"],"idPrefixes":["kitsu:"],"resources":["meta"],"catalogs":[]}"#)?;
    Ok(Source{id:0,endpoint:Endpoint::parse("https://anime-kitsu.strem.fun/manifest.json")?,manifest,enabled:true})
}
fn public_metadata_source(id:&str)->Result<Source>{
    if id.strip_prefix("tt").is_some_and(|n|!n.is_empty()&&n.len()<=12&&n.bytes().all(|b|b.is_ascii_digit())){
        public_catalog_source()
    }else if id.strip_prefix("kitsu:").is_some_and(|n|!n.is_empty()&&n.len()<=10&&n.bytes().all(|b|b.is_ascii_digit())&&!n.starts_with('0')){
        public_anime_source()
    }else{Err("unsupported-resource")}
}
const REVIEW_TTL: Duration = Duration::from_secs(300);

#[derive(Clone,Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
pub struct VideoRoute{media_type:String,video_id:String}
/// Separate review/install protocol; it never enters the Stremio manifest
/// path or the media-grant path. Activation is not exposed.
#[derive(Deserialize)]
#[serde(tag="kind", rename_all="kebab-case", rename_all_fields="camelCase", deny_unknown_fields)]
pub enum NuvioAction {
    List,
    Review { url:String },
    Select { review_id:u32, scraper_id:String, confirmed_origin:String },
    Install { review_id:u32, sha256:String, origins:Vec<String>, replace_id:Option<u32> },
    Cancel,
    Remove { plugin_id:u32 },
}
#[derive(Deserialize)]
#[serde(tag="kind", rename_all="kebab-case", rename_all_fields="camelCase", deny_unknown_fields)]
pub enum Action {
    Nuvio { action:NuvioAction },
    ProfileList,
    ProfileCreate { name: String },
    ProfileRename { profile_id: u32, name: String },
    ProfileSwitch { profile_id: u32 },
    ProfileRemove { profile_id: u32, confirmed_name: String },
    ProfileRequest { profile_id: u32, action: Box<Action> },
    ImportConnect { provider: ImportProvider, email: String, password: String },
    ImportNuvioProfile { import_id: u32, remote_profile: u32 },
    ImportReview { import_id: u32, selected: Vec<u32> },
    ImportApply { import_id: u32 },
    ImportRetry { import_id: u32 },
    ImportCancel { import_id: u32 },
    List,
    Review { url: String },
    ReviewReplacement { source_id:u32, url:String },
    ReplaceSource { source_id:u32, review_id:u32 },
    RefreshSource { source_id:u32 },
    ConfigureSource { source_id:u32 },
    Install { review_id: u32 },
    CancelReview { review_id: u32 },
    SetEnabled { source_id: u32, enabled: bool },
    Move { source_id: u32, position: usize },
    Remove { source_id: u32 },
    Catalog { source_id: u32, media_type: String, catalog_id: String, extras: BTreeMap<String,String> },
    // Browsing-only reads cannot establish MAL or media review handles.
    BrowseCatalog { source_id: u32, media_type: String, catalog_id: String, extras: BTreeMap<String,String> },
    Metadata { source_id: u32, media_type: String, item_id: String },
    // Passive title discovery cannot create or invalidate stream reviews.
    BrowseMetadata { source_id: u32, media_type: String, item_id: String },
    ItemOptions { source_id: u32, media_type: String, video_id: String, subtitles: bool },
    AllStreamOptions { media_type: String, video_id: String, #[serde(default)] alternatives:Vec<VideoRoute> },
    AllSubtitleOptions { media_type: String, video_id: String, source_ids: Vec<u32>, #[serde(default)] alternatives:Vec<VideoRoute> },
    InspectSubtitle { review_id: u32, option_index: usize },
    BeginSubtitleOptions { media_type:String, video_id:String, source_ids:Vec<u32>, #[serde(default)] alternatives:Vec<VideoRoute> },
    BeginStreamOptions { media_type:String, video_id:String, #[serde(default)] alternatives:Vec<VideoRoute> },
    PollStreamOptions { query_id:u32 },
    CancelStreamOptions { query_id:u32 },
    RetryStreamOptions { source_id:u32, media_type:String, video_id:String },
    PrepareMedia { review_id: u32, option_index: usize, start_ms: u64 },
    MalAnimeList,
    MalAnimeImport { entries: Vec<MalAnimeEntry> },
    MalAnimeRemove { mal_id: u32 },
    MalAnimeMatch { mal_id:u32,source_id:u32,media_type:String,item_id:String },
    MalAnimeUnmatch { mal_id:u32 },
    WatchHistory,
    WatchCollections,
    WatchCollectionSet { collection:String,item:WatchCollectionEntry,enabled:bool, #[serde(default)] position:Option<usize> },
    WatchRecord { progress: WatchProgress, #[serde(default)] viewing_id: Option<String>, #[serde(default)] refract_hint: Option<RefractWatchHint> },
    WatchRemove { media_type: String, item_id: String, video_id: String },
    RefractStatus,
    RefractServerStatus { scope:String },
    RefractServerLink { scope:String,enabled:bool },
    RefractServerRecord { scope:String,binding_id:String,progress:WatchProgress,viewing_id:String },
    RefractConnect { key: String },
    WatchComplete { media_type:String,item_id:String,video_id:String,updated_at:u64 },
    RefractThreshold { percent:Option<u8> },
    RefractEnable { enabled: bool },
    RefractDisconnect { discard_pending: bool },
    RefractSync,
    RefractWatchlist { media_type: String, item_id: String, add: bool },
    TmdbSearch { query:String },
    TmdbPopular { media_type:String },
    TmdbProviderCatalog { media_type:String, provider:String, region:String },
    TmdbDiscoveryCatalog { media_type:String, collection:String },
    TmdbAsianDrama { origin_country:String, page:u32, #[serde(default)] featured:bool },
    TmdbFilmCatalog { genre:Option<u32>, origin_country:Option<String> },
    TmdbTitle { media_type:String,item_id:String },
    TmdbReviews { media_type:String,item_id:String },
    TraktThemes { media_type:String,item_id:String },
    #[cfg(windows)]
    Trakt { action:trakt_delivery::Command },
    TmdbIdentity { media_type:String,item_id:String },
    TmdbSeason { tmdb_id:u64,season:u32 },
    TmdbWatchProviders { media_type:String,tmdb_id:u64 },
    TmdbCollection { collection_id:u64,tmdb_id:u64 },
    WatchSetupStatus,
    TmdbConnect { key: String },
    TmdbDisconnect,
    PosterPatternStatus,
    PosterPatternSave { pattern: Option<String> },
    SimklStatus,
    SimklAutoEnable { enabled:bool },
    SimklAutoClearReview,
    SimklPinStart { client_id: String },
    SimklPinPoll,
    SimklPinCancel,
    SimklDisconnect,
    SimklListSet { media_type:String,item_id:String,status:String },
    SimklCompletion { media_type:String,item_id:String,video_id:String,updated_at:u64 },
    SimklLibrary,
    SimklLibraryReview,
    SimklLibraryApply { review_id:u32 },
    SimklLibraryCancel { review_id:u32 },
    SimklTitleState { media_type:String,item_id:String },
    DiscordWebhook { action: discord_webhook::Command },
    MdblistStatus,
    MdblistConnect { key: String },
    MdblistDisconnect,
    MdblistLists,
    MdblistPage { list_id:u32, offset:u32 },
    WatchRating { provider:String, media_type:String, item_id:String },
}
impl fmt::Debug for Action {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        // Inbound's derived Debug must never print private URLs or filters.
        f.write_str("StremioAction(<redacted>)")
    }
}

/// Kai keeps the native profile, editorial metadata and Refract store but not
/// the direct addon Watch pipeline. Unknown/new registry actions fail closed;
/// a profile envelope cannot be nested to recover disabled functionality.
pub fn kai_action_allowed(action: &Action) -> bool {
    match action {
        Action::ProfileList | Action::ProfileCreate { .. } | Action::ProfileRename { .. }
        | Action::ProfileSwitch { .. } | Action::ProfileRemove { .. } => true,
        Action::ProfileRequest { action, .. } => match action.as_ref() {
            // Only fixed public metadata is allowed for editorial calendars.
            Action::BrowseMetadata { source_id: 0, .. } => true,
            Action::WatchSetupStatus | Action::TmdbSearch { .. } | Action::TmdbPopular { .. }
            | Action::TmdbProviderCatalog { .. } | Action::TmdbDiscoveryCatalog { .. }
            | Action::TmdbAsianDrama { .. } | Action::TmdbFilmCatalog { .. }
            | Action::TmdbTitle { .. } | Action::TmdbReviews { .. } | Action::TraktThemes { .. }
            | Action::TmdbIdentity { .. } | Action::TmdbSeason { .. }
            | Action::TmdbWatchProviders { .. } | Action::TmdbCollection { .. }
            | Action::TmdbConnect { .. } | Action::TmdbDisconnect
            | Action::WatchRating { .. } | Action::WatchHistory | Action::WatchCollections
            | Action::RefractStatus | Action::RefractConnect { .. } | Action::RefractEnable { .. }
            | Action::RefractThreshold { .. } | Action::RefractDisconnect { .. }
            | Action::RefractSync | Action::RefractServerStatus { .. }
            | Action::RefractServerLink { .. } | Action::RefractServerRecord { .. }
            | Action::DiscordWebhook { .. } => true,
            _ => false,
        },
        _ => false,
    }
}

#[derive(Clone)]
struct Reviewed {
    id: u32,
    endpoint: Endpoint,
    manifest: Manifest,
    created: Instant,
    replace_id: Option<u32>,
}
#[derive(Clone)]
struct Source {
    id: u32,
    endpoint: Endpoint,
    manifest: Manifest,
    enabled: bool,
}

#[derive(Clone)]
struct MediaReview {
    id:u32, source_id:u32, media_type:String, video_id:String, subtitles:bool,
    rows:Vec<OptionSummary>, created:Instant,
}
#[derive(Clone)]
struct StreamQuery{
    media_type:String,video_id:String,routes:BTreeMap<u32,Vec<VideoRoute>>,created:Instant,
}
/// Short-lived native-only handoff. Never serialized or formatted with Debug.
#[derive(Clone)]
pub struct MediaGrant {
    id:u32, profile_id:u32, media_type:String, video_id:String,
    url:String, language:Option<String>, subtitles:bool, start_ms:u64, created:Instant,
}
impl MediaGrant {
    pub fn id(&self)->u32{self.id}
    pub fn identity(&self)->(u32,&str,&str){(self.profile_id,&self.media_type,&self.video_id)}
    pub fn is_subtitle(&self)->bool{self.subtitles}
    pub fn subtitle(&self)->(&str,&str){(&self.url,self.language.as_deref().unwrap_or(""))}
    pub fn load(&self)->crate::playback::Load{
        crate::playback::Load{url:self.url.clone(),headers:BTreeMap::new(),start_ms:self.start_ms as f64,
            append:false,live:false,audio_languages:Vec::new(),subtitle_languages:Vec::new(),
            subtitle_mode:crate::playback::SubtitleMode::Default}
    }
}
#[derive(Default)]
struct GrantSlot { generation:u64, grant:Option<MediaGrant> }
#[derive(Clone)]
struct MalCatalogReview { source_id:u32, items:Vec<(String,String,String)>, created:Instant }

#[derive(Clone, Default)]
struct Registry {
    sequence: u32,
    sources: Vec<Source>,
    #[cfg(windows)]
    nuvio_plugins:super::nuvio_install::Installations,
    pending: Option<Reviewed>,
    import: Option<accounts::Flow>,
    media_review: Option<MediaReview>,
    stream_reviews: Vec<MediaReview>,
    stream_query: Option<StreamQuery>,
    progressive: Option<stream_progress::Progress>,
    grant: Option<MediaGrant>,
    mdblist: mdblist::Connection,
    discord_webhooks: discord_webhook::Connection,
    simkl: simkl::Connection,
    #[cfg(windows)]
    trakt_completion: Option<(crate::trakt::Completion,u64)>,
    tmdb: tmdb::Connection,
    poster_pattern: Option<super::artwork::Pattern>,
    account_provider: Option<accounts::Provider>,
    history: history::History,
    collections: collections::Collections,
    refract: refract::Connection,
    mal_anime: mal_anime::Collection,
    mal_review: Option<MalCatalogReview>,
}

/// Only bounded display fields and declared capabilities cross the bridge.
/// No configured endpoint, private artwork, raw manifest, config fields or headers.
fn summary(manifest: &Manifest) -> Value {
    let resources: BTreeSet<&str> = manifest.resources.iter().map(|r| match r {
        Declaration::Name(name) | Declaration::Detailed { name, .. } => name.as_str(),
    }).filter(|name| matches!(*name,"catalog"|"meta"|"stream"|"subtitles")).collect();
    let catalogs: Vec<_> = manifest.declared_catalogs().map(|catalog| {
        let extras: Vec<_> = catalog.extra.iter().map(|extra| json!({
            "name":extra.name,"required":extra.is_required,"options":extra.options,"optionsLimit":extra.options_limit
        })).collect();
        json!({"id":catalog.id,"mediaType":catalog.kind,"name":catalog.name,"extras":extras})
    }).collect();
    json!({
        "id":manifest.id,"name":manifest.name,"version":manifest.version,"logo":manifest.logo,
        "resources":resources,"catalogs":catalogs,"configurable":manifest.behavior_hints.configurable,
        "configurationRequired":manifest.behavior_hints.configuration_required,
        "p2p":manifest.behavior_hints.p2p,"adult":manifest.behavior_hints.adult
    })
}

impl Registry {
    fn record_watch(&mut self,progress:WatchProgress,viewing_id:Option<String>,playback:bool,refract_hint:Option<RefractWatchHint>)->Result<Value>{
        let completed=self.history.completed_at(&progress,viewing_id.as_deref()).is_some();
        let result=self.history.record(progress.clone(),viewing_id.clone())?;
        if playback&&!completed&&progress.completed&&viewing_id.is_some(){
            if let Some(at)=self.history.completed_at(&progress,viewing_id.as_deref()){
                self.simkl.enqueue_completion(&progress,at);
                #[cfg(windows)]
                if let Some(stamp)=history::utc_string(at) {
                    self.trakt_completion=crate::trakt::Completion::from_watch(&progress.media_type,&progress.item_id,&progress.video_id,&stamp).map(|event|(event,at));
                }
            }
        }
        if !completed&&self.refract.qualifies(&progress,viewing_id.as_deref())&&let Some(at)=self.history.claim_refract(){
            // Project only the outbound event. Local progress keeps its real position.
            let mut watched=progress;
            watched.completed=true;
            if let Some(hint)=refract_hint.as_ref(){self.refract.enqueue_with_hint(&watched,at,viewing_id.as_deref(),Some(hint));}
            else{self.refract.enqueue(&watched,at,viewing_id.as_deref());}
        }
        Ok(result)
    }

    fn list(&self) -> Value {
        let sources: Vec<_> = self.sources.iter().map(|source| json!({
            "sourceId":source.id,"enabled":source.enabled,"manifest":summary(&source.manifest)
        })).collect();
        json!({"sources":sources})
    }
    fn expire(&mut self) {
        self.simkl.expire_review();
        if self.pending.as_ref().is_some_and(|p| p.created.elapsed() >= REVIEW_TTL) { self.pending = None; }
        if self.import.as_ref().is_some_and(|p| p.expired()) { self.import = None; }
        if self.media_review.as_ref().is_some_and(|p|p.created.elapsed()>=REVIEW_TTL){self.media_review=None;}
        self.stream_reviews.retain(|p|p.created.elapsed()<REVIEW_TTL);
        if self.stream_query.as_ref().is_some_and(|query|query.created.elapsed()>=REVIEW_TTL){self.stream_query=None;self.progressive=None;}
        if self.mal_review.as_ref().is_some_and(|p|p.created.elapsed()>=REVIEW_TTL){self.mal_review=None;}
        if self.grant.as_ref().is_some_and(|p|p.created.elapsed()>=Duration::from_secs(15)){self.grant=None;}
    }
    fn check_endpoint(&self, endpoint: &Endpoint) -> Result<()> {
        if self.sources.len() >= MAX_SOURCES { return Err("source-limit"); }
        if self.sources.iter().any(|s| s.endpoint.0 == endpoint.0) { return Err("duplicate"); }
        Ok(())
    }
    fn stage(&mut self, endpoint: Endpoint, manifest: Manifest) -> Result<Value> {
        self.check_endpoint(&endpoint)?;
        self.sequence = self.sequence.checked_add(1).ok_or("source-limit")?;
        let id = self.sequence;
        let data = json!({"reviewId":id,"manifest":summary(&manifest)});
        self.pending = Some(Reviewed { id, endpoint, manifest, created:Instant::now(), replace_id:None });
        Ok(data)
    }
    fn validate_replacement_endpoint(&self, source_id:u32, endpoint:&Endpoint)->Result<usize>{
        let index=self.source_index(source_id)?;
        if self.sources[index].endpoint.0.origin()!=endpoint.0.origin(){return Err("replacement-origin");}
        if self.sources.iter().any(|source|source.id!=source_id&&source.endpoint.0==endpoint.0){return Err("duplicate");}
        Ok(index)
    }
    fn validate_replacement_manifest(&self,index:usize,manifest:&Manifest)->Result<()>{
        if self.sources[index].manifest.id!=manifest.id{return Err("replacement-identity");}
        if manifest.behavior_hints.configuration_required{return Err("configuration-required");}
        Ok(())
    }
    fn stage_replacement(&mut self,source_id:u32,endpoint:Endpoint,manifest:Manifest)->Result<Value>{
        let index=self.validate_replacement_endpoint(source_id,&endpoint)?;
        self.validate_replacement_manifest(index,&manifest)?;
        self.sequence=self.sequence.checked_add(1).ok_or("source-limit")?;
        let id=self.sequence;
        let data=json!({"reviewId":id,"sourceId":source_id,"manifest":summary(&manifest)});
        self.pending=Some(Reviewed{id,endpoint,manifest,created:Instant::now(),replace_id:Some(source_id)});
        Ok(data)
    }
    fn configure_source_url(&self,source_id:u32)->Result<url::Url>{
        let source=&self.sources[self.source_index(source_id)?];
        if !source.manifest.behavior_hints.configurable&&!source.manifest.behavior_hints.configuration_required{return Err("not-configurable");}
        source.endpoint.configure_url()
    }
    fn source_index(&self, id: u32) -> Result<usize> {
        self.sources.iter().position(|source| source.id == id).ok_or("unknown-source")
    }
    /// Try another exact route only after a valid empty response. A provider
    /// error (including auth/rate/network) or any nonempty response stops the
    /// lookup. All alternatives share the original 20-second provider budget.
    /// The winning route is preferred on retry without changing logical IDs.
    fn resolve_stream_routes(source:&Source,routes:&[VideoRoute],fetcher:&impl Fn(&Source,&str,&str,Duration)->Result<Vec<OptionSummary>>)->(usize,Result<Vec<OptionSummary>>){
        let started=Instant::now();
        for (index,route) in routes.iter().take(MAX_STREAM_ROUTES).enumerate(){
            let remaining=STREAM_PROVIDER_BUDGET.saturating_sub(started.elapsed());
            if remaining.is_zero(){return (index,Err("network"));}
            match fetcher(source,&route.media_type,&route.video_id,remaining){
                Ok(rows) if rows.is_empty()=>{},
                result=>return (index,result),
            }
        }
        (0,Ok(vec![]))
    }
    fn prefer_stream_route(routes:&mut Vec<VideoRoute>,index:usize){
        if index>0&&index<routes.len(){
            let chosen=routes.remove(index);
            routes.insert(0,chosen);
        }
    }
    /// Resolve one selected video against every compatible enabled source,
    /// retaining exact native-only reviews and independent provider outcomes.
    fn review_all_streams(&mut self,kind:&str,video:&str,alternatives:&[VideoRoute],fetcher:impl Fn(&Source,&str,&str,Duration)->Result<Vec<OptionSummary>>+Sync)->Result<Value>{
        if !super::type_valid(kind)||!super::id_valid(video)||alternatives.len()>8||
            alternatives.iter().any(|route|!super::type_valid(&route.media_type)||!super::id_valid(&route.video_id)){return Err("invalid-resource");}
        self.media_review=None;self.stream_reviews.clear();self.stream_query=None;self.progressive=None;
        let mut routes=vec![VideoRoute{media_type:kind.to_owned(),video_id:video.to_owned()}];
        for route in alternatives{
            if !routes.iter().any(|old|old.media_type==route.media_type&&old.video_id==route.video_id){routes.push(route.clone());}
        }
        let providers:Vec<_>=self.sources.iter().filter(|source|source.enabled&&source.manifest.resources.iter().any(|resource|match resource{
            Declaration::Name(name)|Declaration::Detailed{name,..}=>name=="stream",
        })).collect();
        // Up to three distinct manifest-compatible exact routes per provider.
        // The logical identity stays the same for subtitle grants, history
        // and source switching, even when an alternate provides the stream.
        let eligible:Vec<_>=providers.iter().filter_map(|source|{
            let compatible:Vec<_>=routes.iter().filter(|route|source.manifest.supports(ItemResource::Stream,&route.media_type,&route.video_id))
                .take(MAX_STREAM_ROUTES).cloned().collect();
            (!compatible.is_empty()).then_some((*source,compatible))
        }).collect();
        let mut selected_routes=BTreeMap::new();
        let mut groups=BTreeMap::new();
        let mut reviews=Vec::with_capacity(eligible.len());
        let mut sequence=self.sequence;
        for chunk in eligible.chunks(8){
            let results=thread::scope(|scope|{
                let fetch=&fetcher;
                let workers:Vec<_>=chunk.iter().map(|(source,routes)|scope.spawn(move||Self::resolve_stream_routes(source,routes,fetch))).collect();
                workers.into_iter().map(|worker|worker.join().unwrap_or((0,Err("request")))).collect::<Vec<_>>()
            });
            for ((source,routes),(selected,result)) in chunk.iter().zip(results){
                let mut preferred=routes.clone();
                Self::prefer_stream_route(&mut preferred,selected);
                selected_routes.insert(source.id,preferred);
                match result{
                    Ok(rows)=>{
                        sequence=sequence.checked_add(1).ok_or("source-limit")?;
                        groups.insert(source.id,json!({"sourceId":source.id,"reviewId":sequence,"options":rows,"error":null}));
                        reviews.push(MediaReview{id:sequence,source_id:source.id,media_type:kind.to_owned(),video_id:video.to_owned(),subtitles:false,rows,created:Instant::now()});
                    }
                    Err(error)=>{groups.insert(source.id,json!({"sourceId":source.id,"reviewId":null,"options":[],"error":error}));},
                }
            }
        }
        // Start review expiry when the whole result becomes usable.
        let created=Instant::now();
        for review in &mut reviews{review.created=created;}
        let groups:Vec<_>=providers.iter().map(|source|groups.remove(&source.id).unwrap_or_else(||json!({
            "sourceId":source.id,"reviewId":null,"options":[],"error":"unsupported-resource"
        }))).collect();
        self.sequence=sequence;self.stream_reviews=reviews;
        self.stream_query=Some(StreamQuery{media_type:kind.to_owned(),video_id:video.to_owned(),routes:selected_routes,created});
        Ok(json!({"mediaType":kind,"videoId":video,"groups":groups}))
    }
    fn retry_stream(&mut self,source_id:u32,kind:&str,video:&str,fetcher:impl Fn(&Source,&str,&str,Duration)->Result<Vec<OptionSummary>>)->Result<Value>{
        if self.progressive.as_ref().is_some_and(|p|p.resource==ItemResource::Subtitles){return Err("invalid-resource");}
        let query=self.stream_query.as_ref().filter(|query|query.created.elapsed()<REVIEW_TTL&&query.media_type==kind&&query.video_id==video).ok_or("expired-review")?;
        let mut routes=query.routes.get(&source_id).ok_or("unsupported-resource")?.clone();
        let created=query.created;
        let source=&self.sources[self.source_index(source_id)?];
        if !source.enabled{return Err("disabled-source");}
        routes.retain(|route|source.manifest.supports(ItemResource::Stream,&route.media_type,&route.video_id));
        if routes.is_empty(){return Err("unsupported-resource");}
        let (selected,result)=Self::resolve_stream_routes(source,&routes,&fetcher);
        Self::prefer_stream_route(&mut routes,selected);
        // Replace only the selected provider's native review.
        self.stream_reviews.retain(|review|review.source_id!=source_id);
        if created.elapsed()>=REVIEW_TTL{self.stream_query=None;self.stream_reviews.clear();return Err("expired-review");}
        if let Some(query)=self.stream_query.as_mut(){query.routes.insert(source_id,routes);}
        let group=match result{
            Ok(rows)=>{
                self.sequence=self.sequence.checked_add(1).ok_or("source-limit")?;
                let id=self.sequence;
                let group=json!({"sourceId":source_id,"reviewId":id,"options":rows,"error":null});
                self.stream_reviews.push(MediaReview{id,source_id,media_type:kind.to_owned(),video_id:video.to_owned(),subtitles:false,rows,created});
                group
            }
            Err(error)=>json!({"sourceId":source_id,"reviewId":null,"options":[],"error":error}),
        };
        Ok(json!({"mediaType":kind,"videoId":video,"group":group}))
    }
    /// A grouped review retains exact native-only subtitle handles from
    /// enabled, explicitly requested providers. Results never expose URLs.
    fn review_all_subtitles(&mut self,kind:&str,video:&str,source_ids:&[u32],alternatives:&[VideoRoute],fetcher:impl Fn(&Source,&str,&str,Duration)->Result<Vec<OptionSummary>>+Sync)->Result<Value>{
        if !super::type_valid(kind)||!super::id_valid(video)||source_ids.len()>MAX_SOURCES||
            source_ids.iter().copied().collect::<BTreeSet<_>>().len()!=source_ids.len()||alternatives.len()>8||
            alternatives.iter().any(|route|!super::type_valid(&route.media_type)||!super::id_valid(&route.video_id)){return Err("invalid-resource");}
        self.media_review=None;self.stream_reviews.clear();self.stream_query=None;self.progressive=None;
        let mut routes=vec![VideoRoute{media_type:kind.to_owned(),video_id:video.to_owned()}];
        for route in alternatives{
            if !routes.iter().any(|old|old.media_type==route.media_type&&old.video_id==route.video_id){routes.push(route.clone());}
        }
        let providers:Vec<_>=source_ids.iter().filter_map(|id|self.sources.iter().find(|source|source.id==*id&&source.enabled)).collect();
        let eligible:Vec<_>=providers.iter().filter_map(|source|{
            let compatible:Vec<_>=routes.iter().filter(|route|source.manifest.supports(ItemResource::Subtitles,&route.media_type,&route.video_id))
                .take(MAX_STREAM_ROUTES).cloned().collect();
            (!compatible.is_empty()).then_some((*source,compatible))
        }).collect();
        let mut groups=BTreeMap::new();
        let mut reviews=Vec::with_capacity(eligible.len());
        let mut sequence=self.sequence;
        for chunk in eligible.chunks(8){
            let results=thread::scope(|scope|{
                let fetch=&fetcher;
                let workers:Vec<_>=chunk.iter().map(|(source,routes)|scope.spawn(move||Self::resolve_stream_routes(source,routes,fetch))).collect();
                workers.into_iter().map(|worker|worker.join().unwrap_or((0,Err("request")))).collect::<Vec<_>>()
            });
            for ((source,_),(_,result)) in chunk.iter().zip(results){
                match result{
                    Ok(rows)=>{
                        sequence=sequence.checked_add(1).ok_or("source-limit")?;
                        groups.insert(source.id,json!({"sourceId":source.id,"reviewId":sequence,"options":rows,"error":null}));
                        reviews.push(MediaReview{id:sequence,source_id:source.id,media_type:kind.to_owned(),video_id:video.to_owned(),subtitles:true,rows,created:Instant::now()});
                    }
                    Err(error)=>{groups.insert(source.id,json!({"sourceId":source.id,"reviewId":null,"options":[],"error":error}));}
                }
            }
        }
        let created=Instant::now();
        for review in &mut reviews{review.created=created;}
        let groups:Vec<_>=source_ids.iter().map(|id|groups.remove(id).unwrap_or_else(||json!({
            "sourceId":id,"reviewId":null,"options":[],"error":"unsupported-resource"
        }))).collect();
        self.sequence=sequence;self.stream_reviews=reviews;
        Ok(json!({"mediaType":kind,"videoId":video,"groups":groups}))
    }
    fn inspect_subtitle(&self,review_id:u32,option_index:usize)->Result<Value>{
        let review=self.media_review.iter().chain(self.stream_reviews.iter())
            .find(|review|review.id==review_id&&review.subtitles).ok_or("expired-review")?;
        if !self.sources[self.source_index(review.source_id)?].enabled{return Err("disabled-source");}
        let option=review.rows.get(option_index).filter(|row|row.supported).ok_or("invalid-media-selection")?;
        let url=option.url.as_deref().ok_or("invalid-media-selection")?;
        let cues=super::items::inspect_subtitle(url)?;
        Ok(json!({"reviewId":review_id,"optionIndex":option_index,"cues":cues}))
    }
    fn setup_status(&self)->Value{
        json!({"tmdbConnected":self.tmdb.connected(),"accountProvider":self.account_provider})
    }
    fn execute(&mut self, action: Action) -> Result<Value> {
        let action=match action{
            Action::DiscordWebhook{action}=>return self.discord_webhooks.execute(action),
            other=>other,
        };
        self.expire();
        self.grant=None;
        if matches!(&action,Action::Install{..}|Action::ReplaceSource{..}|Action::RefreshSource{..}|Action::SetEnabled{..}|Action::Remove{..}|Action::Move{..}|Action::ImportApply{..}|Action::ImportRetry{..}|Action::ItemOptions{..}|Action::AllStreamOptions{..}|Action::Metadata{..}|Action::Catalog{..}) {self.media_review=None;self.stream_reviews.clear();self.stream_query=None;self.progressive=None;}
        if matches!(&action,Action::Install{..}|Action::ReplaceSource{..}|Action::RefreshSource{..}|Action::SetEnabled{..}|Action::Remove{..}|Action::Move{..}|Action::ImportApply{..}|Action::ImportRetry{..}|Action::Catalog{..}){self.mal_review=None;}
        match action {
            Action::List => Ok(self.list()),
            Action::MalAnimeList => Ok(self.mal_anime.list()),
            Action::MalAnimeImport{entries} => self.mal_anime.import(entries),
            Action::MalAnimeRemove{mal_id} => self.mal_anime.remove(mal_id),
            Action::MalAnimeUnmatch{mal_id} => self.mal_anime.unassign(mal_id),
            Action::MalAnimeMatch{mal_id,source_id,media_type,item_id} => {
                let source=&self.sources[self.source_index(source_id)?];
                if !source.enabled{return Err("disabled-source");}
                let reviewed=self.mal_review.take().filter(|review|review.source_id==source_id).ok_or("expired-review")?;
                let (_,_,name)=reviewed.items.into_iter().find(|(kind,id,_)|kind==&media_type&&id==&item_id).ok_or("expired-review")?;
                self.mal_anime.assign(mal_id,source_id,media_type,item_id,name)
            },
            Action::WatchHistory => Ok(self.history.list()),
            Action::WatchCollections => Ok(self.collections.list()),
            Action::WatchCollectionSet {collection,item,enabled,position} => self.collections.set(&collection,item,enabled,position),
            Action::WatchRecord {progress,viewing_id,refract_hint} => self.record_watch(progress,viewing_id,true,refract_hint),
            Action::WatchComplete {media_type,item_id,video_id,updated_at} => {
                let (progress,viewing)=self.history.manual_completion(&media_type,&item_id,&video_id,updated_at)?;
                self.record_watch(progress,viewing,false,None)?;
                Ok(self.history.list())
            },
            Action::WatchRemove { media_type,item_id,video_id } => self.history.remove(&media_type,&item_id,&video_id),
            Action::RefractStatus=>Ok(self.refract.status()),
            Action::RefractServerStatus{scope}=>self.refract.server_status(&scope),
            Action::RefractServerLink{scope,enabled}=>self.refract.set_server_link(scope,enabled),
            Action::RefractServerRecord{scope,binding_id,progress,viewing_id}=>self.refract.record_server(&scope,&binding_id,progress,&viewing_id),
            Action::RefractConnect{key}=>self.refract.connect(key),
            Action::RefractThreshold{percent}=>self.refract.set_threshold(percent),
            Action::RefractEnable{enabled}=>self.refract.enable(enabled),
            Action::RefractDisconnect{discard_pending}=>self.refract.disconnect(discard_pending),
            Action::RefractSync=>self.refract.sync(),
            Action::RefractWatchlist{media_type,item_id,add}=>self.refract.watchlist(&media_type,&item_id,add),
            Action::WatchSetupStatus=>Ok(self.setup_status()),
            Action::TmdbConnect{key}=>{self.tmdb.connect(key)?;Ok(self.setup_status())},
            Action::TmdbDisconnect=>{self.tmdb.disconnect();Ok(self.setup_status())},
            Action::PosterPatternStatus=>{
                let capability=match &self.poster_pattern{
                    Some(pattern)=>Some(super::artwork::register_pattern(pattern).ok_or("profile-store")?),
                    None=>None,
                };
                Ok(json!({"capability":capability}))
            },
            Action::PosterPatternSave{pattern}=>{
                self.poster_pattern=match pattern{Some(raw)=>Some(super::artwork::Pattern::parse(&raw).ok_or("invalid-poster-pattern")?),None=>None};
                Ok(json!({"configured":self.poster_pattern.is_some()}))
            },
            Action::SimklStatus=>Ok(self.simkl.status()),
            Action::SimklAutoEnable{enabled}=>self.simkl.auto_enable(enabled),
            Action::SimklAutoClearReview=>self.simkl.auto_clear_review(),
            Action::SimklPinStart{client_id}=>self.simkl.start(client_id),
            Action::SimklPinPoll=>self.simkl.poll(),
            Action::SimklPinCancel=>Ok(self.simkl.cancel()),
            Action::SimklDisconnect=>Ok(self.simkl.disconnect()),
            Action::SimklLibrary=>self.simkl.library(),
            Action::SimklLibraryReview=>self.simkl.review_library(),
            Action::SimklLibraryApply{review_id}=>self.simkl.apply_library(review_id),
            Action::SimklLibraryCancel{review_id}=>Ok(self.simkl.cancel_library(review_id)),
            Action::SimklTitleState{media_type,item_id}=>Ok(self.simkl.title_state(&media_type,&item_id)),
            Action::SimklListSet{media_type,item_id,status}=>self.simkl.set_list(&media_type,&item_id,&status),
            Action::SimklCompletion{media_type,item_id,video_id,updated_at}=>{
                let progress=self.history.completed_for_sync(&media_type,&item_id,&video_id,updated_at)?;
                self.simkl.send_completion(&progress,updated_at)
            },
            Action::MdblistStatus=>Ok(self.mdblist.status()),
            Action::MdblistConnect{key}=>self.mdblist.connect(key),
            Action::MdblistDisconnect=>Ok(self.mdblist.disconnect()),
            Action::MdblistLists=>self.mdblist.lists(),
            Action::MdblistPage{list_id,offset}=>self.mdblist.page(list_id,offset),
            Action::ImportConnect { provider,email,password } => self.import_connect(provider,&email,&password),
            Action::ImportNuvioProfile { import_id,remote_profile } => self.import_nuvio_profile(import_id,remote_profile),
            Action::ImportReview { import_id,selected } => self.import_review(import_id,selected),
            Action::ImportApply { import_id } => self.import_apply(import_id),
            Action::ImportRetry { import_id } => self.import_retry(import_id),
            Action::ImportCancel { import_id } => Ok(json!({"cancelled":self.import_cancel(import_id)})),
            Action::Review { url } => {
                // A replacement review invalidates the previous capability
                // before making any request. Failure cannot install stale data.
                self.pending = None;
                let endpoint = Endpoint::parse(&url)?;
                self.check_endpoint(&endpoint)?;
                let manifest = endpoint.manifest()?;
                self.stage(endpoint,manifest)
            }
            Action::ReviewReplacement{source_id,url}=>{
                self.pending=None;
                let endpoint=Endpoint::parse(&url)?;
                self.validate_replacement_endpoint(source_id,&endpoint)?;
                let manifest=endpoint.manifest()?;
                self.stage_replacement(source_id,endpoint,manifest)
            }
            Action::ReplaceSource{source_id,review_id}=>{
                let pending=self.pending.as_ref().filter(|r|r.id==review_id&&r.replace_id==Some(source_id)).ok_or("expired-review")?;
                let index=self.validate_replacement_endpoint(source_id,&pending.endpoint)?;
                self.validate_replacement_manifest(index,&pending.manifest)?;
                let reviewed=self.pending.take().ok_or("expired-review")?;
                // Preserve id, position and enabled state, including MAL source assignments.
                self.sources[index].endpoint=reviewed.endpoint;
                self.sources[index].manifest=reviewed.manifest;
                Ok(self.list())
            }
            Action::RefreshSource{source_id}=>{
                self.pending=None;
                let index=self.source_index(source_id)?;
                let manifest=self.sources[index].endpoint.manifest()?;
                self.validate_replacement_manifest(index,&manifest)?;
                self.sources[index].manifest=manifest;
                Ok(self.list())
            }
            Action::Install { review_id } => {
                let pending = self.pending.as_ref().filter(|r| r.id == review_id && r.replace_id.is_none()).ok_or("expired-review")?;
                if pending.manifest.behavior_hints.configuration_required { return Err("configuration-required"); }
                self.check_endpoint(&pending.endpoint)?;
                let reviewed = self.pending.take().ok_or("expired-review")?;
                self.sources.push(Source { id:reviewed.id, endpoint:reviewed.endpoint, manifest:reviewed.manifest, enabled:true });
                Ok(self.list())
            }
            Action::CancelReview { review_id } => {
                let cancelled = self.pending.as_ref().is_some_and(|r| r.id == review_id);
                if cancelled { self.pending = None; }
                Ok(json!({"cancelled":cancelled}))
            }
            Action::SetEnabled { source_id, enabled } => {
                let index = self.source_index(source_id)?;
                self.sources[index].enabled = enabled;
                Ok(self.list())
            }
            Action::Move { source_id, position } => {
                let index = self.source_index(source_id)?;
                if position >= self.sources.len() { return Err("invalid-position"); }
                let source = self.sources.remove(index);
                self.sources.insert(position,source);
                Ok(self.list())
            }
            Action::Remove { source_id } => {
                let index = self.source_index(source_id)?;
                self.sources.remove(index);
                self.mal_anime.remove_source(source_id);
                Ok(self.list())
            }
            Action::Catalog { source_id, media_type, catalog_id, extras } => {
                let public;
                let source=if source_id==0{public=public_catalog_source()?;&public}else{&self.sources[self.source_index(source_id)?]};
                if !source.enabled { return Err("disabled-source"); }
                let page = source.endpoint.catalog(&source.manifest,&media_type,&catalog_id,&extras)?;
                let response=browse::catalog_response(&page,source_id,&media_type,&catalog_id);
                if source_id!=0{self.mal_review=Some(MalCatalogReview{source_id,items:page.items.into_iter().map(|item|(item.kind,item.id,item.name)).collect(),created:Instant::now()});}
                Ok(response)
            }
            Action::Metadata { source_id,media_type,item_id } => {
                let public;
                let source=if source_id==0{
                    public=public_metadata_source(&item_id)?;&public
                }else{&self.sources[self.source_index(source_id)?]};
                if !source.enabled{return Err("disabled-source");}
                let meta=source.endpoint.metadata(&source.manifest,&media_type,&item_id)?;
                Ok(json!({"sourceId":source_id,"metadata":meta}))
            }
            Action::ItemOptions { source_id,media_type,video_id,subtitles } => {
                let source=&self.sources[self.source_index(source_id)?];
                if !source.enabled{return Err("disabled-source");}
                let resource=if subtitles{ItemResource::Subtitles}else{ItemResource::Stream};
                let options=source.endpoint.item_options(&source.manifest,resource,&media_type,&video_id)?;
                self.sequence=self.sequence.checked_add(1).ok_or("source-limit")?;
                let id=self.sequence;
                let data=json!({"sourceId":source_id,"mediaType":media_type,"videoId":video_id,"subtitles":subtitles,"reviewId":id,"options":options});
                self.media_review=Some(MediaReview{id,source_id,media_type,video_id,subtitles,rows:options,created:Instant::now()});
                Ok(data)
            }
            Action::AllStreamOptions {media_type,video_id,alternatives}=>{
                self.review_all_streams(&media_type,&video_id,&alternatives,|source,kind,video,timeout|source.endpoint.item_options_with_timeout(&source.manifest,ItemResource::Stream,kind,video,timeout))
            }
            Action::AllSubtitleOptions{media_type,video_id,source_ids,alternatives}=>{
                self.review_all_subtitles(&media_type,&video_id,&source_ids,&alternatives,|source,kind,video,timeout|source.endpoint.item_options_with_timeout(&source.manifest,ItemResource::Subtitles,kind,video,timeout))
            }
            Action::InspectSubtitle{review_id,option_index}=>self.inspect_subtitle(review_id,option_index),
            Action::BeginSubtitleOptions{media_type,video_id,source_ids,alternatives}=>self.begin_item_options(&media_type,&video_id,&alternatives,Some(&source_ids)),
            Action::BeginStreamOptions{media_type,video_id,alternatives}=>self.begin_item_options(&media_type,&video_id,&alternatives,None),
            Action::PollStreamOptions{query_id}=>self.stream_snapshot(query_id),
            Action::CancelStreamOptions{query_id}=>{
                if self.progressive.as_ref().is_some_and(|p|p.id==query_id){self.progressive=None;self.stream_query=None;self.stream_reviews.clear();}
                Ok(json!({"cancelled":true}))
            }
            Action::RetryStreamOptions{source_id,media_type,video_id}=>{
                self.retry_stream(source_id,&media_type,&video_id,|source,kind,video,timeout|source.endpoint.item_options_with_timeout(&source.manifest,ItemResource::Stream,kind,video,timeout))
            }
            Action::PrepareMedia {review_id,option_index,start_ms}=>{
                if start_ms>604800000{return Err("invalid-media-selection");}
                self.stream_query=None;self.progressive=None;
                let single=self.media_review.take();
                let grouped=std::mem::take(&mut self.stream_reviews);
                let review=single.into_iter().chain(grouped).find(|p|p.id==review_id).ok_or("expired-review")?;
                if !self.sources[self.source_index(review.source_id)?].enabled{return Err("disabled-source");}
                let option=review.rows.get(option_index).filter(|row|row.supported).ok_or("invalid-media-selection")?;
                let url=option.url.clone().ok_or("invalid-media-selection")?;
                self.sequence=self.sequence.checked_add(1).ok_or("source-limit")?;
                let id=self.sequence;
                self.grant=Some(MediaGrant{id,profile_id:0,media_type:review.media_type,video_id:review.video_id,
                    url,language:option.language.clone(),subtitles:review.subtitles,start_ms,created:Instant::now()});
                Ok(json!({"grantId":id,"subtitles":review.subtitles}))
            }
            _ => Err("profile-required"),
        }
    }
}

pub struct Worker(mpsc::SyncSender<(String,Action,u64)>,Arc<Mutex<GrantSlot>>,mpsc::SyncSender<(String,browse::BrowseRequest)>,mpsc::SyncSender<(String,browse::BrowseRequest)>);
impl Worker {
    #[cfg(windows)]
    pub fn start(root: std::path::PathBuf, open_configure:impl Fn(&str)->bool + Send + 'static, emit: impl Fn(Outbound) + Send + 'static) -> Self {
        let (tx,rx) = mpsc::sync_channel::<(String,Action,u64)>(2);
        let (browse_tx,browse_rx)=mpsc::sync_channel(8);
        let (metadata_tx,metadata_rx)=mpsc::sync_channel(8);
        let slot=Arc::new(Mutex::new(GrantSlot::default()));
        let worker_slot=slot.clone();
        thread::spawn(move || {
            let mut opened = store::Store::open(&root);
            let mut delivery = refract_delivery::AutoSync::new();
            let mut simkl_delivery=simkl_delivery::AutoSync::new();
            let mut trakt=opened.as_ref().ok().map(|(storage,_)|trakt_delivery::Tracker::open(storage));
            let mut webhook_delivery=discord_webhook::Worker::new();
            let mut nuvio=nuvio_lifecycle::Lifecycle::default();
            let mut catalogues=browse::Pool::new(browse_rx);
            // Reserve independent capacity for title and TMDB reads; slow
            // installed catalogue providers cannot occupy these slots.
            let mut metadata=browse::Pool::new(metadata_rx);
            let mut streams=stream_progress::Pool::default();
            loop {
                webhook_delivery.tick(&emit);
                let message=match rx.recv_timeout(Duration::from_millis(100)){
                    Ok(message)=>Some(message),
                    Err(mpsc::RecvTimeoutError::Timeout)=>None,
                    Err(mpsc::RecvTimeoutError::Disconnected)=>break,
                };
                if let Ok((_,profiles))=&mut opened{profiles.expire_all();}
                if let Some((request,action,generation))=message{
                    match nuvio_lifecycle::split(action){
                    Ok((profile_id,command))=>match &mut opened{
                        Ok((storage,profiles))=>nuvio.request(&request,profile_id,command,storage,profiles,&emit),
                        Err(error)=>nuvio_lifecycle::respond(&emit,&request,profile_id,Err(*error)),
                    },
                    Err(action)=>{
                    let action=match webhook_delivery.dispatch(&request,action,opened.as_ref().map(|(_,profiles)|profiles).map_err(|error|*error),&emit){
                        Ok(())=>continue,
                        Err(action)=>action,
                    };
                    webhook_delivery.cancel_for(&action);
                    // Account-sensitive changes cancel an uncommitted lookup;
                    // once a write starts they fail busy instead of racing it.
                    let action=match action {
                        Action::ProfileRequest{profile_id,action} if matches!(action.as_ref(),Action::Trakt{..})=>{
                            let Action::Trakt{action}=*action else{unreachable!()};
                            let result=match (&opened,&mut trakt){
                                (Ok((storage,profiles)),Some(tracker)) if profiles.active_id()==profile_id=>tracker.command(storage,profile_id,action),
                                (Ok(_),_)=>Err("profile-changed"),
                                (Err(error),_)=>Err(*error),
                            };
                            let (data,error)=match result{Ok(mut data)=>{data["profileId"]=json!(profile_id);(Some(data),None)},Err(error)=>(None,Some(error.to_owned()))};
                            emit(Outbound::StremioResult{request,data,error});continue;
                        },
                        other=>other,
                    };
                    // Browser handoff stays native; the renderer never receives the
                    // protected configured endpoint (including its path/query).
                    if let Action::ProfileRequest{profile_id,action:inner}=&action && let Action::ConfigureSource{source_id}=inner.as_ref(){
                        let result=match &opened{
                            Ok((_,profiles))=>profiles.configure_source_url(*profile_id,*source_id).and_then(|url|{
                                if open_configure(url.as_str()){Ok(json!({"profileId":profile_id,"opened":true}))}else{Err("configure-open-failed")}
                            }),
                            Err(error)=>Err(*error),
                        };
                        let (data,error)=match result{Ok(data)=>(Some(data),None),Err(error)=>(None,Some(error.to_owned()))};
                        emit(Outbound::StremioResult{request,data,error});continue;
                    }
                    let profile_changed=matches!(&action,Action::ProfileSwitch{..}|Action::ProfileRemove{..});
                    let removed=match &action{Action::ProfileRemove{profile_id,..}=>Some(*profile_id),_=>None};
                    let scope_changed=browse::changes_scope(&action);
                    let pattern_changed=matches!(&action,Action::ProfileSwitch{..})||matches!(&action,Action::ProfileRequest{action,..} if matches!(action.as_ref(),Action::PosterPatternSave{..}));
                    let permitted=delivery.permit(&action)&&simkl_delivery.permit(&action) &&
                        (!profile_changed||trakt.as_ref().is_none_or(|tracker|tracker.permits_profile_change()));
                    let result = if !permitted{Err("busy")}else{match &mut opened {
                        Ok((storage,profiles)) if profiles::is_mutation(&action) => {
                            // Commit to memory only after the encrypted snapshot
                            // has been flushed, verified and atomically replaced.
                            let mut next = profiles.clone();
                            next.execute(action).and_then(|data| {
                                storage.save(&next)?;
                                *profiles = next;
                                Ok(data)
                            })
                        }
                        Ok((_,profiles)) => profiles.execute(action),
                        Err(error) => Err(*error),
                    }};
                    if let Ok((storage,profiles))=&mut opened{
                        if result.is_ok() && let Some(tracker)=&mut trakt {
                            if profile_changed {tracker.changed_profile();}
                            if let Some(profile)=removed {tracker.remove_profile(storage,profile);}
                            if let Some((event,at))=profiles.take_trakt_completion(){tracker.enqueue(storage,profiles.active_id(),event,at);}
                        }
                        let grant=profiles.take_grant();
                        if result.is_ok()&&let Some(grant)=grant&&let Ok(mut slot)=worker_slot.lock(){
                            if slot.generation==generation{slot.grant=Some(grant);}
                        }
                    }
                    if scope_changed&&result.is_ok(){catalogues.invalidate();metadata.invalidate();super::artwork::clear();}
                    if pattern_changed&&result.is_ok(){super::artwork::clear_pattern();}
                    let (data,error) = match result {
                        Ok(data) => (Some(data),None),
                        Err(error) => (None,Some(error.to_owned())),
                    };
                    emit(Outbound::StremioResult { request,data,error });
                    }
                    }
                }
                // No repository fetch can block the profile actor. Discard
                // stages and in-flight replies on every active-scope change.
                nuvio.tick(opened.as_ref().ok().map(|(_,profiles)|profiles.active_id()),&emit);
                metadata.tick(opened.as_ref().map(|(_,profiles)|profiles).map_err(|error|*error),&emit);
                catalogues.tick(opened.as_ref().map(|(_,profiles)|profiles).map_err(|error|*error),&emit);
                // Delivery never calls Worker::request or executes a registry
                // action. In particular it cannot invalidate media grants.
                if let Ok((storage,profiles))=&mut opened{
                    streams.tick(profiles);
                    delivery.tick(storage,profiles,&emit);
                    simkl_delivery.tick(storage,profiles);
                    if let Some(tracker)=&mut trakt{tracker.tick(storage,profiles.active_id());}
                }
            }
            // Drop cancels lookup and joins any already authorized write
            // before releasing the exclusive profile store handle.
            drop(delivery);
            drop(simkl_delivery);
            drop(webhook_delivery);
        });
        Self(tx,slot,browse_tx,metadata_tx)
    }
    pub fn request(&self, request: String, action: Action) -> bool {
        if request.is_empty()||request.len()>128||!request.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'){return false;}
        let action=match action{
            Action::ProfileRequest{profile_id,action}=>match *action{
                Action::BrowseCatalog{source_id,media_type,catalog_id,extras}=>{
                    return self.2.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::Catalog{source_id,media_type,catalog_id,extras}})).is_ok();
                }
                Action::BrowseMetadata{source_id,media_type,item_id}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::Metadata{source_id,media_type,item_id}})).is_ok(),
                Action::TmdbSearch{query}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbSearch{query}})).is_ok(),
                Action::TmdbPopular{media_type}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbPopular{media_type}})).is_ok(),
                Action::TmdbProviderCatalog{media_type,provider,region}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbProviderCatalog{media_type,provider,region}})).is_ok(),
                Action::TmdbDiscoveryCatalog{media_type,collection}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbDiscoveryCatalog{media_type,collection}})).is_ok(),
                Action::TmdbFilmCatalog{genre,origin_country}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbFilmCatalog{genre,origin_country}})).is_ok(),
                Action::TmdbAsianDrama{origin_country,page,featured}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbAsianDrama{origin_country,page,featured}})).is_ok(),
                Action::TmdbIdentity{media_type,item_id}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbIdentity{media_type,item_id}})).is_ok(),
                Action::TmdbTitle{media_type,item_id}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbTitle{media_type,item_id}})).is_ok(),
                Action::TmdbReviews{media_type,item_id}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbReviews{media_type,item_id}})).is_ok(),
                Action::TraktThemes{media_type,item_id}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TraktThemes{media_type,item_id}})).is_ok(),
                Action::TmdbSeason{tmdb_id,season}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbSeason{tmdb_id,season}})).is_ok(),
                Action::TmdbWatchProviders{media_type,tmdb_id}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbWatchProviders{media_type,tmdb_id}})).is_ok(),
                Action::TmdbCollection{collection_id,tmdb_id}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::TmdbCollection{collection_id,tmdb_id}})).is_ok(),
                Action::WatchRating{provider,media_type,item_id}=>return self.3.try_send((request,browse::BrowseRequest{profile_id,kind:browse::ReadKind::WatchRating{provider,media_type,item_id}})).is_ok(),
                other=>Action::ProfileRequest{profile_id,action:Box::new(other)},
            },
            other=>other,
        };
        #[cfg(windows)]
        if matches!(&action,Action::ProfileRequest{action,..} if matches!(action.as_ref(),Action::Trakt{..})){
            let Ok(slot)=self.1.lock() else{return false;};
            return self.0.try_send((request,action,slot.generation)).is_ok();
        }
        let Ok(mut slot)=self.1.lock() else{return false;};
        // Passive UI reads and late polls must not revoke a pending native
        // handoff. Mutations, new media reviews and profile changes still do.
        if matches!(&action,Action::ProfileList) ||
            matches!(&action,Action::ProfileRequest{action,..} if matches!(action.as_ref(),
                Action::List|Action::ConfigureSource{..}|Action::WatchHistory|Action::WatchCollections|Action::WatchSetupStatus|
                Action::MalAnimeList|Action::RefractStatus|Action::MdblistStatus|Action::SimklStatus|Action::SimklLibrary|Action::SimklTitleState{..}|Action::PosterPatternStatus|
                Action::PollStreamOptions{..}|Action::CancelStreamOptions{..}|Action::Nuvio{..}|Action::DiscordWebhook{..})){
            return self.0.try_send((request,action,slot.generation)).is_ok();
        }
        // A newer stateful request immediately invalidates a pending handoff, even
        // when the worker is occupied and the newer request cannot enqueue.
        slot.grant=None;
        let Some(generation)=slot.generation.checked_add(1) else{return false;};
        slot.generation=generation;
        self.0.try_send((request,action,generation)).is_ok()
    }
    pub fn take_grant(&self,id:u32)->Option<MediaGrant>{
        let mut slot=self.1.lock().ok()?;
        if slot.grant.as_ref().is_some_and(|grant|grant.created.elapsed()>=Duration::from_secs(15)){
            slot.grant=None;
        }
        if slot.grant.as_ref().is_some_and(|grant|grant.id==id){slot.grant.take()}else{None}
    }
    pub fn invalidate_grant(&self){
        if let Ok(mut slot)=self.1.lock(){slot.grant=None;slot.generation=slot.generation.saturating_add(1);}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kai_registry_allows_only_scoped_editorial_and_account_operations() {
        fn action(value: Value) -> Action { serde_json::from_value(value).unwrap() }
        fn scoped(value: Value) -> Action {
            action(json!({"kind":"profile-request", "profileId":1, "action":value}))
        }
        assert!(kai_action_allowed(&action(json!({"kind":"profile-list"}))));
        assert!(kai_action_allowed(&action(json!({"kind":"profile-switch","profileId":1}))));
        for value in [
            json!({"kind":"watch-setup-status"}),
            json!({"kind":"tmdb-asian-drama","originCountry":"KR","page":1}),
            json!({"kind":"tmdb-title","mediaType":"series","itemId":"tmdb:tv:123"}),
            json!({"kind":"browse-metadata","sourceId":0,"mediaType":"series","itemId":"tt123"}),
            json!({"kind":"refract-server-status","scope":"fixture-scope"}),
            json!({"kind":"refract-server-link","scope":"fixture-scope","enabled":true}),
            json!({"kind":"refract-connect","key":"fixture-key"}),
        ] { assert!(kai_action_allowed(&scoped(value))); }

        for value in [
            json!({"kind":"list"}),
            json!({"kind":"review","url":"https://example.org/manifest.json"}),
            json!({"kind":"install","reviewId":1}),
            json!({"kind":"configure-source","sourceId":1}),
            json!({"kind":"metadata","sourceId":0,"mediaType":"series","itemId":"tt123"}),
            json!({"kind":"browse-metadata","sourceId":1,"mediaType":"series","itemId":"tt123"}),
            json!({"kind":"browse-catalog","sourceId":0,"mediaType":"series","catalogId":"top","extras":{}}),
            json!({"kind":"all-stream-options","mediaType":"series","videoId":"tt123:1:1"}),
            json!({"kind":"begin-subtitle-options","mediaType":"series","videoId":"tt123:1:1","sourceIds":[]}),
            json!({"kind":"poll-stream-options","queryId":1}),
            json!({"kind":"prepare-media","reviewId":1,"optionIndex":0,"startMs":0}),
            json!({"kind":"import-connect","provider":"stremio","email":"fixture@example.org","password":"fixture"}),
            json!({"kind":"watch-complete","mediaType":"series","itemId":"tt123","videoId":"tt123:1:1","updatedAt":1}),
            json!({"kind":"profile-request","profileId":1,"action":{"kind":"tmdb-search","query":"fixture"}}),
        ] { assert!(!kai_action_allowed(&scoped(value))); }

        // AIO can still submit a linked server viewing; the retired direct
        // Watch path cannot turn the same report into a second tracker event.
        let progress = json!({"mediaType":"series","itemId":"tt123","videoId":"tt123:1:1",
            "title":"Synthetic episode","episodeTitle":null,"positionMs":1000,"durationMs":2000,"completed":false});
        assert!(kai_action_allowed(&scoped(json!({"kind":"refract-server-record","scope":"fixture-scope",
            "bindingId":"fixture-binding","progress":progress.clone(),"viewingId":"fixture-viewing"}))));
        assert!(!kai_action_allowed(&scoped(json!({"kind":"watch-record","progress":progress}))));
        assert!(!kai_action_allowed(&action(json!({"kind":"tmdb-search","query":"fixture"}))));
    }
    fn manifest() -> Manifest {
        Manifest::parse(br#"{"id":"org.fixture","name":"Fixture","version":"1.0.0","types":["movie"],"resources":["catalog","stream","player"],"catalogs":[{"type":"movie","id":"top","name":"Top","extra":[{"name":"skip"}]}]}"#).unwrap()
    }
    fn stage(registry: &mut Registry, suffix: &str) -> u32 {
        let endpoint = Endpoint::parse(&format!("https://example.org/{suffix}/manifest.json?key=private-fixture")).unwrap();
        let result = registry.stage(endpoint,manifest()).unwrap();
        assert!(!result.to_string().contains("private-fixture"));
        result["reviewId"].as_u64().unwrap() as u32
    }
    #[test]
    fn configure_and_replace_preserve_private_endpoint_and_source_identity(){
        let mut registry=Registry::default();
        let first=stage(&mut registry,"first");
        registry.execute(Action::Install{review_id:first}).unwrap();
        let second=stage(&mut registry,"second");
        registry.execute(Action::Install{review_id:second}).unwrap();
        assert_eq!(registry.configure_source_url(first).err(),Some("not-configurable"));
        registry.sources[0].manifest.behavior_hints.configurable=true;
        registry.execute(Action::SetEnabled{source_id:first,enabled:false}).unwrap();
        assert_eq!(registry.configure_source_url(first).unwrap().as_str(),"https://example.org/first/configure?key=private-fixture");
        let bad=Endpoint::parse("https://other.example.org/manifest.json").unwrap();
        assert_eq!(registry.validate_replacement_endpoint(first,&bad),Err("replacement-origin"));
        let duplicate=registry.sources[1].endpoint.clone();
        assert_eq!(registry.validate_replacement_endpoint(first,&duplicate),Err("duplicate"));
        let next=Endpoint::parse("https://example.org/new/manifest.json?key=new-private-fixture").unwrap();
        let mut wrong=manifest();wrong.id="other.fixture".into();
        assert_eq!(registry.stage_replacement(first,next.clone(),wrong),Err("replacement-identity"));
        let mut updated=manifest();updated.behavior_hints.configuration_required=true;
        assert_eq!(registry.stage_replacement(first,next.clone(),updated.clone()),Err("configuration-required"));
        updated.behavior_hints.configuration_required=false;
        updated.behavior_hints.configurable=true;
        updated.version="2.0.0".into();
        let review=registry.stage_replacement(first,next,updated).unwrap();
        assert!(!review.to_string().contains("private-fixture"));
        let review_id=review["reviewId"].as_u64().unwrap() as u32;
        assert_eq!(registry.execute(Action::Install{review_id}),Err("expired-review"));
        assert_eq!(registry.execute(Action::ReplaceSource{source_id:second,review_id}),Err("expired-review"));
        let list=registry.execute(Action::ReplaceSource{source_id:first,review_id}).unwrap();
        assert!(!list.to_string().contains("private-fixture"));
        assert_eq!(registry.sources.iter().map(|s|s.id).collect::<Vec<_>>(),vec![first,second]);
        assert!(!registry.sources[0].enabled);
        assert_eq!(registry.sources[0].manifest.version,"2.0.0");
        assert_eq!(registry.configure_source_url(first).unwrap().as_str(),"https://example.org/new/configure?key=new-private-fixture");
        assert_eq!(registry.execute(Action::ReplaceSource{source_id:first,review_id}),Err("expired-review"));
    }
    #[test]
    fn media_grant_is_exact_one_use_and_not_serialized(){
        let mut registry=Registry::default();
        let id=stage(&mut registry,"media");
        registry.execute(Action::Install{review_id:id}).unwrap();
        let review=MediaReview{id:100,source_id:id,media_type:"movie".into(),video_id:"tt123".into(),subtitles:false,
            rows:vec![OptionSummary{name:"HD".into(),detail:None,supported:true,reason:"direct-https",language:None,url:Some("https://cdn.example.org/video?token=private-fixture".into())}],created:Instant::now()};
        registry.media_review=Some(review.clone());
        let data=registry.execute(Action::PrepareMedia{review_id:100,option_index:0,start_ms:12000}).unwrap();
        assert!(!data.to_string().contains("private-fixture"));
        let grant=registry.grant.take().unwrap();
        assert_eq!(grant.load().start_ms,12000.0);
        assert!(grant.load().url.contains("private-fixture"));
        assert_eq!(registry.execute(Action::PrepareMedia{review_id:100,option_index:0,start_ms:0}),Err("expired-review"));
        let (tx,_rx)=mpsc::sync_channel(2);
        let (browse_tx,browse_rx)=mpsc::sync_channel(1);
        let (metadata_tx,metadata_rx)=mpsc::sync_channel(2);
        let worker=Worker(tx,Arc::new(Mutex::new(GrantSlot{generation:0,grant:Some(grant.clone())})),browse_tx,metadata_tx);
        assert!(worker.request("browse-only".into(),Action::ProfileRequest{profile_id:1,action:Box::new(Action::BrowseCatalog{source_id:0,media_type:"movie".into(),catalog_id:"top".into(),extras:BTreeMap::new()})}));
        assert_eq!(browse_rx.try_recv().unwrap().0,"browse-only");
        // A full catalogue queue cannot reject an independent TMDB/title read.
        assert!(worker.request("catalogue-fills".into(),Action::ProfileRequest{profile_id:1,action:Box::new(Action::BrowseCatalog{source_id:0,media_type:"movie".into(),catalog_id:"top".into(),extras:BTreeMap::new()})}));
        assert!(worker.request("tmdb-feed".into(),Action::ProfileRequest{profile_id:1,action:Box::new(Action::TmdbPopular{media_type:"movie".into()})}));
        assert!(worker.request("passive-title".into(),Action::ProfileRequest{profile_id:1,action:Box::new(Action::BrowseMetadata{source_id:0,media_type:"movie".into(),item_id:"tt123".into()})}));
        assert!(matches!(metadata_rx.try_recv().unwrap().1.kind,browse::ReadKind::TmdbPopular{..}));
        assert!(matches!(metadata_rx.try_recv().unwrap().1.kind,browse::ReadKind::Metadata{..}));
        assert!(worker.request("regional-feed".into(),Action::ProfileRequest{profile_id:1,action:Box::new(Action::TmdbAsianDrama{origin_country:"IN".into(),page:2,featured:false})}));
        let (request_id,request)=metadata_rx.try_recv().unwrap();
        assert_eq!((request_id.as_str(),request.profile_id),("regional-feed",1));
        assert!(matches!(request.kind,browse::ReadKind::TmdbAsianDrama{origin_country,page:2,featured:false} if origin_country=="IN"));
        let provider_action=serde_json::from_value::<Action>(json!({"kind":"profile-request","profileId":1,
            "action":{"kind":"tmdb-provider-catalog","mediaType":"series","provider":"hbo-max","region":"BE"}})).unwrap();
        assert!(worker.request("provider-feed".into(),provider_action));
        let (request_id,request)=metadata_rx.try_recv().unwrap();
        assert_eq!((request_id.as_str(),request.profile_id),("provider-feed",1));
        assert!(matches!(request.kind,browse::ReadKind::TmdbProviderCatalog{media_type,provider,region}
            if (media_type.as_str(),provider.as_str(),region.as_str())==("series","hbo-max","BE")));
        let discovery_action=serde_json::from_value::<Action>(json!({"kind":"profile-request","profileId":1,
            "action":{"kind":"tmdb-discovery-catalog","mediaType":"series","collection":"anime"}})).unwrap();
        assert!(worker.request("discovery-feed".into(),discovery_action));
        let (request_id,request)=metadata_rx.try_recv().unwrap();
        assert_eq!((request_id.as_str(),request.profile_id),("discovery-feed",1));
        assert!(matches!(request.kind,browse::ReadKind::TmdbDiscoveryCatalog{media_type,collection}
            if (media_type.as_str(),collection.as_str())==("series","anime")));
        let films=serde_json::from_value::<Action>(json!({"kind":"profile-request","profileId":1,
            "action":{"kind":"tmdb-film-catalog","genre":53,"originCountry":"KR"}})).unwrap();
        assert!(worker.request("film-catalogue".into(),films));
        let (_,request)=metadata_rx.try_recv().unwrap();
        assert!(matches!(request.kind,browse::ReadKind::TmdbFilmCatalog{genre:Some(53),origin_country:Some(country)} if country=="KR"));
        assert_eq!(worker.1.lock().unwrap().generation,0);
        assert!(worker.request("profile-read".into(),Action::ProfileList));
        assert!(worker.request("history-read".into(),Action::ProfileRequest{profile_id:1,action:Box::new(Action::WatchHistory)}));
        assert_eq!(worker.1.lock().unwrap().generation,0);
        assert!(worker.take_grant(grant.id()+1).is_none());
        assert!(worker.take_grant(grant.id()).is_some());
        assert!(worker.take_grant(grant.id()).is_none());
        worker.1.lock().unwrap().grant=Some(grant.clone());
        // Even when a conflicting mutation cannot enqueue, invalidate the grant.
        assert!(!worker.request("disable-source".into(),Action::ProfileRequest{profile_id:1,action:Box::new(Action::SetEnabled{source_id:id,enabled:false})}));
        assert!(worker.take_grant(grant.id()).is_none());
        worker.1.lock().unwrap().grant=Some(grant.clone());
        worker.invalidate_grant();
        assert!(worker.take_grant(grant.id()).is_none());
        registry.media_review=Some(review);
        registry.execute(Action::SetEnabled{source_id:id,enabled:false}).unwrap();
        assert_eq!(registry.execute(Action::PrepareMedia{review_id:100,option_index:0,start_ms:0}),Err("expired-review"));
    }
    #[test]
    fn public_catalogue_is_fixed_metadata_only_and_not_installed(){
        let source=public_catalog_source().unwrap();
        assert_eq!(source.id,0);
        assert!(source.manifest.supports(ItemResource::Meta,"movie","tt123"));
        assert!(!source.manifest.supports(ItemResource::Stream,"movie","tt123"));
        assert!(!source.manifest.supports(ItemResource::Meta,"anime","mal:123"));
        assert_eq!(source.manifest.declared_catalogs().count(),4);
        let anime=public_metadata_source("kitsu:123").unwrap();
        assert!(anime.manifest.supports(ItemResource::Meta,"anime","kitsu:123"));
        assert!(!anime.manifest.supports(ItemResource::Stream,"anime","kitsu:123"));
        assert_eq!(anime.manifest.declared_catalogs().count(),0);
        assert!(public_metadata_source("kitsu:123:1").is_err());
        assert!(public_metadata_source("kitsu:0").is_err());
        let mut registry=Registry::default();
        assert_eq!(registry.list()["sources"],json!([]));
        assert!(registry.execute(Action::Metadata{source_id:0,media_type:"series".into(),item_id:"mal:123".into()}).is_err());
        assert!(registry.execute(Action::ItemOptions{source_id:0,media_type:"movie".into(),video_id:"tt123".into(),subtitles:false}).is_err());
    }
    #[test]
    fn grouped_stream_reviews_keep_order_isolate_errors_and_select_exact_source(){
        let mut registry=Registry::default();
        let ids:Vec<_>=["first","failed","third","disabled"].into_iter().map(|name|{
            let id=stage(&mut registry,name);
            registry.execute(Action::Install{review_id:id}).unwrap();id
        }).collect();
        registry.execute(Action::SetEnabled{source_id:ids[3],enabled:false}).unwrap();
        let response=registry.review_all_streams("movie","tt123",&[],|source,_,_,_|{
            if source.id==ids[1]{return Err("network");}
            Ok(vec![OptionSummary{name:"HD".into(),detail:None,supported:true,reason:"direct-https",language:None,url:Some(format!("https://cdn.example.org/{}?token=private-fixture",source.id))}])
        }).unwrap();
        let groups=response["groups"].as_array().unwrap();
        assert_eq!(groups.iter().map(|g|g["sourceId"].as_u64().unwrap() as u32).collect::<Vec<_>>(),ids[..3]);
        assert_eq!(groups[1]["error"],"network");
        assert!(!response.to_string().contains("private-fixture"));
        let first=groups[0]["reviewId"].as_u64().unwrap() as u32;
        let third=groups[2]["reviewId"].as_u64().unwrap() as u32;
        let retry=registry.retry_stream(ids[1],"movie","tt123",|source,kind,video,_|{
            assert_eq!(source.id,ids[1]);assert_eq!(kind,"movie");assert_eq!(video,"tt123");
            Ok(vec![OptionSummary{name:"Recovered".into(),detail:None,supported:true,reason:"direct-https",language:None,url:Some("https://cdn.example.org/recovered?token=private-fixture".into())}])
        }).unwrap();
        assert_eq!(retry["group"]["sourceId"],ids[1]);
        assert!(!retry.to_string().contains("private-fixture"));
        assert!(registry.stream_reviews.iter().any(|review|review.id==first));
        assert!(registry.stream_reviews.iter().any(|review|review.id==third));
        assert_eq!(registry.retry_stream(ids[1],"movie","tt999",|_,_,_,_|panic!("wrong identity retried")),Err("expired-review"));
        assert_eq!(registry.retry_stream(ids[3],"movie","tt123",|_,_,_,_|panic!("disabled source retried")),Err("unsupported-resource"));
        registry.execute(Action::PrepareMedia{review_id:first,option_index:0,start_ms:0}).unwrap();
        assert!(registry.grant.take().unwrap().load().url.contains(&format!("/{}?",ids[0])));
        assert_eq!(registry.execute(Action::PrepareMedia{review_id:third,option_index:0,start_ms:0}),Err("expired-review"));
        let empty=registry.review_all_streams("series","tt123:1:1",&[],|_,_,_,_|panic!("incompatible resource queried")).unwrap();
        assert_eq!(empty["groups"].as_array().unwrap().len(),3);
        assert!(empty["groups"].as_array().unwrap().iter().all(|group|group["error"]=="unsupported-resource"&&group["reviewId"].is_null()));
    }
    #[test]
    fn alternate_video_routes_preserve_logical_grant_identity(){
        let mut registry=Registry::default();
        let manifest=Manifest::parse(br#"{"id":"tmdb.fixture","name":"TMDB fixture","version":"1","types":["series"],"resources":[{"name":"stream","types":["series"],"idPrefixes":["tmdb:"]}]}"#).unwrap();
        let reviewed=registry.stage(Endpoint::parse("https://example.org/alias/manifest.json").unwrap(),manifest).unwrap();
        let source_id=reviewed["reviewId"].as_u64().unwrap() as u32;
        registry.execute(Action::Install{review_id:source_id}).unwrap();
        let alternatives=[VideoRoute{media_type:"series".into(),video_id:"tmdb:42:1:7".into()}];
        let response=registry.review_all_streams("series","tt123:1:7",&alternatives,|source,kind,video,_|{
            assert_eq!(source.id,source_id);assert_eq!(kind,"series");assert_eq!(video,"tmdb:42:1:7");
            Ok(vec![OptionSummary{name:"Fixture".into(),detail:None,supported:true,reason:"direct-https",language:None,url:Some("https://example.org/fixture.mp4".into())}])
        }).unwrap();
        let retry=registry.retry_stream(source_id,"series","tt123:1:7",|_,kind,video,_|{
            assert_eq!(kind,"series");assert_eq!(video,"tmdb:42:1:7");
            Ok(vec![OptionSummary{name:"Fixture".into(),detail:None,supported:true,reason:"direct-https",language:None,url:Some("https://example.org/fixture.mp4".into())}])
        }).unwrap();
        assert_eq!(response["groups"][0]["sourceId"],source_id);
        let review_id=retry["group"]["reviewId"].as_u64().unwrap() as u32;
        registry.execute(Action::PrepareMedia{review_id,option_index:0,start_ms:0}).unwrap();
        let grant=registry.grant.take().unwrap();
        assert_eq!(grant.identity(),(0,"series","tt123:1:7"));
    }
    #[test]
    fn empty_primary_tries_bounded_exact_aliases_and_retries_preferred_route(){
        let mut registry=Registry::default();
        let source=stage(&mut registry,"alias-fallback");
        registry.execute(Action::Install{review_id:source}).unwrap();
        let alternatives=["tmdb:42","mal:42","kitsu:42","anilist:42"].map(|id|VideoRoute{media_type:"movie".into(),video_id:id.into()});
        let attempted=Mutex::new(Vec::new());
        let response=registry.review_all_streams("movie","tt42",&alternatives,|provider,kind,video,timeout|{
            assert_eq!(provider.id,source);assert_eq!(kind,"movie");
            assert!(!timeout.is_zero()&&timeout<=STREAM_PROVIDER_BUDGET);
            attempted.lock().unwrap().push(video.to_owned());
            if video=="tt42"{return Ok(vec![]);}
            assert_eq!(video,"tmdb:42");
            Ok(vec![OptionSummary{name:"Alias fixture".into(),detail:None,supported:true,reason:"direct-https",language:None,url:Some("https://example.org/fixture.mp4".into())}])
        }).unwrap();
        assert_eq!(*attempted.lock().unwrap(),vec!["tt42","tmdb:42"]);
        assert_eq!(response["groups"][0]["options"][0]["name"],"Alias fixture");
        let retry=registry.retry_stream(source,"movie","tt42",|_,kind,video,_|{
            assert_eq!(kind,"movie");assert_eq!(video,"tmdb:42");
            Ok(vec![OptionSummary{name:"Recovered".into(),detail:None,supported:true,reason:"direct-https",language:None,url:Some("https://example.org/fixture.mp4".into())}])
        }).unwrap();
        let review_id=retry["group"]["reviewId"].as_u64().unwrap() as u32;
        registry.execute(Action::PrepareMedia{review_id,option_index:0,start_ms:0}).unwrap();
        assert_eq!(registry.grant.take().unwrap().identity(),(0,"movie","tt42"));
        attempted.lock().unwrap().clear();
        let empty=registry.review_all_streams("movie","tt42",&alternatives,|_,_,video,_|{
            attempted.lock().unwrap().push(video.to_owned());Ok(vec![])
        }).unwrap();
        assert_eq!(*attempted.lock().unwrap(),vec!["tt42","tmdb:42","mal:42"]);
        assert_eq!(empty["groups"][0]["options"],json!([]));
        attempted.lock().unwrap().clear();
        let denied=registry.review_all_streams("movie","tt42",&alternatives,|_,_,video,_|{
            attempted.lock().unwrap().push(video.to_owned());Err("auth")
        }).unwrap();
        assert_eq!(*attempted.lock().unwrap(),vec!["tt42"]);
        assert_eq!(denied["groups"][0]["error"],"auth");
    }
    #[test]
    fn review_is_one_use_explicit_and_never_returns_configured_url() {
        let mut registry = Registry::default();
        let id = stage(&mut registry,"one");
        assert_eq!(registry.list()["sources"],json!([]));
        assert_eq!(registry.execute(Action::Install { review_id:id+1 }),Err("expired-review"));
        let data = registry.execute(Action::Install { review_id:id }).unwrap();
        assert_eq!(data["sources"][0]["sourceId"],id);
        assert_eq!(data["sources"][0]["manifest"]["resources"],json!(["catalog","stream"]));
        assert!(!data.to_string().contains("private-fixture"));
        assert!(!data.to_string().contains("example.org"));
        assert_eq!(registry.execute(Action::Install { review_id:id }),Err("expired-review"));
        assert_eq!(registry.check_endpoint(&Endpoint::parse("https://example.org/one/manifest.json?key=private-fixture").unwrap()),Err("duplicate"));
    }
    #[test]
    fn cancelled_expired_and_replaced_reviews_cannot_install() {
        let mut registry = Registry::default();
        let first = stage(&mut registry,"one");
        let next = stage(&mut registry,"two");
        assert_eq!(registry.execute(Action::Install { review_id:first }),Err("expired-review"));
        assert_eq!(registry.execute(Action::CancelReview { review_id:first }).unwrap()["cancelled"],false);
        assert_eq!(registry.execute(Action::CancelReview { review_id:next }).unwrap()["cancelled"],true);
        assert_eq!(registry.execute(Action::Install { review_id:next }),Err("expired-review"));
        let last = stage(&mut registry,"three");
        registry.pending.as_mut().unwrap().created = Instant::now().checked_sub(REVIEW_TTL).unwrap();
        assert_eq!(registry.execute(Action::Install { review_id:last }),Err("expired-review"));
        assert!(registry.pending.is_none());
        let id = stage(&mut registry,"four");
        assert_eq!(registry.execute(Action::Review { url:"file:///not-an-addon".into() }),Err("invalid-endpoint"));
        assert_eq!(registry.execute(Action::Install { review_id:id }),Err("expired-review"));
    }
    #[test]
    fn order_enable_and_removal_are_source_scoped() {
        let mut registry = Registry::default();
        let one = stage(&mut registry,"one");
        registry.execute(Action::Install { review_id:one }).unwrap();
        let two = stage(&mut registry,"two");
        registry.execute(Action::Install { review_id:two }).unwrap();
        let rows = registry.execute(Action::Move { source_id:two,position:0 }).unwrap();
        assert_eq!(rows["sources"][0]["sourceId"],two);
        assert_eq!(rows["sources"][1]["sourceId"],one);
        registry.execute(Action::SetEnabled { source_id:two,enabled:false }).unwrap();
        assert_eq!(registry.execute(Action::Catalog { source_id:two,media_type:"movie".into(),catalog_id:"top".into(),extras:BTreeMap::new() }),Err("disabled-source"));
        assert_eq!(registry.execute(Action::Catalog { source_id:one,media_type:"movie".into(),catalog_id:"undeclared".into(),extras:BTreeMap::new() }),Err("unsupported-catalog"));
        let rows = registry.execute(Action::Remove { source_id:two }).unwrap();
        assert_eq!(rows["sources"].as_array().unwrap().len(),1);
        assert_eq!(rows["sources"][0]["sourceId"],one);
        assert_eq!(registry.execute(Action::Remove { source_id:two }),Err("unknown-source"));
    }
    #[test]
    fn configuration_required_review_is_not_installable() {
        let mut registry = Registry::default();
        let mut manifest = manifest();
        manifest.behavior_hints.configuration_required = true;
        let reviewed = registry.stage(Endpoint::parse("https://example.org/manifest.json").unwrap(),manifest).unwrap();
        let id = reviewed["reviewId"].as_u64().unwrap() as u32;
        assert_eq!(reviewed["manifest"]["configurationRequired"],true);
        assert_eq!(registry.execute(Action::Install { review_id:id }),Err("configuration-required"));
        assert_eq!(registry.list()["sources"],json!([]));
    }
    #[test]
    fn bridge_actions_reject_arbitrary_paths_and_redact_private_debug() {
        let action: Action = serde_json::from_value(json!({"kind":"review","url":"https://example.org/private-fixture/manifest.json"})).unwrap();
        assert!(!format!("{action:?}").contains("private-fixture"));
        assert!(serde_json::from_value::<Action>(json!({"kind":"install","reviewId":1,"url":"https://example.org/manifest.json"})).is_err());
        assert!(serde_json::from_value::<Action>(json!({"kind":"catalog","sourceId":1,"mediaType":"movie","catalogId":"top","extras":{},"path":"C:/file"})).is_err());
        assert!(serde_json::from_value::<Action>(json!({"kind":"player","sourceId":1})).is_err());
    }
}
