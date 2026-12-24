# Automatic Discord Rich Presence

**Account linking is optional and separate.** A Discord account connection in a configured Beta 2 build uses the browser consent flow documented in [Discord account linking](discord-account-linking.md). It neither unlocks nor switches on Rich Presence. Connection and privacy settings for this local desktop activity remain independent.

**Webhook distinction (2026-12-06):** the [Discord webhook integration](discord-webhooks.md) is a separate channel-posting feature. The official release-announcement sender posted the verified Beta 1 announcement; personal sharing remains planned and explicitly opt-in. The registered Rich Presence application ID is public; webhook URLs are secrets. The existing local IPC settings and default behavior below have not changed.

TSUGI uses its registered public application identity (1575822403211362365) with the running Discord desktop client. New installations with no stored sharing preference enable Rich Presence automatically. No developer application, API key, token, bot, account linking or OAuth registration is required from users. Open App settings → Discord Rich Presence to turn sharing off, choose individual media or clear activity with Private mode.

Existing saved opt-out, Private mode and per-media choices are preserved. Legacy custom application IDs are normalized to TSUGI's registered identity; malformed or inaccessible preferences fail closed. Native startup remains disabled until the web session supplies a policy. This is local IPC, not proof of a working live Discord client; physical acceptance remains required.

The public identity is not a secret. Preferences remain device-local and excluded from portable backups. See the [official Discord Rich Presence guide](https://github.com/discord/discord-api-docs/blob/main/developers/discord-social-sdk/development-guides/setting-rich-presence.mdx) for activity metadata and timing concepts; TSUGI retains its existing local IPC transport.

## Visibility and lifecycle

- Separate choices cover Movies & TV, Music, Manga and Books. On fresh setup the master switch and media choices are enabled; existing explicitly disabled choices are retained.
- Video playback keeps priority. A visible manga or book reader takes priority over background music. Closing/hiding the reader returns to eligible playing music; paused music appears only while Music is visible.
- Movies & TV sends title, optional episode information, paused/playback timing and a validated public IMDb ID. Music sends title, artist and timing. Paused activities retain the sanitized episode/artist alongside the static position. Manga sends title, chapter and page. Books send title and page or percentage only after the renderer confirms opening.
- Existing optional video-browsing choices remain available under their own disclosure. They require master sharing enabled and video visibility; searching never sends the search query.
- **Private mode** and **Clear and pause sharing** clear activity and pause sharing until private mode is explicitly turned off. Private mode persists across restarts. Disabling sharing clears activity and cancels reconnect work.
- Clear commands bypass the normal four-second update spacing. An outstanding Windows IPC read notices a privacy-policy change at its next bounded pipe poll; closing the connection also releases the activity. The client/server IPC result still depends on the Discord desktop client.
- Webview exit disables the current native session. Reopening requires the saved policy to be loaded again; native startup itself is always disabled. A failed preference write fails closed for the current session and shows a persistence warning.

Only a closed public-metadata shape is sent. No playback URLs, local paths,
credentials, account IDs, arbitrary remote artwork or private server thumbnails
are accepted. On active Watch/Anime and supported Music playback, Discord may
receive a direct HTTPS image from a recognized public catalogue CDN. Both the
renderer and the native payload validate the exact host and path. Music can use
a recognized public catalogue cover for an active Eclipse track. YouTube
resize signatures are not sent; a canonical thumbnail from the same
video is used, including when a built-in YouTube track has no usable image.
When no safe Music cover is available, the app uses the fixed **Last Train**
headphones image. Ordinary Books use the fixed **Page Turn** book image.
Manga uses the existing monochrome and red `up-next-manga-scene.webp` illustration.
Active Light Novel chapter reading uses a separate fixed cozy anime reading
illustration (`light-novel-presence.webp`), with no local or extension reading
covers sent. Light Novel reading shares only a generic reading label under the
existing Books visibility setting. A verified IMDb video still uses its public poster when
no approved image is available, and browsing does not send artwork.
URL/path-like titles become a fixed private-title placeholder.

The two Activity links are **Get TSUGI** (latest GitHub release) and
**Join the TSUGI Discord** (the public invite used on the project website).
A known video keeps its IMDb destination on the activity details. Buttons
and images use the existing Discord desktop IPC path. Discord hides the buttons
in your own activity view; check them from another account.
Native status messages are fixed states; raw Discord responses, account
details, and socket paths are not shown or logged.

## The small TSUGI mark

When active media already has a large Discord image, TSUGI sends the approved [coral-and-ink badge](../branding/discord/tsugi-small-mark.png) as a separate `assets.small_image`, with “TSUGI” as its hover label. The transparent square PNG is inset to survive the circular crop in Discord's compact profile cards. The URL points to a specific Git commit and comes from the desktop app, never from a track, reader extension, or profile. There is no Developer Portal setup required for a user of the app.

The large artwork remains the public cover or the existing media-specific fallback, including distinct Manga, Book, and Light Novel illustrations. Browsing and Watch sessions without an approved image remain unillustrated. Private mode still clears the entire activity. This is separate from both the app's Windows icon and its Discord webhook features.

**Acceptance:** In an actual Discord desktop client, play a song with valid cover art and one that uses the fallback. Inspect the cover and little TSUGI mark together, then check Watch and all three reading states. Check a compact/mobile profile from another account where available, since layouts vary by client. Confirm browsing stays unillustrated and Private mode removes the card. The unit/IPC checks validate what TSUGI sends, not how Discord renders it.

## Integration

The implementation reuses the existing local IPC transport, with no new dependencies. It requires a validated `DISPATCH/READY` handshake, matches activity response nonces, bounds frames to 64 KiB, handles ping/pong control frames and reports unavailable/refused/failed states. Eligible activity reconnects at thirty-second intervals; private/off states do not connect. Incoming preferences are also enforced natively rather than relying only on disabled UI controls.

Discord's official [RPC documentation](https://github.com/discord/discord-api-docs/blob/main/developers/topics/rpc.mdx) documents `SET_ACTIVITY` and supported Playing/Listening/Watching activity types. Manga and books use Playing with an explicit Reading state because RPC has no Reading activity type. The [Rich Presence setup guide](https://github.com/discord/discord-api-docs/blob/main/developers/discord-social-sdk/development-guides/setting-rich-presence.mdx) documents local desktop Rich Presence without account authentication and the requirement for a valid registered Application ID. These were checked on 2026-11-26.

## Verification

- `packages/web/tests/presence.test.ts`: fresh setup, preserved opt-outs and malformed-settings fail-closed behavior, ID validation, independent per-media and private policies, reader/music priority, closed metadata projection, safe timing and text bounds.
- `packages/desktop/core/src/discord.rs`: policy/payload/ID/frame/nonce tests plus the actual worker driven by a deterministic transport, including clearing a queued title during the update gap and cancelling unavailable-client retries.
- `packages/web/tests/discord-presence-browser.mjs`: actual settings, automatic setup without an application-ID field, status feedback, local WAV playback, visible/hidden manga-reader priority, per-media choice, clear/private mode, restart persistence and failed writes.

Implementation files: `discord.rs`, `now_playing.rs`, `presence-model.ts`, `rich-presence.ts`, and `discord-presence-settings.tsx`; small lifecycle hooks sit in the existing video/music/manga/book components. No runtime download, workflow, stable release or public deployment is changed by this feature.
