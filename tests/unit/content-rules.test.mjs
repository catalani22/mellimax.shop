import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cutStuffing, dedupeTitles, detailsText, factsHash, fallbackDescription, isGenericBrand, isGenericModel, isValidGtin, normalizeTitle, realBrand, textIssues, titleIssues, validateContent } from "../../src/lib/contentRules.js";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const catalog = JSON.parse(read("public/data/catalog.json"));
const details = Object.assign({}, ...fs.readdirSync(new URL("../../public/data/details", import.meta.url)).map((file) => JSON.parse(read(`public/data/details/${file}`))));

test("título: corrige tradução quebrada, empréstimo do inglês, promoção, repetição e caixa alta", () => {
  assert.equal(normalizeTitle("Poedagar relógio de pulso masculino à prova dwaterproof água"), "Poedagar relógio de pulso masculino à prova d'água");
  assert.equal(normalizeTitle("Pochete Corrida Celular à prova d water proof"), "Pochete Corrida Celular à prova d'água");
  assert.equal(normalizeTitle("Capa Waterproof para Celular"), "Capa à prova d'água para Celular");
  assert.equal(normalizeTitle("Relógio Women Men Esportivo"), "Relógio Feminino Masculino Esportivo");
  assert.equal(normalizeTitle("Fone de Ouvido Bluetooth P47 Wireless 5.0 Headphone"), "Fone de Ouvido Bluetooth P47 Sem Fio 5.0 Headphone");
  assert.equal(normalizeTitle("Suporte de Celular Frete Grátis para Todo Brasil"), "Suporte de Celular");
  assert.equal(normalizeTitle("Luminária LED Promoção 50% OFF", {}), "Luminária LED");
  assert.equal(normalizeTitle("Teclado Mecânico AJAZZ NK61 hot-swappable para jogos"), "Teclado Mecânico AJAZZ NK61 hot-swappable para jogos");
  assert.deepEqual(titleIssues("Teclado Mecânico AJAZZ NK61 hot-swappable para jogos"), []);
  assert.equal(normalizeTitle("Cabo USB, Tipo C, 100W, Frete Grátis, - |"), "Cabo USB, Tipo C, 100W");
  assert.equal(normalizeTitle("LIGA DE QUALIDADE PARA CELULAR"), "LIGA DE QUALIDADE PARA CELULAR");
  assert.deepEqual(titleIssues("LIGA DE QUALIDADE PARA CELULAR"), ["caixa_alta"]);
});

test("título: corta repetição a partir da terceira ocorrência e respeita o limite de 150 caracteres", () => {
  assert.equal(cutStuffing("Toocki cabo usb para tipo c, para huawei xiaomi, cabo de dados usb, cabo rápido 100w"), "Toocki cabo usb para tipo c, para huawei xiaomi, cabo de dados usb");
  assert.equal(titleIssues("Toocki cabo usb para tipo c, para huawei xiaomi, cabo de dados usb, cabo rápido 100w").includes("stuffing"), true);
  assert.equal(cutStuffing("Luminária LED com controle remoto, luminária de mesa, luminária de cabeceira"), "Luminária LED com controle remoto, luminária de mesa");
  assert.equal(cutStuffing("cabo cabo cabo"), "cabo cabo cabo", "título curto não é cortado");
  const long = `${"Suporte de Celular para Carro com Ventosa ".repeat(5).trim()}`;
  assert.ok(normalizeTitle(long).length <= 150);
  assert.ok(!/[\s,;:\-|]$/.test(normalizeTitle(long)));
  for (const title of ["", "   ", "abc"]) assert.equal(titleIssues(title).length > 0, true, JSON.stringify(title));
});

test("título: marca real entra na frente quando ainda não está no título e nunca passa de 150 caracteres", () => {
  assert.equal(normalizeTitle("Relógio Masculino Esportivo", { brand: "Lige" }), "Lige Relógio Masculino Esportivo");
  assert.equal(normalizeTitle("Relógio Lige Masculino", { brand: "Lige" }), "Relógio Lige Masculino");
  assert.equal(normalizeTitle("Relógio Masculino", { brand: "OEM China" }), "Relógio Masculino");
  assert.equal(normalizeTitle("Relógio Masculino", { brand: "Genérica" }), "Relógio Masculino");
  assert.equal(realBrand(" OEM China "), "");
  assert.equal(realBrand("Qcy"), "Qcy");
  assert.equal(isGenericBrand("Genérica"), true);
  assert.equal(isGenericBrand("Xiaomi"), false);
  assert.equal(isGenericModel("Padrão"), true);
  assert.equal(isGenericModel("M8 Pro"), false);
});

