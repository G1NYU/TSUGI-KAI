# TSUGI interaction polish: search, workspace switcher and Music

Keep TSUGI's editorial artwork and existing playback. Consolidate navigation;
give controls room to show their state without layering decorative cards.

## References

The [21st UI Build workflow](https://github.com/21st-dev/claude-code-plugin/blob/main/plugins/21st/skills/21st-ui-build/SKILL.md) guided the component review, along with Unslop, UI/UX Pro Max and Impeccable Design. The [21st AudioCN Track List](https://docs.21st.dev/@audiocn/components/track-list) informed the cover/action/duration row. The [21st Glass Player](https://21st.dev/%40deepraj21/components/glass-player) informed the translucent surface behind the existing player. These are pattern adaptations using TSUGI's existing components and theme variables, not imported player dependencies.

## Behavior to preserve

- Music sidebar owns Search, Discover and Library; Saved remains a direct action. Anime Music's Music/Videos switch is a separate control and stays.
- Idle catalogue artwork and collection covers remain real provider artwork. Masks fade the decorative layers, not the controls. The 40px Now Playing and 44px workspace artwork blurs are unchanged.
- Track Radio appears directly below the hero when available. Choose a row to play its existing provider queue at that track. A separate three-dot trigger exposes the same queue, catalogue and share actions as right click. Show provider durations, not estimates. The compact action inside the playback queue remains **Play next**.
- The compact player still owns the same playback, transport themes and menu actions. Its decorative glass is a separate layer so compact fixed-position popovers are not anchored to that layer. Reduced transparency uses the solid palette canvas.

## Verification

Run the Discover entry, Music search/history and YouTube session/radio browser verifiers on the standalone shell fixture. Exercise real controls and mock the media provider deterministically. Compare idle, playing and paused at wide and compact Windows sizes; ensure both the old inline Music duplicate and the large empty gap are gone without altering playback.

The [Astryx skill](https://github.com/meta/astryx/blob/main/plugins/astryx/skills/astryx/SKILL.md) and its avatar/layout guidance informed the subsequent Library and Anime Music pass. Keep distinct artist portraits and album artwork, align actions to the section they affect, and preserve provider-specific search where the global index cannot replace it.

## Release checklist

- **Global search:** Watch results retain their Series/Movies order, debounce,
  exact routes and context menus. Music and Manga open the local cross-media
  palette with Ctrl+K/Cmd+K; provider commands remain distinct. Keyboard
  movement, activation, dismissal and focus return are covered.
- **Navigation:** one shared pill for Movies & TV, Music, Read and Vault; Home
  remains on the wordmark. Check rapid reversal, collapsed/expanded rails,
  active state, Reduced Motion and forced colours.
- **Discover:** no duplicate top Search/Discover actions; keep Saved. Verify
  theme-neutral artwork edges and no seam through play/pause; existing art
  blur, transport theme, queue, and media routing remain undisturbed. Radio
  rows show real durations, hover play, keyboard focus and the existing menu.
- **Lower Discover:** moods and genres have a single-row default with a
  keyboard-accessible expansion; labels and active state survive results.
  Verify carousel arrows, start/end state, scrolling, focus, square artwork
  and hover. The mix/album Play overlay loads the selected provider's queue,
  while the card still opens its details. Metadata-only mixes offer an explicit
  Find & play preview through the selected source's exact matching; a miss or
  stale request must not change playback.
- **Library:** keep one working per-collection filter (none on Overview),
  align source and folder actions in their respective headers, and verify
  the details/sources columns, artwork and circular artist avatars. When an
  artist row would orphan one of 3+ columns, rebalance to a pair without
  changing order or growing cards.
- **Anime Music / Theme Videos:** scoped song/artist/series search opens only
  on request, including from the global palette. Verify providers and fallback
  separately for music and video. Use the real decoded duration in Running
  order; playback temporarily yields the audio bar, preserves the queue and
  restores the same paused audio on Stop or leave. Ctrl+K/Cmd+K over the video
  must not change playback; Escape restores focus and plain K/Space still work.
- **Stories:** six original images generated for the existing categories with
  the built-in illustration tool, packaged as 3:1 1620×540 WebP. The one scene
  per banner is a second-life threshold, a kingdom in a valley, a prehistoric
  shelter, an overgrown station, a staircase through ruins, or illustrated film
  frames. Protect the text overlay at both card widths. Reduce Motion stops
  decorative zoom; the floating border has an opaque fallback. The existing
  Stories/video ownership rule is unchanged.
- **Continue Watching:** the dedicated view is a bounded grid with existing
  order, crop, progress, and context/resume scope. The approved hero lead and
  carousel remain on Watch Home.

The full browser gate brings the missing Manga cover card into view before
waiting for its metadata image. The exact cover URL, decoded pixels and single
provider request are still required; lookup remains visibility-gated.
