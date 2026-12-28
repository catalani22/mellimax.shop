import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { auditFeed } from "../../scripts/audit_feed.mjs";
import { buildFeed, loadFeedExclusions } from "../../scripts/generate_seo.mjs";
import { apparelAttributes, isApparelCategory } from "../../src/lib/feedAttributes.js";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const field = (block, tag) => [...block.matchAll(new RegExp(`<g:${tag}>([\\s\\S]*?)</g:${tag}>`, "g"))].map((match) => match[1]);
const item = (xml, id) => xml.match(/<item>[\s\S]*?<\/item>/g).find((entry) => entry.includes(`<g:id>${id}</g:id>`)) ?? "";

const product = (sku, slug, title, category, extra = {}) => ({ sku, slug, title, category, price_brl: 99.9, origin_badge: "BR", images: ["https://img.example/1.jpg"], ...extra });
const details = {
  "meia-futebol": { intro: ["Meia de futebol com palmilha antiderrapante."], sections: [{ heading: "Ficha do produto", items: ["Cor: Preto.", "Composição: poliamida."] }] },
};

test("atributos de vestuário: cor, gênero, faixa de idade e tamanho saem do título e da ficha, sem inventar", () => {
  assert.equal(isApparelCategory("Relógios & Smartwatches"), true);
  assert.equal(isApparelCategory("Calçados, Roupas e Bolsas > Acessórios de Moda"), true);
  assert.equal(isApparelCategory("Áudio & Carregamento"), false);
  assert.deepEqual(apparelAttributes({ title: "Caixa de Som Bluetooth", category: "Áudio & Carregamento" }), {});

  assert.deepEqual(apparelAttributes({ title: "Relógio de Pulso Feminino Formato Cobra", category: "Relógios & Smartwatches" }), { gender: "female", age_group: "adult", size: "one size" });
  assert.deepEqual(apparelAttributes({ title: "Meia Futebol Masculina Poliamida Corrida", category: "Calçados, Roupas e Bolsas > Acessórios de Moda" }), { gender: "male", age_group: "adult", size: "one size" });
  assert.deepEqual(apparelAttributes({ title: "Meias Listradas Amarelas", category: "Calçados, Roupas e Bolsas > Acessórios de Moda" }), { color: "Amarelo", gender: "unisex", age_group: "adult", size: "one size" });
  assert.deepEqual(apparelAttributes({ title: "Óculos de leitura ZENOTTIC retro anti-luz azul graus 0-400", category: "Óculos & Carteiras" }), { color: "Azul", gender: "unisex", age_group: "adult", size: "one size" });
  assert.equal(apparelAttributes({ title: "Camiseta Infantil Dinosaur Tamanho 6", category: "Calçados, Roupas e Bolsas > Camisetas" }).age_group, "kids");
  assert.equal(apparelAttributes({ title: "Camiseta Infantil Dinosaur Tamanho 6", category: "Calçados, Roupas e Bolsas > Camisetas" }).size, "6");
  assert.equal(apparelAttributes({ title: "Bermuda Masculina Tamanho G", category: "Calçados, Roupas e Bolsa" }).size, "G");
  assert.equal(apparelAttributes({ title: "Meias esportivas 38-43", category: "Acessórios de Moda" }).size, "38-43");
  assert.equal(apparelAttributes({ title: "Calção Esportivo Feminino Absorvente", category: "Acessórios de Moda" }).size, undefined);
  assert.equal(apparelAttributes({ title: "Saco de armazenamento 180L grande dobrável", category: "Acessórios de Moda" }).size, "180 L");
  assert.equal(apparelAttributes({ title: "Chapéu Tático com Ventilador Solar Resistente", category: "Acessórios de Moda", facts: ["Cor: Verde oliva."] }).color, "Verde oliva");
  assert.equal(apparelAttributes({ title: "Meias Esportivas Multicoloridas de Futebol", category: "Acessórios de Moda" }).color, "Multicolor");
  assert.equal(apparelAttributes({ title: "Bolsa para notebooks 15,6 polegadas", category: "Bolsas" }).color, undefined);
});

