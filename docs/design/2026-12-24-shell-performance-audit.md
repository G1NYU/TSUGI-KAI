# Shell performance follow-up — 2026-12-24

## Evidence-first diagnosis

The prior sidebar-optimized v1.0.7 standalone build was exercised with the existing
AIO, Music, Reader and Vault fixture routes: 28 Music tiles/picks, 62 saved manga
cards and 32 Vault transfer models. Recordings were taken in Linux Chromium
147, no private profiles or live playback; the click-to-visible rAF measure
does not measure native Windows compositor/display latency.

Two CDP Music-to-Reader activation CPU profiles at 2048px identified selection
indicator geometry measurement and style/layout recalculation as hot
paths. On the warm sampled profile, offsetWidth self-time was 233ms;
SelectionGlide alignment was 91ms sampled self-time. Reader and Music also
created a separate menu tree per eligible card, although Watch already has
a reusable, shared CardContextMenuHost.

## Retained change

Reader Library and Music Discover now reuse the existing single menu host.
Reader assembles menu actions on demand. This removes the per-card Radix
menu instances without changing the displayed cards or their functionality.
Music retains existing action arrays so empty metadata actions continue to
behave as before. Search dialogs and explicit menu buttons are unchanged.

Observed in the experimental production build, repeatedly after garbage
collection on six complete route round trips:

- All 62 Reader and 16 eligible Music Discover cards share one menu host each.
- About 75–76 fewer retained JS event listeners at both widths (e.g.
  1,377 → 1,301 at 2560).
- Retained JS heap 25.3 → 23.7 MB at the same wide post-GC endpoint.
  DOM node counts remain essentially unchanged (+3).
- Music rendered pictures at 2560×1440 and 1100×620 are pixel-identical
  to baseline. Reader rail, controls and collection region are pixel-identical;
  the decorative hero can rotate among approved illustrations.

The resource improvement is attributable to removing duplicated menu trigger
instances; the indicator experiment below did not alter effect/listener
registration. Do not equate fewer listeners or a short post-GC sequence
with native performance or proof of no memory leak.

## Rejected indicator experiment

An experimental batched read/write implementation of SelectionGlide was also
tested. At 2560px the combined candidate's five warm navigation medians showed
Music → Reader 856 → 644ms, Reader → Vault 1,072 → 882ms and Vault → AIO
628 → 453ms; AIO → Music 419 → 473ms. The compact repeat was mixed.
A stronger alternating-foreground two-page run at 1100px (fixed local artwork,
one warm-up plus five warmed round trips per mode) showed AIO → Music 469 → 362,
Music → Reader 546 → 621, Reader → Vault 748 → 926 and Vault → AIO 496 → 530ms.
The raw ranges overlapped and style time was variable. Do not infer the
indicator experiment was safe for all widths from the desktop median gain.
It was reverted exactly; none of those combined latency numbers are a claim
for the retained menu-only renderer or public build. The prior independently
measured sidebar transitions, baked Reader/Vault artwork and Watch carousel
resize coalescing are unchanged.

## Functional verification

Standalone experimental candidate:
- Existing 1,000-title MAL import, bounded visible cover batches, healthy
  covers before a stalled fallback, exact isolated recovery from cover 404,
  persistence after reload all passed. New assertions confirm one shared host
  and independent triggers for every card in the populated imported page.
- Existing MAL XML/gzip validation, review, deduplication, source-independent
  import, explicit source assignment, reviewed snapshot replacement and
  restored collection passed. New keyboard Shift+F10 / Escape focus restore
  and mouse-selected context action passed.
- Final integrated candidate needs the standard Music Discover context-menu
  verification and shared rail/selection tests, plus build/lint/typecheck
  and normal release gates. Do not publish the experimental renderer.

Raw profile and benchmark artifacts are retained privately as release evidence.
