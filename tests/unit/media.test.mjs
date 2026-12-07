import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../../functions/media/[[path]].js";
import { contentTypeFor, mediaKey, parseRange } from "../../functions/media/_lib/media.js";

const DATA = new Uint8Array(4096);
for (let i = 0; i < DATA.length; i++) DATA[i] = i % 251;
const IMMUTABLE = "public, max-age=31536000, immutable";
const URL_MEDIA = "https://mellimax.shop/media/hero/w0-1.mp4?v=abc12345";

const bucketOf = (files) => {
  const calls = { head: [], get: [] };
  const info = (key) => ({ key, size: files[key].length, httpEtag: '"etag-teste"' });
  return {
    calls,
    head: async (key) => {
      calls.head.push(key);
      return files[key] ? info(key) : null;
    },
    get: async (key, options) => {
      calls.get.push(options?.range ? `${key} ${options.range.offset}+${options.range.length}` : `${key} inteiro`);
      const data = files[key];
      if (!data) return null;
      const slice = options?.range ? data.subarray(options.range.offset, options.range.offset + options.range.length) : data;
      return { ...info(key), body: new Blob([slice]).stream() };
    },
  };
};

const call = async (env, { method = "GET", url = URL_MEDIA, headers = {}, params = ["hero", "w0-1.mp4"] } = {}) => {
  const pending = [];
  const response = await onRequest({
    request: new Request(url, { method, headers }),
    env,
    params: { path: params },
    waitUntil: (promise) => pending.push(promise),
  });
  for (const promise of pending) await promise;
  return response;
};

const fakeCache = () => {
  const store = new Map();
  return {
    store,
    match: async (request) => store.get(request.url)?.clone(),
    put: async (request, response) => {
      store.set(request.url, new Response(await response.arrayBuffer(), { status: response.status, headers: response.headers }));
    },
  };
};

test("media: parseRange aceita intervalo fechado, aberto e de sufixo", () => {
  assert.deepEqual(parseRange("bytes=0-1023", 4096), { start: 0, end: 1023 });
  assert.deepEqual(parseRange("bytes=1024-", 4096), { start: 1024, end: 4095 });
  assert.deepEqual(parseRange("bytes=-100", 4096), { start: 3996, end: 4095 });
  assert.deepEqual(parseRange("bytes=-999999", 4096), { start: 0, end: 4095 });
  assert.deepEqual(parseRange("BYTES=4000-9999", 4096), { start: 4000, end: 4095 });
  assert.deepEqual(parseRange("bytes=0-0", 4096), { start: 0, end: 0 });
});

test("media: parseRange ignora cabeçalho inválido e marca intervalo fora do arquivo", () => {
  assert.equal(parseRange(null, 4096), null);
  assert.equal(parseRange("", 4096), null);
  assert.equal(parseRange("bytes=-", 4096), null);
  assert.equal(parseRange("bytes=2048-1024", 4096), null);
  assert.equal(parseRange("bytes=0-1,5-9", 4096), null);
  assert.equal(parseRange("items=0-10", 4096), null);
  assert.deepEqual(parseRange("bytes=4096-", 4096), { unsatisfiable: true });
  assert.deepEqual(parseRange("bytes=-0", 4096), { unsatisfiable: true });
  assert.deepEqual(parseRange("bytes=0-", 0), { unsatisfiable: true });
});

test("media: mediaKey só aceita caminho simples com extensão permitida", () => {
  assert.equal(mediaKey(["hero", "w0-1.mp4"]), "hero/w0-1.mp4");
  assert.equal(mediaKey("hero/fotos/a_1.webp"), "hero/fotos/a_1.webp");
  assert.equal(mediaKey(["..", "wrangler.toml"]), "");
  assert.equal(mediaKey(["hero", "..", "segredo.js"]), "");
  assert.equal(mediaKey(["Hero", "w0-1.mp4"]), "");
  assert.equal(mediaKey(["hero", "w0-1"]), "");
  assert.equal(mediaKey(["hero", "clip.svg"]), "");
  assert.equal(mediaKey(["hero", "clip.mp4", "x"]), "");
  assert.equal(mediaKey([]), "");
  assert.equal(mediaKey(undefined), "");
  assert.equal(mediaKey(["a".repeat(65), "w.mp4"]), "");
  assert.equal(contentTypeFor("hero/w0-1.mp4"), "video/mp4");
  assert.equal(contentTypeFor("hero/foto.webp"), "image/webp");
  assert.equal(contentTypeFor("hero/a.JPG".toLowerCase()), "image/jpeg");
});

test("media: GET devolve o arquivo inteiro com cache imutável", async () => {
  const bucket = bucketOf({ "hero/w0-1.mp4": DATA });
  const response = await call({ MEDIA: bucket });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "video/mp4");
  assert.equal(response.headers.get("Cache-Control"), IMMUTABLE);
  assert.equal(response.headers.get("Accept-Ranges"), "bytes");
  assert.equal(response.headers.get("Content-Length"), "4096");
  assert.equal(response.headers.get("ETag"), '"etag-teste"');
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), DATA);
  assert.deepEqual(bucket.calls.get, ["hero/w0-1.mp4 inteiro"]);
});