test("feed: a descrição vem da ficha do produto (não do título), com atributos de vestuário e exclusão explícita do Google", () => {
  const products = [
    product("SKU-MEIA", "meia-futebol", "Meia Futebol Masculina Poliamida Corrida", "Calçados, Roupas e Bolsas > Acessórios de Moda"),
    product("SKU-CAIXA", "caixa-de-som", "Caixa de Som Bluetooth Portátil com Display LED", "Áudio & Carregamento"),
    product("SKU-SEM-FICHA", "luminaria-led", "Luminária LED de Mesa com Sensor", "Iluminação"),
    product("SKU-PROIBIDO", "acessorio-de-montagem", "Acessório de montagem", "Camping & Jardim"),
  ];
  const meia = { ...details["meia-futebol"], images: ["https://img.example/1.jpg", "https://img.example/2.jpg"] };
  const all = { "meia-futebol": meia, "caixa-de-som": { intro: ["Caixa com 10 W de potência."], sections: [], images: ["https://img.example/1.jpg"] } };
  const { feed, described, attributed, excluded } = buildFeed(products, all, { exclusions: { "SKU-PROIBIDO": "Armas e peças" } });
  assert.equal(described, 2);
  assert.equal(attributed, 1);
  assert.equal(excluded, 1);

  const meiaBlock = item(feed, "SKU-MEIA");
  assert.equal(field(meiaBlock, "description")[0], "Meia de futebol com palmilha antiderrapante. Ficha do produto Cor: Preto. Composição: poliamida.");
  assert.equal(field(meiaBlock, "gender")[0], "male");
  assert.equal(field(meiaBlock, "age_group")[0], "adult");
  assert.equal(field(meiaBlock, "size")[0], "one size");
  assert.equal(field(meiaBlock, "additional_image_link").length, 1);

  const caixa = item(feed, "SKU-CAIXA");
  assert.equal(field(caixa, "description")[0], "Caixa com 10 W de potência.");
  assert.equal(field(caixa, "gender").length, 0);
  assert.equal(field(caixa, "size").length, 0);

  assert.equal(field(item(feed, "SKU-SEM-FICHA"), "description")[0], "Luminária LED de Mesa com Sensor");
  assert.deepEqual(field(item(feed, "SKU-PROIBIDO"), "excluded_destination"), ["Shopping ads", "Display ads", "Free listings"]);
  assert.equal(field(item(feed, "SKU-MEIA"), "excluded_destination").length, 0);
  assert.equal(buildFeed(products, all).excluded, 0);
});

test("exclusões do Google: arquivo explícito por SKU, só com a lanterna com trilho de arma", () => {
  const exclusions = loadFeedExclusions();
  assert.deepEqual(Object.keys(exclusions), ["CN-1005009139860028"]);
  assert.match(exclusions["CN-1005009139860028"], /Armas e peças/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-exclusoes-"));
  assert.deepEqual(loadFeedExclusions(path.join(dir, "nao-existe.json")), {});
  fs.writeFileSync(path.join(dir, "x.json"), JSON.stringify({ "OK-SKU-1": "motivo", "AB": "curto demais", OUTRO: 12, "SKU SEM VALOR": "motivo" }));
  assert.deepEqual(loadFeedExclusions(path.join(dir, "x.json")), { "OK-SKU-1": "motivo" });
});

test("feed publicado: toda descrição é a ficha do produto, vestuário tem gênero e idade, e só 1 item está fora do Google", () => {
  const xml = read("public/merchant-feed.xml");
  const { report } = auditFeed(xml);
  assert.equal(report.description_equals_title, 0, "descrição igual ao título");
  assert.equal(report.description_short_under_120, 0);
  assert.ok(report.description_median_length >= 300, `mediana ${report.description_median_length}`);
  assert.equal(report.apparel_without_gender, 0);
  assert.equal(report.apparel_without_age_group, 0);
  assert.equal(report.excluded_from_google, 1);
  assert.equal(report.total, JSON.parse(read("public/data/catalog.json")).length);
  const proibido = item(xml, "CN-1005009139860028");
  assert.ok(proibido.includes("<g:excluded_destination>Free listings</g:excluded_destination>"));
});
