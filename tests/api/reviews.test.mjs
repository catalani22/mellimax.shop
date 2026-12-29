import test from "node:test";
import assert from "node:assert/strict";
import * as deliverRoute from "../../functions/api/admin/orders/[id]/deliver.js";
import * as adminReviewsRoute from "../../functions/api/admin/reviews.js";
import * as reviewStatusRoute from "../../functions/api/admin/reviews/[id]/status.js";
import * as kpisRoute from "../../functions/api/admin/kpis.js";
import * as orderRoute from "../../functions/api/orders/[id].js";
import * as productReviewsRoute from "../../functions/api/products/[id]/reviews.js";
import * as tokenRoute from "../../functions/api/reviews/[token].js";
import { onRequest as middleware } from "../../functions/api/admin/_middleware.js";
import { reviewToken } from "../../functions/api/_lib/auth.js";
import { reviewRequestEmail } from "../../functions/api/_lib/mail.js";
import { findReviewRequest, reviewLinkOf, reviewsPaused, reviewsOf, sendReviewRequest, setReviewsPaused, spamProblem, sweepReviewRequests } from "../../functions/api/_lib/reviews.js";
import { productContent, productFromRow } from "../../functions/_lib/seo.js";
import { aggregateOf } from "../../src/lib/structuredData.js";
import { cpfFrom, get, member, post, SECRET, sessionOf, setup } from "../helpers/harness.mjs";
import { providerFetch } from "../helpers/payments.mjs";

const TOKEN = "chave-admin-dos-testes-0123456789abcdef";
const CPF = "52998224725";
const RESEND = "re-chave-de-teste-000000000000000000";
const registerRoute = await member("../../functions/api/auth/register.js");
const delivered = (call) => ({ status: 200, body: { id: `avaliacao-${call.url.length}` } });
const STAMP = (daysAgo = 0) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 19).replace("T", " ");

const product = (env, id, origin = "BR", price = 100) =>
  env.DB
    .prepare("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, category, cost_brl, price_brl, pix_price_brl, images_json, origin_badge, active) VALUES (?, ?, ?, ?, ?, 'Casa', 30, ?, ?, ?, ?, 1)")
    .bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, `Produto ${id}`, price, Math.round(price * 0.95 * 100) / 100, JSON.stringify([`https://img.example/${id}.jpg`]), origin)
    .run();
const order = (env, { id = 1, userId = 1, status = "delivered", shippedAt = STAMP(30), items = [1, 2] } = {}) => {
  env.DB.prepare("INSERT INTO orders (id, user_id, cpf, status, payment_method, payment_status, subtotal_brl, total_brl, paid_at, shipped_at, shipping_address_json) VALUES (?, ?, ?, ?, 'pix_cora', 'paid', 100, 95, ?, ?, ?)")
    .bind(id, userId, CPF, status, STAMP(31), shippedAt, JSON.stringify({ fullName: "Ana Souza", cpf: CPF }))
    .run();
  for (const productId of items) {
    env.DB.prepare("INSERT INTO order_items (order_id, product_id, sku, title, qty, unit_price_brl, variant_label) VALUES (?, ?, ?, ?, ?, 50, ?)").bind(id, productId, `SKU-${productId}`, `Produto ${productId}`, productId === 2 ? 2 : 1, productId === 2 ? "Azul" : "").run();
  }
};
const signup = async (env, seed = 1) => {
  const response = await registerRoute({ request: post("/api/auth/register", { name: "Ana Souza", email: `avalia${seed}@example.com`, cpf: cpfFrom(seed), password: "senha-forte-123" }), env });
  assert.equal(response.status, 201);
  return { id: (await response.json()).user.id, cookie: sessionOf(response) };
};
const world = (extra = {}) => {
  const mail = providerFetch(delivered);
  const env = setup({ ADMIN_SECRET_TOKEN: TOKEN, RESEND_API_KEY: RESEND, MAIL_FETCH: mail.fetchImpl, ...extra });
  return { env, mail: mail.calls };
};
const tokenOf = async (env, orderId = 1) => {
  const nonce = (await env.DB.prepare("SELECT nonce FROM review_requests WHERE order_id = ?").bind(orderId).first()).nonce;
  return `${nonce}.${await reviewToken(SECRET, orderId, nonce)}`;
};
const requestRow = (env, orderId = 1) => env.DB.prepare("SELECT * FROM review_requests WHERE order_id = ?").bind(orderId).first();
const count = async (env) => (await env.DB.prepare("SELECT COUNT(*) AS total FROM reviews").first()).total;
let ip = 0;
const call = (route, env, token, body, headers = {}) =>
  route({ request: post(`/api/reviews/${token}`, body, { headers: { "CF-Connecting-IP": `10.${Math.floor(ip / 250)}.${ip++ % 250}.7`, ...headers } }), env, params: { token } });
