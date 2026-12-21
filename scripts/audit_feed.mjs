import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isGenericBrand, isValidGtin, titleIssues } from "../src/lib/contentRules.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const normalizeKey = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const decode = (value) =>
  value
    .replace(/&#(\d+);/g, (entity, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (entity, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

const field = (block, tag) => {
  const match = block.match(new RegExp(`<g:${tag}>([\\s\\S]*?)</g:${tag}>`));
  return match ? decode(match[1].trim()) : "";
};

export function parseFeed(xml) {
  const items = [];
  for (const block of xml.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const shipping = block.match(/<g:shipping>([\s\S]*?)<\/g:shipping>/g) ?? [];
    items.push({
      id: field(block, "id"),
      title: field(block, "title"),
      brand: field(block, "brand"),
      gtin: field(block, "gtin"),
      mpn: field(block, "mpn"),
      identifier_exists: field(block, "identifier_exists"),
      google_product_category: field(block, "google_product_category"),
      shipping: shipping.join(" ").replace(/\s+/g, " ").trim(),
      shipping_label: field(block, "shipping_label"),
      ships_from_country: field(block, "ships_from_country"),
      condition: field(block, "condition"),
      availability: field(block, "availability"),
      image_link: field(block, "image_link"),
      link: field(block, "link"),
    });
  }
  return items;
}

export function auditFeed(xml) {
  const items = parseFeed(xml);
  const titleFix = [];
  const gtinGap = [];
  const brandFix = [];
  const missing = {};
  const groups = new Map();
  const issueCount = {};
  for (const item of items) {
    const issues = titleIssues(item.title);
    for (const issue of issues) issueCount[issue] = (issueCount[issue] ?? 0) + 1;
    if (issues.length) titleFix.push({ id: item.id, title: item.title, issues: issues.join(";"), link: item.link });
    if (isGenericBrand(item.brand)) brandFix.push({ id: item.id, brand: item.brand });
    if (!isValidGtin(item.gtin) && !item.mpn) gtinGap.push({ id: item.id, brand: item.brand, action: "identifier_exists=false" });
    for (const name of ["google_product_category", "shipping", "condition", "availability", "image_link", "link"]) if (!item[name]) missing[name] = (missing[name] ?? 0) + 1;
    const key = normalizeKey(item.title);
    groups.set(key, [...(groups.get(key) ?? []), item.id]);
  }
  const duplicates = Object.fromEntries([...groups].filter(([, ids]) => ids.length > 1));
  return {
    report: {
      total: items.length,
      title_fix: titleFix.length,
      title_issues: issueCount,
      gtin_gap: gtinGap.length,
      brand_fix: brandFix.length,
      duplicates: Object.keys(duplicates).length,
      duplicate_items: Object.values(duplicates).reduce((sum, ids) => sum + ids.length, 0),
      missing_fields: missing,
      without_identifier_flag: items.filter((item) => !item.identifier_exists).length,
    },
    lists: { titleFix, gtinGap, brandFix, duplicateGroups: duplicates },
  };
}

const csvCell = (value) => {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const writeCsv = (file, rows, columns) => {
  const lines = [columns.join(","), ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(","))];
  fs.writeFileSync(file, `${lines.join("\n")}\n`);
};

export function writeAudit(outDir, xml) {
  const { report, lists } = auditFeed(xml);
  fs.mkdirSync(outDir, { recursive: true });
  writeCsv(path.join(outDir, "title_fix_list.csv"), lists.titleFix, ["id", "title", "issues", "link"]);
  writeCsv(path.join(outDir, "gtin_gap_list.csv"), lists.gtinGap, ["id", "brand", "action"]);
  writeCsv(path.join(outDir, "brand_fix_list.csv"), lists.brandFix, ["id", "brand"]);
  fs.writeFileSync(path.join(outDir, "audit_report.json"), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, fallback) => {
    const index = process.argv.indexOf(name);
    return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
  };
  const feed = path.resolve(ROOT, arg("--feed", "public/merchant-feed.xml"));
  const out = path.resolve(ROOT, arg("--out", "audit_out/atual"));
  console.log(JSON.stringify(writeAudit(out, fs.readFileSync(feed, "utf8"))));
}
