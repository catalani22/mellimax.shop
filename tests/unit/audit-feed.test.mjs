import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { auditFeed, parseFeed, writeAudit } from "../../scripts/audit_feed.mjs";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

const item = (id, title, extra = "") =>
  `<item><g:id>${id}</g:id><g:title>${title}</g:title><g:brand>MeLLi Max Shop</g:brand><g:identifier_exists>no</g:identifier_exists><g:google_product_category>478</g:google_product_category><g:shipping><g:country>BR</g:country><g:service>Nacional 4 a 8 dias úteis</g:service><g:price>0.00 BRL</g:price></g:shipping><g:condition>new</g:condition><g:availability>in_stock</g:availability><g:image_link>https://x/i.jpg</g:image_link><g:link>https://mellimax.shop/produto/x</g:link>${extra}</item>`;

test("auditoria do feed: conta títulos com problema, marcas genéricas, falta de identificador e duplicatas", () => {
  const xml = `<rss xmlns:g="http://base.google.com/ns/1.0"><channel>${[
    item("OK", "Lixadeira de Unha Elétrica 5 em 1 Portátil"),
    item("PROMO", "Fone Bluetooth Frete Grátis 50% OFF"),
    item("QUEBRADO", "Capa Waterproof para Celular à prova dwaterproof água"),
    item("REPETIDO-A", "Suporte de Celular para Carro"),
    item("REPETIDO-B", "suporte de celular para carro"),
    item("MARCA", "Caneca de Porcelana", "").replace("<g:brand>MeLLi Max Shop</g:brand>", "<g:brand>Genérica</g:brand>"),
    item("GTIN", "Luminária LED de Mesa com Sensor", "<g:gtin>7891234567895</g:gtin>").replace("<g:identifier_exists>no</g:identifier_exists>", ""),
  ].join("")}</channel></rss>`;
  const parsed = parseFeed(xml);
  assert.equal(parsed.length, 7);
  assert.equal(parsed[0].shipping, "<g:shipping><g:country>BR</g:country><g:service>Nacional 4 a 8 dias úteis</g:service><g:price>0.00 BRL</g:price></g:shipping>");
  assert.equal(parsed[6].gtin, "7891234567895");
  const { report, lists } = auditFeed(xml);
  assert.equal(report.total, 7);
  assert.equal(report.title_fix, 2);
  assert.deepEqual(
    lists.titleFix.map((entry) => entry.id),
    ["PROMO", "QUEBRADO"],
  );
  assert.equal(report.duplicates, 1);
  assert.equal(report.duplicate_items, 2);
  assert.deepEqual(lists.brandFix, [{ id: "MARCA", brand: "Genérica" }]);
  assert.deepEqual(
    lists.gtinGap.map((entry) => entry.id),
    ["OK", "PROMO", "QUEBRADO", "REPETIDO-A", "REPETIDO-B", "MARCA"],
  );
  assert.deepEqual(report.missing_fields, {});

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-audit-feed-"));
  const saved = writeAudit(dir, xml);
  assert.deepEqual(saved, report);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["audit_report.json", "brand_fix_list.csv", "gtin_gap_list.csv", "title_fix_list.csv"]);
  const csv = fs.readFileSync(path.join(dir, "title_fix_list.csv"), "utf8");
  assert.equal(csv.split("\n")[0], "id,title,issues,link");
  assert.match(csv, /PROMO,Fone Bluetooth Frete Grátis 50% OFF,promocional,/);
  assert.match(csv, /QUEBRADO,Capa Waterproof para Celular à prova dwaterproof água,traducao_quebrada;pt_en,/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "audit_report.json"), "utf8")).gtin_gap, 6);
});

test("auditoria do feed publicado: todo produto ativo está no feed, títulos limpos, sem duplicata, sem marca genérica e sem campo faltando", () => {
  const catalog = JSON.parse(read("public/data/catalog.json"));
  const { report } = auditFeed(read("public/merchant-feed.xml"));
  assert.equal(report.total, catalog.length);
  assert.equal(report.title_fix <= 12, true, JSON.stringify(report));
  assert.equal(report.duplicates, 0);
  assert.equal(report.brand_fix, 0);
  assert.equal(report.gtin_gap, report.total, "sem GTIN nem MPN na fonte, todo item declara identifier_exists=no");
  assert.equal(report.without_identifier_flag, 0, "todo item declara identifier_exists=no");
  assert.deepEqual(report.missing_fields, {});
  const before = JSON.parse(read("audit_out/antes/audit_report.json"));
  assert.ok(before.title_fix > 700 && report.title_fix < before.title_fix / 10, `title_fix caiu de ${before.title_fix} para ${report.title_fix}`);
  assert.equal(report.total >= before.total, true, "o feed não encolue");
});
