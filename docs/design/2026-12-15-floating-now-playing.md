# Music: floating Now Playing and shared hub switcher

- In the desktop app, the mini-player floats inside the Music content area, not across the sidebar. Its height still reserves scroll clearance in Music.
- Keep the media switcher in the shared rail footer. Playing, pausing and opening the full player must not translate the rail.
- Expand player is a labelled action on the same surface, without another translucent capsule. Preserve keyboard focus, hover and reduced-motion behavior.
- Keep Discover's extended hero and artwork projection. Featured collections uses a single Browse catalogue entry; the main destinations remain in the rail.
- The optional ambient tint uses the current artwork when its pixels are readable; it does not change the selected app theme or request extra artwork. Existing expanded player compositions and controls are unchanged.

## Installed feedback: Music dock frost

The previous dock used a 70% solid-color scrim, which hid the effect over quiet artwork even though the renderer computed a blur. The shared in-workspace mini-player uses a half-translucent, theme-derived tint and a restrained top reflection. A single clipped backdrop layer softens cover details beneath it, and tone control keeps busy artwork behind the transport rather than competing with it. Reduced Transparency and forced colors get an opaque surface. The compact queue and labeled Expand player remain separate functional controls, not additional glass layers; the separate native mini-window is not an OS-level blur surface.

## Release check

Use the focused Music Discover, Music Player Layout and Workspace Craft browser regressions. Confirm the footer matches Movies, Reader and Vault within one CSS pixel, the floating player remains separate from the rail, and playback and focus survive opening and closing the full player. Verify the browser evidence in the next Windows WebView2 test package before relying on native rendering.

The Music Discover browser regression also checks compositor pixels against a test underlay, checks both accessibility fallbacks, and keeps the same playback session as the dock follows Music sections. Record physical Windows results separately.
