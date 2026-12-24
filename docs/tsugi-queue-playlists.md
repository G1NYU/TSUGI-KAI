# TSUGI queue playlists (MN8)

The shared Playback queue includes an explicit **Save queue as playlist** action.
It creates a separate named Library playlist in displayed queue order; active,
upcoming and earlier occurrences remain separate even when the same recording
appears twice. Saving never starts playback, changes the live queue, consumes
Play next, or stays open after a successful save. Keyboard focus returns to the
same control when the form closes. The queue retains its existing quiet control
styling and responsive layout (Unslop, Damir Sokolovsky / @heydamir, CC BY 4.0).

The save is atomic. It retains original connected-provider IDs and content-addressed
Vault audio, without artwork/transport URLs or live queue flags. Pending imported
tracks remain metadata-only; resolving them does not reuse a foreign provider ID.
Temporary file/folder sessions and disconnected sources do not get silently
dropped. When the complete playlist can be resolved, Play all and Shuffle can
play across its connected providers and local copies while preserving each
occurrence's source. Imported-only matching remains lazy; a mixed collection with
an unavailable entry stops before replacing the current queue.

A saved playlist row can move earlier or later in **Original order** when the
playlist is not filtered. That edits the original stored occurrence only and
does not reorder the playing queue. Provider-owned saved albums and artists
retain their source order. The Chromium fixture reorders the mixed-provider
playlist and checks that its live queue does not change.

Focused checks: separate saved copy, duplicate occurrences, exact source
ownership, no transport restart, next-priority retention, keyboard cancellation,
and sequential YouTube Music to SoundCloud playback using synthetic provider
fixtures. Playlist folders, descriptions, sorting and wholesale edit actions
remain explicit MN8 work; this is not final milestone acceptance.

## Eclipse playback fallback

On a confirmed Eclipse stream miss (HTTP 404/410 or an explicitly empty
stream), or an explicit known-song lookup with no unambiguous result, TSUGI
tries the other connected audio sources in their installed order. Turn this off in
**Music sources → Try other connected sources when Eclipse can’t find a song**. It sends
the song title and artist, not another provider's track ID. It accepts only
an unambiguous recording match, excludes mismatched versions and durations
when known, and stops after the first playable result. Ordinary search
does not fan out or autoplay; permission, rate-limit and decoder errors
are not treated as missing tracks.

Playback history reflects the source that actually played. The original
playlist and queue IDs, ordering and selected browsing source stay intact.
Switching tracks cancels an outstanding fallback. A resolver test checks
ordered skips, ambiguous recordings and cancellation; the browser fixture
checks actual audio startup on a third source, exact Anime Music song
lookup, protected responses, and the original queue/provider ownership.
