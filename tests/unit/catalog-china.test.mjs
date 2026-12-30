import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CHINA_PRICING, buildCatalog, chinaListPrice, chinaPrice, fromChina, fromMain, fromStore, parseCsv, readChinaCsv, chinaPriceBand } from "../../scripts/import_catalog.mjs";
import { PRICE_RULES, brListPrice, priceBand, priceOf } from "../../src/lib/pricing.js";
assert.equal(CHINA_PRICING, PRICE_RULES);
import { pixPrice, priceBreakdown } from "../../src/lib/geniusRules.js";
import { GOOGLE_CATEGORY_IDS, SOURCED_CATEGORIES, googleProductCategory } from "../../src/lib/googleCategory.js";
import { DEPARTMENTS, buildDepartments, departmentById, departmentOf, departmentParam } from "../../src/lib/departments.js";
import { deliveryRange, originFor, originOf } from "../../src/lib/origin.js";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const catalog = JSON.parse(read("public/data/catalog.json"));
const categories = JSON.parse(read("public/data/categories.json"));
const taxonomy = JSON.parse(read("tests/fixtures/google-product-category.json"));
const ADDED = ["Relógios & Smartwatches", "Games & Periféricos", "Casa Inteligente", "Cozinha Gourmet & Café", "Viagem & Organização", "Jardim & Camping"];
const CHINA_IDS = {
  "Acessórios Automotivos": 5613,
  "Educativos & Maternidade": 1262,
  "Cuidados Pessoais": 2915,
  "Utilidades Domésticas": 668,
  "Automação Tuya & Zigbee": 222,
  "Barista & Café Especial": 638,
  "Fitness & Ciclismo": 990,
  "Ferramentas de Precisão": 1167,
  "Periféricos Gamer": 279,
  "LED & Luminárias": 4636,
  "Gadgets & Acessórios": 222,
  "Camping & Jardim": 1013,
  "Óculos & Carteiras": 166,
  "Desenho & Organização": 977,
  "Higiene & Alimentação Pet": 2,
  "Relógios & Smartwatches": 201,
  "Áudio & Carregamento": 543626,
  "Mochilas & Bagagem": 100,
};
const IMAGES = Array.from({ length: 6 }, (_, i) => `https://ae-pic-a1.aliexpress-media.com/kf/S${1000 + i}abc.jpg`);
const HEADER = [
  "sku", "title", "department", "category", "google_product_category", "price_brl", "pix_price_brl", "aliexpress_item_id", "url_aliexpress", "marca", "modelo",
  "fornecedor_nome", "avaliacao_produto", "fornecedor_avaliacao", "vendas_aliexpress", "preco_custo_aliexpress_brl", "imposto_estimado_brl", "custo_frete_vendedor_brl",
  "custo_total_operacao_brl", "frete_gratis_confirmado_ali", "delivery_days", "image_count", "imagem_1", "imagem_2", "imagem_3", "imagem_4", "imagem_5", "imagem_6",
  "variacoes_aliexpress", "ficha_tecnica_atributos",
];
const csv = (rows) => `\uFEFF${[HEADER, ...rows.map((row) => HEADER.map((name) => `"${String(row[name] ?? "").replace(/"/g, '""')}"`))].join("\r\n")}\r\n`;
const chinaRow = (over = {}) => ({
  sku: "CN-60874836",
  title: "AliExpress Lanterna LED recarregável, à prova d'água",
  department: "Iluminação",
  category: "LED & Luminárias",
  google_product_category: "Casa e jardim > Iluminação > Luminárias",
  price_brl: "76.76",
  pix_price_brl: "72.92",
  aliexpress_item_id: "1005006860874836",
  url_aliexpress: "https://pt.aliexpress.com/item/1005006860874836.html",
  marca: "OEM China",
  modelo: "AE-874836",
  fornecedor_nome: "AliExpress Choice (China)",
  avaliacao_produto: "4.9",
  fornecedor_avaliacao: "4.8",
  vendas_aliexpress: "1200",
  preco_custo_aliexpress_brl: "20.35",
  imposto_estimado_brl: "10.15",
  custo_frete_vendedor_brl: "0",
  custo_total_operacao_brl: "30.50",
  frete_gratis_confirmado_ali: "true",
  delivery_days: "10-16 dias úteis",
  image_count: "6",
  ...Object.fromEntries(IMAGES.map((image, i) => [`imagem_${i + 1}`, image])),
  variacoes_aliexpress: '{"sku_id_padrao":"12000062186326830","origem_envio":"CN","choice":true}',
  ficha_tecnica_atributos: '{"busca_origem":"lanterna led","fonte":"m.aliexpress.com"}',
  ...over,
});
const mainItem = (sku, itemId, title, cost) => fromMain({ sku, aliexpress_item_id: itemId, titulo_ml: title, custo_produto_brl: cost, imagens: IMAGES.slice(0, 2), fornecedor_pais_origem: "Brasil" });
const storeItem = (itemId, title) => fromStore({ id: itemId, subject: title, piecePriceMoney: { amount: 12 } }, "Loja Teste", "brasil");

