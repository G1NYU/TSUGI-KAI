# LNReader worker

This bundled QuickJS WebAssembly worker does not have direct file, profile,
cookie, DOM or network capabilities. Its guest uses a narrow source-specific
message channel. The native app approves the exact installed bundle's digest
and origins, enforces bounded public HTTPS GET operations, and sends text or
recognized raster bytes back; no content is interpreted on the native side.
As a narrow exception, the native transport also supports the two anonymous
chapter-list request shapes for exact, reviewed Madara bundles and their
approved origins. A plugin cannot send its own body, headers, other POST
actions, or redirect. Nothing is written to a source.
The worker parses chapter HTML into inert text and never mounts source markup.

Runtime contributions: QuickJS/quickjs-emscripten, Cheerio, htmlparser2,
and Day.js (MIT), and their transitive parsers. Bounded Base64 and date
helpers operate on text only, not source access. Ordinary GET results carry
a canonical same-origin URL and an actual status so a parser can distinguish
missing content; protected responses are not returned. See the generated notices in
the delivered worker asset directory. JS sources are separate, user-installed
extensions and not redistributed by TSUGI. No login, site-specific Javascript,
challenge handling, unrestricted cross-origin covers, or rich embedded chapter
media in this first desktop compatibility subset.


Run `node --test packages/web/tests/lnreader-worker-runtime.test.mjs` after
preparing the worker. To assess a repository revision without contacting any
source, run `packages/web/tests/audit-lnreader-catalog.mjs` on a local archive
of the pinned official catalog. It distinguishes manifest eligibility, worker
initialization, and starting a request; these are not live-reading ratings.
Its Madara fixture mode additionally covers the chapter list and first chapter
using production WASM and inert synthetic content.
