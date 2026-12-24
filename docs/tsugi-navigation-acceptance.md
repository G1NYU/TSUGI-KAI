# Navigation acceptance: Music and Manga Reader

These are the remaining gates, not a release log. Match all reports to a
development source revision. See the [roadmap](../ROADMAP.md), [implementation
checkpoints](tsugi-navigation-next-checks.md) and [Windows preflight](tsugi-navigation-windows-preflight.md).

| Milestone | Evidence already available | Still verify |
| --- | --- | --- |
| MN1 | Chromium restores Search/Library filters, focus, nested and paged routes without refetching Search or restarting audio. | Real desktop Back/Forward, mouse buttons where supported, narrow window scroll and focus in the installed app. |
| MN2 | Native YouTube identities and scoped Eclipse links survive their intended local history, queue and library paths. | Try two actual providers with similar names and source loss. Verify unsupported cross-provider links remain plain text and never guess a playback owner. |
| MN3 | Scoped discography, credited collaborators and an optional MusicBrainz track-appearance browse have separate tests. | Live provider pages, full available pages/filters, uniquely resolved and ambiguous artist metadata. |
| MN4 | Exact album/disc order, repeat occurrences, and separately attributed MusicBrainz edition previews have browser tests. | One actual multi-disc release and one alternative edition with missing art. Artwork enrichment must not replace the owning provider’s working artwork. |
| MN5 | Player and table bylines, queue actions and restricted native floating bridge are covered by browser/native fixtures. | Physical floating player in a real playing session, keyboard focus, a compact window and a track without verified links. |
| MN6 | Exact MusicBrainz artist, recording, group and edition lookups, stale cancellation and Cover Art Archive fallbacks are fixture-tested. | Make explicit live requests on Windows, including no coverage, offline failure and navigation while a request is pending. |
| MN7 | Following persists locally, and recently added sorts real dates rather than guessing dates for older entries. | Actual saved album, local file, liked track and follows in a fresh profile. Verify the documented v1 backup exclusions. |
| MN8 | Exact repeated occurrences can be selected, moved, removed or queued without restarting the current track. | Imported shuffle with Play Next, backup/export compatibility, and the same duplicate under a filtered view in the packaged app. |
| MN9 | Artist/album radio and followed releases are separate from playback; tests exercise the mood directory and session-only recent search suggestions. | Live source-backed radio and category availability, similar artists, and explicit Automix without automatic source switch. |
| MN10 | Compact track details and exact MusicBrainz production, writing and explicitly featured credits are attributed and optional. | Live credit/no-credit cases and playback independence; account scrobbling requires separate consent, not this evaluation. |
| MN11 | Targeted keyboard and compact layout checks plus an exact-source Windows evaluation archive exist. | Visual acceptance against approved designs, physical Windows, final exact-source CI and a separate release decision. |
| RN4 | Browser fixtures verify alternate scanlation resume and precise chapter-row anchor/focus across a layout change. | Actual bookmark, special/decimal chapter and exact list row after Reader Back or a failed switch. |
| RN5 | Fixtures prove natural scroll completion after acknowledged progress, unseen-page handling, pending save, exact retry, and delayed release. | Physical slow/unavailable adjacent chapter and successful opt-in continuous reading without false completion. |
| RN6 | Real Chromium covers RTL single pages, LTR spreads, chronological chapters, text search, focus mode, scroll and uninterrupted Music. | Physical installed or portable Windows WebView2 with permitted remote and local manga. This test does not imply EPUB/PDF keyboard equivalence. |

RN1–RN3 implementation remains subject to their Reader acceptance cases. When a
live service does not provide identifiers or has no result, a correct
unavailable state can pass that case. Do not waive freeze, integrity or
identity checks to manufacture a green result.

## Combined development evidence

- MN9 Search: The current source's explicitly submitted terms can be reused
  or cleared during the session. Typing only matches that source's local
  terms; it never sends suggestion requests to a provider. The existing
  catalogue categories remain separate from Library. Nothing is persisted
  or shared across sources, and the same playback session survives navigating
  away from Search.
- [1d540c8](https://github.com/G1NYU/TSUGI/commit/1d540c89fcfb9851f8edfc91b8a951b78c0994a3):
  [Windows native checks](https://github.com/G1NYU/TSUGI/actions/runs/47701099042)
  and the [exact-source Windows test archive](https://github.com/G1NYU/TSUGI/actions/runs/47701099005/artifacts/16009357456)
  passed. The archive is a portable evaluation, not a release.
- The standalone production build passed five focused Chromium cases. Under
  the default dark palette at 440 px, the three sampled Track details labels
  measured 6.9:1 contrast. This is scoped evidence, not an app-wide
  accessibility certification.
- Recently added intentionally repeats its newest collections from the Library
  list; the queue-to-playlist browser test targets that exact region. Closing
  Track details returns keyboard focus to the dropdown or right-click
  origin; catalogue navigation instead leaves focus with its destination.
- [1d540c8 integrated browser CI](https://github.com/G1NYU/TSUGI/actions/runs/47701099514)
  exposed two fixture issues: card selection was ambiguous across two shelves,
  and the edition-cover fixture called decode before the ready image could
  be established. The follow-up scopes its Library selection, verifies the
  edition redirect with request-stage interception, and waits for the actual
  image to load. Neither fixture replaces physical or live-provider acceptance.
