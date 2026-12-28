import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { weekGroup } from "../../src/lib/heroCampaign.js";
import { launchChrome, newPage } from "./cdp.mjs";
import { fixtureProducts, supplierUrl, variantProduct } from "./suites/fixtureProducts.mjs";

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname);
const PORT = Number(process.env.E2E_PORT ?? 8798);
const CHROME_PORT = Number(process.env.E2E_CHROME_PORT ?? 9334);
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 8799);
const PAYMENT_BINDINGS = [
  "--binding",
  "CORA_PIX_KEY=chave-pix-teste@example.com",
  "--binding",
  "INFINITEPAY_HANDLE=loja-teste",
  "--binding",
  "INFINITEPAY_API_KEY=inchk_teste_000000000000",
  "--binding",
  "NOWPAYMENTS_API_KEY=chave-nowpayments-teste",
  "--binding",
  "NOWPAYMENTS_IPN_SECRET=segredo-ipn-teste-0123456789abcdef",
];
const BASE = `http://127.0.0.1:${PORT}`;
const STATE = path.join(ROOT, ".wrangler", "e2e");
const PRODUCTS = path.join(ROOT, ".wrangler", "e2e-products.sql");
const ITEMS = path.join(ROOT, ".wrangler", "e2e-items.sql");
const SHOTS = process.env.E2E_SHOTS ?? "";
const SUITES = (process.env.E2E_ONLY ?? "public.mjs,account.mjs,genius.mjs,cart.mjs,variants.mjs,payments.mjs,posvenda.mjs,blogpainel.mjs,vitrine.mjs,admin.mjs,admin-off.mjs,midia.mjs,blog.mjs,seo.mjs,extensao.mjs").split(",");
const MOCK_SUITES = ["payments.mjs"];
const FIXTURE_SUITES = ["admin.mjs", "extensao.mjs"];
const GROQ_SUITES = ["blogpainel.mjs"];
const MAIL_SUITES = ["posvenda.mjs"];
const ADMIN_TOKEN = process.env.E2E_ADMIN_TOKEN ?? "e2e-admin-token-0123456789abcdef0123456789";
const ADMIN_FIXTURE = "tests/e2e/fixtures/admin.sql";
const HERO_FIXTURE = "tests/e2e/fixtures/hero.mp4";
const R2_STATE = path.join(ROOT, ".wrangler", "e2e-r2");
const R2_BUCKET = "mellimax-shop-media";
const env = { ...process.env, WRANGLER_SEND_METRICS: "false" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];

const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail: ok ? "" : String(detail).slice(0, 300) });
};

const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;

function writeProducts(count = 60) {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const variant = variantProduct();
  const list = variant && !catalog.slice(0, count).some((product) => product.id === variant.product.id) ? [...catalog.slice(0, count), variant.product] : catalog.slice(0, count);
  const rows = list.map((product) => {
    const price = Number(product.price_brl);
    return `(${Number(product.id)}, ${quote(product.sku)}, ${quote(product.sku)}, ${quote(product.slug)}, ${quote(product.title)}, ${quote(product.category)}, ${(price / 2.8).toFixed(2)}, ${price}, ${Number(product.pix_price_brl)}, ${quote(`https://www.aliexpress.com/item/${product.sku}.html`)}, ${quote(JSON.stringify(product.images.slice(0, 2)))}, ${quote(product.origin_badge)}, ${quote(product.delivery_days)}, ${product.active ? 1 : 0}, ${product.merchant_eligible ? 1 : 0})`;
  });
  fs.writeFileSync(
    PRODUCTS,
    `BEGIN TRANSACTION;\nINSERT INTO products (id, sku, aliexpress_item_id, slug, title, category, cost_brl, price_brl, pix_price_brl, supplier_url, images_json, origin_badge, delivery_days, active, merchant_eligible) VALUES\n${rows.join(",\n")};\nCOMMIT;\n`,
  );
}

function writeItems() {
  const [first, second, third] = fixtureProducts();
  const rows = [
    [9101, first, 1, 79.9, 1],
    [9101, second, 2, 79.9, 2],
    [9102, third, 1, 96.8, 3],
    [9103, second, 1, 79.9, 2],
    [9104, third, 1, 96.8, 3],
    [9105, first, 1, 79.9, 1],
    [9106, third, 1, 96.8, 3],
    [9107, first, 1, 79.9, 1],
    [9108, first, 1, 79.9, 1],
  ];
  fs.writeFileSync(
    ITEMS,
    `INSERT INTO order_items (order_id, product_id, sku, title, qty, unit_price_brl, supplier_url) VALUES\n${rows
      .map(([order, product, qty, price, n]) => `  (${order}, ${Number(product.id)}, ${quote(product.sku)}, ${quote(product.title)}, ${qty}, ${price.toFixed(2)}, ${quote(`https://www.aliexpress.com/item/900100${n}.html`)})`)
      .join(",\n")};\n`,
  );
}

const portFree = () =>
  new Promise((resolve) => {
    const socket = net.connect(PORT, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(true));
  });

