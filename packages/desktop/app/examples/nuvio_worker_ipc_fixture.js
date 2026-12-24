// Original synthetic duplex bootstrap, never used for downloaded code.
// The fixed module is written by the test supervisor; reviewed script bytes
// arrive only after Job Object assignment. All requests use native pipes.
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
  // This synthetic text API is not advertised as a complete Fetch API.
  const getText = async url => {
    if (typeof url !== "string" || url.length < 1 || url.length > 4096 || ++id > 4) throw Error("request");
    send({version:1,kind:"get",id,url});
    const reply = receive();
    if (reply.version !== 1 || reply.kind !== "get-result" || reply.id !== id || reply.ok !== true || typeof reply.body !== "string") throw Error("broker");
    return reply.body;
  };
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
