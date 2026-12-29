import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { addToCart, cartLineKey, readCart, removeFromCart, setCartQty, toCartItem } from "../../src/lib/cart.js";
import { availableValues, hasVariants, initialSelection, noteVariant, PICKER_GROUP, PICKER_HEADER, resolveVariant, selectionComplete, variantGroups } from "../../src/lib/variants.js";
import { loadJsx } from "../helpers/jsx.mjs";

const VARIANTS = {
  attributes: { Cor: ["Preto", "Branco", "Rosa"], Tamanho: ["P", "M", "G"] },
  options: [
    { sku: "OPT-1", options: { Cor: "Preto", Tamanho: "P" }, image: "https://img/1.jpg", stock: 3 },
    { sku: "OPT-2", options: { Cor: "Preto", Tamanho: "M" }, image: "", stock: 3 },
    { sku: "OPT-3", options: { Cor: "Branco", Tamanho: "G" }, image: "https://img/3.jpg", stock: 3 },
  ],
};
const product = { id: 7, slug: "p", title: "Produto", price_brl: 100, images: ["https://img/0.jpg"], origin_badge: "BR", delivery_days: "4 a 8 dias úteis" };

test("variações: opções disponíveis dependem do que já foi escolhido e a variação só resolve com tudo escolhido", () => {
  assert.equal(hasVariants(VARIANTS), true);
  assert.equal(hasVariants(null), false);
  assert.equal(hasVariants({ attributes: { Cor: ["Único"] }, options: [] }), false);
  assert.equal(variantGroups({ attributes: { Cor: ["Único"], Tamanho: ["P", "M"], Voltagem: ["110V", "220V"] }, options: [] }), 2, "só os atributos com escolha reservam um grupo");
  assert.equal(PICKER_HEADER + PICKER_GROUP * 2, 160);
  assert.deepEqual(initialSelection({ attributes: { Cor: ["Único"], Tamanho: ["P", "M"] } }), { Cor: "Único" });
  assert.deepEqual(initialSelection(VARIANTS), {});
  assert.equal(selectionComplete(VARIANTS, {}), false);
  assert.equal(resolveVariant(VARIANTS, { Cor: "Preto" }), null);
  assert.deepEqual(availableValues(VARIANTS, {}), {
    Cor: [
      { value: "Preto", available: true },
      { value: "Branco", available: true },
      { value: "Rosa", available: false },
    ],
    Tamanho: [
      { value: "P", available: true },
      { value: "M", available: true },
      { value: "G", available: true },
    ],
  });
  assert.deepEqual(
    availableValues(VARIANTS, { Cor: "Preto" }).Tamanho.map((entry) => entry.available),
    [true, true, false],
  );
  assert.deepEqual(
    availableValues({ attributes: { Cor: ["Preto", "Branco"] }, options: [] }).Cor.map((entry) => entry.available),
    [true, true],
    "sem combinações mapeadas tudo fica disponível",
  );
  assert.deepEqual(resolveVariant(VARIANTS, { Cor: "Preto", Tamanho: "P" }), { label: "Cor: Preto; Tamanho: P", sku: "OPT-1", image: "https://img/1.jpg", stock: 3 });
  assert.equal(resolveVariant(VARIANTS, { Cor: "Preto", Tamanho: "M" }).image, "");
  assert.equal(resolveVariant(VARIANTS, { Cor: "Rosa", Tamanho: "G" }).sku, "", "combinação sem sku mapeado não inventa código");
  assert.equal(selectionComplete(VARIANTS, { Cor: "Rosa", Tamanho: "G" }), true);
  assert.deepEqual(noteVariant("  vermelho por favor  "), { label: "Obs.: vermelho por favor", sku: "" });
  assert.equal(noteVariant("   "), null);
  assert.equal(noteVariant("x".repeat(200)).label.length, 80);
});

test("carrinho: cada variação vira uma linha própria, com quantidade e remoção pela chave da linha", () => {
  let items = addToCart([], product, 1, { label: "Cor: Preto", sku: "OPT-1" });
  items = addToCart(items, product, 2, { label: "Cor: Branco", sku: "OPT-3" });
  items = addToCart(items, product, 1);
  assert.equal(items.length, 3);
  assert.deepEqual(
    items.map((item) => cartLineKey(item)),
    ["7:OPT-1", "7:OPT-3", "7"],
  );
  items = addToCart(items, product, 4, { label: "Cor: Preto", sku: "OPT-1" });
  assert.deepEqual(
    items.map((item) => item.qty),
    [5, 2, 1],
    "mesma variação soma a quantidade",
  );
  assert.equal(items[0].variant.label, "Cor: Preto");
  assert.equal("variant" in items[2], false);
  items = setCartQty(items, "7:OPT-3", 1);
  assert.deepEqual(
    items.map((item) => item.qty),
    [5, 1, 1],
  );
  items = setCartQty(items, 7, 3);
  assert.deepEqual(
    items.map((item) => item.qty),
    [5, 1, 3],
    "chamada antiga com o id do produto continua valendo para a linha sem variação",
  );
  items = removeFromCart(items, "7:OPT-1");
  assert.deepEqual(
    items.map((item) => cartLineKey(item)),
    ["7:OPT-3", "7"],
  );
  items = removeFromCart(items, 7);
  assert.deepEqual(items.map((item) => cartLineKey(item)), ["7:OPT-3"]);
  assert.equal(toCartItem(product, 1, { label: "", sku: "X" }).variant, undefined);
  assert.equal(toCartItem(product, 1, { label: "x".repeat(100), sku: "y".repeat(60) }).variant.label.length, 80);
  const storage = { value: "", getItem() { return this.value; }, setItem(key, value) { this.value = value; }, removeItem() { this.value = ""; } };
  storage.value = JSON.stringify([toCartItem(product, 2, { label: "Cor: Preto", sku: "OPT-1" })]);
  assert.equal(cartLineKey(readCart(storage)[0]), "7:OPT-1");
});