test("CSV da China: o leitor trata BOM, CRLF, aspas, vírgulas e quebra de linha dentro do campo", () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x,y","diz ""olá""\nahora"\r\n'), [["a", "b"], ["x,y", 'diz "olá"\nahora']]);
  assert.deepEqual(parseCsv("a,b\n"), [["a", "b"]]);
});

test("CSV da China: exige as colunas obrigatórias, ignora linhas em branco e devolve cada linha como objeto", () => {
  const rows = readChinaCsv(csv([chinaRow(), chinaRow({ aliexpress_item_id: " 1005009999999999 ", title: "  Segundo produto  " }), { title: "sem id" }]).concat("\r\n\r\n"));
  assert.equal(rows.length, 3);
  assert.equal(rows[1].aliexpress_item_id, "1005009999999999");
  assert.equal(rows[1].title, "Segundo produto");
  assert.throws(() => readChinaCsv(csv([chinaRow()]).replace("aliexpress_item_id", "item")), /sem as colunas aliexpress_item_id/);
  assert.throws(() => readChinaCsv(csv([chinaRow()]).replace("custo_total_operacao_brl", "custo")), /sem as colunas custo_total_operacao_brl/);
});

test("import: cada linha da China vira um item com SKU CN-<item id>, galeria de 6 fotos, custo decomposto e variação padrão", () => {
  const item = fromChina(chinaRow());
  assert.equal(item.sku, "CN-1005006860874836");
  assert.equal(item.itemId, "1005006860874836");
  assert.equal(item.title, "Lanterna LED recarregável, à prova d'água");
  assert.equal(item.category, "LED & Luminárias");
  assert.deepEqual(item.images, IMAGES);
  assert.deepEqual(item.costs, { unit_cost_brl: 20.35, shipping_cost_brl: 0, import_tax_brl: 10.15, total_landed_cost_brl: 30.5 });
  assert.equal(item.variantSku, "12000062186326830");
  assert.equal(item.deliveryDays, "10-16 dias úteis");
  assert.equal(item.listedPrice, 76.76);
  assert.equal(item.productRating, 4.9);
  assert.equal(item.supplierRating, 4.8);
  assert.equal(item.ordersCount, 1200);
  assert.equal(item.freeShippingVerified, true);
  assert.equal(item.quarantine, false);
  assert.deepEqual(fromChina(chinaRow({ imagem_2: "sem link", imagem_3: "", imagem_4: IMAGES[0] })).images, [IMAGES[0], ...IMAGES.slice(4)]);
  assert.equal(fromChina(chinaRow({ variacoes_aliexpress: "{quebrado" })).variantSku, "");
});

const chinaCosts = (unit, tax = 0, shipping = 0) => ({ unit_cost_brl: unit, shipping_cost_brl: shipping, import_tax_brl: tax, total_landed_cost_brl: Math.round((unit + tax + shipping) * 100) / 100 });

