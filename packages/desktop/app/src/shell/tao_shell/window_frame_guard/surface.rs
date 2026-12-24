use std::cell::Cell;
use std::ffi::c_void;
use std::ptr::{null, null_mut};

use windows::core::w;
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, SIZE, WPARAM};
use windows_sys::Win32::Graphics::Gdi::{
    BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BLENDFUNCTION, COLORONCOLOR, CreateCompatibleDC,
    CreateDIBSection, DIB_RGB_COLORS, DeleteDC, DeleteObject, HDC, HGDIOBJ, SRCCOPY, SelectObject,
    SetStretchBltMode, StretchBlt,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetCapture, ReleaseCapture, SetCapture};
use windows_sys::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, HTCLIENT, IsZoomed, MA_NOACTIVATE, PostMessageW, SC_CLOSE,
    SC_MAXIMIZE, SC_MINIMIZE, SC_RESTORE, SW_SHOWNOACTIVATE, ShowWindow, ULW_ALPHA,
    UpdateLayeredWindow, WM_CAPTURECHANGED, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MOUSEACTIVATE,
    WM_NCHITTEST, WM_SYSCOMMAND, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
};

use super::{Bounds, Frame};

pub(super) struct Surface {
    window: HWND,
    // The popup is destroyed before the subclass's input context is dropped.
    _input: Box<Caption>,
}

#[derive(Clone, Copy)]
struct CaptionLayout {
    width: i32,
    scale: f64,
}

impl CaptionLayout {
    fn px(self, value: f64) -> i32 {
        (value * self.scale).round() as i32
    }

    fn button(self, x: i32, y: i32) -> Option<usize> {
        if y < self.px(4.) || y >= self.px(36.) {
            return None;
        }
        let left = self.width - self.px(148.);
        (0..3).find(|index| {
            let from = left + self.px(48. * *index as f64);
            let until = left + self.px(48. * *index as f64 + 44.);
            (from..until).contains(&x)
        })
    }
}

struct Caption {
    parent: HWND,
    layout: CaptionLayout,
    pressed: Cell<Option<usize>>,
}

impl Surface {
    pub(super) fn show(
        parent: HWND,
        frame: &Frame,
        target: Bounds,
        source_scale: f64,
        target_scale: f64,
    ) -> Option<Self> {
        let source_layout = CaptionLayout {
            width: frame.size.cx,
            scale: source_scale,
        };
        let target_layout = CaptionLayout {
            width: target.width(),
            scale: target_scale,
        };
        let from = (source_layout.px(148.), source_layout.px(44.));
        let to = (target_layout.px(148.), target_layout.px(44.));
        if frame.size.cx <= from.0
            || frame.size.cy <= from.1
            || target.width() <= to.0
            || target.height() <= to.1
        {
            return None;
        }
        let source = Dib::new(frame.size.cx, frame.size.cy)?;
        let dest = Dib::new(target.width(), target.height())?;
        // The size in Frame is checked against the decoded byte count before construction.
        unsafe {
            std::ptr::copy_nonoverlapping(
                frame.bgra.as_ptr(),
                source.pixels.cast(),
                frame.bgra.len(),
            )
        };
        let (sw, sh) = (frame.size.cx, frame.size.cy);
        let (dw, dh) = (target.width(), target.height());
        let painted = unsafe {
            SetStretchBltMode(dest.dc, COLORONCOLOR);
            // Keep the titlebar strip and only scale the content. The caption artwork
            // stays anchored to the target right edge and aligned with its native buttons.
            StretchBlt(
                dest.dc,
                0,
                to.1,
                dw,
                dh - to.1,
                source.dc,
                0,
                from.1,
                sw,
                sh - from.1,
                SRCCOPY,
            ) != 0
                && StretchBlt(
                    dest.dc,
                    0,
                    0,
                    dw - to.0,
                    to.1,
                    source.dc,
                    0,
                    0,
                    sw - from.0,
                    from.1,
                    SRCCOPY,
                ) != 0
                && StretchBlt(
                    dest.dc,
                    dw - to.0,
                    0,
                    to.0,
                    to.1,
                    source.dc,
                    sw - from.0,
                    0,
                    from.0,
                    from.1,
                    SRCCOPY,
                ) != 0
        };
        if !painted {
            return None;
        }
        // A child here would still lose pixels when DWM scales/crops the old parent frame.
        // This is an owned, non-activating top-level window, not a second application window.
        let window = unsafe {
            CreateWindowExW(
                WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
                w!("STATIC").as_ptr(),
                null(),
                WS_POPUP,
                target.left,
                target.top,
                dw,
                dh,
                parent,
                null_mut(),
                null_mut(),
                null(),
            )
        };
        if window.is_null() {
            return None;
        }
        let surface = Self {
            window,
            _input: Box::new(Caption {
                parent,
                layout: target_layout,
                pressed: Cell::new(None),
            }),
        };
        let input = (&*surface._input as *const Caption) as usize;
        let position = POINT {
            x: target.left,
            y: target.top,
        };
        let size = SIZE { cx: dw, cy: dh };
        let zero = POINT::default();
        let blend = BLENDFUNCTION {
            BlendOp: 0,
            BlendFlags: 0,
            SourceConstantAlpha: 255,
            AlphaFormat: 0,
        };
        unsafe {
            if SetWindowSubclass(window, Some(caption_proc), 1, input) == 0
                || UpdateLayeredWindow(
                    window,
                    null_mut(),
                    &position,
                    &size,
                    dest.dc,
                    &zero,
                    0,
                    &blend,
                    ULW_ALPHA,
                ) == 0
            {
                return None;
            }
        }
        Some(surface)
    }

