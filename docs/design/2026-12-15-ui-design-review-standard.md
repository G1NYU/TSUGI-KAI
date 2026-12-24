# TSUGI design review: principles and release checks

This translates published interface guidance into TSUGI review criteria. It does not replace the approved designs, palette, components, accessibility requirements, or native Windows tests.

## Start with the job, not the effect

Identify the first thing the user should notice and the action or content that should follow. Review the whole first viewport before inspecting individual components. If a slogan, luminous panel, or prominent action distracts from the actual task, fix the hierarchy before polishing edges. Entertainment discovery can use an expressive type scale and large artwork. Settings, queues, and editing surfaces should use the quieter scale for tools. A reader's text can intentionally use its own typography; the controls around it still follow TSUGI. References: [Apple layout](https://developer.apple.com/design/human-interface-guidelines/layout), [IBM Carbon typography](https://www.carbondesignsystem.com/building-blocks/foundations/typography/style-strategies), and [IBM Carbon grid](https://www.carbondesignsystem.com/building-blocks/foundations/2x-grid/guidelines).

## Group by relationship

Align titles, labels, controls, and repeating rows to shared guides. A section heading should sit closer to its own content than to the group above it. Use negative space or one divider when it establishes the relationship; don't pay for the same separation with both extra space and extra rules. Reuse component and spacing tokens, but compare the optical edges and glyph centers as well as bounding boxes. Wide catalogues can use the space; narrow reading columns and label-to-value lanes use deliberate measures, not a universal centered card. Reference: [Adobe Spectrum spacing](https://spectrum.adobe.com/foundations/layout-and-structure/spacing/overview).

## Give each material a job

For TSUGI's glass treatment, use a small number of layers. An elevated control, dock, popover, or overlay can be glass because it floats above otherwise stable content. Readable work surfaces such as queue rows, settings forms, and reading controls do not need independent blur behind every item. Scrim or fade the artwork where it meets text and the canvas. Check the effect against both bright and busy art. Provide a good opaque fallback; never rely on a soft shadow, embossed edge, tint, or transparency alone to show focus, selection, disabled controls, or status. Don't mix glass and embossed treatments simply because there is an isolated opportunity to decorate. References: [Apple's Liquid Glass presentation](https://developer.apple.com/videos/play/wwdc2025/219/) and [Microsoft's Acrylic guidance](https://learn.microsoft.com/en-us/windows/apps/design/style/acrylic).

## Repeat meaning, not layouts

The same task should use the same label, visual role, and response across hubs unless there is a clear reason for a variant. New treatment belongs in the shared component or token if the difference is accidental. Comparing a Music hero to Reader Settings does not mean giving the latter a hero. Compare nav to nav, search to search, list to list, and modal to modal. Preserve deliberate variants such as immersive media art or reading focus. Motion should show where focus or content moved, not delay the user; preserve the reduced-motion path. References: [Apple motion](https://developer.apple.com/design/human-interface-guidelines/motion) and [Apple layout](https://developer.apple.com/design/human-interface-guidelines/layout).

## Use the interface without the decoration

Make state discernible without hue or blur. Verify labels, non-text controls, keyboard focus and its visibility, disabled states, contrast, long text, and layout after scaling. As applicable for AA, WCAG 2.2 uses 4.5:1 for ordinary text and 3:1 for large text and the visual information that identifies relevant controls or states; apply the requirements to the rendered colors, not simply the tokens with no artwork beneath them. WCAG AA minimum target size is 24 CSS px subject to its exceptions; TSUGI keeps larger targets for important controls. Reference: [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

## Before a change is called done

1. **Compare:** line up the affected screen with the closest approved equivalent at the same width, before editing. Write its intended focal point and what deserves to be quiet. Review the whole screen including its surroundings. Identify whether the issue is hierarchy, alignment, density, material, or interaction.
2. **Inspect:** recapture the actual surface at its reported width and at a compact width. Check at least one populated state with long realistic text, the matching empty/error state when relevant, hover, keyboard focus, and the active action; check themes and motion where the change touches them. Compare side by side at a glance and full size. Add a measured assertion for repeatable geometry defects and confirm it fails on the previous render or a planted defect.
3. **Report:** record what was actually seen, what changed, and which states were not checked. Passing CSS, lint, or compilation does not establish visual quality. Browser fixture captures are not proof of installed Windows drawing, DPI, or native chrome. Apply this review to every changed screen before a combined installer, not after the user finds a problem.

## Cross-hub sample

Reviewed the captured Music Discover paused state, Vault transfer workspace, connected AIO Account settings, and Reader book controls side by side. Music's artwork can lead without becoming a boxed panel. The latest Vault view carries that visual language while giving transfers priority; the older version gave the decorative slogan first priority. AIO's account workspace and Reader's control drawer need no borrowed hero: alignment and hierarchy do the work, while the actual page of the book remains distinct from its controls. This was a composition review of those captures, not another end-to-end app audit or a change to the installed build.
