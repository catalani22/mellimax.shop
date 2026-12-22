import { STORE } from "./store.js";

export const INDEXNOW_KEY = "72b0c49bce975253d6a2772fc03164fe";
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const INDEXNOW_MAX_URLS = 10000;
const PRODUCTION_URL = /^https:\/\/mellimax\.shop\/[^\s"'<>\u00a0]*$/;

export const indexNowKeyLocation = (origin = STORE.url) => `${origin}/${INDEXNOW_KEY}.txt`;

export const indexNowUrls = (urls) => [...new Set((Array.isArray(urls) ? urls : []).map((url) => String(url ?? "").trim()))].filter((url) => PRODUCTION_URL.test(url)).slice(0, INDEXNOW_MAX_URLS);

export function indexNowPayload(urls, origin = STORE.url) {
  const list = indexNowUrls(urls);
  return { host: new URL(origin).hostname, key: INDEXNOW_KEY, urlList: list, keyLocation: indexNowKeyLocation(origin) };
}

export const indexNowFetch = (env) => (typeof env?.INDEXNOW_FETCH === "function" ? env.INDEXNOW_FETCH : (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(10000) }));

export const indexNowActive = (env) => typeof env?.INDEXNOW_FETCH === "function" || env?.ENVIRONMENT === "production";

export async function submitToIndexNow(env, urls, { origin = STORE.url } = {}) {
  const payload = indexNowPayload(urls, origin);
  if (!payload.urlList.length) return { ok: false, skipped: true, reason: "sem_urls" };
  if (!indexNowActive(env)) return { ok: false, skipped: true, reason: "fora_de_producao", urls: payload.urlList.length };
  try {
    const response = await indexNowFetch(env)(INDEXNOW_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(payload) });
    return { ok: response.status === 200 || response.status === 202, status: response.status, urls: payload.urlList.length };
  } catch (error) {
    return { ok: false, status: 0, urls: payload.urlList.length, error: error?.message ?? String(error) };
  }
}
