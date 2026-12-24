//! Windows notification-area entry. The invisible menu owner is separate
//! from the main window, so opening the menu need not restore TSUGI.
#[path = "tray_menu_position.rs"]
mod position;

use super::tray_menu_model::{Choice, Item, dispatch, menu};
use aiostreams_desktop_core::bridge::{MusicFloatingAction, MusicTaskbarState};
use position::{Anchor, Bounds, Point, place, resolve_anchor};
use std::cell::{Cell, RefCell};
use std::mem::size_of;
use std::ptr::{null, null_mut};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM},
    Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleDC, CreateDIBSection, DIB_RGB_COLORS,
        DeleteDC, DeleteObject, GetMonitorInfoW, HBITMAP, MONITOR_DEFAULTTONEAREST, MONITORINFO,
        MonitorFromPoint, SelectObject,
    },
    System::LibraryLoader::GetModuleHandleW,
    UI::{
        Input::{
            GetCurrentInputMessageSource, IMDT_KEYBOARD, INPUT_MESSAGE_SOURCE,
            KeyboardAndMouse::{GetAsyncKeyState, VK_APPS, VK_F10, VK_SHIFT},
        },
        Shell::{
            DefSubclassProc, NIF_ICON, NIF_MESSAGE, NIF_SHOWTIP, NIF_TIP, NIM_ADD, NIM_DELETE,
            NIM_SETFOCUS, NIM_SETVERSION, NIN_SELECT, NINF_KEY, NOTIFYICON_VERSION_4,
            NOTIFYICONDATAW, NOTIFYICONDATAW_0, NOTIFYICONIDENTIFIER, RemoveWindowSubclass,
            SetWindowSubclass, Shell_NotifyIconGetRect, Shell_NotifyIconW,
        },
        WindowsAndMessaging::{
            AppendMenuW, CreatePopupMenu, CreateWindowExW, DI_NORMAL, DestroyMenu, DestroyWindow,
            DrawIconEx, GetCursorPos, GetSystemMetrics, HICON, HMENU, IMAGE_ICON, LR_SHARED,
            LoadImageW, MENUITEMINFOW, MF_GRAYED, MF_SEPARATOR, MF_STRING, MIIM_BITMAP,
            PostMessageW, RegisterWindowMessageW, SM_CXSMICON, SM_CYSMICON, SetForegroundWindow,
            SetMenuDefaultItem, SetMenuItemInfoW, TPM_BOTTOMALIGN, TPM_NONOTIFY, TPM_RETURNCMD,
            TPM_RIGHTALIGN, TPM_RIGHTBUTTON, TPMPARAMS, TrackPopupMenuEx, WM_APP, WM_CONTEXTMENU,
            WM_NCDESTROY, WM_NULL, WS_EX_TOOLWINDOW, WS_POPUP,
        },
    },
};

const SUBCLASS: usize = 0x5452_4159;
const TRAY_CALLBACK: u32 = WM_APP + 0x65;
const TRAY_ID: u32 = 1;
const KEY_SELECT: u32 = NIN_SELECT | NINF_KEY;

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

#[derive(Clone, Copy, Debug)]
pub(super) enum Activation {
    Open,
    Menu,
    Unavailable,
}

pub(super) enum Command {
    Open,
    Exit,
    Media(u64, MusicFloatingAction),
}

struct MenuRequest {
    pointer: Option<Point>,
    keyboard: bool,
}

impl MenuRequest {
    fn capture() -> Self {
        let mut cursor = POINT::default();
        let mut source = INPUT_MESSAGE_SOURCE::default();
        unsafe {
            let from_keyboard = GetCurrentInputMessageSource(&mut source) != 0
                && source.deviceType == IMDT_KEYBOARD;
            // Explorer may forward the callback, losing the input source.
            // Check the two standard context shortcuts as a keyboard fallback.
            let keyboard = from_keyboard
                || GetAsyncKeyState(i32::from(VK_APPS)) < 0
                || (GetAsyncKeyState(i32::from(VK_SHIFT)) < 0
                    && GetAsyncKeyState(i32::from(VK_F10)) < 0);
            let pointer = (GetCursorPos(&mut cursor) != 0).then_some(Point(cursor.x, cursor.y));
            Self { pointer, keyboard }
        }
    }
}

