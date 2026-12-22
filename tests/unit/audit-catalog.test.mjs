import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ALTO, CODES, MEDIO, ROOT, auditCatalog, complianceAlerts, coverAlerts, descriptionOf, formatReport, loadSources, parseArgs, parseFeed, quantitiesIn, safeOutPath, variationAlerts, variationOf, variationQuantities } from "../../scripts/audit_catalog.mjs";

const SCRIPT = path.join(ROOT, "scripts", "audit_catalog.mjs");
const codesOf = (alerts) => alerts.map(([code]) => code);
const product = (extra) => ({ id: 1, sku: "SKU-1", slug: "produto-1", title: "Cortador de Unha com Lixa em Aço Inox", priceBrl: 79.9, price_brl: 79.9, origin_badge: "BR", images: ["https://img.example/a.jpg"], image_count: 1, active: 1, merchant_eligible: 1, ...extra });
const variation = (text) => `Texto do produto.\nVariação/Modelo: ${text}`;

test("catalog:audit: argumentos e caminho do JSON nunca dentro do repositório", () => {
  assert.deepEqual(parseArgs([]), { out: "", top: 15, help: false });
  assert.deepEqual(parseArgs(["--out=/tmp/catalog-audit.json", "--top=40"]), { out: "/tmp/catalog-audit.json", top: 40, help: false });
  assert.equal(parseArgs(["--ajuda"]).help, true);
  for (const bad of [["--x=1"], ["--top=0"], ["--top=abc"], ["--out="], ["--top"]]) assert.throws(() => parseArgs(bad), bad.join(" "));
  for (const file of ["public/auditoria.json", "dist/auditoria.json", path.join(ROOT, "public", "a.json"), path.join(ROOT, "dist", "a.json"), path.join(ROOT, "auditoria.json")]) {
    assert.throws(() => safeOutPath(file, ROOT), file);
  }
  assert.equal(safeOutPath("/tmp/catalog-audit.json", ROOT), "/tmp/catalog-audit.json");
});

test("catalog:audit: quantidade em peças, unidades e pares vira número de unidades", () => {
  assert.deepEqual(quantitiesIn("Kit com 24 peças"), [24]);
  assert.deepEqual(quantitiesIn("2pcs"), [2]);
  assert.deepEqual(quantitiesIn("30uni"), [30]);
  assert.deepEqual(quantitiesIn("1 Unidade."), [1]);
  assert.deepEqual(quantitiesIn("tamanho:5 pares"), [10]);
  assert.deepEqual(quantitiesIn("24 cm x 16 cm · 500ml"), []);
});

test("catalog:audit: lê a variação do fornecedor na descrição", () => {
  assert.deepEqual(variationOf("Variação/Modelo: Color:Preto Size:XXL Ships From:Brasil."), { color: "preto", size: "xxl", "ships from": "brasil" });
  for (const [text, expected] of [
    ["Color:2PCS Ships From:Brasil.", [2]],
    ["Tamanho:5 pares.", [10]],
    ["Cor:24 peças Envia de:Brasil.", [24]],
    ["Color:kit 24 cores.", [24]],
    ["Especificação:Kit 97.", [97]],
    ["Capacidade:500ml Tamanho:34 cm x 23 cm.", []],
    ["Emitting Color:Branco Wattage:81-100W Ships From:Brasil.", []],
  ]) {
    assert.deepEqual(variationQuantities(variationOf(variation(text))), expected, text);
  }
  assert.deepEqual(variationQuantities(variationOf("Versão / Variação: Color:estojo para 46 teclas Número de peças:Outros.")), [46]);
  assert.equal(variationOf("Sem linha de variação."), null);
});