const sameIp = (route, env, token, body) => route({ request: post(`/api/reviews/${token}`, body, { headers: { "CF-Connecting-IP": "203.0.113.9" } }), env, params: { token } });
const admin = (route, env, body, params = {}, method = "post") =>
  route({ request: method === "get" ? get("/api/admin/x", { headers: { Authorization: `Bearer ${TOKEN}` } }) : post("/api/admin/x", body, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params });
const open = async (env, token) => {
  await tokenRoute.onRequestGet({ request: get(`/api/reviews/${token}`), env, params: { token } });
  await env.DB.prepare("UPDATE review_requests SET opened_at = datetime('now', '-1 minute')").run();
};

test("avaliacoes: pedido de avaliacao sai uma unica vez por pedido, com link pessoal validado por assinatura", async () => {
  const silent = setup();
  await product(silent, 1);
  await signup(silent);
  await order(silent, { items: [1] });
  assert.deepEqual(await sendReviewRequest({}, silent, 1, null), { skipped: "sem_email" });

  const { env, mail } = world();
  await product(env, 1);
  await signup(env);
  await order(env, { items: [1] });
  mail.length = 0;
  assert.deepEqual(await sendReviewRequest({}, env, 999, null), { skipped: "fora_de_entrega" });
  assert.equal(await reviewLinkOf(env.DB, SECRET, 1), null);
  assert.deepEqual(await sendReviewRequest({}, env, 1, null), { sent: true, queued: false });
  assert.deepEqual(await sendReviewRequest({}, env, 1, null), { skipped: "ja_enviado" });
  const row = await requestRow(env);
  assert.match(row.nonce, /^[A-Za-z0-9_-]{16}$/);
  assert.ok(row.sent_at);
  assert.equal(row.expires_at.slice(0, 10), new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  assert.equal(mail.length, 1);
  assert.deepEqual(mail[0].body.to, ["avalia1@example.com"]);
  assert.match(mail[0].body.subject, /Como foi seu pedido nº 1\?/);
  assert.equal(mail[0].headers["Idempotency-Key"], "avaliacao-1");
  assert.match(mail[0].body.html, /Seu pedido nº 1 foi entregue/);
  const token = mail[0].body.html.match(/href="https:\/\/mellimax\.shop\/avaliar\/([^"]+)"/)[1];
  assert.equal(token, await tokenOf(env));
  assert.equal((await reviewLinkOf(env.DB, SECRET, 1)).url, `/avaliar/${token}`);
  assert.equal((await findReviewRequest(env.DB, SECRET, token)).order_id, 1);
  assert.equal(await findReviewRequest(env.DB, SECRET, `${token.slice(0, -2)}xx`), null);
  assert.equal(await findReviewRequest(env.DB, SECRET, `abc.${token.split(".")[1]}`), null);
  for (const bad of ["", "x", "a.b.c", `${"a".repeat(9)}.${"b".repeat(10)}`, null, `${row.nonce}.`, `${"a".repeat(30)}x`, `${token.slice(0, -1)}`]) assert.equal(await findReviewRequest(env.DB, SECRET, bad), null, String(bad));

  await env.DB.prepare("UPDATE review_requests SET used_at = datetime('now')").run();
  assert.equal(await reviewLinkOf(env.DB, SECRET, 1), null);
  await env.DB.prepare("UPDATE review_requests SET used_at = NULL, expires_at = datetime('now', '-1 day')").run();
  assert.equal(await reviewLinkOf(env.DB, SECRET, 1), null);
});

test("avaliacoes: kill-switch pausa e-mails e o que chega fica aguardando ate publicar pelo painel", async () => {
  const { env, mail } = world();
  await product(env, 1);
  await product(env, 2);
  await signup(env);
  await order(env);
  mail.length = 0;
  assert.equal(await reviewsPaused(env.DB), false);
  await setReviewsPaused(env.DB, true);
  assert.equal(await reviewsPaused(env.DB), true);
  assert.deepEqual(await sendReviewRequest({}, env, 1, null), { skipped: "pausado" });
  assert.equal(await requestRow(env), null);
  assert.deepEqual(await sendReviewRequest({}, env, 1, null, { force: true }), { sent: true, queued: false });
  await setReviewsPaused(env.DB, false);
  assert.equal(await reviewsPaused(env.DB), false);

  let passed = 0;
  assert.equal((await middleware({ request: get("/api/admin/reviews"), env, next: async () => (passed++, new Response("ok")) })).status, 401);
  assert.equal((await middleware({ request: post("/api/admin/reviews", { paused: true }), env, next: async () => (passed++, new Response("ok")) })).status, 401);
  assert.equal((await middleware({ request: post("/api/admin/reviews/1/status", { status: "hidden" }), env, next: async () => (passed++, new Response("ok")) })).status, 401);
  assert.equal(passed, 0);
  const stats = await admin(adminReviewsRoute.onRequestGet, env, undefined, {}, "get");
  assert.equal(stats.status, 200);
  assert.deepEqual((await stats.json()).stats, { total: 0, average: 0, published: 0, hidden: 0 });

  const token = await tokenOf(env);
  await open(env, token);
  await setReviewsPaused(env.DB, true);
  const saved = await call(tokenRoute.onRequestPost, env, token, { reviews: [{ productId: 1, rating: 5, comment: "Veio bem embalado e funciona que é uma beleza." }, { productId: 2, rating: 3 }], name: "Ana" });
  assert.equal(saved.status, 201, await saved.clone().text());
  assert.deepEqual(await saved.json(), { ok: true, status: "hidden" });
  assert.deepEqual(await reviewsOf(env.DB, 1), { summary: { count: 0, average: 0, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } }, reviews: [] });
  const listed = await (await admin(adminReviewsRoute.onRequestGet, env, undefined, {}, "get")).json();
  assert.equal(listed.paused, true);
  assert.deepEqual(listed.stats, { total: 2, average: 4, published: 0, hidden: 2 });
  assert.equal(listed.reviews[0].productTitle, "Produto 2");
  assert.equal(listed.reviews[1].orderId, 1);
  assert.equal(listed.reviews[1].image, "https://img.example/1.jpg");

  assert.equal((await admin(adminReviewsRoute.onRequestPost, env, { paused: "sim" })).status, 400);
  assert.equal((await admin(reviewStatusRoute.onRequestPost, env, { status: "draft" }, { id: "1" })).status, 400);
  assert.equal((await admin(reviewStatusRoute.onRequestPost, env, { status: "published" }, { id: "99" })).status, 404);
  assert.equal((await admin(reviewStatusRoute.onRequestPost, env, { status: "published" }, { id: "x" })).status, 404);
  const published = await admin(reviewStatusRoute.onRequestPost, env, { status: "published" }, { id: "2" });
  assert.equal(published.status, 200);
  assert.equal((await published.json()).reviews.find((review) => review.id === 2).status, "published");
  assert.deepEqual((await reviewsOf(env.DB, 2)).summary, { count: 1, average: 3, distribution: { 5: 0, 4: 0, 3: 1, 2: 0, 1: 0 } });
  assert.equal((await admin(reviewStatusRoute.onRequestPost, env, { status: "hidden" }, { id: "2" })).status, 200);
  assert.deepEqual((await reviewsOf(env.DB, 2)).summary.count, 0);
  const resumed = await admin(adminReviewsRoute.onRequestPost, env, { paused: false });
  assert.equal((await resumed.json()).paused, false);
});

