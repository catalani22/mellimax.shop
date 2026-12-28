import { execFileSync } from "node:child_process";
import fs from "node:fs";
const env = { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" };
const out = execFileSync("npx", ["wrangler","d1","execute","mellimax-shop-db","--remote","--config","wrangler.toml","--json","--command",
  "SELECT id, slug, title, price_brl, cost_brl, import_tax_brl, total_landed_cost_brl FROM products WHERE origin_badge='CN' AND active=1"],
  { cwd: "/home/netuno/mellimax.shop", env, encoding: "utf8", maxBuffer: 256*1024*1024 });
const rows = JSON.parse(out.slice(out.indexOf("[")))[0].results;
const floor = (n) => Math.max(79.9, Math.floor(n*3)+0.9);
const report = { antiga: [], caro_origem: [], outro: [], ok: 0 };
for (const r of rows) {
  const landed = Number(r.total_landed_cost_brl ?? r.cost_brl);
  const tax = Number(r.import_tax_brl ?? 0);
  const nova = landed <= 120 ? floor(landed) : Math.max(79.9, Math.floor((landed-tax)*3+tax)+0.9);
  const antiga = floor(landed);
  const cur = Number(r.price_brl);
  if (Math.abs(cur-nova) < 0.01) report.ok++;
  else if (Math.abs(cur-antiga) < 0.01 && antiga !== nova) report.antiga.push({ id:r.id, slug:r.slug, atual:cur, correta:nova, imposto:tax });
  else if (landed > 120 && Math.abs(cur-nova) < 0.01) report.caro_origem.push(r.slug);
  else report.outro.push({ id:r.id, slug:r.slug, atual:cur, nova, antiga, landed });
}
fs.writeFileSync("audit_out/prices_china.json", JSON.stringify(report, null, 2));
console.log("ok:", report.ok, "| regra_antiga:", report.antiga.length, "| caro_origem:", report.caro_origem.length, "| outro:", report.outro.length);
console.log("amostra regra_antiga:", report.antiga.slice(0,40));
