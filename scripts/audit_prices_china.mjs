import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { cnListPrice as cnPrice } from "../src/lib/pricing.js";
const env = { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" };
const out = execFileSync("npx", ["wrangler","d1","execute","mellimax-shop-db","--remote","--config","wrangler.toml","--json","--command",
  "SELECT id, slug, title, price_brl, cost_brl, unit_cost_brl, shipping_cost_brl, import_tax_brl, total_landed_cost_brl FROM products WHERE origin_badge='CN' AND active=1"],
  { cwd: "/home/netuno/mellimax.shop", env, encoding: "utf8", maxBuffer: 256*1024*1024 });
const rows = JSON.parse(out.slice(out.indexOf("[")))[0].results;
const report = { ok: 0, fora_da_regra: [] };
for (const r of rows) {
  const costs = { unit_cost_brl: Number(r.unit_cost_brl), shipping_cost_brl: Number(r.shipping_cost_brl), import_tax_brl: Number(r.import_tax_brl), total_landed_cost_brl: Number(r.total_landed_cost_brl) };
  const esperado = cnPrice(costs);
  if (Math.abs(Number(r.price_brl) - esperado) < 0.005) report.ok++;
  else report.fora_da_regra.push({ id: r.id, slug: r.slug, atual: Number(r.price_brl), esperado });
}
fs.writeFileSync("audit_out/prices_china.json", JSON.stringify(report, null, 2));
console.log("ok:", report.ok, "| fora_da_regra:", report.fora_da_regra.length);
