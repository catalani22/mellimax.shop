import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SOURCE_DIR = process.env.BRAND_ASSETS_DIR ?? "/home/netuno/Downloads/Badeges pagamentos e slide banner";
const BRAND = path.join(ROOT, "public/brand");

const SVG = {
  "hero-abertura.svg": { from: "vectorized.svg (1).svg", viewBox: "0 0 2048 688" },
  "payments/infinitepay.svg": { from: "65c1399ac999a342139b50a8_brlc_infinitepay.svg", viewBox: "0 0 939 210" },
  "payments/nowpayments.svg": { from: "imgi_1_np-logo.svg", viewBox: "0 0 206 28" },
  "payments/btc.svg": { from: "imgi_8_btc.svg", viewBox: "0 0 55 55" },
  "payments/usdc.svg": { from: "imgi_17_usdc.svg", viewBox: "0 0 2000 2000" },
  "payments/sol.svg": { from: "imgi_106_sol.svg", viewBox: "0 0 397.7 311.7" },
  "payments/bnb.svg": { from: "imgi_13_bnbbsc.svg", viewBox: "0 0 2500.01 2500" },
  "payments/avax.svg": { from: "imgi_177_avaxc.svg", viewBox: "0 0 1503 1504" },
};

const RASTER = [
  { from: "MeLLiMax_Shop_Cores_Corretas (1).png", to: "hero-fechamento-1600.webp", width: 1600, quality: 84 },
  { from: "MeLLiMax_Shop_Cores_Corretas (1).png", to: "hero-fechamento-800.webp", width: 800, quality: 82 },
  { from: "Pix_(Brazil)_logo.svg.webp", to: "payments/pix.webp", width: 600, quality: 85 },
  { from: "bandeiras-infinitepay-1024x381.webp", to: "payments/bandeiras-infinitepay.webp", width: 640, quality: 82 },
];

const compact = (svg, viewBox) => {
  let text = String(svg)
    .replace(/<\?xml[\s\S]*?\?>/gi, "")
    .replace(/<!doctype[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|foreignObject|iframe|object|embed|metadata)[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(?:xlink:)?href\s*=\s*(?!"#|'#)(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  text = text.replace(/<svg\b([^>]*)>/i, (whole, attributes) => {
    const clean = attributes.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    return `<svg${clean}${/\sviewBox\s*=/i.test(clean) ? "" : ` viewBox="${viewBox}"`}>`;
  });
  return `${text.replace(/>\s+</g, "><").replace(/\s{2,}/g, " ").trim()}\n`;
};

const main = async () => {
  let sharp;
  try {
    sharp = (await import("sharp")).default;
  } catch {
    throw new Error("sharp indisponivel: rode npm install antes de preparar as imagens de marca");
  }
  await mkdir(path.join(BRAND, "payments"), { recursive: true });
  const report = [];
  for (const [to, spec] of Object.entries(SVG)) {
    const target = path.join(BRAND, to);
    const source = path.join(SOURCE_DIR, spec.from);
    const text = compact(await readFile(source, "utf8"), spec.viewBox);
    await writeFile(target, text);
    report.push(`${to} ${(await stat(target)).size} B <- ${spec.from}`);
  }
  for (const spec of RASTER) {
    const target = path.join(BRAND, spec.to);
    const source = path.join(SOURCE_DIR, spec.from);
    await sharp(source).resize({ width: spec.width, withoutEnlargement: true }).webp({ quality: spec.quality, effort: 6 }).toFile(target);
    const { width, height } = await sharp(target).metadata();
    report.push(`${spec.to} ${(await stat(target)).size} B ${width}x${height} <- ${spec.from}`);
  }
  console.log(report.join("\n"));
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
