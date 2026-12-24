# Eclipse add-on compatibility

TSUGI supports add-ons that expose the standard Eclipse music search and stream resources, respond to desktop cross-origin browser requests, and provide compatible direct audio or HLS. A private add-on URL is a credential: do not copy it into logs, fixtures, or bug reports.

A readable manifest is not proof of playback access. An add-on may expose track resolution but no search, advertise protected playback, or deny content requests even when its manifest is reachable. If a readable manifest advertises Widevine or FairPlay but offers no search, TSUGI explains why it cannot connect instead of implying a broken URL. A transport failure is reported separately. An HTTP access refusal is not a missing track and must not silently trigger cross-provider fallback.

For stream resolution only, HTTP 503 with a readable `Retry-After` delay in seconds means the add-on can be preparing the track. TSUGI waits at least as long as requested and retries the same track and provider up to three times within a 30-second budget after the first 503. Changing tracks or disconnecting the source cancels the wait. The add-on must expose `Retry-After` to cross-origin clients. An unexplained 503 does not retry, and HTTP 401/403 never become a missing track or a YouTube fallback. The behavior is covered in local tests; these tests do not establish which live add-ons return preparation responses.

See the [Eclipse add-on developer guide](https://www.eclipsemusic.app/docs#eclipse-only-addons) for its distinction between ordinary add-ons and Eclipse-only content access. TSUGI does not acquire or reuse official-client credentials, remove DRM, or claim support for a protected partner integration without a documented, authorized flow.
