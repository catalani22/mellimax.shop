import { contentTypeFor, mediaKey, parseRange } from "./_lib/media.js";

const CACHE_CONTROL = "public, max-age=31536000, immutable";
const CACHEABLE_BYTES = 4 * 1024 * 1024;

const notice = (status, message, headers = {}) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers } });

const warm = (cache, cacheKey, response) => cache.put(cacheKey, response).catch(() => {});

export async function onRequest(context) {
  const { request, env, params, waitUntil } = context;
  if (request.method !== "GET" && request.method !== "HEAD") return notice(405, "Método não permitido.", { Allow: "GET, HEAD" });
  const key = mediaKey(params.path);
  if (!key) return notice(404, "Arquivo não encontrado.");
  const bucket = env.MEDIA;
  if (!bucket) return notice(503, "Mídia indisponível no momento.");
  const object = await bucket.head(key).catch(() => null);
  if (!object) return notice(404, "Arquivo não encontrado.");

  const size = object.size;
  const base = {
    "Content-Type": contentTypeFor(key),
    "Cache-Control": CACHE_CONTROL,
    "Accept-Ranges": "bytes",
    ETag: object.httpEtag,
    "X-Content-Type-Options": "nosniff",
  };
  if (request.method === "HEAD") return new Response(null, { headers: { ...base, "Content-Length": String(size) } });

  const range = parseRange(request.headers.get("Range"), size);
  if (range?.unsatisfiable) return notice(416, "Intervalo fora do arquivo.", { "Content-Range": `bytes */${size}` });

  const cache = typeof caches === "undefined" ? null : caches.default;
  const cacheKey = new Request(request.url);
  const full = async () => new Response((await bucket.get(key)).body, { headers: { ...base, "Content-Length": String(size) } });

  if (!range) {
    const hit = cache && (await cache.match(cacheKey).catch(() => null));
    if (hit?.status === 200) return hit;
    const response = await full();
    if (cache) waitUntil(warm(cache, cacheKey, response.clone()));
    return response;
  }

  const { start, end } = range;
  const partial = { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) };
  if (cache && size <= CACHEABLE_BYTES) {
    const hit = await cache.match(cacheKey).catch(() => null);
    if (hit?.status === 200) return new Response((await hit.arrayBuffer()).slice(start, end + 1), { status: 206, headers: partial });
  }
  const part = await bucket.get(key, { range: { offset: start, length: end - start + 1 } });
  if (cache && size <= CACHEABLE_BYTES) waitUntil(full().then((response) => warm(cache, cacheKey, response)));
  return new Response(part.body, { status: 206, headers: partial });
}
