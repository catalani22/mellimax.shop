import test from "node:test";
import assert from "node:assert/strict";
import { createAdminSession, createSession, secretMatches } from "../../functions/api/_lib/auth.js";
import { ADMIN_COOKIE, ADMIN_SECONDS, ORDER_STATUSES, afterUpdate, dayStart, monthStart } from "../../functions/api/_lib/admin.js";
import { onRequest as middleware } from "../../functions/api/admin/_middleware.js";
import * as kpisRoute from "../../functions/api/admin/kpis.js";
import * as loginRoute from "../../functions/api/admin/login.js";
import * as logoutRoute from "../../functions/api/admin/logout.js";
import * as ordersRoute from "../../functions/api/admin/orders/index.js";
import * as payRoute from "../../functions/api/admin/orders/[id]/pay.js";
import * as cancelRoute from "../../functions/api/admin/orders/[id]/cancel.js";
import * as shipRoute from "../../functions/api/admin/orders/[id]/ship.js";
import * as ticketsRoute from "../../functions/api/admin/tickets/index.js";
import * as replyRoute from "../../functions/api/admin/tickets/[id]/reply.js";
import * as orderRoute from "../../functions/api/orders/[id].js";
import * as customerOrdersRoute from "../../functions/api/orders/index.js";
import { cpfFrom, get, post, setup } from "../helpers/harness.mjs";

const TOKEN = "chave-admin-dos-testes-0123456789abcdef";
const CPF = "52998224725";
const UNAVAILABLE = "Painel indisponível no momento.";
const stamp = (daysAgo = 0) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 19).replace("T", " ");
const shipping = (overrides = {}) => JSON.stringify({ fullName: "Ana Souza", cpf: CPF, birthDate: "1990-05-12", phone: "11988887777", cep: "01310000", street: "Avenida Paulista", number: "1000", complement: "apto 12", neighborhood: "Bela Vista", city: "São Paulo", state: "SP", ...overrides });

const user = (env, id, extra = {}) =>
  env.DB.prepare("INSERT INTO users (id, email, name, cpf, referral_code, created_at, referred_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, extra.email ?? `cliente${id}@example.com`, extra.name ?? `Cliente ${id}`, extra.cpf ?? cpfFrom(id), `REF${id}AAAA`, stamp(1), extra.referrer ?? null)
    .run();
const product = (env, id, extra = {}) =>
  env.DB.prepare("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl, supplier_url, images_json, origin_badge, active) VALUES (?, ?, ?, ?, ?, 30, 100, 95, ?, ?, ?, 1)")
    .bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, `Produto ${id}`, extra.supplierUrl ?? `https://supplier.example/${id}`, JSON.stringify([`https://img.example/${id}.jpg`]), extra.origin ?? "BR")
    .run();