test("catalog:audit: kit com quantidade diferente da variação do fornecedor é alerta ALTO", () => {
  const kit = product({ title: "Kit com 20 Ganchos Adesivos Transparente Dupla Face" });
  const alerts = variationAlerts(kit, "Adquira Kit com 20 Ganchos Adesivos Transparente Dupla Face com excelente padrão.\nVariação/Modelo: Tamanho:5 pares.\n01x Kit com 20 Ganchos Adesivos Transparente Dupla Face.");
  assert.deepEqual(codesOf(alerts), ["KIT_QTD_DIVERGENTE"]);
  assert.equal(CODES.KIT_QTD_DIVERGENTE.severity, ALTO);
  assert.match(alerts[0][1], /título: 20 .*tamanho: 5 pares/);
  assert.deepEqual(variationAlerts(product({ title: "Kit 5 Forma de Silicone para Air Fryer" }), variation("Color:2PCS Ships From:Brasil.")), [["KIT_QTD_DIVERGENTE", "título: 5 · variação do fornecedor: color: 2pcs, ships from: brasil"]]);
  for (const [title, description] of [
    ["Kit de Ferramentas 46 Peças Chave Catraca", variation("Cor:Estojo para 46 teclas Número de peças:Outros.")],
    ["Kit 24 Caneta Gel Perfumadas com Glitter", variation("Color:kit 24 cores.")],
    ["Kit 2 Lanternas LED Camping", "Kit lanterna LED para camping 2 unidades super brilhante."],
  ]) assert.deepEqual(variationAlerts(product({ title }), description), [], title);
});

test("catalog:audit: kit cuja descrição não confirma a quantidade fica em MÉDIO", () => {
  const kit = product({ title: "Kit 4 Ferramentas 48V Martelete Furadeira" });
  const alerts = variationAlerts(kit, "Adquira Kit 4 Ferramentas 48V Martelete Furadeira com excelente padrão.\nFrete grátis com envio direto de armazém no Brasil.");
  assert.deepEqual(codesOf(alerts), ["KIT_SEM_ESPECIFICACAO"]);
  assert.equal(CODES.KIT_SEM_ESPECIFICACAO.severity, MEDIO);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "Kit Estabilizador Gimbal de 3 Eixos com Tripé" }), "")), ["KIT_SEM_ESPECIFICACAO"]);
  for (const [title, description] of [
    ["Kit 25 em 1 para Reparos Domésticos", "Conteúdo da embalagem: 25 peças."],
    ["Cortador de Unha Grande com Lixa em Aço Inox", "ITENS INCLUSOS: 1 Unidade."],
    ["Tapete de Silicone 42x30cm", variation("Cor:Múltiplo Tamanho:1 unidade.")],
  ]) assert.deepEqual(variationAlerts(product({ title }), description), [], title);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "Limpador Efervescente para Máquina 4 Unidades" }), "Embalagem com 8 unidades.")), ["KIT_CONFERIR"]);
});

test("catalog:audit: título com mais de uma quantidade, cor aleatória e vários tamanhos", () => {
  const ambiguous = variationAlerts(product({ title: "Kit de Costura e Linhas com 27 97 Peças" }), variation("Cor:Colorido Especificação:Kit 97."));
  assert.deepEqual(codesOf(ambiguous), ["KIT_QTD_AMBIGUA"]);
  assert.match(ambiguous[0][1], /a variação do fornecedor indica 97/);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "200 150 100 Pcs Protetores Adesivos" }), "")), ["KIT_QTD_AMBIGUA"]);
  assert.equal(CODES.KIT_QTD_AMBIGUA.severity, ALTO);
  assert.deepEqual(variationAlerts(product({ title: "Bateria de Lítio 3V Cr 1220 10 Unidades" }), ""), []);
  assert.deepEqual(variationAlerts(product({ title: "Chave de Fenda 1/2 Polegada com Cabo" }), ""), []);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "Kit 12/24/48 Peças para Lego" }), "")), ["QTD_MULTIPLA"]);
  assert.deepEqual(variationAlerts(product({ title: "Caneca com Alça e Borda Metálica Cor Aleatória" }), ""), [["COR_ALEATORIA", '"aleatoria"']]);
  assert.equal(CODES.COR_ALEATORIA.severity, ALTO);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "Boia Infantil Colete 3 Tamanhos Inflável" }), variation("Cor:Rosa Tamanho:P."))), ["MULTI_VARIACAO_FIXA"]);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "Boia Infantil Colete 3 Tamanhos Inflável" }), "")), ["MULTI_VARIACAO"]);
  assert.equal(CODES.MULTI_VARIACAO.severity, ALTO);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "Bola de Futebol sem Costura 6 Cores Disponíveis" }), "")), ["MULTI_CORES"]);
  assert.equal(CODES.MULTI_CORES.severity, MEDIO);
  assert.deepEqual(variationAlerts(product({ title: "Espelho Automotivo com Luz LED Ajuste de 3 Cores" }), ""), []);
  assert.deepEqual(variationAlerts(product({ title: "Bolsa de Canetas Marcadora com Ponta Dupla 24 Cores" }), variation("Cor:24 peças.")), []);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "Alicate 2/4/6 mm para Bicicleta" }), "")), ["FAIXA_MEDIDA"]);
});

