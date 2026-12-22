import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generate as generateSeo, loadCatalog, loadDetails, loadPosts } from "./generate_seo.mjs";
import { INDEXNOW_ENDPOINT, submitToIndexNow } from "../src/lib/indexNow.js";
import { STORE } from "../src/lib/store.js";
import { DEFAULT_COUNT, MAX_ATTEMPTS, MAX_COUNT, buildMessages, chatWithRotation, factsOf, parseArticle, pickCandidates, relatedProducts, saoPauloDate, toPost, uniqueSlug, validateArticle } from "../src/lib/blogEngine.js";

export * from "../src/lib/blogEngine.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "public", "data");
const PUBLIC_DIR = path.join(ROOT, "public");
const DEFAULT_KEYS_FILE = process.env.GROQ_KEYS_FILE ?? "/home/netuno/melimax-backup-ml/chaves/backend.env.20261124-1300";
export function loadKeys({ env = process.env, file = DEFAULT_KEYS_FILE } = {}) {
  const keys = [];
  const add = (value) => {
    const key = String(value ?? "").trim().replace(/^["']|["']$/g, "");
    if (key && !keys.includes(key)) keys.push(key);
  };
  const order = (name) => Number(name.split("_").pop()) || 1;
  for (const name of Object.keys(env).filter((name) => /^GROQ_API_KEY(_\d+)?$/.test(name)).sort((a, b) => order(a) - order(b))) add(env[name]);
  if (!keys.length && file && fs.existsSync(file)) {
    const found = [];
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const match = line.match(/^\s*(?:export\s+)?(GROQ_API_KEY(?:_\d+)?)\s*=\s*(.*?)\s*$/);
      if (match) found.push({ name: match[1], value: match[2] });
    }
    for (const entry of found.sort((a, b) => order(a.name) - order(b.name))) add(entry.value);
  }
  return keys;
}

export function parseArgs(argv) {
  const options = { dryRun: false, count: DEFAULT_COUNT, indexNow: true };
  for (const arg of argv) {
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--no-indexnow") options.indexNow = false;
    else if (arg.startsWith("--count=")) options.count = Number(arg.slice("--count=".length));
    else throw new Error(`opção desconhecida: ${arg}`);
  }
  if (!Number.isInteger(options.count) || options.count < 1 || options.count > MAX_COUNT) throw new Error(`--count deve ser um número inteiro de 1 a ${MAX_COUNT}.`);
  return options;
}
export async function run({ count = DEFAULT_COUNT, dryRun = false, dataDir = DATA_DIR, publicDir = PUBLIC_DIR, keys, call, fetcher, log = console.log, now = new Date() } = {}) {
  if (!keys?.length) throw new Error("nenhuma chave do Groq encontrada: defina GROQ_API_KEY (e GROQ_API_KEY_2..10) no ambiente ou informe GROQ_KEYS_FILE.");
  const catalog = loadCatalog(dataDir);
  const posts = loadPosts(dataDir);
  const details = loadDetails(path.join(dataDir, "details"));
  const date = saoPauloDate(now);
  const candidates = pickCandidates(catalog, posts, count, details);
  const taken = new Set(posts.map((post) => post.slug));
  const context = { cursor: 0 };
  const generated = [];
  const skipped = [];
  const usage = { requests: 0, promptTokens: 0, completionTokens: 0 };

  for (const product of candidates) {
    if (generated.length >= count) break;
    const related = relatedProducts(product, catalog);
    const facts = factsOf(product, details);
    const feedback = [];
    let value = null;
    let attempts = 0;
    for (; attempts < MAX_ATTEMPTS && !value; attempts++) {
      let result;
      try {
        result = await chatWithRotation(keys, buildMessages({ product, related, details, feedback, catalog }), context, { call, fetcher });
      } catch (error) {
        feedback.push(error.message);
        break;
      }
      usage.requests++;
      usage.promptTokens += result.usage?.prompt_tokens ?? 0;
      usage.completionTokens += result.usage?.completion_tokens ?? 0;
      if (result.finishReason === "length") {
        feedback.push("a resposta foi cortada antes do fim do JSON; escreva um artigo mais curto");
        continue;
      }
      const parsed = parseArticle(result.content);
      if (!parsed.article) {
        feedback.push(parsed.problem);
        continue;
      }
      const validation = validateArticle(parsed.article, { product, allowedSlugs: [product.slug, ...related.map((item) => item.slug)], facts, products: catalog });
      feedback.push(...validation.problems.slice(0, 4));
      if (!validation.problems.length) value = validation.value;
    }
    if (value) {
      const slug = uniqueSlug(value.title, taken);
      taken.add(slug);
      generated.push({ post: toPost(value, product, { date, slug }), product, attempts });
    } else {
      skipped.push({ product, reason: feedback.at(-1) ?? "sem resposta", reasons: [...new Set(feedback)].slice(-5) });
    }
  }

  if (!dryRun && generated.length) {
    const file = path.join(dataDir, "posts.json");
    fs.writeFileSync(file, `${JSON.stringify([...posts, ...generated.map((entry) => entry.post)], null, 2)}\n`);
    generateSeo({ dataDir, publicDir, log });
  }
  return { generated, skipped, dryRun, date, keys: keys.length, usage };
}

async function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    const summary = await run({ ...options, keys: loadKeys() });
    console.log(
      `blog diario${summary.dryRun ? " (dry-run, nada foi gravado)" : ""}: ${summary.generated.length} post(s) gerado(s) em ${summary.date}, ${summary.skipped.length} pulado(s) | chaves do Groq: ${summary.keys} | requisicoes: ${summary.usage.requests}, tokens: ${summary.usage.promptTokens} de entrada + ${summary.usage.completionTokens} de saida`,
    );
    for (const { post, product, attempts } of summary.generated) console.log(`  + ${post.slug} | ${post.title} | ${post.category} | produtos: ${post.products.length} | tentativas: ${attempts} | produto: ${product.title.slice(0, 60)}`);
    for (const { product, reason } of summary.skipped) console.log(`  - pulado ${product.slug}: ${reason.slice(0, 200)}`);
    if (!summary.dryRun && summary.generated.length && options.indexNow) {
      const ping = await submitToIndexNow({ ENVIRONMENT: "production" }, summary.generated.map((entry) => `${STORE.url}/blog/${entry.post.slug}`));
      console.log(ping.ok ? `indexnow: ${ping.urls} URL(s) avisadas em ${INDEXNOW_ENDPOINT} (HTTP ${ping.status})` : `indexnow: nao enviado (${ping.reason ?? ping.status ?? ""})`);
    }
    if (summary.skipped.length) process.exitCode = 2;
  } catch (error) {
    console.error(`ERRO: ${error.message}`);
    process.exitCode = 1;
  }
}


if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();