test("preço da China: 3x até custo total de R$ 250, 2x até R$ 350 e 1,8x acima, sempre só sobre o produto; frete e imposto em 1x; final ,90 e piso de 79,90; o Pix segue a regra da loja", () => {
  assert.equal(PRICE_RULES.FLOOR, 79.9);
  assert.deepEqual(PRICE_RULES.BANDS.map((band) => [band.upTo, band.BR, band.CN]), [[250, 2.8, 3], [350, 2, 2], [Infinity, 1.8, 1.8]]);
  assert.equal(chinaListPrice(chinaCosts(39)), 117.9);
  assert.equal(chinaListPrice(chinaCosts(39.15)), 117.9);
  assert.equal(chinaListPrice(chinaCosts(74.485)), 223.9);
  assert.equal(chinaListPrice(chinaCosts(120)), 360.9);
  assert.equal(chinaListPrice(chinaCosts(100, 44.6)), 344.9);
  assert.equal(chinaListPrice(chinaCosts(120.01, 53.4)), 413.9);
  assert.equal(chinaListPrice(chinaCosts(250)), 750.9);
  assert.equal(chinaListPrice(chinaCosts(250.01)), 500.9);
  assert.equal(chinaListPrice(chinaCosts(350)), 700.9);
  assert.equal(chinaListPrice(chinaCosts(350.01)), 630.9);
  assert.equal(chinaListPrice(chinaCosts(275.7, 121.88)), 618.9);
  assert.equal(chinaListPrice(chinaCosts(200, 30, 40)), 470.9);
  assert.equal(chinaListPrice(chinaCosts(200, 0, 60)), 460.9);
  assert.equal(chinaPrice(chinaCosts(8.08)), 79.9);
  assert.equal(chinaPrice(chinaCosts(26.33)), 79.9);
  assert.equal(chinaPrice(chinaCosts(26.34)), 79.9);
  assert.equal(chinaPrice({ total_landed_cost_brl: 0 }), 79.9);
  assert.equal(chinaPrice("abc"), 79.9);
  assert.equal(chinaPrice(undefined), 79.9);
  assert.equal(chinaPrice({ unit_cost_brl: 20.35, import_tax_brl: 10.15, total_landed_cost_brl: 30.5 }), 79.9);
  assert.equal(chinaPriceBand(250), "até R$ 250,00 (3x sobre o produto)");
  assert.equal(chinaPriceBand(250.01), "de R$ 250,01 a R$ 350,00 (2x sobre o produto)");
  assert.equal(chinaPriceBand(350.01), "acima de R$ 350,00 (1,8x sobre o produto)");
  for (let cents = 1; cents <= 120000; cents += 1) {
    const cost = cents / 100;
    const times = cents <= 25000 ? 300 : cents <= 35000 ? 200 : 180;
    const exact = Math.max(7990, Math.floor((cents * times) / 10000) * 100 + 90) / 100;
    const price = chinaPrice(chinaCosts(cost));
    assert.equal(price, exact, String(cost));
    assert.equal(Math.round(price * 100) % 100, 90, String(cost));
    assert.ok(price === 79.9 || price <= Math.floor((cents * 300) / 10000) * 100 / 100 + 0.9 + 1e-9, `nunca acima de 3x sobre o custo fechado: ${cost}`);
    assert.equal(pixPrice(price), priceBreakdown(price, { method: "pix_cora" }).total, String(cost));
    assert.equal(pixPrice(price), priceBreakdown(price, { method: "crypto_nowpayments" }).total, String(cost));
  }
  for (let cents = 1; cents <= 80000; cents += 7) {
    const unit = cents / 100;
    const tax = Math.round(unit * 44.52) / 100;
    const total = unit + tax;
    const times = total <= 250 ? 3 : total <= 350 ? 2 : 1.8;
    const price = chinaPrice(chinaCosts(unit, tax));
    const tenths = Math.round(unit * 100) * Math.round(times * 10) + Math.round(tax * 100) * 10;
    assert.equal(price, Math.max(7990, Math.floor(tenths / 1000) * 100 + 90) / 100, String(unit));
    assert.ok(price === 79.9 || price <= Math.floor(total * 3) + 0.9 + 1e-9, `nunca acima de 3x sobre o custo fechado: ${unit}`);
    assert.equal(Math.round(price * 100) % 100, 90, String(unit));
  }
});

