# Asian Drama: December 19 redesign

**Direction.** Put one real title still in charge of the landing view. Use the same Watch profile, tokens, Amanojaku heading and title flows, but remove the boxed side program, decorative counts, marketing copy and redundant miniature stills. Country selection lives on the feature stage and moves one shared selection outline. The pinned country jump is a different action: it takes readers directly to any existing country shelf. Its label and chevron stay together.

## Acceptance

- Country changes update one stable hero, do not move the shelf below it, and ignore late data from a previous choice.
- Full-width backdrop on desktop; the actual image fades into the copy on compact widths. No artificial replacement art is bundled. Missing art shows no artwork element. Bookmark and region controls keep 44px targets.
- Direct access to all five region shelves, genre filters, Taiwan and Hong Kong in Explore, provider-order paging, original-language search, save and resume, exact episode add-on routing, history and settings recovery remain in place.
- Playwright runs the production standalone renderer at widths 2048, 1440, 1024, 768, 390 and 360 under `TSUGI_BROWSER_VERIFIERS=verifyAsianDramaBrowser`. It checks alignment, label fit, menu clearance, keyboard, reduced motion and forced colors as well as native bridge contract fixtures.
- The separate 1440×900 and 390×900 feature captures show authentic out-of-band artwork for *Can This Love Be Translated?*; the app receives a fixture response for reproducibility. This verifies the actual frontend, not a live authenticated TMDB/stream session or native Windows visual acceptance.

**Implementation review.** Reuses the existing Artwork, WatchPosterCard, WatchRatingBadges and SelectionGlide components. No new runtime dependency, profile model, API endpoint, query policy or indirection. Ken's UX checks drove the distinction between changing the featured country and jumping to a shelf; visual review fixed compact text wrapping and the image seam, not just computed pixel positions.
