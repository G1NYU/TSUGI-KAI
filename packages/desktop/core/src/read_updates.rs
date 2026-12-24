//! Device-local chapter discovery baseline. No raw source URLs, credentials
//! or chapter content are persisted. A complete first scan is silent.
use super::{ReadRuntime, backup_identity, backup_long, backup_url, private_storage};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{collections::{BTreeMap, BTreeSet}, fs::{self, OpenOptions}, io::{Read, Write}, path::Path};

const NAME: &str = ".tsugi-chapter-updates-v1.json";
const LIMIT: usize = 100_000;
const PAGE: usize = 250;
const MAX_BYTES: u64 = 20 * 1024 * 1024;
const INVALID: &str = "Chapter update history is unavailable. Existing reading data was preserved.";
const INCOMPLETE: &str = "Chapter discovery changed or exceeded its safe limit. Refresh after the library update finishes.";
const RUNNING: &str = "Library update is running. Refresh when it finishes.";

#[derive(Default, Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Title {
    known: BTreeSet<String>,
    pending: BTreeSet<String>,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Baseline {
    version: u32,
    suppress_next: bool,
    titles: BTreeMap<String, Title>,
}
impl Default for Baseline {
    fn default() -> Self { Self { version: 1, suppress_next: false, titles: BTreeMap::new() } }
}
fn digest(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn validate(value: &Baseline) -> Result<(), &'static str> {
    if value.version != 1 || value.titles.len() > LIMIT { return Err(INVALID); }
    let mut count = 0usize;
    for (key, title) in &value.titles {
        count = count.checked_add(title.known.len()).ok_or(INVALID)?;
        if !digest(key) || count > LIMIT || !title.pending.is_subset(&title.known)
            || title.known.iter().any(|id| !digest(id)) { return Err(INVALID); }
    }
    Ok(())
}
fn load(root: &Path) -> Result<Baseline, &'static str> {
    let path = root.join(NAME);
    match fs::symlink_metadata(&path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Baseline::default()),
        Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() && meta.len() <= MAX_BYTES => (),
        _ => return Err(INVALID),
    }
    private_storage::CurrentUser::get()?.verify_descendant(&path, false).map_err(|_| INVALID)?;
    let mut bytes = Vec::new();
    fs::File::open(&path).map_err(|_| INVALID)?.take(MAX_BYTES + 1).read_to_end(&mut bytes).map_err(|_| INVALID)?;
    if bytes.len() as u64 > MAX_BYTES { return Err(INVALID); }
    let value = serde_json::from_slice::<Baseline>(&bytes).map_err(|_| INVALID)?;
    validate(&value)?;
    Ok(value)
}
fn save(root: &Path, value: &Baseline) -> Result<(), &'static str> {
    validate(value)?;
    let bytes = serde_json::to_vec(value).map_err(|_| INVALID)?;
    if bytes.len() as u64 > MAX_BYTES { return Err(INVALID); }
    let user = private_storage::CurrentUser::get()?;
    let target = root.join(NAME);
    match fs::symlink_metadata(&target) {
        Ok(_) => user.verify_descendant(&target, false).map_err(|_| INVALID)?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => (),
        Err(_) => return Err(INVALID),
    }
    let mut entropy = [0u8;16];
    getrandom::fill(&mut entropy).map_err(|_| INVALID)?;
    let suffix: String = entropy.iter().map(|b| format!("{b:02x}")).collect();
    let temporary = root.join(format!("{NAME}.{suffix}.tmp"));
    let mut file = OpenOptions::new().write(true).create_new(true).open(&temporary).map_err(|_| INVALID)?;
    let written = file.write_all(&bytes).and_then(|_| file.sync_all());
    drop(file);
    let result = (|| {
        written.map_err(|_| INVALID)?;
        user.verify_descendant(&temporary, false).map_err(|_| INVALID)?;
        if fs::read(&temporary).map_err(|_| INVALID)? != bytes { return Err(INVALID); }
        fs::rename(&temporary, &target).map_err(|_| INVALID)
    })();
    if result.is_err() { let _ = fs::remove_file(&temporary); }
    result
}

