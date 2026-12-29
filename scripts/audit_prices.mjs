// Compara os preços do catálogo de antes com os de depois da tabela progressiva e grava um resumo agregado.
// Uso: node scripts/audit_prices.mjs --before <catalog.json antigo> --costs <arquivo do CATALOG_PRICE_AUDIT> --out audit_out/prices_p1.json
import fs from "node:fs";
import path from "node:path";

const arg = (name, fallback = "") => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? path.resolve(process.argv[index + 1]) : fallback;
};
const beforeFile = arg("--before");
const costsFile = arg("--costs");
const outFile = arg("--out", path.resolve("audit_out/prices_p1.json"));
if (!beforeFile || !costsFile) {
  console.error("uso: audit_prices.mjs --before <catalog.json antigo> --costs <CATALOG_PRICE_AUDIT>");
  process.exit(2);
}
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const before = new Map(read(beforeFile).map((item) => [item.sku, item]));
const costs = read(costsFile);
const after = new Map(read(path.resolve("public/data/catalog.json")).map((item) => [item.sku, item]));
const BANDS = ["ate_250", "250_a_350", "acima_350"];
const spread = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return { min: sorted[0] ?? 0, mediana: sorted.length ? (sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) * 50) / 100) : 0, max: sorted[sorted.length - 1] ?? 0 };
};
const round2 = (value) => Math.round(value * 100 + 1e-9) / 100;
const summary = { BR: { total: 0, alterados: 0, subiram: 0, desceram: 0, faixas: {}, antes: [], depois: [] }, CN: { total: 0, alterados: 0, subiram: 0, desceram: 0, faixas: {}, antes: [], depois: [] } };
const changed = [];
for (const item of costs) {
  const old = before.get(item.sku);
  const current = after.get(item.sku);
  if (!old || !current) continue;
  const group = summary[item.origin];
  const delta = round2(current.price_brl - old.price_brl);
  group.total++;
  group.faixas[BANDS[item.band]] = (group.faixas[BANDS[item.band]] ?? 0) + 1;
  if (delta) {
    group.alterados++;
    if (delta > 0) group.subiram++;
    else group.desceram++;
    changed.push({ sku: item.sku, origin: item.origin, faixa: BANDS[item.band], antes: old.price_brl, depois: current.price_brl });
  }
  group.antes.push(old.price_brl);
  group.depois.push(current.price_brl);
}
for (const group of Object.values(summary)) {
  group.antes = spread(group.antes);
  group.depois = spread(group.depois);
}
const report = {
  gerado_em: new Date().toISOString().slice(0, 16),
  regra: { piso: 79.9, final: ",90", BR: { ate_250: "2,8x", "250_a_350": "2,0x", acima_350: "1,8x" }, CN: { ate_250: "3,0x sobre o produto + frete + imposto em 1x", "250_a_350": "2,0x + frete + imposto", acima_350: "1,8x + frete + imposto" } },
  resumo: summary,
  abaixo_do_piso: [...after.values()].filter((item) => item.price_brl < 79.9).length,
  terminando_em_90: [...after.values()].filter((item) => Math.round(item.price_brl * 100) % 100 === 90).length,
  exemplos: Object.fromEntries(
    ["AE-3220-1005005395112330", "AE-3222-1005012412678894"]
      .map((sku) => [sku, before.has(sku) && after.has(sku) ? { antes: before.get(sku).price_brl, depois: after.get(sku).price_brl, pix: after.get(sku).pix_price_brl } : null]),
  ),
  alterados: changed.sort((a, b) => a.origin.localeCompare(b.origin) || a.antes - b.antes),
};
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(report, null, 1) + "\n");
for (const [origin, group] of Object.entries(summary)) {
  console.log(`${origin}: ${group.total} itens | alterados=${group.alterados} (subiram ${group.subiram}, desceram ${group.desceram}) | faixas=${JSON.stringify(group.faixas)} | antes min/med/max ${group.antes.min}/${group.antes.mediana}/${group.antes.max} | depois ${group.depois.min}/${group.depois.mediana}/${group.depois.max}`);
}
console.log(`abaixo do piso: ${report.abaixo_do_piso} | terminando em ,90: ${report.terminando_em_90}/${after.size} | exemplos: ${JSON.stringify(report.exemplos)}`);
