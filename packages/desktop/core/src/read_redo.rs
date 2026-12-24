//! Windows-native, on-demand Redo inventory transport.
//! The caller owns and verifies the packaged JVM assets and the app-data
//! parent. This module never accepts a renderer path, URL, command or class.
//! Job containment is lifetime protection, not an OS security sandbox.
use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::os::windows::{fs::{MetadataExt, OpenOptionsExt}, process::CommandExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{atomic::{AtomicBool, Ordering}, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use crate::read_engines::{redo_registry, RedoRegistry};
use crate::read_redo_library::SavedReader;
use crate::read_redo_session::{NativeSession, ReplyData, SessionOutcome, SessionRequest};
use crate::read_runtime::{ReadJob, private_storage::CurrentUser};

const NO_WINDOW: u32 = 0x08000000;
const REPARSE_POINT: u32 = 0x400;
const OUTPUT_LIMIT: usize = 8 * 1024 * 1024 + 1;
const JAR_LIMIT: usize = 128;
const CANCELLED: &str = "Redo inventory was cancelled.";
const TIMEOUT: &str = "Redo inventory timed out.";
const FAILED: &str = "Could not read the Redo JVM inventory.";
const INVALID_RUNTIME: &str = "The packaged Redo JVM runtime is incomplete or invalid.";
const OVERSIZE: &str = "Redo inventory exceeds the response limit.";

fn plain(path: &Path, directory: bool) -> Result<(), &'static str> {
    let metadata = fs::symlink_metadata(path).map_err(|_| INVALID_RUNTIME)?;
    if metadata.file_attributes() & REPARSE_POINT != 0
        || if directory { !metadata.is_dir() } else { !metadata.is_file() } {
        return Err(INVALID_RUNTIME);
    }
    Ok(())
}

#[cfg(test)]
fn inventory_classpath(runtime: &Path) -> Result<std::ffi::OsString, &'static str> {
    plain(runtime, true)?;
    let gate = runtime.join("tsugi-redo-gate.jar");
    plain(&gate, false)?;
    let jars = runtime.join("jars");
    plain(&jars, true)?;
    let mut dependencies = Vec::new();
    for entry in fs::read_dir(&jars).map_err(|_| INVALID_RUNTIME)? {
        let path = entry.map_err(|_| INVALID_RUNTIME)?.path();
        if path.extension().and_then(|s| s.to_str()) != Some("jar")
            || dependencies.len() >= JAR_LIMIT {
            return Err(INVALID_RUNTIME);
        }
        plain(&path, false)?;
        dependencies.push(path);
    }
    let probe = jars.join("tsugi-redo-inventory.jar");
    if !dependencies.contains(&probe) { return Err(INVALID_RUNTIME); }
    dependencies.sort();
    // The gate is always first. Avoid wildcard classpaths and shell parsing.
    std::env::join_paths(std::iter::once(gate).chain(dependencies))
        .map_err(|_| INVALID_RUNTIME)
}

struct Storage {
    temp: PathBuf,
    _lock: fs::File,
}

impl Storage {
    fn open(data: &Path) -> Result<Self, &'static str> {
        let user = CurrentUser::get()?;
        user.create_root(data)?;
        user.verify(data, true)?;
        let lock_path = data.join(".tsugi-redo.lock");
        let lock = match fs::OpenOptions::new().read(true).write(true).create_new(true).open(&lock_path) {
            Ok(lock) => lock,
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                user.verify(&lock_path, false)?;
                fs::OpenOptions::new().read(true).write(true).open(&lock_path)
                    .map_err(|_| "Could not open Redo storage lock.")?
            }
            Err(_) => return Err("Could not create Redo storage lock."),
        };
        user.verify(&lock_path, false)?;
        lock.try_lock().map_err(|_| "Redo storage is already in use.")?;
        let temp = data.join("runtime-temp");
        user.create_root(&temp)?;
        user.verify(&temp, true)?;
        Ok(Self { temp, _lock: lock })
    }
}

