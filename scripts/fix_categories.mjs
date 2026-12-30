// Audita a categoria da loja de cada produto: uma regra determinística propõe o departamento pela palavra-chave do
// título e o Groq (pool de chaves) confirma entre os departamentos da loja. Só entra em
// db/category_overrides.json quando os dois concordam. Depois, o import aplica e a categoria do Google é recalculada.
// Uso: node scripts/fix_categories.mjs [--dry-run] [--limit=N] [--concurrency=2] [--batch=10]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { suggestedCategory } from "../src/lib/categoryRules.js";
import { DEPARTMENTS, departmentOf } from "../src/lib/departments.js";
import { GROQ_MODEL, callGroq, createKeyRing, groqKeys } from "../src/lib/groqEngine.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CATALOG = path.join(ROOT, "public/data/catalog.json");
const OVERRIDES = path.join(ROOT, "db/category_overrides.json");
const DEFAULT_KEYS_FILE = process.env.GROQ_KEYS_FILE ?? "/home/netuno/.config/mellimax-shop/groq.env";
const OPTIONS = DEPARTMENTS.map((department) => department.names[0]).filter(Boolean);

export const SYSTEM =
  "Você é catalogador sênior de uma loja virtual brasileira. Classifica cada produto em UM departamento da loja, pelo que o produto É (uso principal), " +
  "ignorando palavras genéricas como 'brinquedo', 'para', 'kit' quando não descrevem o produto. Responda apenas com o JSON pedido, sem comentários.";

export const INSTRUCTIONS =
  "Para cada produto recebido, escolha o departamento mais adequado entre estas opções (copie o nome exato):\n" +
  OPTIONS.map((name) => `- ${name}`).join("\n") +
  '\nDevolva exatamente este formato: {"produtos":[{"n":1,"departamento":"Nome exato da lista"}]} com todos os produtos recebidos, repetindo o número n de cada um.';

export const buildMessages = (batch) => [
  { role: "system", content: SYSTEM },
  { role: "user", content: `${INSTRUCTIONS}\n\nProdutos:\n${JSON.stringify(batch.map(({ n, title, category }) => ({ n, titulo: title, categoria_atual: category })))}` },
];

export function parseReply(raw) {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  try {
    const list = JSON.parse(raw.slice(start, end + 1))?.produtos;
    return Array.isArray(list) ? list.filter((item) => item && typeof item === "object") : [];
  } catch {
    return [];
  }
}

