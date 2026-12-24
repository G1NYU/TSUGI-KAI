//! Short-lived, one-use capabilities for files explicitly opened from Explorer.
use std::collections::BTreeMap;
use std::fs::{File, OpenOptions, symlink_metadata};
use std::io::Read;
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::os::windows::io::AsRawHandle;
use std::path::{Component, Path, PathBuf, Prefix};
use std::time::{Duration, Instant};

use aiostreams_desktop_core::bridge::Outbound;
use windows_sys::Win32::Storage::FileSystem::{
    BY_HANDLE_FILE_INFORMATION, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ, FILE_SHARE_WRITE,
    GetFileInformationByHandle,
};

const MAX_BYTES: u64 = 128 * 1024 * 1024;
const MAX_PENDING: usize = 8;
const MAX_ORIGINALS: usize = 250;
const TTL: Duration = Duration::from_secs(90);
const REPARSE_POINT: u32 = 0x400;

fn audio_mime(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "mp3" => Some("audio/mpeg"),
        "m4a" => Some("audio/mp4"),
        "flac" => Some("audio/flac"),
        "wav" => Some("audio/wav"),
        "ogg" | "opus" => Some("audio/ogg"),
        "aac" => Some("audio/aac"),
        _ => None,
    }
}

fn ordinary_part(value: &std::ffi::OsStr) -> bool {
    let value = value.to_string_lossy();
    if value.contains(':') { return false; }
    let base = value.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    let port = base.strip_prefix("COM").or_else(|| base.strip_prefix("LPT"));
    !matches!(base.as_str(), "CON" | "CONIN$" | "CONOUT$" | "PRN" | "AUX" | "NUL")
        && !port.is_some_and(|number| matches!(number, "0"|"1"|"2"|"3"|"4"|"5"|"6"|"7"|"8"|"9"|"¹"|"²"|"³"))
}

/// Accept literal drive paths, including extended-length paths. Never interpret
/// shell URLs, UNC shares, device filenames, or NTFS alternate data streams.
pub fn is_audio_argument(path: &Path) -> bool {
    let mut parts = path.components();
    matches!(parts.next(), Some(Component::Prefix(prefix))
        if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
        && matches!(parts.next(), Some(Component::RootDir))
        && parts.all(|part| matches!(part, Component::Normal(value) if ordinary_part(value)))
        && audio_mime(path).is_some()
}

fn local_drive(path: &Path) -> bool {
    let Some(Component::Prefix(prefix)) = path.components().next() else { return false; };
    let (Prefix::Disk(drive) | Prefix::VerbatimDisk(drive)) = prefix.kind() else { return false; };
    let root = [u16::from(drive), u16::from(b':'), u16::from(b'\\'), 0];
    let kind = unsafe { windows_sys::Win32::Storage::FileSystem::GetDriveTypeW(root.as_ptr()) };
    matches!(kind, 2 | 3 | 5 | 6) // removable, fixed, optical, RAM disk; not mapped network shares
}

#[derive(Clone)]
pub struct Original {
    path: PathBuf,
    id: (u32, u64),
}

impl Original {
    /// Block a rename only through this explicit Shell transfer. Regular
    /// playback uses the browser copy and never holds this handle.
    pub fn hold(&self) -> Option<(&Path, File)> {
        if !local_drive(&self.path) || self.path.canonicalize().ok()? != self.path {
            return None;
        }
        let file = OpenOptions::new().read(true)
            .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(&self.path).ok()?;
        let meta = file.metadata().ok()?;
        if !meta.is_file() || meta.file_attributes() & REPARSE_POINT != 0
            || identity(&file)? != self.id {
            return None;
        }
        Some((&self.path, file))
    }
}

fn identity(file: &File) -> Option<(u32, u64)> {
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
        return None;
    }
    let index = (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow);
    (index != 0).then_some((info.dwVolumeSerialNumber, index))
}

