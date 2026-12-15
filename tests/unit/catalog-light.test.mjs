import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SHARD_COUNT, shardFile, shardOf } from "../../src/lib/shards.js";
import { buildCatalog, fromMain } from "../../scripts/import_catalog.mjs";
import { productJsonLd } from "../../src/lib/structuredData.js";

const PUBLIC = path.resolve(new URL("../../public", import.meta.url).pathname);
const catalog = JSON.parse(fs.readFileSync(path.join(PUBLIC, "data", "catalog.json"), "utf8"));
const shard = (slug) => JSON.parse(fs.readFileSync(path.join(PUBLIC, "data", "details", shardFile(shardOf(slug))), "utf8"))[slug];
const MAX_CATALOG_BYTES = 8 * 1024 * 1024;

test("catálogo leve: catalog.json leva só a capa e o total de fotos; a galeria completa fica no shard do produto", () => {
  for (const product of catalog) {
    assert.equal(product.images.length, 1, product.slug);
    assert.ok(Number.isInteger(product.image_count) && product.image_count >= 1 && product.image_count <= (product.origin_badge === "CN" ? 6 : 4), product.slug);
    const entry = shard(product.slug);
    assert.ok(Array.isArray(entry.images), product.slug);
    assert.equal(entry.images.length, product.image_count, product.slug);
    assert.equal(entry.images[0], product.images[0], product.slug);
  }
  const bytes = fs.statSync(path.join(PUBLIC, "data", "catalog.json")).size;
  const perProduct = bytes / catalog.length;
  assert.ok(bytes < 2.6 * 1024 * 1024, String(bytes));
  assert.ok(perProduct < 560, String(perProduct));
  assert.ok(MAX_CATALOG_BYTES / perProduct > 15000, `teto comporta ${Math.floor(MAX_CATALOG_BYTES / perProduct)} produtos`);
  assert.equal("cost_brl" in catalog[0], false);
  assert.equal(SHARD_COUNT, 64);
});

test("catálogo leve: o import monta a galeria de até 4 fotos nos detalhes e mantém todas no banco", () => {
  const images = ["https://ae01.alicdn.com/a.jpg", "https://ae01.alicdn.com/b.jpg", "https://ae01.alicdn.com/c.jpg", "https://ae01.alicdn.com/d.jpg", "https://ae01.alicdn.com/e.jpg"];
  const { products } = buildCatalog({
    baseItems: [fromMain({ sku: "AE-3001", aliexpress_item_id: "3001", titulo_ml: "Caixa Organizadora Transparente com 3 Compartimentos", custo_produto_brl: 20, imagens: images })],
  });
  assert.equal(products.length, 1);
  assert.deepEqual(products[0].images, images.slice(0, 4));
  assert.deepEqual(products[0].details.images, images.slice(0, 4));
  assert.equal(JSON.parse(products[0].images_json).length, 5);
  assert.deepEqual(Object.keys(products[0].details).slice(0, 3), ["intro", "sections", "images"]);
});

test("JSON-LD: usa a galeria completa do shard quando os detalhes chegam e só a capa antes disso", () => {
  const product = catalog.find((item) => item.image_count >= 3);
  const cover = productJsonLd(product, null, "Descrição", "https://mellimax.shop/produto/x");
  assert.equal(cover.image.length, 1);
  assert.equal(cover.image[0], product.images[0]);
  const full = productJsonLd(product, shard(product.slug), "Descrição", "https://mellimax.shop/produto/x");
  assert.deepEqual(full.image, shard(product.slug).images);
  assert.equal(full.image.length, product.image_count);
});
