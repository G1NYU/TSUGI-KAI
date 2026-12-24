//! Device-local, encrypted Reader tracker state, owned by the Reader actor.
//! Only an explicit verified connection and native title review may create a
//! binding. Only a confirmed local completion may enqueue outbound progress.
use super::*;
use crate::read_runtime::{private_storage::CurrentUser, ChapterPages, ReadRuntime};
use std::{
    fs::{self, File, OpenOptions},
    io::Write,
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
    sync::mpsc,
    thread,
    time::{Instant, SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::{Foundation::LocalFree, Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN,
}};

const LIMIT: usize = 2 * 1024 * 1024;
const MAX_LINKS: usize = 512;
const MAGIC: &[u8] = b"TSUGI-READER-TRACKER-V1\0";
const NAME: &str = ".tsugi-tracker-v1.dpapi";
const LOCK: &str = ".tsugi-tracker-v1.lock";
const STORE_ERROR: &str = "Automatic tracking storage could not be verified.";
const BUSY: &str = "A tracker update is finishing. Retry this change shortly.";

fn revision() -> Result<[u8; 16]> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).map_err(|_| STORE_ERROR)?;
    if !nonzero(&bytes) { return Err(STORE_ERROR); }
    Ok(bytes)
}
fn now_ms() -> Result<u64> {
    let ms = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| STORE_ERROR)?.as_millis();
    u64::try_from(ms).map_err(|_| STORE_ERROR)
}
fn provider_id(provider: Provider) -> i32 {
    match provider { Provider::Mal => 1, Provider::Anilist => 2 }
}
pub fn provider_from_id(value: i32) -> Result<Provider> {
    match value { 1 => Ok(Provider::Mal), 2 => Ok(Provider::Anilist), _ => Err("Unsupported automatic tracker.") }
}
fn provider_name(provider: Provider) -> &'static str {
    match provider { Provider::Mal => "MyAnimeList", Provider::Anilist => "AniList" }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct SavedConnection { account: Account, token: String, enabled: bool }
