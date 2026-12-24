# In-player Episode Selector

The standalone Watch player uses the maintainer-approved Episode Selector
prototype (HTML SHA-256 `adf3da18217080b6374c6939bf554438a9ed26e5239802a2dc78c110320bbe8a`).
It shares the Subtitle Selector surface, spacing, filters, square rows,
selection accent, preview and action bar. Its episode-specific columns use
the current theme and only provider-supplied artwork, synopsis and known
duration or progress. A missing still uses the film glyph, not another
episode's artwork. The prototype's sample data is not shipped.

Opening and filtering the panel only reads exact history for the active
Watch profile and title. Selected and currently playing remain distinct.
Play selected episode opens the existing stream selector for that video;
Cancel and Escape return to Episodes. The separate Playback preference
affects pressing Next Episode, not selecting other episodes here.

The Chromium fixture checks wide and compact geometry, theme treatment, exact
current and selected IDs, artwork decoding, season/watched/search filters,
keyboard and dismissal, no passive stream or completion requests, and the
existing stream selector's exact destination. Live Windows WebView2,
display scaling and real provider artwork remain separate acceptance.
