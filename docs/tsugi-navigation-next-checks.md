# TSUGI navigation checkpoints

Development branch: `research/app-wide-polish`. Keep the source, browser, native,
package integrity and installed Windows acceptance evidence separate. None of
these development slices publishes a release or closes a whole milestone.

## December 8 acceptance recheck

Focused Chromium against the current development source, using synthetic data and native fixtures:

| Milestones | Freshly exercised | Still not proven by this run |
| --- | --- | --- |
| MN1–MN2 | Nested catalogue history, loaded filters, saved owner identity and no playback restart | Physical detached-player/history behavior, remaining provider identity paths |
| MN3–MN4 | Explicit artist co-credits, sorted discs and exact duplicate-occurrence playback | Broader appearance/edition coverage and live provider metadata |
| MN5–MN6 | Source-owned Eclipse actions, exact MusicBrainz recording/edition lookup and artwork fallback ownership | Installed floating player and live Windows provider/metadata behavior |
| MN7–MN10 | Follow and reopen without starting audio, exact queue snapshots, explicit artist/album radio and compact source-owned track details | Broader organization and live-provider acceptance; account-connected scrobbling remains separately scoped |
| RN1–RN5 | Directional and chronological keyboard navigation, scanlation/page resume, exact viewport return and confirmed continuous reading | Complete installed/physical Windows acceptance including mouse and DPI behavior |
| MN11 / RN6 | Targeted regressions only, no new installer | Final installed build, accessibility and physical/live acceptance |

These checks do not close whole milestones or supersede the individual requirements below.

## Follow-up verification