impl SavedConnection {
    fn connection(&self) -> Arc<Connection> {
        Arc::new(Connection { account: self.account.clone(), token: self.token.clone() })
    }
}
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Link { manga_id: i32, record_id: i32, binding: Binding }
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Job {
    link: Link,
    chapter_id: i32,
    chapter: u32,
    attempts: u8,
    retry_at: u64,
    blocked: bool,
    error: Option<String>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct State {
    version: u32,
    connections: Vec<SavedConnection>,
    links: Vec<Link>,
    jobs: Vec<Job>,
}
impl Default for State {
    fn default() -> Self { Self { version: 1, connections: vec![], links: vec![], jobs: vec![] } }
}
fn known_error(error: &str) -> bool {
    matches!(error, "tracker-auth" | "tracker-network" | "tracker-rate" | "tracker-response" |
        "tracker-remote-missing" | "tracker-request" | "tracker-scope" | "tracker-unverified" |
        "tracker-local-changed")
}
impl State {
    fn valid(&self) -> bool {
        self.version == 1 && self.connections.len() <= 2 && self.links.len() <= MAX_LINKS &&
            self.jobs.len() <= MAX_LINKS &&
            self.connections.iter().enumerate().all(|(i,c)| c.account.valid() && token_valid(&c.token)
                && !self.connections[..i].iter().any(|p| p.account.provider == c.account.provider)) &&
            self.links.iter().enumerate().all(|(i,l)| l.manga_id > 0 && l.record_id > 0 && l.binding.valid()
                && self.connections.iter().any(|c| c.account == l.binding.account)
                && !self.links[..i].iter().any(|p| p.binding.revision == l.binding.revision
                    || (p.binding.provider() == l.binding.provider()
                        && (p.binding.manga == l.binding.manga || p.manga_id == l.manga_id || p.record_id == l.record_id)))) &&
            self.jobs.iter().enumerate().all(|(i,j)| j.chapter_id > 0 && valid_chapter(j.chapter)
                && j.attempts <= 8 && j.error.as_deref().is_none_or(known_error)
                && (!j.blocked || j.error.is_some())
                && self.links.contains(&j.link)
                && !self.jobs[..i].iter().any(|p| p.link == j.link))
    }
    fn connection(&self, provider: Provider) -> Result<&SavedConnection> {
        self.connections.iter().find(|c| c.account.provider == provider).ok_or("Connect this automatic tracker first.")
    }
    fn renew(&mut self, connection: Connection) -> Result<()> {
        let index=self.connections.iter().position(|c|c.account.provider==connection.account.provider)
            .ok_or("Connect this automatic tracker first.")?;
        let previous=self.connections[index].account.clone();
        if connection.account.id!=previous.id {
            return Err("This token belongs to a different account. Disconnect the previous account explicitly to change it.");
        }
        if connection.account.revision==previous.revision||!connection.account.valid()||!token_valid(&connection.token) {
            return Err(STORE_ERROR);
        }
        // Existing title consent remains bound to the same provider/account
        // and entry. Rotate the account revision on every persisted link/job;
        // old in-flight deliveries cannot acknowledge these new revisions.
        let enabled=self.connections[index].enabled;
        self.connections[index]=SavedConnection{account:connection.account.clone(),token:connection.token,enabled};
        for link in &mut self.links {
            if link.binding.account==previous {link.binding.account=connection.account.clone();}
        }
        for job in &mut self.jobs {
            if job.link.binding.account==previous {
                job.link.binding.account=connection.account.clone();
                if job.error.as_deref()==Some("tracker-auth"){
                    job.attempts=0;job.retry_at=0;job.blocked=false;job.error=None;
                }
            }
        }
        Ok(())
    }
    fn enqueue(&mut self, completed: &crate::read_runtime::TrackerCompletion) -> Result<bool> {
        if completed.manga_id<=0||completed.chapter_id<=0||!valid_chapter(completed.chapter)||!nonzero(&completed.manga) { return Err(STORE_ERROR); }
        let mut changed = false;
        for link in self.links.iter().filter(|l| l.manga_id == completed.manga_id && l.binding.manga == completed.manga) {
            if !self.connections.iter().any(|c| c.enabled && c.account == link.binding.account) { continue; }
            if let Some(job) = self.jobs.iter_mut().find(|j| &j.link == link) {
                if job.chapter >= completed.chapter { continue; }
                // Keep a blocked authorization error blocked even if the user
                // reads further. Only explicit retry can resume a blocked job.
                job.chapter = completed.chapter;
                job.chapter_id = completed.chapter_id;
            } else {
                if self.jobs.len() >= MAX_LINKS { return Err("Automatic tracking queue is full."); }
                self.jobs.push(Job { link: link.clone(), chapter_id: completed.chapter_id,
                    chapter: completed.chapter, attempts: 0, retry_at: 0, blocked: false, error: None });
            }
            changed = true;
        }
        Ok(changed)
    }
    fn finish(&mut self, job: &Job, result: Result<Outcome>, now: u64) -> bool {
        let Some(index) = self.jobs.iter().position(|j| j.link == job.link) else { return false; };
        if result.is_ok() {
            if self.jobs[index].chapter <= job.chapter { self.jobs.remove(index); }
            else {
                let pending = &mut self.jobs[index];
                pending.attempts = 0; pending.retry_at = 0; pending.blocked = false; pending.error = None;
            }
            return true;
        }
        let error = result.err().unwrap_or("tracker-network");
        if error == "tracker-cancelled" { return false; }
        let pending = &mut self.jobs[index];
        pending.error = Some(if known_error(error) { error } else { "tracker-response" }.into());
        pending.attempts = pending.attempts.saturating_add(1).min(8);
        let transient = matches!(error, "tracker-network" | "tracker-rate" | "tracker-unverified");
        pending.blocked = !transient || pending.attempts >= 8;
        let delay = if error == "tracker-rate" { 120_000 } else { 15_000u64 * (1u64 << pending.attempts.min(6)) };
        pending.retry_at = now.saturating_add(delay);
        true
    }
}

fn crypt(input: &[u8], encrypt: bool) -> Result<Vec<u8>> {
    if input.is_empty() || input.len() > LIMIT { return Err(STORE_ERROR); }
    let blob = CRYPT_INTEGER_BLOB { cbData: input.len() as u32, pbData: input.as_ptr() as *mut u8 };
    let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
    // SAFETY: synchronous DPAPI call; input lives throughout, output is copied
    // only after bounded validation, zeroed on decrypt and always freed.
    let ok = unsafe {
        if encrypt { CryptProtectData(&blob,std::ptr::null(),std::ptr::null(),std::ptr::null_mut(),
            std::ptr::null_mut(),CRYPTPROTECT_UI_FORBIDDEN,&mut output) }
        else { CryptUnprotectData(&blob,std::ptr::null_mut(),std::ptr::null(),std::ptr::null_mut(),
            std::ptr::null_mut(),CRYPTPROTECT_UI_FORBIDDEN,&mut output) }
    };
    let result = if ok != 0 && !output.pbData.is_null() && output.cbData > 0 && output.cbData as usize <= LIMIT {
        Ok(unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) }.to_vec())
    } else { Err(STORE_ERROR) };
    if !output.pbData.is_null() {
        unsafe {
            if !encrypt && output.cbData as usize <= LIMIT {
                for i in 0..output.cbData as usize { std::ptr::write_volatile(output.pbData.add(i), 0); }
            }
            let _ = LocalFree(output.pbData.cast());
        }
    }
    result
}
fn decode(cipher: &[u8]) -> Result<State> {
    let plain = crypt(cipher, false)?;
    let state: State = serde_json::from_slice(plain.strip_prefix(MAGIC).ok_or(STORE_ERROR)?).map_err(|_| STORE_ERROR)?;
    if !state.valid() { return Err(STORE_ERROR); }
    Ok(state)
}
fn regular(meta: &fs::Metadata) -> bool { meta.is_file() && !meta.file_type().is_symlink() && meta.file_attributes() & 0x400 == 0 }
fn bounded_read(path: &Path) -> Result<Vec<u8>> {
    CurrentUser::get()?.verify_descendant(path,false)?;
    let mut bytes = Vec::new();
    let file = OpenOptions::new().read(true).custom_flags(0x00200000).open(path).map_err(|_| STORE_ERROR)?;
    let meta = file.metadata().map_err(|_| STORE_ERROR)?;
    if !regular(&meta) || meta.len() == 0 || meta.len() > LIMIT as u64 { return Err(STORE_ERROR); }
    file.take(LIMIT as u64 + 1).read_to_end(&mut bytes).map_err(|_| STORE_ERROR)?;
    if bytes.len() != meta.len() as usize { return Err(STORE_ERROR); }
    Ok(bytes)
}
struct Store { root: PathBuf, _lock: File, state: State }
impl Store {
    fn open(root: &Path) -> Result<Self> {
        let user = CurrentUser::get()?;
        user.verify(root, true)?;
        let root = root.canonicalize().map_err(|_| STORE_ERROR)?;
        let lock_path = root.join(LOCK);
        match fs::symlink_metadata(&lock_path) {
            Ok(meta) if regular(&meta) => user.verify_descendant(&lock_path,false)?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            _ => return Err(STORE_ERROR),
        }
        let lock = OpenOptions::new().read(true).write(true).create(true).truncate(false)
            .custom_flags(0x00200000).open(&lock_path).map_err(|_| STORE_ERROR)?;
        if !regular(&lock.metadata().map_err(|_| STORE_ERROR)?) { return Err(STORE_ERROR); }
        user.verify_descendant(&lock_path,false)?;
        lock.try_lock().map_err(|_| STORE_ERROR)?;
        let target = root.join(NAME);
        let state = match fs::symlink_metadata(&target) {
            Ok(_) => decode(&bounded_read(&target)?)?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => State::default(),
            Err(_) => return Err(STORE_ERROR),
        };
        Ok(Self { root, _lock: lock, state })
    }
    fn commit(&mut self, next: State) -> Result<()> {
        if !next.valid() { return Err(STORE_ERROR); }
        let user = CurrentUser::get()?;
        user.verify(&self.root,true)?;
        let target = self.root.join(NAME);
        match fs::symlink_metadata(&target) {
            Ok(meta) if regular(&meta) => user.verify_descendant(&target,false)?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            _ => return Err(STORE_ERROR),
        }
        let mut plain = MAGIC.to_vec();
        plain.extend(serde_json::to_vec(&next).map_err(|_| STORE_ERROR)?);
        let cipher = crypt(&plain,true)?;
        let suffix: String = revision()?.iter().map(|b| format!("{b:02x}")).collect();
        let stage = self.root.join(format!(".tsugi-tracker-{suffix}.tmp"));
        let mut file = OpenOptions::new().write(true).create_new(true).open(&stage).map_err(|_| STORE_ERROR)?;
        let written = file.write_all(&cipher).and_then(|_| file.sync_all());
        drop(file);
        let result = (|| {
            written.map_err(|_| STORE_ERROR)?;
            let actual = bounded_read(&stage)?;
            if crypt(&actual,false)? != plain { return Err(STORE_ERROR); }
            decode(&actual)?;
            fs::rename(&stage,&target).map_err(|_| STORE_ERROR)
        })();
        if result.is_err() { let _ = fs::remove_file(&stage); }
        result?;
        self.state = next;
        Ok(())
    }
}
struct Flight {
    job: Job,
    gate: Gate,
    rx: mpsc::Receiver<Result<Outcome>>,
    thread: Option<thread::JoinHandle<()>>,
    result: Option<Result<Outcome>>,
}
impl Drop for Flight {
    fn drop(&mut self) {
        self.gate.cancel_before_write();
        if let Some(handle) = self.thread.take() { let _ = handle.join(); }
    }
}

