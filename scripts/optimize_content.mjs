import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { factsHash, textIssues, titleIssues, validateContent } from "../src/lib/contentRules.js";
import { GROQ_MODEL, callGroq, createKeyRing, groqKeys } from "../src/lib/groqEngine.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FACTS_FILE = path.join(ROOT, "db", "content_facts.json");
const OVERRIDES_FILE = path.join(ROOT, "db", "content_overrides.json");
const DEFAULT_KEYS_FILE = process.env.GROQ_KEYS_FILE ?? "/home/netuno/.config/mellimax-shop/groq.env";
const MAX_FACT_VALUES = 12;

export const SYSTEM =
  "Você é redator sênior de conteúdo de uma loja virtual brasileira (MeLLi Max Shop) e escreve em português natural do Brasil. " +
  "Trabalha SOMENTE com os fatos recebidos de cada produto: nunca inventa material, medida, compatibilidade, voltagem, certificação, função ou benefício. " +
  "Se um dado não está nos fatos, simplesmente não fala dele. Responda apenas com o JSON pedido, sem comentários.";

export const INSTRUCTIONS =
  "Para cada produto recebido, produza em português do Brasil:\n" +
  "- title: 15 a 150 caracteres, no formato marca (se houver) + tipo de produto + até 3 atributos que constam dos fatos. Sem preço, sem 'frete grátis', sem promoção, sem CAIXA ALTA, sem repetir a mesma palavra, sem palavras em inglês. Quando o produto tem várias opções de cor, tamanho ou modelo, não destaque uma só no título.\n" +
  "- paragraphs: 2 parágrafos curtos (60 a 320 caracteres cada), em texto corrido, dizendo o que é o produto, para que serve e quais opções, cores, tamanhos ou medidas ele tem segundo os fatos. Sem lista, sem preço, sem promessa de saúde ou de compatibilidade não citada nos fatos. Não fale de prazo de entrega, dias úteis, frete, envio, garantia nem troca.\n" +
  "- bullets: 3 a 5 itens curtos de ficha técnica (até 90 caracteres), só com o que existe nos fatos: opções (cores, tamanhos, capacidades), medidas, marca, modelo, categoria. Se um dado estiver como (não informado), não cite. Se não houver dado para um bullet, não invente.\n" +
  'Devolva exatamente este formato: {"produtos":[{"n":1,"title":"...","paragraphs":["...","..."],"bullets":["...","..."]}]} com todos os produtos recebidos, repetindo o número n de cada um. Nunca escreva código, SKU ou referência de produto nos textos.';

const slim = (facts, index) => ({
  n: index + 1,
  titulo_original: facts.rawTitle,
  marca: facts.brand || "(não informada)",
  modelo: facts.model || "(não informado)",
  categoria: facts.category,
  origem: facts.origin === "BR" ? "estoque no Brasil" : "importação direta",
  descricao_da_fonte: facts.sourceDescription ? String(facts.sourceDescription).slice(0, 520) : "(vazia)",
  opcoes: Object.fromEntries(Object.entries(facts.attributes ?? {}).map(([name, values]) => [name, (values ?? []).slice(0, MAX_FACT_VALUES)])),
  medidas: facts.dimensions ?? null,
});

export const buildMessages = (batch) => [
  { role: "system", content: SYSTEM },
  { role: "user", content: `${INSTRUCTIONS}\n\nProdutos (fatos reais):\n${JSON.stringify(batch.map(slim))}` },
];

const indexKey = (item) => Number(item?.n ?? item?.sku);