const order = (env, { id, userId = 1, status = "awaiting_payment", total = 100, method = "pix_cora", paidAt = null, shippedAt = null, tracking = "", carrier = "", coupon = "", createdAt = stamp(), address = shipping() }) =>
  env.DB
    .prepare("INSERT INTO orders (id, user_id, cpf, status, payment_method, subtotal_brl, total_brl, coupon_code, paid_at, shipped_at, tracking_code, carrier, shipping_address_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, userId, CPF, status, method, total, total, coupon, paidAt, shippedAt, tracking, carrier, address, createdAt)
    .run();
const item = (env, orderId, productId, qty = 1) =>
  env.DB.prepare("INSERT INTO order_items (order_id, product_id, sku, title, qty, unit_price_brl, supplier_url) VALUES (?, ?, ?, ?, ?, 100, ?)")
    .bind(orderId, productId, `SKU-${productId}`, `Produto ${productId}`, qty, `https://snapshot.example/${productId}`)
    .run();
const ticket = (env, { id, userId = 1, orderId = null, status = "open", reply = "" }) =>
  env.DB.prepare("INSERT INTO tickets (id, order_id, user_id, subject, message, status, admin_reply, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, orderId, userId, `Assunto ${id}`, `Mensagem ${id}`, status, reply, stamp(1), stamp(1))
    .run();

const login = (env, body = { token: TOKEN }) => loginRoute.onRequestPost({ request: post("/api/admin/login", body), env });
const adminOf = async (env) => {
  const response = await login(env);
  assert.equal(response.status, 200, await response.clone().text());
  return response.headers.getSetCookie().find((value) => value.startsWith(`${ADMIN_COOKIE}=`)).split(";")[0];
};
let adminCookie = "";
const getRoute = (route, env, path, cookie = adminCookie) => route({ request: get(path, { cookie }), env });
const postRoute = (route, env, path, body, params, cookie = adminCookie) => route({ request: post(path, body, { cookie }), env, params });
const gate = async (env, path, options = {}) => {
  let passed = 0;
  const response = await middleware({ request: get(path, options), env, next: async () => (passed++, new Response("ok")) });
  const raw = await response.text();
  return { status: response.status, body: response.headers.get("content-type")?.includes("json") ? JSON.parse(raw) : raw, passed };
};

test("admin: sem ADMIN_SECRET_TOKEN configurado todo acesso e bloqueado com 503 controlado", async () => {
  for (const env of [setup(), setup({ ADMIN_SECRET_TOKEN: "" }), setup({ ADMIN_SECRET_TOKEN: "curto" }), setup({ ADMIN_SECRET_TOKEN: " ".repeat(40) }), setup({ ADMIN_SECRET_TOKEN: TOKEN, AUTH_SECRET: "curto" })]) {
    for (const path of ["/api/admin/kpis", "/api/admin/orders", "/api/admin/login"]) {
      const result = await gate(env, path);
      assert.equal(result.status, 503, `${path}: ${JSON.stringify(result.body)}`);
      assert.equal(result.body.error, UNAVAILABLE);
      assert.equal(result.passed, 0);
    }
    const response = await login(env);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: UNAVAILABLE });
  }
  assert.deepEqual(ORDER_STATUSES, ["awaiting_payment", "paid", "shipped", "delivered", "cancelled"]);
});

test("admin: login aceita a chave, emite cookie HttpOnly e recusa chave errada com limite", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  const wrong = await login(env, { token: "nao-e-a-chave" });
  assert.equal(wrong.status, 401);
  assert.equal((await wrong.json()).error, "Chave de acesso incorreta.");
  assert.equal(wrong.headers.get("set-cookie"), null);
  assert.equal((await login(env, { token: "x".repeat(600) })).status, 401);
  assert.equal((await login(env, {})).status, 401);
  assert.equal((await loginRoute.onRequestPost({ request: new Request("https://mellimax.shop/api/admin/login", { method: "POST", body: "token=x" }), env })).status, 415);

  const ok = await login(env, { token: `  ${TOKEN}  ` });
  assert.equal(ok.status, 200, await ok.clone().text());
  assert.deepEqual(await ok.json(), { ok: true });
  const cookie = ok.headers.getSetCookie()[0];
  assert.match(cookie, /^mx_admin=[\w-]+\.[\w-]+\.[\w-]+;/);
  for (const flag of ["Path=/api/admin", "Max-Age=28800", "SameSite=Strict", "HttpOnly", "Secure"]) assert.ok(cookie.includes(`${flag};`) || cookie.endsWith(flag), flag);
  assert.equal(ADMIN_SECONDS, 28800);

  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await login(env, { token: "errada" })).status, 401);
  const blocked = await login(env);
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error, /Muitas tentativas/);
  assert.equal((await loginRoute.onRequestPost({ request: post("/api/admin/login", { token: TOKEN }), env: setup({ ADMIN_SECRET_TOKEN: TOKEN }) })).status, 200);
  assert.ok(await secretMatches("abc", "abc"));
  assert.ok(!(await secretMatches("abc", "abd")));
  assert.ok(!(await secretMatches("", "a".repeat(300))));
});

