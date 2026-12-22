import test from "node:test";
import assert from "node:assert/strict";
import * as adminCancelRoute from "../../functions/api/admin/orders/[id]/cancel.js";
import * as adminPayRoute from "../../functions/api/admin/orders/[id]/pay.js";
import * as adminShipRoute from "../../functions/api/admin/orders/[id]/ship.js";
import { dispatchMail, MAIL_FROM, MAIL_INTERNAL, MAIL_REPLY_TO, RESEND_ENDPOINT, sendEmail, trackingLink } from "../../functions/api/_lib/mail.js";
import * as ordersRoute from "../../functions/api/orders/index.js";
import * as verifyRoute from "../../functions/api/orders/verify-infinitepay.js";
import * as infinitepayWebhook from "../../functions/api/webhooks/infinitepay.js";
import * as nowpaymentsWebhook from "../../functions/api/webhooks/nowpayments.js";
import { cpfFrom, member, post, sessionOf, setup } from "../helpers/harness.mjs";
import { PAY_ENV, ipnSignature, providerFetch } from "../helpers/payments.mjs";

const registerRoute = await member("../../functions/api/auth/register.js");
const TOKEN = "chave-admin-dos-testes-0123456789";
const CPF = "52998224725";
const RESEND = "re-chave-de-teste-000000000000000000";
const LEGAL = "NETUNO BZ COMERCIO SERVICOS &amp; SOLUCOES LTDA";
const linkOk = () => ({ status: 200, body: { success: true, url: "https://checkout.infinitepay.io/pedido-1", slug: "SLUG-1" } });
const invoiceOk = () => ({ status: 201, body: { id: "4522625843", invoice_url: "https://nowpayments.io/payment/?iid=4522625843" } });
const paidCheck = () => ({ status: 200, body: { success: true, paid: true, amount: 8000, paid_amount: 8000, installments: 1, capture_method: "credit_card" } });
const providerOk = (call) => (call.url.includes("payment_check") ? paidCheck() : call.url.includes("infinitepay") ? linkOk() : invoiceOk());
const delivered = (call) => ({ status: 200, body: { id: `entregue-${call.url.length}` } });

const world = (providerHandler = providerOk, mailHandler = delivered) => {
  const providers = providerFetch(providerHandler);
  const mail = providerFetch(mailHandler);
  const env = setup({ ...PAY_ENV, ADMIN_SECRET_TOKEN: TOKEN, RESEND_API_KEY: RESEND, PAYMENT_FETCH: providers.fetchImpl, MAIL_FETCH: mail.fetchImpl });
  return { env, providers: providers.calls, mail: mail.calls };
};

const shipping = (overrides = {}) => ({ fullName: "Maria da Silva", cpf: CPF, birthDate: "1990-05-12", phone: "(11) 98888-7777", cep: "01310-000", street: "Avenida Paulista", number: "1000", complement: "apto 12", neighborhood: "Bela Vista", city: "São Paulo", state: "SP", ...overrides });
const product = (env, id, price = 100, extra = {}) =>
  env.DB
    .prepare("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl, supplier_url, images_json, delivery_days, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)")
    .bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, extra.title ?? `Fone Bluetooth ${id}`, 30, price, Math.round(price * 95) / 100, `https://supplier.example/${id}`, JSON.stringify([`https://img.example/${id}.jpg`]), extra.deliveryDays ?? "")
    .run();
