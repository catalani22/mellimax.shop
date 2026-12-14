import fs from "node:fs";
import path from "node:path";
import { transform } from "esbuild";

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname);
const OUT = path.join(ROOT, ".wrangler", "unit");

export async function loadJsx(relative) {
  const source = path.join(ROOT, relative);
  const { code } = await transform(fs.readFileSync(source, "utf8"), { loader: "jsx", jsx: "automatic", format: "esm" });
  const resolved = code.replace(/from\s+(["'])(\.\.?\/[^"']+)\1/g, (_match, quote, specifier) => `from ${quote}${new URL(specifier, `file://${source}`).href}${quote}`);
  fs.mkdirSync(OUT, { recursive: true });
  const target = path.join(OUT, `${relative.replace(/[^a-z0-9]+/gi, "-")}.mjs`);
  fs.writeFileSync(target, resolved);
  return import(`file://${target}`);
}
