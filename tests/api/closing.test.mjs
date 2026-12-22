import test from "node:test";
import assert from "node:assert/strict";
import { onRequest as middleware } from "../../functions/api/admin/_middleware.js";
import * as closingRoute from "../../functions/api/admin/fechamento.js";
import { FIRST_MONTH, METHOD_LABELS, MONTH_PATTERN, brasiliaMonth, buildClosing, csvCell, csvDocument, localTime, monthBounds, refundedAt } from "../../functions/api/_lib/closing.js";
import { crc32, parseZip, zipStore } from "../../functions/api/_lib/zip.js";
import * as loginRoute from "../../functions/api/admin/login.js";
import { get, post, setup } from "../helpers/harness.mjs";

const TOKEN = "chave-admin-dos-testes-0123456789abcdef";
const CPF = "52998224725";
const NOW = new Date("2026-12-22T12:00:00Z");
const ADDRESS = JSON.stringify({ fullName: "Ana Souza", cpf: CPF, cep: "01310000", city: "São Paulo", state: "SP" });
const addressOf = (name, city = "São Paulo") => JSON.stringify({ fullName: name, cpf: CPF, cep: "28.010-076", city, state: city === "Campos dos Goytacazes" ? "RJ" : "SP" });

const seed = (env) => {
  env.DB.prepare("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl) VALUES (1, 'BR-1', '1001', 'produto-1', 'Produto 1', 30, 100, 95)").run();
  env.DB.prepare("INSERT INTO users (id, email, name, cpf, referral_code) VALUES (1, 'ana@example.com', 'Ana Souza', ?, 'REFAAAAA1'), (2, 'bruno@example.com', 'Bruno; Costa', '15350946056', 'REFBBBBBB2')").bind(CPF).run();
};
const order = (env, { id, userId = 1, status = "paid", method = "pix_cora", paymentStatus = "paid", subtotal = 100, coupon = 0, pix = 0, total = null, paidAt = "2026-11-10 12:00:00", updatedAt = "2026-11-10 12:00:00", payload = "", txid = "", provider = "", couponCode = "", address = ADDRESS }) =>
  env.DB
    .prepare(
      "INSERT INTO orders (id, user_id, cpf, status, payment_method, payment_status, payment_provider_id, payment_txid, subtotal_brl, discount_genius_brl, discount_pix_brl, total_brl, coupon_code, paid_at, updated_at, payment_payload, shipping_address_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(id, userId, CPF, status, method, paymentStatus, provider, txid, subtotal, coupon, pix, total ?? Math.round((subtotal - coupon - pix) * 100) / 100, couponCode, paidAt, updatedAt, payload, address)
    .run();
const item = (env, orderId, sku, title, qty, unit) =>
  env.DB.prepare("INSERT INTO order_items (order_id, product_id, sku, title, qty, unit_price_brl, variant_label) VALUES (?, 1, ?, ?, ?, ?, '')").bind(orderId, sku, title, qty, unit).run();
const parseCsv = (line) => {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ";") {
      cells.push(cell);
      cell = "";
    } else cell += char;
  }
  cells.push(cell);
  return cells;
};
const rows = (document) => document.replace(/^\uFEFF/, "").split("\r\n").filter(Boolean).map(parseCsv);
const file = (closing, name) => closing.files.find((entry) => entry.name === name).data;

test("fechamento: mes valido, limites e datas no fuso de Brasilia", () => {
  assert.deepEqual(MONTH_PATTERN.exec("2026-01")?.[0], "2026-01");
  for (const bad of ["", "2026-13", "2026-1", "26-01", "2026/01", "2026-00", null, 202611]) assert.equal(MONTH_PATTERN.test(bad), false, String(bad));
  assert.deepEqual(monthBounds("2026-12", NOW), { month: "2026-12", from: "2026-12-01 03:00:00", to: "2027-01-01 03:00:00", periodLabel: "01/12/2026 a 31/12/2026" });
  assert.equal(monthBounds("2026-02", NOW).to, "2026-03-01 03:00:00");
  assert.equal(brasiliaMonth(new Date("2026-12-01T02:59:59Z")), "2026-11");
  assert.equal(brasiliaMonth(new Date("2026-12-01T03:00:00Z")), "2026-12");
  assert.throws(() => monthBounds("2026-13", NOW), /Informe o mês no formato AAAA-MM\./);
  assert.throws(() => monthBounds("", NOW), /Informe o mês no formato AAAA-MM\./);
  assert.throws(() => monthBounds("2027-01", NOW), /Mês fora do período permitido\./);
  assert.throws(() => monthBounds("2024-12", NOW), /Mês fora do período permitido\./);
  assert.equal(FIRST_MONTH, "2025-01");
  assert.equal(monthBounds("2026-12", NOW).month, "2026-12");
  assert.equal(localTime("2026-12-01 03:00:00"), "01/12/2026 00:00");
  assert.equal(localTime(""), "");
  assert.equal(localTime("lixo"), "lixo");
});