test("admin: middleware so libera sessao admin valida ou Bearer correto", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  adminCookie = await adminOf(env);
  const customer = `mm_session=${await createSession(env.AUTH_SECRET, 7, 0)}`;

  assert.deepEqual(await gate(env, "/api/admin/kpis"), { status: 401, body: { error: "Acesso restrito." }, passed: 0 });
  assert.equal((await gate(env, "/api/admin/orders", { cookie: customer })).status, 401);
  assert.equal((await gate(env, "/api/admin/tickets", { cookie: `mx_session=${customer.slice("mm_session=".length)}` })).status, 401);
  assert.equal((await gate(env, "/api/admin/orders/1/ship", { cookie: `mx_admin=${customer.slice("mm_session=".length)}` })).status, 401);
  assert.equal((await gate(env, "/api/admin/orders/1/ship", { cookie: `${ADMIN_COOKIE}=a.b.c%$` })).status, 401);
  assert.equal((await gate(env, "/api/admin/orders/1/ship", { cookie: `${ADMIN_COOKIE}=${"A".repeat(1500)}.B.C` })).status, 401);
  const stale = await middleware({ request: get("/api/admin/kpis", { cookie: `${ADMIN_COOKIE}=a.b.c` }), env, next: async () => new Response("ok") });
  assert.match(stale.headers.get("set-cookie"), /^mx_admin=; Path=\/api\/admin; Max-Age=0;/);

  for (const path of ["/api/admin/kpis", "/api/admin/orders", "/api/admin/orders/12/ship", "/api/admin/tickets/3/reply"]) {
    assert.equal((await gate(env, path, { cookie: adminCookie })).passed, 1, path);
    assert.equal((await gate(env, path, { headers: { Authorization: `Bearer ${TOKEN}` } })).passed, 1, path);
  }
  assert.equal((await gate(env, "/api/admin/login")).passed, 1);
  assert.equal((await gate(env, "/api/admin/logout")).passed, 1);
  assert.equal((await gate(env, "/api/admin/kpis", { headers: { Authorization: "Bearer errada" } })).status, 401);
  const foreign = await createAdminSession("outra-chave-de-assinatura-0123456789abcdef", 3600);
  assert.equal((await gate(env, "/api/admin/kpis", { cookie: `mx_admin=${foreign}` })).status, 401);
  const expired = await createAdminSession(env.AUTH_SECRET, -1);
  assert.equal((await gate(env, "/api/admin/kpis", { cookie: `mx_admin=${expired}` })).status, 401);

  for (let attempt = 0; attempt < 29; attempt++) assert.equal((await gate(env, "/api/admin/kpis", { headers: { Authorization: "Bearer errada" } })).status, 401);
  const limited = await gate(env, "/api/admin/kpis", { headers: { Authorization: `Bearer ${TOKEN}` } });
  assert.equal(limited.status, 429);
  assert.equal(limited.passed, 0);

  const customerRoute = await orderRoute.onRequestGet({ request: get("/api/orders/1", { cookie: adminCookie }), env, params: { id: "1" } });
  assert.equal(customerRoute.status, 401);
  const left = await logoutRoute.onRequestPost({ request: post("/api/admin/logout", {}, { cookie: adminCookie }), env });
  assert.match(left.headers.get("set-cookie"), /^mx_admin=; Path=\/api\/admin; Max-Age=0; SameSite=Strict; HttpOnly/);
  assert.equal((await left.json()).ok, true);
});