test("preço do Brasil (Selo Verde): 2,8x até R$ 250, 2x até R$ 350 e 1,8x acima; final ,90 e piso de 79,90", () => {
  assert.equal(brListPrice(10), 79.9);
  assert.equal(brListPrice(28.54), 79.9);
  assert.equal(brListPrice(28.56), 79.9);
  assert.equal(brListPrice(28.57), 79.9);
  assert.equal(brListPrice(28.58), 80.9);
  assert.equal(brListPrice(100), 280.9);
  assert.equal(brListPrice(250), 700.9);
  assert.equal(brListPrice(250.01), 500.9);
  assert.equal(brListPrice(350), 700.9);
  assert.equal(brListPrice(350.01), 630.9);
  assert.equal(brListPrice(555.88), 1000.9);
  assert.equal(brListPrice(1000), 1800.9);
  assert.equal(priceBand("BR", 100).label, "até R$ 250,00");
  assert.equal(priceBand("BR", 555.88).multiplier, 1.8);
  assert.equal(priceOf("BR", { unit_cost_brl: 100, total_landed_cost_brl: 100 }), 280.9);
  assert.equal(priceOf("CN", { unit_cost_brl: 100, total_landed_cost_brl: 100 }), 300.9);
  assert.equal(pixPrice(brListPrice(1000)), priceBreakdown(brListPrice(1000), { method: "pix_cora" }).total);
});