/// Exclusive Reader worker owner. Native account/config actions and completion
/// run serially; provider I/O runs on a single bounded background flight.
/// Unreadable stores do not prevent ordinary reading and are never reset.
pub struct TrackerActor {
    // Drop the flight before releasing the exclusive state lock.
    flight: Option<Flight>,
    store: Store,
    next_at: Instant,
    storage_error: bool,
}
impl TrackerActor {
    pub fn open(root: &Path) -> Result<Self> {
        Ok(Self { flight: None, store: Store::open(root)?, next_at: Instant::now(), storage_error: false })
    }
    pub fn guard_change(&self) -> Result<()> {
        if self.flight.as_ref().is_some_and(|flight| !flight.gate.cancel_before_write()) { return Err(BUSY); }
        Ok(())
    }
    pub fn status(&self, manga_id: Option<i32>) -> Value {
        let state = &self.store.state;
        let accounts: Vec<_> = state.connections.iter().map(|c| json!({
            "id":provider_id(c.account.provider),"accountId":c.account.id,"enabled":c.enabled,
            "pending":state.jobs.iter().filter(|j|j.link.binding.account==c.account).count(),
            "blocked":state.jobs.iter().filter(|j|j.link.binding.account==c.account&&j.blocked).count(),
        })).collect();
        let links: Vec<_> = state.links.iter().filter(|l|manga_id==Some(l.manga_id)).map(|l| {
            let job = state.jobs.iter().find(|j|j.link==*l);
            json!({"id":provider_id(l.binding.provider()),"recordId":l.record_id,"remoteId":l.binding.remote_id,
                "accountId":l.binding.account_id(),"pendingChapter":job.map(|j|j.chapter),
                "blocked":job.is_some_and(|j|j.blocked),"error":job.and_then(|j|j.error.as_deref())})
        }).collect();
        json!({"accounts":accounts,"links":links,"storageError":self.storage_error,
            "busy":self.flight.is_some(),"pending":state.jobs.len()})
    }
    pub fn connect(&mut self, provider: Provider, token: String, approve: impl FnOnce(&str)->bool) -> Result<Value> {
        self.guard_change()?;
        let connection = Connection::verify(provider,token,revision()?)?;
        let previous=self.store.state.connections.iter().find(|c|c.account.provider==provider);
        let renewal=previous.is_some();
        if previous.is_some_and(|c|c.account.id!=connection.account.id) {
            return Err("This token belongs to a different account. Disconnect the previous account explicitly to change it.");
        }
        let message=if renewal{
            format!("Renew the {} access token for the same verified account?\n\nAccount ID: {}\n\nKeep existing automatic links, pending updates and enabled state. Authorization-blocked jobs will be eligible for verification and retry.",
                provider_name(provider),connection.account.id)
        }else{
            format!("Store a separate {} access token for verified automatic tracking?\n\nAccount ID: {}\n\nAutomatic updates remain off until you enable them and link individual manga.",
                provider_name(provider),connection.account.id)
        };
        if !approve(&message) { return Err("Automatic tracker connection cancelled."); }
        let mut next=self.store.state.clone();
        if renewal{next.renew(connection)?;}else{
            next.connections.push(SavedConnection{account:connection.account,token:connection.token,enabled:false});
        }
        self.store.commit(next)?;
        self.next_at=Instant::now();
        Ok(self.status(None))
    }
    pub fn enable(&mut self, provider: Provider, enabled: bool) -> Result<Value> {
        self.guard_change()?;
        let mut next = self.store.state.clone();
        next.connections.iter_mut().find(|c|c.account.provider==provider).ok_or("Connect this automatic tracker first.")?.enabled=enabled;
        self.store.commit(next)?;
        Ok(self.status(None))
    }
    pub fn disconnect(&mut self, provider: Provider) -> Result<Value> {
        self.guard_change()?;
        let mut next = self.store.state.clone();
        next.connections.retain(|c|c.account.provider!=provider);
        next.links.retain(|l|l.binding.provider()!=provider);
        next.jobs.retain(|j|j.link.binding.provider()!=provider);
        self.store.commit(next)?;
        Ok(self.status(None))
    }
    pub fn bind(&mut self, reader: &ReadRuntime, manga_id: i32, record_id: i32, provider: Provider, approve: impl FnOnce(&str)->bool) -> Result<Value> {
        self.guard_change()?;
        let connection = self.store.state.connection(provider)?.connection();
        let matched = reader.tracker_local_match(manga_id, record_id, provider_id(provider))?;
        let binding = connection.review_binding(matched.manga,matched.remote_id,revision()?)?;
        let description = format!("Link this exact local manga to an existing {} list entry for automatic chapter updates?\n\nLocal: {}\nTracker title: {}\nRemote manga ID: {}\nVerified account ID: {}\n\nOnly confirmed whole chapters will be sent.",
            provider_name(provider),matched.local_title,matched.remote_title,matched.remote_id,binding.account_id());
        if !approve(&description) { return Err("Automatic tracker binding cancelled."); }
        if reader.tracker_local_match(manga_id,record_id,provider_id(provider))? != matched { return Err("The tracker match changed. Review it again."); }
        let mut next = self.store.state.clone();
        if next.links.iter().any(|l|l.binding.provider()==provider && (l.manga_id==manga_id || l.binding.manga==matched.manga)) {
            return Err("Unlink the previous automatic binding first.");
        }
        if next.links.len()>=MAX_LINKS { return Err("Automatic tracker binding limit reached."); }
        next.links.push(Link { manga_id,record_id,binding });
        self.store.commit(next)?;
        Ok(self.status(Some(manga_id)))
    }
    pub fn unbind(&mut self, manga_id: i32, record_id: i32) -> Result<Value> {
        self.guard_change()?;
        let mut next=self.store.state.clone();
        next.links.retain(|l|!(l.manga_id==manga_id&&l.record_id==record_id));
        next.jobs.retain(|j|!(j.link.manga_id==manga_id&&j.link.record_id==record_id));
        self.store.commit(next)?;
        Ok(self.status(Some(manga_id)))
    }
    pub fn retry(&mut self, provider: Provider) -> Result<Value> {
        self.guard_change()?;
        let mut next=self.store.state.clone();
        if !next.connection(provider)?.enabled { return Err("Enable this automatic tracker before retrying."); }
        for job in next.jobs.iter_mut().filter(|j|j.link.binding.provider()==provider) {
            job.attempts=0; job.retry_at=0; job.blocked=false; job.error=None;
        }
        self.store.commit(next)?;
        self.next_at=Instant::now();
        Ok(self.status(None))
    }
    pub fn completed(&mut self, reader: &ReadRuntime, pages: &ChapterPages, index: usize) -> Result<()> {
        if !self.store.state.links.iter().any(|l|l.manga_id==pages.manga_id() &&
            self.store.state.connections.iter().any(|c|c.enabled&&c.account==l.binding.account)) { return Ok(()); }
        let Some(completed)=reader.tracker_completed_chapter(pages,index)? else { return Ok(()); };
        let mut next=self.store.state.clone();
        if next.enqueue(&completed)? { self.store.commit(next)?; }
        Ok(())
    }
    pub fn tick(&mut self, reader: &ReadRuntime) {
        if Instant::now()<self.next_at { return; }
        self.next_at=Instant::now()+Duration::from_secs(3);
        if let Some(flight)=&mut self.flight {
            if flight.result.is_none() {
                match flight.rx.try_recv() {
                    Ok(result)=>flight.result=Some(result),
                    Err(mpsc::TryRecvError::Empty)=>return,
                    Err(mpsc::TryRecvError::Disconnected)=>flight.result=Some(Err("tracker-network")),
                }
            }
            let Ok(now)=now_ms() else { return; };
            let mut next=self.store.state.clone();
            if next.finish(&flight.job,flight.result.unwrap(),now) && self.store.commit(next).is_err() {
                // Never resend a confirmed mutation because local commit failed.
                self.storage_error=true; return;
            }
            self.storage_error=false; self.flight=None; return;
        }
        let Ok(now)=now_ms() else { return; };
        let Some(job)=self.store.state.jobs.iter().find(|j|!j.blocked&&j.retry_at<=now&&
            self.store.state.connections.iter().any(|c|c.enabled&&c.account==j.link.binding.account)).cloned() else { return; };
        let valid=reader.tracker_local_match(job.link.manga_id,job.link.record_id,provider_id(job.link.binding.provider()))
            .is_ok_and(|m|m.manga==job.link.binding.manga&&m.remote_id==job.link.binding.remote_id)
            && reader.tracker_pending_chapter(job.link.manga_id,job.link.binding.manga,job.chapter_id,job.chapter).unwrap_or(false);
        if !valid {
            let mut next=self.store.state.clone();
            next.finish(&job,Err("tracker-local-changed"),now);
            self.storage_error=self.store.commit(next).is_err(); return;
        }
        let Ok(connection)=self.store.state.connection(job.link.binding.provider()) else { return; };
        let Ok((delivery,gate))=Delivery::new(connection.connection(),job.link.binding.clone(),job.chapter) else { return; };
        let (tx,rx)=mpsc::sync_channel(1);
        match thread::Builder::new().name("tsugi-reader-tracker".into()).spawn(move|| { let _=tx.send(delivery.run()); }) {
            Ok(handle)=>self.flight=Some(Flight { job,gate,rx,thread:Some(handle),result:None }),
            Err(_)=>{
                let mut next=self.store.state.clone(); next.finish(&job,Err("tracker-network"),now);
                self.storage_error=self.store.commit(next).is_err();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::read_runtime::TrackerCompletion;
    struct Temp(PathBuf);
    impl Temp {
        fn new()->Self {
            let suffix:String=revision().unwrap().iter().map(|b|format!("{b:02x}")).collect();
            let root=std::env::temp_dir().join(format!("tsugi-tracker-fixture-{suffix}"));
            CurrentUser::get().unwrap().create_root(&root).unwrap(); Self(root)
        }
    }
    impl Drop for Temp { fn drop(&mut self) { let _=fs::remove_dir_all(&self.0); } }
    fn state()->State {
        let account=Account{provider:Provider::Mal,id:7,revision:[1;16]};
        State{version:1,connections:vec![SavedConnection{account:account.clone(),token:"synthetic-only-tracker-token".into(),enabled:true}],
            links:vec![Link{manga_id:3,record_id:4,binding:Binding{account,manga:[2;32],remote_id:42,entry_id:None,revision:[3;16]}}],jobs:vec![]}
    }
    fn completion(chapter:u32)->TrackerCompletion { TrackerCompletion{manga_id:3,manga:[2;32],chapter_id:5,chapter} }
    #[test]
    fn coalesces_only_exact_enabled_binding_and_keeps_newer_pending_after_old_ack() {
        let mut s=state();
        assert!(s.enqueue(&completion(7)).unwrap());
        let old=s.jobs[0].clone();
        assert!(!s.enqueue(&completion(6)).unwrap());
        assert!(s.enqueue(&completion(9)).unwrap());
        assert!(s.finish(&old,Ok(Outcome::Verified),0));
        assert_eq!(s.jobs[0].chapter,9);
        let mut wrong=completion(10); wrong.manga=[9;32];
        assert!(!s.enqueue(&wrong).unwrap());
        s.connections[0].enabled=false;
        assert!(!s.enqueue(&completion(11)).unwrap());
        assert!(s.valid());
    }
    #[test]
    fn retry_and_auth_block_are_persistent_and_do_not_drop_new_completion() {
        let mut s=state(); s.enqueue(&completion(7)).unwrap(); let old=s.jobs[0].clone();
        assert!(s.finish(&old,Err("tracker-rate"),1000));
        assert!(s.jobs[0].retry_at>=121000&&!s.jobs[0].blocked);
        assert!(s.finish(&old,Err("tracker-auth"),1000));
        assert!(s.jobs[0].blocked);
        s.enqueue(&completion(8)).unwrap();
        assert!(s.jobs[0].blocked&&s.jobs[0].chapter==8);
        assert!(!s.finish(&old,Err("tracker-cancelled"),1000));
        assert!(s.valid());
        s.links.clear(); assert!(!s.valid());
    }
    #[test]
    fn same_account_renewal_preserves_queue_and_refuses_different_identity() {
        let mut s=state();s.enqueue(&completion(7)).unwrap();
        let old=s.jobs[0].clone();
        s.finish(&old,Err("tracker-auth"),0);
        let replacement=|id|Connection{account:Account{provider:Provider::Mal,id,revision:[4;16]},
            token:"synthetic-only-renewed-token".into()};
        assert!(s.renew(replacement(8)).is_err());
        assert!(s.jobs[0].blocked);
        assert_eq!(s.jobs[0].link.binding.account.id,7);
        s.renew(replacement(7)).unwrap();
        assert!(s.valid());
        assert_eq!(s.jobs[0].chapter,7);
        assert_eq!(s.jobs[0].link.binding.account.revision,[4;16]);
        assert!(!s.jobs[0].blocked);
        assert!(s.connections[0].enabled);
        assert!(!s.finish(&old,Ok(Outcome::Verified),0));
        assert_eq!(s.jobs.len(),1);
        assert!(s.renew(replacement(7)).is_err());
    }
    #[test]
    fn encrypted_roundtrip_exclusive_lock_and_corrupt_snapshot_preserved() {
        let root=Temp::new(); let mut store=Store::open(&root.0).unwrap();
        assert!(store.state.connections.is_empty()&&store.state.jobs.is_empty());
        let mut next=state(); next.enqueue(&completion(7)).unwrap(); store.commit(next).unwrap();
        let path=root.0.join(NAME); let original=fs::read(&path).unwrap();
        assert!(!original.windows(b"synthetic-only-tracker-token".len()).any(|w|w==b"synthetic-only-tracker-token"));
        assert!(Store::open(&root.0).is_err());
        let mut next=store.state.clone(); next.enqueue(&completion(9)).unwrap(); store.commit(next).unwrap();
        drop(store); let store=Store::open(&root.0).unwrap(); assert_eq!(store.state.jobs[0].chapter,9); drop(store);
        fs::write(&path,b"corrupt fixture").unwrap();
        assert!(Store::open(&root.0).is_err()); assert_eq!(fs::read(&path).unwrap(),b"corrupt fixture");
    }
    #[test]
    fn failed_snapshot_commit_does_not_replace_memory_or_ack_job() {
        let root=Temp::new(); let mut store=Store::open(&root.0).unwrap();
        let mut next=state(); next.enqueue(&completion(7)).unwrap(); store.commit(next).unwrap();
        let target=root.0.join(NAME); let original=fs::read(&target).unwrap();
        fs::remove_file(&target).unwrap(); fs::create_dir(&target).unwrap();
        let mut next=store.state.clone(); let old=next.jobs[0].clone(); next.finish(&old,Ok(Outcome::Verified),0);
        assert!(store.commit(next).is_err()); assert_eq!(store.state.jobs[0].chapter,7);
        fs::remove_dir(&target).unwrap(); fs::write(&target,original).unwrap();
        drop(store); let store=Store::open(&root.0).unwrap(); assert_eq!(store.state.jobs[0].chapter,7);
    }
}
