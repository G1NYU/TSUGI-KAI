# Discord account linking on Windows

This optional connection verifies your Discord identity and shows your linked account under **App settings → Connections → Discord account**. It is not required for local Rich Presence and does not change any sharing preferences, post messages, add a bot, join servers, or read your DMs. The account connection and [channel webhooks](discord-webhooks.md) are separate.

- **Connect Discord** opens Discord consent in your system browser. TSUGI asks only for the [Discord OAuth2 `identify` permission](https://docs.discord.com/developers/topics/oauth2#shared-resources-oauth2-scopes), not email, messages or server membership.
- **Cancel connection** ends the pending attempt; a late callback cannot link your account after cancellation.
- **Disconnect** removes TSUGI's local connection. If Discord does not confirm revocation, open **Discord → User Settings → Authorized Apps** and revoke TSUGI there.

## Beta 2 activation and acceptance

The Windows app only advertises this option in a configured build. Before enabling the feature, verify the TSUGI Discord application (`1575822403211362365`) has this exact registered redirect: `http://127.0.0.1:38764/discord/oauth/callback`. Set `TSUGI_DISCORD_OAUTH_ENABLED=1` for the targeted Windows build only after the maintainer verifies the portal configuration. Do not request or embed any client secret. The [official Discord OAuth2 contract](https://docs.discord.com/developers/topics/oauth2) supports authorization-code exchange with S256 PKCE without a secret.

TSUGI verifies the profile once during consent. The access token is discarded after the profile check, and only the account label and the credential needed for revocation are retained in a local Windows user-protected store. The link is restored on restart without a network request or token refresh. It records the last verified identity; it is not an active Discord API session. Neither the credential nor the account link is included in portable backups. When verifying the maintainer setup, test secretless revocation; if the registered app rejects it, keep the in-app local removal and explicit **Authorized Apps** fallback. Secretless refresh would require public-client configuration, and this feature does not attempt it.

Test explicit authorization, browser cancellation and denial, wrong/late state, local port unavailable, restarting the app, disconnect and revocation uncertainty. The renderer must never receive a token, callback code or verifier, and the flow must not change Rich Presence or Private mode. This feature is not verified against a live Discord account until those checks are completed.