test("admin: kpis de faturamento em horario de Brasilia, ticket medio e contagem por status", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  adminCookie = await adminOf(env);
  await user(env, 1);
  await product(env, 1);
  await order(env, { id: 1, status: "paid", total: 100, paidAt: stamp() });
  await order(env, { id: 2, status: "shipped", total: 200, paidAt: stamp(), shippedAt: stamp(), tracking: "JTBR1", carrier: "J&T Express" });
  await order(env, { id: 3, status: "delivered", total: 50, paidAt: stamp() });
  await order(env, { id: 4, status: "awaiting_payment", total: 10 });
  await order(env, { id: 5, status: "cancelled", total: 20 });
  await order(env, { id: 6, status: "paid", total: 500, paidAt: stamp(40) });
  await order(env, { id: 7, status: "paid", total: 70, paidAt: null });
  await ticket(env, { id: 1 });
  await ticket(env, { id: 2, orderId: 1 });
  await ticket(env, { id: 3, status: "closed" });

  const response = await getRoute(kpisRoute.onRequestGet, env, "/api/admin/kpis");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    kpis: {
      revenueToday: 420,
      ordersToday: 4,
      revenueMonth: 420,
      ordersMonth: 4,
      averageTicket: 105,
      byStatus: { awaiting_payment: 1, paid: 3, shipped: 1, delivered: 1, cancelled: 1 },
      awaitingByMethod: { pix_cora: 1, infinitepay: 0, crypto_nowpayments: 0 },
      openTickets: 2,
      attribution: [{ source: "Sem resposta", orders: 5, revenue: 920 }],
    },
  });

  assert.equal(dayStart(new Date("2026-12-05T02:59:59Z")).toISOString(), "2026-12-04T03:00:00.000Z");
  assert.equal(dayStart(new Date("2026-12-05T03:00:00Z")).toISOString(), "2026-12-05T03:00:00.000Z");
  assert.equal(monthStart(new Date("2026-12-31T23:30:00Z")).toISOString(), "2026-12-01T03:00:00.000Z");
  assert.equal(monthStart(new Date("2027-01-01T02:00:00Z")).toISOString(), "2026-12-01T03:00:00.000Z");

  const empty = await getRoute(kpisRoute.onRequestGet, setup({ ADMIN_SECRET_TOKEN: TOKEN }), "/api/admin/kpis");
  assert.deepEqual((await empty.json()).kpis, { revenueToday: 0, ordersToday: 0, revenueMonth: 0, ordersMonth: 0, averageTicket: 0, byStatus: { awaiting_payment: 0, paid: 0, shipped: 0, delivered: 0, cancelled: 0 }, awaitingByMethod: { pix_cora: 0, infinitepay: 0, crypto_nowpayments: 0 }, openTickets: 0, attribution: [] });
});

