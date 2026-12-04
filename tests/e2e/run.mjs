import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { launchChrome, newPage } from "./cdp.mjs";

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname);
const PORT = Number(process.env.E2E_PORT ?? 8798);
const CHROME_PORT = Number(process.env.E2E_CHROME_PORT ?? 9334);
const BASE = `http://127.0.0.1:${PORT}`;
const STATE = path.join(ROOT, ".wrangler", "e2e");
const SHOTS = process.env.E2E_SHOTS ?? "";
const SUITES = ["public.mjs", "account.mjs"];
const env = { ...process.env, WRANGLER_SEND_METRICS: "false" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];

const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail: ok ? "" : String(detail).slice(0, 300) });
};

async function startServer() {
  fs.rmSync(STATE, { recursive: true, force: true });
  execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--config", "wrangler.local.toml", "--persist-to", STATE, "--file=db/schema.sql"], {
    cwd: ROOT,
    env,
    stdio: "ignore",
  });
  const child = spawn(
    "npx",
    ["wrangler", "pages", "dev", "dist", "--d1", "DB=mellimax-shop-db", "--persist-to", STATE, "--port", String(PORT), "--ip", "127.0.0.1"],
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
      const page = await newPage(browser, { base: BASE, ...options });
      pages.push(page);
      return page;
    },
    shots: SHOTS ? (page, name) => page.screenshot(path.join(SHOTS, `${name}.png`)) : async () => "",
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
  const server = await startServer();
  let chrome;
  try {
    chrome = await launchChrome({ port: CHROME_PORT });
    for (const file of SUITES) await runSuite(chrome.browser, file);
  } finally {
    chrome?.close();
    stopServer(server);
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
