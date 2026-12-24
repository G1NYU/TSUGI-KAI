# TSUGI roadmap Windows test candidate

The development roadmap checkpoint includes Source Health, Series Links, My Library, My Airing, Portable Library, exact Up Next, reading notes, Smart Playlists, and reviewed Vault queue controls. Sign-in-once MyAnimeList tracking has its own credentials gate; it is not part of this keyless candidate.

## Design checks

**Impeccable, Operate:** preserve the workspace rail, standard actions, focus and underlying tasks. Check the narrow labels and controls in App settings and Reader settings, Watch title/stream flows, Music search/library/playback, and Vault controls. Keep the important status and actions visible in empty or unavailable states. **Impeccable, Read:** add the note notebook without changing line measure or replacing reading/navigation controls; saved quotes remain exact, and missing passages are not silently reattached.

**Design Taste:** give the annotated points one clear visual job each. Use Amanojaku on Asian Drama page and country headings, align the pinned tabs beneath the native window controls, give the catalogue the available width, and drop the duplicate labels and rule. Use the existing mask and active accent at just the brand period. Center the Books introduction while keeping its real-art treatment and separating controls at narrow widths. In Anime Music, the partial record behind the sleeve is the signature visual; the readable OP/ED rows have explicit catalogue provenance.

Check 390, 768, 1024, 1440 and 2048 widths where applicable. Browser fixtures walk keyboard navigation, active controls, artwork fallback, provider failure, same-title/different-edition data, and new workflows. Fixture screenshots use synthetic titles and never imply live provider availability. The live AnimeThemes and MyAnimeList-via-Tenrai calls are bounded and keyless; if both fail, the verified official starter credits remain useful. Reference: [Tenrai’s public API](https://api.tenrai.org/documentation) and [AnimeThemes API documentation](https://api-docs.animethemes.moe/).

## Reader settings and synced lyrics follow-up

The owner requested one combined test build. Include [the expanded Manga Reader settings](tsugi-reader-display-settings.md), including two- and three-page views, plus both Eclipse lyric repairs, along with the already evaluated roadmap and design work. The separate package without these additions is a verification result only and is not the build to deliver.

## Test packaging

Wait for the development branch’s web integration and native Windows evaluation on the same source tree. The separate `research/roadmap-windows-candidate` branch recognizes `[package roadmap candidate]` on an unchanged marker commit. Its read-only workflow builds Windows x64, checks the portable payload and verifies clean/current-user/all-user installer flows. It uploads test artifacts only. Check run identity and checksums; no public tag, release, or Discord post is part of this workflow. An installed Windows session with live sources is a separate acceptance step.