test("fechamento: csv com separador ponto e virgula, BOM, aspas e protecao contra formula", () => {
  assert.equal(csvCell("a;b"), '"a;b"');
  assert.equal(csvCell('diga "oi"'), '"diga ""oi"""');
  assert.equal(csvCell("=SOMA(A1)"), "'=SOMA(A1)");
  assert.equal(csvCell("-5"), "'-5");
  assert.equal(csvCell("+5521"), "'+5521");
  assert.equal(csvCell("@user"), "'@user");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(12.5), "12.5");
  assert.equal(csvDocument([["a", "b"], [1, "x;y"]]), "\uFEFFa;b\r\n1;\"x;y\"\r\n");
});

test("fechamento: pedidos pagos entram pelo mes do pagamento em Brasilia, com itens, resumo por meio, estornos e cancelamentos", async () => {
  const env = setup();
  await seed(env);
  await order(env, { id: 1, subtotal: 200, pix: 10, total: 190, paidAt: "2026-11-30 02:59:59", txid: "MMLX00000001", address: addressOf("+5521999999999") });
  await order(env, { id: 2, subtotal: 300, coupon: 30, total: 270, paidAt: "2026-12-01 02:59:59", couponCode: "GENIUS-1", method: "infinitepay", provider: "ip-2", address: addressOf("Ana; =SOMA", "Campos dos Goytacazes") });
  await item(env, 2, "BR-1", 'Fone "Bluetooth"', 2, 100);
  await item(env, 2, "BR-2", "Carregador USB", 1, 100);
  await order(env, { id: 3, userId: 2, subtotal: 100, total: 100, paidAt: "2026-12-01 03:00:00", method: "crypto_nowpayments", provider: "nw-3" });
  await item(env, 3, "CN-9", "Luminária LED", 1, 100);
  await order(env, { id: 4, userId: 2, subtotal: 500, total: 500, paidAt: "2026-10-05 12:00:00", status: "shipped" });
  await order(env, { id: 5, userId: 1, subtotal: 80, total: 80, paidAt: "2026-11-12 12:00:00", status: "cancelled", paymentStatus: "refunded", updatedAt: "2026-11-20 18:30:00", payload: JSON.stringify({ events: [{ status: "paid", at: "2026-11-12 12:00:05" }, { status: "refunded", at: "2026-11-20 18:29:00" }] }) });
  await order(env, { id: 6, userId: 1, subtotal: 90, total: 90, paidAt: "2026-09-02 12:00:00", status: "cancelled", paymentStatus: "refunded", updatedAt: "2026-11-28 09:00:00", payload: JSON.stringify({ events: [{ status: "refunded", at: "2026-11-28 08:59:00" }] }), method: "infinitepay", provider: "ip-6" });
  await order(env, { id: 7, userId: 1, status: "awaiting_payment", paymentStatus: "awaiting", subtotal: 50, total: 47.5, pix: 2.5, paidAt: null, updatedAt: "2026-11-18 10:00:00" });
  await order(env, { id: 8, userId: 1, status: "cancelled", paymentStatus: "cancelled", subtotal: 60, total: 60, paidAt: null, updatedAt: "2026-11-19 10:00:00", method: "infinitepay" });
  await order(env, { id: 9, userId: 1, status: "cancelled", paymentStatus: "cancelled", subtotal: 70, total: 70, paidAt: null, updatedAt: "2026-10-19 10:00:00" });

  const closing = await buildClosing(env.DB, "2026-11", { now: NOW });
  assert.equal(closing.month, "2026-11");
  assert.equal(closing.periodLabel, "01/11/2026 a 30/11/2026");
  assert.deepEqual(
    { ...closing.totals },
    {
      paidOrders: 3,
      paidItems: 3,
      subtotal: 580,
      couponDiscounts: 30,
      paymentDiscounts: 10,
      paidTotal: 540,
      refundsInMonth: 2,
      refundedTotal: 170,
      refundedPaidOrders: 1,
      refundedPaidTotal: 80,
      cancellationsInMonth: 1,
      netTotal: 370,
    },
  );
  assert.deepEqual(closing.byMethod, [
    { method: "pix_cora", label: METHOD_LABELS.pix_cora, orders: 2, subtotal: 280, total: 270, refunded: 1, refundedTotal: 80 },
    { method: "infinitepay", label: METHOD_LABELS.infinitepay, orders: 1, subtotal: 300, total: 270, refunded: 0, refundedTotal: 0 },
  ]);
  assert.deepEqual(
    closing.files.map((entry) => entry.name),
    ["README.txt", "resumo-por-meio.csv", "pedidos-pagos.csv", "itens-pagos.csv", "cancelamentos-estornos.csv"],
  );

  const orders = rows(file(closing, "pedidos-pagos.csv"));
  assert.deepEqual(orders[0], ["pedido", "data_pagamento", "meio_pagamento", "situacao", "subtotal_brl", "desconto_cupom_brl", "desconto_pagamento_brl", "total_brl", "cupom", "id_transacao", "cliente", "cpf", "email", "cep", "cidade", "uf", "itens"]);
  assert.equal(orders.length, 4);
  assert.deepEqual(orders[1].slice(0, 11), ["5", "12/11/2026 09:00", METHOD_LABELS.pix_cora, "estornado", "80,00", "0,00", "0,00", "80,00", "", "", "Ana Souza"]);
  assert.deepEqual(orders[2].slice(0, 11), ["1", "29/11/2026 23:59", METHOD_LABELS.pix_cora, "paid", "200,00", "0,00", "10,00", "190,00", "", "MMLX00000001", "'+5521999999999"]);
  assert.deepEqual(orders[3].slice(0, 10), ["2", "30/11/2026 23:59", METHOD_LABELS.infinitepay, "paid", "300,00", "30,00", "0,00", "270,00", "GENIUS-1", "ip-2"]);
  assert.deepEqual(orders[3].slice(10), ["Ana; =SOMA", CPF, "ana@example.com", "28.010-076", "Campos dos Goytacazes", "RJ", "2x Fone \"Bluetooth\" | 1x Carregador USB"]);

  const items = rows(file(closing, "itens-pagos.csv"));
  assert.deepEqual(items, [
    ["pedido", "data_pagamento", "sku", "produto", "variacao", "sku_variacao", "quantidade", "valor_unitario_brl", "valor_total_brl"],
    ["2", "30/11/2026 23:59", "BR-1", 'Fone "Bluetooth"', "", "", "2", "100,00", "200,00"],
    ["2", "30/11/2026 23:59", "BR-2", "Carregador USB", "", "", "1", "100,00", "100,00"],
  ]);

  const summary = rows(file(closing, "resumo-por-meio.csv"));
  assert.equal(summary.length, 4);
  assert.deepEqual(summary[3], ["TOTAL", "3", "580,00", "30,00", "10,00", "540,00", "1", "80,00"]);
  assert.deepEqual(summary[1].slice(0, 6), [METHOD_LABELS.pix_cora, "2", "280,00", "0,00", "10,00", "270,00"]);

  const closed = rows(file(closing, "cancelamentos-estornos.csv"));
  assert.deepEqual(
    closed.map((row) => [row[0], row[1], row[2], row[4], row[6]]),
    [
      ["tipo", "pedido", "data", "valor_brl", "id_transacao"],
      ["cancelamento_nao_pago", "8", "19/11/2026 07:00", "0,00", ""],
      ["estorno", "5", "20/11/2026 15:29", "80,00", ""],
      ["estorno", "6", "28/11/2026 05:59", "90,00", "ip-6"],
    ],
  );
  assert.equal(closed[1][5], "");
  assert.equal(closed[2][5], "12/11/2026 09:00");

  const readme = file(closing, "README.txt");
  for (const line of ["FECHAMENTO CONTABIL 2026-11 - MeLLi Max Shop", "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA", "Pedidos pagos no periodo: 3 (3 itens)", "Total pago no periodo: R$ 540,00", "Estornos ocorridos no periodo: 2 pedido(s), R$ 170,00", "Cancelamentos de pedidos nao pagos no periodo: 1", "Receita liquida do periodo (total pago menos estornos do periodo): R$ 370,00", `${METHOD_LABELS.pix_cora}: 2 pedido(s), R$ 270,00`, "5. As taxas cobradas pelas operadoras"]) {
    assert.equal(readme.includes(line), true, line);
  }
  assert.equal(/cust|lucro|margem|multiplicador/i.test(readme), false);

  const december = await buildClosing(env.DB, "2026-12", { now: NOW });
  assert.equal(december.totals.paidOrders, 1);
  assert.equal(december.totals.paidTotal, 100);
  assert.deepEqual(december.byMethod.map((entry) => entry.method), ["crypto_nowpayments"]);

  const empty = await buildClosing(env.DB, "2026-07", { now: NOW });
  assert.deepEqual({ ...empty.totals }, { paidOrders: 0, paidItems: 0, subtotal: 0, couponDiscounts: 0, paymentDiscounts: 0, paidTotal: 0, refundsInMonth: 0, refundedTotal: 0, refundedPaidOrders: 0, refundedPaidTotal: 0, cancellationsInMonth: 0, netTotal: 0 });
  assert.deepEqual(empty.byMethod, []);
  assert.equal(rows(file(empty, "pedidos-pagos.csv")).length, 1);
  assert.equal(file(empty, "README.txt").includes("Nenhum pedido pago no periodo."), true);
  assert.equal(refundedAt({ payment_payload: "nope" }), "");
  assert.equal(refundedAt({ payment_payload: JSON.stringify({ events: [{ status: "paid" }] }) }), "");
});

