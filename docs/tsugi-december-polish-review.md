# December interface polish: review and release gate

Baseline: `ce627c81bfef9dcfb0991ec924fdd4727db9ce27`. This pass uses the maintainer's two settings screenshots and the existing, approved TSUGI compositions. No changes to profiles, media ownership, playback or read progress, provider identity, package guards, or app-wide geometry.

## Changes and rationale

- **Operate (Watch, settings, Vault):** sliders always mean the current workspace or player settings; the gear means App settings. Existing labels, navigation and focus destinations stay in place. The selected/resumable Watch episode action and live Vault percentage use the saved accent; completed and inactive states are not recolored.
- **Read (manga/Books):** a small accent distinguishes the resumable chapter caption. Scanlator, downloaded, and completed details keep their own visual weight. Books inherits the shared icons; no new accent behind the reading material.
- **Experience (Music):** only the active, timed lyric uses a light blend of accent and foreground; manual and estimated reading modes keep their existing treatment. Gallery, Junction, Nocturne and OFFCUT retain their composition and typography. Ferric, Glass and Splice share the same bounded native selection enum in the detached player as in the main window (Wave remains the default).

## Rendered evidence and checks

- Matched baseline and candidate Home, Read, App settings, Music and Vault at 390, 768, 1024 and 1440 px; no document overflow. Walked connected and standalone Watch, Anime and streaming hubs, reader-to-books and settings, keyboard settings/shortcuts, Vault transfer and import, and lyrics under Chromium fixtures. Checked short-window navigation, visible focus, modal backdrop and reduced-motion behavior without changing approved layouts.
- Captured both icon levels in Watch and Reader at 1440 and 390 px and opened each destination. Exercised resumable Watch and Reader rows, a timed Music lyric and an actual transfer fixture at the same four widths; checked all 144 saved palette/accent pairs on the affected label surfaces. Minimum tested contrast: 4.64:1.
- The 340 px detached entry point renders each new theme, shows elapsed/total correctly and does not create an audio engine or meter. Rust's exact enum fixture retains rejection of unrecognized values. Native compilation and actual WebView2 behavior are Windows gates, not browser claims.
- The release-candidate unit set passed locally (742). Main Windows packaging still requires the existing original browser and native checks, clean install/uninstall and upgrade verification, and exact installer round-trip. Synthetic evidence is not final installed visual approval or live service verification.

## Release and rollback

Do not publish without the verified candidate and installed Windows acceptance. Preserve prior installer/release assets. Users testing rollback to v0.1.16 should export a portable backup from v0.1.16 **before** switching to newly added palette or accent IDs, because the older backup reader does not know those IDs. Keep original mascot files separately; imported mascot images are on-device and not built into portable backups or the public installer.
