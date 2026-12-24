# Light Novel settings references

These are settings for chapters opened inside the Light Novels reader. Books retains its separate EPUB and PDF settings.

- Readest: [custom font import and selection](https://github.com/readest/readest/blob/146772a0728bc5907dcfe4dab6e5f63a22ed322f/apps/readest-app/src/components/settings/CustomFonts.tsx#L67-L101), [paragraph spacing, word and letter spacing, and first-line indent](https://github.com/readest/readest/blob/146772a0728bc5907dcfe4dab6e5f63a22ed322f/apps/readest-app/src/components/settings/LayoutPanel.tsx#L623-L681), and [side margins](https://github.com/readest/readest/blob/146772a0728bc5907dcfe4dab6e5f63a22ed322f/apps/readest-app/src/components/settings/LayoutPanel.tsx#L731-L746).
- LNReader: [reading padding, font picker and optional chapter progress percentage](https://github.com/LNReader/lnreader/blob/669160a49b50602f7e42588a07d55e49b302cb86/src/screens/reader/components/ReaderBottomSheet/ReaderBottomSheet.tsx#L51-L108) and [the pale gray reading palette](https://github.com/LNReader/lnreader/blob/669160a49b50602f7e42588a07d55e49b302cb86/src/utils/constants/readerConstants.ts#L3-L13).

## Reading workflows

- **Per-novel settings:** [Readest’s global and per-book settings](https://readest.com/docs/customization#per-book-vs-global-settings). Open **Reading settings → This novel** in a chapter. Only edited fields override the global defaults. Resetting that edition leaves other titles and the defaults alone. Preferences follow the exact source edition, not a title string, and work for both online and downloaded chapters.
- **Reading ruler:** [Readest’s rendered-text geometry](https://github.com/readest/readest/blob/146772a0728bc5907dcfe4dab6e5f63a22ed322f/apps/readest-app/src/app/reader/components/ReadingRuler.tsx#L401-L418). Open **Reading tools** in the chapter toolbar to highlight rendered lines and adjust the band. It does not move, edit, or block selection of the text.
- **Auto-scroll:** [LNReader’s navigation controls](https://github.com/LNReader/lnreader/blob/669160a49b50602f7e42588a07d55e49b302cb86/src/screens/settings/SettingsReaderScreen/tabs/NavigationTab.tsx#L180-L237). Set the speed and start from **Reading tools**. TSUGI uses continuous pixels per second and an on-pane pause button. It stops on manual input, when the chapter ends, or when the reader is left. It never advances the chapter automatically.

TSUGI keeps its own visual styling, supported file sizes, slider ranges, and local font library. Its progress meter is display-only, and uploaded files are not bundled or synced. These references do not imply full feature parity or a copied implementation.
