import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_FILE = path.join(ROOT, "db", "sync_products.sql");

export function splitSql(sql) {
  const statements = [];
  let current = "";
  let quoted = false;
  const text = String(sql ?? "");
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      current += char;
      if (char === "'") {
        if (text[index + 1] === "'") {
          current += "'";
          index++;
        } else quoted = false;
      }
      continue;
    }
    if (char === "'") {
      quoted = true;
      current += char;
      continue;
    }
    if (char === "-" && text[index + 1] === "-") {
      while (index < text.length && text[index] !== "\n") index++;
      continue;
    }
    if (char === ";") {
      if (current.trim()) statements.push(`${current.trim()};`);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) statements.push(`${current.trim()};`);
  return statements;
}

export function chunkStatements(statements, { maxBytes = 600000, maxStatements = 250 } = {}) {
  const chunks = [];
  let current = [];
  let bytes = 0;
  for (const statement of statements) {
    const size = Buffer.byteLength(statement) + 1;
    if (current.length && (bytes + size > maxBytes || current.length >= maxStatements)) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(statement);
    bytes += size;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

export async function applySync({ file = DEFAULT_FILE, remote = false, maxBytes, maxStatements, execute = defaultExecute, log = console.log } = {}) {
  const chunks = chunkStatements(splitSql(fs.readFileSync(file, "utf8")), { maxBytes, maxStatements });
  let statements = 0;
  for (const [index, chunk] of chunks.entries()) {
    const result = await execute({ sql: chunk.join("\n"), remote, index });
    statements += result?.changes ?? chunk.length;
    log(`lote ${index + 1}/${chunks.length}: ${chunk.length} comandos (${result?.changes ?? "?"} alterações)`);
  }
  return { chunks: chunks.length, statements };
}

function defaultExecute({ sql, remote, index }) {
  const dir = path.join(ROOT, ".wrangler", "sync-chunks");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `lote-${index}.sql`);
  fs.writeFileSync(file, `${sql}\n`);
  try {
    const args = ["wrangler", "d1", "execute", remote ? "mellimax-shop-db" : "DB", remote ? "--remote" : "--local", "--config", remote ? "wrangler.toml" : "wrangler.local.toml"];
    if (!remote) args.push("--persist-to", process.env.D1_LOCAL_STATE ?? ".wrangler/state");
    args.push("--json", "--file", file);
    const out = execFileSync("npx", args, { cwd: ROOT, encoding: "utf8", env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" }, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    const start = out.indexOf("[");
    const result = start >= 0 ? JSON.parse(out.slice(start))[0] : null;
    return { changes: Number(result?.meta?.changes ?? 0) };
  } finally {
    fs.rmSync(file, { force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => {
    const index = process.argv.indexOf(name);
    return index >= 0 ? process.argv[index + 1] : undefined;
  };
  const started = Date.now();
  applySync({ file: arg("--file") ?? DEFAULT_FILE, remote: process.argv.includes("--remote") })
    .then((result) => console.log(`sync concluída: ${result.chunks} lote(s), ${result.statements} comandos em ${Math.round((Date.now() - started) / 1000)}s`))
    .catch((error) => {
      console.error(`ERRO ao aplicar a sync: ${String(error.message).includes("Command failed") ? "falha no wrangler/D1; confira as credenciais e rode de novo (é idempotente)." : error.message}`);
      process.exit(1);
    });
}
