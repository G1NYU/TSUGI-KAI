# AIO Settings: compact keyboard clearance

In the Windows-style renderer at 700 × 820, switching streaming hubs and returning to AIO Settings could leave Tab focus on the Shortcuts row underneath the compact floating dock. The page had enough space to scroll manually, but its visible area still extended behind the dock. A focus-time scroll handler was unreliable on the hub-return route and is not included.

Compact desktop AIO Settings scrolls in the area bounded by the existing title strip and the shared bottom-nav reservation. This leaves the dock on its normal baseline and preserves the existing Settings typography, gutters, search, dropdowns and focus treatment. The wide settings columns and other hubs do not use this scroll container.

The connected Movies browser regression exercises the hub-return path, presses Tab from Theme to Shortcuts, requires the focused row to be hit-testable above the bar, and then exercises compact selects and manual scrolling. This uses the rendered app and fixture data, not an installed Windows/WebView2 build.

## Marked-up corner follow-up

- Both corners on the last row: keep the keyboard ring inside the row with 3 px of clearance. Match its inner radius to the group, with no change to row hit areas or text alignment; use the system highlight in forced colors.
- Both corners around You: use a solid tint in a nested capsule, with equal top, bottom and outside insets. Keep the dock centered and leave 12 px below it, in addition to the safe-area inset.
- At 700 × 820 and 440 × 820, verify both shapes and the next group heading gap after keyboard navigation. Leave the wide sidebar layout and desktop title controls unchanged.

References: [Apple’s concentric control shapes](https://developer.apple.com/documentation/TechnologyOverviews/adopting-liquid-glass), [W3C focus appearance examples](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance).
