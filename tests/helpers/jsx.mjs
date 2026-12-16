import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { transform } from "esbuild";

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname);
const OUT = path.join(ROOT, ".wrangler", "unit");
const IMPORT = /from\s+(["'])(\.\.?\/[^"']+)\1/g;

const resolve = (source, specifier) => {
  const base = path.resolve(path.dirname(source), specifier);
  return [base, `${base}.jsx`, `${base}.js`].find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
};

async function compile(source, seen) {
  if (seen.has(source)) return seen.get(source);
  const { code } = await transform(fs.readFileSync(source, "utf8"), { loader: "jsx", jsx: "automatic", format: "esm" });
  const targets = new Map();
  for (const [, , specifier] of code.matchAll(IMPORT)) {
    if (targets.has(specifier)) continue;
    const target = resolve(source, specifier);
    if (!target) throw new Error(`Import não resolvido: ${specifier} em ${path.relative(ROOT, source)}`);
    targets.set(specifier, await compile(target, seen));
  }
  let out = code;
  for (const [specifier, url] of targets) out = out.split(`from "${specifier}"`).join(`from "${url}"`).split(`from '${specifier}'`).join(`from '${url}'`);
  const file = path.join(OUT, `${path.relative(ROOT, source).replace(/[^a-z0-9]+/gi, "-")}.mjs`);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(file, out);
  const url = pathToFileURL(file).href;
  seen.set(source, url);
  return url;
}

export async function loadJsx(relative) {
  return import(await compile(path.join(ROOT, relative), new Map()));
}
