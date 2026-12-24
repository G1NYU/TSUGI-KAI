// Test-only bootstrap. The supervisor injects original synthetic source and
// exact call arguments before starting this module on stdin. No imports,
// downloaded code, application state, provider credentials or network broker.
const stringify = JSON.stringify;
const encode = new TextEncoder();
const write = Deno.stdout.writeSync.bind(Deno.stdout);
const exit = Deno.exit.bind(Deno);
try {
  const module = { exports: {} };
  const load = new Function("module", "exports", fixture.code);
  load(module, module.exports);
  const getStreams = module.exports.getStreams || globalThis.getStreams;
  if (typeof getStreams !== "function") throw new Error("missing-entry");
  const rows = await getStreams(fixture.tmdbId, fixture.mediaType,
    fixture.season ?? undefined, fixture.episode ?? undefined);
  if (!Array.isArray(rows) || rows.length > 32) throw new Error("invalid-result");
  const data = encode.encode(stringify({ version: 1, streams: rows }));
  if (data.length > 65536) throw new Error("result-limit");
  let offset = 0;
  while (offset < data.length) {
    const count = write(data.subarray(offset));
    if (count <= 0) throw new Error("output");
    offset += count;
  }
  exit(0);
} catch {
  // No scraper messages, URLs or exception stacks cross this boundary.
  exit(1);
}