test("admin: lista pedidos com filtro por status e busca por id, nome, CPF ou e-mail", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  adminCookie = await adminOf(env);
  await user(env, 1, { email: "ana.souza@example.com" });
  await user(env, 2, { name: "Bruno Costa", email: "bruno@example.com" });
  await user(env, 3, { name: "Carla Dias", email: "carla@example.com" });
  await product(env, 1);
  await product(env, 2, { supplierUrl: "", origin: "CN" });
  await order(env, { id: 1, status: "paid", paidAt: stamp(), tracking: "", carrier: "", address: shipping({ complement: "" }) });
  await order(env, { id: 2, status: "awaiting_payment", userId: 2, method: "infinitepay", total: 250, address: shipping({ fullName: "Bruno Costa" }) });
  await order(env, { id: 3, userId: 3, status: "cancelled", total: 30, address: shipping({ fullName: "Carla Dias_100%_fim" }) });
  await item(env, 1, 1, 2);
  await item(env, 1, 2, 1);
  await item(env, 2, 2, 3);
  await order(env, { id: 4, userId: 2, status: "paid", paidAt: stamp(), address: shipping({ fullName: "Bruno Costa" }) });

  const all = await getRoute(ordersRoute.onRequestGet, env, "/api/admin/orders");
  assert.equal(all.status, 200);
  const { orders } = await all.json();
  assert.deepEqual(
    orders.map((entry) => entry.id),
    [4, 3, 2, 1],
  );
  assert.deepEqual(orders[3], {
    id: 1,
    status: "paid",
    paymentMethod: "pix_cora",
    paymentStatus: "",
    paymentTxid: "",
    paymentUrl: "",
    paymentProviderId: "",
    subtotal: 100,
    couponDiscount: 0,
    paymentDiscount: 0,
    total: 100,
    couponCode: "",
    attributionSource: "",
    createdAt: orders[3].createdAt,
    paidAt: orders[3].paidAt,
    shippedAt: null,
    trackingCode: "",
    carrier: "",
    customer: { email: "ana.souza@example.com", fullName: "Ana Souza", cpf: CPF, birthDate: "1990-05-12", phone: "11988887777", cep: "01310000", street: "Avenida Paulista", number: "1000", complement: "", neighborhood: "Bela Vista", city: "São Paulo", state: "SP" },
    items: [
      { productId: 1, sku: "SKU-1", title: "Produto 1", qty: 2, unitPrice: 100, total: 200, variantLabel: "", variantSku: "", supplierUrl: "https://supplier.example/1", image: "https://img.example/1.jpg", origin: "BR" },
      { productId: 2, sku: "SKU-2", title: "Produto 2", qty: 1, unitPrice: 100, total: 100, variantLabel: "", variantSku: "", supplierUrl: "https://snapshot.example/2", image: "https://img.example/2.jpg", origin: "CN" },
    ],
  });
  assert.equal(orders[2].customer.email, "bruno@example.com");
  assert.equal(orders[2].items[0].total, 300);
  assert.equal(orders[0].status, "paid");

  const list = async (query) => (await getRoute(ordersRoute.onRequestGet, env, `/api/admin/orders${query}`)).json().then((data) => data.orders.map((entry) => entry.id));
  assert.deepEqual(await list("?status=awaiting_payment"), [2]);
  assert.deepEqual(await list("?status=awaiting_payment&method=infinitepay"), [2]);
  assert.deepEqual(await list("?method=infinitepay"), [2]);
  assert.deepEqual(await list("?method=pix_cora"), [4, 3, 1]);
  assert.deepEqual(await list("?method=crypto_nowpayments"), []);
  assert.equal((await getRoute(ordersRoute.onRequestGet, env, "/api/admin/orders?method=boleto")).status, 400);
  assert.deepEqual(await list("?status=cancelled"), [3]);
  assert.deepEqual(await list("?status=shipped"), []);
  assert.deepEqual(await list("?status=paid"), [1, 4]);
  assert.deepEqual(await list("?status=paid&q="), [1, 4]);
  assert.deepEqual(await list("?status=paid&q=ana"), [1]);
  assert.equal((await getRoute(ordersRoute.onRequestGet, env, "/api/admin/orders?status=qualquer")).status, 400);
  assert.deepEqual(await list("?q=souza"), [1]);
  assert.deepEqual(await list("?q=ANA"), [1]);
  assert.deepEqual(await list("?q=carla"), [3]);
  assert.deepEqual(await list("?q=52998"), [4, 3, 2, 1]);
  assert.deepEqual(await list("?q=2"), [2]);
  assert.deepEqual(await list("?q=bruno@"), [4, 2]);
  assert.deepEqual(await list("?q=status=1"), []);
  assert.deepEqual(await list("?q=" + encodeURIComponent("%_")), [3]);
  assert.deepEqual(await list("?q=nao-existe"), []);
  assert.deepEqual(await list("?status=paid&q=bruno"), [4]);
});

