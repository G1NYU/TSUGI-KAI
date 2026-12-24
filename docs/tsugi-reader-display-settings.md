# Manga reader display controls

## Reference and scope

The maintainer’s reader screenshot shows per-series paged/long-strip modes, rotation and a dedicated custom-filter tab. Mihon’s [reading modes](https://github.com/mihonapp/mihon/blob/0ea2a8a7f971fa198f2cc0d36213de57dedb4430/app/src/main/java/eu/kanade/tachiyomi/ui/reader/setting/ReadingMode.kt), [in-reader settings](https://github.com/mihonapp/mihon/blob/0ea2a8a7f971fa198f2cc0d36213de57dedb4430/app/src/main/java/eu/kanade/presentation/reader/settings/ReaderSettingsDialog.kt), and [viewer controls](https://github.com/mihonapp/mihon/blob/0ea2a8a7f971fa198f2cc0d36213de57dedb4430/app/src/main/java/eu/kanade/tachiyomi/ui/reader/viewer/webgpu/WebGpuViewerSettings.kt) informed the behavior. TSUGI retains its existing UI, theme, source/edition identity, chapter ordering, progress handling and keyboard bindings. No Android code or art was copied.

## Use

- **Pages**: scroll in a continuous strip with no gap or set a 4–48 px gap. **Single → Top to bottom** pages with the existing Scroll up/down key bindings (normally ↑/↓). Horizontal modes keep LTR/RTL. **Spread → Pages per spread** controls two or three pages, or fits to the window: three at 1200px and up, two from 720px, one below. An explicit three-page layout stays selected when a narrow window temporarily displays a single page. Spreads can leave the chapter’s first page alone and preserve the subsequent grouping across seeks and reloads.
- **Rotate page artwork**: original, 90°, 180°, 270° in paged modes. The desktop window is never rotated or locked, and long-strip images never rotate.
- **Controls → Page-edge clicks**: optional page turns at the outside 30% of each edge in paged modes. Horizontal turns respect RTL, vertical turns follow top/bottom, the center stays inert, and settings/retry controls are unaffected.
- **Page filters**: brightness, contrast, grayscale and invert are applied only to the images and can be reset independently. Nothing is written to the image files.
- Keep global defaults in **Read → Settings → Reader**. In the chapter's settings, **Use settings for this title** saves the entire layout against the exact edition, and **Reset to global settings** removes that override. The new controls are local, not part of existing v1/v2 portable settings archives. Restoring those archives retains these local controls and the existing per-title records. The inspector remains on the right at desktop widths and becomes a bottom drawer in a narrow window.

Not included in this pass: Android-only orientation locks, a GPU viewer, automatic margin cropping or splitting a single scanned spread into two image files. These are separate from grouping existing page images; indiscriminate cropping can damage seamless vertical chapters.

## Reading position and failed pages

Resizing a paged spread never changes the saved leading page. While that chapter is open, later positions cannot be saved beyond a page that hasn't actually rendered. Turning past a failed image remains possible, but reopening leads back to the last safe position instead of treating the missing page as read. Retry the failed page to resume normal progress.

## Verification

The integrated `verifyReaderDisplayBrowser` fixture exercises actual page turns, clicks and image geometry at desktop and compact widths, two- and three-page RTL ordering with adaptive resizing, cover pairing, filters, strip spacing, persisted title isolation and unmodified defaults. Unit coverage includes old schema compatibility, key behavior and spread boundaries. The failed-middle-page fixture checks reopen, retry, resize without an extra save, and no false completion. Real Windows DPI/installed-reader and live source review remain separate from fixture validation.
