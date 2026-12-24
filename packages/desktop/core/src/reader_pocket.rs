//! TSUGI Reader's optional pinned, no-cloning Pocket pack. Nothing listens on
//! a socket; book text and output PCM travel only through the private child pipes.
use std::{
    fs::{self, File, OpenOptions},
    io::{Cursor, Read, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

const CONFIG: &[u8] = include_bytes!("reader_pocket/english-7m.yaml");
const PACK: &str = "pocket-en-7m-v4-0-1";
const ZIP: &str = "https://github.com/kyutai-labs/pocket-tts/releases/download/v4.0.1/pocket-tts-3.3.0-x86_64-pc-windows-msvc.zip";
const ZIP_HASH: &str = "98753041f2e65744b989776f87bccb93f1f574a08afe1890c5427ec94cd6309c";
const EXE_HASH: &str = "813cabfc2f8fc7a4e5310deda6025426b3164610dd9f3c3098a6078e5cc1895a";
const EXE_SIZE: u64 = 22_080_000;
const MODEL: &str = "https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/resolve/0fc18535ef60b43603130f82832a2b6dbbe6b04b/languages/english_7m_2026-10/";
const ASSETS: [(&str, &str, u64, &str); 4] = [
    (
        "model.safetensors",
        "model.safetensors",
        66_482_920,
        "aea704a2989277c1a700abc16fb1442cb6baa2fa9ad32251ef7a5f91e4eb7d58",
    ),
    (
        "tokenizer.model",
        "tokenizer.model",
        59_339,
        "d461765ae179566678c93091c5fa6f2984c31bbe990bf1aa62d92c64d91bc3f6",
    ),
    (
        "eve.safetensors",
        "embeddings/eve.safetensors",
        1_026_448,
        "9098d0039702bf2020e0cf425a56508d95fa874cda81b7a3eb01093c318d0d7b",
    ),
    (
        "michael.safetensors",
        "embeddings/michael.safetensors",
        1_190_288,
        "db16706731c51cb3cd4b31ddc7bfe1809e078c1f235659a77c6dfbf3c60da92d",
    ),
];
const EXTRA_DIR: &str = "extra-voices";
type ExtraAsset = (&'static str, u64, &'static str);
const EXTRA_ASSETS: [ExtraAsset; 6] = [
    (
        "jane.safetensors",
        1_223_056,
        "dd91d02e5362e902a5789c82abe6a0203a9e47aefb29c8497b1d19b7dd48a14e",
    ),
    (
        "mary.safetensors",
        993_680,
        "397cefb8c065e50b4c83ba3c9dbac3f52782c29e7ee5a0406190da9b3a6b42eb",
    ),
    (
        "george.safetensors",
        985_488,
        "f9b2c15b43e91233c6526a737d59dc0468e7c4cb8d292915f6fd2d98e0f94c1c",
    ),
    (
        "anna.safetensors",
        1_272_208,
        "7d76ede64b5a1bd0f72523f1c621e86019bb43fa92101a076ed90d6aa1a980ba",
    ),
    (
        "charles.safetensors",
        1_034_640,
        "0f2fc6dea26685dbbbf5593c74bbd14ba3f66a32cd1e70ab8c2a6d4aa4e9b697",
    ),
    (
        "paul.safetensors",
        1_141_136,
        "63e78e5e487381968349d5e74c612482ccce49785d403f9ea5799cef7a0fdf3d",
    ),
];
// These additional embeddings are published for this exact no-cloning model
// revision. Keep their directory separate so the original eight stay usable.
const EXPANDED_DIR: &str = "expanded-voices";
const EXPANDED_ASSETS: [ExtraAsset; 3] = [
    (
        "bill_boerst.safetensors",
        1_091_984,
        "a050de1080452e84698aaea1e989ac9edcff1d11b4b865530af924bda79dda97",
    ),
    (
        "javert.safetensors",
        1_026_448,
        "754595549bddb746c2156ce3ff769948233b80f0f484846c1a59bee399245193",
    ),
    (
        "marius.safetensors",
        1_042_832,
        "659cacbfcd15cb49a3ccdb0d32b5f9507e370671ff95f3c172e255906cd8af88",
    ),
];
const MAX_PCM: usize = 24_000 * 2 * 75;
const MAX_INPUT: usize = 1500;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Voice {
    Eve,
    Michael,
    Jane,
    Mary,
    George,
    Anna,
    Charles,
    Paul,
    BillBoerst,
    Javert,
    Marius,
}
impl Voice {
    fn path(&self) -> PathBuf {
        match self {
            Self::Eve => PathBuf::from("eve.safetensors"),
            Self::Michael => PathBuf::from("michael.safetensors"),
            _ => {
                let (directory, (name, ..)) = self.voice_asset().expect("registered voice");
                Path::new(directory).join(name)
            }
        }
    }

    fn voice_asset(&self) -> Option<(&'static str, ExtraAsset)> {
        Some(match self {
            Self::Eve | Self::Michael => return None,
            Self::Jane => (EXTRA_DIR, EXTRA_ASSETS[0]),
            Self::Mary => (EXTRA_DIR, EXTRA_ASSETS[1]),
            Self::George => (EXTRA_DIR, EXTRA_ASSETS[2]),
            Self::Anna => (EXTRA_DIR, EXTRA_ASSETS[3]),
            Self::Charles => (EXTRA_DIR, EXTRA_ASSETS[4]),
            Self::Paul => (EXTRA_DIR, EXTRA_ASSETS[5]),
            Self::BillBoerst => (EXPANDED_DIR, EXPANDED_ASSETS[0]),
            Self::Javert => (EXPANDED_DIR, EXPANDED_ASSETS[1]),
            Self::Marius => (EXPANDED_DIR, EXPANDED_ASSETS[2]),
        })
    }
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum Action {
    Status {},
    Install {},
    InstallExtra {},
    Remove {},
    Render { voice: Voice, text: String },
    Cancel { target: String },
}
impl std::fmt::Debug for Action {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::Status {} => "PocketStatus",
            Self::Install {} => "PocketInstall",
            Self::InstallExtra {} => "PocketInstallExtra",
            Self::Remove {} => "PocketRemove",
            Self::Render { .. } => "PocketRender",
            Self::Cancel { .. } => "PocketCancel",
        })
    }
}

