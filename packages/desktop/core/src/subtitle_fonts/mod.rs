mod parse;

use crate::read_runtime::private_storage::CurrentUser;
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

const MAX_FONTS: usize = 12;
const STORAGE: &str = "subtitle-fonts";
const STORAGE_ERROR: &str = "font-storage";

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum Action {
    List,
    Import { name: String, data: String },
    Preview { id: String },
    Remove { id: String },
}

fn valid_id(id: &str) -> bool {
    id.len() == 64
        && id
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn root(base: &Path, create: bool) -> Result<(CurrentUser, PathBuf), &'static str> {
    let path = base.join(STORAGE);
    let user = CurrentUser::get().map_err(|_| STORAGE_ERROR)?;
    if create {
        user.create_root(&path).map_err(|_| STORAGE_ERROR)?;
    }
    user.verify(&path, true).map_err(|_| STORAGE_ERROR)?;
    Ok((user, path))
}

fn bounded_file(path: &Path) -> Result<Vec<u8>, &'static str> {
    let file = File::open(path).map_err(|_| STORAGE_ERROR)?;
    if file.metadata().map_err(|_| STORAGE_ERROR)?.len() > parse::MAX_BYTES as u64 {
        return Err("font-size");
    }
    let mut bytes = Vec::new();
    file.take(parse::MAX_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| STORAGE_ERROR)?;
    if bytes.len() > parse::MAX_BYTES {
        return Err("font-size");
    }
    Ok(bytes)
}

struct Stored {
    dir: PathBuf,
    path: PathBuf,
    font: parse::Font,
    bytes: Vec<u8>,
}

fn read(base: &Path, id: &str) -> Result<Stored, &'static str> {
    if !valid_id(id) {
        return Err("font-id");
    }
    let (user, root) = root(base, false)?;
    let dir = root.join(id);
    user.verify_descendant(&dir, true)
        .map_err(|_| "font-missing")?;
    // mpv reads every file in this directory. Admit only the verified font,
    // not unrecognized files or reparse points alongside it.
    let mut rows = fs::read_dir(&dir).map_err(|_| STORAGE_ERROR)?;
    let row = rows
        .next()
        .ok_or("font-missing")?
        .map_err(|_| STORAGE_ERROR)?;
    let name = row.file_name();
    if rows.next().is_some() || !matches!(name.to_str(), Some("font.ttf" | "font.otf")) {
        return Err(STORAGE_ERROR);
    }
    let path = row.path();
    user.verify_descendant(&path, false)
        .map_err(|_| STORAGE_ERROR)?;
    let bytes = bounded_file(&path)?;
    if digest(&bytes) != id {
        return Err(STORAGE_ERROR);
    }
    let font = parse::inspect(&bytes)?;
    if path.extension().and_then(|v| v.to_str()) != Some(font.kind.extension()) {
        return Err("font-format");
    }
    Ok(Stored {
        dir,
        path,
        font,
        bytes,
    })
}

pub fn selected_directory(base: &Path, id: &str, family: &str) -> Result<PathBuf, &'static str> {
    let stored = read(base, id)?;
    if stored.font.family != family {
        return Err("font-family");
    }
    Ok(stored.dir)
}

