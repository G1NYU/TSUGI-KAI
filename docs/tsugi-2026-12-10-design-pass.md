# December 10 final source design pass

**Mode and scope.** Full review of the [current screenshot-fix checklist](tsugi-2026-12-10-installer-feedback.md) and its immediate neighbours in the React desktop renderer. Impeccable's Operate mode covers navigation, Watch schedules, Settings and Vault; Read covers the book and novel desks; Experience covers the Home, Stories and Music presentation. Existing TSUGI CSS, semantic colours, icons and approved compositions govern all changes. The builds used local deterministic browser fixtures, not a physical Windows machine or live providers.

The full screenshot checklist is present in the cumulative source. The earlier green [Windows test run](https://github.com/G1NYU/TSUGI/actions/runs/48509565715) is superseded and does not contain all of these fixes. No replacement package or publication is authorized by this pass.

## Coverage

| Category | Rendered or measured evidence | Result |
| --- | --- | --- |
| Typography | Bundled Inter in Home and Music and title-scoped Reader settings; long Watch History titles; 440px Stories categories; tabular countdowns and counts | Tightened Stories numeric labels. No changes to approved display fonts. |
| Surfaces | Home and Streaming Hubs frost with original wallpaper and active theme, colour inheritance in adjacent settings, Reader art and jackets, Stories cards, and compact Vault commands | Corrected two undersized targets, reserved the Vault label slot, and added a quiet Stories image edge and high-contrast fallback. |
| Animation | Home and Stories at 10% playback, reduced motion, real Watch drawer interruption, cross-workspace swaps, and the unchanged Music seek/cover behaviour | Stories tile hover fades only its scrim; no geometry shift, launch effect, or queued animation. |
| Icons | Rail at compact and desktop, RTL navigation arrows, Watch and app settings distinction, named Stories Save and Vault disclosure buttons | Kept existing icon paths and the small visible Save plate. The enlarged hit area does not open a story instead of saving it. |
| Performance | Six distinct bundled WebPs, stable operating geometry, 1,200 completed downloads with 30 mounted at once, and source-scoped music playback | No new image copies, dependencies, layout animations, blanket transitions, or compositing hints. |

## Findings and corrections

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| MEDIUM | [Stories Save](../packages/web/src/app/read/stories-hub.css#L93) | The actual compact Save button measured 29×29px. | A 44×44px compact and 40×40px desktop target retains the small visual plate and separate accessible name. | The touch target was too small for a frequently used control. |
| MEDIUM | [Vault archive controls](../packages/web/src/app/vault/kura.css#L477) and [disclosure](../packages/web/src/app/vault/native-queue.tsx#L584) | The desktop disclosure measured 37px high, and Show/Hide used separate intrinsic widths. | Disclosure and pagination use 40px desktop and 44px compact minimum targets. Both localized labels share a single measured slot; only the current action is announced. | Keep control reach, header alignment and keyboard focus when toggling. |
| LOW | [Stories theme cards](../packages/web/src/app/read/stories-hub.css#L48) | Whole-card brightness affected the title; decorative image paint competed with forced system colours. | A neutral inset edge and 140ms scrim fade leave the text and tile bounds fixed. System colours suppress the decorative backgrounds, preserve focus, and reduced motion removes the transition. | Improve separation and feedback without editing the six approved paintings. |
| LOW | [Stories durations and count](../packages/web/src/app/read/stories-hub.css#L28) | Proportional digits changed rhythm across saved counts and durations. | Existing numeric labels use tabular figures while retaining their fonts, weights and positions. | Fast scanning and stable numeric widths. |

## Not changed

- No player re-composition: the Music reference keeps its native strip and approved Offcut density differences. Six corresponding artist, album and expanded-player fixture renders were checked; this is not a new claim of pixel-for-pixel parity with historical HTML.
- No added entrance stagger on Stories or the download queue: these are routine interactions, not presentations.
- No louder accent, tinted outline, or deeper blur on the sea and Stories art. The imagery remains the protagonist, and forced-colours mode remains functional.

## Evidence and gate

- Home/Introduction/Up Next, the Streaming Hubs chooser, shared desktop rail/settings, Watch History, Anime schedule/Following, Anime Music, and Music Search/Glass were checked together from the cumulative base. The newest renderer was then used for the Stories, Vault, Watch, Reader and Music reference checks below.
- Actual 390/440px compact, 768/1024px intermediate and 1440/2048/2560px wide renderer checks included populated and empty views, loading/error states where fixture-backed, keyboard focus, touch targets, RTL, forced colours and reduced motion. The desktop craft suite exercised Mint, Deep Tide and the shared rails; Home also exercised Matte Black, Mocha and Ink.
- Action checks included the Watch episode panel and exact next-episode behaviour, the EPUB/PDF and Light Novel desks, real text selection and bookmarks, batch and offline chapter handling, Vault single downloads and selective playlist preview, and story category navigation, actual save actions and Parts.
- Production renderer build, TypeScript, scoped lint, and 63 focused unit cases passed. Physical Windows installation, device speech voices, live providers and broader non-candidate roadmap items were not accepted by these checks.

Impeccable guidance: Paul Bakaus. Interface craft guidance: Jakub Krehel. Unslop by Damir Sokolovsky (@heydamir), CC BY 4.0.