fn java_command(java: &Path, classpath: &std::ffi::OsStr, data: &Path, temp: &Path) -> Result<Command, &'static str> {
    plain(java, false)?;
    let mut command = Command::new(java);
    command
        .args(["-Xmx512m", "-Djava.awt.headless=true"])
        .arg(format!("-Djava.io.tmpdir={}", temp.display()))
        .arg(format!("-Duser.home={}", data.display()))
        .arg("-cp").arg(classpath)
        .current_dir(data)
        .env_remove("JAVA_TOOL_OPTIONS")
        .env_remove("JDK_JAVA_OPTIONS")
        .env_remove("_JAVA_OPTIONS")
        .env_remove("CLASSPATH")
        .creation_flags(NO_WINDOW);
    Ok(command)
}

fn inventory_command(java: &Path, classpath: &std::ffi::OsStr, data: &Path, temp: &Path) -> Result<Command, &'static str> {
    let mut command = java_command(java, classpath, data, temp)?;
    command.arg("org.tsugi.reader.redo.InventoryGate");
    Ok(command)
}

fn bounded_output(reader: impl Read) -> Result<Vec<u8>, &'static str> {
    let mut bytes = Vec::with_capacity(64 * 1024);
    reader.take((OUTPUT_LIMIT + 1) as u64).read_to_end(&mut bytes).map_err(|_| FAILED)?;
    if bytes.len() > OUTPUT_LIMIT { return Err(OVERSIZE); }
    Ok(bytes)
}

fn run_gated(command: &mut Command, stopped: &AtomicBool, timeout: Duration) -> Result<Vec<u8>, &'static str> {
    if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
    let deadline = Instant::now() + timeout;
    let job = ReadJob::new()?;
    let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_| "Could not start Redo JVM inventory.")?;
    let mut output_thread = None;
    let result = (|| {
        // Java may load the Tsugi-owned bootstrap but cannot reach upstream
        // code until we attach the Job Object and release the one-byte gate.
        job.attach(&child)?;
        let stdout = child.stdout.take().ok_or(FAILED)?;
        let (tx, rx) = mpsc::sync_channel(1);
        output_thread = Some(thread::Builder::new().name("redo-inventory-output".into()).spawn(move || {
            let _ = tx.send(bounded_output(stdout));
        }).map_err(|_| FAILED)?);
        if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
        let mut stdin = child.stdin.take().ok_or(FAILED)?;
        stdin.write_all(&[1]).map_err(|_| FAILED)?;
        drop(stdin); // EOF is part of the one-shot gate protocol.
        let mut output = None;
        let mut exited = false;
        loop {
            if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
            if Instant::now() >= deadline { return Err(TIMEOUT); }
            if output.is_none() {
                match rx.try_recv() {
                    Ok(bytes) => output = Some(bytes?),
                    Err(mpsc::TryRecvError::Empty) => (),
                    Err(mpsc::TryRecvError::Disconnected) => return Err(FAILED),
                }
            }
            if !exited {
                match child.try_wait().map_err(|_| FAILED)? {
                    Some(status) if status.success() => exited = true,
                    Some(_) => return Err(FAILED),
                    None => (),
                }
            }
            if exited {
                if let Some(bytes) = output.take() { return Ok(bytes); }
            }
            thread::sleep(Duration::from_millis(20));
        }
    })();
    // All paths, including failed job attachment, thread creation, invalid
    // output, timeout and cancellation, reap the child. Close the job before
    // joining stdout so a descendant cannot keep the pipe open.
    drop(child.stdin.take());
    drop(job);
    let _ = child.kill();
    child.wait().map_err(|_| FAILED)?;
    if let Some(reader) = output_thread {
        reader.join().map_err(|_| FAILED)?;
    }
    result
}

fn registry_with_classpath(java: &Path, classpath: &std::ffi::OsStr, data: &Path, stopped: &AtomicBool, timeout: Duration) -> Result<RedoRegistry, &'static str> {
    if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
    let java = std::path::absolute(java).map_err(|_| INVALID_RUNTIME)?;
    let data = std::path::absolute(data).map_err(|_| "Could not locate Redo storage.")?;
    plain(&java, false)?;
    let storage = Storage::open(&data)?;
    let mut command = inventory_command(&java, classpath, &data, &storage.temp)?;
    let bytes = run_gated(&mut command, stopped, timeout)?;
    redo_registry(&bytes)
}

