## December 11 follow-up: Pocket replaces Kokoro

The latest feedback accepted Pocket but rejected the long Kokoro preparation. The [current voice setup](reader-offline-voices.md) supersedes the older speech feasibility and Kokoro notes below. Preserve the existing Pocket pack and reading preferences. [Windows Reader validation](https://github.com/G1NYU/TSUGI/actions/runs/48727026316) passed EPUB at 1× and Light Novels at 2× with 130 ms maximum scheduled paragraph joins. The [native check](https://github.com/G1NYU/TSUGI/actions/runs/48727026281) exercised both downloads, all eight local presets and cancellation.

Up Next now caps reading and music separately: frequent listening cannot displace every resumable book, manga, or light novel. Home remains a three-item preview and shows one reading shortcut when available. Real covers still win; the approved hardback, paperback and manga art are thumbnail fallbacks only. The blue tray appears only in Vault's empty download queue, not filtered views or the hero. The same approved book and comic objects mark genuinely empty Reader shelves, and the cassette marks an empty Music playlist collection. The marked Home controls and selected Music and Vault actions now use rounded frosted glass, not a texture pattern. The Music and Vault pills get enough inset and at least a 44 px hit target at compact sizes. Frost is disabled in forced-colors mode and falls back to a solid surface with reduced transparency.

# December 10 Windows candidate feedback

The v0.1.22 installer from [run 48428793231](https://github.com/G1NYU/TSUGI/actions/runs/48428793231) passed packaging and Windows installation checks. The following are issues reported **after** testing that installer, not fixes present in it. The public release was not changed.

## Checklist from the nine screenshots

| Screen | Fix and acceptance check |
| --- | --- |
| AI Slop Stories | Use the full Reader content width, retaining the shared rail and normal insets rather than adding a second left/right gutter on wide windows. Replace the Saved Stories tile illustration, keeping the real saved count and Open library action. Check desktop, narrow windows and image decoding. |
| Light Novel chapter and Books reading desks | Apply existing TSUGI base themes to the chrome, panels and controls. Follow app changes the page colors where supported; keep warm brown as a choice, and preserve explicit reading colors. A PDF page image stays intact; theme the surrounding canvas. |
| Light Novel reader header | Replace the prototype's boxed symbol/wordmark lockup with the standard TSUGI wordmark. Keep title, Back and reader navigation working. |
| Streaming Hubs chooser | Take background, panel, selected and button colors from the active base palette and accent, not fixed navy/apricot. Keep the approved artwork and existing Movies & TV, Anime Hub and AIOStreams routes. |
| Anime Hub preview | Restore the short accent eyebrow above the title, visually matching the existing AIOStreams eyebrow. Use the selected accent rather than fixed orange. |
| Home and Introduction | The Appearance palette in Introduction visibly updates the Home background behind it and after dismissal. Effects and background shapes follow the base palette; real selected content keeps its original artwork. |
| Light Novel text selection (follow-up screenshot) | Selecting a line or passage brings up a context menu. Add a visible highlight, bookmark the exact passage, or set it as the resume point. Reopening or jumping brings the same words into view after font/width changes. Check both regular and offline chapters. |
| Vault header | Remove the redundant header Updates button. Keep the shared sidebar shortcut working in wide and compact views. |
| Vault YouTube download | A pasted YouTube link must not require changing the active Music source. Reuse an existing session explicitly authorized for downloads; if YouTube requires verification or access is unavailable, provide a separate recovery path and explicit retry without interrupting playback. |

## Reader additions

- **Read aloud:** Present usable device voices and a voice preview; provide tone presets or controls and retain existing Book/Light Novel progress. Use only voices TSUGI can actually access. No cloud narration or implied support for PDF pages without usable text.
- **Batch chapter downloads:** Give Manga and source Light Novels a multi-chapter action using their existing offline pipelines. Preserve exact chapter/edition identity, skip items that are already saved or queued, and report real completion and failures. Local ebooks/comics are already local and should not be offered a remote download.
- Test highlighted excerpts, passage bookmarks and explicit resume independently. Keep ordinary paragraph tracking, chapter bookmarks and existing notes working. A rendered line can wrap differently, so locate the original words rather than saving a visual line number.

### Vault follow-up: paste and download

The normal Vault composer uses one **Download link** field and one **Download** action. It queues a supported link without opening a session dialog or changing Music. Recovery is an optional action on a rejected transfer, not a setup step. Check that regular and Shorts URLs produce the same single-video job, and that accepted downloads never request session changes. The installer reported in the screenshots used yt-dlp 2026.11.23. The packaged tool now pins the reviewed [2026.12.06 release](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.06) and verifies its Windows archive and installed tool checksums. General multi-site extraction is not part of this update. YouTube playlists use the separate bounded preview below.

The batch controls follow the existing Reader downloads layout. The behavior was checked against Mihon's [chapter actions](https://github.com/mihonapp/mihon) and LNReader [v2.1.5](https://github.com/LNReader/lnreader/tree/v2.1.5), while retaining TSUGI's native manga queue and isolated novel cache. The narration controls follow Readest's [explicit rate, pitch and voice selection](https://github.com/readest/readest/blob/main/apps/readest-app/src/services/tts/WebSpeechClient.ts), with only available local voices in TSUGI.

## Verification gates

- Use the actual standalone renderer for the affected flows. Compare Mocha, Ink, Deep Tide and the original presets, independently test accents, and distinguish page overrides from chrome.
- Exercise the new interactions with exact-edition fixtures, including already saved chapters, mixed availability, and offline reopen. Check local voice availability and preview fakes separately from physical Windows voice output.
- Record the resulting source and CI status before reporting completion. Building or publishing a replacement installer is a separate step.

## Local rendered evidence

- Chromium opened the actual Stories route, decoded the replacement projection-room artwork, checked the full-width canvas at 2048px and 2560px, and exercised compact layouts, saved stories, Parts and exact playback resume against fixtures.
- In the actual Introduction modal, changing Matte Black, Mocha, Ink and Deep Tide updated the Home canvas behind it immediately. Active accent and base color were checked independently. The Streaming Hubs run selected Anime Hub by keyboard, verified the Mint-accent subtitle and control, and waited for the exact bundled artwork to paint.
- The Reader checks use local synthetic EPUB/PDF files and offline Light Novel chapters, not live sources. Device speech tests use local-voice fixtures and cannot prove which voices an installed Windows machine exposes.
- Books passed real EPUB search, stable CFI navigation, independent page tones, and PDF page-pixel preservation while its surround changed. Light Novels passed document-level palette changes, warm/dark paper overrides and late-arriving local voice discovery.
- The manga and novel browser fixtures passed exact chapter selection, skipped locked/already-saved work and retry of only unfinished or failed chapters. Offline novel text and the rest of the user's saved progress stayed intact.
- At 390px, Chromium exercised keyboard and right-click passage actions, painted a highlight on the selected text, and jumped to an exact bookmark. After auto-progress recorded a later paragraph and the app reloaded, the explicit line still reopened the original words offline. Existing note edit/export and the oversized selection guard also passed.
- At 1440px and 390px, Vault displayed one Updates shortcut in the sidebar. Keyboard and touch opened the existing Updates panel; the other Vault header actions were unchanged.

### Vault: YouTube playlists

In **Vault → New download**, paste a YouTube or YouTube Music playlist link and choose **Load playlist**. Available entries are selected by default; uncheck individual tracks or clear/select all loaded. **Download N tracks** adds only selected M4A jobs to the current local Vault folder, in playlist order, with independent transfer and failure states. A video link with a playlist attached still downloads just that video unless **Open playlist** is chosen. Mixed batches still accept one supported direct file or single video per line.

The preview requests 100 entries at a time (up to 1,000), deduplicates exact video IDs, and leaves selections intact if a later page fails. Closing, editing the link, or leaving Vault discards the in-progress preview. Private playlists requiring account access, Watch Later, livestreams in progress and generated Mixes aren’t supported. Only preview metadata is fetched before confirmation. The Windows preview uses the already bundled yt-dlp with a pinned YouTube playlist extractor, no browser session or new key, and refuses arbitrary URLs and commands. The export path, audio-only format, per-track cap and existing access rules are unchanged. Reference: [yt-dlp flat playlist options](https://github.com/yt-dlp/yt-dlp/blob/2026.12.06/README.md#general-options), [ezytdl metadata reader](https://github.com/sylviiu/ezytdl/blob/HEAD/util/ytdlp.js#L1116-L1151).

### Vault controls and two Reader follow-ups

- **Vault:** Bring **New download**, **Paste links**, **Batch download**, **Resume all**, **Pause all**, **Clear completed** and transfer **Settings** above the workspace. Search applies to names in the local list and combines with the existing filters. Paste reads the clipboard only when clicked, validates the supported links, and fills the intake without starting any download. Clear completed confirms removal of queue records only; downloaded files stay on disk. Existing single-link and playlist flows, the desktop queue, rate settings and TorBox separation are unchanged. Reference: [AB Download Manager’s home actions](https://github.com/amir1376/ab-download-manager/blob/8aa7705aacef2b14c4ab381b668bc523fd5c2772/desktop/app/src/main/kotlin/com/abdownloadmanager/desktop/pages/home/HomeComponent.kt#L167-L192).
- **Reading notes:** Replace the cramped dialog with a themed, readable notebook with distinct selection, editing and empty states. Preserve existing highlights, notes, export and chapter navigation.
- **Categories:** Use larger, centered Inter Display for the category name only, preserving the original art, hero and shelf navigation.

### Light Novel bookmark and selection follow-up

- The desktop shell disables text selection on its controls. The Light Novel chapter now explicitly permits selection on its prose, so dragging over real text opens the passage menu; the Reader toolbar and surrounding app keep their existing behavior. Regression checks use actual mouse movement rather than only inserting a DOM selection.
- The toolbar bookmark now identifies a position by edition, chapter and paragraph. Saving another paragraph in the same chapter no longer removes the first one. The button reflects the current paragraph, confirms the exact paragraph saved, and **Marks** lets readers jump back or remove one mark at a time. Existing chapter bookmarks and existing saved marks still load without migration. Explicit **Save resume line** remains separate from a bookmark and from automatic progress.

### Anime Music artwork follow-up

- The album sleeve and theme covers were working but neither annotated banner had an image assigned. The spotlight now uses TSUGI’s bundled rooftop-listener illustration behind the existing record and track details. The second, moonlit scene sits between the Openings/Endings section and **Search by series**. Both load from the installed app, independent of the catalogue, chart, and remote cover requests; provider artwork still belongs to the actual covers.
- **Openings** and **Endings** now use the same square-cover shelf, including the first-load and catalogue-unavailable states. Both show three by default and expand on request. Existing theme credits, source actions, episode identities, and saves are retained. Chart, search results, and saved collections keep their compact row layouts.

### Home Up Next follow-up

- Replace the plain history list with a compact themed resume dialog. The current player is pinned above **In progress** and **Recently played**. Rows use exact available covers with clear media fallbacks and keep the original resume, replay, hide, refresh, and restore actions. Hiding a shortcut still leaves history, saved progress, and downloads intact.

### Additional screenshot follow-ups

- **AI Slop Stories:** Remove the generic eyebrow above the page title, use the bundled Inter Display heading, and align the story and collection captions in the wide two-card layout. Preserve the existing stacked reading order and actions.
- **Next episodes:** Add the shared card context menu to Watch Home's episode shelf. Offer exact episode navigation without automatic playback from the menu, and retain the original card click behavior and active profile.
- **Music Search:** Replace the field-shaped header shortcut with an explicit navigation action that puts focus in the real search input. Hide the shortcut on the Search page itself. Preserve results, provider and playback when moving through search history.
- **Anime Music:** Replace the external “Newer series” footer link with an in-app browse action. It prefers AnimeThemes and falls back to the current season and verified theme credits through Tenrai; pagination stays with the current catalogue. Align the Saved themes covers with their copy and keep the rules with the group headings rather than crowding the first rows.

### Home and Streaming Hubs sea wallpaper follow-up

- Returning Home uses the existing sea wallpaper as one full-window layer, extending behind the masthead and the native window controls. The Home, Introduction and Up next toolbar surface itself starts at the top of the window, while its buttons remain below the native drag strip. The wallpaper softly fades into the active dark canvas at the bottom. The compact crop leaves the Home heading clear. Media cards keep their own artwork; onboarding, other workspaces and native hit targets are unchanged. Forced-colors mode suppresses the decoration.
- The Streaming Hubs chooser uses the same ocean layer and top-edge mast treatment. Its destination panel shares the exact frosted material with Home. Selecting Movies & TV, Anime Hub or AIOStreams still updates the separate sharp preview artwork.
- The featured resume card uses the same frosted surface as Up Next. When no cover is available, the wallpaper can show through the glass. When a real cover is available, it still belongs to the selected media and keeps the text scrim.

### Vault completed-download archive

- **Show completed** / **Hide completed** collapses only the completed section, not live, pending or failed transfers. In broad views, 50 or more completed matches start collapsed. Search and the Completed view open the relevant results by default; the expanded list shows 30 per page. Opening a download from My Library reveals its exact page. Collapsing never clears or moves a file.

### Interaction craft pass

Scope: returning Home, the revised Streaming Hubs chooser, Up Next, the recent Anime Music controls, and the Vault archive. This is a focused pass over the revised surfaces, not another app-wide redesign.

| Area | Inspect and verify |
| --- | --- |
| Typography | Keep bundled Inter, Home heading clearance, wrapping labels, and tabular progress counts. Keep the newer-series button wording stable while its request runs. |
| Surfaces | Keep both toolbar surfaces continuous to the top edge and their controls below the native move/resize area. Keep 44px Home actions and existing state dividers. Check sticky chrome and compact cards do not overlap content. |
| Motion | Keep the wallpaper stationary, use scoped 140ms hover feedback, and avoid animating layout or archive height. Check interactive hover at reduced playback speed, then with reduced motion enabled. |
| Icons | Keep existing outlined glyphs, focus states, and tap targets. Hover-only tint is gated to a fine pointer; Up Next keyboard focus remains visible. |
| Performance | Preserve a single decorative image and no extra theme lookup; use specific transition properties. Keep archive rendering bounded while avoiding focus or scroll traps. |

### Three later Reader screenshots

- Replace only the AI Slop Stories main hero with a new panoramic night train illustration. Keep the Saved stories projector, other theme tile imagery, text and actions. Use a tighter right-side crop in narrow windows to preserve the train.
- Soften the upscaled portrait-cover layers on the Manga Library and Light Novels shelf by two pixels. Keep the selected book's portrait cover, all text and controls, genuine wide series banners, and image source behavior unchanged. The effect stays on the large shelf image only.
- Leave Windows packaging and public release on hold while these updates are reviewed.

### Music and Watch screenshot follow-ups

- **Music Search:** The Search results pane has one real input. Outside Search, the header has a navigation button, not a second field. Its focus, query history, results and active playback are covered by browser regression tests.
- **Glass seekbar:** The default track and thumb use transparent neutral glass rather than picking up the active accent. An explicit custom seekbar color can still color the played segment and position marker.
- **Following:** Anime Hub has a **Followed anime** tab and a link from the Airing schedule. **My Airing** remains the selected day's followed broadcasts. The Follow/Following column stays aligned at both desktop and narrow widths. Existing schedule follows are retained.
- Movies & TV has a distinct **Following** collection with **All**, **Movies** and **Series** filters. Title cards and title action menus can follow or unfollow. Following is local to the active Watch profile and does not change favorites, queue, playback progress, or any external tracker.

### Stories theme tile artwork

The six **Discover by theme** tiles now use a matching set of nocturnal panoramas: a portal for Reincarnation, a hillside city for Kingdom building, a fire beneath a rock arch for Stone age, a flooded street for Apocalypse & survival, an observatory for Systems & progression, and an open-air cinema for Visual stories & recaps. The new paintings share the night-train hero's ink, violet and amber palette, with a matching text scrim and a tighter compact crop. All category names, clicks, searches, saved video thumbnails, and the two overview banners remain unchanged.

### Final renderer polish, packaging held

See the [design review and verification record](tsugi-2026-12-10-design-pass.md). The latest source keeps all six matching Stories illustrations, gives Save a reliable compact hit area, keeps Vault archive controls still when their label changes, and retains the approved compositions. The previously green Windows run does not include these later fixes.

### Follow-up on the verified v0.1.22 installer

- **Home:** the featured song title uses the full width of its card before wrapping. Watch, Reader and empty-state headline treatments are unchanged. Compact windows still wrap and use the existing line limit; Details still shows the entire title.
- **Manga and Light Novels:** the enlarged source-cover backdrop on each shelf is now slightly softer (4px instead of 2px); the original jacket, text, controls and genuine landscape art remain sharp. The image selection, composition and shared decorative artwork settings are unchanged.
- **Speech feasibility, not shipped:** TSUGI currently uses only voices the Windows WebView reports as local. [NaturalVoiceSAPIAdapter](https://github.com/gexgd0419/NaturalVoiceSAPIAdapter) is a system SAPI bridge; its compatibility with TSUGI is unverified and its Narrator/Edge paths are not a supported dependency. [Azure Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/text-to-speech) is a viable optional cloud provider: the reader must opt in to text leaving the device, access requires a Speech resource and credentials, and style/voice availability varies. Prefer a separate downloadable offline voice pack (evaluate [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) first), keeping existing Windows speech as fallback. Verify licensing and authentic model packaging, playback speed, pause/cancel and paragraph highlighting on Windows before shipping.

### Anime Overview banner and offline voice-pack sizing

- The Anime hero used only the first four confirmed-airing entries and had no timer for featured titles. It now shuffles every confirmed-airing entry on the same bounded 25-item current-season response, visits each title once per loop, and avoids the last title when reopening Overview. No extra catalogue calls, upcoming titles, or fake cover art. It advances every six seconds while visible and idle. Previous, Next and Pause/Resume stay in the existing control row. Pointer over the copy or controls, keyboard focus, a hidden window, an obscured hero, or reduced motion keep the selection stable; manual navigation is still available.
- At narrow window widths, Overview reserves the measured height of the wrapped Anime tabs so they do not spill onto the featured title. The artwork still starts behind the tabs and native chrome, and the other Anime pages are unchanged.
- The [sherpa-onnx archives](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) give a practical Kokoro reference: 103 MB for quantized English v0.19 versus 320 MB unquantized; 132 MB for quantized v1.0 English/Chinese versus 350 MB unquantized. These are decimal download sizes before the Windows runtime, not TSUGI installed disk or RAM measurements. Evaluate the smaller v1.0 against full precision on a real paragraph and low-end Windows CPU. Offer preview-first and optional installation if it meets the quality and responsiveness bar; do not silently fall back to a worse voice when the chosen pack is unavailable. No voice pack was installed or shipped in this change.

## Corrections reported on the later test installer

- **Anime Hub:** put a compact artwork-blur icon beside the featured controls. The slider and Auto reset open only on demand; the title, artwork and call-to-action keep their original space. Changes affect only the background layer.
- **Home / Up Next:** raise the music title and give descenders enough room at desktop scaling. Remove the inherited filter from resume-art placeholders only, and use crisp local illustrations for the four media families. Real artwork still takes precedence.
- **Music controls:** implement Trace, Mercury, Keys, Halo and Split from the approved prototypes, including their original glyphs, geometry and labels. Keep Classic separate, let accented parts follow the app accent, and verify compact windows without restarting playback or changing the seek style.
- **Reader narration:** prepare upcoming Kokoro clips in a bounded queue and schedule ready clips against the audio clock, not the previous paragraph’s completion callback. Verify uninterrupted ready-clip transitions and synced highlighting after a short opening line, without changing speed or speech punctuation. Stop cancels queued audio and in-flight inference.
