# Movies & TV Home performance audit — December 18, 2026

This audit is for the running Movies & TV Home surface. It is separate from mascot design. The two reported actions are scroll near the cinematic hero and Windows caption Restore. An extra native frame delay must not be equated with the time it takes React to handle the click.

## Evidence so far

| Check | Result | What it does not prove |
| --- | --- | --- |
| Same 650 px near-hero scroll, 2048×1124 and 440×850, pinned Linux Chromium with the same shelves and images | Renderer p95 about 16.7–16.8 ms with the hero on or off. Isolated long frames happened in both settings; no consistent regression attributable to the hero alone in this fixture. | Not Windows/WebView2 or a native Restore measurement. It does not dismiss the installed app report. |
| Actual React commits in four browser cases (wide/compact × on/off) | The Watch shell rendered 19 times and the catalogue board 4 times during each startup. Neither rendered during either measured scroll pass in any case. The visible hero rendered 2–3 times per 2.3-second pass, at most 3.9 ms per measured hero subtree commit; a few shelves updated in the first off pass only. | Development harness with a temporary observer. Commit duration includes subtree work; use the clean run for frame comparisons, not this number as Windows latency. |
| Interrupted hero crossfade, normal and reduced motion | Reproduced a stale full-size backdrop left mounted; the cleanup fix passed the focused renderer test at both widths. | Not proof of a Restore speedup. |
| Actual desktop bridge observed with a controlled scroll/mutation burst | 120 scroll/mutation bursts coalesced to one invalidation and one quiet timer; zero intent scans during the burst. One prepare at idle, and one native toggle for a Restore click. | JavaScript IPC counts do not measure first visible Windows paint. |
| [First hosted Windows poster experiment](https://github.com/G1NYU/TSUGI/actions/runs/50231226913) | Exact #209 executable and isolated fixture; one width/size arm passed per runner, others failed image qualification. Valid hover click-to-live samples were 531–553 ms (wide thumbnail) and 585–657 ms (compact full) in different arms. | Different viewports/order/artwork mean these are observations, not a poster-size comparison or measurements on the owner's device. |
| [Protected poster retry](https://github.com/G1NYU/TSUGI/actions/runs/50232089615) | First arm used normal TMDB fallback; second had a decoded but hidden protected image behind the app's smaller visible canvas. The retained strict witness rejected both. | Neither run supports a poster-size claim. Do not retry by weakening the image witness. |

## Completed native comparisons

- [Cinematic Hero on/off](https://github.com/G1NYU/TSUGI/actions/runs/50232775792): 20 witnessed physical Restore clicks on the exact #209 portable app. Median click to exposed live pixels **261/261 ms** with the hero on/off at the wide size, and **276/275 ms** at compact. The effect did not reproduce under the controlled fixture.
- [Movies/Music/Reader parity](https://github.com/G1NYU/TSUGI/actions/runs/50233717651): five warm physical clicks per hub and size. Median click to exposed live pixels for Movies/Music/Reader was **334/354/348 ms** wide and **278/342/359 ms** compact. These are isolated hosted Windows sessions, not the owner's device or a cold-state claim.
- The first sampled frame with the restored bounds appeared later in Movies, but every Movies sample lagged that same run's native target-ready log by 50–68 ms. Native target-ready was at most 27–44 ms after the physical click at wide and 26–41 ms at compact. The control hubs did not log that equivalent native marker, so the sampled bounds must not be used as evidence of a true 55–67 ms Movies-only resize delay.
- Most of the Movies cover lifetime was real WebView2 capture and frame/precheck time after the target, not a blocking JavaScript loop. The app already had a cached preview when all ten matched Movies tests began. A guarded timing experiment is not included in the test build. The next narrower diagnosis is immediate Restore after ordinary near-hero scroll invalidates that cached preview, with the same witness in both arms.

## Reproduced immediately after scrolling

The [native wheel→Restore replay](https://github.com/G1NYU/TSUGI/actions/runs/50234842735) passed all 20 exact #209 physical restores. Each arm performed the same trusted wheel event, moved the same board by 100 px and verified that scrolling invalidated the prepared preview. Both arms retained the visible hero and normal window guard. The immediate arm clicked 31–57 ms after invalidation; the warmed arm waited for a valid current preview.

| Median after physical click | Wide warmed | Wide immediate | Compact warmed | Compact immediate |
| --- | ---: | ---: | ---: | ---: |
| Window live pixels exposed | 260 ms | 446 ms | 276 ms | 381 ms |
| Native verified target bounds | 26 ms | 202 ms | 41 ms | 128 ms |
| Native request to prepared window cover | 4 ms | 167 ms | 3 ms | 94 ms |

All ten immediate cases joined a fresh WebView2 capture because no ready preview was available; all ten warmed cases reused a current capture. The delay is before the resize command is forwarded, not a recurrent React rerender or an isolated hero toggle cost. This does not claim that every report has the same cause. A candidate fix must keep the opaque guard, reject unrelated/stale content, and prove no flash or input trap with late/failed captures before packaging it.

## Requested performance tools in scope

- **Vercel React Best Practices:** use actual subscriptions and effect primitives; measure per-scroll catalogue and hero work rather than blanket memoization. Movies does not allow Music playback, so hidden Music progress packets are not an established Movies Home cause.
- **Performance Profiler:** its reviewed Python helper ran against a tracked-source subset confined to Movies Home, its Watch shell and related artwork logic. It reported 24 candidate script/style files and flagged the roughly 134 KiB Watch shell source file. These are source inventory numbers, not actual bundle size, CPU attribution or user-visible latency.
- **React Perf Audit 2.0.2:** installed from the publisher and verified through isolated Codex discovery. The actual component-commit audit above separates startup from measured scroll; all four cases saw the real React board and shelves in the fixture. The measurements do not support speculative shell-level memoization as a hero-scroll fix.
- **Windows stage:** [native hero replay](https://github.com/G1NYU/TSUGI/actions/runs/50232775792) compared the ordinary Cinematic Hero setting on/off using the same decoded visible Home rows, no third-party posters, and unchanged native click-to-live witness. Record the click, geometry change, native guard retirement and exposed paint separately. Do not use this proof as Music/Reader parity or a GPU diagnosis without a control.

No new Windows installer or release is implied by these diagnostic runs.

## Windows timing split: the fresh preview dominates the wait

The [instrumented #209 Windows replay](https://github.com/G1NYU/TSUGI/actions/runs/50252911326) used the exact verified #209 portable assets and ordinary physical wheel/Restore input. The separate diagnostic executable added opt-in timing only and was not a replacement installer. All 20 physical clicks qualified, with five in each fresh/cache arm and size. An opaque guard and exposed live-pixel witness were required. Do not mix these instrumented measurements with the earlier baseline.

| Median (ms) | Wide, cached | Wide, fresh after scroll | Compact, cached | Compact, fresh after scroll |
| --- | ---: | ---: | ---: | ---: |
| Native Restore request to WebView2 capture callback | 0 | 190.4 | 0 | 75.0 |
| Native Restore request to start of the cover | 0.1 | 222.3 | 0.1 | 83.2 |
| PNG decode from the selected preview | 23.1 | 24.9 | 6.5 | 7.7 |
| Native cover creation | 5.1 | 6.8 | 2.3 | 2.7 |
| Physical click to witnessed live pixels | 325 | 539 | 228 | 353 |

The cached PNG was decoded *before* the click; its decode time is not on the cached Restore wait. The fresh samples all used the same fast WebView2 capture path, not fallback. The capture callback accounts for most of the delay in both sizes. Further investigation should test one earlier, coalesced Movies Home prepare after settled scroll, compare the same physical inputs, and preserve the freshness, opaque guard, native fallback, focus and resize behavior. A prototype is not a speed improvement until the paired Windows experiment proves one.

A separate #211 Linux renderer audit completed 48 matched trusted scroll passes, with both orderings and visible pixel witnesses for protected artwork. It did not reproduce a slower first near-hero scroll from rating badges or custom artwork on its controlled dataset. This does not rule out Windows WebView2, the native artwork fetcher, or real library load, and does not resolve scrolling stutter.

## Follow-up after the five-minute Movies Home report

The same-window slowdown reported on #211 is a separate issue from the Windows caption Restore timing split. Use AIO Home as the reference for when work starts, without changing the approved Movies Home layout.

- Movies' default Popular Movies and Series shelves now keep one still placeholder until within 400 px of the actual desktop scroll viewport. The hero still receives catalogue data immediately. Once admitted, the rows keep their prior card and focus behavior.
- Keep up to 12 settled hero metadata results for a Home visit. Previously the same eight or fewer slides could keep requesting details again after the two-minute request cache expired. Failed metadata has a one-minute retry cooldown; changing profiles or refreshing Home remounts the hero. The normal rotation, manual navigation, and pause remain.
- Don't build Continue Watching cards or queue optional artwork reads when that shelf is hidden or filtered out. Pause optional reads behind an inactive view or the search overlay.
- Limit opened Discover, Streaming Services, and Genres results to the Home gutter so the existing carousel Previous/Next controls can operate. An overflowing 40-poster fixture formerly made the result row 8,000 px wide on a 2,048 px window, hiding controls offscreen.
- All three launcher rows now respond to pointer direction with fixed hitboxes, labels and logos. Touch and reduced motion stay still.

The standalone renderer, typecheck, and prior Windows Bridge/optional-shelf browser regression passed on the first integrated lifecycle and pointer-motion candidate. This is not a Windows after-five-minutes result. Do not mark the reported lag or native Restore as resolved until qualified evidence is available.
