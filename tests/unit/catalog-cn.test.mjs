import test from "node:test";
import assert from "node:assert/strict";
import { CN_RULES, buildCatalog, cnPrice, cnVerdict, fromCn, fromMain } from "../../scripts/import_catalog.mjs";
import { multiplierFor, priceOf } from "../../src/lib/pricing.js";
import { pixPrice } from "../../src/lib/geniusRules.js";

const IMAGE = "https://ae01.alicdn.com/kf/H123abc.jpg/200x200.jpg";
const cn = (extra = {}) =>
  fromCn({
    item_id: "1001",
    title: "Suporte Sem Fio para Celular com Base Antiderrapante",
    variant_sku: "CN-1001",
    images: [IMAGE],
    unit_cost_brl: 40,
    shipping_cost_brl: 8.5,
    import_tax_brl: 1.5,
    total_landed_cost_brl: 50,
    orders_count: 1200,
    product_rating: 4.8,
    supplier_rating: 4.9,
    free_shipping_verified: true,
    category: "Informática",
    supplier_name: "Fornecedor X",
    ...extra,
  });
const main = (extra = {}) =>
  fromMain({
    sku: "AE-2001",
    aliexpress_item_id: "2001",
    titulo_ml: "Fone de Ouvido Bluetooth TWS com Display LED",
    custo_produto_brl: 30,
    fornecedor_pais_origem: "Brasil",
    url_aliexpress: "https://www.aliexpress.com/item/2001.html",
    imagens: [IMAGE],
    ...extra,
  });
const run = (cnItems, baseItems = [main()]) => buildCatalog({ baseItems, cnItems });

test("catalogo 2.0: item CN aprovado custa a soma decomposta e recebe 3x sobre o produto com frete e imposto em 1x, piso de 79,90 e Pix da regra", () => {
  assert.deepEqual(cnVerdict(cn()), { landedCost: 50, price: 130.9, band: 0 });
  assert.equal(cnPrice({ unit_cost_brl: 50 }), 150.9);
  assert.equal(cnPrice({ unit_cost_brl: 10 }), 79.9);
  assert.equal(cnPrice({ unit_cost_brl: 26.6333 }), 79.9);
  assert.equal(cnPrice({ unit_cost_brl: 26.34 }), 79.9);
  assert.equal(cnPrice({ unit_cost_brl: 26.66 }), 79.9);
  assert.equal(cnPrice({ unit_cost_brl: 26.67 }), 80.9);
  const { products, stats } = run([cn()]);
  const [base, item] = products;
  assert.equal(stats.cn.approved, 1);
  assert.deepEqual(stats.cn.rejected, {});
  assert.equal(base.id, 1);
  assert.equal(item.id, 2);
  assert.equal(item.origin_badge, "CN");
  assert.equal(item.delivery_days, "12 a 22 dias úteis");
  assert.equal(item.active, 1);
  assert.equal(item.merchant_eligible, 1);
  assert.equal(item.cost_brl, 50);
  assert.equal(item.price_brl, 130.9);
  assert.equal(item.pix_price_brl, pixPrice(130.9));
  assert.equal(item.multiplier, 3);
  assert.deepEqual(
    { unit: item.unit_cost_brl, shipping: item.shipping_cost_brl, tax: item.import_tax_brl, landed: item.total_landed_cost_brl },
    { unit: 40, shipping: 8.5, tax: 1.5, landed: 50 },
  );
  assert.deepEqual(
    { orders: item.orders_count, rating: item.product_rating, supplier: item.supplier_rating, free: item.free_shipping_verified, variant: item.variant_sku, sku: item.sku },
    { orders: 1200, rating: 4.8, supplier: 4.9, free: 1, variant: "CN-1001", sku: "CN-1001" },
  );
  assert.match(item.description, /Importação direta com frete grátis para todo o Brasil, tributos já inclusos no preço/);
});

