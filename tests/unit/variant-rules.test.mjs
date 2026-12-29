import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { attributeLabel, isSyntheticSku, normalizeVariants, priceVariants, quantityOf, variantValueKey } from "../../src/lib/variantRules.js";
import { PACK_STEP, packFactor, packPrice } from "../../src/lib/pricing.js";
import { optionLabel, resolveVariant, variantGroups, variantPrice } from "../../src/lib/variants.js";

const counters = () => {
  const state = { deduped: 0, merged: 0, renamed: 0, dropped: 0, packPriced: 0, costPriced: 0 };
  return { state, hooks: { deduped: () => state.deduped++, merged: () => state.merged++, renamed: () => state.renamed++, dropped: () => state.dropped++, packPriced: () => state.packPriced++, costPriced: () => state.costPriced++ } };
};
const kit = () => ({
  attributes: { Cor: ["1 unidade", "2 unidades", "3 unidades"] },
  options: [
    { sku: "", options: { Cor: "1 unidade" }, image: "", stock: 3 },
    { sku: "", options: { Cor: "2 unidades" }, image: "", stock: 3 },
    { sku: "", options: { Cor: "3 unidades" }, image: "", stock: 3 },
  ],
});

test("variações: valores duplicados sem diferenciar maiúsculas são fundidos e a grafia com maiúscula fica", () => {
  const { state, hooks } = counters();
  const result = normalizeVariants(
    {
      attributes: { Cor: ["white G964A", "White", "White G964A", "White g964a"] },
      options: [
        { sku: "OPT-1", options: { Cor: "white G964A" } },
        { sku: "OPT-2", options: { Cor: "White" } },
        { sku: "OPT-3", options: { Cor: "White G964A" } },
        { sku: "OPT-4", options: { Cor: "White g964a" } },
      ],
    },
    hooks,
  );
  assert.deepEqual(result.attributes, { Cor: ["White G964A", "White"] });
  assert.deepEqual(result.options.map((option) => option.options.Cor), ["White G964A", "White"]);
  assert.deepEqual(state, { deduped: 1, merged: 2, renamed: 0, dropped: 0, packPriced: 0, costPriced: 0 });
  assert.equal(variantValueKey("  White   G964A "), "white g964a");
  assert.equal(variantValueKey("Azul — Royal!"), "azul royal");
});

test("variações: Cor só para cor real; quantidade, tamanho, voltagem e modelo ganham o rótulo certo", () => {
  assert.equal(attributeLabel("Cor", ["1 unidade", "2 unidades", "3 unidades"]), "Quantidade");
  assert.equal(attributeLabel("Cor", ["Kit 20 Aleatorio", "Kit 20 Branco", "Kit 20 Amarelo"]), "Cor");
  assert.equal(attributeLabel("Cor", ["Warm White", "Cold White"]), "Cor");
  assert.equal(attributeLabel("Cor", ["P", "M", "G"]), "Tamanho");
  assert.equal(attributeLabel("Cor", ["110V", "220V"]), "Voltagem");
  assert.equal(attributeLabel("Cor", ["G964A", "H12"]), "Opção");
  assert.equal(attributeLabel("Cor", ["Lighting", "Mic USB"]), "Opção");
  assert.equal(attributeLabel("Cor da luz", ["Warm White", "Cold White"]), "Cor da luz");
  assert.equal(attributeLabel("Bearing", ["steel", "ceramic"]), "Opção");
  assert.equal(attributeLabel("Switch / Modelo", ["A", "B"]), "Modelo");
  assert.equal(attributeLabel("Pacote / Kit", ["2 pcs", "4 pcs"]), "Quantidade");
  assert.equal(attributeLabel("Tamanho", ["P", "M"]), "Tamanho");
  assert.equal(attributeLabel("Capacidade", ["100ml", "200ml"]), "Capacidade");
  const { state, hooks } = counters();
  const result = normalizeVariants(kit(), hooks);
  assert.deepEqual(result.attributes, { Quantidade: ["1 unidade", "2 unidades", "3 unidades"] });
  assert.equal(state.renamed, 1);
  const collision = normalizeVariants(
    { attributes: { Cor: ["G964A", "H12"], Bearing: ["steel", "ceramic"] }, options: [{ sku: "OPT-1", options: { Cor: "G964A", Bearing: "steel" } }, { sku: "OPT-2", options: { Cor: "G964A", Bearing: "ceramic" } }] },
    hooks,
  );
  assert.deepEqual(Object.keys(collision.attributes).sort(), ["Bearing", "Opção"].sort(), "dois atributos diferentes nunca viram o mesmo rótulo");
  assert.deepEqual(collision.options.map((option) => option.options.Bearing), ["steel", "ceramic"]);
});

