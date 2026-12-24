//! Installer-only transfer. URLs and trust decisions stay in the native shell.
use crate::release_check::{hex, tag as stable_tag};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};
use ureq::{Body, http::Response};
use url::Url;

const INSTALLER: &str = "Tsugi-Kai-windows-x64-setup.exe";
const CHECKSUM: &str = "SHA256SUMS.txt";
const MAX_INSTALLER: u64 = 2 * 1024 * 1024 * 1024;
const MAX_CHECKSUM: u64 = 16 * 1024;
const MAX_ATTEMPTS: usize = 3;
const STORAGE: &str = "update-storage";
const VERIFY: &str = "update-integrity";
const TRANSFER: &str = "update-network";
const RATE_LIMIT: &str = "update-rate-limit";
type Result<T> = std::result::Result<T, &'static str>;

pub struct Progress {
    pub phase: &'static str,
    pub bytes_downloaded: u64,
    pub total_bytes: u64,
    pub speed: u64,
}

#[derive(Debug)]
pub struct VerifiedInstaller {
    path: PathBuf,
    size: u64,
    digest: String,
}

impl VerifiedInstaller {
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Keep the returned handle until installer launch, so Windows will not let
    /// another process replace or write the verified file in that interval.
    pub fn open_verified(&self) -> Result<File> {
        match verified_file(&self.path, self.size, &self.digest) {
            Err(VERIFY) => { discard(&self.path)?; Err(VERIFY) }
            outcome => outcome,
        }
    }

    pub fn reverify(&self) -> Result<()> {
        self.open_verified().map(drop)
    }
}

struct Package<'a> {
    tag: &'a str,
    digest: &'a str,
    size: u64,
}

impl<'a> Package<'a> {
    fn from_release(release: &'a Value) -> Result<Self> {
        let rejected = "update-not-ready";
        if release["status"] != "newer-release" || release["packageName"] != INSTALLER
            || release["canDownload"] != true
        {
            return Err(rejected);
        }
        let tag = release["latestTag"].as_str().filter(|tag| stable_tag(tag)).ok_or(rejected)?;
        let digest = release["sha256"].as_str().filter(|digest| hex(digest, 64)).ok_or(rejected)?;
        let size = release["packageBytes"].as_u64().filter(|n| (1..=MAX_INSTALLER).contains(n)).ok_or(rejected)?;
        Ok(Self { tag, digest, size })
    }
}

/// Admission uses the native release check result, never a renderer-supplied URL,
/// path, digest, or release selection. `cache_root` is TSUGI's own user data root.
pub fn download(
    release: &Value,
    cache_root: &Path,
    progress: impl FnMut(Progress),
) -> Result<VerifiedInstaller> {
    let package = Package::from_release(release)?;
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .https_only(true)
        .max_redirects(0)
        .http_status_as_error(false)
        .timeout_connect(Some(Duration::from_secs(8)))
        .timeout_recv_response(Some(Duration::from_secs(15)))
        .timeout_recv_body(Some(Duration::from_secs(600)))
        .build().into();
    download_with(&package, cache_root, progress, |name, range| {
        asset(&agent, package.tag, name, range)
    })
}

fn strong_etag(value: &str) -> bool {
    (2..=512).contains(&value.len()) && value.starts_with('"') && value.ends_with('"')
        && value.as_bytes()[1..value.len() - 1].iter().all(|&b| b == 0x21 || (0x23..=0x7e).contains(&b))
}

fn checksum(text: &str, digest: &str) -> Result<()> {
    let mut matches = text.lines().filter_map(|line| {
        let mut fields = line.split_ascii_whitespace();
        let hash = fields.next()?;
        let name = fields.next()?;
        let name = name.strip_prefix('*').unwrap_or(name);
        (name == INSTALLER).then_some((hash, fields.next().is_none()))
    });
    let matches_digest = matches.next().is_some_and(|(hash, exact)| exact && hex(hash, 64) && hash == digest);
    if !matches_digest || matches.next().is_some() {
        return Err(VERIFY);
    }
    Ok(())
}

