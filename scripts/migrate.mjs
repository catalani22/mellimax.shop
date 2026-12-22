import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS = path.join(ROOT, "db", "migrations");
const DEFAULT_MIGRATIONS = ["0008_checkout_real.sql", "0009_produtos_conteudo.sql", "0010_variacoes_pedidos.sql", "0011_password_resets.sql", "0012_atribuicao_pedidos.sql", "0013_blog_posts.sql", "0014_reviews.sql"];
const ADD_COLUMN = /^ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+(\w+)/i;
const CREATE_TABLE = /^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(\w+)/i;

export function splitStatements(sql) {
  return String(sql)
    .replace(/^\s*--.*$/gm, "")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement && !/^--/.test(statement));
}

export function columnsOf(tableInfo) {
  return Object.fromEntries(
    Object.entries(tableInfo).map(([table, rows]) => [table.toLowerCase(), (Array.isArray(rows) ? rows : []).map((row) => String(row?.name ?? row).toLowerCase())]),
  );
}

const columnMissing = (match, columns) => Boolean(match) && !columns[match[1].toLowerCase()]?.includes(match[2].toLowerCase());

export function missingColumns(sql, columns) {
  return splitStatements(sql).map((statement) => ADD_COLUMN.exec(statement)).filter((match) => columnMissing(match, columns)).map((match) => `${match[1]}.${match[2]}`);
}

export function statementsToRun(sql, columns) {
  return splitStatements(sql).filter((statement) => !ADD_COLUMN.test(statement) || columnMissing(ADD_COLUMN.exec(statement), columns));
}

export function planMigration(sql, state = {}) {
  const columns = state.columns ?? state;
  const tables = state.tables ?? [];
  const known = tables.map((table) => String(table).toLowerCase());
  const pending = (statement) => {
    const add = ADD_COLUMN.exec(statement);
    if (add) return columnMissing(add, columns);
    const create = CREATE_TABLE.exec(statement);
    if (create) return !known.includes(create[1].toLowerCase());
    return false;
  };
  const statements = splitStatements(sql);
  if (!statements.some(pending)) return [];
  return statements.filter((statement) => {
    const add = ADD_COLUMN.exec(statement);
    if (add) return columnMissing(add, columns);
    const create = CREATE_TABLE.exec(statement);
    if (create) return !known.includes(create[1].toLowerCase());
    return true;
  });
}

const d1 = ({ remote, command }) => {
  const args = ["wrangler", "d1", "execute", remote ? "mellimax-shop-db" : "DB", remote ? "--remote" : "--local", "--config", remote ? "wrangler.toml" : "wrangler.local.toml"];
  if (!remote) args.push("--persist-to", process.env.D1_LOCAL_STATE ?? ".wrangler/state");
  args.push("--json", "--command", command);
  const out = execFileSync("npx", args, { cwd: ROOT, encoding: "utf8", env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"] });
  const start = out.indexOf("[");
  if (start < 0) throw new Error(`Resposta inesperada do wrangler: ${out.slice(0, 200)}`);
  return JSON.parse(out.slice(start))[0];
};

const info = (remote, sql) => {
  const statements = splitStatements(sql);
  const tables = [...new Set(statements.map((statement) => ADD_COLUMN.exec(statement)?.[1] ?? CREATE_TABLE.exec(statement)?.[1]).filter(Boolean))];
  const columns = columnsOf(Object.fromEntries(tables.map((table) => [table, d1({ remote, command: `PRAGMA table_info(${table})` }).results ?? []])));
  if (!statements.some((statement) => CREATE_TABLE.test(statement))) return columns;
  return { columns, tables: (d1({ remote, command: "SELECT name FROM sqlite_master WHERE type = 'table'" }).results ?? []).map((row) => row.name) };
};

async function main() {
  const remote = process.argv.includes("--remote");
  const files = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  const queue = files.length ? files : DEFAULT_MIGRATIONS;
  let applied = 0;
  for (const file of queue) {
    const full = path.join(MIGRATIONS, path.basename(file));
    if (!fs.existsSync(full)) throw new Error(`Migration não encontrada: ${file}`);
    const sql = fs.readFileSync(full, "utf8");
    const state = info(remote, sql);
    const pending = planMigration(sql, state);
    if (!pending.length) {
      console.log(`${file} (${remote ? "remoto" : "local"}): já aplicada, nada pendente`);
      continue;
    }
    console.log(`${file} (${remote ? "remoto" : "local"}): ${pending.length} comando(s) pendentes`);
    const result = d1({ remote, command: pending.join(";\n") });
    applied += pending.length;
    console.log(`${file}: ${pending.length} comandos aplicados`);
    console.log(JSON.stringify(result.meta ?? {}).slice(0, 300));
    const left = planMigration(sql, info(remote, sql));
    if (left.length) throw new Error(`${file}: comandos ainda pendentes após aplicar: ${left.length}`);
  }
  console.log(`migrations ${remote ? "remotas" : "locais"} concluídas: ${applied} comando(s)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message.includes("Command failed") ? "Falha ao executar no D1. Confira as credenciais e tente novamente." : error.message);
    process.exit(1);
  });
}
