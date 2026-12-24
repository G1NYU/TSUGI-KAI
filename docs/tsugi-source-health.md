# Source Health

Source Health is in **App Settings → Connections**, with the same unambiguous colour and text on installed source rows. It is session-local and sends no background network probes.

- **Read → Manga → Browse:** **Check source** asks only that installed extension for its normal first Popular catalogue page. Empty-but-valid results are online. A native bridge, parser, or extension error is **Check failed** rather than an invented website outage. Recent chapter-list results are tracked separately from the catalogue. Local comics and cached chapters do not report network health.
- **Read → Light Novels → Extensions:** Check runs the selected, approved source’s existing Popular request inside the same bounded worker. Browsing and opening live chapters record separate evidence. Reading a downloaded chapter does not turn a source online.
- **Watch → Addons:** Check uses a configured catalogue that needs no search or user input. For stream-only addons, ask for streams as usual. A returned group with no streams is limited, not a confirmed outage. Auth and rate limits also appear as limited. An identified network failure is offline. Results remain isolated to the active Watch profile.
- **Music → Sources:** Check an advertised Eclipse catalogue or the native YouTube Music discovery response. Search-only sources can be checked by running a normal search. No test audio, account changes, or queue interruptions.

Unchecked sources start grey. Results expire after 15 minutes; new package revisions and disconnected sources do not inherit old health. Diagnostics copies only counts by workspace and status, never source identifiers, connection URLs, catalogue terms, media titles, or raw errors.

Reference: [Uptime Kuma's status component](https://github.com/louislam/uptime-kuma/blob/master/src/components/Uptime.vue) distinguishes up, down and pending with a visible status label. TSUGI implements its own status display and observes approved media operations rather than scheduling uptime monitors.