type Asset = (Response<Body>, String);
struct Range<'a> { from: u64, etag: &'a str }

fn cdn_url(url: &Url) -> bool {
    url.scheme() == "https"
        && matches!(url.host_str(), Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com"))
        && url.port_or_known_default() == Some(443)
        && url.username().is_empty() && url.password().is_none() && url.fragment().is_none()
        && url.as_str().len() <= 16_384
}

fn asset(agent: &ureq::Agent, tag: &str, name: &str, range: Option<Range<'_>>) -> Result<Asset> {
    let mut address = Url::parse(&format!("https://github.com/G1NYU/TSUGI-KAI/releases/download/{tag}/{name}"))
        .map_err(|_| VERIFY)?;
    for _ in 0..=3 {
        let mut request = agent.get(address.as_str())
            .header("User-Agent", "TSUGI Windows updater")
            .header("Accept-Encoding", "identity");
        if let Some(range) = &range {
            request = request.header("Range", format!("bytes={}-", range.from)).header("If-Range", range.etag);
        }
        let response = match request.call() {
            Ok(response) => response,
            Err(_) => return Err(TRANSFER),
        };
        if !matches!(response.status().as_u16(), 301 | 302 | 303 | 307 | 308) {
            address.set_query(None); // Signed GitHub URLs are never stored.
            return Ok((response, address.into()));
        }
        address = header(&response, "location").and_then(|location| address.join(location).ok())
            .filter(cdn_url).ok_or(VERIFY)?;
    }
    Err(TRANSFER)
}

fn header<'a>(response: &'a Response<Body>, name: &str) -> Option<&'a str> {
    response.headers().get(name)?.to_str().ok()
}

fn response_length(response: &Response<Body>) -> Option<u64> {
    // ureq strips Content-Length when it transparently decompresses a response.
    // GitHub assets have a known length; reject unbounded or decoded bodies.
    if header(response, "content-encoding").is_some_and(|value| !value.eq_ignore_ascii_case("identity")) {
        return None;
    }
    header(response, "content-length")?.parse().ok()
}

#[derive(serde::Serialize, serde::Deserialize)]
struct Checkpoint {
    representation: String,
    etag: String,
}

fn resume_contract(
    response: &Response<Body>, representation: &str, saved: &Checkpoint, offset: u64, size: u64,
) -> bool {
    offset > 0 && offset < size && response.status() == 206
        && representation == saved.representation
        && header(response, "etag") == Some(saved.etag.as_str())
        && header(response, "content-range") == Some(format!("bytes {offset}-{}/{}", size - 1, size).as_str())
        && response_length(response) == Some(size - offset)
}

fn ordinary(meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() { return false; }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Reparse points include Windows junctions, which are not always symlinks.
        if meta.file_attributes() & 0x400 != 0 { return false; }
    }
    true
}

fn check_file(file: &File) -> Result<fs::Metadata> {
    let meta = file.metadata().map_err(|_| STORAGE)?;
    if !ordinary(&meta) || !meta.is_file() { return Err(STORAGE); }
    #[cfg(windows)]
    {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Storage::FileSystem::{BY_HANDLE_FILE_INFORMATION, GetFileInformationByHandle};
        let mut info = BY_HANDLE_FILE_INFORMATION::default();
        if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 || info.nNumberOfLinks != 1 {
            return Err(STORAGE);
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if meta.nlink() != 1 { return Err(STORAGE); }
    }
    Ok(meta)
}

fn no_follow(options: &mut OpenOptions) {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(0x00200000).share_mode(1); // OPEN_REPARSE_POINT, FILE_SHARE_READ
    }
    #[cfg(not(windows))]
    let _ = options;
}

fn verify_shape(path: &Path) -> Result<Option<fs::Metadata>> {
    match fs::symlink_metadata(path) {
        Ok(meta) if ordinary(&meta) && meta.is_file() => Ok(Some(meta)),
        Ok(_) => Err(STORAGE),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err(STORAGE),
    }
}