fn compatible() -> bool {
    #[cfg(target_arch = "x86_64")]
    {
        macro_rules! has { ($($f:tt),+) => { $(std::arch::is_x86_feature_detected!($f))&&+ }; }
        // The release is -Ctarget-cpu=x86-64-v3. Rust's AVX checks include
        // enabled CPU save/restore registers and usable OS support.
        has!("cmpxchg16b", "sse3", "ssse3", "sse4.1", "sse4.2", "popcnt", "lzcnt",
            "xsave", "avx", "avx2", "bmi1", "bmi2", "f16c", "fma", "movbe")
            // x86-64-v2 also requires LAHF/SAHF in long mode (CPUID.80000001:ECX[0]).
            && { std::arch::x86_64::__cpuid(0x8000_0000).eax >= 0x8000_0001
                && std::arch::x86_64::__cpuid(0x8000_0001).ecx & 1 != 0 }
    }
    #[cfg(not(target_arch = "x86_64"))]
    {
        false
    }
}

fn regular_size(path: &Path) -> Option<u64> {
    let m = path.symlink_metadata().ok()?;
    m.is_file().then_some(m.len())
}
fn files_present(dir: &Path) -> bool {
    dir.symlink_metadata().is_ok_and(|m| m.is_dir())
        && regular_size(&dir.join("pocket-tts.exe")) == Some(EXE_SIZE)
        && regular_size(&dir.join("config.yaml")) == Some(CONFIG.len() as u64)
        && fs::read(dir.join("config.yaml")).is_ok_and(|v| v == CONFIG)
        && ASSETS
            .iter()
            .all(|(name, _, size, _)| regular_size(&dir.join(name)) == Some(*size))
}
fn voice_files_present(dir: &Path, group: &str, assets: &[ExtraAsset]) -> bool {
    let extra = dir.join(group);
    extra.symlink_metadata().is_ok_and(|m| m.is_dir())
        && assets.iter().all(|(name, bytes, _)| regular_size(&extra.join(name)) == Some(*bytes))
}
fn extras_present(dir: &Path) -> bool {
    voice_files_present(dir, EXTRA_DIR, &EXTRA_ASSETS)
}
fn checksum(input: &[u8], expected: &str) -> bool {
    format!("{:x}", Sha256::digest(input)) == expected
}
fn checked_file(path: &Path, size: u64, expected: &str) -> Result<(), &'static str> {
    if regular_size(path) != Some(size) {
        return Err("pack-invalid");
    }
    let mut sha = Sha256::new();
    let mut file = File::open(path).map_err(|_| "pack-invalid")?.take(size + 1);
    let len = std::io::copy(&mut file, &mut sha).map_err(|_| "pack-invalid")?;
    if len != size || format!("{:x}", sha.finalize()) != expected {
        return Err("pack-invalid");
    }
    Ok(())
}
type PackIdentity = Vec<(u64, std::time::SystemTime)>;

