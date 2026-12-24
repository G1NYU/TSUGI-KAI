## December 19 — Compact Reader Feed sources

Reader Feed now starts with one compact Selected sources row when sources are saved; an empty Feed opens the editor. Expand to add sources or change modes. Collapsing does not refresh the catalogue, clear loaded titles, or modify preferences. This is separate from the published v0.9.3 installer.

The [Reader Feed](../../packages/web/src/app/read/source-feed.tsx) uses a native disclosure for source controls. Preserve the compact count, error feedback, keyboard access, and source preferences. The [browser verifier](../../packages/web/tests/source-feed-browser.mjs) covers the eight-source layout at 2048px and 440px and checks that loaded results are retained on collapse.