const signup = async (env, seed, name = `Cliente ${seed}`) => {
  const response = await registerRoute({ request: post("/api/auth/register", { name, email: `cliente${seed}@example.com`, cpf: cpfFrom(seed), password: "senha-forte-123" }), env });
  assert.equal(response.status, 201);
  return { id: (await response.json()).user.id, cookie: sessionOf(response), cpf: cpfFrom(seed) };
};
const place = (env, user, body) => ordersRoute.onRequestPost({ request: post("/api/orders", body, { cookie: user.cookie }), env });
const order = (env, user, items, paymentMethod = "pix_cora") => ({ items, paymentMethod, shipping: shipping() });
const admin = (route, env, id, body = {}, field = body) => route({ request: post(`/api/admin/orders/${id}`, body, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params: { id: String(id) } });
const webhook = (env, payload) =>
  infinitepayWebhook.onRequestPost({ request: new Request("https://mellimax.shop/api/webhooks/infinitepay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }), env });
const ipn = (env, payload) =>
  nowpaymentsWebhook.onRequestPost({ request: new Request("https://mellimax.shop/api/webhooks/nowpayments", { method: "POST", headers: { "Content-Type": "application/json", "x-nowpayments-sig": ipnSignature(payload) }, body: JSON.stringify(payload) }), env });
const notice = (orderId) => ({ invoice_slug: "SLUG-1", amount: 10000, paid_amount: 10000, installments: 1, capture_method: "credit_card", transaction_nsu: "11111111-2222-3333-4444-555555555555", order_nsu: String(orderId) });
const tags = (calls) => calls.map((call) => call.body.subject);
const customerMails = (calls) => calls.filter((call) => call.body.to[0] !== MAIL_INTERNAL);
const internalMails = (calls) => calls.filter((call) => call.body.to[0] === MAIL_INTERNAL);

test("mail: sendEmail envia para a Resend com remetente, reply-to e chave de idempotencia e nunca lanca erro", async () => {
  const { env, mail } = world();
  const result = await sendEmail(env, { to: "ana@example.com", subject: "Olá", html: "<p>Olá</p>", idempotencyKey: "pedido-7-criado" });
  assert.deepEqual(result, { ok: true, id: `entregue-${RESEND_ENDPOINT.length}`, status: 200 });
  assert.equal(mail.length, 1);
  assert.equal(mail[0].url, RESEND_ENDPOINT);
  assert.equal(mail[0].method, "POST");
  assert.equal(mail[0].headers.Authorization, `Bearer ${RESEND}`);
  assert.equal(mail[0].headers["Content-Type"], "application/json");
  assert.equal(mail[0].headers["Idempotency-Key"], "pedido-7-criado");
  assert.deepEqual(mail[0].body, { from: MAIL_FROM, to: ["ana@example.com"], subject: "Olá", html: "<p>Olá</p>", reply_to: [MAIL_REPLY_TO] });
  assert.equal(MAIL_FROM, "MeLLi Max Shop <pedidos@mellimax.shop>");
  assert.equal(MAIL_REPLY_TO, "suporte@mellimax.shop");

  assert.deepEqual(await sendEmail(setup({ MAIL_FETCH: delivered }), { to: "ana@example.com", subject: "s", html: "h" }), { ok: false, skipped: true, reason: "sem_chave" });
  assert.deepEqual(await sendEmail(env, { to: ["", " "], subject: "s", html: "h" }), { ok: false, skipped: true, reason: "sem_destinatario" });
  assert.equal(mail.length, 1);

  const failing = world(providerOk, () => new Error("fora do ar"));
  const failed = await sendEmail(failing.env, { to: "ana@example.com", subject: "s", html: "h" });
  assert.equal(failed.ok, false);
  const rejected = world(providerOk, () => ({ status: 403, body: { name: "validation_error", message: "dominio" } }));
  assert.deepEqual(await sendEmail(rejected.env, { to: "ana@example.com", subject: "s", html: "h" }), { ok: false, status: 403 });
  const originalError = console.error;
  const lines = [];
  console.error = (line) => lines.push(String(line));
  try {
    await sendEmail(failing.env, { to: "ana@example.com", subject: "s", html: "h" });
    await sendEmail(rejected.env, { to: "ana@example.com", subject: "s", html: "h" });
  } finally {
    console.error = originalError;
  }
  assert.equal(lines.length, 2);
  assert.equal(lines.join(" ").includes("ana@example.com"), false);
});

test("mail: dispatchMail usa waitUntil quando existe e aguarda o envio quando nao existe", async () => {
  const { env, mail } = world();
  const queued = [];
  const result = await dispatchMail({ waitUntil: (task) => queued.push(task) }, env, { to: "ana@example.com", subject: "s", html: "h" });
  assert.deepEqual(result, { queued: true });
  assert.equal(queued.length, 1);
  assert.equal(await queued[0] && (await queued[0]).ok, true);
  assert.equal(mail.length, 1);
  assert.deepEqual(await dispatchMail({}, env, { to: "bia@example.com", subject: "s", html: "h" }), { ok: true, id: `entregue-${RESEND_ENDPOINT.length}`, status: 200 });
  assert.equal(mail.length, 2);
  assert.deepEqual(await dispatchMail({ waitUntil: (task) => queued.push(task) }, env, null), null);
  assert.equal(queued.length, 1);
  assert.equal(typeof env.MAIL_FETCH, "function");
});

test("mail: rastreio aponta para o site da transportadora quando ela e conhecida", () => {
  assert.equal(trackingLink("Correios", "AA123456789BR"), "https://www.linkcorreios.com.br/?id=AA123456789BR");
  assert.equal(trackingLink("J&T Express", "JT 1234 567"), "https://www.jtexpress.com.br/tracking?number=JT%201234%20567");
  assert.equal(trackingLink("Shopee Xpress", "SPXBR1"), "https://spx.com.br/tracking?number=SPXBR1");
  assert.equal(trackingLink("DHL", "123456"), "");
  assert.equal(trackingLink("Correios", ""), "");
});

test("mail: cadastro envia boas-vindas com a identidade da loja e o bloco legal, sem nunca expor custo", async () => {
  const { env, mail } = world();
  const user = await signup(env, 21, "Ana <b>Souza</b>");
  assert.equal(user.id > 0, true);
  assert.equal(mail.length, 1);
  const { body } = mail[0];
  assert.equal(body.to[0], "cliente21@example.com");
  assert.match(body.subject, /conta MeLLi Max Shop/);
  assert.match(body.html, /Bem-vindo, Ana!/);
  assert.doesNotMatch(body.html, /<b>/);
  assert.match(body.html, /Sua conta foi criada com o e-mail <strong[^>]*>cliente21@example\.com<\/strong>/);
  assert.match(body.html, /Pedidos e rastreio em um só lugar\./);
  assert.match(body.html, /descontos de 10% a 20%/);
  assert.match(body.html, /cartão em até 12x/);
  assert.match(body.html, /href="https:\/\/wa\.me\/5521986271011"/);
  assert.match(body.html, /href="mailto:suporte@mellimax\.shop"/);
  assert.match(body.html, /Você recebe este e-mail por ter uma conta ou pedido na MeLLi Max Shop/);
  assert.match(body.html, /href="https:\/\/mellimax\.shop\/minha-conta"/);
  for (const html of [body.html]) {
    assert.match(html, /<!doctype html>/i);
    assert.match(html, /lang="pt-BR"/);
    assert.match(html, /#012B82/i);
    assert.match(html, /#FCE719/i);
    assert.match(html, /#0F6AFD/i);
    assert.match(html, /mso-hide:all/);
    assert.match(html, /name="viewport"/);
    assert.ok(html.includes(LEGAL));
    assert.match(html, /70\.543\.694\/0001-99/);
    assert.match(html, /suporte@mellimax\.shop/);
    assert.doesNotMatch(html, /mercado|custo|margem|lucro|multiplicador|peritocatalani/i);
    assert.doesNotMatch(html, /password_hash|senha-forte-123/);
  }
});

test("mail: pedido criado leva itens com variacao, totais e o Pix copia e cola; copia interna vai para pedidos@", async () => {
  const { env, mail } = world();
  await product(env, 1, 129.9, { deliveryDays: "10-16 dias úteis" });
  await product(env, 2, 79.9, { title: "Cadeira <gamer>" });
  const user = await signup(env, 22);
  mail.length = 0;
  const created = await place(env, user, order(env, user, [{ productId: 1, qty: 2, variantLabel: "Azul · M", variantSku: "F1-AZ-M" }, { productId: 2, qty: 1 }]));
  assert.equal(created.status, 201, await created.clone().text());
  const data = await created.json();
  assert.equal(mail.length, 2);
  const [customer, internal] = mail.map((call) => call.body);
  assert.equal(customer.to[0], "cliente22@example.com");
  assert.match(customer.subject, /Recebemos seu pedido nº 1/);
  assert.match(customer.html, /Pague R\$ 322,7\d com Pix para liberar o pedido/);
  assert.match(customer.html, /Seu pedido foi registrado e está aguardando pagamento/);
  assert.match(customer.html, /Você paga pelo Pix com o código acima\./);
  assert.match(customer.html, /Separamos e embalamos seus produtos\./);
  assert.match(customer.html, /código de rastreio quando o pedido sair para entrega/);
  assert.match(customer.html, /2 × R\$ 129,90 · Entrega em 10-16 dias úteis após a confirmação do pagamento/);
  assert.match(customer.html, /1 × R\$ 79,90<\/p>/);
  assert.match(customer.html, /Maria da Silva/);
  assert.match(customer.html, /Avenida Paulista, 1000, apto 12, Bela Vista, São Paulo - SP, CEP 01310-000/);
  assert.match(customer.html, />Status<\/td>/);
  assert.match(customer.html, />Aguardando pagamento<\/td>/);
  assert.doesNotMatch(customer.html, />Pago em</);
  assert.match(customer.html, /Feito em/);
  assert.doesNotMatch(customer.html, /Sem complemento|undefined|null/);
  assert.ok(customer.html.includes(data.payment.brCode.replace(/[&<>]/g, "")) || customer.html.includes(data.payment.brCode));
  assert.match(customer.html, /Variação: Azul · M/);
  assert.match(customer.html, /Cadeira &lt;gamer&gt;/);
  assert.match(customer.html, /src="https:\/\/img\.example\/1\.jpg"/);
  assert.match(customer.html, /2 × R\$ 129,90/);
  assert.match(customer.html, /R\$ 339,70/);
  assert.doesNotMatch(customer.html, /\u00a0/);
  assert.match(customer.html, /href="https:\/\/mellimax\.shop\/pedido\/1"/);
  assert.doesNotMatch(customer.html, /Finalizar pagamento|supplier\.example/);
  assert.doesNotMatch(customer.html, /Cupom Genius/);
  assert.match(customer.html, /Desconto no pagamento/);
  assert.match(customer.html, /− R\$ 16,9\d/);
  assert.match(customer.html, /R\$ 322,7\d/);

  assert.equal(internal.to[0], MAIL_INTERNAL);
  assert.match(internal.subject, /Novo pedido · Pedido nº 1/);
  assert.match(internal.html, /Cópia interna/);
  for (const expected of ["cliente22@example.com", "Cliente 22", "Maria da Silva", "(11) 98888-7777", "529.982.247-25", "Avenida Paulista", "1000", "apto 12", "Bela Vista", "São Paulo - SP", "CEP 01310-000", "https://supplier.example/1", "https://supplier.example/2", "Azul · M", "SKU F1-AZ-M", "Feito em", "Produtos do fornecedor:", "Entrega em 10-16 dias úteis"]) assert.ok(internal.html.includes(expected), expected);
  assert.doesNotMatch(internal.html, />Cupom</);
  assert.doesNotMatch(internal.html, />Pago em</);
  assert.doesNotMatch(internal.html, /pix=/);

  const loaded = await (await import("../../functions/api/_lib/mail.js")).loadMailOrder(env.DB, 1);
  assert.equal(loaded.customerEmail, "cliente22@example.com");
  assert.equal(loaded.brCode, data.payment.brCode);
  assert.equal(loaded.paymentUrl, "");
  assert.deepEqual(loaded.items.map((item) => [item.title, item.qty, item.unitPrice, item.total, item.variantLabel]), [["Fone Bluetooth 1", 2, 129.9, 259.8, "Azul · M"], ["Cadeira <gamer>", 1, 79.9, 79.9, ""]]);
  assert.equal(mail[0].headers["Idempotency-Key"], "pedido-1-criado");
  assert.equal(mail[1].headers["Idempotency-Key"], "pedido-1-interno-criado");
});

test("mail: pedido no cartao ou cripto leva o link de pagamento, e cupom e desconto aparecem nos totais", async () => {
  const { env, mail } = world();
  await product(env, 1, 100);
  const user = await signup(env, 23);
  env.DB.prepare("INSERT INTO coupons_genius (code, user_id, cpf, discount_pct, max_uses, expires_at, active) VALUES ('GENIUS-TESTE234', ?, ?, 10, 999, datetime('now', '+1 year'), 1)").bind(user.id, user.cpf).run();
  mail.length = 0;
  const card = await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "infinitepay", couponCode: "GENIUS-TESTE234", shipping: shipping({ cpf: user.cpf }) });
  assert.equal(card.status, 201, await card.clone().text());
  assert.equal(mail.length, 2);
  const html = mail[0].body.html;
  assert.match(html, /Complete o pagamento de R\$ 90,00 para liberar o pedido/);
  assert.match(html, /pague com cartão em até 12x ou por Pix no checkout da InfinitePay/);
  assert.match(mail[1].body.html, />Cupom<\/td>/);
  assert.match(mail[1].body.html, />GENIUS-TESTE234<\/td>/);
  assert.match(mail[1].body.html, /Total/);
  assert.match(mail[1].body.html, />R\$ 90,00<\/td>/);
  assert.match(html, /Você paga pelo link de pagamento\./);
  assert.match(html, /href="https:\/\/checkout\.infinitepay\.io\/pedido-1"/);
  assert.match(html, /Finalizar pagamento/);
  assert.match(html, /Acompanhar pedido/);
  assert.match(html, /Cupom Genius/);
  assert.match(html, /− R\$ 10,00/);
  assert.match(html, /Cartão ou Pix \(InfinitePay\)/);
  assert.doesNotMatch(html, /Pague com Pix|desconto de 5|R\$ 95,00/);

  mail.length = 0;
  const crypto = await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "crypto_nowpayments", shipping: shipping() });
  assert.equal(crypto.status, 201);
  assert.match(mail[0].body.html, /criptomoedas/);
  assert.match(mail[0].body.html, /href="https:\/\/nowpayments\.io\/payment\/\?iid=4522625843"/);
  assert.match(mail[0].body.html, /Desconto no pagamento/);
  assert.match(mail[0].body.html, /R\$ 95,00/);
  assert.match(mail[0].body.html, /Criptomoedas \(NOWPayments\)/);
});

test("mail: pagamento confirmado pelo webhook, pela verificacao e pelo painel envia uma unica vez para o cliente e para pedidos@", async () => {
  const { env, mail } = world();
  await product(env, 1, 100, { deliveryDays: "4 a 8 dias úteis" });
  const user = await signup(env, 24);
  await place(env, user, order(env, user, [{ productId: 1, qty: 1 }], "infinitepay"));
  mail.length = 0;
  assert.equal((await webhook(env, notice(1))).status, 200);
  assert.deepEqual(tags(mail), ["Pagamento confirmado · Pedido nº 1", "Pagamento confirmado · Pedido nº 1 · MeLLi Max Shop"]);
  const confirmed = mail[0].body.html;
  assert.match(confirmed, /Recebemos o pagamento de <strong[^>]*>R\$ 100,00<\/strong> do pedido nº 1/);
  assert.match(confirmed, />Pago em<\/td>/);
  assert.match(confirmed, />Pagamento confirmado<\/td>/);
  assert.match(confirmed, /Maria da Silva/);
  assert.match(confirmed, /Entrega em 4 a 8 dias úteis após a confirmação do pagamento/);
  assert.match(mail[1].body.html, />Pago em<\/td>/);
  assert.match(mail[1].body.html, /\(Azul · M\)|Produtos do fornecedor:/);
  assert.match(confirmed, /href="https:\/\/mellimax\.shop\/pedido\/1"/);
  assert.match(mail[1].body.html, /pagamento confirmado/);
  assert.equal(mail[1].body.to[0], MAIL_INTERNAL);

  assert.equal((await webhook(env, notice(1))).status, 200);
  assert.equal((await admin(adminPayRoute.onRequestPost, env, 1)).status, 409);
  assert.equal(mail.length, 2);

  await place(env, user, order(env, user, [{ productId: 1, qty: 1 }], "infinitepay"));
  const verified = await verifyRoute.onRequestPost({ request: post("/api/orders/verify-infinitepay", { orderId: 2, transactionNsu: "11111111-2222-3333-4444-555555555555", slug: "SLUG-1" }, { cookie: user.cookie }), env });
  assert.equal(verified.status, 200, await verified.clone().text());
  assert.equal((await verified.json()).paid, true);
  assert.equal(mail.length, 6);
  assert.match(mail[4].body.subject, /Pagamento confirmado · Pedido nº 2$/);

  await place(env, user, order(env, user, [{ productId: 1, qty: 1 }], "crypto_nowpayments"));
  const ipnOk = await ipn(env, { payment_id: 987654321, invoice_id: "4522625843", payment_status: "finished", price_amount: 95, order_id: "3" });
  assert.equal(ipnOk.status, 200);
  assert.equal((await ipnOk.json()).changed, true);
  assert.equal(mail.length, 10);
  assert.match(mail[8].body.subject, /Pagamento confirmado · Pedido nº 3$/);

  await place(env, user, order(env, user, [{ productId: 1, qty: 1 }]));
  assert.equal((await admin(adminPayRoute.onRequestPost, env, 4)).status, 200);
  assert.equal(mail.length, 14);
  assert.match(mail[12].body.subject, /Pagamento confirmado · Pedido nº 4$/);
  assert.equal((await admin(adminPayRoute.onRequestPost, env, 4)).status, 409);
  assert.equal(mail.length, 14);
  for (const call of mail) assert.equal(call.url, RESEND_ENDPOINT);
});

test("mail: pedido enviado leva codigo de rastreio e link da transportadora; pedido cancelado avisa que nada foi cobrado", async () => {
  const { env, mail } = world();
  await product(env, 1, 100);
  const user = await signup(env, 25);
  await place(env, user, order(env, user, [{ productId: 1, qty: 1 }]));
  assert.equal((await admin(adminPayRoute.onRequestPost, env, 1)).status, 200);
  mail.length = 0;
  const shipped = await admin(adminShipRoute.onRequestPost, env, 1, { trackingCode: "aa123456789br", carrier: "Correios" });
  assert.equal(shipped.status, 200, await shipped.clone().text());
  assert.equal((await shipped.json()).order.trackingCode, "AA123456789BR");
  assert.equal(mail.length, 1);
  assert.match(mail[0].body.subject, /Seu pedido nº 1 está a caminho/);
  assert.match(mail[0].body.html, /enviado por Correios em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
  assert.match(mail[0].body.html, /Código de rastreio/);
  assert.match(mail[0].body.html, /AA123456789BR/);
  assert.match(mail[0].body.html, /href="https:\/\/www\.linkcorreios\.com\.br\/\?id=AA123456789BR"/);
  assert.match(mail[0].body.html, /Acompanhar entrega/);
  assert.match(mail[0].body.html, /Maria da Silva/);
  assert.match(mail[0].body.html, /Avenida Paulista, 1000, apto 12, Bela Vista, São Paulo - SP, CEP 01310-000/);
  assert.match(mail[0].body.html, /Acompanhe pelo botão abaixo, pelo site ou pelo aplicativo da transportadora/);
  assert.equal((await admin(adminShipRoute.onRequestPost, env, 1, { trackingCode: "AA123456789BR", carrier: "Correios" })).status, 409);
  assert.equal(mail.length, 1);

  await place(env, user, order(env, user, [{ productId: 1, qty: 1 }]));
  await admin(adminPayRoute.onRequestPost, env, 2);
  mail.length = 0;
  await admin(adminShipRoute.onRequestPost, env, 2, { trackingCode: "JT123456789", carrier: "J&T Express" });
  assert.match(mail[0].body.html, /href="https:\/\/www\.jtexpress\.com\.br\/tracking\?number=JT123456789"/);

  await place(env, user, order(env, user, [{ productId: 1, qty: 1 }]));
  await admin(adminPayRoute.onRequestPost, env, 3);
  mail.length = 0;
  await admin(adminShipRoute.onRequestPost, env, 3, { trackingCode: "DHL123456", carrier: "DHL" });
  assert.match(mail[0].body.html, /enviado por DHL/);
  assert.match(mail[0].body.html, /DHL · DHL123456/);
  assert.match(mail[0].body.html, /href="https:\/\/mellimax\.shop\/pedido\/3"/);
  assert.doesNotMatch(mail[0].body.html, /Acompanhar entrega/);

  await place(env, user, order(env, user, [{ productId: 1, qty: 2 }]));
  mail.length = 0;
  assert.equal((await admin(adminCancelRoute.onRequestPost, env, 4)).status, 200);
  assert.equal(mail.length, 1);
  assert.match(mail[0].body.subject, /Pedido nº 4 cancelado/);
  assert.match(mail[0].body.html, /cancelado porque o pagamento não foi concluído\. Nenhum valor foi cobrado/);
  assert.match(mail[0].body.html, /Se você pagou e mesmo assim recebeu este aviso, responda este e-mail que conferimos com o meio de pagamento/);
  assert.match(mail[0].body.html, /Maria da Silva/);
  assert.match(mail[0].body.html, />Status<\/td>/);
  assert.match(mail[0].body.html, />Cancelado<\/td>/);
  assert.match(mail[0].body.html, /Fone Bluetooth 1/);
  assert.match(mail[0].body.html, /R\$ 200,00/);
  assert.match(mail[0].body.html, /href="https:\/\/mellimax\.shop\/"/);
  assert.doesNotMatch(mail[0].body.html, /rastreio|Cópia interna/);
  assert.equal((await admin(adminCancelRoute.onRequestPost, env, 4)).status, 409);
  assert.equal(mail.length, 1);
});

test("mail: sem a chave da Resend nada é enviado e o fluxo segue; com a Resend fora do ar nada quebra", async () => {
  const silent = setup({ ...PAY_ENV, MAIL_FETCH: providerFetch(delivered).fetchImpl });
  await product(silent, 1);
  const user = await signup(silent, 28);
  assert.equal((await place(silent, user, order(silent, user, [{ productId: 1, qty: 1 }]))).status, 201);
  assert.equal((await admin(adminPayRoute.onRequestPost, silent, 1)).status, 200);
  assert.equal((await admin(adminShipRoute.onRequestPost, silent, 1, { trackingCode: "AA123456789BR", carrier: "Correios" })).status, 200);
  await place(silent, user, order(silent, user, [{ productId: 1, qty: 1 }], "infinitepay"));
  assert.equal((await webhook(silent, notice(2))).status, 200);
  assert.deepEqual(await sendEmail(silent, { to: "ana@example.com", subject: "s", html: "h" }), { ok: false, skipped: true, reason: "sem_chave" });

  const down = world(providerOk, () => ({ status: 500, body: { name: "server_error" } }));
  await product(down.env, 1);
  const offline = await signup(down.env, 27);
  const originalError = console.error;
  const lines = [];
  console.error = (line) => lines.push(String(line));
  let results = [];
  try {
    const still = await place(down.env, offline, order(down.env, offline, [{ productId: 1, qty: 1 }]));
    const paid = await admin(adminPayRoute.onRequestPost, down.env, 1);
    const shipped = await admin(adminShipRoute.onRequestPost, down.env, 1, { trackingCode: "AA123456789BR", carrier: "Correios" });
    await place(down.env, offline, order(down.env, offline, [{ productId: 1, qty: 1 }], "infinitepay"));
    const confirmed = await webhook(down.env, notice(2));
    results = [still.status, paid.status, shipped.status, confirmed.status, (await confirmed.json()).ok];
  } finally {
    console.error = originalError;
  }
  assert.deepEqual(results, [201, 200, 200, 200, true]);
  assert.equal(down.mail.length, 10);
  assert.equal(lines.length, 9);
  assert.equal(lines.join("\n").includes("cliente27@example.com"), false);
  assert.equal((await down.env.DB.prepare("SELECT status FROM orders WHERE id = 1").first()).status, "shipped");
  assert.equal((await down.env.DB.prepare("SELECT status FROM orders WHERE id = 2").first()).status, "paid");
});
