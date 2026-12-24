# Anime Music: TV versions and full songs

Opening and ending cards have a **Play TV version** action. It opens a
separate player for the OP or ED from the show. Options are **Auto** (try
AnimeThemes, then Openings.moe), **AnimeThemes**, and **Openings.moe**. A
manual source selection is not silently overridden. **Find full song**
uses the ordinary Music sources and is separate from TV-version playback.

- [AnimeThemes](https://github.com/AnimeThemes/animethemes-api-docs/blob/main/docs/graphql/guide/getting-started/index.md)
  supplies audio from the original video. TSUGI requests an exact theme and
  prefers its official audio URL, or uses the same theme's WebM where
  audio is absent. The TV playback lookup uses the documented GraphQL
  endpoint at `rs.animethemes.moe/graphql`, not the legacy REST endpoint.
  MAL IDs must match a verified MAL resource rather than an AnimeThemes
  numeric ID. Dubbed groups are never substituted for an original cut.
  No key is needed for the public lookups.
- [Openings.moe](https://openings.moe/hub/dev/api.php) supplies the clip as
  video. TSUGI checks exact series, song, artist, OP/ED and sequence on
  tagged clips. An untagged clip can be browsed by series and theme
  number. A song credit can select one only through a vetted, exact
  season and numbered slot. Both paths use strict UID and verify the
  detail entry again. Conflicting metadata does not play. Playback uses
  the provider's streaming host without rehosting the clip.

A clip pauses existing Music when it starts, without replacing the queue,
source preference or playback history. Closing the preview stops it.
On API or media failure Auto tries the other TV source without guessing a
different recording. If neither source can serve the exact cut, retain
the full-song action and show the unavailability message.

The browser fixture verifies audio/video startup, an API failure, media
failure, manual choice, keyboard dismissal and compact size with synthetic
clips. Public endpoints and media are checked separately from the
synthetic fixture. On December 11, 2026 the legacy AnimeThemes REST lookup
returned HTTP 503, but GraphQL returned exact public audio and video
links for One Piece OP1 and Attack on Titan OP1.

## Video catalogue

The **Videos** tab beside **Openings** and **Endings** jumps to a
dedicated section just below the spotlight, above the theme shelves.
The chart, audio themes, series lookup and saved themes remain
on the same screen. Filter the Openings.moe catalogue by openings or
endings and by anime, song or artist. The section fetches the public clip
list as it comes into view and resolves the exact chosen UID only when
you watch. It does not depend on AnimeThemes metadata. **Auto** starts
with Openings.moe and tries AnimeThemes only for the same theme's video;
it never silently plays audio in Videos. Catalogue art is reused only for
an exact credited title and theme. The built-in OP/ED tile is used when
no unambiguous artwork matches.

The video fixture checks the dedicated route, filter results, exact-video
playback while AnimeThemes is unavailable, no audio-only substitution, and
compact layout. The [official 11eyes credits](https://www.marv.jp/special/11eyes/)
conflict with two Openings.moe catalogue rows; those reversed entries are
excluded until their listed credits are corrected.

## Finding a theme when a source has no clip

**Find themes** supports **Series**, **Song**, and **Artist** searches.
Song and artist search use [Tenrai's public theme filters](https://api.tenrai.org/changelog)
and verify the returned series' matching OP/ED credits. Credits do not
promise a playable clip. The Videos filter also surfaces a small set of
verified publisher links that open on YouTube. A matching link can also
appear when TV playback is unavailable. It never replaces a manually
selected TV source or opens automatically.

On December 11, 2026, Openings.moe's list did not contain One Piece. For
“We Are!” the TV option cannot make Openings.moe play that clip; the
[publisher’s upload](https://www.youtube.com/watch?v=YoeP9w5UIlg) is a
separate link. Openings.moe had two openings and two endings for the
first Attack on Titan season, all without song metadata. All four exact
MP4 URLs answered a byte-range request. The season-one mapping uses MAL
ID 16498 and exact numbered slots. It does not apply to later seasons.