fn notification_rect(owner: HWND) -> Option<Bounds> {
    let identity = NOTIFYICONIDENTIFIER {
        cbSize: size_of::<NOTIFYICONIDENTIFIER>() as u32,
        hWnd: owner,
        uID: TRAY_ID,
        ..Default::default()
    };
    let mut rect = RECT::default();
    (unsafe { Shell_NotifyIconGetRect(&identity, &mut rect) } >= 0).then_some(Bounds(
        rect.left,
        rect.top,
        rect.right,
        rect.bottom,
    ))
}

fn monitor_work_area(point: Point) -> Option<Bounds> {
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    let monitor = unsafe {
        MonitorFromPoint(
            POINT {
                x: point.0,
                y: point.1,
            },
            MONITOR_DEFAULTTONEAREST,
        )
    };
    if monitor.is_null() || unsafe { GetMonitorInfoW(monitor, &mut info) } == 0 {
        return None;
    }
    let rect = info.rcWork;
    Some(Bounds(rect.left, rect.top, rect.right, rect.bottom))
}

struct Inner {
    owner: HWND,
    icon: HICON,
    created: u32,
    registered: bool,
    state: Option<MusicTaskbarState>,
    activate: Box<dyn Fn(Activation)>,
    pending_menu: Option<MenuRequest>,
}

impl Inner {
    fn data(&self) -> NOTIFYICONDATAW {
        NOTIFYICONDATAW {
            cbSize: size_of::<NOTIFYICONDATAW>() as u32,
            hWnd: self.owner,
            uID: TRAY_ID,
            ..Default::default()
        }
    }

    fn register(&mut self) {
        if self.owner.is_null() || self.icon.is_null() || self.registered {
            return;
        }
        let mut data = self.data();
        data.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP | NIF_SHOWTIP;
        data.uCallbackMessage = TRAY_CALLBACK;
        data.hIcon = self.icon;
        for (output, ch) in data.szTip.iter_mut().zip("TSUGI Kai".encode_utf16()) {
            *output = ch;
        }
        if unsafe { Shell_NotifyIconW(NIM_ADD, &data) } == 0 {
            return;
        }
        data.Anonymous = NOTIFYICONDATAW_0 {
            uVersion: NOTIFYICON_VERSION_4,
        };
        if unsafe { Shell_NotifyIconW(NIM_SETVERSION, &data) } == 0 {
            // Callback decoding deliberately supports only version 4.
            unsafe { Shell_NotifyIconW(NIM_DELETE, &data) };
            return;
        }
        self.registered = true;
    }

    fn unregister(&mut self) {
        if self.registered && !self.owner.is_null() {
            unsafe { Shell_NotifyIconW(NIM_DELETE, &self.data()) };
        }
        self.registered = false;
    }
}

// The approved ICO has alpha. Drawing it on a cleared 32-bit DIB keeps the
// native menu theme visible around the mark; no menu row is owner-drawn.
fn menu_bitmap(icon: HICON) -> HBITMAP {
    let (width, height) = unsafe { (GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON)) };
    if icon.is_null() || width <= 0 || height <= 0 {
        return null_mut();
    }
    let Some(bytes) = (width as usize)
        .checked_mul(height as usize)
        .and_then(|pixels| pixels.checked_mul(4))
        .filter(|bytes| *bytes <= isize::MAX as usize)
    else {
        return null_mut();
    };
    let info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB,
            ..Default::default()
        },
        ..Default::default()
    };
    unsafe {
        let dc = CreateCompatibleDC(null_mut());
        if dc.is_null() {
            return null_mut();
        }
        let mut pixels = null_mut();
        let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut pixels, null_mut(), 0);
        let mut drawn = false;
        if !bitmap.is_null() && !pixels.is_null() {
            // 32 bpp has no per-row padding. These bytes belong to the DIB.
            pixels.cast::<u8>().write_bytes(0, bytes);
            let previous = SelectObject(dc, bitmap);
            if !previous.is_null() && previous as usize != usize::MAX {
                drawn = DrawIconEx(dc, 0, 0, icon, width, height, 0, null_mut(), DI_NORMAL) != 0;
                let _ = SelectObject(dc, previous);
            }
        }
        let _ = DeleteDC(dc);
        if drawn {
            bitmap
        } else {
            if !bitmap.is_null() {
                let _ = DeleteObject(bitmap);
            }
            null_mut()
        }
    }
}

