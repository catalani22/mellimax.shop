import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);

export const supplierUrl = (sku) => `https://www.aliexpress.com/item/${sku}.html`;

export function variantProduct() {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const dir = path.join(ROOT, "public/data/details");
  for (const file of fs.readdirSync(dir).sort()) {
    const shard = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    for (const product of catalog) {
      const variants = shard[product.slug]?.variants;
      if (variants && Object.values(variants.attributes ?? {}).some((values) => values.length >= 2)) return { product, variants };
    }
  }
  return null;
}

export function fixtureProducts() {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const [first, second, third] = catalog.filter((product) => product.origin_badge === "BR" && !product.variant_groups).slice(0, 3);
  return [first, second, third];
}