test("variações: seletor sintético sem variação real sai do catálogo e a opção com SKU real fica com ele", () => {
  assert.equal(isSyntheticSku("OPT-12"), true);
  assert.equal(isSyntheticSku(""), true);
  assert.equal(isSyntheticSku("10050062186326830"), false);
  const { state, hooks } = counters();
  assert.equal(normalizeVariants({ attributes: { Cor: ["Preto"] }, options: [{ sku: "OPT-1", options: { Cor: "Preto" } }] }, hooks), null);
  assert.equal(state.dropped, 1);
  assert.equal(normalizeVariants(null), null);
  assert.equal(normalizeVariants({ attributes: {}, options: [] }), null);
  const kept = normalizeVariants({ attributes: { Cor: ["Preto", "Branco"] }, options: [{ sku: "OPT-1", options: { Cor: "PRETO" } }, { sku: "1005001", options: { Cor: "preto" } }] }, hooks);
  assert.equal(kept.options.length, 1);
  assert.equal(kept.options[0].sku, "1005001");
});

test("variações: quantidade lida só de unidades, nunca de medida", () => {
  assert.equal(quantityOf("2 unidades"), 2);
  assert.equal(quantityOf("Kit 4 peças"), 4);
  assert.equal(quantityOf("3 PCS"), 3);
  assert.equal(quantityOf("20cm"), 0);
  assert.equal(quantityOf("Warm White"), 0);
  assert.equal(quantityOf("100 ml"), 0);
  assert.equal(quantityOf(""), 0);
});

test("preço do kit multi-quantidade: 2 unidades +35%, 3 +70%, cada unidade a mais +35%, sempre ,90 e nunca abaixo do piso", () => {
  assert.equal(PACK_STEP, 0.35);
  assert.equal(packFactor(1), 1);
  assert.equal(packFactor(2), 1.35);
  assert.equal(packFactor(3), 1.7);
  assert.equal(packFactor(4), 2.05);
  assert.equal(packPrice(79.9, 1), 79.9);
  assert.equal(packPrice(79.9, 2), 107.9);
  assert.equal(packPrice(79.9, 3), 135.9);
  assert.equal(packPrice(79.9, 4), 163.9);
  assert.equal(packPrice(20, 2), 79.9);
  for (let units = 1; units <= 30; units++) {
    const price = packPrice(123.45, units);
    assert.equal(Math.round(price * 100) % 100, 90);
    assert.ok(price >= 79.9 && price <= Math.floor(123.45 * packFactor(units)) + 0.9 + 1e-9);
  }
});

test("variações: preço da opção vem do kit quando a fonte não tem custo por SKU, e do custo real quando tem", () => {
  const { state, hooks } = counters();
  const priced = priceVariants(normalizeVariants(kit(), hooks), { price: 79.9, origin: "BR" }, hooks);
  assert.deepEqual(priced.options.map((option) => option.price ?? null), [null, 107.9, 135.9]);
  assert.equal(state.packPriced, 2);
  const colors = normalizeVariants({ attributes: { Cor: ["Kit 20 Branco", "Kit 20 Preto"] }, options: [{ sku: "", options: { Cor: "Kit 20 Branco" } }, { sku: "", options: { Cor: "Kit 20 Preto" } }] }, hooks);
  assert.ok(priceVariants(colors, { price: 79.9, origin: "BR" }, hooks).options.every((option) => !("price" in option)), "cor de kit com quantidade não é kit por unidade");
  const costs = { attributes: { Cor: ["Preto", "Dourado"] }, options: [{ sku: "A", cost: 20, options: { Cor: "Preto" } }, { sku: "B", cost: 300, options: { Cor: "Dourado" } }] };
  const byCost = priceVariants(costs, { price: 79.9, origin: "BR" }, hooks);
  assert.deepEqual(byCost.options.map((option) => [option.options.Cor, option.price ?? null]), [["Preto", null], ["Dourado", 600.9]]);
  assert.equal(JSON.stringify(byCost).includes("cost"), false, "custo nunca sai da loja");
  const same = priceVariants({ attributes: { Cor: ["Preto", "Azul"] }, options: [{ sku: "A", cost: 20, options: { Cor: "Preto" } }, { sku: "B", cost: 20, options: { Cor: "Azul" } }] }, { price: 79.9, origin: "BR" }, hooks);
  assert.ok(same.options.every((option) => !("price" in option) && !("cost" in option)), "custo igual nas opções mantém o preço do produto");
});

