import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { INDEXNOW_ENDPOINT, INDEXNOW_KEY, indexNowActive, indexNowKeyLocation, indexNowPayload, indexNowUrls, submitToIndexNow } from "../../src/lib/indexNow.js";
import { parseArgs } from "../../scripts/generate_daily_posts.mjs";

const calls = [];
const fetchImpl = async (url, init = {}) => {
  calls.push({ url: String(url), method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : null });
  return new Response("OK", { status: 202 });
};

test("indexnow: chave publica, arquivo de verificacao no diretorio publico e payload oficial", () => {
  assert.match(INDEXNOW_KEY, /^[0-9a-f]{32}$/);
  const file = new URL(`../../public/${INDEXNOW_KEY}.txt`, import.meta.url);
  assert.equal(fs.readFileSync(file, "utf8").trim(), INDEXNOW_KEY);
  assert.equal(INDEXNOW_ENDPOINT, "https://api.indexnow.org/indexnow");
  assert.equal(indexNowKeyLocation(), `https://mellimax.shop/${INDEXNOW_KEY}.txt`);
  assert.deepEqual(indexNowPayload(["https://mellimax.shop/blog", "https://mellimax.shop/blog", "http://mellimax.shop/blog", "https://example.com/x", "https://mellimax.shop", "", null]), {
    host: "mellimax.shop",
    key: INDEXNOW_KEY,
    urlList: ["https://mellimax.shop/blog"],
    keyLocation: `https://mellimax.shop/${INDEXNOW_KEY}.txt`,
  });
  assert.equal(indexNowUrls(Array.from({ length: 12000 }, (_, index) => `https://mellimax.shop/produto/p-${index}`)).length, 10000);
});

test("indexnow: envia so em producao (ou com fetch simulado), aceita 200 e 202 e nunca lanca erro", async () => {
  calls.length = 0;
  const urls = ["https://mellimax.shop/", "https://mellimax.shop/blog/guia"];
  assert.deepEqual(await submitToIndexNow({}, urls), { ok: false, skipped: true, reason: "fora_de_producao", urls: 2 });
  assert.deepEqual(await submitToIndexNow({ ENVIRONMENT: "preview" }, urls), { ok: false, skipped: true, reason: "fora_de_producao", urls: 2 });
  assert.deepEqual(await submitToIndexNow({ ENVIRONMENT: "production" }, ["https://example.com/outra"]), { ok: false, skipped: true, reason: "sem_urls" });
  assert.equal(calls.length, 0);
  assert.equal(indexNowActive({}), false);
  assert.equal(indexNowActive({ ENVIRONMENT: "preview" }), false);
  assert.equal(indexNowActive({ ENVIRONMENT: "production" }), true);
  assert.equal(indexNowActive({ INDEXNOW_FETCH: fetchImpl }), true);

  const ok = await submitToIndexNow({ INDEXNOW_FETCH: fetchImpl }, urls);
  assert.deepEqual(ok, { ok: true, status: 202, urls: 2 });
  assert.equal(calls[0].url, INDEXNOW_ENDPOINT);
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].headers["Content-Type"], "application/json; charset=utf-8");
  assert.deepEqual(calls[0].body, { host: "mellimax.shop", key: INDEXNOW_KEY, urlList: urls, keyLocation: `https://mellimax.shop/${INDEXNOW_KEY}.txt` });

  assert.deepEqual(await submitToIndexNow({ INDEXNOW_FETCH: async () => new Response("", { status: 200 }) }, urls), { ok: true, status: 200, urls: 2 });
  assert.deepEqual(await submitToIndexNow({ INDEXNOW_FETCH: async () => new Response("", { status: 422 }) }, urls), { ok: false, status: 422, urls: 2 });
  assert.deepEqual(await submitToIndexNow({ INDEXNOW_FETCH: async () => new Response("", { status: 403 }) }, urls), { ok: false, status: 403, urls: 2 });
  const down = await submitToIndexNow({ INDEXNOW_FETCH: async () => { throw new Error("sem rede"); } }, urls);
  assert.equal(down.ok, false);
  assert.equal(down.status, 0);
  assert.equal(down.error, "sem rede");
});

test("blog diario: por padrão avisa o IndexNow sobre os posts novos e --no-indexnow desliga", () => {
  assert.deepEqual(parseArgs([]), { dryRun: false, count: 2, indexNow: true });
  assert.deepEqual(parseArgs(["--no-indexnow", "--count=1"]), { dryRun: false, count: 1, indexNow: false });
  assert.deepEqual(parseArgs(["--dry-run"]), { dryRun: true, count: 2, indexNow: true });
});