function prepareR2() {
  const group = weekGroup(new Date());
  const marker = path.join(R2_STATE, "group");
  if (fs.existsSync(marker) && fs.readFileSync(marker, "utf8") === String(group)) return;
  fs.rmSync(R2_STATE, { recursive: true, force: true });
  for (const slot of [1, 2, 3]) {
    execFileSync("npx", ["wrangler", "r2", "object", "put", `${R2_BUCKET}/hero/w${group}-${slot}.mp4`, "--file", HERO_FIXTURE, "--local", "--persist-to", R2_STATE, "--content-type", "video/mp4"], { cwd: ROOT, env, stdio: "ignore" });
  }
  fs.writeFileSync(marker, String(group));
}

async function startServer({ admin = true, fixture = false, mock = false, groq = false, mail = false } = {}) {
  fs.rmSync(STATE, { recursive: true, force: true });
  fs.mkdirSync(path.join(STATE, "v3"), { recursive: true });
  fs.cpSync(path.join(R2_STATE, "v3", "r2"), path.join(STATE, "v3", "r2"), { recursive: true });
  const base = ["d1", "execute", "DB", "--local", "--config", "wrangler.local.toml", "--persist-to", STATE];
  writeProducts();
  writeItems();
  for (const file of ["db/schema.sql", PRODUCTS, ...(fixture ? [ADMIN_FIXTURE, ITEMS] : [])]) {
    execFileSync("npx", ["wrangler", ...base, `--file=${file}`], { cwd: ROOT, env, stdio: "ignore" });
  }
  for (let i = 0; i < 20 && !(await portFree()); i++) await sleep(250);
  const child = spawn(
    "npx",
    [
      "wrangler",
      "pages",
      "dev",
      "dist",
      "--d1",
      "DB=mellimax-shop-db",
      "--persist-to",
      STATE,
      "--binding",
      "SHARE_MIN_SECONDS=2",
      ...PAYMENT_BINDINGS,
      ...(mock ? ["--binding", `INFINITEPAY_API_BASE=http://127.0.0.1:${MOCK_PORT}`, "--binding", `NOWPAYMENTS_API_BASE=http://127.0.0.1:${MOCK_PORT}`] : []),
      ...(mail ? ["--binding", "RESEND_API_KEY=re_e2e_sem_envio"] : []),
      ...(groq ? ["--binding", "GROQ_API_1=e2e-groq-chave-1", "--binding", `GROQ_API_BASE=http://127.0.0.1:${MOCK_PORT}/v1/chat/completions`] : []),
      ...(admin ? ["--binding", `ADMIN_SECRET_TOKEN=${ADMIN_TOKEN}`] : []),
      "--port",
      String(PORT),
      "--ip",
      "127.0.0.1",
    ],
    { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true },
  );
  let log = "";
  child.stdout.on("data", (data) => (log += data));
  child.stderr.on("data", (data) => (log += data));
  for (let i = 0; i < 90; i++) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return child;
    } catch {}
    await sleep(500);
  }
  stopServer(child);
  throw new Error(`wrangler pages dev não subiu:\n${log.slice(-1500)}`);
}

function stopServer(child) {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

async function runSuite(browser, file) {
  const suite = await import(`./suites/${file}`);
  const pages = [];
  const start = results.length;
  const context = {
    base: BASE,
    check,
    newPage: async (options) => {
      const page = await newPage(options.browser ?? browser, { base: BASE, ...options });
      pages.push(page);
      return page;
    },
    shots: SHOTS ? (page, name) => page.screenshot(path.join(SHOTS, `${name}.png`)) : async () => "",
    adminToken: ADMIN_TOKEN,
  };
  try {
    await suite.default(context);
  } catch (error) {
    check(`${suite.title}: execução completa`, false, error.message);
  }
  for (const page of pages) {
    check(`${suite.title}: sem erros de console`, page.errors.length === 0, page.errors.join(" | "));
    check(`${suite.title}: sem requisições quebradas`, page.failed.length === 0, page.failed.join(" | "));
  }
  for (const page of pages) await page.close().catch(() => {});
  const slice = results.slice(start);
  console.log(`${suite.title}: ${slice.filter((r) => r.ok).length}/${slice.length} ok`);
}

async function main() {
  if (!fs.existsSync(path.join(ROOT, "dist", "index.html"))) throw new Error("Rode npm run build antes dos testes e2e.");
  prepareR2();
  let chrome;
  try {
    chrome = await launchChrome({ port: CHROME_PORT });
    for (const file of SUITES) {
      const server = await startServer({ admin: file !== "admin-off.mjs", fixture: FIXTURE_SUITES.includes(file), mock: MOCK_SUITES.includes(file), groq: GROQ_SUITES.includes(file), mail: MAIL_SUITES.includes(file) });
      try {
        await runSuite(chrome.browser, file);
      } finally {
        stopServer(server);
      }
    }
  } finally {
    chrome?.close();
  }
  const failed = results.filter((r) => !r.ok);
  if (process.env.E2E_VERBOSE === "1") for (const r of results) console.log(`${r.ok ? "ok    " : "FALHOU"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
  for (const r of failed) console.log(`FALHOU ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
  console.log(`TOTAL ${results.length - failed.length}/${results.length} ${failed.length ? "COM FALHAS" : "ok"}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
