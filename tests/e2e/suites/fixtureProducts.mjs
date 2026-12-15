import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);

export const supplierUrl = (sku) => `https://www.aliexpress.com/item/${sku}.html`;

export function fixtureProducts() {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const [first, second, third] = catalog.filter((product) => product.origin_badge === "BR").slice(0, 3);
  return [first, second, third];
}