fn pack_identity(dir: &Path) -> Option<PackIdentity> {
    if !files_present(dir) {
        return None;
    }
    ["pocket-tts.exe", "config.yaml"]
        .into_iter()
        .chain(ASSETS.iter().map(|(name, ..)| *name))
        .map(|name| {
            let metadata = dir.join(name).symlink_metadata().ok()?;
            if !metadata.is_file() {
                return None;
            }
            Some((metadata.len(), metadata.modified().ok()?))
        })
        .collect()
}

fn check_pack(dir: &Path) -> Result<(), &'static str> {
    if !files_present(dir) {
        return Err("pack-invalid");
    }
    checked_file(&dir.join("pocket-tts.exe"), EXE_SIZE, EXE_HASH)?;
    for (name, _, size, digest) in ASSETS {
        checked_file(&dir.join(name), size, digest)?;
    }
    Ok(())
}

fn limited_read(
    mut input: impl Read,
    max: usize,
    cancel: &AtomicBool,
) -> Result<Vec<u8>, &'static str> {
    let mut output = Vec::new();
    let mut block = [0u8; 32_768];
    loop {
        if cancel.load(Ordering::Acquire) {
            return Err("cancelled");
        }
        let count = input.read(&mut block).map_err(|_| "unavailable")?;
        if count == 0 {
            break;
        }
        if count > max - output.len() {
            return Err("limit");
        }
        output.extend_from_slice(&block[..count]);
    }
    Ok(output)
}

fn download(
    agent: &ureq::Agent,
    url: &str,
    bytes: u64,
    digest: &str,
    cancel: &AtomicBool,
) -> Result<Vec<u8>, &'static str> {
    if cancel.load(Ordering::Acquire) {
        return Err("cancelled");
    }
    let response = agent.get(url).call().map_err(|_| "download-failed")?;
    let result = limited_read(response.into_body().into_reader(), bytes as usize, cancel)?;
    if result.len() as u64 != bytes || !checksum(&result, digest) {
        return Err("pack-invalid");
    }
    Ok(result)
}
fn write_new(path: &Path, contents: &[u8]) -> Result<(), &'static str> {
    let mut out = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path)
        .map_err(|_| "storage")?;
    out.write_all(contents)
        .and_then(|_| out.sync_all())
        .map_err(|_| "storage")
}
fn pack_agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .proxy(None)
        .https_only(true)
        .max_redirects(5)
        .timeout_global(Some(Duration::from_secs(90)))
        .timeout_recv_body(Some(Duration::from_secs(70)))
        .build()
        .into()
}

fn stage_pack(parent: &Path) -> Result<PathBuf, &'static str> {
    fs::create_dir_all(parent).map_err(|_| "storage")?;
    let mut nonce = [0u8; 8];
    getrandom::fill(&mut nonce).map_err(|_| "storage")?;
    let stage = parent.join(format!("pocket-stage-{:016x}", u64::from_ne_bytes(nonce)));
    fs::create_dir(&stage).map_err(|_| "storage")?;
    Ok(stage)
}

fn install_extras(dir: &Path, cancel: &AtomicBool) -> Result<(), &'static str> {
    check_pack(dir)?;
    install_voice_group(dir, EXTRA_DIR, &EXTRA_ASSETS, cancel)?;
    install_voice_group(dir, EXPANDED_DIR, &EXPANDED_ASSETS, cancel)
}

