# TSUGI v0.1.27 Windows x64 test candidate

This is a historical test artifact. The approved app was repackaged and verified as the separate public prerelease [TSUGI 0.9 Beta 1](https://github.com/G1NYU/TSUGI/releases/tag/v0.9.0-beta.1); the test EXE was not relabeled. Current work is tracked in the [Beta 2 checklist](tsugi-0.9-beta-2.md).

- Keeps the approved separate Anime Music and Video catalogues, AnimeThemes GraphQL playback, exact Openings.moe matching, and ordinary YouTube search as an explicit fallback. Regular Music Discover uses the connected catalogue's art; the expanded Now Playing blur is unchanged.
- Carries the shared app interaction and motion pass, including keyboard handling inside the Watch subtitle selector and preserved Reduced Motion states.
- Soft red is a deeper warm red. Rose and Crimson remain separate. Royal blue keeps `#4169E1` for the swatch and fills, with a brighter text color only where a dark palette requires it. Saved accent IDs, graphite and the two-row desktop picker are unchanged.
- Choosing a stream or opening a title from the Watch Next episodes menu now transfers keyboard focus to the destination. Escape closes the stream selector, and closing the title restores the originating menu or card. Watch History’s frequently used menus remain instant, while animated menu exits do not interrupt navigation.
- Find full recording now retains exact-song Eclipse fallback when the chosen source misses. A matching result on the chosen source remains a result list, and lookups from Videos never auto-start a different track.
- This is a Windows test setup, not the public 0.9 beta or an update announcement. The candidate workflow validates the exact source marker, web checks, native compile, artifact round trip, and both Windows install scopes. No publication workflow is invoked.

## Delivered candidate and follow-up scope

The combined Windows v0.1.27 test installer was delivered from [run 49143114619](https://github.com/G1NYU/TSUGI/actions/runs/49143114619) at `a70abf21`. All five GitHub jobs passed, including both installer scopes and the artifact identity check. The [seven installed-build notes](design/2026-12-13-installed-feedback.md) are follow-up source work, not part of that installer or a public release.
