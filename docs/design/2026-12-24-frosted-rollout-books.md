# December 24 — Frosted Glass rollout and Books hero

Source-only follow-up on public v1.0.8. Build on the clean reviewed add-on, AIO visual, Classic clear glass, final Frosted Glass seam, and Music navigation/playlist patches, excluding the cancelled Spotlight redesign. Do not package until the combined Windows gates pass.

## Acceptance

- The approved 1944 × 309 in-app floating Music player is the first-launch default. The one-time rollout intentionally updates the surface, transport, seek and volume themes for existing profiles too, removing the previous seek color so the reference's white fill is used. Retain the unrelated motion and mascot preferences, library data, and playback state. After the rollout, subsequent choices persist across restarts.
- Announce the change once on the first visible mini-player. Keep the notification dismissible and clear of native caption controls at compact widths. No modal, automatic playback, or notification while the user is in another hub.
- Regular Books shares Manga's integrated full-bleed Reader header and hero. Preserve import, search, settings, resume, title cycling, cards, and local identity. Render the same backdrop/cover geometry before an image decodes or on failure. Never insert an unrelated illustration or the retired framed hero. Respect reduced transparency and forced colors.

## Two Impeccable passes

**Pass 1 (Experience + Operate):** compared the actual running Books landing with Manga at 2560×1440 and 440×850. Exercised empty and populated library, held artwork request, decode, failure, title switch, search, keyboard settings, Frosted default migration, later choices, and expanded player. Identified desktop Books header stacking, compact introduction overlap with window controls, and an unreadable headline on a bright imported Studio palette. Repaired the responsible shared layout/tone rules and the compact notification; no broad restyle.

**Pass 2 (Operate + harden):** rerendered both widths, aligned 350px Books search and adjacent settings in one equal-height 48px desktop row with 8px gap; compact wraps intentionally. Confirmed neutral fallback, decoded cover projection and error maintain the same hero geometry, readable imported appearance, and keyboard focus. Fresh Frosted glass panel at 2048×1124 measures exactly 1944×309, matching the supplied reference to mean absolute RGB difference below 0.008 levels out of 255 per channel. Verified the full 2560×1440 and compact flow, dismissible announcement below native controls, and measured mini-player inset. Existing layout/transport tests cover 2048, 2560, 440 and 390 widths, raster glass transmission and seam, keyboard seek/volume, queue and expanded player.

## Verification scope

All screenshots are app-rendered fixture content. Tests use synthetic metadata, not protected music streams. The pinned restricted ebook engine and isolated novel worker are prepared through the existing project scripts. Full Windows/WebView2 install/upgrade and actual provider playback remain separate gates; no installer or release is queued.

Combined native release acceptance: on a disposable installed v1.0.8 profile, seed legacy Music visuals, a playlist and an unrelated accent; upgrade the exact candidate. Verify that the detached Music window receives the new snapshot (including typed Frosted seek, transport, surface and volume preferences), retains live seek/volume commands, and subsequently keeps explicitly changed choices after restart. Migration and notice markers are installation-local, not portable preferences.
