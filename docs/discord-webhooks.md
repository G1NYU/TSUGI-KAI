# Discord webhooks — TSUGI

The official release sender posted the GitHub-verified [0.9 Beta 1](https://github.com/G1NYU/TSUGI/releases/tag/v0.9.0-beta.1) announcement. The optional [Discord account link](discord-account-linking.md) is separate; an account link cannot send a webhook or grant server access.

**2026-12-06 / D6 live delivery confirmed; D1 Windows registry CI passed; D2 integrated browser CI passed; D3 implemented, cumulative release gates pending.** Discord incoming webhooks post messages into a configured channel without a bot or persistent Discord connection. They are separate from [local Discord Rich Presence](discord-rich-presence.md). A webhook URL contains a credential; possession permits posting to its channel. Treat the entire URL as secret.

## Official TSUGI release announcements

The maintainer-only sender lives at [`.github/scripts/discord_release.py`](../.github/scripts/discord_release.py), with [isolated tests](../.github/scripts/test_discord_release.py) and [reusable workflow](../.github/workflows/tsugi-discord-release.yml). It runs server-side in GitHub Actions; nothing is embedded into the TSUGI executable, web bundle or user profile.

### Configure the destination

1. In Discord, open the desired text channel's integrations/webhooks settings. Create a new webhook with the TSUGI name and mark if desired. Delete/recreate a webhook whose URL has been shared outside its intended secret store.
2. Open [TSUGI repository Actions secrets](https://github.com/G1NYU/TSUGI/settings/secrets/actions/new). Name the new repository secret exactly `TSUGI_DISCORD_RELEASE_WEBHOOK`. Paste the fresh URL directly into the secret field, not a chat, command, issue, source file or screenshot.
3. Save the secret. No live post occurs merely by saving it or pushing documentation; the owner explicitly requests the first announcement. Use a normal text/announcement channel rather than a forum/media thread endpoint for this version.
4. Confirm the first message in the intended channel. Remove/rotate the secret to stop delivery. Do not retry an uncertain post until the channel has been checked.

### First announcement and recovery

For an explicit one-off announcement of an existing published stable release on the active development branch, create or deliberately change `.github/tsugi-discord-announcement.json` with **only** the public tag and exact application commit:

```json
{
  "tag": "v0.1.13",
  "commit": "ce9f2b47d869769956e4c15239f8793dd4aef5e6"
}
```

Push the reviewed request to `research/app-wide-polish` with commit marker `[announce tsugi release]`. Do not add a package or publish marker. The sender checks the exact public stable tag, matching lightweight commit ref and uploaded installer/checksum metadata with SHA-256 digests and canonical download URLs. The workflow refuses forks, drafts, prereleases, missing or ambiguous assets, malformed destinations and mismatched tags/commits. A fresh request may post another message; it is not an exactly-once protocol. Workflow reruns skip delivery and uncertain delivery never automatically retries. Inspect the channel first.

### Future automated publication

Use the reusable workflow **from a new version-specific publication branch**, after its existing publish job has verified the tag and both assets. Do not modify completed historical publication branches or default-branch upstream workflows. In the new publisher, keep the current gate and append a separate job (adapt output names only after checking the publisher):

```yaml
  announce:
    needs: [verify, publish]
    if: needs.publish.result == 'success' && github.run_attempt == 1
    uses: ./.github/workflows/tsugi-discord-release.yml
    with:
      tag: ${{ needs.verify.outputs.tag }}
      commit: ${{ needs.verify.outputs.commit }}
    secrets:
      TSUGI_DISCORD_RELEASE_WEBHOOK: ${{ secrets.TSUGI_DISCORD_RELEASE_WEBHOOK }}
```

The version-specific publisher must include the sender/workflow from the development branch in its checked-out tree. Pass only the one named secret, never `secrets: inherit`. GitHub-generated release events from the publication job's `GITHUB_TOKEN` do not reliably start a second release-event workflow; the explicit reusable job avoids that dependency. The notification is optional and non-blocking after publication; missing secret skips delivery, failure produces a fixed warning, and no existing release is modified. No notification on a failed build or on ordinary source/documentation pushes.

The branded embed contains stable version, public release/changelog link, Windows installer and SHA-256 link, and abbreviated public source commit. It never forwards raw release text, job logs, private media or credentials. `allowed_mentions` disables user, role and mass mentions; Discord's `wait=true` response is required for confirmation. HTTPS-only canonical Discord endpoints, no redirects/proxy forwarding, 15-second I/O timeouts, a 1 MiB response cap and no delivery retries bound the request. A valid GitHub asset digest is release metadata, not an independent code-signing certificate. The existing installer verification gate still owns byte-level validation.

## Personal webhooks inside TSUGI — D1–D3 (v0.1.14 scope)

The official release channel is never a default destination for personal media activity. This is a separate local Windows feature under development, not present in the published installer.

D1 native candidate: `stremio/registry/discord_webhook.rs` integrates the existing encrypted per-profile snapshot. Up to eight destinations per profile; adding or replacing a credential disables that destination, and Private mode defaults on. D1 connection tests and D3 manual shares require explicit confirmation; both preview operations are local. No arbitrary embeds, automated events, endpoint readback or export. One native delivery at a time; no queued or automatic retries. Private mode, profile changes and configuration mutations cancel before send authorization. A request already authorized cannot be recalled; a timeout or ambiguous result is reported as uncertain and must be checked in Discord before another explicit test. Rate limits defer subsequent attempts. Only fixed result codes cross the bridge. D2 must present these constraints and handle all result states. Windows registry [CI 47623166698](https://github.com/G1NYU/TSUGI/actions/runs/47623166698) passed 150 tests (one ignored), including all eight webhook fixtures. Live personal test remains pending.

D2 adds an on-demand destination manager in App settings alongside Discord Rich Presence. It reads the active native profile, uses write-only password inputs, requires enablement and Private mode off before preview/test, confirms removals, displays only the exact fixed native preview, and distinguishes confirmed, cancelled, rejected, throttled and uncertain outcomes. No browser storage of credentials; no automatic delivery. [Integrated browser CI 47623764217](https://github.com/G1NYU/TSUGI/actions/runs/47623764217) passed. Use a separate test data folder: backward compatibility of new native snapshot fields with older builds has not been established.

D3 adds Share to Discord to existing media actions. Choose an enabled destination, edit title/details, optionally add rating/comment, and review the exact native-generated message. The native review is profile- and destination-bound, single-use, expires after two minutes, and is invalidated on configuration/profile changes. Only typed public catalogue identities are accepted; optional artwork is limited to generated YouTube and Open Library public URLs. Local music, unindexed books and completed Vault items require a manually entered display title. The conservative plain-text validator rejects URLs, paths, mentions and credential-like strings; edit a rejected title before retrying. No background media sharing or recaps. D4 and D5 are deferred. Cumulative native/browser/installer validation is pending; physical personal delivery remains unverified.

| Milestone | Acceptance boundary |
| --- | --- |
| D1 | Native secure credential storage (inspect/reuse existing OS-protected storage), per-profile destination identity, strict Discord URL validation, bounded typed payload, cancellation, rate-limit handling, safe status, redacted failure and no secret in renderer readback, export or diagnostics. |
| D2 | App settings → Integrations → Discord: add, mask, replace, test, preview, remove and multiple destinations. Explicit enable/disable, Private mode and per-profile permissions; match existing settings layout and keyboard access. |
| D3 | Reviewed Share to Discord action in the shared context menu for Movies, Series/Anime, Manga/Books, Music, Stories and supported Vault media. Canonical catalogue links, reviewed artwork, optional rating/comment, exact destination confirmation. No provider URLs, file paths, credentials, history dumps or automatically shared search text. |
| D4 (deferred) | Per-destination event routing for completed media, milestones and explicitly enabled notifications. No automatic activity by default, deduplication and bounded delivery; no data leaves the device until the user opts in. |
| D5 (deferred) | Local weekly recap with explicit preview and manual share first; optional scheduled send only after clear timezone, timing, frequency and opt-in acceptance. No central telemetry. |
| D6 | Official release sender implemented and tested; first message confirmed in run 47622772160; invoke reusable workflow from the next successful new publisher. Private build-failure channel is an optional separate follow-up, not part of the current destination. |

Keep user-owned webhook preferences independent from the existing Discord Rich Presence defaults. Private mode must block any personal sends, including queued work; consider a separately reviewed manual action after clear destination confirmation only if the maintainer explicitly approves that behavior. Preserve all existing media tracking, profile handling and playback.

### Verification and source references

- Local: `python3 -m unittest discover -s .github/scripts -p test_discord_release.py -v` — ten tests passed, including credential redaction, explicit request, tag/asset refusal, no retry and no mentions. Workflow YAML parsed with secret scope and rerun gate checked.
- GitHub Actions [47621454858](https://github.com/G1NYU/TSUGI/actions/runs/47621454858): ten tests passed; send job skipped by design. Code [2e54537](https://github.com/G1NYU/TSUGI/commit/2e5453791cbbf0ef09c4e394c9fc513a03110534) matches the locally tested blobs. First live delivery confirmed in [run 47622772160](https://github.com/G1NYU/TSUGI/actions/runs/47622772160) from request `3ba454b`. Do not resend this release.
- Public API contract: [Discord Execute Webhook](https://github.com/discord/discord-api-docs/blob/main/developers/resources/webhook.mdx#execute-webhook) and [GitHub Actions token event behavior](https://docs.github.com/en/actions/concepts/security/github_token#when-github_token-triggers-workflow-runs). No third-party action or dependency was added.
- [Roadmap](../ROADMAP.md), [handoff](../HANDOFF.md), [progress](../PROGRESS.md), [release notes](releases/v0.1.13.md).