fn install_voice_group(
    dir: &Path,
    group: &str,
    assets: &[ExtraAsset],
    cancel: &AtomicBool,
) -> Result<(), &'static str> {
    let extra = dir.join(group);
    if voice_files_present(dir, group, assets)
        && assets.iter().all(|(name, bytes, digest)| {
            checked_file(&extra.join(name), *bytes, digest).is_ok()
        })
    {
        return Ok(());
    }
    // Never fetch or replace the model or the other installed voice group.
    let stage = stage_pack(dir)?;
    let result = (|| {
        let agent = pack_agent();
        for &(name, bytes, digest) in assets {
            let asset = download(
                &agent,
                &format!("{MODEL}embeddings/{name}"),
                bytes,
                digest,
                cancel,
            )?;
            write_new(&stage.join(name), &asset)?;
        }
        if cancel.load(Ordering::Acquire) {
            return Err("cancelled");
        }
        match extra.symlink_metadata() {
            Ok(meta) if meta.is_dir() => fs::remove_dir_all(&extra).map_err(|_| "storage")?,
            Ok(_) => return Err("storage"),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err("storage"),
        }
        fs::rename(&stage, extra).map_err(|_| "storage")?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(stage);
    }
    result
}

fn install(dir: &Path, cancel: &AtomicBool) -> Result<(), &'static str> {
    if check_pack(dir).is_ok() {
        return Ok(());
    }
    let stage = stage_pack(dir.parent().ok_or("storage")?)?;
    let result = (|| {
        let agent = pack_agent();
        let data = download(&agent, ZIP, 7_914_990, ZIP_HASH, cancel)?;
        let mut zip = zip::ZipArchive::new(Cursor::new(data)).map_err(|_| "pack-invalid")?;
        let root = "pocket-tts-3.3.0-x86_64-pc-windows-msvc";
        let exe = {
            let item = zip
                .by_name(&format!("{root}/pocket-tts.exe"))
                .map_err(|_| "pack-invalid")?;
            limited_read(item, EXE_SIZE as usize, cancel)?
        };
        if exe.len() as u64 != EXE_SIZE || !checksum(&exe, EXE_HASH) {
            return Err("pack-invalid");
        }
        write_new(&stage.join("pocket-tts.exe"), &exe)?;
        let notice = limited_read(
            zip.by_name(&format!("{root}/LICENSE"))
                .map_err(|_| "pack-invalid")?,
            4096,
            cancel,
        )?;
        if notice.is_empty() {
            return Err("pack-invalid");
        }
        write_new(&stage.join("LICENSE"), &notice)?;
        for (name, path, size, hash) in ASSETS {
            let asset = download(&agent, &format!("{MODEL}{path}"), size, hash, cancel)?;
            write_new(&stage.join(name), &asset)?;
        }
        write_new(&stage.join("config.yaml"), CONFIG)?;
        if cancel.load(Ordering::Acquire) {
            return Err("cancelled");
        }
        if dir.exists() {
            fs::remove_dir_all(dir).map_err(|_| "storage")?;
        }
        fs::rename(&stage, dir).map_err(|_| "storage")?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(stage);
    }
    result
}

fn wav_pcm(wav: &[u8]) -> Result<&[u8], &'static str> {
    if wav.len() <= 44
        || wav.len() > MAX_PCM + 44
        || !wav.len().is_multiple_of(2)
        || &wav[..4] != b"RIFF"
        || &wav[8..16] != b"WAVEfmt "
        || wav[16..20] != 16u32.to_le_bytes()
        || wav[20..22] != 1u16.to_le_bytes()
        || wav[22..24] != 1u16.to_le_bytes()
        || wav[24..28] != 24000u32.to_le_bytes()
        || wav[28..32] != 48000u32.to_le_bytes()
        || wav[32..34] != 2u16.to_le_bytes()
        || wav[34..36] != 16u16.to_le_bytes()
        || &wav[36..40] != b"data"
    {
        return Err("bad-audio");
    }
    // A non-seekable WAV uses placeholder lengths. Bound the observed stdout rather
    // than allocating based on either size field.
    Ok(&wav[44..])
}