// Raw fixture assets are only accepted by test builds. Production always
// launches from the embedded, byte-verified package manifest.
#[cfg(test)]
fn inventory_at(java: &Path, runtime: &Path, data: &Path, stopped: &AtomicBool, timeout: Duration) -> Result<Value, &'static str> {
    if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
    let runtime = std::path::absolute(runtime).map_err(|_| INVALID_RUNTIME)?;
    let classpath = inventory_classpath(&runtime)?;
    registry_with_classpath(java, &classpath, data, stopped, timeout)?.project()
}

#[cfg(test)]
fn inventory(java: &Path, runtime: &Path, data: &Path, stopped: &AtomicBool) -> Result<Value, &'static str> {
    inventory_at(java, runtime, data, stopped, Duration::from_secs(60))
}

// The list of reviewed JAR bytes is embedded by the candidate build, not
// read from a mutable sidecar or accepted from a renderer. Ordinary builds
// without the build-time manifest cannot activate the Redo inventory route.
const PACKAGE_MANIFEST: Option<&str> = option_env!("TSUGI_REDO_PACKAGE_MANIFEST");
const PACKAGE_REVISION: &str = "d036a84e907d3a01751ba5cfd1606d65b163d703";
const MAX_ASSET: u64 = 128 * 1024 * 1024;
const MAX_PACKAGE: u64 = 512 * 1024 * 1024;
const PACKAGE_UNAVAILABLE: &str = "Kotatsu Redo is not bundled with this build.";
const PACKAGE_INVALID: &str = "The bundled Redo files did not pass integrity verification.";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PackageManifest {
    revision: String,
    files: Vec<PackageFile>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PackageFile {
    path: String,
    bytes: u64,
    sha256: String,
}

fn package_asset_name(name: &str) -> bool {
    if name == "tsugi-redo-gate.jar" { return true; }
    let Some(file) = name.strip_prefix("jars/") else { return false; };
    file.len() <= 200 && file.ends_with(".jar") && !file.starts_with('.')
        && file.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'+'))
        && !file.contains("..")
}

#[derive(Debug)]
struct VerifiedAssets {
    classpath: std::ffi::OsString,
    _handles: Vec<fs::File>,
}

fn verified_assets(runtime: &Path, manifest: &str, stopped: &AtomicBool) -> Result<VerifiedAssets, &'static str> {
    if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
    if manifest.len() > 64 * 1024 { return Err(PACKAGE_INVALID); }
    let manifest: PackageManifest = serde_json::from_str(manifest).map_err(|_| PACKAGE_INVALID)?;
    if manifest.revision != PACKAGE_REVISION || !(2..=JAR_LIMIT + 1).contains(&manifest.files.len()) {
        return Err(PACKAGE_INVALID);
    }
    plain(runtime, true)?;
    plain(&runtime.join("jars"), true)?;
    let mut expected = std::collections::BTreeSet::new();
    let mut folded = std::collections::BTreeSet::new();
    let mut total = 0u64;
    let mut handles = Vec::with_capacity(manifest.files.len());
    for asset in manifest.files {
        if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
        if !package_asset_name(&asset.path) || !folded.insert(asset.path.to_ascii_lowercase())
            || !expected.insert(asset.path.clone()) || asset.bytes == 0 || asset.bytes > MAX_ASSET
            || asset.sha256.len() != 64 || !asset.sha256.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
            return Err(PACKAGE_INVALID);
        }
        total = total.checked_add(asset.bytes).filter(|n| *n <= MAX_PACKAGE).ok_or(PACKAGE_INVALID)?;
        let path = runtime.join(&asset.path);
        // Keep read-only handles denying write and deletion through JVM exit.
        // No reparse points, and no bytes from the mutable Reader data root.
        let mut file = fs::OpenOptions::new().read(true).share_mode(1)
            .custom_flags(0x00200000) // FILE_FLAG_OPEN_REPARSE_POINT
            .open(&path).map_err(|_| PACKAGE_INVALID)?;
        let info = file.metadata().map_err(|_| PACKAGE_INVALID)?;
        if !info.is_file() || info.file_attributes() & REPARSE_POINT != 0 || info.len() != asset.bytes {
            return Err(PACKAGE_INVALID);
        }
        let mut hash = Sha256::new();
        let mut remaining = asset.bytes;
        let mut buffer = [0u8; 64 * 1024];
        while remaining != 0 {
            if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
            let length = remaining.min(buffer.len() as u64) as usize;
            file.read_exact(&mut buffer[..length]).map_err(|_| PACKAGE_INVALID)?;
            hash.update(&buffer[..length]);
            remaining -= length as u64;
        }
        if format!("{:x}", hash.finalize()) != asset.sha256 { return Err(PACKAGE_INVALID); }
        handles.push(file);
    }
    let mut actual = std::collections::BTreeSet::new();
    actual.insert("tsugi-redo-gate.jar".to_owned());
    for entry in fs::read_dir(runtime.join("jars")).map_err(|_| PACKAGE_INVALID)? {
        let entry = entry.map_err(|_| PACKAGE_INVALID)?;
        if actual.len() > JAR_LIMIT { return Err(PACKAGE_INVALID); }
        let name = entry.file_name().into_string().map_err(|_| PACKAGE_INVALID)?;
        let relative = format!("jars/{name}");
        if !package_asset_name(&relative) || !actual.insert(relative) { return Err(PACKAGE_INVALID); }
    }
    if actual != expected || !expected.contains("jars/tsugi-redo-inventory.jar") {
        return Err(PACKAGE_INVALID);
    }
    // Never enumerate the directory again for launch. An unexpected JAR
    // created after validation must not enter the verified classpath.
    let classpath = std::env::join_paths(std::iter::once(runtime.join("tsugi-redo-gate.jar"))
        .chain(expected.iter().filter(|name| name.starts_with("jars/")).map(|name| runtime.join(name))))
        .map_err(|_| PACKAGE_INVALID)?;
    Ok(VerifiedAssets { classpath, _handles: handles })
}

