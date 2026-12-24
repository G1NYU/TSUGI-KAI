//! Native approval and bounded public network transport for isolated novel workers.
//! No bundle, script, chapter markup, or cookies are ever executed here.
use aiostreams_desktop_core::{bridge::ReadAction, stremio::nuvio_broker::{Broker, NovelPage}};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{collections::BTreeMap, fs, io::{Read, Write}, path::PathBuf, sync::atomic::AtomicBool};

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Approval {
    origin: String,
    artwork_origin: Option<String>,
}
type Index = BTreeMap<String, Approval>;
type Result<T> = std::result::Result<T, &'static str>;
const ACCESS_ERROR: &str = "The novel source is unavailable or has not been approved.";
const STATE_ERROR: &str = "Could not read or save approved novel sources.";
const MAX_INDEX: u64 = 128 * 1024;

impl Approval {
    fn broker(&self, image: bool) -> Result<Broker> {
        let origin = if image { self.artwork_origin.as_deref().unwrap_or(&self.origin) } else { &self.origin };
        Broker::from_reviewed_origins(&[origin]).map_err(|_| ACCESS_ERROR)
    }
}
pub(super) fn is_novel(action: &ReadAction) -> bool {
    matches!(action, ReadAction::NovelApprove { .. } | ReadAction::NovelRevoke { .. } |
        ReadAction::NovelBegin { .. } | ReadAction::NovelGet { .. } | ReadAction::NovelMadaraIndex { .. } | ReadAction::NovelEnd { .. })
}
struct Lease {
    session: String,
    digest: String,
    text: Broker,
    image: Broker,
    madara_index: bool,
}
pub(super) struct NovelAccess {
    path: PathBuf,
    active: Option<Lease>,
    serial: u64,
}
fn valid_digest(digest: &str) -> bool {
    digest.len() == 64 && digest.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn reviewed_madara(digest: &str, origin: &str) -> bool {
    include_str!("lnreader-madara-reviewed.tsv").lines()
        .filter_map(|line| line.split_once('\t'))
        .any(|(hash, site)| hash == digest && site == origin)
}
fn page_result(page: std::result::Result<NovelPage, &'static str>) -> Result<Value> {
    let reply=page.map_err(|reason| match reason {
        "novel-redirect-origin" => "lnreader-site-moved",
        "novel-site-denied" => "lnreader-site-denied",
        "novel-site-rate-limited" => "lnreader-site-rate-limited",
        "novel-site-unavailable" => "lnreader-site-unavailable",
        _ => ACCESS_ERROR,
    })?;
    let text=String::from_utf8(reply.body).map_err(|_| ACCESS_ERROR)?;
    if ["id=\"anubis_challenge\"", "id='anubis_challenge'", "_cf_chl_opt", "challenge-form"].iter()
        .any(|marker| text.contains(*marker)) { return Err("lnreader-site-denied"); }
    Ok(json!({"text":text,"status":reply.status,"url":reply.final_url.as_str()}))
}
fn image_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) { Some("image/jpeg") }
    else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") { Some("image/png") }
    else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") { Some("image/webp") }
    else { None }
}
impl NovelAccess {
    pub(super) fn has_active_session(&self) -> bool { self.active.is_some() }

