# TSUGI liquid control material

The shared renderer imports the MIT refraction map from
[Liquid Glass UI, eb79ea7](https://github.com/bilalgursen/liquid-glass/blob/eb79ea775ff7f099145a2731c4468dc756337fbf/src/components/liquid-glass/controls/glass/refractionMap.ts).
The source and its license are bundled with TSUGI. No network request, registry
installer, Tailwind v4 migration, or blanket replacement of control semantics.

The upstream displacement map bends the live backdrop in Chromium. The
adapter applies a single bounded filter to an eligible hovered or keyboard-
focused control. It discards the map on leave, navigation/scroll/resize,
visibility changes, or accessibility preferences. Artwork, big cards,
menu/list rows, and nested glass surfaces should stay flat; the existing
TSUGI focus rings, layout, captions, and transport control remain authoritative.
Switches, tabs, shared buttons, and range thumbs receive the lightweight
reflection even when refraction is not active. The native range thumb has
reflection only; it is not replaced with the upstream slider.

Test the actual renderer at 2560×1440 and 440×900 in Watch, Music, Reader,
and Vault. Compare control geometry and pointer hit-testing, one SVG filter
maximum, keyboard focus, and fallback with reduce-motion and forced-colors.
Use the normal music transport and settings regressions as adjacent checks.
Do not infer native WebView2 GPU performance from Chromium.