fn directory(path: &Path) -> Result<()> {
    match fs::create_dir(path) {
        Ok(()) => (),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => (),
        Err(_) => return Err(STORAGE),
    }
    if !fs::symlink_metadata(path).is_ok_and(|meta| ordinary(&meta) && meta.is_dir()) {
        return Err(STORAGE);
    }
    Ok(())
}

#[cfg(windows)]
fn lock_stage(path: &Path) -> Result<File> {
    use std::os::windows::fs::OpenOptionsExt;
    verify_shape(path)?;
    let file = OpenOptions::new().write(true).create(true).truncate(false)
        .custom_flags(0x00200000).share_mode(0).open(path)
        .map_err(|error| if error.raw_os_error() == Some(32) { "update-busy" } else { STORAGE })?;
    check_file(&file)?;
    Ok(file)
}

fn read_file(path: &Path) -> Result<File> {
    verify_shape(path)?.ok_or(STORAGE)?;
    let mut options = OpenOptions::new();
    no_follow(&mut options);
    let file = options.read(true).open(path).map_err(|_| STORAGE)?;
    check_file(&file)?;
    Ok(file)
}

fn verified_file(path: &Path, size: u64, digest: &str) -> Result<File> {
    let mut file = read_file(path)?;
    if file.metadata().map_err(|_| STORAGE)?.len() != size { return Err(VERIFY); }
    let mut hash = Sha256::new();
    if io::copy(&mut (&mut file).take(size + 1), &mut hash).map_err(|_| STORAGE)? != size
        || format!("{:x}", hash.finalize()) != digest
    {
        return Err(VERIFY);
    }
    Ok(file)
}

fn create_file(path: &Path) -> Result<File> {
    let mut options = OpenOptions::new();
    no_follow(&mut options);
    options.write(true).create_new(true).open(path).map_err(|_| STORAGE)
}

fn discard(path: &Path) -> Result<()> {
    if verify_shape(path)?.is_some() { fs::remove_file(path).map_err(|_| STORAGE)?; }
    Ok(())
}

fn clear_partial(part: &Path, marker: &Path) -> Result<()> {
    discard(part)?;
    discard(marker)
}

fn checkpoint(path: &Path) -> Option<Checkpoint> {
    let mut bytes = Vec::new();
    read_file(path).ok()?.take(8193).read_to_end(&mut bytes).ok()?;
    if bytes.len() > 8192 { return None; }
    let saved: Checkpoint = serde_json::from_slice(&bytes).ok()?;
    strong_etag(&saved.etag).then_some(saved)
}

fn report(progress: &mut impl FnMut(Progress), phase: &'static str, bytes_downloaded: u64, total_bytes: u64, speed: u64) {
    progress(Progress { phase, bytes_downloaded, total_bytes, speed });
}

fn promote(part: &Path, marker: &Path, ready: VerifiedInstaller) -> Result<VerifiedInstaller> {
    drop(read_file(part)?);
    if verify_shape(&ready.path)?.is_some() { return Err(STORAGE); }
    fs::rename(part, &ready.path).map_err(|_| STORAGE)?;
    discard(marker)?;
    // Hash the final path once, before admitting it as a verified installer.
    ready.reverify()?;
    Ok(ready)
}

