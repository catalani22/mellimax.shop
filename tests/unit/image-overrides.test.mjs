import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyImageOverride, loadImageOverrides } from "../../scripts/import_catalog.mjs";
import { buildFeed } from "../../scripts/generate_seo.mjs";
import { productImage } from "../../src/lib/images.js";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const MEDIA = "https://mellimax.shop/media/products/cn-1005001234567890.jpg";
const A = "https://ae-pic-a1.aliexpress-media.com/kf/A.jpg";
const B = "https://ae-pic-a1.aliexpress-media.com/kf/B.jpg";
const product = (sku, slug, images, category = "Camping & Jardim") => ({ sku, slug, title: "Lanterna LED portátil", category, price_brl: 99.9, origin_badge: "CN", images });

test("image overrides: só aceita imagem do próprio produto ou recorte hospedado na loja, e aplica na ordem pedida", () => {
  assert.deepEqual(applyImageOverride(product("X", "x", [A, B]), null), {});
  assert.deepEqual(applyImageOverride(product("X", "x", [A, B]), {}), {});
  assert.deepEqual(applyImageOverride(product("X", "x", [A, B]), { images: ["https://img.example/estranha.jpg"] }), {});
  assert.deepEqual(applyImageOverride(product("X", "x", [A, B]), { images: [B, "https://mellimax.shop/media/outros/x.jpg"] }), {});
  assert.deepEqual(applyImageOverride(product("X", "x", [A, B]), { images: [B, A], feedImages: [B] }), { images: [B, A], feedImages: [B] });
  assert.deepEqual(applyImageOverride(product("X", "x", [A, B]), { images: [MEDIA, A, B], feedImages: [MEDIA], action: "crop", reason: "faixa" }), { images: [MEDIA, A, B], feedImages: [MEDIA] });
  assert.deepEqual(applyImageOverride(product("X", "x", [A, B]), { images: [MEDIA, A, B], feedImages: [MEDIA, "javascript:alert(1)"] }), { images: [MEDIA, A, B], feedImages: [MEDIA] });
  assert.deepEqual(applyImageOverride(product("X", "x", [A, B]), { images: [MEDIA, A, B], feedImages: ["javascript:alert(1)"] }), { images: [MEDIA, A, B] });
});

test("image overrides: o feed usa só as imagens liberadas do item saneado", () => {
  const details = { x: { intro: ["Lanterna com 200 lm."], sections: [], images: [A, B], feedImages: [MEDIA] } };
  const { feed } = buildFeed([product("X", "x", [MEDIA, A, B])], details);
  const block = feed.match(/<item>[\s\S]*?<\/item>/)[0];
  assert.match(block, new RegExp(`<g:image_link>${MEDIA.replace(/[.]/g, "\\.")}</g:image_link>`));
  assert.equal(/<g:additional_image_link>/.test(block), false);
  const plain = buildFeed([product("Y", "y", [A, B])], { y: { intro: ["Lanterna com 200 lm."], sections: [], images: [A, B] } }).feed.match(/<item>[\s\S]*?<\/item>/)[0];
  assert.equal((plain.match(/<g:additional_image_link>/g) ?? []).length, 1);
});

test("image overrides publicadas: toda capa nova é recorte da loja ou imagem do próprio produto, e o feed publicado segue o arquivo", () => {
  const overrides = loadImageOverrides();
  const skus = Object.keys(overrides);
  assert.equal(skus.length, 256);
  const catalog = JSON.parse(read("public/data/catalog.json"));
  const bySku = new Map(catalog.map((item) => [item.sku, item]));
  const details = {};
  for (let index = 0; index < 64; index++) Object.assign(details, JSON.parse(read(`public/data/details/shard-${String(index).padStart(2, "0")}.json`)));
  const feed = read("public/merchant-feed.xml");
  for (const sku of skus) {
    const item = bySku.get(sku);
    assert.ok(item, sku);
    const cover = overrides[sku].images[0];
    assert.ok(cover.startsWith("https://mellimax.shop/media/products/") || details[item.slug].images.includes(cover), `${sku}: ${cover}`);
    const block = feed.match(new RegExp(`<item>(?:(?!</item>)[\\s\\S])*<g:id>${sku}</g:id>(?:(?!</item>)[\\s\\S])*?</item>`))?.[0] ?? "";
    assert.equal((block.match(/<g:image_link>(.*?)<\/g:image_link>/) ?? [])[1], productImage(cover, 960));
    assert.equal((block.match(/<g:additional_image_link>/g) ?? []).length, overrides[sku].feedImages.length - 1);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-img-"));
  assert.deepEqual(loadImageOverrides(path.join(dir, "nada.json")), {});
  fs.writeFileSync(path.join(dir, "lista.json"), "[]");
  assert.deepEqual(loadImageOverrides(path.join(dir, "lista.json")), {});
});

test("avaliar: a página do link de avaliação vai com noindex e sem cache", async () => {
  const { onRequest } = await import("../../functions/avaliar/[token].js");
  const body = "<!doctype html><html><body>app</body></html>";
  const requested = [];
  const response = await onRequest({ request: new Request("https://mellimax.shop/avaliar/abc.def"), env: { ASSETS: { fetch: async (req) => { requested.push([req.url, req.headers.get("Accept")]); return new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0" } }); } } } });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), body);
  assert.equal(response.headers.get("X-Robots-Tag"), "noindex, follow");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(requested, [["https://mellimax.shop/index.html", "text/html"]]);
  const routes = JSON.parse(read("public/_routes.json"));
  assert.ok(routes.include.includes("/avaliar/*") && routes.include.includes("/painel-mx") && !routes.exclude.includes("/avaliar/*"), JSON.stringify(routes));
});