test("fechamento: endpoint exige sessao do painel, devolve resumo em JSON e o zip fechamento-AAAA-MM.zip com 5 arquivos validos", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  await seed(env);
  await order(env, { id: 1, subtotal: 100, total: 100, paidAt: "2026-11-10 12:00:00" });
  const gate = async (path) => {
    let passed = 0;
    const response = await middleware({ request: get(path), env, next: async () => (passed++, new Response("ok")) });
    return { status: response.status, passed };
  };
  assert.deepEqual(await gate("/api/admin/fechamento?mes=2026-11"), { status: 401, passed: 0 });

  const login = await loginRoute.onRequestPost({ request: post("/api/admin/login", { token: TOKEN }), env });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie().find((value) => value.startsWith("mx_admin=")).split(";")[0];
  const call = (query) => closingRoute.onRequestGet({ request: get(`/api/admin/fechamento${query}`, { cookie }), env });

  for (const [query, status, message] of [
    ["", 400, "Informe o mês no formato AAAA-MM."],
    ["?mes=2026-11-01", 400, "Informe o mês no formato AAAA-MM."],
    ["?mes=2031-01", 400, "Mês fora do período permitido."],
    ["?mes=2026-10&formato=pdf", 400, "Formato inválido."],
  ]) {
    const response = await call(query);
    assert.equal(response.status, status, query);
    assert.deepEqual(await response.json(), { error: message });
  }

  const summary = await call("?mes=2026-11");
  assert.equal(summary.status, 200);
  const body = await summary.json();
  assert.equal(body.closing.month, "2026-11");
  assert.equal(body.closing.totals.paidTotal, 100);
  assert.equal("files" in body.closing, false);

  const zipped = await call("?mes=2026-11&formato=zip");
  assert.equal(zipped.status, 200);
  assert.equal(zipped.headers.get("content-type"), "application/zip");
  assert.equal(zipped.headers.get("content-disposition"), 'attachment; filename="fechamento-2026-11.zip"');
  assert.equal(zipped.headers.get("cache-control"), "no-store");
  const entries = parseZip(new Uint8Array(await zipped.arrayBuffer()));
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ["README.txt", "resumo-por-meio.csv", "pedidos-pagos.csv", "itens-pagos.csv", "cancelamentos-estornos.csv"],
  );
  for (const entry of entries) assert.equal(entry.crc, crc32(entry.data), entry.name);
  assert.equal(new TextDecoder().decode(entries[2].data).split("\r\n")[1].startsWith("1;10/11/2026 09:00;Pix (Cora);paid;100,00"), true);
  assert.equal(new TextDecoder().decode(entries[0].data).includes("Total pago no periodo: R$ 100,00"), true);
});

test("zip: pacote sem compressao com nomes em UTF-8, CRC e leitura de volta", () => {
  const bytes = zipStore([{ name: "a.txt", data: "olá" }, { name: "pasta/b.csv", data: new TextEncoder().encode("x;y\r\n") }], { now: new Date("2026-12-22T15:04:05Z") });
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const entries = parseZip(bytes);
  assert.deepEqual(entries.map((entry) => entry.name), ["a.txt", "pasta/b.csv"]);
  assert.deepEqual(entries.map((entry) => new TextDecoder().decode(entry.data)), ["olá", "x;y\r\n"]);
  assert.equal(entries[0].crc, crc32("olá"));
  assert.equal(crc32("123456789"), 0xcbf43926);
  assert.deepEqual(parseZip(zipStore([])), []);
});