test("avaliacoes: publicacao exige link valido, tempo de formulario, produto do pedido e passa pelo filtro de spam", async () => {
  const { env } = world();
  await product(env, 1);
  await product(env, 2);
  const user = await signup(env);
  await order(env);
  await sendReviewRequest({}, env, 1, null);
  const token = await tokenOf(env);
  const info = await tokenRoute.onRequestGet({ request: get(`/api/reviews/${token}`), env, params: { token } });
  assert.equal(info.status, 200);
  assert.equal(info.headers.get("cache-control"), "no-store");
  const body = await info.json();
  assert.equal(body.review.orderId, 1);
  assert.equal(body.review.name, "Ana");
  assert.ok(body.review.openedAt);
  assert.deepEqual(
    body.review.items.map((item) => [item.productId, item.slug, item.qty, item.variantLabel, item.reviewed, item.image]),
    [[1, "produto-1", 1, "", false, "https://img.example/1.jpg"], [2, "produto-2", 2, "Azul", false, "https://img.example/2.jpg"]],
  );
  for (const bad of ["nao-existe", `${token.slice(0, -1)}x`]) {
    const response = await tokenRoute.onRequestGet({ request: get(`/api/reviews/${bad}`), env, params: { token: bad } });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "Este link de avaliação não existe mais. Se você comprou este produto, procure o e-mail de avaliação ou fale com a gente." });
  }

  const early = await call(tokenRoute.onRequestPost, env, token, { reviews: [{ productId: 1, rating: 5 }] });
  assert.equal(early.status, 400);
  assert.deepEqual(await early.json(), { error: "Abra a página de avaliação e preencha com calma antes de enviar." });
  await env.DB.prepare("UPDATE review_requests SET opened_at = datetime('now', '-1 minute')").run();

  for (const [payload, message] of [
    [{}, "Escolha ao menos uma nota de 1 a 5 estrelas."],
    [{ reviews: [] }, "Escolha ao menos uma nota de 1 a 5 estrelas."],
    [{ reviews: [{ productId: 1 }] }, "Escolha de 1 a 5 estrelas."],
    [{ reviews: [{ productId: 1, rating: 0 }] }, "Escolha de 1 a 5 estrelas."],
    [{ reviews: [{ productId: 1, rating: 5.5 }] }, "Escolha de 1 a 5 estrelas."],
    [{ reviews: [{ productId: 1, rating: "5" }] }, "Escolha de 1 a 5 estrelas."],
    [{ reviews: [{ productId: 99, rating: 5 }] }, "Este produto não está no pedido."],
    [{ reviews: [{ productId: 1, rating: 5, comment: "curto" }] }, "Escreva um comentário com pelo menos duas palavras ou deixe em branco."],
    [{ reviews: [{ productId: 1, rating: 5, comment: "Compre no site example.com que é mais barato" }] }, "O comentário não pode ter links."],
    [{ reviews: [{ productId: 1, rating: 5, comment: "Me chame no 11999998888 para falar" }] }, "O comentário não pode ter telefone."],
    [{ reviews: [{ productId: 1, rating: 5, comment: "Aaaaaaaaaaaaaa muito bom mesmo" }] }, "O comentário tem texto repetido."],
    [{ reviews: [{ productId: 1, rating: 5, comment: "COMPREM COMPREM COMPREM COMPREM COMPREM AGORA" }] }, "Evite escrever o comentário todo em caixa alta."],
    [{ reviews: [{ productId: 1, rating: 5, comment: "Cura garantida para tudo, emagrece e trata doenças" }] }, "O comentário tem um termo que não aceitamos."],
    [{ reviews: [{ productId: 1, rating: 5 }], name: "Ana 11999998888" }, "Informe só o seu nome, sem números nem links."],
    [{ reviews: [{ productId: 1, rating: 5 }], name: "ana http://x.example" }, "Informe só o seu nome, sem números nem links."],
    [{ reviews: [{ productId: 1, rating: 5 }], name: "Nome Muito Longo Com Cinco Partes" }, "Informe só o primeiro nome ou nome e sobrenome."],
    [{ reviews: Array.from({ length: 21 }, () => ({ productId: 1, rating: 5 })) }, "Avalie no máximo 20 produtos por vez."],
  ]) {
    const response = await call(tokenRoute.onRequestPost, env, token, payload);
    assert.equal(response.status, 400, JSON.stringify(payload).slice(0, 70));
    assert.deepEqual(await response.json(), { error: message }, JSON.stringify(payload).slice(0, 70));
  }
  assert.equal(await count(env), 0);
  assert.equal((await requestRow(env)).used_at, null);

  for (let attempt = 0; attempt < 6; attempt++) assert.equal((await sameIp(tokenRoute.onRequestPost, env, token, { reviews: [] })).status, 400);
  const throttled = await sameIp(tokenRoute.onRequestPost, env, token, { reviews: [{ productId: 1, rating: 5 }] });
  assert.equal(throttled.status, 429);
  assert.deepEqual(await throttled.json(), { error: "Muitas tentativas em pouco tempo. Aguarde alguns minutos." });

  const trap = await call(tokenRoute.onRequestPost, env, token, { reviews: [{ productId: 1, rating: 5 }], website: "http://spam.example" });
  assert.deepEqual(await trap.json(), { ok: true, status: "published" });
  assert.equal(await count(env), 0);

  const ok = await call(tokenRoute.onRequestPost, env, token, { reviews: [{ productId: 2, rating: 4, comment: "  Boa qualidade,\r\nrecomendo.  " }, { productId: 2, rating: 1 }, { productId: 1, rating: 5, comment: "Atendeu tudo que eu precisava no dia a dia." }], website: "", name: " ana souza " });
  assert.equal(ok.status, 201, await ok.clone().text());
  assert.deepEqual(await ok.json(), { ok: true, status: "published" });
  assert.deepEqual((await env.DB.prepare("SELECT product_id, user_id, rating, name, comment, status FROM reviews ORDER BY product_id").all()).results, [
    { product_id: 1, user_id: user.id, rating: 5, name: "ana souza", comment: "Atendeu tudo que eu precisava no dia a dia.", status: "published" },
    { product_id: 2, user_id: user.id, rating: 4, name: "ana souza", comment: "Boa qualidade,\nrecomendo.", status: "published" },
  ]);
  assert.ok((await requestRow(env)).used_at);
  assert.equal((await call(tokenRoute.onRequestPost, env, token, { reviews: [{ productId: 1, rating: 5 }] })).status, 404);
  assert.equal((await tokenRoute.onRequestGet({ request: get(`/api/reviews/${token}`), env, params: { token } })).status, 404);
  const second = await world();
  await product(second.env, 1);
  const other = await signup(second.env, 5);
  await order(second.env, { userId: other.id, items: [1] });
  await sendReviewRequest({}, second.env, 1, null);
  const token2 = await tokenOf(second.env);
  await open(second.env, token2);
  const unnamed = await call(tokenRoute.onRequestPost, second.env, token2, { reviews: [{ productId: 1, rating: 2 }] });
  assert.equal(unnamed.status, 201);
  assert.equal((await second.env.DB.prepare("SELECT name FROM reviews").first()).name, "Ana");
});