fn render(
    dir: &Path,
    voice: Voice,
    text: &str,
    cancel: Arc<AtomicBool>,
) -> Result<Value, &'static str> {
    if text.trim().is_empty() || text.len() > MAX_INPUT || text.contains('\0') {
        return Err("invalid-text");
    }
    if cancel.load(Ordering::Acquire) {
        return Err("cancelled");
    }
    if let Some((group, (name, bytes, digest))) = voice.voice_asset() {
        if !dir
            .join(group)
            .symlink_metadata()
            .is_ok_and(|m| m.is_dir())
        {
            return Err("extra-voices-unavailable");
        }
        checked_file(&dir.join(group).join(name), bytes, digest)?;
    }
    let executable = dir
        .join("pocket-tts.exe")
        .canonicalize()
        .map_err(|_| "pack-invalid")?;
    let mut child = Command::new(executable)
        .args([
            "generate",
            "--quiet",
            "--text",
            "-",
            "--output-path",
            "-",
            "--config",
            "config.yaml",
            "--voice",
        ])
        .arg(voice.path())
        .current_dir(dir)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .env("HF_HUB_OFFLINE", "1")
        .env("HTTPS_PROXY", "http://127.0.0.1:1")
        .env("HTTP_PROXY", "http://127.0.0.1:1")
        .env("ALL_PROXY", "http://127.0.0.1:1")
        .env("RAYON_NUM_THREADS", "2")
        .spawn()
        .map_err(|_| "unavailable")?;
    let result = (|| {
        let mut stdin = child.stdin.take().ok_or("unavailable")?;
        let stdout = child.stdout.take().ok_or("unavailable")?;
        stdin
            .write_all(text.as_bytes())
            .map_err(|_| "unavailable")?;
        drop(stdin);
        let read_cancel = Arc::clone(&cancel);
        let output = thread::Builder::new()
            .name("reader-pocket-pcm".into())
            .spawn(move || limited_read(stdout, MAX_PCM + 44, &read_cancel))
            .map_err(|_| "unavailable")?;
        let expiry = Instant::now() + Duration::from_secs(35);
        let status = loop {
            if cancel.load(Ordering::Acquire) || Instant::now() >= expiry {
                let _ = child.kill();
                let _ = child.wait();
                let _ = output.join();
                return Err(if cancel.load(Ordering::Acquire) {
                    "cancelled"
                } else {
                    "timeout"
                });
            }
            if let Some(status) = child.try_wait().map_err(|_| "unavailable")? {
                break status;
            }
            thread::sleep(Duration::from_millis(12));
        };
        let wav = output.join().map_err(|_| "unavailable")??;
        if !status.success() {
            return Err("unavailable");
        }
        Ok(json!({ "pcm": STANDARD.encode(wav_pcm(&wav)?) }))
    })();
    if result.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}

#[derive(Clone)]
pub struct Desk {
    dir: PathBuf,
    work: Arc<Mutex<Option<(String, Arc<AtomicBool>)>>>,
    verified: Arc<Mutex<Option<PackIdentity>>>,
}
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 72 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