test("import: lote da China entra depois da base, sem repetir item id, com preço recalculado pela tabela progressiva, prazo e galeria completos", () => {
  const base = mainItem("AE-1001-1005000000000001", "1005000000000001", "Produto da base", 20);
  const rows = [
    chinaRow({ aliexpress_item_id: "1005000000000001", sku: "CN-1" }),
    chinaRow(),
    chinaRow({ sku: "CN-874836" }),
    chinaRow({ aliexpress_item_id: "1005009999999999", sku: "CN-99999999", title: "Câmera de segurança wi-fi", price_brl: "150", pix_price_brl: "142.5", custo_total_operacao_brl: "45.20", delivery_days: "12-22 dias úteis" }),
    chinaRow({ aliexpress_item_id: "1005008888888888", sku: "CN-88888888", title: "Suporte de celular", price_brl: "300", custo_total_operacao_brl: "20.00" }),
    chinaRow({ aliexpress_item_id: "1005007777777777", sku: "CN-77777777", title: "Sem custo", custo_total_operacao_brl: "" }),
    chinaRow({ aliexpress_item_id: "", sku: "" }),
  ];
  const { products, stats } = buildCatalog({ baseItems: [base], chinaItems: rows.map(fromChina) });
  assert.equal(products.length, 4);
  assert.deepEqual(products.map((p) => p.origin_badge), ["BR", "CN", "CN", "CN"]);
  assert.deepEqual(stats.rejectedDropped, { listed: 0, base: 0, cn: 0, china: 0 });
  assert.equal(stats.china.total, 7);
  assert.equal(stats.china.imported, 3);
  assert.equal(stats.china.duplicated, 2);
  assert.equal(stats.china.floor, 3);
  assert.deepEqual(stats.china.bands, { 0: 3 });
  assert.equal(stats.china.highCost, 0);
  assert.equal(stats.china.repriced, 3);
  assert.deepEqual(stats.china.rejected, { "sem id, título, custo ou imagem": 2 });
  assert.deepEqual(stats.china.listed, [76.76, 150, 300]);
  assert.deepEqual(stats.china.current, [79.9, 79.9, 79.9]);
  const [lantern, camera, holder] = products.slice(1);
  assert.equal(lantern.sku, "CN-1005006860874836");
  assert.equal(lantern.price_brl, 79.9);
  assert.equal(lantern.pix_price_brl, pixPrice(79.9));
  assert.equal(lantern.delivery_days, "10-16 dias úteis");
  assert.equal(lantern.active, 1);
  assert.equal(lantern.merchant_eligible, 1);
  assert.equal(lantern.detailsSource, "genérica");
  assert.match(lantern.description, /^Lanterna LED recarregável, à prova d'água\. Importação direta/);
  assert.deepEqual(lantern.details.images, IMAGES);
  assert.equal(lantern.images.length, 6);
  assert.equal(JSON.parse(lantern.images_json).length, 6);
  assert.equal(lantern.details.brand, undefined);
  assert.equal(lantern.brand, "", "marca genérica do fornecedor não é publicada como marca");
  assert.equal(lantern.details.model, "AE-874836");
  assert.equal(lantern.cost_brl, 30.5);
  assert.equal(lantern.total_landed_cost_brl, 30.5);
  assert.equal(lantern.import_tax_brl, 10.15);
  assert.equal(lantern.variant_sku, "12000062186326830");
  assert.equal(lantern.product_rating, 4.9);
  assert.equal(lantern.orders_count, 1200);
  assert.equal(lantern.free_shipping_verified, 1);
  assert.equal(lantern.multiplier, 2.62);
  assert.equal(camera.price_brl, 79.9);
  assert.equal(camera.pix_price_brl, pixPrice(79.9));
  assert.equal(camera.delivery_days, "12-22 dias úteis");
  assert.equal(camera.sku, "CN-1005009999999999");
  assert.equal(holder.price_brl, 79.9);
  assert.equal(holder.pix_price_brl, pixPrice(79.9));
  assert.equal(holder.multiplier, 4);
  assert.equal(products[0].delivery_days, "4 a 8 dias úteis");
  assert.equal(products[0].images.length, 2);
});

test("import: SKU reprovado sai depois da deduplicação, sem ressuscitar o equivalente de outra fonte nem voltar pelo lote da China", () => {
  const title = "Cortador de Unha Grande com Lixa";
  const base = [mainItem("AE-0002-1001", "1001", title, 10), mainItem("AE-0009-1002", "1002", title, 12), storeItem("1001", title)];
  const full = buildCatalog({ baseItems: base });
  assert.deepEqual(full.products.map((p) => p.sku), ["AE-0002-1001"]);
  const clean = buildCatalog({ baseItems: base, rejectedSkus: ["AE-0002-1001"] });
  assert.deepEqual(clean.products, []);
  assert.deepEqual(clean.stats.rejectedDropped, { listed: 1, base: 1, cn: 0, china: 0 });
  const back = buildCatalog({ baseItems: base, rejectedSkus: ["AE-0002-1001"], chinaItems: [fromChina(chinaRow({ aliexpress_item_id: "1001", sku: "CN-1" }))] });
  assert.deepEqual(back.products, []);
  assert.equal(back.stats.china.duplicated, 1);
  const other = buildCatalog({ baseItems: base, rejectedSkus: ["AE-0009-1002", "AE-1001"] });
  assert.deepEqual(other.products.map((p) => p.sku), ["AE-0002-1001"]);
  assert.deepEqual(other.stats.rejectedDropped, { listed: 2, base: 0, cn: 0, china: 0 });
});

test("departamentos: os 12 atuais continuam iguais e os 6 novos entram na terceira linha, cada categoria da China no seu lugar", () => {
  assert.equal(DEPARTMENTS.length, 18);
  assert.deepEqual(DEPARTMENTS.slice(0, 12).map((d) => [d.id, d.name]), [
    ["iluminacao", "Iluminação"],
    ["importados", "Importados"],
    ["ferramentas", "Ferramentas & Utilidades"],
    ["tecnologia", "Tecnologia & Áudio"],
    ["beleza", "Beleza & Cuidados"],
    ["moda", "Moda & Acessórios"],
    ["esporte", "Esporte & Lazer"],
    ["pets", "Pets"],
    ["automotivo", "Automotivo"],
    ["bebes-brinquedos", "Bebês & Brinquedos"],
    ["papelaria", "Papelaria & Arte"],
    ["casa-cozinha", "Casa & Cozinha"],
  ]);
  assert.deepEqual(DEPARTMENTS.filter((d) => d.added).map((d) => d.name), ADDED);
  assert.equal(DEPARTMENTS.filter((d) => d.added).length, 6);
  const expected = {
    "LED & Luminárias": "iluminacao",
    "Gadgets & Acessórios": "importados",
    "Ferramentas de Precisão": "ferramentas",
    "Áudio & Carregamento": "tecnologia",
    "Cuidados Pessoais": "beleza",
    "Óculos & Carteiras": "moda",
    "Fitness & Ciclismo": "esporte",
    "Higiene & Alimentação Pet": "pets",
    "Acessórios Automotivos": "automotivo",
    "Educativos & Maternidade": "bebes-brinquedos",
    "Desenho & Organização": "papelaria",
    "Utilidades Domésticas": "casa-cozinha",
    "Relógios & Smartwatches": "relogios",
    "Periféricos Gamer": "games",
    "Automação Tuya & Zigbee": "casa-inteligente",
    "Barista & Café Especial": "cozinha-gourmet",
    "Mochilas & Bagagem": "viagem",
    "Camping & Jardim": "jardim-camping",
  };
  for (const [name, id] of Object.entries(expected)) assert.equal(departmentOf(name).id, id, name);
  assert.deepEqual(Object.keys(expected).sort(), Object.keys(CHINA_IDS).sort());
  assert.equal(departmentOf("Joias e Relógios > Relógios e Acessórios > Relógios").id, "moda");
  assert.equal(departmentOf("Games > Consoles").id, "tecnologia");
  assert.equal(departmentOf("Eletrodomésticos > Cafeteiras").id, "casa-cozinha");
  assert.equal(departmentOf("Esportes e Fitness > Camping, Caça e Pesca").id, "esporte");
  assert.equal(departmentOf("Casa, Móveis e Decoração > Iluminação Residencial").id, "iluminacao");
  assert.equal(departmentOf("Categoria desconhecida").id, "importados");
  const built = buildDepartments([
    { name: "LED & Luminárias", count: 900 },
    { name: "Periféricos Gamer", count: 950 },
    { name: "Informática", count: 300 },
    { name: "Pet Shop > Cães", count: 50 },
    { name: "Casa, Móveis e Decoração > Cozinha", count: 400 },
    { name: "Utilidades Domésticas", count: 181 },
    { name: "Camping & Jardim", count: 10 },
  ]);
  assert.deepEqual(built.map((d) => d.id), ["iluminacao", "casa-cozinha", "tecnologia", "pets", "games", "jardim-camping"]);
  assert.deepEqual(built.map((d) => d.count), [900, 581, 300, 50, 950, 10]);
  assert.deepEqual(built[1].categories.map((c) => c.name), ["Casa, Móveis e Decoração > Cozinha", "Utilidades Domésticas"]);
  assert.equal(departmentById("relogios").name, "Relógios & Smartwatches");
  assert.equal(departmentParam("viagem"), "viagem");
  assert.equal(departmentParam("moda-e-praia"), "");
});

test("catálogo publicado: 1.483 BR sem nenhum reprovado e o lote da China inteiro no formato novo", () => {
  const br = catalog.filter((p) => p.origin_badge === "BR");
  const cn = catalog.filter((p) => p.origin_badge === "CN");
  assert.equal(br.length, 1483);
  assert.equal(cn.length, 3276);
  assert.equal(new Set(catalog.map((p) => p.sku)).size, catalog.length);
  for (const sku of ["AE-0002-1005010125051191", "AE-0005-1005011945969630", "AE-0008-1005011982559842"]) assert.equal(catalog.some((p) => p.sku === sku), false, sku);
  assert.ok(br.every((p) => /^AE-\d+-\d+$/.test(p.sku) && p.delivery_days === "4 a 8 dias úteis" && p.image_count <= 4));
  assert.ok(cn.every((p) => /^CN-\d{10,16}$/.test(p.sku)));
  assert.deepEqual([...new Set(cn.map((p) => p.category))].sort(), Object.keys(CHINA_IDS).sort());
  assert.deepEqual([...new Set(cn.map((p) => p.delivery_days))].sort(), ["10-16 dias úteis", "12-22 dias úteis"]);
  assert.ok(cn.every((p) => p.image_count >= 1 && p.image_count <= 6 && p.price_brl >= 79.9 && Math.abs(p.pix_price_brl - pixPrice(p.price_brl)) < 0.005 && p.active === 1));
  assert.ok(cn.every((p) => Math.round(p.price_brl * 100) % 100 === 90), "preço da China não termina em ,90");

  const chinaFile = "/home/netuno/mellimax_china_3284.csv";
  if (fs.existsSync(chinaFile)) {
    const costs = new Map(
      readChinaCsv(fs.readFileSync(chinaFile, "utf8")).map((row) => [
        `CN-${row.aliexpress_item_id}`,
        { unit_cost_brl: Number(row.preco_custo_aliexpress_brl), shipping_cost_brl: Number(row.custo_frete_vendedor_brl), import_tax_brl: Number(row.imposto_estimado_brl), total_landed_cost_brl: Number(row.custo_total_operacao_brl) },
      ]),
    );
    const off = cn.filter((p) => p.price_brl !== chinaPrice(costs.get(p.sku)));
    assert.deepEqual(off.map((p) => p.sku), [], "preço da China fora da tabela progressiva da fatia 18");
    const prices = cn.map((p) => p.price_brl).sort((a, b) => a - b);
    assert.deepEqual(prices, cn.map((p) => chinaPrice(costs.get(p.sku))).sort((a, b) => a - b));
    assert.equal(prices[0], 79.9);
    assert.equal(prices[prices.length - 1], 617.9);
    assert.equal(cn.filter((p) => p.price_brl === 79.9).length, 824);
    const high = cn.filter((p) => costs.get(p.sku).total_landed_cost_brl > 250);
    assert.equal(high.length, 370);
    assert.ok(cn.every((p) => p.price_brl === 79.9 || p.price_brl <= Math.floor(costs.get(p.sku).total_landed_cost_brl * 3) + 0.9 + 1e-9), "nenhum item acima do piso sai mais caro que 3x sobre o custo fechado");
    const minimum = (p) => {
      const { unit_cost_brl: unit, import_tax_brl: tax, shipping_cost_brl: shipping } = costs.get(p.sku);
      return Math.max(7990, Math.floor((Math.round(unit * 100) * 18 + (Math.round(tax * 100) + Math.round(shipping * 100)) * 10) / 1000) * 100 + 90) / 100;
    };
    assert.ok(cn.every((p) => p.price_brl >= minimum(p)), "nenhum item sai abaixo de 1,8x o produto mais frete e imposto em 1x");
  }
  assert.equal(cn.filter((p) => p.images.length > 1).length, 0);
  assert.equal(/cost|margem|lucro|multiplic|roi|fornecedor|supplier/i.test(Object.keys(cn[0]).join(",")), false);
  const shardText = fs.readdirSync(new URL("../../public/data/details", import.meta.url)).map((file) => read(`public/data/details/${file}`)).join("");
  assert.equal(/"(cost_brl|margem_liquida_pct|roi_sobre_custo_pct|multiplicador_venda|preco_custo_aliexpress_brl|fornecedor_avaliacao)"/.test(shardText), false);
  const departments = buildDepartments(categories);
  assert.equal(departments.length, 18);
  assert.deepEqual(departments.slice(12).map((d) => d.name), ADDED);
  assert.ok(departments.every((d) => d.count >= 100), departments.map((d) => `${d.id}=${d.count}`).join(" "));
  assert.equal(departments.reduce((total, d) => total + d.count, 0), catalog.length);
  assert.equal(departments.find((d) => d.id === "relogios").count, 196);
  assert.equal(departments.find((d) => d.id === "casa-cozinha").count, 624);
});

test("prazo: cada produto mostra o próprio prazo e o Selo Vermelho de 10 a 16 dias aparece no lugar do padrão", () => {
  assert.deepEqual(deliveryRange("10-16 dias úteis"), [10, 16]);
  assert.deepEqual(deliveryRange("12 a 22 dias úteis"), [12, 22]);
  assert.equal(deliveryRange("prazo de entrega"), null);
  assert.equal(deliveryRange("22 a 12 dias"), null);
  assert.equal(deliveryRange(undefined), null);
  const fast = originFor({ origin_badge: "CN", delivery_days: "10-16 dias úteis" });
  assert.equal(fast.days, "10 a 16 dias úteis");
  assert.equal(fast.short, "Importação • Entrega em 10 a 16 dias úteis");
  assert.equal(fast.full, "Importação • Entrega em 10 a 16 dias úteis • Tributos inclusos • Frete Grátis");
  assert.deepEqual(fast.daysRange, [10, 16]);
  assert.equal(fast.className, "bg-selo-vermelho");
  assert.equal(originFor({ origin_badge: "CN", delivery_days: "12 a 22 dias úteis" }), originFor({ origin_badge: "CN" }));
  assert.equal(originFor({ origin_badge: "BR", delivery_days: "4 a 8 dias úteis" }), originOf("BR"));
  assert.equal(originFor({ origin_badge: "BR", delivery_days: "" }), originOf("BR"));
  assert.equal(originFor({ origin_badge: "BR", delivery_days: "10-16 dias úteis" }).days, "10 a 16 dias úteis");
  const china = catalog.filter((p) => p.origin_badge === "CN");
  assert.equal(china.filter((p) => originFor(p).days === "10 a 16 dias úteis").length, 2375);
  assert.equal(china.filter((p) => originFor(p).days === "12 a 22 dias úteis").length, 901);
  assert.ok(catalog.filter((p) => p.origin_badge === "BR").every((p) => originFor(p).days === "4 a 8 dias úteis"));
});

test("feed: cada categoria da China usa a categoria do Google preservada do lote, sem depender do título", () => {
  assert.equal(SOURCED_CATEGORIES.size, 18);
  for (const [name, id] of Object.entries(CHINA_IDS)) {
    assert.equal(SOURCED_CATEGORIES.get(name), id, name);
    assert.equal(googleProductCategory(name, "smartwatch fone de ouvido caes"), id, name);
    assert.ok(GOOGLE_CATEGORY_IDS.includes(id), String(id));
    assert.ok(taxonomy[id], `id ${id} fora da taxonomia`);
  }
  assert.equal(googleProductCategory("Periféricos Gamer", "smartwatch"), 279);
  assert.equal(googleProductCategory("Relógios & Smartwatches", "smartwatch"), 201);
  assert.equal(taxonomy[279], "Eletrônicos > Acessórios para eletrônicos > Acessórios para computadores");
  const feed = read("public/merchant-feed.xml");
  const items = feed.split("<item>").slice(1);
  assert.equal(items.length, catalog.length);
  for (const item of items) assert.equal((item.match(/<g:google_product_category>/g) ?? []).length, 1);
  const china = items.filter((item) => item.includes("<g:id>CN-"));
  assert.equal(china.length, catalog.filter((p) => p.origin_badge === "CN").length);
  assert.ok(china.every((item) => /<g:google_product_category>\d+<\/g:google_product_category>/.test(item) && /<g:shipping_label>Importado<\/g:shipping_label>/.test(item) && /<g:price>0.00 BRL<\/g:price>/.test(item)));
});