test("catalogo 2.0: portões de pedidos, nota e custo landed de até R$ 350,00", () => {
  assert.equal(CN_RULES.MIN_ORDERS, 500);
  assert.equal(CN_RULES.MIN_RATING, 4.7);
  assert.equal(CN_RULES.MAX_LANDED_COST, 350);
  assert.equal(multiplierFor("CN", 50), 3);
  assert.equal(multiplierFor("CN", 300), 2);
  assert.equal(multiplierFor("CN", 351), 1.8);
  assert.deepEqual(cnVerdict(cn({ orders_count: 499 })), { reason: "pedidos < 500" });
  assert.deepEqual(cnVerdict(cn({ orders_count: 500, product_rating: 4.7 })), { landedCost: 50, price: 130.9, band: 0 });
  assert.deepEqual(cnVerdict(cn({ product_rating: 4.69 })), { reason: "nota < 4.7" });
  assert.deepEqual(cnVerdict(cn({ orders_count: 0 })), { reason: "pedidos < 500" });
  assert.deepEqual(cnVerdict(cn({ unit_cost_brl: 300, shipping_cost_brl: 40, import_tax_brl: 12, total_landed_cost_brl: 352 })), { reason: "custo > 350.00" });
  assert.deepEqual(cnVerdict(cn({ unit_cost_brl: 300, shipping_cost_brl: 39, import_tax_brl: 11, total_landed_cost_brl: 350 })), { landedCost: 350, price: 650.9, band: 1 });
  assert.deepEqual(cnVerdict(cn({ unit_cost_brl: 0, total_landed_cost_brl: 10 })), { reason: "sem custo unitário" });
  assert.deepEqual(cnVerdict(cn({ total_landed_cost_brl: 45 })), { reason: "custo inconsistente" });
  assert.deepEqual(cnVerdict(cn({ images: [] })), { reason: "sem imagem" });
  assert.deepEqual(cnVerdict(cn({ item_id: "", sku: "" })), { reason: "sem título ou id" });
});

test("catalogo 2.0: quarentena ANVISA, Anatel, BPP e leitor de Blu-ray recusa o item CN", () => {
  for (const extra of [
    { title: "Leitor de Blu-ray Externo USB 3.0 Gravador" },
    { title: "Medidor de Glicose Digital ANVISA" },
    { title: "Antena Booster de Sinal Anatel" },
    { title: "Fone de Ouvido Estilo BPP Lacrado" },
    { title: "Réplica de Relógio de Marca Famosa" },
    { bloqueio_motivo: "Anatel" },
    { marca_famosa_quarentena: true },
  ]) {
    assert.deepEqual(cnVerdict(cn(extra)), { reason: "quarentena" }, JSON.stringify(extra));
  }
  assert.equal(cn({ title: "Suporte de Mesa para Notebook" }).quarantine, false);
});

test("catalogo 2.0: deduplicação por item_id e por título normalizado contra a base e entre itens CN", () => {
  const { products, stats } = run([
    cn(),
    cn({ title: "Outro Título Qualquer" }),
    cn({ item_id: "1002", title: "FONE DE OUVIDO BLUETOOTH TWS   COM DISPLAY LED!!" }),
    cn({ item_id: "1003", title: "Suporte sem fio para celular com base antiderrapante." }),
    cn({ item_id: "1004", title: "Fone de Ouvido Bluetooth TWS com Display LED para Games" }),
  ]);
  assert.deepEqual(stats.cn.rejected, { duplicata: 4 });
  assert.equal(stats.cn.approved, 1);
  assert.equal(products.length, 2);
  assert.equal(new Set(products.map((product) => product.sku)).size, 2);
  assert.equal(new Set(products.map((product) => product.slug)).size, 2);
});

test("catalogo 2.0: a base atual segue intacta, com imposto zero, custo landed igual ao custo e preço da tabela progressiva do Brasil", () => {
  const { products } = run([cn()], [main(), main({ sku: "AE-2002", aliexpress_item_id: "2002", titulo_ml: "Cafeteira Elétrica Programável 12 Xícaras", custo_produto_brl: 20 })]);
  const base = products.filter((product) => product.origin_badge === "BR");
  assert.deepEqual(
    base.map((product) => product.id),
    [1, 2],
  );
  for (const product of base) {
    assert.equal(product.price_brl, priceOf("BR", { total_landed_cost_brl: product.cost_brl }));
    assert.equal(product.import_tax_brl, 0);
    assert.equal(product.shipping_cost_brl, 0);
    assert.equal(product.unit_cost_brl, product.cost_brl);
    assert.equal(product.total_landed_cost_brl, product.cost_brl);
    assert.equal(product.orders_count, 0);
    assert.equal(product.product_rating, 0);
    assert.equal(product.supplier_rating, 0);
    assert.equal(product.free_shipping_verified, 0);
    assert.equal(product.variant_sku, "");
  }
  assert.equal(products.at(-1).id, 3);
  assert.equal(products.at(-1).origin_badge, "CN");
});

test("catalogo 2.0: sem arquivo CN nada muda na base", () => {
  const { products, stats } = run([]);
  assert.equal(products.length, 1);
  assert.equal(stats.cn.total, 0);
  assert.equal(products[0].origin_badge, "BR");
  assert.deepEqual(cnVerdict(fromCn(null)), { reason: "sem título ou id" });
  assert.equal(fromCn({ item_id: "9", title: "Teste", free_shipping_verified: "yes", orders_count: "450.9", product_rating: "4,8" }).freeShippingVerified, true);
  assert.equal(fromCn({ orders_count: "450.9" }).ordersCount, 450);
  assert.equal(fromCn({ item_id: "9" }).sku, "AE-9");
});
