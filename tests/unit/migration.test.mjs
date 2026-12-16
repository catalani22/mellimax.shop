import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { columnsOf, missingColumns, splitStatements, statementsToRun } from "../../scripts/migrate.mjs";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const SCHEMA = read("db/schema.sql");
const MIGRATION = read("db/migrations/0008_checkout_real.sql");
const NEW_COLUMNS = ["payment_status", "payment_provider_id", "payment_txid", "payment_url", "payment_payload", "discount_brl"];
const OLD_ORDERS_TAIL = `  shipped_at TEXT,\n  payment_status TEXT NOT NULL DEFAULT '',\n  payment_provider_id TEXT,\n  payment_txid TEXT,\n  payment_url TEXT,\n  payment_payload TEXT NOT NULL DEFAULT '',\n  discount_brl REAL NOT NULL DEFAULT 0\n);\n`;
const NEW_INDEX = "CREATE INDEX IF NOT EXISTS idx_orders_awaiting_method ON orders(status, payment_method, created_at);\n";

const oldSchema = () => {
  assert.equal(SCHEMA.split(OLD_ORDERS_TAIL).length, 2);
  const sql = SCHEMA.replace(OLD_ORDERS_TAIL, "  shipped_at TEXT\n);\n").replace(NEW_INDEX, "");
  assert.equal(sql.includes("idx_orders_awaiting_method"), false);
  return sql;
};

const open = (schema) => {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  db.exec(schema);
  return db;
};
const info = (db) => ({ orders: db.prepare("PRAGMA table_info(orders)").all().map((row) => row.name) });
const apply = (db) => {
  if (!missingColumns(MIGRATION, columnsOf(info(db))).length) return;
  for (const statement of statementsToRun(MIGRATION, columnsOf(info(db)))) db.exec(`${statement};`);
};
const expectedColumns = ["orders.payment_status", "orders.payment_provider_id", "orders.payment_txid", "orders.payment_url", "orders.payment_payload", "orders.discount_brl"];
const seed = (db) => {
  db.exec("INSERT INTO users (id, email, name, cpf, referral_code) VALUES (1, 'cliente@example.com', 'Cliente', '52998224725', 'REFAAAAA1')");
  db.exec("INSERT INTO orders (id, user_id, cpf, status, payment_method, subtotal_brl, total_brl, tracking_code) VALUES (1, 1, '52998224725', 'pending', 'pix', 100, 100, '')");
  db.exec("INSERT INTO orders (id, user_id, cpf, status, payment_method, subtotal_brl, total_brl, paid_at) VALUES (2, 1, '52998224725', 'paid', 'pix', 50, 50, '2026-01-01 10:00:00')");
};

test("migration 0008: acrescenta as colunas de pagamento sem perder dados e converte o status antigo", () => {
  const db = open(oldSchema());
  seed(db);
  const before = columnsOf(info(db)).orders;
  for (const column of NEW_COLUMNS) assert.equal(before.includes(column), false, column);
  assert.deepEqual(missingColumns(MIGRATION, columnsOf(info(db))), expectedColumns);

  apply(db);
  const after = columnsOf(info(db)).orders;
  for (const column of NEW_COLUMNS) assert.equal(after.includes(column), true, column);
  assert.deepEqual(missingColumns(MIGRATION, columnsOf(info(db))), []);
  assert.equal(after.length, before.length + NEW_COLUMNS.length);
  assert.deepEqual(
    db.prepare("SELECT id, status, payment_status, payment_provider_id, payment_txid, payment_url, payment_payload, discount_brl, total_brl, tracking_code FROM orders ORDER BY id").all().map((row) => ({ ...row })),
    [
      { id: 1, status: "awaiting_payment", payment_status: "", payment_provider_id: null, payment_txid: null, payment_url: null, payment_payload: "", discount_brl: 0, total_brl: 100, tracking_code: "" },
      { id: 2, status: "paid", payment_status: "", payment_provider_id: null, payment_txid: null, payment_url: null, payment_payload: "", discount_brl: 0, total_brl: 50, tracking_code: "" },
    ],
  );
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_orders_awaiting_method'").get());
});

test("migration 0008: idempotente, aplicar de novo não erro nem altera o esquema ou os dados", () => {
  const db = open(oldSchema());
  seed(db);
  apply(db);
  const snapshot = JSON.stringify({ columns: info(db), rows: db.prepare("SELECT * FROM orders ORDER BY id").all() });
  assert.deepEqual(missingColumns(MIGRATION, columnsOf(info(db))), []);
  apply(db);
  apply(db);
  assert.equal(JSON.stringify({ columns: info(db), rows: db.prepare("SELECT * FROM orders ORDER BY id").all() }), snapshot);

  const fresh = open(SCHEMA);
  seed(fresh);
  assert.equal(fresh.prepare("SELECT status FROM orders WHERE id = 1").get().status, "pending");
  assert.deepEqual(missingColumns(MIGRATION, columnsOf(info(fresh))), []);
  apply(fresh);
  apply(fresh);
  assert.equal(fresh.prepare("SELECT status FROM orders WHERE id = 1").get().status, "pending");
  assert.throws(() => splitStatements(MIGRATION).forEach((statement) => fresh.exec(`${statement};`)), /duplicate column name: payment_status/);
  const partial = open(oldSchema());
  seed(partial);
  partial.exec("ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT '';");
  assert.deepEqual(missingColumns(MIGRATION, columnsOf(info(partial))), expectedColumns.slice(1));
  apply(partial);
  assert.deepEqual(missingColumns(MIGRATION, columnsOf(info(partial))), []);
  assert.deepEqual(columnsOf(info(partial)).orders, columnsOf(info(db)).orders);
  assert.equal(partial.prepare("SELECT status FROM orders WHERE id = 1").get().status, "awaiting_payment");
  assert.deepEqual(statementsToRun(MIGRATION, columnsOf(info(fresh))).filter((statement) => statement.startsWith("ALTER TABLE")), []);
  assert.deepEqual(statementsToRun(MIGRATION, columnsOf(info(db))).filter((statement) => statement.startsWith("ALTER TABLE")), []);
});

test("migration 0008: todo ALTER ADD COLUMN existe no schema.sql e o divisor de comandos ignora comentários", () => {
  const alters = splitStatements(MIGRATION).filter((statement) => statement.startsWith("ALTER TABLE orders ADD COLUMN"));
  assert.deepEqual(
    alters.map((statement) => statement.split(" ")[5]),
    NEW_COLUMNS,
  );
  const ordersTable = SCHEMA.slice(SCHEMA.indexOf("CREATE TABLE IF NOT EXISTS orders ("), SCHEMA.indexOf("CREATE INDEX IF NOT EXISTS idx_orders_user"));
  for (const column of NEW_COLUMNS) assert.ok(new RegExp(`^  ${column} `, "m").test(ordersTable), column);
  assert.deepEqual(splitStatements(";\n  -- comentario\nUPDATE orders SET status = 'awaiting_payment' WHERE status = 'pending';\n\nCREATE INDEX IF NOT EXISTS a ON orders(id); ;"), ["UPDATE orders SET status = 'awaiting_payment' WHERE status = 'pending'", "CREATE INDEX IF NOT EXISTS a ON orders(id)"]);
  assert.deepEqual(columnsOf({ Orders: [{ name: "ID" }, { name: "status" }] }), { orders: ["id", "status"] });
  assert.deepEqual(columnsOf({}), {});
});
