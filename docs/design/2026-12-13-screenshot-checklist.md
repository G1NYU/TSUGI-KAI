# December 13 screenshot checklist

The accepted window-resize repair is the base. Its [verified Windows x64 test installer](https://github.com/G1NYU/TSUGI/actions/runs/49098822098/artifacts/16671315713) is separate. This checklist covers the follow-up UI candidate, not a public release.

| Screenshot | Requirement | Current evidence |
| --- | --- | --- |
| 01 | Pixel: centered LED columns with custom color and real reactive playback | Direct implementation from the supplied image. The compact LED preview uses the same centered columns and selected color as the player. |
| 02 | Keep the cinematic connected Home layout | Sidebar, full-bleed art, Home shelf alignment and playback structure retained in browser fixtures. |
| 03 | Live TV: give the channel rail and viewing area sensible proportions | Browser fixture verified guide, groups, keyboard selection and a virtualized 155-channel directory with jumps across pages. |
| 04 | Bring Reader's approved outlined Search treatment to AMVs | Compared the rendered resting and focused control; browser checks confirm a single focus outline, a 44 px action, and keyboard submission. Reader and global Ctrl+K remain unchanged. |
| 05 | Live TV: make the viewing stage useful without stretching the logo | Browser fixtures verified programme art, channel-only art, missing/broken art, narrow disclosure and dock geometry. Native playback acceptance is separate. |
| 06 | Give Home content room beside the sidebar | Browser measurements: connected Home 48 px at 2048 px in LTR and RTL; standalone Home has 64 px without changing its layout. |
| 07 | AMVs: featured edit, compact choices, useful saved archive | Combined browser checks passed at compact and wide sizes, including opt-in, search states, keyboard, saving, filtering and profile isolation. Captured the actual starter artwork at 390, 1024, 1440 and 2048 px. |
| 08 | Replace the Ethereal Phantom setting with Wave Line | Existing `phantom` storage remains readable, with Wave Line in the theme list. |
| 09 | Wave Line: straight remaining track, motion only on the played part, flat on pause | Direct implementation from the supplied image: the wave blends into a short straight join at the exact playhead. The entire played line goes straight on pause or reduced motion. |

The earlier integrated standalone bundle passed TypeScript, targeted ESLint, 140 unit tests, and ten focused Chromium suites covering AMVs, both Watch layouts, Search, Live TV, Music, Track Radio, and Reader. The final seek-bar refinements then passed a fresh production build, TypeScript, ESLint, and the full Music reactivity and player-layout suites. Compared the actual settings preview, playing wave, and paused rail with the supplied screenshots. Browser checks are fixture-based, not proof of live WebView2 painting or provider playback. Retain the accepted local AMV thumbnail fallback, both Watch destinations, Search and Track Radio. No Windows package is built from this candidate yet. Check the exact combined source on Windows and verify physical resize again before accepting the follow-up. The earlier minor transient edge strip was not addressed by these UI changes.

## Movies Hub minimize latency

In two prior wide Windows replays of the same executable, the guard-disabled lane had median minimize latencies of 52 and 62 ms. The frame-capture lane measured 163 and 168 ms and reached 329 ms. These measurements run from the renderer's minimize IPC to the first recorded native iconic frame, not the end of the Windows animation. The Window FrameGuard no longer requests a preview for minimize, and pending covers are canceled before passing the command through to Windows. Maximize and windowed restore keep their existing cover, and taskbar restore uses the normal synchronous WebView size handling. The Windows replay now checks prompt minimize separately from caption visibility and restored layout.

## Combined polish acceptance

- Music and Reader: compared real rendered components before and after the Uizze and Impeccable passes. Larger title and chapter type, consistent shelf gaps, and keyboard focus at 1440, 768 and 480 px. Fixture artwork is not a live-provider check. Playwright CLI's daemon could not bind a local socket in the test environment; the standalone Playwright renderer produced the captures.
- Discover and Theme Videos: both collection shelves have independent previous/next actions, native scrolling, and an edge fade that clears at the end. Keyboard and hover offer the same play action; turning on Reduced Motion disables lift and press transforms. The Track Radio preview still collapses to three tracks. The clip owns playback through pause and relinquishes it on Stop or leaving Videos without restarting or replacing the paused music queue.
- Library and Stories: folder/source actions stay compact and trailing-aligned. Collection details and sources sit side by side at desktop widths and stack when space is limited. One or two Stories resume cards use the available width rather than reserving an empty third slot. The two-card test also checks the actual second title's playback position.
- Resume artwork: Movies & TV, Stories, manga and ebooks use a slim theme-accent line at the lower image edge. Measured chapters, timecodes and ebook position are unchanged. A source that has only a chapter identifier and no measured total does not get a fabricated percent.
- AMVs: at large sizes, the Still Here lead and stacked Play card must finish on the same baseline within one physical CSS pixel. The test reproduces the mismatch on the previous tree and checks the current alignment, caption containment, and compact stack at 2048, 1440, 1024 and 390 px.

Before queueing, compare the rendered screenshots against the requested geometry, not just snapshots of the main view. For card edges and spacing, add measured assertions at the user's width and at the compact breakpoint. Exercise idle and active, hover, keyboard focus, and paused states as applicable. Run the existing release checks and keep native Windows and browser evidence separate.

## Follow-up markup: AIO sign-in and INK search

| Marked area | Pass condition |
| --- | --- |
| AIO sign-in top-left controls | Reuse the supplied Streaming hubs masthead: real Tsugi wordmark, small Watch › AIOStreams breadcrumb, single translucent bar; do not retain the old category tile strip. |
| AIO sign-in top-right controls | Keep Updates and App settings visible and functional as unboxed actions. Keep the 36 px Windows control strip independent. |
| AIO profile square | Keep the Watch rail avatar silhouette (rounded corners at 30%), the visible name, and a matching keyboard focus ring. Remove the separate square tile behind the avatar in all states. |
| INK video search | Use the actual inline Theme Videos search bar, not a global-style modal. Keep INK results, source fallback and video playback together without interrupting audio on search. |

Check the actual standalone app at the desktop screenshot size and at a compact width. Exercise the AIO navigation actions, profile focus, manual sign-in and Quick Connect. Compare the INK and Theme Videos bars with the same viewport and focus state. Keep accessible labels on compact icon controls and leave native frame behavior and packaging unchanged.

The fixture checks capture AIO sign-in at 2048 × 1124 and 480 px and also exercise a 360 px header. They verify the avatar has no surrounding fill or border during hover, its focus ring follows the rounded avatar, and the header clears the caption strip. INK and Theme Videos use the same search component; desktop and compact checks compare the rendered capsule, focus and control geometry, and exercise exact video selection, YouTube fallback, and unchanged audio during search. Browser evidence does not establish a new Windows installer or real-provider playback.

## Follow-up markup: Discover filters, player entry, and AIO Settings

| Request | Acceptance |
| --- | --- |
| Discover Moods & genres | Moods & moments and Genres have independent accessible disclosure controls. The compact genre tags stay visibly distinct from mood chips. Collapse, show more, reopen, and selection are usable without interrupting playback. |
| Discover horizontal bar | The visible Song mixes scrollbar is hidden, but native scrolling, shelf arrows, focus, and edge fades continue to work. Genre browsing retains access to items past the viewport. |
| Full music player | A visible Expand player control reuses the established cover glide. At desktop and compact widths it leaves clear space for the title, transport, and seek controls. Esc restores the exact entry control, and opening does not replace the music session. |
| AIO Settings | Related labels and controls align to the compact Playback form rhythm at wide widths and stack when narrow. Preserve the AIO scope, existing sections, profile security, and menu keyboard behavior. Real dropdowns use three dots; directional arrows keep their meanings. |
| Hover and Apple-style glide | INK programmes use the shared selection marker and respond to keyboard and quick reversal. Newly touched controls retain subtle hover feedback without layout movement, except the intentional avatar/icon lift. Reduced Motion removes the movement without obscuring focus or selected state. |

The production browser fixture checks the Expand player label at 390, 480, 768, 1001, 1301, 1440, and 2048 px. It keeps focus restoration, the same audio element and play position, and the existing Gallery/Junction/Nocturne/Offcut transitions. AIO's wide choices are approximately 256 px instead of 1,000 px in the 2048 px fixture; the final compact field scrolls clear of the mobile dock. The INK verification slows the shared marker to 10% and reverses it early, then checks the immediate Reduced Motion state. These are fixture results, not physical Windows or live provider acceptance.

### Discover hero title clipping

The clipping is in the title’s own two-line box, not the artwork fade. Keep the approved face, size, and two-line limit. Give the font its descender space and reuse part of the existing title-to-metadata gap. The real “Mix programme 1” fixture previously had −10.25 px of ink clearance at 2048 px. The corrected title clears the ink by 4.83, 3.17, and 1.89 CSS px at 2048, 480, and 390 px, respectively; the metadata remains outside the title box.

Use one centered round accent dot in each Moods & moments chip, replacing the vertical mark. Genre tags remain unmarked. Keep the existing selected state and disclosure behavior.

### Discover follow-up: lighter navigation and clearer collections

- Preserve the full-bleed hero, soft fade, sharp album sleeve, and both album-art blur layers. Compare the same 1439 × 992 fixture before and after with no track loaded, playing, and paused; the hero dimensions, cover bounds, mask and filters must match.
- Replace the four large shortcut pills with one neutral, divided Explore music rail. Retain the four existing actions, hover and keyboard focus, and make the rail a two-by-two grid at compact widths.
- Keep Featured collections art-led. Give every item a type caption and a single open target; retain its separate three-dot menu. At 480 px the third item fills the second row rather than leaving an empty column. Align source and refresh controls to the rail edges.
- Run the upper and lower Discover browser checks, including play/pause, compact and wide slide controls, other palettes, and the unchanged Anime Music shortcut styling. The captures use the built app with fixture music, not the installed Windows app or a live music source.

Follow-up markup: remove the box around all four Explore music icons and the decorative open arrows from Featured collections. Preserve shortcut hit areas and focus, full-card opening, featured overflow menus, and the unmarked navigation arrows.

### Expanded Music player settings: glass drawer

- Compare with the 1672 × 941 reference at the same width: inset frost, the soft top reflection, rounded rim, consistent card edges, headings with line icons, an actual sliding layout selector, and compact transport/seek previews. Keep the approved settings search, three-dot triggers and 44 px menu targets instead of copying the mockup arrows or reducing target size.
- Preserve the header toggle, imported layouts and mascot slots, preview controls, audio badges/imports, appearance settings, sound profile, crossfade, and every existing playback and save contract.
- Verify search by heading and by option text, no results and clear, focus, menu collisions and Escape, reduced motion/transparency, and the same playback session before and after the changes. Recheck AIO Settings, which shares the Select control.

Final drawer markup: remove the blue fill behind the pinned header and search, preserve the search itself, and carry the same neutral frosted material through the opened listbox. No alternating opaque rows; keep keyboard focus distinct, a checked item, and an opaque fallback under Reduced Transparency.

## Installed v0.1.27 follow-up

The seven later annotations from testing the delivered Windows setup are recorded in the [installed-build acceptance matrix](2026-12-13-installed-feedback.md). This earlier checklist remains the record of the preceding candidate.

## Follow-up: first-time AIO server connection (Dec 15)

The URL entry, saved-server list and connection recovery are part of the same AIO sign-in flow. Use the existing moon and ocean artwork, shared Watch › AIOStreams masthead and one glass panel. Keep Updates, App settings, the native caption controls and the media destinations working; do not bring back the boxed media strip. Verify the form and masthead at 1440, 480 and 360 px, including real pointer and keyboard focus.