fn registry_verified(java: &Path, runtime: &Path, data: &Path, manifest: &str, stopped: &AtomicBool) -> Result<RedoRegistry, &'static str> {
    let runtime = std::path::absolute(runtime).map_err(|_| PACKAGE_INVALID)?;
    let verified = verified_assets(&runtime, manifest, stopped)?;
    registry_with_classpath(java, &verified.classpath, data, stopped, Duration::from_secs(60))
}

/// Compile-time support, not runtime readiness. The app checks the actual
/// package and pinned shared JRE on every explicit inventory request.
pub fn inventory_configured() -> bool { PACKAGE_MANIFEST.is_some() }

/// Production entry point. The executable's own bundled directory is the
/// only source of parser JARs. The caller supplies native-owned read-tools
/// and a sibling app-data directory, never a renderer-controlled location.
pub fn packaged_registry(read_tools: &Path, redo_data: &Path, stopped: &AtomicBool) -> Result<RedoRegistry, &'static str> {
    let manifest = PACKAGE_MANIFEST.ok_or(PACKAGE_UNAVAILABLE)?;
    let exe = std::env::current_exe().map_err(|_| PACKAGE_INVALID)?;
    let runtime = exe.parent().ok_or(PACKAGE_INVALID)?.join("reader-redo");
    let java = read_tools.join("jre/bin/java.exe");
    if !java.is_file() { return Err("Prepare the shared Reader Java runtime first."); }
    // Java is the existing pinned, native-prepared Reader distribution;
    // the embedded manifest authenticates the separate Redo parser assets.
    registry_verified(&java, &runtime, redo_data, manifest, stopped)
}

// The session owner outlives every request, and field drop order terminates
// the JVM before releasing its locked package assets or private storage.
pub struct PackagedSession {
    reader: SavedReader,
    _assets: VerifiedAssets,
    _storage: Storage,
}

impl PackagedSession {
    pub fn reader(&mut self) -> &mut SavedReader { &mut self.reader }
}

/// Separate compile-time gate for packages containing the persistent launcher.
/// Inventory-only packages keep their original capabilities.
pub fn session_configured() -> bool {
    inventory_configured() && option_env!("TSUGI_REDO_SESSION_PACKAGE") == Some("1")
}

fn session_storage_path(root: &Path, source: &str) -> PathBuf {
    root.join("session").join(format!("{:x}", Sha256::digest(source.as_bytes())))
}