impl Desk {
    pub fn new(path: &Path) -> Self {
        Self {
            dir: path.join("reader-voices").join(PACK),
            work: Arc::new(Mutex::new(None)),
            verified: Arc::new(Mutex::new(None)),
        }
    }
    fn verify_for_render(&self) -> Result<(), &'static str> {
        let stamp = pack_identity(&self.dir).ok_or("pack-invalid")?;
        let mut verified = self.verified.lock().map_err(|_| "unavailable")?;
        if verified.as_ref() != Some(&stamp) {
            check_pack(&self.dir)?;
            if pack_identity(&self.dir).as_ref() != Some(&stamp) {
                return Err("pack-invalid");
            }
            *verified = Some(stamp);
        }
        Ok(())
    }
    pub fn cancel_all(&self) {
        if let Ok(guard) = self.work.lock()
            && let Some((_, token)) = guard.as_ref()
        {
            token.store(true, Ordering::Release);
        }
    }
    pub fn request(
        &self,
        id: &str,
        action: Action,
        reply: impl FnOnce(Result<Value, &'static str>) + Send + 'static,
    ) -> Result<(), &'static str> {
        if !valid_id(id) {
            return Err("invalid-request");
        }
        match action {
            Action::Status {} => {
                let supported = compatible();
                let installed = supported && files_present(&self.dir);
                reply(Ok(json!({
                    "supported": supported, "installed": installed,
                    "extra": installed && extras_present(&self.dir),
                    "expanded": installed && voice_files_present(&self.dir, EXPANDED_DIR, &EXPANDED_ASSETS),
                })));
                return Ok(());
            }
            Action::Cancel { target } => {
                if !valid_id(&target) {
                    return Err("invalid-request");
                }
                if let Some((active, cancel)) =
                    self.work.lock().map_err(|_| "unavailable")?.as_ref()
                    && active == &target
                {
                    cancel.store(true, Ordering::Release);
                }
                reply(Ok(json!({ "accepted": true })));
                return Ok(());
            }
            _ if !compatible() => return Err("unsupported-cpu"),
            _ => {}
        }
        let cancel = Arc::new(AtomicBool::new(false));
        {
            let mut work = self.work.lock().map_err(|_| "unavailable")?;
            // If Reader has already cancelled an earlier render, give the old
            // child a moment to exit before allowing the new request.
            if work.is_some() {
                return Err("busy");
            }
            *work = Some((id.into(), Arc::clone(&cancel)));
        }
        let service = self.clone();
        let started = thread::Builder::new()
            .name("reader-pocket".into())
            .spawn(move || {
                if !matches!(&action, Action::Render { .. })
                    && let Ok(mut verified) = service.verified.lock()
                {
                    *verified = None;
                }
                let result = match action {
                    Action::Install {} => {
                        install(&service.dir, &cancel).map(|_| json!({ "installed": true }))
                    }
                    Action::InstallExtra {} => {
                        install_extras(&service.dir, &cancel).map(|_| json!({ "extra": true, "expanded": true }))
                    }
                    Action::Remove {} => {
                        let result = fs::remove_dir_all(&service.dir);
                        if result.is_ok()
                            || result.is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound)
                        {
                            Ok(json!({ "installed": false }))
                        } else {
                            Err("storage")
                        }
                    }
                    Action::Render { voice, text } => service
                        .verify_for_render()
                        .and_then(|_| render(&service.dir, voice, &text, cancel)),
                    _ => Err("invalid-request"),
                };
                if let Ok(mut work) = service.work.lock() {
                    *work = None;
                }
                reply(result);
            });
        if started.is_err() {
            if let Ok(mut work) = self.work.lock() {
                *work = None;
            }
            return Err("unavailable");
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn typed_actions_do_not_accept_paths_or_urls() {
        for input in [
            json!({"kind":"install","url":"https://example.invalid"}),
            json!({"kind":"render","voice":"file","text":"book"}),
            json!({"kind":"render","voice":"eve","text":"book","output":"test.wav"}),
        ] {
            assert!(serde_json::from_value::<Action>(input).is_err());
        }
        assert!(!valid_id("../elsewhere"));
        assert!(!valid_id(&"a".repeat(73)));
        assert!(valid_id("pocket-0-1"));
    }
    #[test]
    fn never_log_passage_text() {
        let value = Action::Render {
            voice: Voice::Eve,
            text: "private-page".into(),
        };
        assert_eq!(format!("{value:?}"), "PocketRender");
    }
    #[test]
    fn accepts_the_expected_wav_only() {
        let mut w = [0u8; 48];
        w[..4].copy_from_slice(b"RIFF");
        w[8..16].copy_from_slice(b"WAVEfmt ");
        w[16..20].copy_from_slice(&16u32.to_le_bytes());
        w[20..22].copy_from_slice(&1u16.to_le_bytes());
        w[22..24].copy_from_slice(&1u16.to_le_bytes());
        w[24..28].copy_from_slice(&24000u32.to_le_bytes());
        w[28..32].copy_from_slice(&48000u32.to_le_bytes());
        w[32..34].copy_from_slice(&2u16.to_le_bytes());
        w[34..36].copy_from_slice(&16u16.to_le_bytes());
        w[36..40].copy_from_slice(b"data");
        assert_eq!(wav_pcm(&w).unwrap().len(), 4);
        assert!(wav_pcm(&w[..47]).is_err());
        w[22] = 2;
        assert!(wav_pcm(&w).is_err());
    }
    #[test]
    #[ignore = "downloads the pinned optional Windows assets; run only in the Pocket probe"]
    fn real_windows_pocket_pack_render_and_cancel() {
        assert!(compatible(), "The Windows probe needs an x86-64-v3 host");
        let mut nonce = [0u8; 8];
        getrandom::fill(&mut nonce).unwrap();
        let base = std::env::temp_dir().join(format!(
            "tsugi-pocket-test-{:016x}",
            u64::from_ne_bytes(nonce)
        ));
        struct Cleanup(PathBuf);
        impl Drop for Cleanup {
            fn drop(&mut self) {
                let _ = fs::remove_dir_all(&self.0);
            }
        }
        let _cleanup = Cleanup(base.clone());
        let desk = Desk::new(&base);
        let ask = |id: &str, action, wait: Duration| {
            let (send, receive) = std::sync::mpsc::channel();
            desk.request(id, action, move |result| {
                let _ = send.send(result);
            })
            .unwrap();
            receive.recv_timeout(wait).unwrap()
        };
        let result = ask("install", Action::Install {}, Duration::from_secs(420)).unwrap();
        assert_eq!(result["installed"], true);
        let result = ask("status", Action::Status {}, Duration::from_secs(1)).unwrap();
        assert_eq!(result["installed"], true);
        assert_eq!(result["extra"], false);
        assert!(matches!(
            ask(
                "no-extra",
                Action::Render {
                    voice: Voice::Jane,
                    text: "Mira opened the door.".into()
                },
                Duration::from_secs(5)
            ),
            Err("extra-voices-unavailable")
        ));
        let core_identity = pack_identity(&desk.dir).unwrap();
        let aborted = AtomicBool::new(true);
        assert_eq!(install_extras(&desk.dir, &aborted), Err("cancelled"));
        assert!(!extras_present(&desk.dir));
        assert_eq!(pack_identity(&desk.dir).unwrap(), core_identity);
        // A user upgrading from the first six optional voices can keep using
        // their chosen voice before downloading the new expansion.
        let running = AtomicBool::new(false);
        install_voice_group(&desk.dir, EXTRA_DIR, &EXTRA_ASSETS, &running).unwrap();
        let original = fs::metadata(desk.dir.join(EXTRA_DIR).join("george.safetensors")).unwrap().modified().unwrap();
        let legacy = ask("status-legacy", Action::Status {}, Duration::from_secs(1)).unwrap();
        assert_eq!(legacy["extra"], true);
        assert_eq!(legacy["expanded"], false);
        assert_eq!(install_extras(&desk.dir, &aborted), Err("cancelled"));
        assert!(extras_present(&desk.dir));
        let result = ask(
            "install-extra",
            Action::InstallExtra {},
            Duration::from_secs(840),
        )
        .unwrap();
        assert_eq!(result["extra"], true);
        let result = ask("status-extra", Action::Status {}, Duration::from_secs(1)).unwrap();
        assert_eq!(result["extra"], true);
        assert_eq!(result["expanded"], true);
        assert_eq!(fs::metadata(desk.dir.join(EXTRA_DIR).join("george.safetensors")).unwrap().modified().unwrap(), original);

        assert_eq!(
            pack_identity(&desk.dir).unwrap(),
            core_identity,
            "base pack was not rewritten"
        );
        for (voice, id) in [
            (Voice::Eve, "eve"),
            (Voice::Michael, "michael"),
            (Voice::Jane, "jane"),
            (Voice::Mary, "mary"),
            (Voice::George, "george"),
            (Voice::Anna, "anna"),
            (Voice::Charles, "charles"),
            (Voice::Paul, "paul"),
            (Voice::BillBoerst, "bill"),
            (Voice::Javert, "javert"),
            (Voice::Marius, "marius"),
        ] {
            let result = ask(id, Action::Render { voice, text: "Mira opened the door. Rain fell in the garden, and beyond it the city was just beginning to wake.".into() }, Duration::from_secs(36)).unwrap();
            let audio = STANDARD.decode(result["pcm"].as_str().unwrap()).unwrap();
            assert!(audio.len() > 2 * 24_000 * 2 && audio.len().is_multiple_of(2));
        }
        let (send, receive) = std::sync::mpsc::channel();
        desk.request(
            "cancel-target",
            Action::Render {
                voice: Voice::Eve,
                text: "Behind the door the wind had pushed a book onto the floor. ".repeat(20),
            },
            move |result| {
                let _ = send.send(result);
            },
        )
        .unwrap();
        thread::sleep(Duration::from_millis(650));
        let result = ask(
            "cancel",
            Action::Cancel {
                target: "cancel-target".into(),
            },
            Duration::from_secs(1),
        )
        .unwrap();
        assert_eq!(result["accepted"], true);
        assert!(matches!(
            receive.recv_timeout(Duration::from_secs(5)).unwrap(),
            Err("cancelled")
        ));
        let result = ask("remove", Action::Remove {}, Duration::from_secs(10)).unwrap();
        assert_eq!(result["installed"], false);
        assert!(!files_present(&desk.dir));
    }
}