test("seletor de variações: cada atributo vira um grupo de opções com a escolhida marcada e a indisponível desabilitada", async () => {
  const { default: VariantPicker } = await loadJsx("src/components/VariantPicker.jsx");
  const html = renderToStaticMarkup(createElement(VariantPicker, { variants: VARIANTS, selection: { Cor: "Preto" }, onSelect: () => {} }));
  assert.equal((html.match(/role="radiogroup"/g) ?? []).length, 2);
  assert.equal((html.match(/role="radio"/g) ?? []).length, 6);
  assert.match(html, /data-variant-attribute="Cor"/);
  assert.match(html, /data-variant-attribute="Tamanho"/);
  assert.match(html, /role="radio" aria-checked="true" data-variant-value="Preto"/);
  assert.match(html, /role="radio" aria-checked="false" data-variant-value="Rosa" disabled=""/);
  assert.match(html, /role="radio" aria-checked="false" data-variant-value="G" disabled=""/);
  assert.match(html, /role="radio" aria-checked="false" data-variant-value="M"/);
  assert.match(html, /id="variant-label-cor"[^>]*>Cor: <span[^>]*>Preto</);
  assert.match(html, /id="variant-label-tamanho"[^>]*>Tamanho: <span[^>]*>selecione</);
  assert.doesNotMatch(html, /Rosa[\s\S]*?<\/button>[\s\S]*?aria-checked="true"/);
});

test("catálogo real: as variações publicadas nos shards têm atributos e opções coerentes, sem custo", () => {
  const dir = new URL("../../public/data/details/", import.meta.url);
  let withVariants = 0;
  let withOptions = 0;
  const expectedGroups = new Map();
  for (const file of fs.readdirSync(dir)) {
    const shard = JSON.parse(fs.readFileSync(new URL(file, dir), "utf8"));
    for (const [slug, entry] of Object.entries(shard)) {
      if (!entry.variants) continue;
      withVariants++;
      expectedGroups.set(slug, variantGroups(entry.variants));
      const attributes = Object.entries(entry.variants.attributes ?? {}).filter(([, values]) => Array.isArray(values) && values.length);
      assert.ok(attributes.length >= 1, slug);
      assert.ok(attributes.every(([name, values]) => name && new Set(values).size === values.length), slug);
      for (const option of entry.variants.options ?? []) {
        assert.ok(Object.keys(option.options ?? {}).length >= 1, slug);
        assert.ok(Object.entries(option.options).every(([name, value]) => (entry.variants.attributes[name] ?? []).includes(value)), `${slug}: ${JSON.stringify(option)}`);
      }
      if (entry.variants.options?.length) withOptions++;
      assert.doesNotMatch(JSON.stringify(entry.variants), /\bcusto\b|cost_brl|preco_custo|price_brl|unit_cost|total_landed/i, slug);
    }
  }
  assert.equal(withVariants, 3049, "produtos ativos com variações reais (sem as que tinham só uma opção ou só SKU sintético)");
  assert.equal(withOptions, 2919, "produtos com combinações de variação mapeadas");

  const catalog = JSON.parse(fs.readFileSync(new URL("../../public/data/catalog.json", import.meta.url), "utf8"));
  assert.equal(catalog.length, 4759, "nenhum produto sai do catálogo público");
  for (const product of catalog) assert.equal(product.variant_groups ?? 0, expectedGroups.get(product.slug) ?? 0, `${product.slug}: o catálogo precisa saber quantos grupos de variação reservar antes do shard chegar`);
  assert.equal(catalog.filter((product) => product.variant_groups > 0).length, 3049, "produtos com seletor de variações");
  assert.equal(new Set(catalog.map((product) => product.id)).size, catalog.length);
});

test("seletor de variações: enquanto o shard não chegou o espaço de cada grupo já está reservado", async () => {
  const { default: VariantPicker } = await loadJsx("src/components/VariantPicker.jsx");
  const skeleton = renderToStaticMarkup(createElement(VariantPicker, { variants: null, groups: 2, selection: {}, onSelect: () => {} }));
  assert.equal((skeleton.match(/animate-pulse/g) ?? []).length, 8, "dois grupos com rótulo e três opções cada");
  assert.doesNotMatch(skeleton, /role="radio"|data-variant-attribute=/);
  assert.match(skeleton, /aria-busy="true"/);
  assert.doesNotMatch(skeleton, /flex-wrap/);
});