test("catalog:audit: faixa de medida é MÉDIO e voltagem não conta", () => {
  const alerts = variationAlerts(product({ title: "Suporte de Parede para TV de 14 a 58 Polegadas" }), "");
  assert.deepEqual(codesOf(alerts), ["FAIXA_MEDIDA"]);
  assert.equal(CODES.FAIXA_MEDIDA.severity, MEDIO);
  for (const title of ["Extensão Elétrica com 3 Saídas USB 10A 100-220V", "Extensão Elétrica Bivolt 110/220V 10A"]) assert.deepEqual(variationAlerts(product({ title }), ""), [], title);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "Kit Halteres Ajustáveis 10 15 20 30kg Academia" }), "")), ["FAIXA_MEDIDA", "KIT_SEM_ESPECIFICACAO"]);
  assert.deepEqual(codesOf(variationAlerts(product({ title: "Ganchos Autocolantes Variados Fixação Forte" }), "")), ["ITENS_VARIADOS"]);
});

test("catalog:audit: conformidade com o Google Merchant Center no título e nas imagens", () => {
  assert.deepEqual(complianceAlerts(product()), []);
  assert.deepEqual(complianceAlerts(product({ title: "Fone de Ouvido Igual ao da Shopee" })), [["CONCORRENTE", 'cita "shopee"']]);
  for (const title of ["Cabo para Mercado Livre", "Capa de Celular Amazon", "Carregador AliExpress"]) assert.equal(complianceAlerts(product({ title }))[0][0], "CONCORRENTE", title);
  assert.equal(CODES.CONCORRENTE.severity, ALTO);
  for (const title of ["Cortador de Unha Frete Grátis", "Lâmpada LED Promoção", "Oferta de Suporte de Mesa", "Cabo USB com Desconto", "Ducha Higiênica 100% Completa"]) {
    assert.equal(complianceAlerts(product({ title }))[0][0], "PROMO", title);
    assert.equal(CODES.PROMO.severity, ALTO, title);
  }
  assert.deepEqual(complianceAlerts(product({ title: "Pacote Familiar Toalhas Banho Brancas 100% Algodão" })), []);
  assert.deepEqual(complianceAlerts(product({ title: "SUPORTE DE MESA AJUSTÁVEL PARA CELULAR E TABLET" })), [["TITULO_CAPS", "100% das letras em maiúsculas"]]);
  assert.deepEqual(complianceAlerts(product({ title: "Cabo USB" })), [["TITULO_CURTO", "8 caracteres"]]);
  assert.equal(CODES.TITULO_CURTO.severity, MEDIO);
  assert.equal(CODES.TITULO_LONGO.severity, MEDIO);
  assert.equal(CODES.TITULO_CAPS.severity, MEDIO);
  const long = `Fone de Ouvido ${"Bluetooth com Cancelamento de Ruído e Microfone Embutido ".repeat(3)}`;
  assert.deepEqual(complianceAlerts(product({ title: long })), [["TITULO_LONGO", `${[...long].length} caracteres`]]);
  assert.deepEqual(complianceAlerts(product({ images: [] })), [["SEM_IMAGEM", "sem nenhuma imagem no catálogo"]]);
  assert.equal(CODES.SEM_IMAGEM.severity, ALTO);
  assert.deepEqual(complianceAlerts(product({ title: "Garrafa Térmica 500ml" })), []);
});