fn capability() -> Option<String> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).ok()?;
    Some(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

struct Grant {
    file: File,
    mime: &'static str,
    original: Option<Original>,
    expires: Instant,
}

#[derive(Default)]
pub struct Inbox {
    grants: BTreeMap<String, Grant>,
    originals: BTreeMap<String, Original>,
    pending: Vec<(String, String)>,
    ready: bool,
}

impl Inbox {
    fn prune(&mut self, now: Instant) {
        self.grants.retain(|_, grant| now < grant.expires);
        self.pending.retain(|(token, _)| self.grants.contains_key(token));
    }

    pub fn receive(&mut self, path: &Path) -> Option<Outbound> {
        self.prune(Instant::now());
        if self.grants.len() >= MAX_PENDING || (!is_audio_argument(path) || !local_drive(path)) {
            return None;
        }
        let name = path.file_name()?.to_string_lossy().into_owned();
        let mime = audio_mime(path)?;
        if symlink_metadata(path).ok()?.file_attributes() & REPARSE_POINT != 0 {
            return None;
        }
        let canonical = path.canonicalize().ok()?;
        if !is_audio_argument(&canonical) || !local_drive(&canonical) {
            return None;
        }
        // Rust opens Windows files with read/write/delete sharing. Retain the
        // read-only handle, not a path that could resolve to a different file.
        let file = File::open(&canonical).ok()?;
        let meta = file.metadata().ok()?;
        if !meta.is_file() || meta.file_attributes() & REPARSE_POINT != 0 ||
            !(1..=MAX_BYTES).contains(&meta.len()) {
            return None;
        }
        let original = identity(&file).map(|id| Original { path: canonical, id });
        let token = capability()?;
        self.grants.insert(token.clone(), Grant { file, mime, original, expires: Instant::now()+TTL });
        if self.ready {
            return Some(Outbound::MusicOpenedFile { token, name });
        }
        self.pending.push((token, name));
        None
    }

    pub fn ready(&mut self) -> Vec<Outbound> {
        self.ready = true;
        self.prune(Instant::now());
        self.pending.drain(..).map(|(token, name)| Outbound::MusicOpenedFile { token, name }).collect()
    }

    pub fn page_loading(&mut self) {
        if self.ready {
            self.grants.clear();
        }
        self.originals.clear();
        self.ready = false;
    }

    pub fn remember_original(&mut self, original: Original) -> Option<String> {
        if !self.ready || self.originals.len() >= MAX_ORIGINALS { return None; }
        let token = capability()?;
        self.originals.insert(token.clone(), original);
        Some(token)
    }

    pub fn original(&self, token: &str) -> Option<Original> {
        self.originals.get(token).cloned()
    }

    pub fn take(&mut self, token: &str) -> Option<(&'static str, File, Option<Original>)> {
        self.prune(Instant::now());
        let grant = self.grants.remove(token)?;
        Some((grant.mime, grant.file, grant.original))
    }
}

pub fn read_grant(mime: &'static str, file: File) -> Option<(&'static str, Vec<u8>)> {
    let mut data = Vec::new();
    file.take(MAX_BYTES + 1).read_to_end(&mut data).ok()?;
    (1..=MAX_BYTES).contains(&(data.len() as u64)).then_some((mime, data))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_typed_local_audio_paths_are_eligible() {
        for yes in [r"C:\some 日本語\song.FLAC", r"\\?\E:\long folder\later.m4a"] {
            assert!(is_audio_argument(Path::new(yes)), "{yes}");
        }
        for no in [
            r"song.mp3", r"X:song.mp3", r"\\server\share\song.mp3",
            r"\\?\UNC\server\share\song.mp3", r"\\.\C:\song.mp3",
            r"\\?\GLOBALROOT\Device\HarddiskVolume1\song.mp3",
            r"C:\secret:fake.mp3", r"C:\foo\..\song.mp3", r"C:\track.exe", r"C:\COM1.mp3",
        ] {
            assert!(!is_audio_argument(Path::new(no)), "{no}");
        }
    }

    #[test]
    fn original_is_session_only_and_rejects_replaced_files() {
        let path = std::env::temp_dir().join(format!("tsugi-music-original-{}.wav", std::process::id()));
        let mut replacement = path.clone();
        replacement.set_extension("flac");
        std::fs::write(&path, b"authorized").unwrap();
        std::fs::write(&replacement, b"not authorized").unwrap();
        let mut inbox = Inbox::default();
        assert!(inbox.ready().is_empty());
        let Some(Outbound::MusicOpenedFile { token, .. }) = inbox.receive(&path) else { panic!("no file"); };
        let (_, file, original) = inbox.take(&token).unwrap();
        drop(file);
        let original = original.unwrap();
        assert!(original.hold().is_some());
        let export = inbox.remember_original(original).unwrap();
        assert_ne!(token, export);
        assert!(inbox.original(&token).is_none());
        std::fs::remove_file(&path).unwrap();
        std::fs::rename(replacement, &path).unwrap(); // different file ID, same path
        assert!(inbox.original(&export).unwrap().hold().is_none());
        inbox.page_loading();
        assert!(inbox.original(&export).is_none());
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn queued_open_uses_an_opaque_single_read_grant() {
        let root = std::env::temp_dir().join(format!("tsugi-music-open-{}", std::process::id()));
        let folder = root.join("a".repeat(120)).join("b".repeat(120));
        std::fs::create_dir_all(&folder).unwrap();
        let path = folder.join("日本語 recording.wav");
        assert!(path.as_os_str().len()>260);
        std::fs::write(&path, b"fixture").unwrap();
        let mut inbox = Inbox::default();
        assert!(inbox.receive(&path).is_none());
        let items = inbox.ready();
        let [Outbound::MusicOpenedFile { token, name }] = items.as_slice() else { panic!("no file"); };
        assert_eq!(token.len(), 32);
        assert_eq!(name.as_str(), path.file_name().unwrap().to_string_lossy().as_ref());
        std::fs::remove_file(&path).unwrap(); // do not prevent Windows file management
        let (mime, file, _) = inbox.take(token).unwrap();
        assert_eq!(read_grant(mime,file), Some(("audio/wav", b"fixture".to_vec())));
        assert!(inbox.take(token).is_none());
        std::fs::remove_dir_all(root).unwrap();
    }
}