test("títulos repetidos ganham um sufixo real e saem de 150 caracteres", () => {
  const products = [
    { sku: "A", itemId: "1", title: "Fone de Ouvido Bluetooth", model: "", attributes: { Cor: ["Preto", "Branco"] } },
    { sku: "B", itemId: "2", title: "Fone de Ouvido Bluetooth", model: "P47", attributes: { Cor: ["Preto", "Branco"] } },
    { sku: "C", itemId: "3", title: "Fone de Ouvido Bluetooth", model: "", attributes: { Cor: ["Preto", "Branco"] } },
    { sku: "D", itemId: "4", title: "Fone de Ouvido Bluetooth", model: "", attributes: {} },
    { sku: "E", itemId: "5", title: "Caneca de Porcelana", model: "", attributes: {} },
  ];
  assert.equal(dedupeTitles(products), 3);
  assert.deepEqual(
    products.map((product) => product.title),
    ["Fone de Ouvido Bluetooth", "Fone de Ouvido Bluetooth (P47)", "Fone de Ouvido Bluetooth (Cor: Preto)", "Fone de Ouvido Bluetooth (Opção 4)", "Caneca de Porcelana"],
  );
  assert.equal(dedupeTitles(products), 0, "rodar de novo não renomeia nada");
  const [first, ...rest] = products;
  assert.equal(new Set([first, ...rest].map((product) => product.title)).size, products.length);
  const long = normalizeTitle("Fone de Ouvido Bluetooth com Microfone, Cancelamento de Ruído, Dobrável, Estojo Rígido, Cabo USB C, Controle de Toque, Bateria de Longa Duração, para Celular, Notebook e Videogame");
  assert.ok(long.length <= 150 && long.length >= 100, String(long.length));
  const repeated = [
    { sku: "F", itemId: "9", title: long, model: "", attributes: {} },
    { sku: "G", itemId: "10", title: long, model: "", attributes: {} },
  ];
  assert.equal(dedupeTitles(repeated), 1);
  assert.ok(repeated.every((product) => product.title.length <= 150));
  assert.notEqual(repeated[0].title, repeated[1].title);
});

test("GTIN: valida tamanho e dígito verificador", () => {
  for (const value of ["7891234567895", "012345678905", "96385074", "036000291452", "12345678901231"]) assert.equal(isValidGtin(value), true, value);
  for (const value of ["", "123", "7891234567890", "78912345678", "SEM GTIN", "17055160", null]) assert.equal(isValidGtin(value), false, String(value));
});

test("validação de conteúdo: só publica o que está inteiramente apoiado nos fatos", () => {
  const facts = { rawTitle: "Luminária LED com sensor de movimento, 20 cm", brand: "Xiaomi", model: "", category: "Iluminação", sourceDescription: "Luminária recarregável por USB.", attributes: { Cor: ["Branco", "Preto"] }, dimensions: { length_cm: 20, width_cm: 3, height_cm: 2, weight_kg: 0.2 }, origin: "CN" };
  const good = { title: "Xiaomi Luminária LED com sensor de movimento, 20 cm", paragraphs: ["Luminária de LED com sensor de movimento, recarregável por USB, nas cores branco e preto.", "Medidas aproximadas de 20 cm de comprimento e peso de 0,2 kg."], bullets: ["Cores: Branco, Preto", "Marca: Xiaomi"] };
  assert.deepEqual(validateContent(good, facts), { ok: true, reasons: [] });
  assert.equal(validateContent({ ...good, title: `${good.title} 5000 lumens` }, facts).ok, false, "número que não está nos fatos");
  assert.equal(validateContent({ ...good, title: "Luminária LED Frete Grátis 20 cm" }, facts).ok, false, "promoção no título");
  assert.equal(validateContent({ ...good, paragraphs: ["Compatível com iPhone 15 e Samsung Galaxy.", "Medidas de 20 cm."] }, facts).ok, false, "compatibilidade inventada");
  assert.equal(validateContent({ ...good, paragraphs: ["Apenas R$ 49,90 com frete grátis, promoção imperdível.", "Medidas de 20 cm."] }, facts).ok, false, "preço e promoção");
  assert.equal(validateContent({ ...good, paragraphs: ["Modelo XY-900 com bateria de longa duração.", "Medidas de 20 cm."] }, facts).ok, false, "modelo inventado");
  assert.equal(validateContent({ ...good, paragraphs: ["Trata insônia e melhora a visão.", "Medidas de 20 cm."] }, facts).ok, false, "promessa de saúde");
  assert.equal(validateContent({ ...good, paragraphs: ["Curto."] }, facts).ok, false, "descrição curta demais");
  assert.equal(validateContent({ ...good, bullets: ["x".repeat(120)] }, facts).ok, false, "bullet longo");
  assert.equal(validateContent({ ...good, title: "Cadeira gamer reclinável 20 cm" }, facts).ok, false, "título de outro produto");
  assert.deepEqual(validateContent({ ...good, paragraphs: [...good.paragraphs, "Entrega em 12 a 22 dias úteis."] }, facts).reasons, ["promessa de prazo de entrega"], "a descrição não promete prazo de entrega");
  assert.equal(validateContent({ ...good, paragraphs: [...good.paragraphs, "Compatível com o mercado envios."] }, facts).ok, false);
  assert.ok(textIssues("Prazo de entrega: 5 dias corridos", facts).includes("promessa de prazo de entrega"));
  assert.deepEqual(textIssues("Garantia de 30 dias contra defeitos.", facts), []);
});