test("preço da variação no seletor: rótulo da opção, preço pela variação escolhida e resolveVariant devolve o preço", () => {
  const { hooks } = counters();
  const variants = priceVariants(normalizeVariants(kit(), hooks), { price: 79.9, origin: "BR" }, hooks);
  assert.equal(variantGroups(variants), 1);
  assert.equal(optionLabel(variants, variants.options[1]), "Quantidade: 2 unidades");
  assert.equal(variantPrice(variants, { label: "Quantidade: 2 unidades" }), 107.9);
  assert.equal(variantPrice(variants, { label: "Quantidade: 1 unidade" }), 0);
  assert.equal(variantPrice(variants, { sku: "OPT-9" }), 0);
  assert.equal(variantPrice(null, { label: "x" }), 0);
  assert.deepEqual(resolveVariant(variants, { Quantidade: "3 unidades" }), { label: "Quantidade: 3 unidades", sku: "", image: "", stock: 3, price: 135.9 });
  assert.equal(resolveVariant(variants, { Quantidade: "1 unidade" }).price, undefined);
  const skuVariants = { attributes: { Cor: ["Preto", "Azul"] }, options: [{ sku: "SKU-AZUL", options: { Cor: "Azul" }, price: 89.9 }, { sku: "SKU-PRETO", options: { Cor: "Preto" } }] };
  assert.equal(variantPrice(skuVariants, { sku: "SKU-AZUL", label: "" }), 89.9);
  assert.equal(resolveVariant(skuVariants, { Cor: "Azul" }).price, 89.9);
});

test("catálogo publicado: nenhuma variação com rótulo Cor errado, valor duplicado ou opção sintética sem variação real; todo kit tem preço próprio", () => {
  const catalog = JSON.parse(fs.readFileSync(new URL("../../public/data/catalog.json", import.meta.url), "utf8"));
  const details = {};
  for (let index = 0; index < 64; index++) Object.assign(details, JSON.parse(fs.readFileSync(new URL(`../../public/data/details/shard-${String(index).padStart(2, "0")}.json`, import.meta.url), "utf8")));
  const bySlug = new Map(catalog.map((item) => [item.slug, item]));
  let options = 0;
  let kits = 0;
  for (const [slug, detail] of Object.entries(details)) {
    const variants = detail.variants;
    if (!variants) continue;
    const product = bySlug.get(slug);
    assert.ok(product, slug);
    assert.ok(variantGroups(variants) > 0, `${slug}: variação sem escolha real`);
    for (const [name, values] of Object.entries(variants.attributes)) {
      assert.equal(new Set(values.map(variantValueKey)).size, values.length, `${slug}: valor duplicado em ${name}`);
      const label = attributeLabel(name, values);
      assert.ok(label === name || Object.keys(variants.attributes).includes(label), `${slug}: rótulo ${name} com valores ${values.slice(0, 3)}`);
    }
    const quantity = Object.entries(variants.attributes).find(([name]) => name === "Quantidade");
    for (const option of variants.options) {
      options++;
      assert.equal("cost" in option, false, `${slug}: custo na variação`);
      if (quantity && quantityOf(option.options[quantity[0]]) > 1) {
        kits++;
        assert.equal(option.price, packPrice(product.price_brl, quantityOf(option.options[quantity[0]])), `${slug}: preço do kit`);
      } else if (option.price) assert.ok(option.price > product.price_brl, `${slug}: opção mais barata que o produto`);
    }
  }
  assert.ok(options > 15000 && kits > 50);
  const bySkuVariant = (sku) => details[catalog.find((item) => item.sku === sku).slug].variants;
  assert.deepEqual(bySkuVariant("CN-1005006782834665").attributes, { Cor: ["White G964A", "White"] });
  assert.deepEqual(bySkuVariant("AE-0778-1005013294712449").attributes, { Quantidade: ["1 unidade", "2 unidades", "3 unidades"] });
  assert.deepEqual(bySkuVariant("AE-0778-1005013294712449").options.map((option) => option.price ?? null), [null, 107.9, 135.9]);
  assert.deepEqual(Object.keys(bySkuVariant("AE-1184-1005012991711586").attributes), ["Cor"]);
});