fn session_verified(java: &Path, runtime: &Path, redo_data: &Path, manifest: &str,
    source: &str, stopped: &AtomicBool) -> Result<PackagedSession, &'static str> {
    if !crate::read_engines::valid_redo_source_id(source) { return Err("Invalid Redo source identity."); }
    if stopped.load(Ordering::Acquire) { return Err(CANCELLED); }
    let runtime = std::path::absolute(runtime).map_err(|_| PACKAGE_INVALID)?;
    let java = std::path::absolute(java).map_err(|_| INVALID_RUNTIME)?;
    let root = std::path::absolute(redo_data).map_err(|_| "Could not locate Redo storage.")?;
    let assets = verified_assets(&runtime, manifest, stopped)?;
    let user = CurrentUser::get()?;
    user.create_root(&root)?;
    user.verify(&root, true)?;
    // Inventory remains independently available during a reading session.
    let data = session_storage_path(&root, source);
    user.create_root(&root.join("session"))?;
    user.verify(&root.join("session"), true)?;
    let storage = Storage::open(&data)?;
    let mut command = java_command(&java, &assets.classpath, &data, &storage.temp)?;
    command.arg("org.tsugi.reader.redo.SessionGate").arg(source);
    let mut session = NativeSession::start(&mut command, source, stopped)?;
    // Do not publish a process until the pinned parser host acknowledges
    // its actual source identity using the bounded, versioned protocol.
    if !matches!(session.request(SessionRequest::Ready, stopped)?,
        SessionOutcome::Data { data: ReplyData::Ready { source: actual }, .. } if actual == source) {
        return Err("Redo session startup was rejected.");
    }
    Ok(PackagedSession { reader: SavedReader::new(session), _assets: assets, _storage: storage })
}

/// Native-only entry point. No renderer path, command, classpath or
/// network destination can affect the executable or the package manifest.
pub fn packaged_session(read_tools: &Path, redo_data: &Path, registry: &RedoRegistry, source: &str,
    stopped: &AtomicBool) -> Result<PackagedSession, &'static str> {
    if !session_configured() { return Err(PACKAGE_UNAVAILABLE); }
    if !registry.supports(source) { return Err("This Kotatsu source is not supported by the bundled Reader."); }
    let manifest = PACKAGE_MANIFEST.ok_or(PACKAGE_UNAVAILABLE)?;
    let exe = std::env::current_exe().map_err(|_| PACKAGE_INVALID)?;
    let runtime = exe.parent().ok_or(PACKAGE_INVALID)?.join("reader-redo");
    let java = read_tools.join("jre/bin/java.exe");
    if !java.is_file() { return Err("Prepare the shared Reader Java runtime first."); }
    session_verified(&java, &runtime, redo_data, manifest, source, stopped)
}