export function parseProducts(raw) {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let data;
  try {
    data = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  const list = data?.produtos ?? data?.products ?? data?.itens;
  return Array.isArray(list) ? list.filter((item) => item && typeof item === "object") : [];
}

export function acceptContent(item, facts) {
  const candidate = {
    title: typeof item?.title === "string" ? item.title.replace(/\s+/g, " ").trim() : "",
    paragraphs: Array.isArray(item?.paragraphs) ? item.paragraphs.filter((value) => typeof value === "string").map((value) => value.replace(/\s+/g, " ").trim()) : [],
    bullets: Array.isArray(item?.bullets) ? item.bullets.filter((value) => typeof value === "string").map((value) => value.replace(/\s+/g, " ").replace(/^[-•*]\s*/, "").trim()) : [],
  };
  candidate.bullets = candidate.bullets.filter((bullet) => bullet && bullet.length <= 110 && textIssues(bullet, facts).length === 0);
  const verdict = validateContent(candidate, facts);
  if (!verdict.ok) return { override: null, reasons: verdict.reasons };
  if (titleIssues(candidate.title).length) return { override: null, reasons: ["título com problema"] };
  return { override: { fatos: factsHash(facts), titulo: candidate.title, paragrafos: candidate.paragraphs, bullets: candidate.bullets }, reasons: [] };
}

export function loadKeys({ env = process.env, file = DEFAULT_KEYS_FILE } = {}) {
  const keys = groqKeys(env);
  if (keys.length) return keys;
  if (!file || !fs.existsSync(file)) return [];
  const found = fs
    .readFileSync(file, "utf8")
    .split("\n")
    .map((line) => /^\s*(?:export\s+)?(GROQ_API(?:_KEY)?_\d+|GROQ_API_KEY)\s*=\s*(.+?)\s*$/.exec(line))
    .filter(Boolean);
  return groqKeys(Object.fromEntries(found.map((match) => [match[1], match[2].replace(/^["']|["']$/g, "")])));
}

const parseArgs = (argv) => {
  const options = { limit: 0, skip: 0, dryRun: false, retryRejected: false, concurrency: 3, batch: 10 };
  for (const arg of argv) {
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--retry-rejected") options.retryRejected = true;
    else if (arg.startsWith("--limit=")) options.limit = Number(arg.slice(8));
    else if (arg.startsWith("--skip=")) options.skip = Number(arg.slice(7));
    else if (arg.startsWith("--concurrency=")) options.concurrency = Math.max(1, Math.min(6, Number(arg.slice(14)) || 3));
    else if (arg.startsWith("--batch=")) options.batch = Math.max(2, Math.min(20, Number(arg.slice(8)) || 10));
    else throw new Error(`opção desconhecida: ${arg}`);
  }
  return options;
};

const overrideCandidate = (override) => ({
  title: String(override?.titulo ?? "").trim(),
  paragraphs: Array.isArray(override?.paragrafos) ? override.paragrafos.filter((item) => typeof item === "string") : [],
  bullets: Array.isArray(override?.bullets) ? override.bullets.filter((item) => typeof item === "string") : [],
});

// Um conteúdo já gravado continua valendo quando foi escrito sobre os fatos de antes da normalização das variações
// ou da correção de categoria (o import valida nesses fatos e grava os hashes antigos em fatosLegacy).
export const storedOverrideValid = (override, facts) =>
  Boolean(override) &&
  (override.fatos === factsHash(facts) ? validateContent(overrideCandidate(override), facts).ok : Array.isArray(facts?.fatosLegacy) && facts.fatosLegacy.includes(override.fatos));

const pendingProducts = (factsList, overrides, retryRejected) => {
  const rejected = retryRejected ? {} : overrides.recusados ?? {};
  return factsList.filter((facts) => {
    const current = overrides.itens?.[facts.sku];
    if (current && storedOverrideValid(current, facts)) return false;
    if (rejected[facts.sku] === factsHash(facts)) return false;
    return true;
  });
};

export async function run({ factsList, overrides, keys, options = {}, call = callGroq, ring = createKeyRing(keys), log = () => {}, onProgress = () => {}, now = () => new Date() }) {
  const state = { ok: 0, rejected: 0, failed: 0, batches: 0, requests: 0, reasons: {} };
  const store = { versao: 1, modelo: GROQ_MODEL, geradoEm: overrides.geradoEm ?? now().toISOString(), itens: { ...(overrides.itens ?? {}) }, recusados: { ...(overrides.recusados ?? {}) } };
  const queue = pendingProducts(factsList, store, options.retryRejected);
  const batches = [];
  for (let index = 0; index < queue.length; index += options.batch) batches.push(queue.slice(index, index + options.batch));
  let next = 0;
  const started = Date.now();
  const worker = async () => {
    while (next < batches.length) {
      const batch = batches[next++];
      let entry;
      try {
        entry = await ring.acquire();
        let reply;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            state.requests++;
            reply = await call(entry.key, buildMessages(batch), { model: GROQ_MODEL, maxTokens: 1200 * batch.length + 800 });
            break;
          } catch (error) {
            ring.release(entry, { limited: error.status === 429, retryAfter: error.retryAfter });
            if (attempt === 2 || !error.retryable) throw error;
            if (error.status === 429) entry = await ring.acquire();
          }
        }
        const parsed = parseProducts(reply.content);
        const byIndex = new Map(parsed.map((item) => [indexKey(item), item]));
        for (const [position, facts] of batch.entries()) {
          const verdict = acceptContent(byIndex.get(position + 1), facts);
          if (verdict.override) {
            store.itens[facts.sku] = verdict.override;
            state.ok++;
          } else {
            store.recusados[facts.sku] = factsHash(facts);
            state.rejected++;
            for (const reason of verdict.reasons) state.reasons[reason] = (state.reasons[reason] ?? 0) + 1;
          }
        }
        if (parsed.length < batch.length) state.failed += batch.length - parsed.length;
      } catch (error) {
        if (error.status === 429 && !state.requeued?.has(batch)) {
          (state.requeued ??= new Set()).add(batch);
          batches.push(batch);
          state.requeuedCount = (state.requeuedCount ?? 0) + 1;
          continue;
        }
        state.failed += batch.length;
        log(`lote com falha (${batch.length} produtos): ${error.message}`);
      }
      state.batches++;
      onProgress?.({ ...state, total: batches.length, store });
      if (state.batches % 10 === 0) log(`${state.batches}/${batches.length} lotes | aceitos=${state.ok} recusados=${state.rejected} falhas=${state.failed} reenfileirados=${state.requeuedCount ?? 0} | ${Math.round((Date.now() - started) / 1000)}s | chaves limitadas=${ring.report?.().reduce((sum, item) => sum + item.limitada, 0) ?? 0}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(options.concurrency, batches.length) }, worker));
  return { state, store, pendentes: queue.length };
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const keys = loadKeys();
  if (!keys.length) {
    console.error("ERRO: nenhuma chave do Groq encontrada (GROQ_API_1..N no ambiente ou em " + DEFAULT_KEYS_FILE + ").");
    process.exit(1);
  }
  const factsList = JSON.parse(fs.readFileSync(FACTS_FILE, "utf8"));
  const selected = options.limit ? factsList.slice(options.skip, options.skip + options.limit) : factsList;
  const overrides = fs.existsSync(OVERRIDES_FILE) ? JSON.parse(fs.readFileSync(OVERRIDES_FILE, "utf8")) : {};
  const persist = (store) => {
    const tmp = `${OVERRIDES_FILE}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(store)}\n`);
    fs.renameSync(tmp, OVERRIDES_FILE);
  };
  run({ factsList: selected, overrides, keys, options, log: console.log, onProgress: ({ store }) => !options.dryRun && persist(store) })
    .then(({ state, store, pendentes }) => {
      console.log(`otimização concluída: pendentes=${pendentes} aceitos=${state.ok} recusados=${state.rejected} falhas=${state.failed} lotes=${state.batches} requisições=${state.requests}${options.dryRun ? " (dry-run)" : ""}`);
      console.log(`motivos de recusa: ${Object.entries(state.reasons).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([reason, total]) => `${reason}=${total}`).join("; ") || "nenhum"}`);
      if (options.dryRun) {
        const shown = new Set();
        for (const facts of selected) {
          const item = store.itens[facts.sku];
          if (!item || shown.has(facts.origin)) continue;
          shown.add(facts.origin);
          console.log(`amostra ${facts.origin} ${facts.sku}\n  título: ${item.titulo}\n  fatos: ${facts.rawTitle.slice(0, 90)}\n  p1: ${item.paragrafos[0].slice(0, 230)}\n  p2: ${(item.paragrafos[1] ?? "").slice(0, 200)}\n  bullets: ${item.bullets.join(" | ").slice(0, 260)}`);
        }
        const rejected = selected.filter((facts) => store.recusados[facts.sku]);
        console.log(`recusados na amostra: ${rejected.length} de ${selected.length}`);
      }
    })
    .catch((error) => {
      console.error(`ERRO: ${error.message}`);
      process.exit(1);
    });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
