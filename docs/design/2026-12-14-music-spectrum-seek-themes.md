# Music seek themes · Kinetic Soundwave and Heatmap Energy Ribbon

Both user references are available under Music → Player settings → Seek bar. Kinetic Soundwave is the default when no valid seek theme is saved. Existing stored themes, including Wave and the Phantom-to-Wave-Line alias, remain unchanged.

- **Kinetic Soundwave:** narrow, rounded, vertically centered bars; violet-to-cyan played paint; a muted unplayed segment; and a round playhead with a narrow vertical light. Bar spacing adapts to the real track width. The decorative envelope is fixed and is not represented as a decoded waveform. The existing audio meter can gently nudge its amplitude when Reactive seek bar is enabled.
- **Heatmap Energy Ribbon:** a low rounded rail and bright played core, an upper energy contour, gradient capsule playhead, and elapsed-time badge for pointer hover, focus and the preview. The badge stays inside the rail edges without moving the real playhead. Touch and keyboard retain the normal range input.
- Both paints share the same playback state, persisted preference and custom color mechanism as the existing themes. Reduced Motion removes reactive scaling. High Contrast substitutes system paints. The detached Windows player accepts and mirrors both choices without a second meter; Studio retains its own imported seek-bar shape.

Regression coverage checks geometry, actual media-time changes, one native range, keyboard focus, pause, Compact mode, custom colors, Reduced Motion, forced colors and detached snapshot round-tripping.

## Installer preflight correction

The compact Asian Drama regression now measures the visible shared search frame against both filter columns and verifies its inset input stays inside the frame. The previous assertion measured the transparent inner input as though it still drew the entire control. A separate portal check now expects the stream search pill to inherit the custom panel/canvas blend, while retaining the legacy surface checks for ordinary controls. The same shared Settings pill stays inline in the Watch settings navigator; the legacy stacked form-label rule no longer applies to it. Neither search flow changes. The native Watch catalogue keeps its pre-existing 48 px search entry and 44 px typing target inside the shared pill, with no change to the compact one-row layout. Music’s catalogue input shares the 44 px baseline of its adjacent Search button.

Closing Anime Music’s Videos search restores focus to its opener only when focus is still in the closing form or has fallen back to the document. An immediate keyboard move to the header tabs keeps its focus.

Music seek ranges retain a neutral keyboard-focus cue at the playhead rather than an accent outline around the whole track. Forced Colors uses the contrasting system text color for the cue.