pub fn execute(base: &Path, action: Action) -> Result<Value, &'static str> {
    match action {
        Action::List => {
            if base
                .join(STORAGE)
                .symlink_metadata()
                .is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound)
            {
                return Ok(json!([]));
            }
            let (_, root) = root(base, false)?;
            let mut fonts = Vec::new();
            for entry in fs::read_dir(root)
                .map_err(|_| STORAGE_ERROR)?
                .take(MAX_FONTS)
            {
                let entry = entry.map_err(|_| STORAGE_ERROR)?;
                let name = entry.file_name();
                if let Some(id) = name.to_str().filter(|v| valid_id(v))
                    && let Ok(stored) = read(base, id)
                {
                    fonts.push((stored.font.family, id.to_owned()));
                }
            }
            fonts.sort();
            Ok(json!(
                fonts
                    .into_iter()
                    .map(|(family, id)| json!({"family":family,"id":id}))
                    .collect::<Vec<_>>()
            ))
        }
        Action::Import { name, data } => {
            if name.len() > 1024 || data.len() > (parse::MAX_BYTES + 2) / 3 * 4 {
                return Err("font-size");
            }
            let bytes = BASE64.decode(data).map_err(|_| "font-format")?;
            let font = parse::inspect(&bytes)?;
            let extension = Path::new(&name)
                .extension()
                .and_then(|v| v.to_str())
                .unwrap_or_default();
            if !extension.eq_ignore_ascii_case(font.kind.extension()) {
                return Err("font-format");
            }
            let (user, root) = root(base, true)?;
            let id = digest(&bytes);
            let final_path = root.join(&id);
            if final_path.symlink_metadata().is_ok() {
                let found = read(base, &id)?;
                return Ok(json!({"id": id, "family": found.font.family}));
            }
            if fs::read_dir(&root)
                .map_err(|_| STORAGE_ERROR)?
                .take(MAX_FONTS)
                .count()
                >= MAX_FONTS
            {
                return Err("font-limit");
            }
            let mut nonce = [0; 16];
            getrandom::fill(&mut nonce).map_err(|_| STORAGE_ERROR)?;
            let stage = root.join(format!(".stage-{:032x}", u128::from_le_bytes(nonce)));
            fs::create_dir(&stage).map_err(|_| STORAGE_ERROR)?;
            let file = stage.join(format!("font.{}", font.kind.extension()));
            let result = (|| {
                user.verify_descendant(&stage, true)
                    .map_err(|_| STORAGE_ERROR)?;
                let mut handle = OpenOptions::new()
                    .write(true)
                    .create_new(true)
                    .open(&file)
                    .map_err(|_| STORAGE_ERROR)?;
                handle
                    .write_all(&bytes)
                    .and_then(|_| handle.sync_all())
                    .map_err(|_| STORAGE_ERROR)?;
                drop(handle);
                user.verify_descendant(&file, false)
                    .map_err(|_| STORAGE_ERROR)?;
                fs::rename(&stage, &final_path).map_err(|_| STORAGE_ERROR)?;
                Ok(json!({"id": id, "family": font.family}))
            })();
            if result.is_err() {
                let _ = fs::remove_file(&file);
                let _ = fs::remove_dir(&stage);
            }
            result
        }
        Action::Preview { id } => {
            let stored = read(base, &id)?;
            Ok(json!({"id": id, "family": stored.font.family, "data": BASE64.encode(stored.bytes)}))
        }
        Action::Remove { id } => {
            let stored = read(base, &id)?;
            fs::remove_file(&stored.path).map_err(|_| STORAGE_ERROR)?;
            fs::remove_dir(&stored.dir).map_err(|_| STORAGE_ERROR)?;
            Ok(json!({"id": id}))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const FONT: &[u8] = include_bytes!("fixture.ttf");

    #[test]
    fn font_fixture_is_bounded_and_reads_the_real_family() {
        let font = parse::inspect(FONT).unwrap();
        assert_eq!(font.family, "Tsugi Fixture Block");
        assert!(parse::inspect(&FONT[..64]).is_err());
        assert_eq!(
            parse::inspect(&vec![0; parse::MAX_BYTES + 1]),
            Err("font-size")
        );
        assert!(!valid_id("../font.ttf"));
        assert_eq!(font.kind.extension(), "ttf");
    }

    #[test]
    fn import_is_local_idempotent_and_removable() {
        let base = std::env::temp_dir().join(format!(
            "tsugi-font-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&base).unwrap();
        let data = BASE64.encode(FONT);
        let id = digest(FONT);
        for name in ["chosen.ttf", "renamed.TTF"] {
            let response = execute(
                &base,
                Action::Import {
                    name: name.into(),
                    data: data.clone(),
                },
            )
            .unwrap();
            assert_eq!(response["id"], id);
            assert_eq!(response["family"], "Tsugi Fixture Block");
        }
        assert_eq!(
            execute(&base, Action::Preview { id: id.clone() }).unwrap()["data"],
            data
        );
        assert!(selected_directory(&base, &id, "wrong family").is_err());
        assert!(
            selected_directory(&base, &id, "Tsugi Fixture Block")
                .unwrap()
                .ends_with(&id)
        );
        execute(&base, Action::Remove { id: id.clone() }).unwrap();
        assert!(execute(&base, Action::Preview { id }).is_err());
        fs::remove_dir(base.join(STORAGE)).unwrap();
        fs::remove_dir(base).unwrap();
    }
}

#[cfg(all(test, target_arch = "x86_64"))]
#[test]
fn pinned_mpv_renders_the_imported_font() {
    use crate::mpv::{Event, Mpv};
    use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

    let library = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../vendor/x86_64/libmpv-2.dll");
    if !library.is_file() {
        assert!(
            std::env::var_os("CI").is_none(),
            "CI did not stage the pinned mpv DLL"
        );
        return;
    }
    let library = library.canonicalize().unwrap();
    // The pinned distribution keeps Vulkan beside, not inside, libmpv.
    let _vulkan =
        unsafe { libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll")) }
            .unwrap();
    let base = std::env::temp_dir().join(format!(
        "tsugi-font-render-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&base).unwrap();
    struct Cleanup(PathBuf);
    impl Drop for Cleanup {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    let _cleanup = Cleanup(base.clone());
    // The local Matroska has an actual SubRip track; the test never
    // depends on automatic sidecar selection or a network protocol.
    let video = base.join("fixture.mkv");
    fs::write(&video, include_bytes!("fixture.mkv")).unwrap();
    let frames = base.join("frames");
    fs::create_dir(&frames).unwrap();
    let bytes = include_bytes!("fixture.ttf");
    let id = digest(bytes);
    execute(
        &base,
        Action::Import {
            name: "fixture.ttf".into(),
            data: BASE64.encode(bytes),
        },
    )
    .unwrap();
    let folder = selected_directory(&base, &id, "Tsugi Fixture Block").unwrap();
    let mpv = Mpv::new(
        &library,
        &[
            ("config", "no"),
            ("vo", "image"),
            ("ao", "null"),
            ("vo-image-outdir", frames.to_str().unwrap()),
            ("vo-image-format", "png"),
            ("sid", "1"),
            ("sub-auto", "no"),
            ("sub-font", "Tsugi Fixture Block"),
            ("terminal", "no"),
        ],
    )
    .unwrap();
    mpv.request_log_messages("v").unwrap();
    // Test the same runtime property the app uses, not only startup options.
    mpv.set_property("sub-fonts-dir", folder.to_str().unwrap())
        .unwrap();
    mpv.command(&["loadfile", video.to_str().unwrap()]).unwrap();
    let deadline = Instant::now() + Duration::from_secs(12);
    let mut font_selected = false;
    let mut diagnostics = Vec::new();
    while Instant::now() < deadline {
        match mpv.wait_event(0.2, |_| false) {
            Some(Event::Log {
                prefix,
                level,
                text,
            }) => {
                if text.contains("fontselect:") && text.contains("-> TsugiFixtureBlock") {
                    font_selected = true;
                }
                if diagnostics.len() < 200 {
                    diagnostics.push(format!("{prefix}/{level}: {}", text.trim()));
                }
            }
            Some(Event::EndFile { error, .. }) => {
                assert!(
                    error.is_none(),
                    "libmpv failed to render the fixture: {error:?}\n{}",
                    diagnostics.join("\n")
                );
                break;
            }
            _ => {}
        }
    }
    assert!(
        font_selected,
        "libass did not select the actual imported face\n{}",
        diagnostics.join("\n")
    );
    assert!(
        fs::read_dir(frames)
            .unwrap()
            .flatten()
            .any(|entry| entry.path().extension().is_some_and(|ext| ext == "png")),
        "libmpv did not render a frame"
    );
}
