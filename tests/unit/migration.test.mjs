import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { columnsOf, missingColumns, planMigration, splitStatements, statementsToRun } from "../../scripts/migrate.mjs";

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
const info = (db) => ({ orders: db.prepare("PRAGMA table_info(orders)").all().map((row) => row.name), order_items: db.prepare("PRAGMA table_info(order_items)").all().map((row) => row.name), products: db.prepare("PRAGMA table_info(products)").all().map((row) => row.name) });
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

const PRODUCT_MIGRATIONS = ["0009_produtos_conteudo.sql", "0010_variacoes_pedidos.sql"];
const NEW_PRODUCT_COLUMNS = ["brand", "mpn", "gtin", "identifier_exists", "ships_from_country", "shipping_label", "google_product_category", "variants_json"];
const NEW_ITEM_COLUMNS = ["variant_label", "variant_sku"];
const beforeFatia17 = () => {
  let sql = SCHEMA;
  for (const column of NEW_PRODUCT_COLUMNS) sql = sql.replace(new RegExp(`^  ${column} [^\n]*\n`, "m"), "");
  sql = sql.replace("  variant_sku TEXT NOT NULL DEFAULT '',\n);", "  variant_sku TEXT NOT NULL DEFAULT ''\n);");
  sql = sql.replace("  supplier_url TEXT NOT NULL DEFAULT '',\n  variant_label TEXT NOT NULL DEFAULT '',\n  variant_sku TEXT NOT NULL DEFAULT ''\n);", "  supplier_url TEXT NOT NULL DEFAULT ''\n);");
  return sql;
};

test("migrations 0009 e 0010: acrescentam conteúdo, feed e variações sem perder dados e são idempotentes", () => {
  const old = beforeFatia17();
  const oldItems = old.slice(old.indexOf("CREATE TABLE IF NOT EXISTS order_items ("), old.indexOf("CREATE INDEX IF NOT EXISTS idx_order_items_order"));
  for (const column of NEW_PRODUCT_COLUMNS) assert.equal(new RegExp(`^  ${column} `, "m").test(old), false, column);
  for (const column of NEW_ITEM_COLUMNS) assert.equal(new RegExp(`^  ${column} `, "m").test(oldItems), false, column);
  const db = open(old);
  db.exec("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, delivery_days, cost_brl, price_brl, pix_price_brl, origin_badge) VALUES (1, 'CN-1', '1', 'p-1', 'Produto', '12 a 22 dias úteis', 10, 79.9, 75.91, 'CN')");
  db.exec("INSERT INTO users (id, email, name, cpf, referral_code) VALUES (1, 'cliente@example.com', 'Cliente', '52998224725', 'REFAAAAA1')");
  db.exec("INSERT INTO orders (id, user_id, status, payment_method, subtotal_brl, total_brl) VALUES (1, 1, 'paid', 'pix_cora', 79.9, 75.91)");
  db.exec("INSERT INTO order_items (order_id, product_id, sku, title, qty, unit_price_brl) VALUES (1, 1, 'CN-1', 'Produto', 1, 79.9)");
  for (const file of PRODUCT_MIGRATIONS) {
    const sql = read(`db/migrations/${file}`);
    const pending = planMigration(sql, columnsOf(info(db)));
    assert.ok(pending.length >= 2, file);
    for (const statement of pending) db.exec(`${statement};`);
    assert.deepEqual(planMigration(sql, columnsOf(info(db))), [], `${file} precisa ser idempotente`);
  }
  const products = columnsOf(info(db)).products;
  for (const column of NEW_PRODUCT_COLUMNS) assert.equal(products.includes(column), true, column);
  assert.deepEqual(
    { ...db.prepare("SELECT sku, price_brl, pix_price_brl, brand, identifier_exists, ships_from_country, shipping_label, variants_json FROM products").get() },
    { sku: "CN-1", price_brl: 79.9, pix_price_brl: 75.91, brand: "", identifier_exists: 0, ships_from_country: "BR", shipping_label: "Nacional", variants_json: "" },
  );
  assert.deepEqual({ ...db.prepare("SELECT sku, variant_label, variant_sku FROM order_items").get() }, { sku: "CN-1", variant_label: "", variant_sku: "" });
  const fresh = open(SCHEMA);
  for (const file of PRODUCT_MIGRATIONS) assert.deepEqual(planMigration(read(`db/migrations/${file}`), columnsOf(info(fresh))), [], `${file} no esquema novo`);
  assert.equal(missingColumns(read("db/migrations/0009_produtos_conteudo.sql"), columnsOf(info(fresh))).length, 0);
});

