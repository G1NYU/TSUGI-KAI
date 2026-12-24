# Music interaction review

**Mode: full.** Scope: regular Music Discover's new entry, Anime Music's landing and catalogue, the Listening Desk, and the Videos player and running order. React, existing TSUGI CSS and its shared motion tokens; Motion is used only for the already-present media state glyphs. Existing destinations, provider selection, artwork crop and fade, actions, and the expanded Now Playing blur are not redesigned.

| Category | Evidence inspected | Result |
| --- | --- | --- |
| Typography | Hero headings, catalogue cards, video caption, both media clocks | Balanced headlines; tabular clocks kept stable |
| Surfaces | Two glass switches, discover tiles, cards, chart rows, form and player, menus at compact and wide widths | Resting geometry preserved; focus, outlines and touch targets checked |
| Animations | Pill transitions and reversal at 10%, slide dots, hover, press, menu enter/exit, video/desk state glyphs and reduced motion | Specific, interruptible feedback; no entrance choreography on routine switches |
| Icons | Shared stroke family, three-dot triggers, play triangle, selected/bookmarked controls and glyph swaps | Optical alignment and state contrast without replacing controls |
| Performance | Actual CSS transitions and computed style; native media fixture and artwork projection regressions | No broad property transitions, layout tween, extra art requests or permanent compositing hints |

## Findings addressed

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| Medium | `packages/web/src/app/music/anime-music.tsx` · mode switch and featured carousel | Global direction routing could take the arrow key before the mode switch, and featured-series dots had no local arrow navigation | Both switches and both featured carousels own their direction keys while focused; pointer paths and accessible labels remain | A moving indicator is only useful if keyboard users can reach and operate it |
| Medium | `packages/web/src/app/music/anime-music.css`, `discover-entry.css` · tabs, tiles, links, actions, ledger and running order | More than one timing curve; a row's base rule could beat its hover; some controls snapped or moved under Reduced Motion | Keep the 220ms glass glide; add brief color, lift, and 0.96 press feedback only where appropriate. Rows do not move, selected states stay visible, and reduced motion retains static cues | Consistent feedback without nudging frequent targets or depending on movement for state |
| Medium | `packages/web/src/app/music/anime-music.css` · compact controls and both carousels | Dots could reflow their hit area, and touch targets could shrink to 34–38px | Fixed dot cells, larger separate 44px targets for coarse pointers, and visible keyboard focus | Selection does not move the next target; controls remain reachable on a touch device |
| Low | `packages/web/src/components/media/card-context-menu.css` · new dots and right-click menus | Opacity-only entrance and abrupt exit; trigger open state was often invisible | Brief three-pixel entrance / two-pixel exit; a persistent active trigger, reduced-motion bypass, and existing focus restoration | Preserve context without delaying frequent interaction |
| Low | `packages/web/src/app/music/cinematic-interaction.tsx` · inline audio/video controls | Play/pause, mute and fullscreen glyphs were replaced abruptly | Non-bouncy opacity/scale/blur swap within the same button; labels update immediately and Reduced Motion swaps without movement | Spatial continuity without a new or delayed accessibility target |
| Low | `packages/web/src/app/music/anime-music.css`, `discover-entry.css` · hero headings and nested media | Some narrow heading lines were unbalanced; image edges had inconsistent white opacity | Balance titles in place, keep the theme typography, use a soft neutral image outline | Cleaner wrapping and media separation without changing the design or assets |

## Considered but not used

| Location | Candidate | Rejected because |
| --- | --- | --- |
| Mode changes | Animate the entire page or move the video layout | On a frequent action it would delay the destination and pull the large artwork and player around |
| Rows and slider | Lift every row and animate every change to the playback clock | Moving targets and queued animation make repeat actions feel slower; use a highlight and tabular digits instead |
| Loading/fallback | Stagger seed lists and use a shimmer or animate an entire hero on each search | Status text communicates more quickly and respects reduced motion; the existing artwork entrance is enough |

## Verification

Run the existing desktop browser smoke suite; the new assertions are in the Anime Music, Anime TV Version, and Music Discover entry verifiers. These exercise the TSUGI desktop-shaped web shell using intercepted provider responses and local test media, not an installed Windows executable. The visual pass uses the existing real-artwork browser checks, separate from the deterministic interaction fixtures. No packaging or publication is part of this review.

- Chromium: both pill indicators interpolated at 10% and reversed mid-flight; arrow/Home focus, pick and source menu open/dismiss, no-motion mode, button press, row/card hover and independent 44px coarse-pointer transport targets passed.
- Browser scenarios: regular Discover with no source and a connected source, correct real art plus image failure, Anime Music and video source lookup/retry, exact playback/volume/fullscreen messages, and the untouched Now Playing artwork (40px feature blur and 44px expanded projection).
- Web typecheck, focused ESLint, and 90 focused tests passed. Responsive checks include 390, 768, 1024, 1440 and 2048px. Native Windows WebView timing and OS fullscreen are not verified here.

**Verdict:** Approve for the tested web surfaces; native Windows validation remains part of installer testing.