test("admin: despachar exige pedido pago e grava rastreio, transportadora e data", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  adminCookie = await adminOf(env);
  await user(env, 1);
  await product(env, 1);
  await order(env, { id: 1, status: "awaiting_payment" });
  await order(env, { id: 2, status: "paid", paidAt: stamp() });
  await order(env, { id: 3, status: "cancelled" });
  await order(env, { id: 4, status: "delivered", paidAt: stamp(), shippedAt: stamp() });
  await item(env, 2, 1, 1);

  const ship = (id, body) => postRoute(shipRoute.onRequestPost, env, `/api/admin/orders/${id}/ship`, body, { id: String(id) });
  for (const [body, message] of [
    [{}, "código de rastreio"],
    [{ trackingCode: "AB", carrier: "Correios" }, "código de rastreio"],
    [{ trackingCode: "ABCD<script>", carrier: "Correios" }, "código de rastreio"],
    [{ trackingCode: "A".repeat(61), carrier: "Correios" }, "código de rastreio"],
    [{ trackingCode: "JTBR123456", carrier: "" }, "transportadora"],
    [{ trackingCode: "JTBR123456", carrier: "X" }, "transportadora"],
    [{ trackingCode: "JTBR123456", carrier: "N".repeat(41) }, "transportadora"],
  ]) {
    const response = await ship(2, body);
    assert.equal(response.status, 400, `${message}: ${await response.clone().text()}`);
    assert.match((await response.json()).error, new RegExp(message));
  }
  assert.equal((await ship(1, { trackingCode: "JTBR123456", carrier: "J&T Express" })).status, 409);
  assert.match((await (await ship(1, { trackingCode: "JTBR123456", carrier: "J&T Express" })).json()).error, /Confirme o pagamento/);
  assert.equal((await ship(3, { trackingCode: "JTBR123456", carrier: "J&T Express" })).status, 409);
  assert.equal((await ship(4, { trackingCode: "JTBR123456", carrier: "J&T Express" })).status, 409);
  assert.equal((await ship(9, { trackingCode: "JTBR123456", carrier: "J&T Express" })).status, 404);
  assert.equal((await shipRoute.onRequestPost({ request: post("/api/admin/orders/abc/ship", {}, { cookie: adminCookie }), env, params: { id: "1 OR 1=1" } })).status, 404);

  const response = await ship(2, { trackingCode: "  jtbr 999-abc  ", carrier: "  J&T   Express " });
  assert.equal(response.status, 200, await response.clone().text());
  const { order: sent } = await response.json();
  assert.equal(sent.id, 2);
  assert.equal(sent.status, "shipped");
  assert.equal(sent.trackingCode, "JTBR 999-ABC");
  assert.equal(sent.carrier, "J&T Express");
  assert.ok(sent.shippedAt);
  const stored = await env.DB.prepare("SELECT status, tracking_code, carrier, shipped_at, paid_at FROM orders WHERE id = 2").first();
  assert.equal(stored.status, "shipped");
  assert.equal(stored.tracking_code, "JTBR 999-ABC");
  assert.ok(stored.shipped_at);
  assert.ok(stored.paid_at);

  assert.equal((await ship(2, { trackingCode: "OUTRO123", carrier: "Correios" })).status, 409);
  assert.match((await (await ship(2, { trackingCode: "OUTRO123", carrier: "Correios" })).json()).error, /já foi enviado/);
  await assert.rejects(afterUpdate(env.DB, 99, false, "pendente", () => "fechado"), (error) => error.status === 404);
});

