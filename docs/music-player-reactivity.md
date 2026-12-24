# Measured music-player visuals

## User controls

Player settings → Audio-reactive visuals has the reactive seek-bar toggle (on by default) and optional listening mascot (off, built-in listening spirit or custom image). Import PNG, WebP or GIF up to 4 MiB and 1024 × 1024 pixels. The app checks raster signatures and dimensions before the browser decode, verifies decoded dimensions, makes a still PNG poster at up to 256 px and saves original/poster together in one local IndexedDB record. Invalid import preserves the existing asset; removal explicitly deletes it. Settings and asset persist locally; no upload, account linkage or network image fetch. They are not added to the portable backup schema at this checkpoint.

## Playback and rendering

One sampler uses the existing Web Audio analyser PCM RMS or fresh native RMS at up to 24 fps. Native values are clamped and expire after 650 ms. No guessed signal, fabricated spectrum, timed dot-flow or second audio graph. The amplitude changes only the decorative played ribbon and mascot transform; the accessible range, queue, transport and layout geometry are unchanged. The custom original image is displayed while a measured level exceeds the silence threshold; static poster is used otherwise. GIF/WebP frame timing itself is the supplied animation, not reconstructed PCM.

Paused, loading, error, hidden/inactive, reduced-motion, stale-native-meter and direct-only streams stay still. CORS-opaque Eclipse streams retain their existing direct audio fallback. Imported Studio expanded layouts remain unchanged; the native mini-player still supports the same controls.

## Regression gates

`music-reactivity.test.ts` checks default/validated settings, bounded and stale native meter values, PCM RMS and PNG/WebP/GIF header bounds. The new real-browser fixture plays an original generated local WAV, imports a generated two-frame GIF, verifies invalid replacement refusal, pause, reduced motion, navigation to Read without interrupting audio, persisted image reload, isolated fresh/stale native meter and removal. The pre-existing audio fixture explicitly disables new seek motion to retain the intentional first-graph-on-expand and direct-fallback checks.

These checks are wired into unified CI. The reconstructed implementation has not yet passed the cumulative production gate; no actual provider speed, decoder or visual acceptance claim is made.

## V1 — additional measured dot-matrix designs (2026-12-02)

- Signal columns, Pulse rings and Contour field are new optional modes in the existing Pixel matrix selector, preserving Off/Minimal/Immersive/Dot wave and saved mode compatibility. The renderer uses the existing local analyser or fresh native RMS history. Native data is never labelled FFT. No clock-only motion for the new reactive modes; silence, pause, error, unavailable/stale data and reduced motion render a deterministic quiet field. The canvas remains bounded to at most 1,500 dots per frame and uses the existing 24fps/visibility/DPR lifecycle. No new audio graph, network, player layout, dependency or Studio changes.
- Independently authored patterns; visual reference review: audioMotion-analyzer's radial and frequency visualization source, existing TSUGI measured PCM and RMS contract. No third-party source copied. Unslop by Damir Sokolovsky (@heydamir), CC BY 4.0.
- Exact renderer passed strict TypeScript and 75 isolated geometry/signal checks; interactive HTML preview passed real Chromium demo animation, pause, reduced-motion, page-turn and 440px layout checks. The integrated regression additionally exercises real local PCM, pause, reduced motion and preference persistence. Full branch CI and actual expanded-player renders remain required. Mascot sketches in preview are concepts only, not app integration.

## V1.1 — additional continuous visualizer options (2026-12-02)

Frequency bars aggregate measured local FFT bins across logarithmically spaced bands (35 Hz to the lesser of 16 kHz and Nyquist). RMS-only native playback explicitly shows level-history bars instead. Waveform uses actual signed local PCM min/max intervals; native RMS is shown as a mirrored level envelope. Pulsing halo uses measured total RMS only, independent of spectrum availability. All existing modes are preserved; six additional reactive modes share the existing canvas lifecycle, bounded draw counts and preference storage. Isolated TypeScript/renderer checks and real Chromium preview passed. Full integrated application/browser/native CI remains pending. The revised reference-led ink-cat prototype does not replace the production mascot.

## V1.2 — feathered full-stage halo (2026-12-02)

