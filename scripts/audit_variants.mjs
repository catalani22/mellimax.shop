// Auditoria das variações de um catálogo gerado: quantos valores duplicados, rótulos errados, opções sintéticas e preços próprios.
// Uso: node scripts/audit_variants.mjs --data <pasta public/data> --out audit_out/variacoes_p2.json
import fs from "node:fs";
import path from "node:path";
import { attributeLabel, isSyntheticSku, normalizeVariants, quantityOf, variantValueKey } from "../src/lib/variantRules.js";

const arg = (name, fallback = "") => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? path.resolve(process.argv[index + 1]) : fallback;
};
const dataDir = arg("--data", path.resolve("public/data"));
const outFile = arg("--out");
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const catalog = read(path.join(dataDir, "catalog.json"));
const details = {};
for (const file of fs.readdirSync(path.join(dataDir, "details")).filter((name) => /^shard-\d+\.json$/.test(name))) Object.assign(details, read(path.join(dataDir, "details", file)));

const report = { produtos: catalog.length, com_variacoes: 0, com_opcoes: 0, opcoes: 0, atributos: {}, cor_com_valor_que_nao_e_cor: 0, valores_duplicados: 0, opcoes_repetidas: 0, sem_variacao_real: 0, kits_quantidade: 0, opcoes_com_preco: 0, sem_preco_em_kits: 0, rotulos: {}, exemplos: {} };
const count = (map, key, amount = 1) => {
  map[key] = (map[key] ?? 0) + amount;
};
for (const product of catalog) {
  const variants = details[product.slug]?.variants;
  if (!variants) continue;
  report.com_variacoes++;
  if (variants.options?.length) report.com_opcoes++;
  report.opcoes += variants.options?.length ?? 0;
  for (const [name, values] of Object.entries(variants.attributes ?? {})) {
    count(report.atributos, name);
    if (variantValueKey(name) === "cor" && attributeLabel(name, values) !== "Cor") report.cor_com_valor_que_nao_e_cor++;
  }
  const stats = { deduped: 0, merged: 0, renamed: 0, dropped: 0 };
  const still = normalizeVariants(variants, { deduped: () => stats.deduped++, merged: () => stats.merged++, renamed: () => stats.renamed++, dropped: () => stats.dropped++ });
  report.valores_duplicados += stats.deduped;
  report.opcoes_repetidas += stats.merged;
  if (!still) report.sem_variacao_real++;
  for (const option of variants.options ?? []) {
    if (Number(option.price) > 0) report.opcoes_com_preco++;
    const quantity = Object.entries(option.options ?? {}).find(([name]) => name === "Quantidade");
    if (quantity && quantityOf(quantity[1]) > 1) {
      report.kits_quantidade++;
      if (!(Number(option.price) > 0)) report.sem_preco_em_kits++;
    }
    if (/^OPT-/i.test(String(option.sku ?? "")) && !report.exemplos.opt) report.exemplos.opt = product.sku;
  }
  if (stats.renamed && !report.exemplos.rotulo) report.exemplos.rotulo = product.sku;
  if (stats.deduped && !report.exemplos.dedup) report.exemplos.dedup = product.sku;
  if (stats.packPriced && !report.exemplos.kit) report.exemplos.kit = product.sku;
}
report.atributos = Object.fromEntries(Object.entries(report.atributos).sort((a, b) => b[1] - a[1]).slice(0, 25));
if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 1) + "\n");
console.log(JSON.stringify(report));
