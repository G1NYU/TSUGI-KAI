# TSUGI pictorial mark refinement

This is a geometry refinement of the approved December 5 web mark, not a new identity. The canonical vector remains `packages/web/src/assets/design/tsugi-pictorial-mark.svg`. The coral `#FF6B5E`, ink `#0B0D12`, cream `#F5E7CF`, sharp corners, square silhouette and transparent cut stay. The wordmark is unchanged.

- The painted exterior has matching 4-unit insets on the 100-unit square (previously 0.75). The component retains its existing 28 CSS-pixel box.
- The parallel diagonal edges run at about 60° and leave a continuous transparent gap of approximately 9.5 units (previously 4.4), measured perpendicular to the cut. The seam at mid-height moves from x=40.5 to x=47 to rebalance the shapes without making them mirror images.
- The cream boundary is 3.2 units (previously 2.5), approximately 0.9 CSS pixels at the regular 28-pixel display size. No new backing fill, effect, radius or SVG dependency is introduced.

Compare source vectors at 16, 24, 28 and 48 px on dark and light fills. The production Reader settings browser test checks raster geometry against the actual loaded SVG and preserves the Backup label spacing, menu focus and accessible behavior across 390–1440 px. Browser evidence does not substitute for a native Windows installer test.

## Windows app icon

The approved vector now also supplies the native Windows app icon. Regenerate the desktop SVG and multi-size PNG-backed ICO together with `python3 packages/desktop/scripts/update-tsugi-icon.py` (Inkscape required for regeneration only). The frames are 16, 20, 24, 28, 32, 40, 48, 64, 96, 128 and 256 px and retain the transparent cut. The existing executable resource, window/taskbar handles and Inno Setup already consume this ICO; the desktop and Start Menu shortcuts still point to the first icon in `Tsugi.exe`. No Windows application IDs, installation paths, or macOS/Linux package assets changed.

## Discord activity badge

Discord uses a separate PNG made from the same vector, with extra transparent inset for the circular crop. See [the pinned activity badge and acceptance checks](../discord-rich-presence.md#the-small-tsugi-mark). It does not replace the Windows ICO or any media cover.