test("avaliacoes: pagina do pedido mostra o link, API publica lista so publicadas e o JSON-LD traz a nota real", async () => {
  const { env } = world();
  await product(env, 1);
  await product(env, 2);
  const user = await signup(env);
  await order(env);
  const own = () => orderRoute.onRequestGet({ request: get("/api/orders/1", { cookie: user.cookie }), env, params: { id: "1" } });
  assert.equal((await (await own()).json()).order.review, undefined);
  await sendReviewRequest({}, env, 1, null);
  const view = (await (await own()).json()).order;
  assert.match(view.review.url, /^\/avaliar\/[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{43}$/);
  assert.ok(view.review.expiresAt);

  const token = await tokenOf(env);
  await open(env, token);
  await call(tokenRoute.onRequestPost, env, token, { reviews: [{ productId: 1, rating: 5, comment: "Excelente, chegou antes do prazo." }, { productId: 2, rating: 2 }], name: "Ana" });
  await product(env, 3);
  await order(env, { id: 2, items: [3] });
  await env.DB.prepare("INSERT INTO reviews (order_id, user_id, product_id, rating, name, comment, status) VALUES (2, ?, 3, 1, 'Spam', 'Link', 'hidden')").bind(user.id).run();

  const publicList = await productReviewsRoute.onRequestGet({ params: { id: "1" }, env });
  assert.equal(publicList.status, 200);
  assert.match(publicList.headers.get("cache-control"), /max-age=300/);
  const data = await publicList.json();
  assert.deepEqual(data.summary, { count: 1, average: 5, distribution: { 5: 1, 4: 0, 3: 0, 2: 0, 1: 0 } });
  assert.deepEqual(data.reviews.map((review) => [review.id, review.rating, review.name, review.comment, review.date.length]), [[1, 5, "Ana", "Excelente, chegou antes do prazo.", 10]]);
  assert.equal((await productReviewsRoute.onRequestGet({ params: { id: "abc" }, env })).status, 404);
  assert.equal((await productReviewsRoute.onRequestGet({ params: { id: "1" }, env: { DB: { prepare() { throw new Error("sem tabela"); } } } })).status, 200);

  const structured = productFromRow({ id: 1, slug: "produto-1", sku: "SKU-1", title: "Produto 1", category: "Casa", origin_badge: "BR", price_brl: 100, pix_price_brl: 95, images_json: JSON.stringify(["https://img.example/1.jpg"]), variants_json: "{}", active: 1 });
  assert.equal(structured.id, 1);
  const withReviews = productContent(structured, null, data).jsonLd;
  assert.deepEqual(withReviews.aggregateRating, { "@type": "AggregateRating", ratingValue: 5, reviewCount: 1, ratingCount: 1, bestRating: 5, worstRating: 1 });
  assert.deepEqual(withReviews.review, [{ "@type": "Review", author: { "@type": "Person", name: "Ana" }, datePublished: data.reviews[0].date, reviewRating: { "@type": "Rating", ratingValue: 5, bestRating: 5, worstRating: 1 }, reviewBody: "Excelente, chegou antes do prazo." }]);
  for (const empty of [null, undefined, await reviewsOf(env.DB, 99)]) assert.equal("aggregateRating" in productContent(structured, null, empty).jsonLd, false);
  assert.equal("aggregateRating" in productContent(structured, null).jsonLd, false);
  assert.equal(aggregateOf({ summary: { count: 3, average: 4.333 }, reviews: [{ rating: 4, name: "Bia", comment: "Bom", date: "2026-12-01" }, { rating: 9 }, null, { rating: 5, name: "Caio", date: "2026-12-02" }] }).review.length, 2);
  assert.deepEqual(aggregateOf({ summary: { count: 1, average: 0 } }), {});
  assert.deepEqual(aggregateOf(null), {});
  assert.deepEqual(aggregateOf({ summary: { count: 2, average: 6 } }), {});

  const email = reviewRequestEmail({ to: "ana@example.com", order: { id: 7, customerName: "Ana Souza", items: [{ title: "Fone", qty: 1, image: "", unitPrice: 10, total: 10 }] }, origin: "https://mellimax.shop", token: "abc.def" });
  assert.equal(email.to, "ana@example.com");
  assert.match(email.html, /href="https:\/\/mellimax\.shop\/avaliar\/abc\.def"/);
  assert.match(email.html, /expira em 30 dias/);
  assert.match(email.html, /NETUNO BZ COMERCIO SERVICOS &amp; SOLUCOES LTDA/);
});

test("avaliacoes: varredura automatica manda o pedido pelo prazo de entrega, uma vez a cada 6 horas, e a entrega no painel dispara na hora", async () => {
  const { env, mail } = world();
  await product(env, 1, "BR");
  await product(env, 2, "CN");
  await signup(env);
  await signup(env, 2);
  await order(env, { id: 1, status: "shipped", shippedAt: STAMP(11), items: [1] });
  await order(env, { id: 2, userId: 2, status: "shipped", shippedAt: STAMP(20), items: [2] });
  await order(env, { id: 3, status: "shipped", shippedAt: STAMP(5), items: [1] });
  await order(env, { id: 4, status: "shipped", shippedAt: STAMP(40) });
  mail.length = 0;
  const now = new Date();
  assert.deepEqual(await sweepReviewRequests({}, env, { now }), { sent: 2, checked: 2 });
  assert.deepEqual(
    mail.map((entry) => entry.body.subject),
    ["Como foi seu pedido nº 4? · MeLLi Max Shop", "Como foi seu pedido nº 1? · MeLLi Max Shop"],
  );
  assert.equal(await requestRow(env, 2), null);
  assert.equal(await requestRow(env, 3), null);
  assert.deepEqual(await sweepReviewRequests({}, env, { now: new Date(now.getTime() + 3600000) }), { skipped: "recente" });
  const later = new Date(now.getTime() + 7 * 3600000);
  assert.equal(await requestRow(env, 3), null);
  await env.DB.prepare("UPDATE orders SET shipped_at = ? WHERE id = 2").bind(new Date(later.getTime() - 27 * 86400000).toISOString().slice(0, 19).replace("T", " ")).run();
  assert.deepEqual(await sweepReviewRequests({}, env, { now: later }), { sent: 1, checked: 1 });
  assert.match(mail.at(-1).body.subject, /pedido nº 2/);
  assert.deepEqual(await sweepReviewRequests({}, env, { now: new Date(later.getTime() + 3600000) }), { skipped: "recente" });
  await setReviewsPaused(env.DB, true);
  assert.deepEqual(await sweepReviewRequests({}, env, { now: new Date(later.getTime() + 8 * 3600000) }), { skipped: "pausado" });
  assert.deepEqual(await sweepReviewRequests({}, setup(), { now }), { skipped: "sem_email" });

  const fresh = world();
  await product(fresh.env, 1);
  await signup(fresh.env);
  await order(fresh.env, { id: 9, status: "shipped", shippedAt: STAMP(1), items: [1] });
  fresh.mail.length = 0;
  const done = await deliverRoute.onRequestPost({ request: post("/api/admin/orders/9/deliver", {}, { headers: { Authorization: `Bearer ${TOKEN}` } }), env: fresh.env, params: { id: "9" } });
  assert.equal(done.status, 200);
  assert.equal(fresh.mail.length, 1);
  assert.match(fresh.mail[0].body.html, /avaliar\//);
  assert.equal((await requestRow(fresh.env, 9)).order_id, 9);
  const kpis = await kpisRoute.onRequestGet({ request: get("/api/admin/kpis", { headers: { Authorization: `Bearer ${TOKEN}` } }), env: fresh.env, waitUntil: () => {} });
  assert.equal(kpis.status, 200);
});

test("avaliacoes: regras de spam sao deterministicas", () => {
  assert.equal(spamProblem("Gostei muito do produto, recomendo para todo mundo."), "");
  assert.equal(spamProblem("contato@email.com"), "O comentário não pode ter e-mail.");
  assert.equal(spamProblem("Acesse www.loja.example"), "O comentário não pode ter links.");
  assert.equal(spamProblem("Ligue 0800 999 9999"), "O comentário não pode ter telefone.");
  assert.equal(spamProblem("Comprei em 12/12/2026 e chegou tudo certo."), "");
  assert.equal(spamProblem(Array(8).fill("produto excelente").join(" ")), "O comentário repete a mesma palavra muitas vezes.");
  assert.equal(spamProblem(Array(7).fill("produto excelente").join(" ")), "");
  assert.equal(spamProblem("🙂🙂🙂🙂🙂"), "O comentário tem emojis demais.");
});

test("avaliacoes: quem volta depois de 30 minutos abre a pagina de novo e consegue enviar", async () => {
  const { env } = world();
  await product(env, 1);
  await signup(env);
  await order(env, { items: [1] });
  await sendReviewRequest({}, env, 1, null);
  const token = await tokenOf(env);
  await env.DB.prepare("UPDATE review_requests SET opened_at = datetime('now', '-2 hours')").run();
  const stale = await call(tokenRoute.onRequestPost, env, token, { name: "Ana Souza", reviews: [{ productId: 1, rating: 5 }] });
  assert.equal(stale.status, 400);
  assert.equal(await count(env), 0);
  const page = await tokenRoute.onRequestGet({ request: get(`/api/reviews/${token}`), env, params: { token } });
  assert.equal(page.status, 200);
  assert.ok(Date.now() - Date.parse(`${(await requestRow(env)).opened_at.replace(" ", "T")}Z`) < 60000, "abrir a pagina de novo renova opened_at");
  await env.DB.prepare("UPDATE review_requests SET opened_at = datetime('now', '-1 minute')").run();
  const accepted = await call(tokenRoute.onRequestPost, env, token, { name: "Ana Souza", reviews: [{ productId: 1, rating: 5, comment: "Gostei muito do produto." }] });
  assert.equal(accepted.status, 201);
  assert.equal(await count(env), 1);
});
