# Trakt in TSUGI

The Standard **TSUGI Development** app is registered under the verified project owner account. Trakt granted [Production access](https://developer.trakt.tv/apps/293551?name=TSUGI) after a Standard application for device-code sign-in, read/write access and an estimated 50 monthly active users. The [privacy policy](https://g1nyu.github.io/TSUGI/trakt-privacy.html) and [non-endorsement notice](https://g1nyu.github.io/TSUGI/trakt-notice.html) are live. No end-user login, refresh, revocation or history write has been verified against a real Trakt account. No Windows installer is queued.

## Two independent paths

- **Hype:** On demand, send the selected public IMDb/TMDB ID to Trakt. Show the provider’s own whole-title positive and critical themes, with its analyzed comment count. Nothing is sent to NVIDIA, Gemini or another AI service. No Trakt account, local watch history or token is used. Cache only the small public summary in memory for up to one hour. No proactive requests.
- **Watch → Settings → Connections → Trakt:** Sign in with a Trakt device code and enable future tracking separately. Only a completion observed by the native Watch playback path with a supported exact film or episode identity qualifies. Manual marks, existing history, imports, partial progress, Anime, AIOStreams and non-identifiable entries are excluded. No entire series or season can be sent by mistake.
- The second path sends the exact media ID and UTC completion time to the connected Trakt account. It stores a bounded queue and rotating tokens in a separate Windows user-protected DPAPI file. The ordinary Watch profile snapshot remains readable by earlier TSUGI versions. An uncertain history write goes to review; it is not replayed. A refresh interrupted after it may have rotated the credential stops tracking for that profile until the user reconnects; queued plays aren’t resent with a possibly spent credential. User disabled tracking does not erase the app’s local Watch history or plays already written to Trakt.

## Existing reference: G1NYU/RE-Harbor

Use [Will’s RE-Harbor beta revision](https://github.com/G1NYU/RE-Harbor/tree/02593b5572595970cc9420582a9e13c607c64e52) as the behavior reference. The [settings panel](https://github.com/G1NYU/RE-Harbor/blob/02593b5572595970cc9420582a9e13c607c64e52/src/views/settings/trakt-panel.tsx#L65-L133) pairs code-based connection with account status and explicit disconnect. The [scrobble hook](https://github.com/G1NYU/RE-Harbor/blob/02593b5572595970cc9420582a9e13c607c64e52/src/lib/trakt/scrobble-hook.ts#L56-L116) distinguishes real play, pause, title/episode changes and completion; [playback sync](https://github.com/G1NYU/RE-Harbor/blob/02593b5572595970cc9420582a9e13c607c64e52/src/lib/trakt/playback.ts#L94-L130) imports newer checkpoints via Trakt but keeps their original timestamps. Those are references for full scrobbling and Continue Watching if added later. The current TSUGI Watch toggle promises future completions, not partial progress, Now Playing or history import. Keep those separate to avoid broadening what users send.

[RE-Harbor request code](https://github.com/G1NYU/RE-Harbor/blob/02593b5572595970cc9420582a9e13c607c64e52/src/lib/trakt/client.ts#L38-L95) coalesces refresh and protects the active session against a late response. It relies on its own token proxy for device exchange and refresh. [Stremio batches playback events to Stremio's own backend](https://github.com/Stremio/stremio-core/blob/5cddc90aa0a4ad28184422963a2aad42b63fe72c/src/analytics.rs#L154-L169), with separate history import. Reuse the flow and verification cases, not either app’s credentials, private service or tokens. Verify the supported direct flow with TSUGI’s approved Production app before enabling account writes.

## Acceptance

- [x] Development app registration, verified project GitHub identity, Standard tier.
- [x] HTTP 200 on the official sentiments route for a known film and show with the registered Development Client ID; no OAuth or private data. Device code issuance also returned 200 using the same ID.
- [ ] Native Windows end-to-end connected acceptance: test a disposable Trakt account, initial tracking off, actual authorized sign-in and refresh, one supported film and one episode only after opt-in, offline/ambiguous result, disconnect/revoke, and account separation. Do not send test events to the maintainer’s personal account without separate, specific authorization.
- [x] [Production](https://developer.trakt.tv/docs/create-an-app): publish the privacy and non-endorsement URLs, submit the device-code app, and verify that access was granted. No paid plan requested.
- [x] Verified the approved public Production Client ID: two known public film/series sentiments returned HTTP 200; device code issuance returned HTTP 200 with a 10-minute lifetime. No account authorization, refresh, writes or secret involved.
- [x] Registered the exact project-controlled HTTPS URI on the approved device app and read it back from Trakt. The static landing page neither handles codes nor proxies tokens.
- [x] The media-planners preview workflow defaults to the verified public Production Client ID for Hype; a repository variable can override it. No change to public release packaging.
- [x] The combined Windows test workflow uses the registered refresh URI only for the media-planners preview. This makes opt-in Windows acceptance possible; no public package enables this configuration.
- [ ] Verify rotation with a freshly authorized disposable account and a confirmed movie/episode receipt. Device-code issuance and the registered callback alone do not prove account sync.

## Draft privacy notice for the production application

TSUGI uses Trakt but is not endorsed or certified by Trakt.

If you request a Trakt brief in Hype, TSUGI sends Trakt the selected movie or series’ public catalog identifier. It does not send your watch history, account identity or credentials for this feature. TSUGI temporarily caches public briefs in memory while the app runs.

Trakt tracking is optional and is not publicly available yet. If you connect a Trakt account in an eligible preview, you authorize access on Trakt’s website. TSUGI never receives your password. Windows protects authorization tokens for your local Watch profile. If you separately turn tracking on, TSUGI sends the exact movie or episode identity and completion time for future completed playback. It does not send older activity, stream URLs, files or reading and listening activity through this connection. It does not send Trakt activity or account data to AI providers.

TSUGI retains up to 64 queued completions per connected Watch profile until they are delivered, you turn tracking off or disconnect, or you remove that Watch profile. If TSUGI cannot confirm a write, it keeps one local item for review and does not send it again. Disconnecting stops future updates and requests revocation from Trakt. It does not delete plays already stored there. Review or delete those plays in Trakt. See the [Trakt Privacy Policy](https://app.trakt.tv/privacy) for data Trakt receives. For general project questions see the [TSUGI repository](https://github.com/G1NYU/TSUGI); do not post personal viewing data, authorization codes or credentials in a public issue.
