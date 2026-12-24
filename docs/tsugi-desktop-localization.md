# TSUGI desktop interface languages

Choose **App settings → General → App language**. **System** follows the first supported language reported by the OS. An explicit choice takes effect without restarting TSUGI, stays on this device, and applies to all media sections and the TSUGI floating player. It does not change library metadata, media audio or subtitle preferences.

Spanish (`es`), Korean (`ko`), Japanese (`ja`), Russian (`ru`), Portuguese (`pt`), Indonesian (`id`) and French (`fr`) use the shared Lingui catalog workflow. The new catalogs contain machine-assisted translations and a reviewed glossary for common navigation, playback, Library, Reader and Settings actions. Existing community translations were retained except for terminology updates. Untranslated messages fall back to English; titles from providers and native Windows Setup or updater dialogs are not translated by Lingui.

## Verification

- Use `pnpm -F @aiostreams/web build:standalone` so Lingui refreshes the source and computes the available languages from current coverage.
- Run the `verifyTsugiAppLanguagesBrowser` verifier in `packages/web/tests/reader-browser-smoke.mjs` to check the production picker, live locale changes, playback continuity, compact layout, persistence and reset to System.
- Preserve the distinction between explicit Lingui IDs and generated IDs with the same English label when editing catalog entries.
