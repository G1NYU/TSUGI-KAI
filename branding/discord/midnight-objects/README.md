# Rich Presence: Midnight Objects (new design candidate)

Release v1.0.5 exact tag `85347b553f573b4786c0d35fa61707d74a1a2601` still uses the fixed pre-existing Up Next WebPs in `packages/desktop/core/src/discord.rs`. Cinematic was only a preview, not included in the release. No evidence of image-render failure in Discord yet. New art is independent of the prior collection.

Five original vector object studies, 1024×1024 stills, 32-frame 384×384 GIFs and 24-frame 1024×1024 WebPs. The motion is smoothly looping drifting object rotation and illumination (with a rotating record indicator). It has no strobing. The composite board is only a comparison, never a Rich Presence URL.

Discord's [official SDK documentation](https://docs.discord.com/developers/discord-social-sdk/development-guides/setting-rich-presence) supports animated GIF/WebP/AVIF from external URLs (not uploaded asset keys). TSUGI uses older local Discord IPC, so the doc alone is not proof of actual client animation. No public assets uploaded. No user's Discord settings or profile modified.

## Proposed acceptance sequence

1. On approval, stage only individual `manga.webp` and `manga-still.png` on the existing first-party public GitHub asset host, pin exact commit raw URL, confirm HTTP 200 / animated WebP and byte checksum. Animation should first be proved in an isolated Discord desktop client with real TSUGI IPC, using explicit sharing opt-in. A true visual comparison needs several seconds of frames from the activity card, not just IPC success.
2. Swap only `MANGA_FALLBACK_ART` in the proof. Switch Manga → Light Novel → ordinary Books → Private mode. Preserve dedicated light-novel and book art; Private mode must clear activity entirely. Ensure no access tokens, custom artwork providers or user-specific URLs are added. Current tests already exercise this mapping.
3. If observed motion and approved design, publish all individual assets and pin their immutable paths. Keep current safe Watch/Music title/album artwork ahead of the generic fallback, and small TSUGI brand mark unchanged. A cover-backed track/movie will therefore retain its cover; if the user wants motion for these too, explicitly choose between preserving cover as primary and animated activity icon or replacing the cover with animated primary art. No accidental replacement of the user's chosen cover.
4. Add exact per-media mapping regression, existing tests for approved cover priority, private-path rejection, browsing with no artwork, and existing privacy/clear tests; verify actual renderer and native client before installation. Source-only test or external docs cannot establish that Discord shows animation.

No release or publication authorized by this proof. No source modifications in the shared project.