#[derive(Clone, Debug)]
struct Chapter { id: i32, manga_id: i32, read: bool, fetched: i64 }
type Snapshot = BTreeMap<String, BTreeMap<String, Chapter>>;

fn positive(value: &Value) -> Result<i32, &'static str> {
    value.as_i64().and_then(|id| i32::try_from(id).ok()).filter(|id| *id > 0).ok_or(INCOMPLETE)
}
/// Compact, stable-ID pages. Reject incomplete, reordered or changing counts
/// rather than treating missing data as a real removal or a fresh discovery.
fn scan(mut fetch: impl FnMut(usize) -> Result<Value, &'static str>, mut visit: impl FnMut(&Value) -> Result<(), &'static str>) -> Result<(), &'static str> {
    let mut offset = 0usize;
    let mut expected = None;
    let mut last = 0;
    loop {
        let value = fetch(offset)?;
        let total = value["totalCount"].as_u64().and_then(|n| usize::try_from(n).ok()).filter(|n| *n <= LIMIT).ok_or(INCOMPLETE)?;
        if expected.is_some_and(|n| n != total) || offset > total { return Err(INCOMPLETE); }
        expected = Some(total);
        let rows = value["nodes"].as_array().ok_or(INCOMPLETE)?;
        if rows.len() != PAGE.min(total - offset) { return Err(INCOMPLETE); }
        for row in rows {
            let id = positive(&row["id"])?;
            if id <= last { return Err(INCOMPLETE); }
            last = id;
            visit(row)?;
        }
        offset += rows.len();
        if offset == total { return Ok(()); }
    }
}
fn idle(reader: &ReadRuntime) -> Result<(), &'static str> {
    match reader.library_update_status()?["jobsInfo"]["isRunning"].as_bool() {
        Some(false) => Ok(()),
        Some(true) => Err(RUNNING),
        None => Err(INCOMPLETE),
    }
}
fn snapshot(reader: &ReadRuntime) -> Result<Snapshot, &'static str> {
    let mut result = Snapshot::new();
    let mut titles = BTreeMap::<i32, String>::new();
    scan(|offset| reader.client.document(
        "query TsugiUpdateTitles($offset: Int!) { mangas(condition: { inLibrary: true }, first: 250, offset: $offset, order: [{ by: ID, byType: ASC }]) { nodes { id sourceId url inLibraryAt } totalCount } }",
        "mangas", json!({"offset":offset})), |row| {
        let id = positive(&row["id"])?;
        let identity = backup_identity("tsugi-manga-v1", &backup_long(&row["sourceId"])?.to_string(), backup_url(&row["url"])?);
        // A re-added title starts a new membership baseline even if its
        // numeric ID and chapter catalogue remain cached by the runtime.
        let since = backup_long(&row["inLibraryAt"])?;
        if since < 0 { return Err(INCOMPLETE); }
        let key = backup_identity("tsugi-update-membership-v1", &identity, &since.to_string());
        if result.insert(key.clone(), BTreeMap::new()).is_some() { return Err(INCOMPLETE); }
        titles.insert(id, key);
        Ok(())
    })?;
    scan(|offset| reader.client.document(
        "query TsugiUpdateChapters($offset: Int!) { chapters(filter: { inLibrary: { equalTo: true } }, first: 250, offset: $offset, order: [{ by: ID, byType: ASC }]) { nodes { id mangaId url isRead fetchedAt } totalCount } }",
        "chapters", json!({"offset":offset})), |row| {
        let manga_id = positive(&row["mangaId"])?;
        let title = titles.get(&manga_id).ok_or(INCOMPLETE)?;
        let identity = backup_identity("tsugi-update-chapter-v1", title, backup_url(&row["url"])?);
        let chapter = Chapter { id: positive(&row["id"])?, manga_id, read: row["isRead"].as_bool().ok_or(INCOMPLETE)?, fetched: backup_long(&row["fetchedAt"])? };
        if chapter.fetched < 0 || result.get_mut(title).ok_or(INCOMPLETE)?.insert(identity, chapter).is_some() { return Err(INCOMPLETE); }
        Ok(())
    })?;
    Ok(result)
}
fn reconcile(previous: &Baseline, current: &Snapshot) -> Result<(Baseline, Vec<Chapter>), &'static str> {
    let mut next = Baseline::default();
    let mut pending = Vec::new();
    for (identity, chapters) in current {
        // An empty or not-yet-loaded catalogue is not a complete discovery baseline.
        let observed = previous.titles.get(identity).is_some_and(|title| !title.known.is_empty());
        let mut title = previous.titles.get(identity).cloned().unwrap_or_default();
        for (key, chapter) in chapters {
            let discovered = title.known.insert(key.clone());
            if observed && !previous.suppress_next && discovered && !chapter.read {
                title.pending.insert(key.clone());
            }
        }
        // Never resurrect a notification when a known chapter is marked
        // unread, removed temporarily, or has its fetched timestamp changed.
        title.pending.retain(|key| chapters.get(key).is_some_and(|chapter| !chapter.read));
        pending.extend(title.pending.iter().filter_map(|key| chapters.get(key).cloned()));
        next.titles.insert(identity.clone(), title);
    }
    validate(&next)?;
    pending.sort_by(|a,b| b.fetched.cmp(&a.fetched).then(b.id.cmp(&a.id)));
    Ok((next,pending))
}
fn rows(reader: &ReadRuntime, pending: &[Chapter]) -> Result<Vec<Value>, &'static str> {
    if pending.is_empty() { return Ok(Vec::new()); }
    let selected = &pending[..pending.len().min(100)];
    let ids = selected.iter().map(|row| row.id).collect::<Vec<_>>();
    let value = reader.client.document(
        "query TsugiDiscoveredUpdates($ids: [Int!]!) { chapters(filter: { id: { in: $ids }, inLibrary: { equalTo: true }, isRead: { equalTo: false } }, first: 100, order: [{ by: ID, byType: ASC }]) { nodes { id name fetchedAt uploadDate lastPageRead pageCount isRead manga { id title author thumbnailUrl inLibrary } } totalCount } }",
        "chapters", json!({"ids":ids}))?;
    let nodes = value["nodes"].as_array().ok_or(INCOMPLETE)?;
    if nodes.len() != selected.len() || value["totalCount"].as_u64() != Some(selected.len() as u64) { return Err(INCOMPLETE); }
    let mut by_id = BTreeMap::new();
    for node in nodes {
        let id = positive(&node["id"])?;
        let expected = selected.iter().find(|item| item.id == id).ok_or(INCOMPLETE)?;
        if node["isRead"] != false || node["manga"]["inLibrary"] != true || positive(&node["manga"]["id"])? != expected.manga_id
            || by_id.insert(id, node.clone()).is_some() { return Err(INCOMPLETE); }
    }
    selected.iter().map(|item| by_id.remove(&item.id).ok_or(INCOMPLETE)).collect()
}
pub(super) fn observe(reader: &ReadRuntime) -> Result<Value, &'static str> {
    idle(reader)?;
    let previous = load(&reader.data_path)?;
    let current = snapshot(reader)?;
    let (next, pending) = reconcile(&previous, &current)?;
    let nodes = rows(reader, &pending)?;
    idle(reader)?;
    // No acknowledgement until a durable snapshot succeeds. The initial
    // empty library needs no file until at least one membership is observed.
    if next != previous { save(&reader.data_path, &next)?; }
    Ok(json!({"nodes":nodes,"totalCount":pending.len()}))
}
pub(super) fn before_import(reader: &ReadRuntime) -> Result<(), &'static str> {
    let mut state = load(&reader.data_path)?;
    if !state.titles.is_empty() && !state.suppress_next {
        state.suppress_next = true;
        save(&reader.data_path, &state)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn key(id: usize) -> String { format!("{id:064x}") }
    fn chapter(id: i32, read: bool) -> Chapter { Chapter { id, manga_id: 1, read, fetched: id as i64 } }
    #[test]
    fn completed_catalogue_is_silent_then_one_new_chapter_survives_reload() {
        let title = key(1000);
        let mut current = Snapshot::from([(title.clone(), (1..=200).map(|id| (key(id as usize), chapter(id, false))).collect())]);
        let (initial, pending) = reconcile(&Baseline::default(), &current).unwrap();
        assert!(pending.is_empty());
        let (same, pending) = reconcile(&initial, &current).unwrap();
        assert_eq!(initial, same); assert!(pending.is_empty());
        current.get_mut(&title).unwrap().insert(key(201), chapter(201, false));
        let (next, pending) = reconcile(&same, &current).unwrap();
        assert_eq!(pending.iter().map(|row| row.id).collect::<Vec<_>>(), vec![201]);
        let reopened: Baseline = serde_json::from_slice(&serde_json::to_vec(&next).unwrap()).unwrap();
        let (next, pending) = reconcile(&reopened, &current).unwrap();
        assert_eq!(pending.len(), 1);
        current.get_mut(&title).unwrap().get_mut(&key(201)).unwrap().read = true;
        let (next, pending) = reconcile(&next, &current).unwrap();
        assert!(pending.is_empty());
        current.get_mut(&title).unwrap().get_mut(&key(201)).unwrap().read = false;
        assert!(reconcile(&next, &current).unwrap().1.is_empty());
    }
    #[test]
    fn first_nonempty_catalogue_is_silent_even_if_membership_was_observed_empty() {
        let title = key(1000);
        let mut current = Snapshot::from([(title.clone(), BTreeMap::new())]);
        let (empty, _) = reconcile(&Baseline::default(), &current).unwrap();
        current.get_mut(&title).unwrap().insert(key(1), chapter(1, false));
        let (seeded, pending) = reconcile(&empty, &current).unwrap();
        assert!(pending.is_empty());
        current.get_mut(&title).unwrap().insert(key(2), chapter(2, false));
        assert_eq!(reconcile(&seeded, &current).unwrap().1.len(), 1);
    }
    #[test]
    fn import_and_new_memberships_seed_without_erasing_existing_pending() {
        let title = key(1000);
        let mut current = Snapshot::from([(title.clone(), BTreeMap::from([(key(1),chapter(1,false))]))]);
        let (initial, _) = reconcile(&Baseline::default(), &current).unwrap();
        current.get_mut(&title).unwrap().insert(key(2),chapter(2,false));
        let (mut state, _) = reconcile(&initial,&current).unwrap();
        state.suppress_next = true;
        current.get_mut(&title).unwrap().insert(key(3),chapter(3,false));
        current.insert(key(1001), BTreeMap::from([(key(4),chapter(4,false))]));
        let (next,pending) = reconcile(&state,&current).unwrap();
        assert_eq!(pending.iter().map(|row| row.id).collect::<Vec<_>>(), vec![2]);
        assert!(!next.suppress_next);
        current.remove(&title);
        let (next,_) = reconcile(&next,&current).unwrap();
        current.insert(title, BTreeMap::from([(key(1),chapter(1,false)),(key(2),chapter(2,false))]));
        assert!(reconcile(&next,&current).unwrap().1.is_empty());
    }
    #[test]
    fn invalid_incomplete_and_reordered_pages_are_not_accepted() {
        assert!(scan(|_|Ok(json!({"nodes":[{"id":1}],"totalCount":2})), |_|Ok(())).is_err());
        assert!(scan(|_|Ok(json!({"nodes":[{"id":2},{"id":1}],"totalCount":2})), |_|Ok(())).is_err());
        assert!(scan(|_|Ok(json!({"nodes":[],"totalCount":LIMIT+1})), |_|Ok(())).is_err());
        let invalid = Baseline { titles:BTreeMap::from([(key(1),Title{known:BTreeSet::new(),pending:BTreeSet::from([key(2)])})]), ..Default::default() };
        assert!(validate(&invalid).is_err());
    }
}
