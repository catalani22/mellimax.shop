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
  const [first, second, third] = catalog.filter((product) => product.origin_badge === "BR" && !product.variant_groups && !product.needs_choice).slice(0, 3);
  return [first, second, third];
}

// Primeiro produto sem seletor em que a observação de cor/modelo é obrigatória.
export function choiceProduct() {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  return catalog.find((product) => product.needs_choice && !product.variant_groups && product.origin_badge === "BR") ?? null;
}

// Primeiro produto com kit multi-quantidade e preço próprio (ex.: "Quantidade: 2 unidades").
export function kitProduct() {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const bySlug = new Map(catalog.map((product) => [product.slug, product]));
  const dir = path.join(ROOT, "public/data/details");
  for (const file of fs.readdirSync(dir).sort()) {
    const shard = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    for (const [slug, entry] of Object.entries(shard)) {
      const product = bySlug.get(slug);
      const options = (entry.variants?.options ?? []).filter((option) => Number(option.price) > 0 && option.options?.Quantidade);
      if (!product || !options.length) continue;
      const option = options.sort((a, b) => a.price - b.price)[0];
      return { product, option, value: option.options.Quantidade };
    }
  }
  return null;
}
