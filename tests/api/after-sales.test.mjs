import test from "node:test";
import assert from "node:assert/strict";
import * as deliverRoute from "../../functions/api/admin/orders/[id]/deliver.js";
import * as payRoute from "../../functions/api/admin/orders/[id]/pay.js";
import * as refundRoute from "../../functions/api/admin/orders/[id]/refund.js";
import * as shipRoute from "../../functions/api/admin/orders/[id]/ship.js";
import * as replyRoute from "../../functions/api/admin/tickets/[id]/reply.js";
import * as orderRoute from "../../functions/api/orders/[id].js";
import * as ordersRoute from "../../functions/api/orders/index.js";
import * as nowpaymentsWebhook from "../../functions/api/webhooks/nowpayments.js";
import * as ticketsRoute from "../../functions/api/tickets/index.js";
import { buildClosing } from "../../functions/api/_lib/closing.js";
import { MAIL_INTERNAL, orderRefundedEmail, ticketCreatedEmail, ticketReplyEmail } from "../../functions/api/_lib/mail.js";
import { cpfFrom, get, member, post, sessionOf, setup } from "../helpers/harness.mjs";
import { PAY_ENV, ipnSignature, providerFetch } from "../helpers/payments.mjs";

const registerRoute = await member("../../functions/api/auth/register.js");
const TOKEN = "chave-admin-dos-testes-0123456789abcdef";
const CPF = "52998224725";
const RESEND = "re-chave-de-teste-000000000000000000";
const delivered = (call) => ({ status: 200, body: { id: `entregue-${call.url.length}` } });
const invoiceOk = () => ({ status: 201, body: { id: "4522625843", invoice_url: "https://nowpayments.io/payment/?iid=4522625843" } });

const world = (handler = () => invoiceOk(), mailHandler = delivered, extra = {}) => {
  const providers = providerFetch(handler);
  const mail = providerFetch(mailHandler);
  const env = setup({ ...PAY_ENV, ADMIN_SECRET_TOKEN: TOKEN, RESEND_API_KEY: RESEND, PAYMENT_FETCH: providers.fetchImpl, MAIL_FETCH: mail.fetchImpl, ...extra });
  return { env, mail: mail.calls };
};
const product = (env, id, price = 100) =>
  env.DB.prepare("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl, supplier_url, active) VALUES (?, ?, ?, ?, ?, 30, ?, ?, ?, 1)").bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, `Produto ${id}`, price, Math.round(price * 95) / 100, `https://supplier.example/${id}`).run();
const signup = async (env, seed) => {
  const response = await registerRoute({ request: post("/api/auth/register", { name: `Cliente ${seed}`, email: `posvenda${seed}@example.com`, cpf: cpfFrom(seed), password: "senha-forte-123" }), env });
  assert.equal(response.status, 201);
  return { id: (await response.json()).user.id, cookie: sessionOf(response) };
};
const place = (env, user, method = "pix_cora") =>
  ordersRoute.onRequestPost({
    request: post("/api/orders", { items: [{ productId: 1, qty: 1 }], paymentMethod: method, shipping: { fullName: "Maria da Silva", cpf: CPF, birthDate: "1990-05-12", phone: "(11) 98888-7777", cep: "01310-000", street: "Avenida Paulista", number: "1000", complement: "", neighborhood: "Bela Vista", city: "São Paulo", state: "SP" } }, { cookie: user.cookie }),
    env,
  });