- **Watch subtitle fonts:** Local TTF/OTF import, browser preview, removal and
  restored selection pass focused browser coverage. [Windows validation](https://github.com/G1NYU/TSUGI/actions/runs/47938709016)
  passed bounded parsing, private storage, pinned mpv/libass rendering of a
  generated clip with a selected SubRip track and compilation of the Windows
  shell. The installed player workflow and a real user's chosen font remain
  separate acceptance checks. Imported files are device-local. Styled ASS
  tracks keep their authored styles unless the existing override is enabled.
- **MN8 imported Shuffle:** Local Chromium now exercises the actual Library
  Shuffle button, shuffled startup, preserved saved order and the next
  occurrence. This complements the existing 1,000-row first-match unit gate.
  It does not imply acceptance on all live providers.

- **MN1**: Library selection, text/source filters, sort and focus survive tab
  unmounting in Chromium. Submitted Search queries and their results restore
  without new requests; nested artist and album visits restore filters and
  loaded discography after an outer navigation. Loaded playlists restore and
  request continuations only on explicit Load more.
- **MN2**: A saved track with an explicit provider ID cannot silently fall back
  to a matching local file or another provider. A missing owner preserves active
  playback and tells the listener to reconnect; metadata-only imports keep their
  existing matching behavior. Chromium covers equal IDs/labels and different
  provider ownership. Shared identities for the remaining provider paths remain open.
- **MN3**: Credited collaborators derive only from tracks where the original
  artist and another verified artist share an explicit provider credit. Keep
  these separate from similar artists and don't infer roles or appearances.
  Focused Chromium verifies exact co-credit navigation without audio playback.
- **MN5**: Windows test must use the actual floating player from a running track,
  with normal and narrow sizes. Open each artist/album byline, then Back; verify
  the correct catalogue owner, usable keyboard focus, detached window state, and
  uninterrupted audio. Repeat with a source that has no verified catalogue links.
  This requires a gated installed Windows candidate, not a Linux browser fixture.
- **MN6**: Lookup only on explicit request under Collection details & sources;
  groups are not editions. Focused Chromium and isolated native checks passed.
  Artist, recording and release-group lookups, attributed group artwork and
  explicit edition previews pass focused browser fixtures. A user-selected
  MusicBrainz edition never replaces provider artwork. Live Windows lookups
  remain open; the public API returned 403 from the development environment.
- **MN7**: On verified YouTube Music and Eclipse artist pages, Follow/Unfollow
  works locally. The Library's Following section keeps provider IDs distinct, survives
  reload and opens the exact artist without starting audio. No account writes,
  background requests or track/artwork snapshots. Recently added collections
  use real new timestamps and do not invent dates for legacy entries. Follows
  and dates remain local; compatible managed backup v1 intentionally retains
  its earlier playlist-and-track schema.
- **MN8**: Ordered named queue snapshots and mixed-provider playback passed focused
  browser tests. Removing one of several identical playlist rows now preserves
  sibling occurrences and the live queue. Track details finds exact source-owned
  occurrences in manual playlists and opens them without touching active audio.
  Manual playlists can rename, add a description, use one folder and pick artwork
  already in the playlist. Presentation fields survive local use and individual
  playlist JSON export/import; the existing managed library v1 file does not yet
  carry them. Manual playlists can select exact visible occurrences, append
  them or play them next, and review batch removal. Compact Chromium confirms
  that removing a selected duplicate leaves the live queue untouched. Broader
  imported shuffle and queue acceptance remains open.
- **RN4**: A real browser proves exact translated chapter and saved page resume.
  A failed next-chapter open releases both native fixture sessions and returns
  keyboard focus to the original row. A long-list fixture verifies exact row
  anchoring despite height changes above the chapter list.
- **RN5**: Retrying an unconfirmed progress save or failed session close resumes
  the same explicit pending action, against the same chapter session. Moving to
  another page cancels that pending exit. Browser fixtures cover delayed save,
  failed completion acknowledgement, failed close and successful retry. A fresh
  scroll fixture refuses to finish after skipping unseen pages, ignores held
  chapter keys, and advances once after a successful completion acknowledgement.
  Installed Reader states remain open.
- **RN6**: Focused Chromium exposed global arrow focus navigation stealing
  the second page turn in the active Reader. The fix lets the visible canvas
  claim its configured keys before spatial navigation without taking keys from
  text fields, sliders or open overlays. RTL single-page turns, chronological
  chapter changes, focus mode, chapter-search ownership and unchanged Music
  playback pass the new regression. Physical Windows acceptance remains open.

Read the main ROADMAP.md table for the full MN1–MN11 and RN1–RN6 scope.

See the [Windows preflight](tsugi-navigation-windows-preflight.md) for the exact-source staging gate.

### Provider-scoped navigation and Track details

The [Eclipse addon protocol](https://eclipsemusic.app/docs) sends labels, not
guaranteed artist and album identifiers, on standalone tracks. When an exact
artist or album detail gives its own ID, library tracks can carry the contextual
link back to that same configured source. A track with a conflicting album
label or a combined artist credit is not relabelled. Source-bound links are
not transferred in playlist JSON, cannot be replayed against a second addon,
and never alter playback. Search rows without verified links remain plain text.

Track details can request attributed MusicBrainz production, writing and
explicit featured-artist credits after an exact recording match and a second
explicit action. It never infers a featured artist from ordinary co-credit
punctuation. Local metadata lookup uses a public recording code only when one
is present; it does not search by local filenames or tags. Scrobbling and
account-connected stats are not part of this change.

[Verified Windows x64 test copy](https://github.com/G1NYU/TSUGI/actions/runs/47697780898/artifacts/16007613427): 6c563e6 passed the browser, native and source-matched archive integrity jobs. The test copy expires December 13 at 20:38 UTC. Physical WebView2 playback and Reader remain separate checks.


## Mood and genre discovery

Discover opens the YouTube Music mood directory only on request. The native
transport accepts a category token only if that exact token is still in the
provider directory and opens only the fixed category endpoint. The web
focus regression verifies no automatic request, one chosen category, Back to
the original button and uninterrupted audio. The metadata route for Eclipse
keeps the existing explicit track-match workflow instead of changing its source.
