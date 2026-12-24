## v0.1.20 cumulative Windows candidate — 2026-12-08

- Baseline is the development head after published v0.1.19. It includes local TTF/OTF subtitle imports (device-local, verified in Windows libmpv), Reader **Jump to current** (exact open chapter and focus, same reading session), and the imported-playlist Shuffle regression check. The earlier font-only candidate did not include this Reader change.
- Music: all eight approved seek themes and the detached player carry the chosen color, including the playhead before progress is visible. The appearance panel previews the exact theme without creating a second slider. Imported Studio layouts keep their original native seek control and now use the same custom color. Wave remains the default; Reset to theme clears the shared override. Splice keeps long timestamps within a narrow window; forced colors preserve system contrast.
- Verified on the rendered Chromium Music and detached entry points with fixture audio, exact saved color, reset, keyboard controls, unchanged playback ownership, and imported Studio. Pinned Windows packaging and exact artifact checks remain separate. This does not publish a stable release.

### Visual review

- Followed the approved Welcome, media workspaces, and player compositions. The review used the existing TSUGI tokens and measured renders at 390, 768, 1024, and 1440 CSS pixels rather than restyling the app around one report.
- Walked Welcome and personalization, App Settings and portable backup, Watch's catalogue/profile/selector flows, Music transport and settings, Reader and its settings, and Vault entry and transfer controls. Kept the shared header, rails, palette and approved player layouts. Fixed the inherited Home scroll offset in media workspaces, the checkbox/label layout across App Settings, the duplicate backup heading, and generic browser file/meter styling inside Music settings.
- Reader resume and source continuity, Watch's artwork boundary, narrow/keyboard interactions, and playback-preserving navigation remain in the integrated browser suites. Provider fixtures do not establish signed-in behavior or certify physical Windows/WebView2 appearance and DPI.