    pub(super) fn new(path: PathBuf) -> Self {
        Self { path, active: None, serial: 0 }
    }
    fn read(&self) -> Result<Index> {
        let file = match fs::File::open(&self.path) {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Index::new()),
            Err(_) => return Err(STATE_ERROR),
        };
        let mut bytes = Vec::new();
        file.take(MAX_INDEX + 1).read_to_end(&mut bytes).map_err(|_| STATE_ERROR)?;
        if bytes.len() as u64 > MAX_INDEX { return Err(STATE_ERROR); }
        let index: Index = serde_json::from_slice(&bytes).map_err(|_| STATE_ERROR)?;
        if index.len() > 128 || index.iter().any(|(hash, row)| !valid_digest(hash) || row.broker(false).is_err() || row.broker(true).is_err()) {
            return Err(STATE_ERROR);
        }
        Ok(index)
    }
    fn save(&self, index: &Index) -> Result<()> {
        fs::create_dir_all(self.path.parent().ok_or(STATE_ERROR)?).map_err(|_| STATE_ERROR)?;
        let stage = self.path.with_extension(format!("{}.pending", std::process::id()));
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&stage).map_err(|_| STATE_ERROR)?;
        let result = (|| {
            let bytes = serde_json::to_vec(index).map_err(|_| STATE_ERROR)?;
            file.write_all(&bytes).and_then(|_|file.sync_all()).map_err(|_| STATE_ERROR)?;
            drop(file);
            fs::rename(&stage, &self.path).map_err(|_| STATE_ERROR)?;
            Ok(())
        })();
        if result.is_err() { let _ = fs::remove_file(stage); }
        result
    }
    pub(super) fn handle(&mut self, action: ReadAction, stopped: &AtomicBool, confirm: impl FnOnce(&str) -> bool) -> Result<Value> {
        match action {
            ReadAction::NovelApprove { digest, origin, artwork_origin } => {
                if !valid_digest(&digest) { return Err(ACCESS_ERROR); }
                let approval = Approval { origin, artwork_origin };
                let _ = approval.broker(false)?;
                let _ = approval.broker(true)?;
                let mut index = self.read()?;
                if !index.contains_key(&digest) && index.len() >= 128 { return Err(STATE_ERROR); }
                let mut message = format!("Install this exact novel extension revision? It can read public pages on {} only. It cannot access your files, accounts or profile.", approval.origin);
                if let Some(artwork) = &approval.artwork_origin {
                    message.push_str(&format!(" Covers can also load from {artwork}."));
                }
                if !confirm(&message) { return Err("Novel extension installation cancelled."); }
                index.insert(digest, approval);
                self.save(&index)?;
                Ok(json!({"approved":true}))
            }
            ReadAction::NovelRevoke { digest } => {
                if !valid_digest(&digest) { return Err(ACCESS_ERROR); }
                let mut index = self.read()?;
                index.remove(&digest);
                self.save(&index)?;
                if self.active.as_ref().is_some_and(|lease| lease.digest == digest) { self.active = None; }
                Ok(json!({"revoked":true}))
            }
            ReadAction::NovelBegin { digest } => {
                if !valid_digest(&digest) { return Err(ACCESS_ERROR); }
                let index = self.read()?;
                let row = index.get(&digest).ok_or(ACCESS_ERROR)?;
                self.serial = self.serial.checked_add(1).ok_or(ACCESS_ERROR)?;
                let session = format!("novel-{}", self.serial);
                let madara_index=reviewed_madara(&digest,&row.origin);
                self.active = Some(Lease { session: session.clone(), digest, text: row.broker(false)?, image: row.broker(true)?, madara_index });
                Ok(json!({"session":session}))
            }
            ReadAction::NovelGet { session, url, image } => {
                let lease = self.active.as_mut().filter(|lease| lease.session == session).ok_or(ACCESS_ERROR)?;
                let cleaned=url.to_ascii_lowercase();
                if cleaned.contains(".within.website") || cleaned.contains("cdn-cgi") { return Err(ACCESS_ERROR); }
                if image {
                    let bytes = lease.image.get_novel_cover(&url, stopped).map_err(|_| ACCESS_ERROR)?;
                    let mime = image_type(&bytes).ok_or(ACCESS_ERROR)?;
                    Ok(json!({"mime":mime,"data":STANDARD.encode(bytes)}))
                } else {
                    page_result(lease.text.get_novel_page(&url, stopped))
                }
            }
            ReadAction::NovelMadaraIndex { session, url, post_id } => {
                let lease=self.active.as_mut().filter(|lease| lease.session==session && lease.madara_index).ok_or(ACCESS_ERROR)?;
                page_result(lease.text.get_madara_index(&url, post_id, stopped))
            }
            ReadAction::NovelEnd { session } => {
                if self.active.as_ref().is_some_and(|lease| lease.session == session) { self.active = None; }
                Ok(json!({"closed":true}))
            }
            _ => Err(ACCESS_ERROR),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn madara_capability_requires_exact_audited_bundle_and_origin() {
        let mut reviewed=include_str!("lnreader-madara-reviewed.tsv").lines().filter_map(|line|line.split_once('\t'));
        let (digest,origin)=reviewed.next().expect("manifest is populated");
        assert!(reviewed_madara(digest,origin));
        assert!(!reviewed_madara(digest,"https://other.example.org"));
        assert!(!reviewed_madara(&"0".repeat(64),origin));
        assert_eq!(reviewed.count()+1,73);
    }

    #[test]
    fn only_raster_cover_bytes() {
        assert_eq!(image_type(b"RIFF....WEBP"), Some("image/webp"));
        assert_eq!(image_type(b"\x89PNG\r\n\x1a\n"), Some("image/png"));
        assert_eq!(image_type(b"<svg></svg>"),None);
    }
    #[test]
    fn exact_revision_approval_survives_restart_but_revocation_drops_lease() {
        let path=std::env::temp_dir().join(format!("tsugi-novels-test-{}-{}",
            std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let mut first=NovelAccess::new(path.join("approvals.json"));
        let stop=AtomicBool::new(false);
        let digest="a".repeat(64);
        let approve=||ReadAction::NovelApprove {digest:digest.clone(),origin:"https://fiction.example.org".into(),artwork_origin:None};
        let begin=||ReadAction::NovelBegin {digest:digest.clone()};
        assert!(first.handle(begin(),&stop,|_|panic!("opening never prompts")).is_err());
        assert!(first.handle(approve(),&stop,|_|false).is_err());
        assert!(first.handle(begin(),&stop,|_|panic!("opening never prompts")).is_err());
        assert_eq!(first.handle(approve(),&stop,|_|true).unwrap()["approved"], true);
        let mut after=NovelAccess::new(path.join("approvals.json"));
        let session=after.handle(begin(),&stop,|_|panic!("opening never prompts")).unwrap()["session"].as_str().unwrap().to_owned();
        assert!(after.handle(ReadAction::NovelGet {session:session.clone(),url:"https://example.test/other".into(),image:false},&stop,|_|false).is_err());
        assert!(after.handle(ReadAction::NovelRevoke {digest:digest.clone()},&stop,|_|false).is_ok());
        assert!(after.active.is_none());
        assert!(after.handle(begin(),&stop,|_|false).is_err());
        let _=fs::remove_dir_all(path);
    }

}
