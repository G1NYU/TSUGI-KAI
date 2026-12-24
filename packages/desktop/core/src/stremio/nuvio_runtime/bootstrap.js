// Fixed native bootstrap. Reviewed script bytes arrive only after the
// suspended child token, exact pipes and Job Object have been checked.
// Initial compatibility subset: text GET only, no headers/body/redirects.
const read = Deno.stdin.readSync.bind(Deno.stdin);
const write = Deno.stdout.writeSync.bind(Deno.stdout);
const exit = Deno.exit.bind(Deno);
const parse = JSON.parse;
const stringify = JSON.stringify;
const encode = new TextEncoder();
const decode = new TextDecoder("utf-8", { fatal: true });
const max = 512 * 1024;
const exact = length => {
  const bytes = new Uint8Array(length);
  let offset = 0;
  while (offset < length) {
    const count = read(bytes.subarray(offset));
    if (count === null || count <= 0) throw Error("input");
    offset += count;
  }
  return bytes;
};
const receive = () => {
  const length = new DataView(exact(4).buffer).getUint32(0);
  if (length < 1 || length > max) throw Error("frame");
  return parse(decode.decode(exact(length)));
};
const send = message => {
  const bytes = encode.encode(stringify(message));
  if (bytes.length < 1 || bytes.length > max) throw Error("frame");
  const header = new Uint8Array(4);
  new DataView(header.buffer).setUint32(0, bytes.length);
  for (const part of [header, bytes]) {
    let offset = 0;
    while (offset < part.length) {
      const count = write(part.subarray(offset));
      if (count <= 0) throw Error("output");
      offset += count;
    }
  }
};
try {
  const fixture = receive();
  if (fixture.version !== 1 || fixture.kind !== "start" || typeof fixture.code !== "string") throw Error("start");
  let id = 0;
  // The broker returns bounded UTF-8 success text or a refusal.
  const getText = async url => {
    if (typeof url !== "string" || url.length < 1 || url.length > 4096 || ++id > 4) throw Error("request");
    send({version:1,kind:"get",id,url});
    const reply = receive();
    if (reply.version !== 1 || reply.kind !== "get-result" || reply.id !== id || reply.ok !== true || typeof reply.body !== "string") throw Error("broker");
    return reply.body;
  };
  // Do not expose native fetch, cookies, secrets or an unrestricted host
  // API. Response is a success-text adapter, not upstream HTTP metadata.
  const NativeResponse = Response;
  globalThis.fetch = async (url, options) => {
    if (typeof url !== "string") throw TypeError("unsupported request");
    if (options !== undefined) {
      if (options === null || typeof options !== "object" || Array.isArray(options)) throw TypeError("unsupported request");
      for (const key of Object.keys(options)) {
        if (key !== "method" && key !== "redirect") throw TypeError("unsupported request option");
      }
      if (options.method !== undefined && String(options.method).toUpperCase() !== "GET") throw TypeError("unsupported method");
      if (options.redirect !== undefined && options.redirect !== "error") throw TypeError("unsupported redirect");
    }
    return new NativeResponse(await getText(url), {status:200});
  };
  // Deno may already provide a getter-only global alias.
  for (const alias of ["global", "window", "self"]) {
    if (typeof globalThis[alias] === "undefined") globalThis[alias] = globalThis;
  }
  const module = {exports:{}};
  new Function("module","exports","getText",fixture.code)(module,module.exports,getText);
  const getStreams = module.exports.getStreams || globalThis.getStreams;
  if (typeof getStreams !== "function") throw Error("entry");
  const rows = await getStreams(fixture.tmdbId,fixture.mediaType,fixture.season ?? undefined,fixture.episode ?? undefined);
  if (!Array.isArray(rows) || rows.length > 32) throw Error("result");
  const payload = stringify({version:1,streams:rows});
  if (encode.encode(payload).length > 65536) throw Error("result");
  send({version:1,kind:"result",payload});
  exit(0);
} catch {
  exit(1);
}
