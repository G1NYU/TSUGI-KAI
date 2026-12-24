# Windows acceptance preflight: Music and Reader navigation

This is verification, not publication. The Windows job for
[a6f8925](https://github.com/G1NYU/TSUGI/commit/a6f8925b828566447b501884e31b1915cc74a1b6)
[passed](https://github.com/G1NYU/TSUGI/actions/runs/47692681861) shell compilation,
floating-player bridge tests, scoped discography pagination and MusicBrainz client
tests. It did not stage a matching runnable candidate. Browser tests use a
synthetic native fixture and are not Windows/WebView2 acceptance.

The old portable evaluation pins base `ba5cc360cc138f5cebe25ec3ec555242dca03589`.
At a6f8925 exactly 343 paths differ and 11 fall outside its current allowlist;
this includes the changed main IPC/shell sources, `bridge.js`, `core/src/lib.rs`,
`musicbrainz.rs`, `youtube_pages.rs`, the validation workflow and four new
documents. Existing exact pins still match, but they do not prove compatibility
with these other changes. Do not waive the guard or reuse that archive as the
matching test candidate.

Use the documented [bundled Windows source staging](windows-development.md#local-watch-acceptance-before-packaging)
in a clean Windows x64 environment, with the exact source SHA and pinned provider
tools. For Reader, compile the pinned launcher with JDK 21 from the same
source tree and include the reviewed runtime-fetch setup used by the unified
Windows workflow. Validate the pinned runtime in a separate clean temp directory.
Do not place user data, account secrets, or the optional downloaded Reader
runtime inside a distributable package. For a test artifact, use an independently
rebuilt/verified Windows evaluation rather than the incompatible pinned archive;
retain the existing checklist, integrity and publication boundaries.

The [disposable staging helper](../packages/desktop/scripts/stage-navigation-candidate.ps1)
uses the same pinned inputs. On PowerShell 7 with the checkout clean, set
`$checkoutSha = (git rev-parse HEAD).Trim()` and choose a new destination
outside the checkout. Use the script with `-ExpectedCommit $checkoutSha`,
`-Destination <new-directory>`, and optional `-WhatIf` for preflight only.
The staged manifest `NAVIGATION-BUILD-INFO.json` includes the expected revision
and hashes of the checked binaries and key runtime assets. It does not create an
archive, launch the app, or release anything. The Windows syntax job is validation only. Building and launching the exact candidate is separate.

For the native session, record the source SHA, WebView2 version, app and Reader
runtime versions once. Use a disposable portable data root and authorized test
sources. Batch these acceptance cases:

1. Float a playing Music track, open its artist, return, then open its album.
   Verify the exact original catalogue source, keyboard focus, compact layout,
   correct detached-window behavior, and no playback restart. Repeat with a
   source lacking verified artist or album links.
2. Open the album’s **Collection details & sources**, try a known exact
   MusicBrainz album and an ambiguous result, and cancel a slow lookup with Back.
   The result identifies a group only. Retain the original art and playback
   source; no stale results should show on the next page.
3. In Reader, resume an alternate scanlation at its reported saved page, switch
   chapters without marking unread pages read, and repeat with a failed save or
   unavailable next chapter. Check scroll/single/spread, RTL/LTR, keyboard
   repeat suppression, and focus returning to the exact chapter row. Repeat in
   an eligible local comic and a permitted remote source; preserve Music audio.

Do not mark MN5, MN6, MN11 or RN6 accepted based only on native CI.

## Branch-only evaluation artifact

The **TSUGI Navigation Windows Candidate** workflow uses a fresh checkout of
the exact development revision. It archives the staged files, downloads the
result, and checks its SHA-256, source revision, selected runtime hashes and
portable marker. It creates no GitHub release, performs no install or update,
and retains its evaluation artifact for seven days. The source-stage proof
does not replace the physical session above or the full release gate.

### Verified baseline and the next exact build

The [6c563e6 evaluation](https://github.com/G1NYU/TSUGI/actions/runs/47697780898/artifacts/16007613427)
passed source SHA, archive download and runtime checksum validation. It is a
usable earlier checkpoint for Reader and the native Music floating-player
path; it is not the build for later Eclipse navigation or exact MusicBrainz
credits and editions. Rebuild the accumulated branch revision before making
claims about those features in WebView2.

On the fresh revision, start Music, open a provider-backed album from the
floating player and verify the same playback session stays active. Try a
native YouTube Music track and an Eclipse track with a known source-scoped link.
Check that a disconnected source and a track without verified links do not
offer or silently redirect that navigation. Then use **Shift+Left/Right**
in Reader to change chapters and plain arrows to turn pages, with normal and
right-to-left reading modes. Back should restore the correct chapter row.

The [1d540c8 evaluation](https://github.com/G1NYU/TSUGI/actions/runs/47701099005/artifacts/16009357456)
also passed source SHA, archive download and runtime checksums. The keyboard
follow-up adds one local UI test: open **Track details** from a track menu and
press Escape. Focus should return to that menu's trigger or the track row,
ready for the next key. The floating-player and Reader test cases are unchanged.

The [c637dc9 exact-source evaluation](https://github.com/G1NYU/TSUGI/actions/runs/47702939979)
covers Escape returning from Track details to the original menu trigger.
The MN9 follow-up needs a fresh matching evaluation. In **Music → Search**,
submit a term, clear the textbox, type part of that term, and select the
suggested match. It should use only previously submitted terms for the
current source. **Clear recent searches** should return focus to Search.
Closing the app should forget the terms. The floating-player, live
MusicBrainz and Reader tests above remain unchanged.
