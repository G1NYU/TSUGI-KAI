# TSUGI MusicBrainz enrichment (MN6)

Keep catalogue enrichment separate from playback. MusicBrainz IDs identify metadata, not media source or queue entries. Start with an explicit lookup from a collection page, never a scan of the user's library. The native client should use a contactable User-Agent, a process-wide rate limit of at most one MusicBrainz request per second, cancellation and a small metadata-only cache. Do not send playback URLs, account identifiers, file paths or credentials.

## Album lookup

Collection details use an explicit action to send only the album title and artist
to the fixed MusicBrainz release-group endpoint through the main Windows shell.
The renderer does not request MusicBrainz directly. The native client serves one
live lookup at a time with at least 1.1 seconds between starts, disallows
redirects, and limits response size and its temporary metadata cache. Leaving the
collection cancels outstanding work and ignores any late result. An exact match
links to the album group with MusicBrainz attribution; ambiguous or partial
results leave the provider metadata unchanged. There are no account identifiers,
scans, credentials, provider IDs or playback URLs in these requests.

## Artist and recording lookup

The same explicit action is available on an artist page and in Track details
for a connected original source. Public artist names must match uniquely on a
complete response; a shared name alone is not enough to pick one of multiple
artist identities. For recordings, require the exact normalized title and
artist and additionally confirm the exact ISRC when one was supplied. The
native rate limit, cache and cancellation are shared across all entity types.
Only the explicitly requested public display fields are sent; no playback
identifier, device path, background scan, or analytics request is added.

## Cover edition policy

Keep working provider artwork. MusicBrainz distinguishes the album as a release group from a specific physical or digital release. The Cover Art Archive may pick any appropriate release's front artwork to represent a group. Use that result only as a labelled generic fallback on a group view. On a specific release view, use Cover Art Archive only after separately verifying that edition's release ID and its link to the matched group; otherwise retain the placeholder. Do not guess from search order, release year alone, or a recording ID.

Fixture: [Random Access Memories release group](https://musicbrainz.org/release-group/aa997ea0-2936-40bd-884d-3af8a0e064dc) and [10th Anniversary release](https://musicbrainz.org/release/e65fcfb0-02dc-407c-ab28-8168dafcb999). Verify that existing provider art is untouched, group art does not fill the anniversary edition, an exact edition uses its own ID, and unknown or cross-group release IDs do not trigger art requests. The collection’s MusicBrainz result now offers an explicit group-art preview
only when the provider cover is absent or every candidate has failed to decode.
The preview has Cover Art Archive attribution and identifies the image as a
group cover. It lives inside Collection details & sources and never replaces
the specific album's portrait. Working provider images and retained degraded
decodes are kept. Real Chromium fixtures cover a successful provider image,
an absent image, a nonempty broken image, a redirect and a final 404.
Exact-edition fallback still requires a separately verified edition mapping.

Primary references: [MusicBrainz Web Service](https://musicbrainz.org/doc/MusicBrainz_API), [rate limiting](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting), [release groups](https://musicbrainz.org/doc/Release_Group), [Cover Art Archive API](https://musicbrainz.org/doc/Cover_Art_Archive/API), and [MusicBrainz data licenses](https://musicbrainz.org/doc/About/Data_License).

## Recording credits

After an unambiguous recording lookup, **Show MusicBrainz credits** makes an
additional explicit lookup using only the verified recording MBID. The native
client shares the existing limit, cancellation and transient cache. It uses
[MusicBrainz relationship includes](https://musicbrainz.org/doc/MusicBrainz_API#Relationships)
to show [production on the recording](https://musicbrainz.org/relationship/5c0ceac3-feb4-41f0-868d-dc06f6e27fc0)
and composer, lyricist and writer credits on
[its linked works](https://musicbrainz.org/relationships/recording-work).
The UI labels the source and does not infer a role from a title, a credit string
or an artist's playback provider. Contributions are optional and incomplete:
an empty response is not a claim that no one held those roles.


## Editions and artist appearances

An exact release-group match can list the first edition entries provided by
MusicBrainz, at most 25 per lookup. Only a selected listed release can load
its Cover Art Archive preview; this never chooses or changes the playback
edition or replaces provider artwork.

After an exact artist lookup, the [MusicBrainz track-artist browse endpoint](https://musicbrainz.org/doc/MusicBrainz_API#Browse)
can list releases with a track credit for the artist but not a whole-release
credit. Extra pages require an explicit action; duplicate release IDs are
removed between pages. These are attributed references, not playback matches
or an assertion that the catalogue is exhaustive.