struct Popup {
    handle: HMENU,
    open_bitmap: HBITMAP,
}
impl Popup {
    fn create(items: &[Item], icon: HICON) -> Option<Self> {
        let handle = unsafe { CreatePopupMenu() };
        if handle.is_null() {
            return None;
        }
        let mut this = Self {
            handle,
            open_bitmap: null_mut(),
        };
        for item in items {
            let ok = match item {
                Item::Separator => unsafe { AppendMenuW(handle, MF_SEPARATOR, 0, null()) },
                Item::Action {
                    choice,
                    label,
                    enabled,
                } => {
                    let flags = MF_STRING | if *enabled { 0 } else { MF_GRAYED };
                    // AppendMenuW copies its input string.
                    unsafe { AppendMenuW(handle, flags, *choice as usize, wide(label).as_ptr()) }
                }
            };
            if ok == 0 {
                return None;
            }
        }
        let open = Choice::Open as u32;
        // The default label and its icon are independent; if bitmap setup
        // fails, Windows still presents a complete and usable text menu.
        let _ = unsafe { SetMenuDefaultItem(handle, open, 0) };
        let bitmap = menu_bitmap(icon);
        if !bitmap.is_null() {
            let item = MENUITEMINFOW {
                cbSize: size_of::<MENUITEMINFOW>() as u32,
                fMask: MIIM_BITMAP,
                hbmpItem: bitmap,
                ..Default::default()
            };
            if unsafe { SetMenuItemInfoW(handle, open, 0, &item) } != 0 {
                this.open_bitmap = bitmap;
            } else {
                let _ = unsafe { DeleteObject(bitmap) };
            }
        }
        Some(this)
    }
}
impl Drop for Popup {
    fn drop(&mut self) {
        unsafe {
            let _ = DestroyMenu(self.handle);
            if !self.open_bitmap.is_null() {
                let _ = DeleteObject(self.open_bitmap);
            }
        }
    }
}

pub(super) struct TrayMenu {
    inner: Box<RefCell<Inner>>,
    showing: Cell<bool>,
}

impl TrayMenu {
    pub(super) fn attach(activate: impl Fn(Activation) + 'static) -> Option<Self> {
        let instance = unsafe { GetModuleHandleW(null()) };
        if instance.is_null() {
            return None;
        }
        // LR_SHARED means the icon is owned by the module, not by this window.
        let icon = unsafe {
            LoadImageW(
                instance,
                1usize as *const u16,
                IMAGE_ICON,
                GetSystemMetrics(SM_CXSMICON),
                GetSystemMetrics(SM_CYSMICON),
                LR_SHARED,
            )
        } as HICON;
        let created = unsafe { RegisterWindowMessageW(wide("TaskbarCreated").as_ptr()) };
        if icon.is_null() || created == 0 {
            return None;
        }
        // A hidden top-level window receives Explorer's broadcast, unlike a
        // message-only window. It never has its own button on the taskbar.
        let owner = unsafe {
            CreateWindowExW(
                WS_EX_TOOLWINDOW,
                wide("STATIC").as_ptr(),
                null(),
                WS_POPUP,
                0,
                0,
                0,
                0,
                null_mut(),
                null_mut(),
                instance,
                null(),
            )
        };
        if owner.is_null() {
            return None;
        }
        let inner = Box::new(RefCell::new(Inner {
            owner,
            icon,
            created,
            registered: false,
            state: None,
            activate: Box::new(activate),
            pending_menu: None,
        }));
        let data = inner.as_ref() as *const RefCell<Inner> as usize;
        if unsafe { SetWindowSubclass(owner, Some(callback), SUBCLASS, data) } == 0 {
            unsafe { DestroyWindow(owner) };
            return None;
        }
        inner.borrow_mut().register();
        Some(Self {
            inner,
            showing: Cell::new(false),
        })
    }

    pub(super) fn is_registered(&self) -> bool {
        self.inner.borrow().registered
    }

    pub(super) fn publish(&self, state: Option<MusicTaskbarState>) {
        self.inner.borrow_mut().state = state;
    }

    pub(super) fn show(&self) -> Option<Command> {
        if self.showing.replace(true) {
            return None;
        }
        let request = self.inner.borrow_mut().pending_menu.take();
        let command = request.and_then(|request| self.choose(request));
        self.showing.set(false);
        command
    }