fn download_with(
    package: &Package<'_>,
    root: &Path,
    mut progress: impl FnMut(Progress),
    mut fetch: impl FnMut(&str, Option<Range<'_>>) -> Result<Asset>,
) -> Result<VerifiedInstaller> {
    let mut attempts = 0;
    loop {
        attempts += 1;
        let checked = fetch(CHECKSUM, None).and_then(|(response, _)| {
            if matches!(response.status().as_u16(), 429 | 503) { return Err(RATE_LIMIT); }
            if response.status() != 200 { return Err(TRANSFER); }
            let expected = response_length(&response).filter(|n| (1..=MAX_CHECKSUM).contains(n)).ok_or(VERIFY)?;
            let mut bytes = Vec::new();
            let size = response.into_body().into_reader().take(MAX_CHECKSUM + 1)
                .read_to_end(&mut bytes).map_err(|_| TRANSFER)?;
            if size as u64 != expected { return Err(VERIFY); }
            checksum(std::str::from_utf8(&bytes).map_err(|_| VERIFY)?, package.digest)
        });
        match checked {
            Ok(()) => break,
            Err(TRANSFER) if attempts < MAX_ATTEMPTS =>
                std::thread::sleep(Duration::from_millis(250 * attempts as u64)),
            Err(error) => {
                log::warn!("TSUGI updater: checksum request failed ({error})");
                return Err(error);
            }
        }
    }

    let folder = root.join("tsugi-updates");
    directory(&folder)?;
    let folder = folder.join(format!("{}-{}", package.tag, package.digest));
    directory(&folder)?;
    #[cfg(windows)]
    let _admission_lock = lock_stage(&folder.join("transfer.lock"))?;
    let part = folder.join("installer.part");
    let marker = folder.join("resume.json");
    let ready = VerifiedInstaller {
        path: folder.join(INSTALLER),
        size: package.size,
        digest: package.digest.to_owned(),
    };
    if verify_shape(&ready.path)?.is_some() {
        report(&mut progress, "verifying", ready.size, ready.size, 0);
        ready.reverify()?;
        return Ok(ready);
    }
    verify_shape(&marker)?;
    if verify_shape(&part)?.is_some_and(|meta| meta.len() == ready.size) {
        report(&mut progress, "verifying", ready.size, ready.size, 0);
        return promote(&part, &marker, ready);
    }
    for attempt in 0..MAX_ATTEMPTS {
        if attempt > 0 { std::thread::sleep(Duration::from_millis(250 * attempt as u64)); }
        let offset = verify_shape(&part)?.map_or(0, |meta| meta.len());
        let saved = checkpoint(&marker).filter(|_| offset > 0 && offset < package.size);
        let range = saved.as_ref().map(|saved| Range { from: offset, etag: &saved.etag });
        let (response, representation) = match fetch(INSTALLER, range) {
            Ok(asset) => asset,
            Err(TRANSFER) if attempt + 1 < MAX_ATTEMPTS => continue,
            Err(error) => return Err(error),
        };
        let total = package.size;
        let (mut file, mut done, resumable) = if response.status() == 200
            && header(&response, "content-range").is_none()
            && response_length(&response) == Some(total)
        {
            clear_partial(&part, &marker)?;
            let etag = header(&response, "etag").filter(|value| strong_etag(value));
            if let Some(etag) = etag {
                let checkpoint = Checkpoint { representation, etag: etag.to_owned() };
                let bytes = serde_json::to_vec(&checkpoint).map_err(|_| STORAGE)?;
                let mut file = create_file(&marker)?;
                file.write_all(&bytes).map_err(|_| STORAGE)?;
                file.sync_all().map_err(|_| STORAGE)?;
            }
            (create_file(&part)?, 0, etag.is_some())
        } else if saved.as_ref().is_some_and(|saved| resume_contract(&response, &representation, saved, offset, total)) {
            let mut options = OpenOptions::new();
            no_follow(&mut options);
            let file = options.append(true).open(&part).map_err(|_| STORAGE)?;
            if check_file(&file)?.len() != offset { return Err(STORAGE); }
            (file, offset, true)
        } else if matches!(response.status().as_u16(), 408 | 500 | 502 | 504) {
            continue;
        } else if saved.is_some() && matches!(response.status().as_u16(), 206 | 416) {
            clear_partial(&part, &marker)?;
            continue;
        } else if matches!(response.status().as_u16(), 429 | 503) {
            return Err(RATE_LIMIT);
        } else if matches!(response.status().as_u16(), 200 | 206) {
            clear_partial(&part, &marker)?;
            return Err(VERIFY);
        } else {
            return Err(TRANSFER);
        };
        let mut reader = response.into_body().into_reader();
        let mut buffer = [0; 64 * 1024];
        let mut last_report = Instant::now();
        let mut last_bytes = done;
        report(&mut progress, "downloading", done, total, 0);
        let mut interrupted = false;
        while done < total {
            let capacity = ((total - done) as usize).min(buffer.len());
            let chunk = match reader.read(&mut buffer[..capacity]) {
                Ok(n) if n > 0 => n,
                _ => { interrupted = true; break; }
            };
            file.write_all(&buffer[..chunk]).map_err(|_| STORAGE)?;
            done += chunk as u64;
            let elapsed = last_report.elapsed();
            if elapsed >= Duration::from_millis(250) || done == total {
                let speed = ((done - last_bytes) as f64 / elapsed.as_secs_f64().max(0.001)) as u64;
                report(&mut progress, "downloading", done, total, speed);
                last_report = Instant::now();
                last_bytes = done;
            }
        }
        file.sync_all().map_err(|_| STORAGE)?;
        drop(file);
        if interrupted {
            if !resumable { clear_partial(&part, &marker)?; }
            continue;
        }
        if !matches!(reader.read(&mut buffer[..1]), Ok(0)) {
            clear_partial(&part, &marker)?;
            return Err(VERIFY);
        }
        report(&mut progress, "verifying", done, total, 0);
        return promote(&part, &marker, ready);
    }
    Err(TRANSFER)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::{BufRead, BufReader}, net::TcpListener, thread};

    const PAYLOAD: &[u8] = b"fixture setup bytes only";

    struct Workspace(PathBuf);
    impl Workspace {
        fn new() -> Self {
            let mut nonce = [0; 8];
            getrandom::fill(&mut nonce).unwrap();
            let root = std::env::temp_dir().join(format!("tsugi-updater-fixture-{:x}", u64::from_ne_bytes(nonce)));
            fs::create_dir(&root).unwrap();
            Self(root)
        }
    }
    impl Drop for Workspace {
        fn drop(&mut self) { fs::remove_dir_all(&self.0).unwrap(); }
    }

    fn digest(bytes: &[u8]) -> String { format!("{:x}", Sha256::digest(bytes)) }

    fn checksums(hash: &str) -> String { format!("{hash}  {INSTALLER}\r\n") }

    fn http(status: &str, headers: &str, size: usize, body: &[u8]) -> Vec<u8> {
        let response = format!("HTTP/1.1 {status}\r\nContent-Length: {size}\r\n{headers}Connection: close\r\n\r\n");
        [response.as_bytes(), body].concat()
    }

    fn transfer_fixture(
        root: &Path,
        expected: &str,
        responses: Vec<(Option<usize>, Vec<u8>)>,
        progress: impl FnMut(Progress),
    ) -> Result<VerifiedInstaller> {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            for (offset, response) in responses {
                let deadline = Instant::now() + Duration::from_secs(5);
                let mut client = loop {
                    match listener.accept() {
                        Ok((client, _)) => break client,
                        Err(error) if error.kind() == io::ErrorKind::WouldBlock && Instant::now() < deadline =>
                            thread::sleep(Duration::from_millis(5)),
                        Err(error) => panic!("Fixture request not received: {error}"),
                    }
                };
                // Winsock can inherit the nonblocking listener mode on accept.
                client.set_nonblocking(false).unwrap();
                client.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
                client.set_write_timeout(Some(Duration::from_secs(3))).unwrap();
                let mut reader = BufReader::new(&client);
                let mut request = String::new();
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap() == 0 || line == "\r\n" { break; }
                    request.push_str(&line.to_ascii_lowercase());
                }
                if let Some(offset) = offset {
                    assert!(request.contains(&format!("range: bytes={offset}-\r\n")));
                    assert!(request.contains("if-range: \"fixture\"\r\n"));
                } else {
                    assert!(!request.contains("\nrange:"));
                }
                client.write_all(&response).unwrap();
            }
        });
        let package = Package { tag: "v0.9.3", digest: expected, size: PAYLOAD.len() as u64 };
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .proxy(None).max_redirects(0).http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(4))).build().into();
        let result = download_with(&package, root, progress, |name, range| {
            let address = format!("{base}/{name}");
            let mut request = agent.get(address.as_str());
            if let Some(range) = range {
                request = request.header("Range", format!("bytes={}-", range.from)).header("If-Range", range.etag);
            }
            request.call().map(|response| (response, address)).map_err(|_| TRANSFER)
        });
        server.join().unwrap();
        result
    }

    #[test]
    fn ambiguous_checksum_and_url_boundaries_fail_closed() {
        let hash = digest(PAYLOAD);
        let row = checksums(&hash);
        assert!(checksum(&row, &hash).is_ok());
        assert!(checksum(&format!("{row}{row}"), &hash).is_err());
        assert!(checksum(&format!("{hash}  different.exe\n"), &hash).is_err());
        assert!(checksum(&format!("{hash}  {INSTALLER} trailing\n"), &hash).is_err());
        assert!(checksum(&row, &"f".repeat(64)).is_err());
        for url in [
            "http://release-assets.githubusercontent.com/asset?sig=example",
            "https://release-assets.githubusercontent.com.evil.example/asset",
            "https://release-assets.githubusercontent.com:8443/asset",
            "https://user@release-assets.githubusercontent.com/asset",
            "https://127.0.0.1/asset",
        ] {
            assert!(!cdn_url(&Url::parse(url).unwrap()));
        }
        assert!(cdn_url(&Url::parse("https://release-assets.githubusercontent.com/asset?sig=example").unwrap()));
        assert!(strong_etag("\"asset-v1\""));
        assert!(!strong_etag("W/\"asset-v1\""));
    }

    #[test]
    fn only_a_proven_newer_setup_is_eligible() {
        let mut release = serde_json::json!({
            "status":"newer-release", "packageName":INSTALLER, "canDownload":true,
            "latestTag":"v0.9.3", "sha256":digest(PAYLOAD), "packageBytes":PAYLOAD.len(),
        });
        assert!(Package::from_release(&release).is_ok());
        release["latestTag"] = serde_json::json!("../v0.9.3");
        assert!(Package::from_release(&release).is_err());
        release["latestTag"] = serde_json::json!("v0.9.3");
        release["packageName"] = serde_json::json!("Tsugi-Kai-windows-x64.zip");
        assert!(Package::from_release(&release).is_err());
        release["packageName"] = serde_json::json!(INSTALLER);
        release["canDownload"] = serde_json::json!(false);
        assert!(Package::from_release(&release).is_err());
    }

    #[test]
    fn interrupted_checksum_fetch_recovers_in_the_same_download() {
        let dir = Workspace::new();
        let hash = digest(PAYLOAD);
        let row = checksums(&hash);
        let installer = transfer_fixture(&dir.0, &hash, vec![
            (None, http("502 Bad Gateway", "", 0, b"")),
            (None, http("200 OK", "", row.len(), &row.as_bytes()[..7])),
            (None, http("200 OK", "", row.len(), row.as_bytes())),
            (None, http("200 OK", "", PAYLOAD.len(), PAYLOAD)),
        ], |_| {}).unwrap();
        assert_eq!(fs::read(installer.path()).unwrap(), PAYLOAD);
    }

    #[test]
    fn invalid_published_checksum_does_not_retry_or_download() {
        let dir = Workspace::new();
        let hash = digest(PAYLOAD);
        let row = checksums(&"0".repeat(64));
        let result = transfer_fixture(&dir.0, &hash, vec![
            (None, http("200 OK", "", row.len(), row.as_bytes())),
        ], |_| {});
        assert_eq!(result.unwrap_err(), VERIFY);
        assert!(!dir.0.join("tsugi-updates").exists());
    }

    #[test]
    fn interrupted_transfer_resumes_exact_bytes_and_reports_verification() {
        let dir = Workspace::new();
        let hash = digest(PAYLOAD);
        let row = checksums(&hash);
        let split = 7;
        let mut phases = Vec::new();
        let installer = transfer_fixture(&dir.0, &hash, vec![
            (None, http("200 OK", "", row.len(), row.as_bytes())),
            (None, http("200 OK", "ETag: \"fixture\"\r\n", PAYLOAD.len(), &PAYLOAD[..split])),
            (Some(split), http("206 Partial Content", &format!("ETag: \"fixture\"\r\nContent-Range: bytes {split}-{}/{}\r\n",
                PAYLOAD.len() - 1, PAYLOAD.len()), PAYLOAD.len() - split, &PAYLOAD[split..])),
        ], |p| phases.push((p.phase, p.bytes_downloaded))).unwrap();
        assert_eq!(fs::read(installer.path()).unwrap(), PAYLOAD);
        assert!(phases.contains(&("downloading", split as u64)));
        assert_eq!(phases.last(), Some(&("verifying", PAYLOAD.len() as u64)));
        assert!(installer.reverify().is_ok());
        fs::write(installer.path(), vec![b'x'; PAYLOAD.len()]).unwrap();
        assert_eq!(installer.reverify(), Err(VERIFY));
        assert!(!installer.path().exists());
    }

    #[test]
    fn mismatched_resume_is_discarded_before_retry() {
        let dir = Workspace::new();
        let hash = digest(PAYLOAD);
        let row = checksums(&hash);
        let split = 8;
        let installer = transfer_fixture(&dir.0, &hash, vec![
            (None, http("200 OK", "", row.len(), row.as_bytes())),
            (None, http("200 OK", "ETag: \"fixture\"\r\n", PAYLOAD.len(), &PAYLOAD[..split])),
            (Some(split), http("206 Partial Content", &format!("ETag: \"changed\"\r\nContent-Range: bytes {split}-{}/{}\r\n",
                PAYLOAD.len() - 1, PAYLOAD.len()), PAYLOAD.len() - split, &PAYLOAD[split..])),
            (None, http("200 OK", "ETag: \"changed\"\r\n", PAYLOAD.len(), PAYLOAD)),
        ], |_| {}).unwrap();
        assert_eq!(fs::read(installer.path()).unwrap(), PAYLOAD);
    }

    #[test]
    fn transparently_decoded_response_is_not_a_valid_installer_range() {
        let dir = Workspace::new();
        let hash = digest(PAYLOAD);
        let row = checksums(&hash);
        // Gzip encoding of PAYLOAD. ureq hides Content-Encoding and Content-Length
        // after enabling decompression; transport admission must still reject it.
        let compressed = [31, 139, 8, 0, 0, 0, 0, 0, 2, 3, 75, 203, 172, 40, 41, 45, 74, 85, 40, 78, 45, 41, 45, 80, 72, 170, 44, 73, 45, 86, 200, 207, 203, 169, 4, 0, 214, 212, 87, 126, 24, 0, 0, 0];
        let result = transfer_fixture(&dir.0, &hash, vec![
            (None, http("200 OK", "", row.len(), row.as_bytes())),
            (None, http("200 OK", "Content-Encoding: gzip\r\n", compressed.len(), &compressed)),
        ], |_| {});
        assert_eq!(result.unwrap_err(), VERIFY);
    }

    #[test]
    fn mismatched_payload_removes_partial_and_never_promotes() {
        let dir = Workspace::new();
        let hash = digest(PAYLOAD);
        let row = checksums(&hash);
        let result = transfer_fixture(&dir.0, &hash, vec![
            (None, http("200 OK", "", row.len(), row.as_bytes())),
            (None, http("200 OK", "ETag: \"fixture\"\r\n", PAYLOAD.len(), &vec![b'x'; PAYLOAD.len()])),
        ], |_| {});
        assert_eq!(result.unwrap_err(), VERIFY);
        let cache = dir.0.join("tsugi-updates").join(format!("v0.9.3-{hash}"));
        assert!(!cache.join(INSTALLER).exists());
        assert!(!cache.join("installer.part").exists());
        assert!(!cache.join("resume.json").exists());
    }
}
