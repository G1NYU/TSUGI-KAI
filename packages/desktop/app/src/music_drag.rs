//! Copy an authorized, still-identical local file using the Windows Shell.
use std::os::windows::ffi::OsStrExt;
use windows::Win32::Foundation::{HWND, POINT};
use windows::Win32::System::Com::{CoTaskMemFree, DVASPECT_CONTENT, FORMATETC, IBindCtx, IDataObject, TYMED_HGLOBAL};
use windows::Win32::System::Ole::{CF_HDROP, DROPEFFECT_COPY, IDropSource, OleInitialize, OleUninitialize};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows::Win32::UI::Shell::{
    BHID_DataObject, IShellItem, IShellItemArray, SHCreateItemFromParsingName,
    SHCreateShellItemArrayFromShellItem, SHDoDragDrop, SHGetIDListFromObject,
    SHOpenFolderAndSelectItems,
};
use windows::Win32::UI::WindowsAndMessaging::{GA_ROOT, GetAncestor, GetCursorPos, GetForegroundWindow, GetSystemMetrics, SM_SWAPBUTTON, WindowFromPoint};
use windows::core::PCWSTR;

use aiostreams_desktop_core::bridge::MusicOriginalAction;
use crate::music_launch::Original;

struct Ole;

impl Drop for Ole {
    fn drop(&mut self) {
        unsafe { OleUninitialize() };
    }
}

fn pointer_is_dragging(owner: HWND) -> bool {
    unsafe {
        let button = if GetSystemMetrics(SM_SWAPBUTTON) != 0 { VK_RBUTTON } else { VK_LBUTTON };
        let mut point = POINT::default();
        GetAsyncKeyState(i32::from(button.0)) < 0 && GetCursorPos(&mut point).is_ok()
            && GetAncestor(WindowFromPoint(point), GA_ROOT) == owner
    }
}

fn shell_item(path: &std::path::Path) -> windows::core::Result<IShellItem> {
    // Rust canonicalizes Windows files to the verbatim namespace. Give the
    // Shell an ordinary short path when it resolves to exactly the same file.
    let raw: Vec<u16> = path.as_os_str().encode_wide().collect();
    let prefix = [92, 92, 63, 92]; // verbatim drive namespace
    let mut name = raw.strip_prefix(&prefix).filter(|short| {
        use std::os::windows::ffi::OsStringExt;
        short.len() < 260 && std::path::PathBuf::from(std::ffi::OsString::from_wide(short))
            .canonicalize().is_ok_and(|ordinary| ordinary == path)
    }).unwrap_or(&raw).to_vec();
    name.push(0);
    unsafe { SHCreateItemFromParsingName(PCWSTR(name.as_ptr()), None::<&IBindCtx>) }
}

fn hdrop_format() -> FORMATETC {
    FORMATETC {
        cfFormat: CF_HDROP.0,
        ptd: std::ptr::null_mut(),
        dwAspect: DVASPECT_CONTENT.0,
        lindex: -1,
        tymed: TYMED_HGLOBAL.0 as u32,
    }
}

fn copy_data(item: &IShellItem) -> windows::core::Result<IDataObject> {
    unsafe {
        let source: IShellItemArray = SHCreateShellItemArrayFromShellItem(item)?;
        let data: IDataObject = source.BindToHandler(None::<&IBindCtx>, &BHID_DataObject)?;
        data.QueryGetData(&hdrop_format()).ok()?;
        Ok(data)
    }
}

pub enum Outcome {
    Done,
    Cancelled,
    Unavailable,
}

pub fn perform(owner: HWND, original: Option<Original>, action: MusicOriginalAction) -> Outcome {
    // IPC has already verified the bundled WebView origin. In addition require
    // this actual focused Windows window and a held pointer for native drag.
    if unsafe { GetForegroundWindow() } != owner
        || (matches!(action, MusicOriginalAction::Drag) && !pointer_is_dragging(owner)) {
        return Outcome::Cancelled;
    }
    let Some(original) = original else { return Outcome::Unavailable; };
    let Some((path, _hold)) = original.hold() else { return Outcome::Unavailable; };
    if unsafe { OleInitialize(None) }.is_err() { return Outcome::Unavailable; }
    let _ole = Ole;
    let Ok(item) = shell_item(path) else { return Outcome::Unavailable; };
    match action {
        MusicOriginalAction::Reveal => {
            let Ok(pidl) = (unsafe { SHGetIDListFromObject(&item) }) else { return Outcome::Unavailable; };
            let shown = unsafe {
                let shown = SHOpenFolderAndSelectItems(pidl, None, 0).is_ok();
                CoTaskMemFree(Some(pidl.cast()));
                shown
            };
            if shown { Outcome::Done } else { Outcome::Unavailable }
        }
        MusicOriginalAction::Drag => {
            let Ok(data) = copy_data(&item) else { return Outcome::Unavailable; };
            // Let the Shell supply its standard drop source (including Escape).
            // Copy only: neither Shift nor a drop target can move the original.
            if !pointer_is_dragging(owner) { return Outcome::Cancelled; }
            match unsafe { SHDoDragDrop(Some(owner), &data, None::<&IDropSource>, DROPEFFECT_COPY) } {
                Ok(effect) if effect == DROPEFFECT_COPY => Outcome::Done,
                Ok(_) => Outcome::Cancelled,
                Err(_) => Outcome::Unavailable,
            }
        }
    }
}


#[cfg(test)]
mod tests {
    use super::*;
    use std::os::windows::ffi::OsStringExt;
    use windows::Win32::System::Ole::ReleaseStgMedium;
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};

    #[test]
    fn shell_object_exposes_exactly_the_authorized_unicode_file_as_hdrop() {
        let name = format!("tsugi-drag-日本語-{}.wav", std::process::id());
        let target = std::env::temp_dir().join(name);
        std::fs::write(&target, b"wave fixture").unwrap();
        let target = target.canonicalize().unwrap();
        unsafe { OleInitialize(None).unwrap(); }
        let _ole = Ole;
        let item = shell_item(&target).unwrap();
        let data = copy_data(&item).unwrap();
        let mut transfer = unsafe { data.GetData(&hdrop_format()).unwrap() };
        let mut path = vec![0u16; 32768];
        let (file_count, units) = unsafe {
            let drop = HDROP(transfer.u.hGlobal.0);
            let result = (DragQueryFileW(drop, u32::MAX, None), DragQueryFileW(drop, 0, Some(&mut path)));
            ReleaseStgMedium(&mut transfer);
            result
        };
        assert_eq!(file_count, 1);
        assert!(units > 0);
        let copied = std::path::PathBuf::from(std::ffi::OsString::from_wide(&path[..units as usize]));
        assert_eq!(copied.canonicalize().unwrap(),target);
        drop(data);
        drop(item);
        std::fs::remove_file(target).unwrap();
    }
}