#[cfg(test)]
fn inventory_verified(java: &Path, runtime: &Path, data: &Path, manifest: &str, stopped: &AtomicBool)
    -> Result<Value, &'static str> {
    registry_verified(java, runtime, data, manifest, stopped)?.project()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    struct TestData(PathBuf);
    impl TestData {
        fn new() -> Self {
            let mut entropy = [0u8; 16];
            getrandom::fill(&mut entropy).unwrap();
            let id = entropy.iter().map(|b| format!("{b:02x}")).collect::<String>();
            let path = std::env::temp_dir().join(format!("tsugi-redo-test-{id}"));
            let user = CurrentUser::get().unwrap();
            assert!(user.create_root(&path).unwrap());
            Self(path)
        }
    }
    impl Drop for TestData {
        fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); }
    }

    fn asset(name: &str) -> PathBuf {
        PathBuf::from(std::env::var_os(name).expect("staged Redo QA assets"))
    }

    #[test]
    fn bounded_output_and_pre_cancel() {
        let full = vec![b'x'; OUTPUT_LIMIT];
        assert_eq!(bounded_output(Cursor::new(&full)).unwrap().len(), OUTPUT_LIMIT);
        assert_eq!(bounded_output(Cursor::new(vec![b'x'; OUTPUT_LIMIT + 1])).unwrap_err(), OVERSIZE);
        let stopped = AtomicBool::new(true);
        assert_eq!(inventory(Path::new("not-java"), Path::new("not-runtime"), Path::new("not-data"), &stopped).unwrap_err(), CANCELLED);
    }

    #[test]
    #[ignore = "requires staged original Java transport fixture"]
    fn java_gate_and_transport_failure_recovery() {
        let java = asset("TSUGI_REDO_TEST_JAVA");
        let runtime = asset("TSUGI_REDO_FIXTURE_RUNTIME");
        let data = TestData::new();
        let mode = data.0.join("fixture-mode");
        let stopped = AtomicBool::new(false);
        let invoke = || inventory(&java, &runtime, &data.0, &stopped);
        fs::write(&mode, "ok").unwrap();
        {
            let storage = Storage::open(&data.0).unwrap();
            let classpath = inventory_classpath(&runtime).unwrap();
            let denied = inventory_command(&java, &classpath, &data.0, &storage.temp).unwrap()
                .stdin(Stdio::null()).output().unwrap();
            assert_eq!(denied.status.code(), Some(2));
            assert!(denied.stdout.is_empty());
            assert!(Storage::open(&data.0).is_err(), "storage lock must be exclusive");
        }
        let value = invoke().unwrap();
        assert_eq!(value["nodes"][0]["lang"], "pt-BR");
        assert!(value["nodes"][0]["supportsLatest"].is_null());
        for (case, expected) in [
            ("malformed", "Invalid Reader engine source inventory."),
            ("exit", FAILED),
            ("oversize", OVERSIZE),
        ] {
            fs::write(&mode, case).unwrap();
            assert_eq!(invoke().unwrap_err(), expected, "fixture case {case}");
        }

        fs::write(&mode, "sleep").unwrap();
        assert_eq!(inventory_at(&java, &runtime, &data.0, &stopped, Duration::from_secs(3)).unwrap_err(), TIMEOUT);
        let started = data.0.join("fixture-started");
        if started.exists() { fs::remove_file(&started).unwrap(); }
        thread::scope(|scope| {
            scope.spawn(|| {
                let deadline = Instant::now() + Duration::from_secs(15);
                while !started.is_file() && Instant::now() < deadline {
                    thread::sleep(Duration::from_millis(20));
                }
                stopped.store(true, Ordering::Release);
            });
            assert_eq!(invoke().unwrap_err(), CANCELLED);
        });
        assert!(started.is_file(), "fixture must have entered its JVM before cancellation");
        assert!(!data.0.join("fixture-orphaned").exists());
        stopped.store(false, Ordering::Release);
        fs::write(&mode, "ok").unwrap();
        assert_eq!(invoke().unwrap(), value, "relaunch after failure/cancellation");
    }

    #[test]
    fn embedded_manifest_asset_integrity_rejects_changes() {
        let data = TestData::new();
        let runtime = &data.0;
        fs::create_dir(runtime.join("jars")).unwrap();
        let gate = runtime.join("tsugi-redo-gate.jar");
        let probe = runtime.join("jars/tsugi-redo-inventory.jar");
        fs::write(&gate, b"gate fixture").unwrap();
        fs::write(&probe, b"probe fixture").unwrap();
        let file = |path: &str, bytes: &[u8]| serde_json::json!({
            "path":path,"bytes":bytes.len(),"sha256":format!("{:x}", Sha256::digest(bytes))
        });
        let value = serde_json::json!({"revision":PACKAGE_REVISION,"files":[
            file("tsugi-redo-gate.jar",b"gate fixture"),file("jars/tsugi-redo-inventory.jar",b"probe fixture")
        ]});
        let manifest = value.to_string();
        let stop = AtomicBool::new(false);
        {
            let verified = verified_assets(runtime, &manifest, &stop).unwrap();
            assert_eq!(verified._handles.len(), 2);
            assert!(fs::write(&probe, b"new contents!").is_err(), "verified JAR must be held against writes");
            let extra = runtime.join("jars/late.jar");
            fs::write(&extra, b"late injection").unwrap();
            let classpath = std::env::split_paths(&verified.classpath).collect::<Vec<_>>();
            assert_eq!(classpath, vec![gate.clone(), probe.clone()]);
            assert!(!classpath.contains(&extra));
            fs::remove_file(extra).unwrap();
        }
        fs::write(&probe, b"new contents!").unwrap();
        assert!(verified_assets(runtime, &manifest, &stop).is_err());
        fs::write(&probe, b"probe fixture").unwrap();
        fs::write(runtime.join("jars/extra.jar"), b"unreviewed").unwrap();
        assert!(verified_assets(runtime, &manifest, &stop).is_err());
        fs::remove_file(runtime.join("jars/extra.jar")).unwrap();
        fs::remove_file(&probe).unwrap();
        assert!(verified_assets(runtime, &manifest, &stop).is_err());
        fs::write(&probe, b"probe fixture").unwrap();
        let mut bad = value.clone();
        bad["files"][1]["path"] = serde_json::json!("jars/../outside.jar");
        assert!(verified_assets(runtime, &bad.to_string(), &stop).is_err());
        bad = value.clone();
        bad["files"][1]["path"] = serde_json::json!("TSUGI-REDO-GATE.JAR");
        assert!(verified_assets(runtime, &bad.to_string(), &stop).is_err());
        bad = value.clone();
        bad["revision"] = serde_json::json!("unreviewed");
        assert!(verified_assets(runtime, &bad.to_string(), &stop).is_err());
        assert_eq!(verified_assets(runtime, &manifest, &AtomicBool::new(true)).unwrap_err(), CANCELLED);
        assert!(verified_assets(runtime, &manifest, &stop).is_ok());
    }

    #[test]
    #[ignore = "requires the actual staged production Redo package; no source-site requests"]
    fn packaged_session_owns_assets_and_storage_until_exit() {
        let java = asset("TSUGI_REDO_SESSION_QA_JAVA");
        let runtime = asset("TSUGI_REDO_SESSION_QA_RUNTIME");
        let data = TestData::new();
        let stopped = AtomicBool::new(false);
        let manifest = PACKAGE_MANIFEST.expect("CI must embed the reviewed runtime manifest");
        assert!(session_verified(&java, &runtime, &data.0, manifest, "OTHER_SOURCE", &stopped).is_err());
        assert!(session_verified(&java, &runtime, &data.0, "{}", "MANGADEX", &stopped).is_err());
        assert!(session_verified(&java, &runtime, &data.0, manifest, "MANGADEX", &AtomicBool::new(true)).is_err());

        let mut session = session_verified(&java, &runtime, &data.0, manifest, "MANGADEX", &stopped).unwrap();
        let gate = runtime.join("tsugi-redo-gate.jar");
        assert!(fs::OpenOptions::new().write(true).open(&gate).is_err());
        assert!(Storage::open(&session_storage_path(&data.0, "MANGADEX")).is_err());
        // A separate inventory operation is allowed without invalidating
        // the live source's process or reading state.
        let inventory = inventory_verified(&java, &runtime, &data.0, manifest, &stopped).unwrap();
        assert_eq!(inventory["engine"], "kotatsu-redo");
        // No catalogue has been opened; this logical error must not kill the host.
        assert!(session.reader().catalogue(SessionRequest::Next, &stopped).is_err());
        session.reader().shutdown(&stopped).unwrap();
        drop(session);
        assert!(fs::OpenOptions::new().write(true).open(&gate).is_ok());
        assert!(Storage::open(&session_storage_path(&data.0, "MANGADEX")).is_ok());
        let mut restarted = session_verified(&java, &runtime, &data.0, manifest, "MANGADEX", &stopped).unwrap();
        restarted.reader().shutdown(&stopped).unwrap();
    }

    #[test]
    #[ignore = "requires the pinned, staged Redo JVM runtime"]
    fn packaged_redo_inventory_uses_native_transport() {
        let java = asset("TSUGI_REDO_TEST_JAVA");
        let runtime = asset("TSUGI_REDO_NATIVE_RUNTIME");
        let data = TestData::new();
        let stopped = AtomicBool::new(false);
        let manifest = PACKAGE_MANIFEST.expect("CI must embed the reviewed runtime manifest");
        assert!(inventory_configured());
        let value = inventory_verified(&java, &runtime, &data.0, manifest, &stopped).unwrap();
        assert_eq!(value["engine"], "kotatsu-redo");
        assert_eq!(value["complete"], true);
        let rows = value["nodes"].as_array().unwrap();
        assert!(rows.len() > 1000);
        assert_eq!(value["totalCount"].as_u64().unwrap() as usize, rows.len());
        let languages = rows.iter().filter_map(|row| row["lang"].as_str()).collect::<std::collections::BTreeSet<_>>();
        assert!(languages.len() > 1);
        assert_eq!(inventory_verified(&java, &runtime, &data.0, manifest, &stopped).unwrap(), value);
        println!("Native transport verified {} Redo identities across {} declared language codes.", rows.len(), languages.len());
    }
}
