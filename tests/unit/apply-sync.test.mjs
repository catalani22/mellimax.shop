import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { applySync, chunkStatements, splitSql } from "../../scripts/apply_sync.mjs";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

test("sync: divide o SQL respeitando ponto e vírgula e aspas dentro do texto, com lotes por tamanho e quantidade", () => {
  const sql = "-- comentário;\nUPDATE products SET title = 'Cinto; com ''aspas'' e\nquebra de linha' WHERE id = 1;\nUPDATE products SET title = 'a;b' WHERE id = 2;;\nUPDATE products SET title = 'fim' WHERE id = 3";
  const statements = splitSql(sql);
  assert.equal(statements.length, 3);
  assert.equal(statements[0], "UPDATE products SET title = 'Cinto; com ''aspas'' e\nquebra de linha' WHERE id = 1;");
  assert.equal(statements[1], "UPDATE products SET title = 'a;b' WHERE id = 2;");
  assert.equal(statements[2], "UPDATE products SET title = 'fim' WHERE id = 3;");
  assert.deepEqual(splitSql(""), []);
  const chunks = chunkStatements(statements, { maxBytes: 100, maxStatements: 2 });
  assert.ok(chunks.length >= 2 && chunks.flat().length === 3);
  assert.ok(chunks.every((chunk) => chunk.length <= 2));
  assert.ok(chunkStatements([], {}).length === 0);
  const big = Array.from({ length: 7 }, (_, index) => `UPDATE t SET a = ${index};`);
  assert.deepEqual(
    chunkStatements(big, { maxBytes: 1000, maxStatements: 3 }).map((chunk) => chunk.length),
    [3, 3, 1],
  );
  assert.deepEqual(
    chunkStatements(big, { maxBytes: 50, maxStatements: 10 }).map((chunk) => chunk.length),
    [2, 2, 2, 1],
  );
});

test("sync: o arquivo gerado pelo import aplica inteiro num D1 novo, sem custo exposto e com os preços BR intactos", () => {
  const file = new URL("../../db/sync_products.sql", import.meta.url);
  const seed = new URL("../../db/seed_products.sql", import.meta.url);
  if (!fs.existsSync(file) || !fs.existsSync(seed)) {
    assert.ok(true, "db/sync_products.sql é gerado pelo import (git-ignored)");
    return;
  }
  const db = new DatabaseSync(":memory:");
  db.exec(read("db/schema.sql"));
  db.exec(fs.readFileSync(seed, "utf8"));
  const catalog = JSON.parse(read("public/data/catalog.json"));
  db.exec("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl, origin_badge) VALUES (99999, 'X', '1', 'x', 'Fora do catálogo', 10, 79.9, 75.91, 'BR')");
  const calls = [];
  const statements = [];
  return applySync({
    file,
    maxBytes: 400000,
    maxStatements: 40,
    log: () => {},
    execute: async ({ sql, index }) => {
      calls.push(index);
      const count = splitSql(sql).length;
      statements.push(count);
      db.exec(sql);
      return { changes: count };
    },
  }).then((result) => {
    assert.equal(result.chunks, calls.length);
    assert.ok(calls.length >= 10);
    assert.ok(statements.every((count) => count <= 40));
    assert.equal(statements.reduce((sum, count) => sum + count, 0), 5010);
    assert.deepEqual({ ...db.prepare("SELECT title, price_brl FROM products WHERE id = 99999").get() }, { title: "Fora do catálogo", price_brl: 79.9 }, "a sync só altera linhas com id e sku do catálogo");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM products").get().n, 5011);
    const stale = catalog.filter((product) => {
      const row = db.prepare("SELECT title, price_brl, pix_price_brl, brand, google_product_category FROM products WHERE id = ? AND sku = ?").get(product.id, product.sku);
      return !row || row.title !== product.title || Math.abs(row.price_brl - product.price_brl) > 0.005 || Math.abs(row.pix_price_brl - product.pix_price_brl) > 0.005;
    });
    assert.deepEqual(stale.map((product) => product.sku).slice(0, 5), [], "depois da sync o D1 fica igual ao catálogo publicado");
    const text = read("db/sync_products.sql");
    assert.equal(/cost_brl|total_landed_cost_brl|multiplicador|margem/i.test(text), false, "a sync não carrega custo");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM products WHERE brand <> ''").get().n > 800, true);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM products WHERE variants_json <> ''").get().n > 3000, true);
  });
});