    pub(super) fn reveal(&self) {
        unsafe {
            ShowWindow(self.window, SW_SHOWNOACTIVATE);
        }
    }

    pub(super) fn accepts_press(&self) -> bool {
        self._input.pressed.get().is_some()
    }
}

impl Drop for Surface {
    fn drop(&mut self) {
        unsafe {
            if GetCapture() == self.window {
                ReleaseCapture();
            }
            DestroyWindow(self.window);
        }
    }
}

unsafe extern "system" fn caption_proc(
    hwnd: HWND,
    message: u32,
    wp: WPARAM,
    lp: LPARAM,
    _id: usize,
    data: usize,
) -> LRESULT {
    // All popup messages run on the UI thread; Surface owns the context.
    let caption = unsafe { &*(data as *const Caption) };
    let button = || {
        caption
            .layout
            .button(lp as i16 as i32, (lp >> 16) as i16 as i32)
    };
    match message {
        WM_MOUSEACTIVATE => return MA_NOACTIVATE as isize,
        WM_NCHITTEST => return HTCLIENT as isize,
        WM_LBUTTONDOWN => {
            if let Some(index) = button() {
                caption.pressed.set(Some(index));
                unsafe {
                    SetCapture(hwnd);
                }
            }
            return 0;
        }
        WM_LBUTTONUP => {
            let previous = caption.pressed.take();
            unsafe {
                if GetCapture() == hwnd {
                    ReleaseCapture();
                }
            }
            if let Some(index) = previous.filter(|&index| button() == Some(index)) {
                let command = match index {
                    0 => SC_MINIMIZE,
                    1 if unsafe { IsZoomed(caption.parent) } != 0 => SC_RESTORE,
                    1 => SC_MAXIMIZE,
                    _ => SC_CLOSE,
                };
                unsafe {
                    PostMessageW(caption.parent, WM_SYSCOMMAND, command as usize, 0);
                }
            }
            return 0;
        }
        WM_CAPTURECHANGED => {
            caption.pressed.set(None);
        }
        _ => {}
    }
    unsafe { DefSubclassProc(hwnd, message, wp, lp) }
}

struct Dib {
    dc: HDC,
    bitmap: HGDIOBJ,
    original: HGDIOBJ,
    pixels: *mut c_void,
}

impl Dib {
    fn new(width: i32, height: i32) -> Option<Self> {
        let dc = unsafe { CreateCompatibleDC(null_mut()) };
        if dc.is_null() {
            return None;
        }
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
        let mut pixels = null_mut();
        let bitmap =
            unsafe { CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut pixels, null_mut(), 0) };
        let original = if bitmap.is_null() {
            null_mut()
        } else {
            unsafe { SelectObject(dc, bitmap) }
        };
        if bitmap.is_null() || pixels.is_null() || original.is_null() {
            unsafe {
                if !bitmap.is_null() {
                    DeleteObject(bitmap);
                }
                DeleteDC(dc);
            }
            return None;
        }
        Some(Self {
            dc,
            bitmap,
            original,
            pixels,
        })
    }
}

impl Drop for Dib {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.dc, self.original);
            DeleteObject(self.bitmap);
            DeleteDC(self.dc);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn caption_uses_each_button_not_the_gutters_at_both_dpi_levels() {
        for scale in [1., 1.25, 1.5, 2.] {
            let layout = CaptionLayout { width: 1361, scale };
            for index in 0..3 {
                assert_eq!(
                    layout.button(
                        1361 - layout.px(148.) + layout.px(48. * index as f64 + 22.),
                        layout.px(20.)
                    ),
                    Some(index)
                );
            }
            assert_eq!(layout.button(1361 - layout.px(102.), layout.px(20.)), None);
            assert_eq!(layout.button(1360, layout.px(20.)), None);
            assert_eq!(layout.button(1361 - layout.px(30.), layout.px(38.)), None);
        }
    }
}