The maintainer requested a much larger, blurred halo. Replace only the halo's dot ring with a broad radial gradient in normalized viewport coordinates, scaled to the entire player. The peak radius and opacity follow measured RMS; there is no separate oscillator. The other five additional reactive designs are unchanged. Strict TypeScript compilation and the updated standalone Chromium preview passed; the 1440 × 900 preview covered 98% of canvas pixels above alpha 4 at the sampled active state. Added a unit regression for one full-stage fill, ordered gradient stops, restored drawing state, and measured pulse expansion. Full application CI remains pending.

## V3 — approved ink cat integration (2026-12-02)

The approved floating-notes rig is shared across Music, manga and ebooks. Built-in Music keeps the existing preference and custom images; reading has a separate local opt-in. The reader registers analysis demand only while shown, wide, and motion permitted. The shared music engine publishes bounded measured levels, using existing analyser or fresh native RMS; pause, hide, unavailable audio, reduced motion and reader removal stop the companion's audio activity. Real displayed/validated page tokens trigger brief page-turn animation, and completion follows a successful progress write. The SVG paths match the accepted HTML prototype. The new gutter never overlays reading content. Isolated renderer/source checks passed; integrated React/browser/native gates remain pending.

## Reference shapes and shared color settings

The built-in visualizer picker adds the twelve wave, spectrum and radial
shapes from the maintainer’s reference. The prior Ribbon, Flow, Pulse field,
Spectrum blocks and other matrix modes retain their names and rendering.
The scaled, static previews use the same painters as the live view. Visualizer
colors sit directly under the mode picker and apply to the existing matrix,
transport spectrum and LISTEN signal as well as the new shapes. Preset colors
retain each renderer’s own look; artwork-derived colors use the existing
contrast-checked theme fallback; custom supports a single color or two-color
gradient. Imported Studio compositions, the seek control’s theme states and
the listening mascot keep their existing independent appearance.

Browser waveforms use signed PCM and spectra use measured frequency bands.
RMS-only native sources draw chronological level history, without labelling
it a spectrum. Pause, reduced motion and unavailable audio retain a still
drawing. The existing player and source graph are unchanged. These shapes
were independently implemented from the supplied image. Unslop by Damir
Sokolovsky (@heydamir), CC BY 4.0.

## Player settings drawer acceptance

Verify mouse-wheel and keyboard selection in the Audio-reactive visuals list, and the geometry of the drawer’s switch thumbs, against the [December 13 installed-build review](design/2026-12-13-installed-feedback.md). Keep visualization behavior, reduced motion and preference persistence unchanged.

## 2026-12-18 Reader mascot fit

Keep the approved ink-cat SVG and the same opt-in. The Reader version now fits
within the available gutter height, including wide but short windows; it no
longer extends over the chapter toolbar. Ebook focus mode hides the mascot like
manga focus mode. Closing focus or fullscreen restores it only if the previous
opt-in is still enabled and the window is wide enough. This does not change
Music art, motion, audio sources, or preferences.

Chromium fixture evidence: at 1150×260 the SVG moved from y=77.53–194 to
y=116–194 inside its y=108–202 gutter. At 2048×1124 dimensions were unchanged;
at 440×800 the gutter and SVG were absent. The local Light Novel and isolated
EPUB/PDF browser verifier passed fit, focus/fullscreen, compact policy and
opt-out. This does not establish a connection to any mark visible in the
Manga Library screenshot or validate the actual Windows app.

## 2026-12-18 Expanded Music desk mascot

The built-in mascot in Lyrics and the Junction Queue uses a newly seated ink
silhouette. It sits in the clear space to the side of the sleeve rather than
overlap its corner. The lyrics/title/sleeve geometry and all controls remain
unchanged. When the window lacks space, the ornamental ink cat is hidden; the
saved setting still applies when room returns. Custom images and imported layouts are unaffected. Other Music placements and
Reader reuse the exact same seated geometry in their existing frames. Reader
alone places the animated book and page-turn paw in the cat’s lap. Only existing
measured audio drives the character’s pose and notes, with the original
paused/reduced-motion behavior.

The seated cat’s SVG ends on the visible paw and shadow plane, so that plane
aligns with the bottom edge of the cover. Browser acceptance compares the
actual painted path bounds rather than the enclosing SVG rectangle.
