# Custom posters in Watch

Open **Watch → Settings → Artwork** and paste one of these into **Custom poster URL pattern**:

- A configured [Posters+ Trending manifest](https://github.com/UmbraProjects/PostersPlus/blob/dev/URL_REFERENCE.md#trending-lists). TSUGI uses the rendering settings from the link for matching titles, not the manifest’s catalogues.
- A [BetterPosters](https://btttr.cc/configure) manifest. TSUGI imports its styling, not its connected accounts, watch progress, or catalogues. Use the provider’s direct URL if you only want a different image style.
- An HTTPS image template, such as `https://btttr.cc/poster/imdb/poster-default/{imdb_id}.jpg`. Use the template supplied by your provider, not a URL pointing to one specific title. Supported title placeholders: `{id}`, `{imdb_id}`, `{tmdb_id}`, `{mal_id}`, `{anilist_id}`, and `{kitsu_id}`. A trailing `?` inside a placeholder marks it optional. `{type}` is `movie` or `series`; `{shape}` is `poster` or `landscape`.

Other Stremio addon manifests still go under **Watch → Settings → Add-ons**. They can provide artwork for titles in their own catalogues, but a manifest does not necessarily define an image template for titles outside them.

TSUGI requests artwork for the title’s known provider IDs. A provider with no matching ID or image leaves the original art in place. IMDb-only templates will not match titles with only a MAL or TMDB ID. Wide cards use custom images only if the template declares `{shape}`; the full-size cinematic hero is not changed. The configuration is protected in the local Windows profile. The WebView gets an opaque artwork URL, not the saved provider URL.

Turn off **Show MAL rating badges on posters** under Artwork to hide the small badges TSUGI draws on its Anime cards. It does not hide scores on title details or alter badges rendered into an image by the poster provider. For those, change the settings on the provider’s site and save its new link in TSUGI.

## Connected rating badges

In **Watch → Settings → Artwork → Rating badges**, enable **Show MDBList score badges** or **Show SIMKL score badges** independently. Both are off by default and use the connection for the active Watch profile. MDBList shows its aggregate percentage, and SIMKL shows its community average out of ten, not your personal rating.

MAL, IMDb, TMDB and TVmaze also have separate poster switches. All six can be on at once. A card shows only the scores it has for that title; the shared rating row wraps rather than covering progress or another badge. Existing ratings on the title details page remain visible.

Open a title to look up its score. TSUGI matches exact provider IDs; it never guesses by title text. Scores from opened titles and loaded MDBList lists can appear when you return to their cards. TSUGI does not look up every title in a catalogue, to avoid using your quota or doing bulk ID mapping. Unmatched titles stay unbadged. This does not change ratings painted into custom artwork.

See [MDBList API usage](https://docs.mdblist.com/docs/api_usage) and [SIMKL’s ratings API](https://api.simkl.org/api-reference/ratings) for how scores are sourced. Credentials stay in the native profile. The ratings display can be changed without affecting tracker state or progress syncing.
