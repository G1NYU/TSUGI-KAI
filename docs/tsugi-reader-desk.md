# TSUGI Reader Desk

The supplied interactive HTML is the visual reference for the open-book Desk. Use its default arrangement: a 64px toolbar, 258px navigation rail, reading canvas, 320px settings inspector, and 68px transport at desktop widths. At narrow widths the side panels become drawers. The prototype's sample story, decorative comparison picker, and import code are not part of TSUGI.

## Content and navigation

- **Books** stays a local EPUB/PDF library. Open a file from the Desk through the usual validated importer. EPUB uses the existing sandboxed Foliate reader; PDF uses its existing page renderer. Neither substitutes prototype text for the loaded file.
- **Light Novels** retains the existing shelf, Sources, Extensions, MangaBaka catalogue, edition linking, and Downloads destinations. The Desk opens the selected source or offline chapter and uses its own title, cover, chapter order and notes. Downloaded chapters can still be opened without contacting a source.
- The navigation rail is for contents, marks, notes and search when supported. EPUB can search the book through its reader. The novel search is limited to the currently loaded chapter and does not download the book. PDF retains its own page, fit, zoom, rotation and outline support rather than representing scanned pages as reflowable prose.
- Notes and marks retain their existing title/edition boundaries. Source navigation and reader actions do not install extensions or link editions on their own.

## Exact passages in Light Novels

Select text to open **Passage actions**, or use right-click or **Shift+F10** after selecting. Highlight it, add a note, copy it, bookmark the exact passage, or save it as the resume line. Find passage bookmarks and the saved resume line in **Marks**; remove a pin to resume automatic paragraph tracking on reopen. A pin is for the exact chapter and edition and is kept separately from automatic progress, so a later scroll or font reflow does not move it. If revised source text no longer has a unique match, the Reader shows that it cannot find the passage instead of jumping to an unrelated line.

## Appearance and audio

The settings inspector keeps live reader controls in sections and separates per-edition overrides from library defaults. The Desk chrome follows the app's base theme and accent. **Follow app** also applies the palette to reflowable EPUB and Light Novel pages and to the background surrounding a PDF. Explicit reading colors and the warm-dark option remain separate. The original PDF page pixels are not recolored. Profiles save only validated appearance values, not the content, annotations or location.

In **Audio**, select an available device voice by language and preview it with a short sample. Balanced, Calm, Bright and Deep are pitch/speed presets; both controls can be adjusted. Light Novel and EPUB narration stays on-device, retains the reading location, and stops on a session change. TSUGI does not bundle extra voices: add local voices in [Windows speech settings](https://support.microsoft.com/en-us/accessibility/windows/narrator/appendix-a-supported-languages-and-voices), then refresh the list or restart TSUGI if needed. The PDF canvas has no read-aloud text path in this build.

The supplied prototype credits interface work informed by Unslop (Damir Sokolovsky, CC BY 4.0) and Emil Kowalski's UI craft. Versioned screenshots and scripted checks use synthetic local books and chapters and do not establish live third-party extension availability.