test("admin: confirmar pagamento marca paid uma unica vez, queima o cupom e promove o Genius do cliente e de quem indicou", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  adminCookie = await adminOf(env);
  await user(env, 1, { name: "Indicadora" });
  await user(env, 2, { referrer: 1 });
  await user(env, 3);
  await product(env, 1);
  for (let index = 0; index < 3; index++) {
    await env.DB.prepare("INSERT INTO share_flows (user_id, product_id, network, token, status, started_at, completed_at) VALUES (2, 1, 'whatsapp', ?, 'validated', ?, ?)")
      .bind(`token-${index}`, stamp(0.5), stamp(0.4))
      .run();
  }
  await env.DB.prepare("INSERT INTO coupons_genius (code, user_id, cpf, discount_pct, max_uses, expires_at, active) VALUES ('GENIUS-AAAA2222', 2, ?, 10, 999, datetime('now', '+1 year'), 1)").bind(cpfFrom(2)).run();
  await order(env, { id: 1, userId: 2, coupon: "GENIUS-AAAA2222", address: shipping({ cpf: cpfFrom(2) }) });
  await order(env, { id: 2, userId: 3 });
  await order(env, { id: 3, userId: 3, status: "paid", paidAt: stamp() });
  await order(env, { id: 4, userId: 3, status: "cancelled" });
  await item(env, 1, 1, 1);

  const pay = (id) => postRoute(payRoute.onRequestPost, env, `/api/admin/orders/${id}/pay`, {}, { id: String(id) });
  assert.equal((await pay(9)).status, 404);
  assert.equal((await pay(3)).status, 409);
  assert.equal((await pay(4)).status, 409);

  const response = await pay(1);
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await response.json()).order.status, "paid");
  const stored = await env.DB.prepare("SELECT status, paid_at FROM orders WHERE id = 1").first();
  assert.equal(stored.status, "paid");
  assert.ok(stored.paid_at);
  const coupon = await env.DB.prepare("SELECT used_count, active FROM coupons_genius WHERE code = 'GENIUS-AAAA2222'").first();
  assert.deepEqual(coupon, { used_count: 1, active: 1 });
  const events = (await env.DB.prepare("SELECT event, detail FROM coupon_events WHERE event = 'used'").all()).results;
  assert.deepEqual(events, [{ event: "used", detail: "pedido 1" }]);
  const levels = await env.DB.prepare("SELECT id, genius_level FROM users ORDER BY id").all();
  assert.deepEqual(
    levels.results.map((row) => [row.id, row.genius_level]),
    [
      [1, 2],
      [2, 1],
      [3, 0],
    ],
  );
  assert.equal((await env.DB.prepare("SELECT discount_pct FROM coupons_genius WHERE user_id = 1").first()).discount_pct, 15);

  const again = await pay(1);
  assert.equal(again.status, 409);
  assert.match((await again.json()).error, /já foi confirmado/);
  assert.equal((await env.DB.prepare("SELECT used_count FROM coupons_genius WHERE code = 'GENIUS-AAAA2222'").first()).used_count, 1);

  assert.equal((await (await pay(2)).json()).order.status, "paid");
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM orders WHERE status = 'paid'").first()).total, 3);
  assert.equal((await env.DB.prepare("SELECT used_count FROM coupons_genius WHERE code = 'GENIUS-AAAA2222'").first()).used_count, 1);
});

test("admin: cancelar so vale para pedido aguardando pagamento", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  adminCookie = await adminOf(env);
  await user(env, 1);
  await order(env, { id: 1 });
  await order(env, { id: 2, status: "paid", paidAt: stamp() });
  const cancel = (id) => postRoute(cancelRoute.onRequestPost, env, `/api/admin/orders/${id}/cancel`, {}, { id: String(id) });

  const response = await cancel(1);
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await response.json()).order.status, "cancelled");
  assert.equal((await env.DB.prepare("SELECT status FROM orders WHERE id = 1").first()).status, "cancelled");
  assert.equal((await cancel(1)).status, 409);
  assert.equal((await cancel(2)).status, 409);
  assert.match((await (await cancel(2)).json()).error, /aguardando pagamento/);
  assert.equal((await cancel(8)).status, 404);
});

test("admin: pedidos despachados aparecem para o cliente com transportadora e rastreio", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  adminCookie = await adminOf(env);
  await user(env, 1);
  await product(env, 1);
  await order(env, { id: 1, status: "paid", paidAt: stamp() });
  await item(env, 1, 1, 1);
  await postRoute(shipRoute.onRequestPost, env, "/api/admin/orders/1/ship", { trackingCode: "BR123456789SP", carrier: "Correios" }, { id: "1" });
  const customer = `mm_session=${await createSession(env.AUTH_SECRET, 1, 0)}`;
  const mine = await orderRoute.onRequestGet({ request: get("/api/orders/1", { cookie: customer }), env, params: { id: "1" } });
  assert.equal(mine.status, 200);
  const detail = (await mine.json()).order;
  assert.equal(detail.status, "shipped");
  assert.equal(detail.carrier, "Correios");
  assert.equal(detail.trackingCode, "BR123456789SP");
  assert.ok(detail.shippedAt);
  const listed = (await (await customerOrdersRoute.onRequestGet({ request: get("/api/orders", { cookie: customer }), env })).json()).orders[0];
  assert.equal(listed.carrier, "Correios");
  assert.equal(listed.shippedAt, detail.shippedAt);
});