test("descrição determinística usa só opções, medidas e marca reais", () => {
  const details = fallbackDescription({ rawTitle: "Luminária LED.", brand: "OEM China", model: "Padrão", attributes: { Cor: ["Branco", "Preto"], Tamanho: ["20 cm"] }, dimensions: { length_cm: 20, width_cm: 3.5, height_cm: 0, weight_kg: 0.25 } });
  assert.deepEqual(details.intro, ["Luminária LED."]);
  assert.deepEqual(details.sections[0].items, ["Cor: Branco, Preto.", "Tamanho: 20 cm.", "Medidas aproximadas: 20 cm de comprimento × 3,5 cm de largura; peso aproximado de 0,25 kg."]);
  assert.deepEqual(fallbackDescription({ rawTitle: "Caneca", brand: "", model: "", attributes: {} }).sections, []);
  assert.equal(detailsText({ intro: ["A.", "B."], sections: [{ heading: "H", items: ["1.", "2."] }] }), "A.\n\nB.\n\nH\n\n1.\n\n2.");
  assert.doesNotMatch(detailsText(details), /custo|pre[çc]o|fornecedor/i);
});

test("hash dos fatos é estável e muda quando algum fato muda", () => {
  const facts = { rawTitle: "Fone Bluetooth", brand: "", model: "", category: "Áudio", sourceDescription: "", attributes: { Cor: ["Preto"] }, dimensions: null };
  const first = factsHash(facts);
  assert.match(first, /^[0-9a-f]{8}$/);
  assert.equal(factsHash({ ...facts }), first);
  assert.notEqual(factsHash({ ...facts, rawTitle: "Fone Bluetooth 5.0" }), first);
  assert.notEqual(factsHash({ ...facts, attributes: { Cor: ["Preto", "Branco"] } }), first);
});

test("catálogo real: todo título publicado está limpo, sem repetição, com o slug derivado do título original", () => {
  const dirty = catalog.filter((product) => titleIssues(product.title).length);
  assert.deepEqual(
    dirty.map((product) => `${product.sku}: ${titleIssues(product.title).join(",")}`).slice(0, 10),
    [],
  );
  const groups = new Map();
  for (const product of catalog) groups.set(normalizeTitle(product.title).toLowerCase(), (groups.get(normalizeTitle(product.title).toLowerCase()) ?? 0) + 1);
  assert.equal([...groups.values()].filter((count) => count > 1).length, 0, "títulos repetidos");
  assert.ok(catalog.every((product) => product.title.length >= 15 && product.title.length <= 150));
  const overrides = fs.existsSync(new URL("../../db/content_overrides.json", import.meta.url)) ? JSON.parse(read("db/content_overrides.json")).itens ?? {} : {};
  for (const product of catalog.slice(0, 400)) {
    if (overrides[product.sku]) continue;
    const entry = details[product.slug] ?? {};
    assert.equal(product.title, normalizeTitle(product.title, { brand: entry.brand ?? "", model: entry.model ?? "" }), product.sku);
  }
});

test("URLs estáveis: o conjunto de slugs publicados é exatamente o da fatia 16, mesmo com todos os títulos reescritos", () => {
  const published = read("tests/fixtures/slugs-publicados.txt").split("\n").filter(Boolean);
  assert.equal(published.length, 4759);
  assert.deepEqual(catalog.map((product) => product.slug).sort(), published.sort());
});