test("media: HEAD devolve os cabeçalhos sem corpo", async () => {
  const response = await call({ MEDIA: bucketOf({ "hero/w0-1.mp4": DATA }) }, { method: "HEAD" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Length"), "4096");
  assert.equal(response.headers.get("Cache-Control"), IMMUTABLE);
  assert.equal(await response.text(), "");
});

test("media: Range devolve 206 com exatamente os bytes pedidos", async () => {
  const bucket = bucketOf({ "hero/w0-1.mp4": DATA });
  const response = await call({ MEDIA: bucket }, { headers: { Range: "bytes=1024-2047" } });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("Content-Range"), "bytes 1024-2047/4096");
  assert.equal(response.headers.get("Content-Length"), "1024");
  assert.equal(response.headers.get("Content-Type"), "video/mp4");
  assert.equal(response.headers.get("Cache-Control"), IMMUTABLE);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), DATA.subarray(1024, 2048));
  assert.deepEqual(bucket.calls.get, ["hero/w0-1.mp4 1024+1024"]);
});

test("media: sufixo, intervalo além do fim e intervalo insatisfeitável", async () => {
  const bucket = bucketOf({ "hero/w0-1.mp4": DATA });
  const suffix = await call({ MEDIA: bucket }, { headers: { Range: "bytes=-100" } });
  assert.equal(suffix.status, 206);
  assert.equal(suffix.headers.get("Content-Range"), "bytes 3996-4095/4096");
  assert.deepEqual(new Uint8Array(await suffix.arrayBuffer()), DATA.subarray(3996));
  const beyond = await call({ MEDIA: bucket }, { headers: { Range: "bytes=4000-9999" } });
  assert.equal(beyond.status, 206);
  assert.equal(beyond.headers.get("Content-Range"), "bytes 4000-4095/4096");
  assert.equal((await beyond.arrayBuffer()).byteLength, 96);
  const none = await call({ MEDIA: bucket }, { headers: { Range: "bytes=4096-" } });
  assert.equal(none.status, 416);
  assert.equal(none.headers.get("Content-Range"), "bytes */4096");
  assert.equal(none.headers.get("Cache-Control"), "no-store");
});

test("media: Range inválido ou múltiplo devolve o arquivo inteiro", async () => {
  const bucket = bucketOf({ "hero/w0-1.mp4": DATA });
  for (const range of ["bytes=abc", "bytes=0-1,5-9", "bytes=2048-1024", "items=0-10"]) {
    const response = await call({ MEDIA: bucket }, { headers: { Range: range } });
    assert.equal(response.status, 200, range);
    assert.equal(response.headers.get("Content-Length"), "4096", range);
    assert.equal((await response.arrayBuffer()).byteLength, 4096, range);
  }
});

test("media: arquivo inexistente, caminho inseguro, método proibido e binding ausente", async () => {
  const bucket = bucketOf({ "hero/w0-1.mp4": DATA });
  assert.equal((await call({ MEDIA: bucket }, { params: ["hero", "w9-9.mp4"] })).status, 404);
  assert.equal((await call({ MEDIA: bucket }, { params: ["..", "wrangler.toml"] })).status, 404);
  assert.equal((await call({ MEDIA: bucket }, { params: [] })).status, 404);
  const post = await call({ MEDIA: bucket }, { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("Allow"), "GET, HEAD");
  assert.equal((await call({})).status, 503);
  assert.deepEqual(bucket.calls.head, ["hero/w9-9.mp4"]);
});

test("media: cache de borda evita novas leituras do bucket e serve intervalos", async () => {
  const cache = fakeCache();
  globalThis.caches = { default: cache };
  try {
    const bucket = bucketOf({ "hero/w0-1.mp4": DATA });
    const first = await call({ MEDIA: bucket });
    const second = await call({ MEDIA: bucket });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.deepEqual(new Uint8Array(await second.arrayBuffer()), DATA);
    assert.equal(second.headers.get("Cache-Control"), IMMUTABLE);
    assert.equal(cache.store.size, 1);
    const range = await call({ MEDIA: bucket }, { headers: { Range: "bytes=10-19" } });
    assert.equal(range.status, 206);
    assert.deepEqual(new Uint8Array(await range.arrayBuffer()), DATA.subarray(10, 20));
    assert.deepEqual(bucket.calls.get, ["hero/w0-1.mp4 inteiro"]);
  } finally {
    delete globalThis.caches;
  }
});

test("media: cada versão (?v=) tem entrada própria no cache", async () => {
  const cache = fakeCache();
  globalThis.caches = { default: cache };
  try {
    const bucket = bucketOf({ "hero/w0-1.mp4": DATA });
    await call({ MEDIA: bucket });
    await call({ MEDIA: bucket }, { url: "https://mellimax.shop/media/hero/w0-1.mp4?v=nova" });
    assert.equal(cache.store.size, 2);
    assert.equal(bucket.calls.get.length, 2);
  } finally {
    delete globalThis.caches;
  }
});