test("catalog:audit: mesma capa em produtos diferentes", () => {
  const cheap = product({ id: 1, slug: "cadeado", sku: "A", title: "Cadeado Antifurto com Corrente", price_brl: 79.9 });
  const expensive = product({ id: 2, slug: "corrente", sku: "B", title: "Corrente Antifurto para Moto e Bicicleta", price_brl: 279.05 });
  const [cover] = coverAlerts(cheap, [expensive]);
  assert.equal(cover.code, "CAPA_DUPLICADA");
  assert.equal(CODES.CAPA_DUPLICADA.severity, ALTO);
  assert.ok(cover.score > CODES.CAPA_DUPLICADA.score, "mesma capa com preços muito diferentes sobe na lista");
  assert.match(cover.detail, /preços de R\$ 79,90 a R\$ 279,05/);
  const kit24 = product({ id: 3, slug: "kit-24", sku: "C", title: "Kit 24 Canetas Acrílicas para Desenho" });
  const kit48 = product({ id: 4, slug: "kit-48", sku: "D", title: "Kit 48 Canetas Acrílicas para Desenho", price_brl: 141.57 });
  assert.equal(coverAlerts(kit24, [kit48])[0].code, "CAPA_KIT_DIFERENTE");
  assert.equal(CODES.CAPA_KIT_DIFERENTE.severity, ALTO);
  const twin = product({ id: 5, slug: "kit-24-b", sku: "E", title: "Kit de 24 Canetas Acrílicas para Desenho e Pintura" });
  assert.equal(coverAlerts(kit24, [twin])[0].code, "ANUNCIO_DUPLICADO");
  assert.equal(CODES.ANUNCIO_DUPLICADO.severity, MEDIO);
  assert.deepEqual(coverAlerts(cheap, []), []);
});

test("catalog:audit: lê o merchant-feed.xml", () => {
  const feed = parseFeed(`<rss><channel><title>X</title><item><g:id>A&amp;B</g:id><g:title>Fone</g:title><g:price>79.90 BRL</g:price><g:google_product_category>543626</g:google_product_category></item><item><g:id>C</g:id><g:title>Sem preço</g:title></item></channel></rss>`);
  assert.equal(feed.length, 2);
  assert.deepEqual(feed[0], { id: "A&B", title: "Fone", description: "", link: "", image: "", price: 79.9, availability: "", category: "543626" });
  assert.equal(feed[1].price, 0);
  assert.equal(feed[1].category, "");
});

test("catalog:audit: saúde do feed aponta elegível fora do feed, item sem categoria, preço errado e órfão", () => {
  const image = (name) => [`https://img.example/${name}.jpg`];
  const catalog = [
    product({ id: 1, sku: "OK", slug: "ok", title: "Cortador de Unha com Lixa", images: image("ok") }),
    product({ id: 2, sku: "FORA", slug: "fora", title: "Lixadeira de Unha Elétrica", images: image("fora") }),
    product({ id: 3, sku: "SEM-CAT", slug: "sem-cat", title: "Fone de Ouvido Bluetooth", images: image("sem-cat") }),
    product({ id: 4, sku: "CARO", slug: "caro", title: "Carregador Portátil USB", price_brl: 89.9, images: image("caro") }),
    product({ id: 5, sku: "EXCLUIDO", slug: "excluido", title: "Película de Vidro para Celular", merchant_eligible: 0, images: image("excluido") }),
    product({ id: 6, sku: "INATIVO", slug: "inativo", title: "Suporte de Mesa para Notebook", active: 0, images: image("inativo") }),
  ];
  const item = (sku, price, category) => `<item><g:id>${sku}</g:id><g:title>T</g:title><g:link>https://mellimax.shop/produto/x</g:link><g:price>${price} BRL</g:price>${category ? `<g:google_product_category>${category}</g:google_product_category>` : ""}</item>`;
  const feedXml = `<rss><channel>${item("OK", 79.9, 123)}${item("SEM-CAT", 79.9, "")}${item("CARO", 99.9, 123)}${item("ORFAO", 79.9, 123)}${item("EXCLUIDO", 79.9, 123)}</channel></rss>`;
  const report = auditCatalog({ catalog, details: {}, feedXml, now: new Date("2026-12-09T12:00:00Z") });
  const feed = report.alerts.filter((alert) => alert.code.startsWith("FEED_"));
  assert.deepEqual(
    feed.map((alert) => `${alert.severity} ${alert.code} ${alert.sku}`).sort(),
    ["ALTO FEED_FORA FORA", "ALTO FEED_ORFAO ORFAO", "ALTO FEED_PRECO CARO", "ALTO FEED_SEM_CATEGORIA SEM-CAT", "MEDIO FEED_EXCLUIDO EXCLUIDO"],
  );
  assert.equal(report.sources.active, 5);
  assert.equal(report.sources.eligible, 5, "todo produto ativo com imagem entra no feed");
  assert.equal(report.summary.analyzed, 5);
  assert.equal(report.summary.alertsHigh, 4);
  assert.equal(report.summary.alertsMedium, 1);
  assert.equal(report.feed.items, 5);
  assert.equal(report.feed.withCategory, 4);
  assert.ok(report.alerts.slice(0, 4).every((alert) => alert.severity === ALTO), "ALTO vem antes de MÉDIO");
});