test("runner de migrations: CREATE TABLE IF NOT EXISTS só roda quando a tabela não existe e roda junto com os comandos do mesmo arquivo", () => {
  const sql = "CREATE TABLE IF NOT EXISTS tokens (\n  id INTEGER PRIMARY KEY\n);\nCREATE INDEX IF NOT EXISTS idx_tokens ON tokens(id);\nALTER TABLE users ADD COLUMN token TEXT NOT NULL DEFAULT '';";
  assert.deepEqual(planMigration(sql, { columns: {}, tables: [] }), ["CREATE TABLE IF NOT EXISTS tokens (\n  id INTEGER PRIMARY KEY\n)", "CREATE INDEX IF NOT EXISTS idx_tokens ON tokens(id)", "ALTER TABLE users ADD COLUMN token TEXT NOT NULL DEFAULT ''"]);
  assert.deepEqual(planMigration(sql, { columns: {}, tables: ["Tokens", "users"] }), ["CREATE INDEX IF NOT EXISTS idx_tokens ON tokens(id)", "ALTER TABLE users ADD COLUMN token TEXT NOT NULL DEFAULT ''"]);
  assert.deepEqual(planMigration(sql, { columns: { users: ["token"] }, tables: ["tokens"] }), []);
  assert.deepEqual(planMigration("UPDATE products SET brand = '';", { columns: {}, tables: [] }), []);
});

test("migration 0011: cria password_resets apenas quando a tabela não existe e é idempotente", () => {
  const sql = read("db/migrations/0011_password_resets.sql");
  const statements = splitStatements(sql);
  assert.equal(statements.length, 2);
  assert.deepEqual(planMigration(sql, { columns: {}, tables: ["users", "orders"] }), statements);
  assert.deepEqual(planMigration(sql, { columns: {}, tables: ["users", "Password_Resets"] }), []);
  const fresh = open(SCHEMA);
  assert.deepEqual(
    { ...fresh.prepare("SELECT name, type, [notnull] AS required, dflt_value AS fallback FROM pragma_table_info('password_resets') WHERE name <> 'id'").get() },
    { name: "user_id", type: "INTEGER", required: 1, fallback: null },
  );
  fresh.exec("INSERT INTO users (id, email, name, password_hash, referral_code) VALUES (1, 'cliente@example.com', 'Cliente', 'hash', 'REFAAAAA1')");
  fresh.exec("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (1, 'abc', datetime('now', '+30 minutes'))");
  fresh.exec("DELETE FROM users WHERE id = 1");
  assert.equal(fresh.prepare("SELECT COUNT(*) AS total FROM password_resets").get().total, 0);
  assert.ok(fresh.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_password_resets_user'").get());
  assert.throws(() => fresh.exec("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (2, 'novo', datetime('now'))"), /FOREIGN KEY constraint failed/);
  assert.equal(fresh.prepare("SELECT COUNT(*) AS total FROM password_resets").get().total, 0);
});

test("migration 0012: acrescenta attribution_source nos pedidos com indice, sem perder dados e de forma idempotente", () => {
  const sql = read("db/migrations/0012_atribuicao_pedidos.sql");
  const statements = splitStatements(sql);
  assert.equal(statements.length, 2);
  assert.deepEqual(planMigration(sql, { columns: {}, tables: [] }), statements);
  const old = SCHEMA.replace("  attribution_source TEXT NOT NULL DEFAULT '',\n", "").replace("CREATE INDEX IF NOT EXISTS idx_orders_attribution ON orders(attribution_source, status);\n", "");
  assert.notEqual(old, SCHEMA);
  assert.equal(old.includes("attribution"), false);
  const db = open(old);
  db.exec("INSERT INTO users (id, email, name, cpf, referral_code) VALUES (1, 'cliente@example.com', 'Cliente', '52998224725', 'REFAAAAA1')");
  db.exec("INSERT INTO orders (id, user_id, cpf, status, payment_method, total_brl) VALUES (1, 1, '52998224725', 'paid', 'pix_cora', 100)");
  const pending = planMigration(sql, { columns: columnsOf(info(db)), tables: [] });
  assert.equal(pending.length, 2);
  for (const statement of pending) db.exec(`${statement};`);
  assert.deepEqual(planMigration(sql, { columns: columnsOf(info(db)), tables: [] }), []);
  assert.equal(db.prepare("SELECT id, attribution_source, total_brl FROM orders").get().attribution_source, "");
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_orders_attribution'").get());
  const fresh = open(SCHEMA);
  assert.deepEqual(planMigration(sql, { columns: columnsOf(info(fresh)), tables: [] }), []);
  assert.ok(new RegExp("^  attribution_source ", "m").test(SCHEMA));
});
