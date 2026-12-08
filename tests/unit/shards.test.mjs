import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadDetails } from "../../src/lib/detailsStore.js";
import { SHARD_COUNT, shardFile, shardPath, shardOf } from "../../src/lib/shards.js";

const PUBLIC = path.resolve(new URL("../../public", import.meta.url).pathname);
const SHARDS = path.join(PUBLIC, "data", "details");
const catalog = JSON.parse(fs.readFileSync(path.join(PUBLIC, "data", "catalog.json"), "utf8"));
const shardNames = fs.readdirSync(SHARDS).sort();
const shard = (index) => JSON.parse(fs.readFileSync(path.join(SHARDS, shardFile(index)), "utf8"));
const PRIVATE = /cost|tax|rating|orders_count|supplier|margin/i;

test("shards: 64 arquivos de shard-00 a shard-63 no lugar da pasta de JSONs individuais", () => {
  assert.equal(SHARD_COUNT, 64);
  assert.deepEqual(shardNames, Array.from({ length: 64 }, (_, index) => shardFile(index)));
  assert.equal(fs.existsSync(path.join(PUBLIC, "data", "produtos")), false);
});

test("shards: hash determinístico do slug, dentro de 0 a 63 e igual ao do import", () => {
  assert.equal(shardOf("a"), 51);
  assert.equal(shardOf("fone-de-ouvido-bluetooth-tws-sem-fio-com-display-led"), 22);
  assert.equal(shardOf("suporte-de-mesa-ajustavel-para-celular-e-tablet"), 57);
  assert.equal(shardPath("a"), "/data/details/shard-51.json");
  for (let index = 0; index < 2000; index++) {
    const slot = shardOf(`slug-${index}`);
    assert.ok(Number.isInteger(slot) && slot >= 0 && slot < SHARD_COUNT);
    assert.equal(slot, shardOf(`slug-${index}`));
  }
});

test("shards: todo produto do catálogo está no shard do seu hash, sem faltar e sem órfão", () => {
  const slugs = new Set(catalog.map((product) => product.slug));
  let total = 0;
  for (let index = 0; index < SHARD_COUNT; index++) {
    const keys = Object.keys(shard(index));
    assert.ok(keys.length > 0, shardFile(index));
    for (const slug of keys) {
      assert.equal(shardOf(slug), index, `${slug} fora do shard certo`);
      assert.ok(slugs.has(slug), `órfão ${slug}`);
      const entry = shard(index)[slug];
      assert.ok(Array.isArray(entry.intro) && entry.intro.length > 0 && Array.isArray(entry.sections), slug);
    }
    total += keys.length;
  }
  assert.equal(total, catalog.length);
  assert.ok(total >= 3000);
});

test("shards: descrição publicada não expõe custo, fornecedor, nota ou número de pedidos", () => {
  for (let index = 0; index < SHARD_COUNT; index++) {
    for (const [slug, entry] of Object.entries(shard(index))) assert.equal(PRIVATE.test(Object.keys(entry).join(",")), false, slug);
  }
  assert.equal(PRIVATE.test(Object.keys(catalog[0]).join(",")), false);
});

test("shards: distribuição equilibrada, arquivos pequenos e build com menos de 200 arquivos", () => {
  const counts = shardNames.map((name) => Object.keys(JSON.parse(fs.readFileSync(path.join(SHARDS, name), "utf8"))).length);
  const average = catalog.length / SHARD_COUNT;
  assert.ok(Math.min(...counts) > average * 0.5, `menor shard ${Math.min(...counts)}`);
  assert.ok(Math.max(...counts) < average * 1.5, `maior shard ${Math.max(...counts)}`);
  const bytes = shardNames.map((name) => fs.statSync(path.join(SHARDS, name)).size);
  assert.ok(Math.max(...bytes) < 256 * 1024, `maior arquivo ${Math.max(...bytes)}`);
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [entry.name]));
  assert.ok(walk(PUBLIC).length < 150);
});

test("shards: loader baixa um shard por vez, reaproveita em memória e tenta de novo depois de falhar", async () => {
  const calls = [];
  const entries = { "teste-0": { intro: ["Primeiro"], sections: [] }, "teste-256": { intro: ["Segundo"], sections: [] } };
  const fetcher = (file) => {
    calls.push(file);
    return Promise.resolve({ ok: true, json: async () => entries });
  };
  assert.deepEqual(await Promise.all([loadDetails("teste-0", fetcher), loadDetails("teste-256", fetcher)]), [entries["teste-0"], entries["teste-256"]]);
  assert.deepEqual(calls, ["/data/details/shard-50.json"]);
  assert.deepEqual(await loadDetails("teste-0", fetcher), entries["teste-0"]);
  assert.equal(calls.length, 1);

  const flaky = (file) => {
    calls.push(file);
    return calls.length === 2 ? Promise.resolve({ ok: false, status: 503 }) : Promise.resolve({ ok: true, json: async () => { throw new Error("quebrado"); } });
  };
  await assert.rejects(loadDetails("produto-que-falha", flaky), /HTTP 503/);
  await assert.rejects(loadDetails("produto-que-falha", flaky), /quebrado/);
  assert.equal(calls.length, 3);
  assert.equal(shardPath("produto-que-falha"), calls[2]);

  const missing = () => Promise.resolve({ ok: true, json: async () => ({ outro: { intro: [], sections: [] } }) });
  assert.equal(await loadDetails("produto-fora-do-shard", missing), null);
  assert.equal(await loadDetails("teste-0", missing), entries["teste-0"]);
});