const admin = (route, env, id) => route({ request: post(`/api/admin/orders/${id}`, {}, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params: { id: String(id) } });
const detail = async (env, user, id) => (await (await orderRoute.onRequestGet({ request: get(`/api/orders/${id}`, { cookie: user.cookie }), env, params: { id: String(id) } })).json()).order;
const row = async (env, id) => env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();

test("pos-venda: estorno registrado no painel cancela o pedido pago, guarda o evento e avisa o cliente uma unica vez", async () => {
  const { env, mail } = world();
  await product(env, 1);
  const user = await signup(env, 1);
  for (let id = 1; id <= 4; id++) assert.equal((await place(env, user)).status, 201);
  assert.equal((await admin(refundRoute.onRequestPost, env, 1)).status, 409);
  assert.deepEqual(await (await admin(refundRoute.onRequestPost, env, 1)).json(), { error: "Este pedido ainda não foi pago: cancele o pedido em vez de estornar." });
  assert.equal((await admin(refundRoute.onRequestPost, env, 99)).status, 404);
  assert.equal((await admin(refundRoute.onRequestPost, env, "abc")).status, 404);

  for (const id of [1, 2, 3, 4]) assert.equal((await admin(payRoute.onRequestPost, env, id)).status, 200);
  assert.equal((await admin(shipRoute.onRequestPost, env, 3)).status, 400);
  await shipRoute.onRequestPost({ request: post("/api/admin/orders/3", { trackingCode: "JT123456789", carrier: "J&T Express" }, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params: { id: "3" } });
  await shipRoute.onRequestPost({ request: post("/api/admin/orders/4", { trackingCode: "JT123456789", carrier: "J&T Express" }, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params: { id: "4" } });
  assert.equal((await admin(deliverRoute.onRequestPost, env, 4)).status, 200);
  mail.length = 0;

  const refunded = await admin(refundRoute.onRequestPost, env, 1);
  assert.equal(refunded.status, 200, await refunded.clone().text());
  const body = await refunded.json();
  assert.equal(body.order.status, "cancelled");
  assert.equal(body.order.paymentStatus, "refunded");
  const stored = await row(env, 1);
  assert.equal(stored.status, "cancelled");
  assert.equal(stored.payment_status, "refunded");
  assert.ok(stored.paid_at);
  assert.equal(JSON.parse(stored.payment_payload).events.at(-1).status, "refunded");
  assert.equal(JSON.parse(stored.payment_payload).events.at(-1).source, "manual");

  assert.equal(mail.length, 1);
  assert.deepEqual(mail[0].body.to, ["posvenda1@example.com"]);
  assert.match(mail[0].body.subject, /Estorno confirmado · Pedido nº 1/);
  assert.match(mail[0].body.html, /Pagamento estornado/);
  assert.match(mail[0].body.html, /O pagamento de <strong[^>]*>R\$ 95,00<\/strong> do pedido nº 1 foi estornado/);
  assert.match(mail[0].body.html, /Valor estornado<\/td><td[^>]*>R\$ 95,00<\/td>/);
  assert.match(mail[0].body.html, /href="https:\/\/mellimax\.shop\/pedido\/1"/);
  assert.doesNotMatch(mail[0].body.html, /Cópia interna|Nenhum valor foi cobrado/);
  assert.equal(mail[0].headers["Idempotency-Key"], "pedido-1-estornado");
  assert.equal(mail[0].body.reply_to[0], "suporte@mellimax.shop");

  const view = await detail(env, user, 1);
  assert.equal(view.status, "cancelled");
  assert.equal(view.payment.status, "refunded");
  assert.equal(view.payment.brCode, null);

  const again = await admin(refundRoute.onRequestPost, env, 1);
  assert.equal(again.status, 409);
  assert.deepEqual(await again.json(), { error: "Este pedido já foi cancelado ou estornado." });
  assert.equal((await admin(payRoute.onRequestPost, env, 1)).status, 409);
  assert.equal((await admin(deliverRoute.onRequestPost, env, 1)).status, 409);
  assert.equal(mail.length, 1);

  for (const id of [2, 3, 4]) assert.equal((await admin(refundRoute.onRequestPost, env, id)).status, 200, `pedido ${id}`);
  const closing = await buildClosing(env.DB, new Date().toISOString().slice(0, 7));
  const lines = closing.files.find((file) => file.name === "cancelamentos-estornos.csv").data.replace(/^\uFEFF/, "").split("\r\n").filter((line) => /^estorno;/.test(line));
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^estorno;1;/);
});

test("pos-venda: sem a chave da Resend o estorno segue e nada quebra", async () => {
  const env = setup({ ...PAY_ENV, ADMIN_SECRET_TOKEN: TOKEN });
  await product(env, 1);
  const user = await signup(env, 1);
  await place(env, user);
  await admin(payRoute.onRequestPost, env, 1);
  assert.equal((await admin(refundRoute.onRequestPost, env, 1)).status, 200);
});

test("pos-venda: IPN de estorno da NOWPayments cancela o pedido e manda so o e-mail de estorno", async () => {
  const { env, mail } = world();
  await product(env, 1);
  const user = await signup(env, 1);
  await place(env, user, "crypto_nowpayments");
  const base = { payment_id: 7, invoice_id: "4522625843", order_id: "1" };
  const ipn = (payload) =>
    nowpaymentsWebhook.onRequestPost({ request: new Request("https://mellimax.shop/api/webhooks/nowpayments", { method: "POST", headers: { "Content-Type": "application/json", "x-nowpayments-sig": ipnSignature(payload) }, body: JSON.stringify(payload) }), env });
  assert.deepEqual(await (await ipn({ ...base, payment_status: "finished", actually_paid: 95 })).json(), { ok: true, paid: true, changed: true });
  mail.length = 0;
  assert.deepEqual(await (await ipn({ ...base, payment_status: "refunded" })).json(), { ok: true, paid: false, paymentStatus: "refunded", refunded: true });
  assert.equal((await row(env, 1)).status, "cancelled");
  assert.equal(mail.length, 1);
  assert.match(mail[0].body.subject, /Estorno confirmado · Pedido nº 1/);
  assert.equal(mail[0].headers["Idempotency-Key"], "pedido-1-estornado");
  assert.deepEqual(await (await ipn({ ...base, payment_status: "refunded" })).json(), { ok: true, paid: false, paymentStatus: "refunded" });
  assert.equal(mail.length, 1);
  assert.deepEqual(await (await ipn({ ...base, payment_status: "expired" })).json(), { ok: true, paid: false, paymentStatus: "refunded" });
  assert.equal((await row(env, 1)).payment_status, "refunded");
  assert.equal(mail.length, 1);
  assert.equal(JSON.parse((await row(env, 1)).payment_payload).events.at(-1).paymentId, "7");
});

test("pos-venda: pedido entregue so depois do envio, com erros claros para cada status", async () => {
  const env = setup({ ...PAY_ENV, ADMIN_SECRET_TOKEN: TOKEN });
  await product(env, 1);
  const user = await signup(env, 1);
  for (let id = 1; id <= 3; id++) await place(env, user);
  const messages = {
    409: { awaiting: "Este pedido ainda não foi pago.", paid: "Salve o envio com o código de rastreio antes de marcar a entrega.", cancelled: "Pedido cancelado não pode ser marcado como entregue.", delivered: "Este pedido já está marcado como entregue." },
  };
  assert.deepEqual(await (await admin(deliverRoute.onRequestPost, env, 1)).json(), { error: messages[409].awaiting });
  assert.equal((await admin(payRoute.onRequestPost, env, 2)).status, 200);
  assert.deepEqual(await (await admin(deliverRoute.onRequestPost, env, 2)).json(), { error: messages[409].paid });
  await shipRoute.onRequestPost({ request: post("/api/admin/orders/2", { trackingCode: "JT123456789", carrier: "J&T Express" }, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params: { id: "2" } });
  const done = await admin(deliverRoute.onRequestPost, env, 2);
  assert.equal(done.status, 200);
  assert.equal((await done.json()).order.status, "delivered");
  assert.equal((await row(env, 2)).status, "delivered");
  assert.deepEqual(await (await admin(deliverRoute.onRequestPost, env, 2)).json(), { error: messages[409].delivered });
  assert.equal((await admin(payRoute.onRequestPost, env, 3)).status, 200);
  assert.equal((await admin(refundRoute.onRequestPost, env, 3)).status, 200);
  assert.deepEqual(await (await admin(deliverRoute.onRequestPost, env, 3)).json(), { error: messages[409].cancelled });
  assert.equal((await admin(deliverRoute.onRequestPost, env, 77)).status, 404);
  assert.equal((await admin(deliverRoute.onRequestPost, env, "x")).status, 404);
});

test("chamados: cliente abre e acompanha pelo pedido, a loja recebe aviso interno e a resposta vai por e-mail", async () => {
  const { env, mail } = world();
  await product(env, 1);
  const user = await signup(env, 1);
  const other = await signup(env, 2);
  await place(env, user);
  mail.length = 0;

  const list = (who) => ticketsRoute.onRequestGet({ request: get("/api/tickets", { cookie: who?.cookie }), env });
  const create = (who, body) => ticketsRoute.onRequestPost({ request: post("/api/tickets", body, { cookie: who?.cookie }), env });
  assert.equal((await list(null)).status, 401);
  assert.equal((await create(null, { subject: "Onde está meu pedido?", message: "Uma mensagem longa o bastante" })).status, 401);
  assert.equal((await list(user)).status, 200);
  assert.deepEqual(await (await list(user)).json(), { tickets: [] });

  for (const [body, message] of [
    [{ orderId: 1, message: "Uma mensagem longa o bastante" }, "Informe um assunto de 3 a 120 caracteres."],
    [{ orderId: 1, subject: "oi", message: "Uma mensagem longa o bastante" }, "Informe um assunto de 3 a 120 caracteres."],
    [{ orderId: 1, subject: "x".repeat(121), message: "Uma mensagem longa o bastante" }, "Informe um assunto de 3 a 120 caracteres."],
    [{ orderId: 1, subject: "Onde está meu pedido?" }, "Descreva sua dúvida em 10 a 2.000 caracteres."],
    [{ orderId: 1, subject: "Onde está meu pedido?", message: "curta" }, "Descreva sua dúvida em 10 a 2.000 caracteres."],
    [{ orderId: 1, subject: "Onde está meu pedido?", message: "a".repeat(2001) }, "Descreva sua dúvida em 10 a 2.000 caracteres."],
    [{ orderId: 1, subject: "Onde está meu pedido?", message: "texto com \u0001 controle" }, "A mensagem tem caracteres que não podem ser enviados."],
    [{ orderId: "abc", subject: "Onde está meu pedido?", message: "Uma mensagem longa o bastante" }, "Pedido inválido."],
  ]) {
    const response = await create(user, body);
    assert.equal(response.status, 400, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await response.json(), { error: message });
  }
  const foreign = await create(user, { orderId: 2, subject: "Onde está meu pedido?", message: "Uma mensagem longa o bastante" });
  assert.equal(foreign.status, 404);
  assert.deepEqual(await foreign.json(), { error: "Pedido não encontrado." });
  assert.equal((await create(other, { orderId: 1, subject: "Onde está meu pedido?", message: "Uma mensagem longa o bastante" })).status, 404);
  assert.equal(mail.length, 0);

  const created = await create(user, { orderId: "1", subject: "  Onde está meu pedido?  ", message: "  Comprei  ontem e quero saber o prazo.\nObrigado.  " });
  assert.equal(created.status, 201, await created.clone().text());
  const ticket = (await created.json()).ticket;
  assert.equal(ticket.id, 1);
  assert.equal(ticket.orderId, 1);
  assert.equal(ticket.subject, "Onde está meu pedido?");
  assert.equal(ticket.message, "Comprei  ontem e quero saber o prazo.\nObrigado.");
  assert.equal(ticket.status, "open");
  assert.equal(ticket.adminReply, "");
  assert.equal(mail.length, 1);
  assert.deepEqual(mail[0].body.to, [MAIL_INTERNAL]);
  assert.match(mail[0].body.subject, /Novo chamado #1 · MeLLi Max Shop/);
  assert.match(mail[0].body.html, /Chamado #1: Onde está meu pedido\?/);
  assert.match(mail[0].body.html, /href="mailto:/);
  assert.match(mail[0].body.html, /Cliente 1/);
  assert.match(mail[0].body.html, /posvenda1@example\.com/);
  assert.match(mail[0].body.html, /Pedido<\/td><td[^>]*>nº 1<\/td>/);
  assert.match(mail[0].body.html, /Comprei  ontem e quero saber o prazo\.<br \/>Obrigado\./);
  assert.match(mail[0].body.html, /Cópia interna/);
  assert.equal(mail[0].headers["Idempotency-Key"], "chamado-1-novo");

  const mine = await (await list(user)).json();
  assert.equal(mine.tickets.length, 1);
  assert.equal(mine.tickets[0].id, 1);
  assert.deepEqual((await (await list(other)).json()).tickets, []);

  const reply = (body) => replyRoute.onRequestPost({ request: post("/api/admin/tickets/1/reply", body, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params: { id: "1" } });
  const first = await reply({ reply: "Seu pedido já está em separação.\nEnviamos amanhã." });
  assert.equal(first.status, 200);
  assert.equal(mail.length, 2);
  assert.deepEqual(mail[1].body.to, ["posvenda1@example.com"]);
  assert.match(mail[1].body.subject, /Respondemos seu chamado #1 · MeLLi Max Shop/);
  assert.match(mail[1].body.html, /Sua mensagem "Onde está meu pedido\?" recebeu uma resposta/);
  assert.match(mail[1].body.html, /Seu pedido já está em separação\.<br \/>Enviamos amanhã\./);
  assert.match(mail[1].body.html, /href="https:\/\/mellimax\.shop\/pedido\/1"/);
  assert.match(mail[1].headers["Idempotency-Key"], /^chamado-1-resposta-\d{14}$/);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await reply({ reply: "Atualização: já foi enviado." });
  assert.equal(mail.length, 3);
  assert.notEqual(mail[2].headers["Idempotency-Key"], mail[1].headers["Idempotency-Key"]);
  const closed = await reply({ close: true });
  assert.equal((await closed.json()).ticket.status, "closed");
  assert.equal(mail.length, 3);
  assert.equal((await reply({ reply: "de novo" })).status, 409);
  assert.equal((await replyRoute.onRequestPost({ request: post("/api/admin/tickets/9/reply", { close: true }, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params: { id: "9" } })).status, 404);
  assert.equal((await replyRoute.onRequestPost({ request: post("/api/admin/tickets/x/reply", { close: true }, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params: { id: "x" } })).status, 404);
  const after = (await (await list(user)).json()).tickets;
  assert.equal(after[0].status, "closed");
  assert.equal(after[0].adminReply, "Atualização: já foi enviado.");

  for (let index = 2; index <= 6; index++) assert.equal((await create(user, { subject: `Dúvida ${index}`, message: "Uma mensagem longa o bastante" })).status, 201);
  const blocked = await create(user, { subject: "Dúvida 7", message: "Uma mensagem longa o bastante" });
  assert.equal(blocked.status, 409);
  assert.match((await blocked.json()).error, /Você já tem 5 chamados abertos/);
  assert.equal((await create(other, { subject: "Dúvida", message: "Uma mensagem longa o bastante" })).status, 201);
});

test("chamados: limite de aberturas por hora e sem a chave da Resend nada quebra", async () => {
  const env = setup({ ...PAY_ENV });
  await product(env, 1);
  const user = await signup(env, 1);
  const create = (body) => ticketsRoute.onRequestPost({ request: post("/api/tickets", body, { cookie: user.cookie }), env });
  for (let index = 1; index <= 5; index++) assert.equal((await create({ subject: `Dúvida ${index}`, message: "Uma mensagem longa o bastante" })).status, 201);
  for (const id of [1, 2, 3, 4, 5]) await env.DB.prepare("UPDATE tickets SET status = 'closed' WHERE id = ?").bind(id).run();
  for (let index = 6; index <= 10; index++) assert.equal((await create({ subject: `Dúvida ${index}`, message: "Uma mensagem longa o bastante" })).status, 201);
  const blocked = await create({ subject: "Dúvida 11", message: "Uma mensagem longa o bastante" });
  assert.equal(blocked.status, 429);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS total FROM tickets").first().then((value) => value.total), 10);
});

test("modelos de e-mail de pos-venda trazem a identidade da loja e nunca custo", () => {
  const order = { id: 42, status: "cancelled", paymentMethod: "infinitepay", total: 199.9, subtotal: 210, couponDiscount: 0, paymentDiscount: 0, customerName: "Ana Souza", paidAt: "2026-12-01 12:00:00", refundedAt: "2026-12-10 18:30:00", items: [] };
  const refunded = orderRefundedEmail({ to: "ana@example.com", order, origin: "https://mellimax.shop" });
  assert.equal(refunded.to, "ana@example.com");
  assert.match(refunded.html, /NETUNO BZ COMERCIO SERVICOS &amp; SOLUCOES LTDA/);
  assert.match(refunded.html, /Pago em<\/td><td[^>]*>01\/12\/2026 09:00<\/td>/);
  assert.match(refunded.html, /Estornado em<\/td><td[^>]*>10\/12\/2026 15:30<\/td>/);
  assert.match(refunded.html, /Cartão ou Pix \(InfinitePay\)/);
  assert.doesNotMatch(refunded.html, /custo|margem|lucro|R\$ 30,00/);
  const ticket = { id: 3, orderId: 42, subject: "Troca", message: "Primeira linha\nSegunda linha <b>", adminReply: "Resposta <i>da loja</i>", createdAt: "2026-12-02 10:00:00", customerName: "Ana Souza", customerEmail: "ana@example.com" };
  const created = ticketCreatedEmail({ ticket });
  assert.deepEqual(created.to, [MAIL_INTERNAL]);
  assert.match(created.html, /Primeira linha<br \/>Segunda linha &lt;b&gt;/);
  const answered = ticketReplyEmail({ to: ticket.customerEmail, ticket, origin: "https://mellimax.shop" });
  assert.match(answered.html, /Resposta &lt;i&gt;da loja&lt;\/i&gt;/);
  assert.match(answered.html, /href="https:\/\/mellimax\.shop\/pedido\/42"/);
  assert.equal(ticketReplyEmail({ to: ticket.customerEmail, ticket: { ...ticket, orderId: null }, origin: "" }).html.includes("Ver pedido"), false);
});