export function loadKeys({ env = process.env, file = DEFAULT_KEYS_FILE } = {}) {
  const keys = groqKeys(env);
  if (keys.length) return keys;
  if (!file || !fs.existsSync(file)) return [];
  const found = fs.readFileSync(file, "utf8").split("\n").map((line) => /^\s*(?:export\s+)?(GROQ_API(?:_KEY)?_\d+|GROQ_API_KEY)\s*=\s*(.+?)\s*$/.exec(line)).filter(Boolean);
  return groqKeys(Object.fromEntries(found.map((match) => [match[1], match[2].replace(/^["']|["']$/g, "")])));
}

export function proposals(catalog, existing = {}) {
  return catalog
    .filter((product) => product.active && !existing[product.sku])
    .map((product) => ({ sku: product.sku, title: product.title, category: product.category, suggested: suggestedCategory(product.title, product.category, departmentOf) }))
    .filter((item) => item.suggested);
}

export function consensus(item, reply) {
  const name = typeof reply?.departamento === "string" ? reply.departamento.trim() : "";
  return OPTIONS.includes(name) && name === item.suggested ? { sku: item.sku, category: name, from: item.category } : null;
}

const parseArgs = (argv) => {
  const options = { dryRun: false, limit: 0, concurrency: 2, batch: 10 };
  for (const arg of argv) {
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg.startsWith("--limit=")) options.limit = Number(arg.slice(8));
    else if (arg.startsWith("--concurrency=")) options.concurrency = Math.max(1, Math.min(6, Number(arg.slice(14)) || 2));
    else if (arg.startsWith("--batch=")) options.batch = Math.max(2, Math.min(20, Number(arg.slice(8)) || 10));
    else throw new Error(`opção desconhecida: ${arg}`);
  }
  return options;
};

export async function run({ items, keys, options = {}, call = callGroq, ring = createKeyRing(keys), log = () => {} }) {
  const accepted = [];
  const state = { confirmed: 0, divergent: 0, invalid: 0, failed: 0, batches: 0 };
  const batches = [];
  for (let index = 0; index < items.length; index += options.batch) batches.push(items.slice(index, index + options.batch));
  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const batch = batches[next++];
      try {
        const entry = await ring.acquire();
        let reply;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            reply = await call(entry.key, buildMessages(batch.map((item, index) => ({ ...item, n: index + 1 }))), { model: GROQ_MODEL, maxTokens: 60 * batch.length + 200 });
            break;
          } catch (error) {
            ring.release(entry, { limited: error.status === 429, retryAfter: error.retryAfter });
            if (attempt === 2 || !error.retryable) throw error;
          }
        }
        const parsed = new Map(parseReply(reply.content).map((item) => [Number(item.n), item]));
        batch.forEach((item, index) => {
          const verdict = consensus(item, parsed.get(index + 1));
          if (verdict) {
            accepted.push(verdict);
            state.confirmed++;
          } else if (parsed.has(index + 1)) state.divergent++;
          else state.invalid++;
        });
      } catch (error) {
        state.failed += batch.length;
        log(`lote com falha (${batch.length} produtos): ${error.message}`);
      }
      state.batches++;
      if (state.batches % 10 === 0) log(`${state.batches}/${batches.length} lotes | confirmados=${state.confirmed} divergentes=${state.divergent} falhas=${state.failed}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(options.concurrency, batches.length) }, worker));
  return { accepted, state };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const keys = loadKeys();
  if (!keys.length) throw new Error("nenhuma chave do Groq encontrada (GROQ_API_1..N no ambiente ou em " + DEFAULT_KEYS_FILE + ")");
  const catalog = JSON.parse(fs.readFileSync(CATALOG, "utf8"));
  const existing = fs.existsSync(OVERRIDES) ? JSON.parse(fs.readFileSync(OVERRIDES, "utf8")) : {};
  let items = proposals(catalog, existing);
  if (options.limit) items = items.slice(0, options.limit);
  const before = items.reduce((map, item) => ((map[`${departmentOf(item.category).names[0]} -> ${item.suggested}`] = (map[`${departmentOf(item.category).names[0]} -> ${item.suggested}`] ?? 0) + 1), map), {});
  console.log(`propostas da regra: ${items.length} | já corrigidos: ${Object.keys(existing).length}`);
  if (options.dryRun) {
    console.log(Object.entries(before).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([key, total]) => `${total} ${key}`).join("\n"));
    return;
  }
  const { accepted, state } = await run({ items, keys, options, log: (message) => console.error(message) });
  const store = { ...existing };
  for (const item of accepted) store[item.sku] = { category: item.category, from: item.from, via: "regra + groq" };
  fs.writeFileSync(OVERRIDES, JSON.stringify(store, null, 1) + "\n");
  const after = accepted.reduce((map, item) => ((map[`${departmentOf(item.from).names[0]} -> ${item.category}`] = (map[`${departmentOf(item.from).names[0]} -> ${item.category}`] ?? 0) + 1), map), {});
  console.log(`confirmados pelo Groq: ${state.confirmed} | Groq divergiu da regra: ${state.divergent} | resposta inválida: ${state.invalid} | falhas: ${state.failed} | total gravado: ${Object.keys(store).length}`);
  console.log(Object.entries(after).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([key, total]) => `${total} ${key}`).join("\n"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => (console.error(error.message), process.exit(1)));