test("admin: tickets listam abertos primeiro e a resposta salva e encerra", async () => {
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN });
  adminCookie = await adminOf(env);
  await user(env, 1, { name: "Ana Souza", email: "ana@example.com" });
  await user(env, 2);
  await order(env, { id: 1, userId: 1 });
  await ticket(env, { id: 1, orderId: 1 });
  await ticket(env, { id: 2, userId: 2 });
  await ticket(env, { id: 3, status: "closed", reply: "Resolvido" });

  const response = await getRoute(ticketsRoute.onRequestGet, env, "/api/admin/tickets");
  assert.equal(response.status, 200);
  const { tickets } = await response.json();
  assert.deepEqual(
    tickets.map((entry) => entry.id),
    [2, 1, 3],
  );
  assert.deepEqual(tickets[2], {
    id: 3,
    orderId: null,
    userId: 1,
    subject: "Assunto 3",
    message: "Mensagem 3",
    status: "closed",
    adminReply: "Resolvido",
    createdAt: tickets[2].createdAt,
    updatedAt: tickets[2].updatedAt,
    customer: { name: "Ana Souza", email: "ana@example.com" },
  });
  assert.equal(tickets[1].customer.email, "ana@example.com");
  assert.equal(tickets[1].orderId, 1);
  assert.deepEqual((await (await getRoute(ticketsRoute.onRequestGet, env, "/api/admin/tickets?status=open")).json()).tickets.map((entry) => entry.id), [2, 1]);
  assert.deepEqual((await (await getRoute(ticketsRoute.onRequestGet, env, "/api/admin/tickets?status=closed")).json()).tickets.map((entry) => entry.id), [3]);
  assert.equal((await getRoute(ticketsRoute.onRequestGet, env, "/api/admin/tickets?status=x")).status, 400);

  const reply = (id, body) => postRoute(replyRoute.onRequestPost, env, `/api/admin/tickets/${id}/reply`, body, { id: String(id) });
  for (const [body, message] of [[{}, "Escreva a resposta"], [{ reply: "   " }, "Escreva a resposta"], [{ reply: "a".repeat(2001) }, "longa demais"]]) {
    const invalid = await reply(1, body);
    assert.equal(invalid.status, 400, message);
    assert.match((await invalid.json()).error, new RegExp(message));
  }
  assert.equal((await reply(9, { reply: "oi" })).status, 404);
  assert.equal((await replyRoute.onRequestPost({ request: post("/api/admin/tickets/abc/reply", { reply: "oi" }, { cookie: adminCookie }), env, params: { id: "abc" } })).status, 404);
  assert.equal((await reply(3, { reply: "de novo" })).status, 409);

  const answered = await reply(1, { reply: "  Seu pedido sai amanhã.  " });
  assert.equal(answered.status, 200, await answered.clone().text());
  const kept = (await answered.json()).ticket;
  assert.equal(kept.status, "open");
  assert.equal(kept.adminReply, "Seu pedido sai amanhã.");
  const closed = (await (await reply(1, { reply: "Resolvido por e-mail.", close: true })).json()).ticket;
  assert.equal(closed.status, "closed");
  assert.equal(closed.adminReply, "Resolvido por e-mail.");
  assert.equal((await env.DB.prepare("SELECT status, admin_reply FROM tickets WHERE id = 1").first()).status, "closed");
  const onlyClose = (await (await reply(2, { close: true })).json()).ticket;
  assert.equal(onlyClose.status, "closed");
  assert.equal(onlyClose.adminReply, "");
  assert.equal((await reply(2, { close: true })).status, 409);
});