    fn choose(&self, request: MenuRequest) -> Option<Command> {
        let (owner, icon, state) = {
            let inner = self.inner.borrow();
            if !inner.registered || inner.owner.is_null() {
                return None;
            }
            (inner.owner, inner.icon, inner.state)
        };
        let explorer = notification_rect(owner);
        let anchor = resolve_anchor(request.keyboard, request.pointer, explorer)?;
        let placement = place(anchor, monitor_work_area(anchor.monitor_point()));
        let excluded = match anchor {
            Anchor::Icon(rect) => Some(TPMPARAMS {
                cbSize: size_of::<TPMPARAMS>() as u32,
                rcExclude: RECT {
                    left: rect.0,
                    top: rect.1,
                    right: rect.2,
                    bottom: rect.3,
                },
            }),
            Anchor::Pointer(_) => None,
        };
        let popup = Popup::create(&menu(state), icon)?;
        let horizontal = if placement.right_aligned {
            TPM_RIGHTALIGN
        } else {
            0
        };
        let vertical = if placement.bottom_aligned {
            TPM_BOTTOMALIGN
        } else {
            0
        };
        // Do not hold a RefCell borrow during the nested Windows menu loop.
        // SetForegroundWindow and the subsequent WM_NULL make click-away work.
        let selected = unsafe {
            SetForegroundWindow(owner);
            let result = TrackPopupMenuEx(
                popup.handle,
                TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON | horizontal | vertical,
                placement.point.0,
                placement.point.1,
                owner,
                excluded.as_ref().map_or_else(null, |params| params),
            );
            PostMessageW(owner, WM_NULL, 0, 0);
            result
        };
        let choice = Choice::from_id(selected as u32);
        if matches!(choice, Some(Choice::Open)) {
            return Some(Command::Open);
        }
        if matches!(choice, Some(Choice::Exit)) {
            return Some(Command::Exit);
        }
        let current = self.inner.borrow();
        unsafe { Shell_NotifyIconW(NIM_SETFOCUS, &current.data()) };
        dispatch(choice?, state, current.state).map(|(epoch, action)| Command::Media(epoch, action))
    }
}

impl Drop for TrayMenu {
    fn drop(&mut self) {
        let inner = self.inner.get_mut();
        let owner = inner.owner;
        if !owner.is_null() {
            inner.unregister();
            unsafe {
                RemoveWindowSubclass(owner, Some(callback), SUBCLASS);
                DestroyWindow(owner);
            }
        }
    }
}

unsafe extern "system" fn callback(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    data: usize,
) -> LRESULT {
    // All callbacks and publishers run on the GUI thread. Drop removes the
    // subclass before freeing the heap allocation, so this pointer stays valid.
    let cell = unsafe { &*(data as *const RefCell<Inner>) };
    if let Ok(mut inner) = cell.try_borrow_mut() {
        if message == inner.created {
            inner.pending_menu = None;
            inner.registered = false;
            inner.register();
            if !inner.registered { (inner.activate)(Activation::Unavailable); }
        } else if message == WM_NCDESTROY {
            inner.unregister();
            inner.owner = null_mut();
            unsafe { RemoveWindowSubclass(hwnd, Some(callback), SUBCLASS) };
        } else if message == TRAY_CALLBACK
            && (((lparam as usize) >> 16) & 0xffff) == TRAY_ID as usize
        {
            let activation = match (lparam as u32) & 0xffff {
                NIN_SELECT | KEY_SELECT => Some(Activation::Open),
                WM_CONTEXTMENU => {
                    // For a version-4 context notification wParam is undefined.
                    // Capture the real pointer before handing off to Tao so it
                    // cannot drift while the user event is waiting to run.
                    inner.pending_menu = Some(MenuRequest::capture());
                    Some(Activation::Menu)
                }
                _ => None,
            };
            if let Some(action) = activation {
                (inner.activate)(action);
            }
            return 0;
        }
    }
    unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetMenuDefaultItem, GetMenuItemCount, GetMenuItemInfoW,
    };

    #[test]
    fn native_menu_keeps_open_as_default_without_a_bitmap() {
        let popup = Popup::create(&menu(None), null_mut()).expect("native Windows popup");
        assert_eq!(unsafe { GetMenuItemCount(popup.handle) }, 3);
        assert_eq!(
            unsafe { GetMenuDefaultItem(popup.handle, 0, 0) },
            Choice::Open as u32
        );
        let mut item = MENUITEMINFOW {
            cbSize: size_of::<MENUITEMINFOW>() as u32,
            fMask: MIIM_BITMAP,
            ..Default::default()
        };
        assert_ne!(
            unsafe { GetMenuItemInfoW(popup.handle, Choice::Open as u32, 0, &mut item) },
            0
        );
        assert!(item.hbmpItem.is_null());
    }
}