test("catalog:audit: alertas vêm ordenados por gravidade, nota e preço e todo código é conhecido", () => {
  const image = (name) => [`https://img.example/${name}.jpg`];
  const catalog = [
    product({ id: 1, slug: "a", sku: "A", title: "Kit com 20 Ganchos Adesivos", price_brl: 120, images: image("a") }),
    product({ id: 2, slug: "b", sku: "B", title: "Caneca Cor Aleatória", price_brl: 300, images: image("b") }),
    product({ id: 3, slug: "c", sku: "C", title: "Fone Frete Grátis", price_brl: 300, images: image("c") }),
  ];
  const details = { a: { intro: [variation("Tamanho:5 pares.")] }, b: {}, c: {} };
  assert.equal(typeof descriptionOf(details.a), "string");
  const report = auditCatalog({ catalog, details, feedXml: "", now: new Date("2026-12-09T12:00:00Z") });
  assert.deepEqual(
    report.alerts.filter((alert) => !alert.code.startsWith("FEED_")).map((alert) => `${alert.code}:${alert.priceBrl}`),
    ["KIT_QTD_DIVERGENTE:120", "COR_ALEATORIA:300", "PROMO:300"],
  );
  assert.deepEqual(report.summary.productsWithHigh, 3);
  for (const alert of report.alerts) assert.ok(CODES[alert.code], alert.code);
  const text = formatReport(report, { top: 2 });
  assert.match(text, /somente leitura/);
  assert.match(text, /TOP 2 ALTO/);
  assert.match(text, /KIT_QTD_DIVERGENTE · kit com quantidade diferente na variação do fornecedor: título: 20/);
  assert.equal(text.includes("slug-c"), false);
});

test("catalog:audit: no catálogo real o feed está completo e os alertas são os esperados", () => {
  const sources = loadSources();
  const report = auditCatalog({ ...sources, now: new Date("2026-12-09T12:00:00Z") });
  assert.equal(report.summary.analyzed, report.sources.active);
  assert.equal(report.feed.items, report.sources.eligible);
  assert.equal(report.feed.withCategory, report.feed.items);
  assert.deepEqual(
    report.alerts.filter((alert) => ["FEED_FORA", "FEED_ORFAO", "FEED_PRECO", "FEED_SEM_CATEGORIA"].includes(alert.code)),
    [],
  );
  assert.ok(report.summary.productsWithHigh > 50, String(report.summary.productsWithHigh));
  assert.ok(report.summary.productsWithHigh < 300, String(report.summary.productsWithHigh));
  assert.ok(CODES.KIT_QTD_DIVERGENTE, "o alerta de quantidade divergente do kit continua existindo no catálogo de alertas");
  assert.ok(report.summary.byCode.some((code) => code.code === "CAPA_DUPLICADA" && code.count >= 5));
  assert.ok(report.alerts.filter((alert) => alert.code === "CAPA_DUPLICADA").every((alert) => /capa também usada em/.test(alert.reason)));
  assert.equal(report.alerts.filter((alert) => alert.code === "KIT_SEM_ESPECIFICACAO").length, report.summary.byCode.find((code) => code.code === "KIT_SEM_ESPECIFICACAO").count);
});

test("catalog:audit: rodar o script grava o JSON fora do repositório e recusa public/ e dist/", () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-audit-")), "relatorio.json");
  const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", cwd: ROOT });
  const ok = run([`--out=${out}`, "--top=5"]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /RESUMO/);
  assert.match(ok.stdout, /TOP 5 ALTO/);
  assert.match(ok.stdout, /Relatório JSON gravado em/);
  const saved = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.ok(Array.isArray(saved.alerts) && saved.alerts.length > 100);
  assert.ok(saved.alerts.every((alert) => CODES[alert.code]));
  assert.equal(saved.summary.alertsHigh + saved.summary.alertsMedium, saved.alerts.length);
  for (const bad of ["public/audit.json", "dist/audit.json"]) {
    const refused = run([`--out=${bad}`]);
    assert.equal(refused.status, 1, bad);
    assert.match(refused.stderr, /fora do repositório/);
    assert.equal(fs.existsSync(path.join(ROOT, bad)), false, bad);
  }
  const unknown = run(["--planilha=1"]);
  assert.equal(unknown.status, 1);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
});
