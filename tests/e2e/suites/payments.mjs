import http from "node:http";
import { createHmac } from "node:crypto";

export const title = "Pagamentos hospedados";

const PORT = Number(process.env.E2E_MOCK_PORT ?? 8799);
const SECRET = "segredo-ipn-teste-0123456789abcdef";
const API_KEY = "inchk_teste_000000000000";
const clean = (value) => String(value ?? "").replace(/\s/g, " ").trim();
const sortKeys = (value) => (Array.isArray(value) ? value.map(sortKeys) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])])) : value);
const sign = (payload) => createHmac("sha512", SECRET).update(JSON.stringify(sortKeys(payload))).digest("hex");
const crc16 = (text) => {
  let crc = 0xffff;
  for (const byte of Buffer.from(text, "utf8")) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
};
const emv = (payload) => {
  const fields = {};
  for (let index = 0; index + 4 <= payload.length; ) {
    const id = payload.slice(index, index + 2);
    const length = Number(payload.slice(index + 2, index + 4));
    fields[id] = payload.slice(index + 4, index + 4 + length);
    index += 4 + length;
  }
  return fields;
};

export default async function run({ base, check, newPage }) {
  const seen = { links: [], checks: [], invoices: [] };
  const mock = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const json = body ? JSON.parse(body) : {};
      const send = (status, payload) => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(payload));
      };
      if (request.url === "/links") {
        seen.links.push({ headers: request.headers, body: json });
        return send(200, { success: true, url: `https://checkout.infinitepay.io/e2e-${json.order_nsu}`, slug: `E2E-${json.order_nsu}` });
      }
      if (request.url === "/payment_check") {
        seen.checks.push({ headers: request.headers, body: json });
        return send(200, json.transaction_nsu === "e2e-pago" ? { success: true, paid: true, amount: 10000, paid_amount: 10000, installments: 1, capture_method: "credit_card" } : { success: true, paid: false });
      }
      if (request.url === "/invoice") {
        seen.invoices.push({ headers: request.headers, body: json });
        return send(201, { id: `900${seen.invoices.length}`, invoice_url: `https://nowpayments.io/payment/?iid=900${seen.invoices.length}` });
      }
      return send(404, {});
    });
  });
  await new Promise((resolve) => mock.listen(PORT, "127.0.0.1", resolve));

  try {
    const catalog = JSON.parse((await import("node:fs")).readFileSync(new URL("../../../public/data/catalog.json", import.meta.url), "utf8"));
    const product = catalog.find((item) => item.id <= 60 && item.active);
    const api = async (method, pathname, body, cookie) => {
      const response = await fetch(`${base}${pathname}`, {
        method,
        headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(method === "GET" ? {} : { Origin: base }), ...(cookie ? { Cookie: cookie } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: response.status, data: await response.json().catch(() => null), cookie: response.headers.getSetCookie().find((item) => item.startsWith("mm_session="))?.split(";")[0] ?? "" };
    };
    const email = "hospedado@example.com";
    const password = "senha-forte-123";
    const signup = await api("POST", "/api/auth/register", { name: "Diana Hospedado", email, cpf: "15350946056", password });
    const cookie = signup.cookie;
    check("preparação: conta de cliente criada", signup.status === 201 && Boolean(cookie), signup.status);
    const shipping = { fullName: "Diana Hospedado", cpf: "15350946056", birthDate: "1990-05-12", phone: "21988776655", cep: "22041001", street: "Rua do Catete", number: "245", complement: "", neighborhood: "Catete", city: "Rio de Janeiro", state: "RJ" };
    const methods = await api("GET", "/api/payments");
    check("/api/payments informa as três formas configuradas", methods.status === 200 && JSON.stringify(methods.data) === JSON.stringify({ methods: { pix_cora: true, infinitepay: true, crypto_nowpayments: true } }), JSON.stringify(methods.data));

    const pix = await api("POST", "/api/orders", { items: [{ productId: product.id, qty: 1 }], paymentMethod: "pix_cora", shipping }, cookie);
    const pixCode = pix.data?.payment?.brCode ?? "";
    const pixFields = pixCode ? emv(pixCode) : {};
    check("Pix Direto no runtime real: BR Code com CRC válido e txid do pedido", pix.status === 201 && crc16(pixCode.slice(0, -4)) === pixCode.slice(-4) && pixFields["59"] === "MELLI MAX SHOP" && pixFields["60"] === "CAMPOS" && pixFields["53"] === "986" && pixFields["62"]?.slice(4) === `MMLX${String(pix.data?.orderId).padStart(8, "0")}` && emv(pixFields["26"] ?? "")["00"] === "br.gov.bcb.pix" && emv(pixFields["26"] ?? "")["01"] === "chave-pix-teste@example.com", pixCode.slice(0, 120));
    check("Pix Direto: o código vem com o valor com 5% OFF do produto", pixFields["54"] === (Math.round(product.pix_price_brl * 100) / 100).toFixed(2), `${pixFields["54"]} x ${product.pix_price_brl}`);

    const card = await api("POST", "/api/orders", { items: [{ productId: product.id, qty: 1 }], paymentMethod: "infinitepay", shipping }, cookie);
    const cardId = card.data?.orderId;
    check("InfinitePay: pedido redireciona para o link criado pelo provedor", card.status === 201 && card.data?.payment?.redirectUrl === `https://checkout.infinitepay.io/e2e-${cardId}` && card.data?.total === product.price_brl, JSON.stringify(card.data).slice(0, 200));
    const link = seen.links.at(-1);
    check("InfinitePay: o link foi pedido com X-Api-Key, handle, pedido e itens em centavos", link?.headers["x-api-key"] === API_KEY && link?.body.handle === "loja-teste" && link?.body.order_nsu === String(cardId) && JSON.stringify(link?.body.items) === JSON.stringify([{ description: product.title.slice(0, 180), quantity: 1, price: Math.round(product.price_brl * 100) }]) && link?.body.redirect_url === `${base}/pedido/confirmacao?order=${cardId}` && link?.body.webhook_url === "https://mellimax.shop/api/webhooks/infinitepay" && link?.body.options?.discounts?.pix === 5, JSON.stringify(link?.body).slice(0, 260));

    const crypto = await api("POST", "/api/orders", { items: [{ productId: product.id, qty: 1 }], paymentMethod: "crypto_nowpayments", shipping }, cookie);
    const cryptoId = crypto.data?.orderId;
    check("NOWPayments: pedido redireciona para a invoice do provedor com o total em BRL com 5% OFF", crypto.status === 201 && crypto.data?.payment?.redirectUrl === "https://nowpayments.io/payment/?iid=9001" && crypto.data?.total === product.pix_price_brl, JSON.stringify(crypto.data).slice(0, 200));
    const invoice = seen.invoices.at(-1);
    check("NOWPayments: a invoice foi pedida com x-api-key e os campos do padrão de invoice", invoice?.headers["x-api-key"] === "chave-nowpayments-teste" && invoice?.body.price_amount === product.pix_price_brl && invoice?.body.price_currency === "brl" && invoice?.body.order_id === String(cryptoId) && invoice?.body.order_description === `Pedido ${cryptoId} - MeLLi Max Shop` && invoice?.body.ipn_callback_url === "https://mellimax.shop/api/webhooks/nowpayments" && invoice?.body.success_url === `${base}/pedido/confirmacao?order=${cryptoId}&provider=nowpayments` && invoice?.body.cancel_url === `${base}/checkout?canceled=${cryptoId}`, String(JSON.stringify(invoice?.body)).slice(0, 260));

    const raw = (pathname, body, headers = {}) =>
      fetch(`${base}${pathname}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }).then(async (response) => ({ status: response.status, data: await response.json().catch(() => null) }));
    const order = async (id) => (await api("GET", `/api/orders/${id}`, undefined, cookie)).data?.order;

    const forged = await raw("/api/webhooks/infinitepay", { order_nsu: String(cardId), slug: `E2E-${cardId}`, invoice_slug: `E2E-${cardId}`, transaction_nsu: "forjado-1111-2222-3333-4444-555555555555" });
    const afterForged = await order(cardId);
    check("webhook InfinitePay forjado: payment_check sem paid deixa o pedido aguardando", forged.status === 400 && forged.data?.ok === false && afterForged?.status === "awaiting_payment" && afterForged?.paidAt === null, `${forged.status} ${JSON.stringify(forged.data)}`);
    check("webhook InfinitePay: payment_check foi consultado com handle, pedido, transação e fatura", JSON.stringify(seen.checks.at(-1)?.body) === JSON.stringify({ handle: "loja-teste", order_nsu: String(cardId), transaction_nsu: "forjado-1111-2222-3333-4444-555555555555", slug: `E2E-${cardId}` }), JSON.stringify(seen.checks.at(-1)?.body));
    check("webhook InfinitePay: corpo inválido é recusado", (await raw("/api/webhooks/infinitepay", "{quebrado")).status === 400 && (await raw("/api/webhooks/infinitepay", { order_nsu: "abc" })).status === 400);

    const notice = { payment_id: 777, invoice_id: "9001", payment_status: "finished", price_amount: product.pix_price_brl, price_currency: "brl", pay_currency: "usdc", order_id: String(cryptoId), order_description: `Pedido ${cryptoId} - MeLLi Max Shop`, actually_paid: product.pix_price_brl };
    const unsigned = await raw("/api/webhooks/nowpayments", notice);
    const wrong = await raw("/api/webhooks/nowpayments", notice, { "x-nowpayments-sig": "0".repeat(128) });
    const tampered = await raw("/api/webhooks/nowpayments", JSON.stringify({ ...notice, actually_paid: 0.01 }), { "x-nowpayments-sig": sign(notice) });
    const afterBad = await order(cryptoId);
    check("IPN NOWPayments sem assinatura, com assinatura errada ou com corpo alterado dá 401 e não muda o pedido", unsigned.status === 401 && wrong.status === 401 && tampered.status === 401 && afterBad?.status === "awaiting_payment" && afterBad?.payment?.status === "awaiting", `${unsigned.status} ${wrong.status} ${tampered.status} ${afterBad?.status}`);
    const partial = await raw("/api/webhooks/nowpayments", { ...notice, payment_status: "partially_paid", actually_paid: 1 }, { "x-nowpayments-sig": sign({ ...notice, payment_status: "partially_paid", actually_paid: 1 }) });
    check("IPN NOWPayments de pagamento parcial fica só no status do pagamento", partial.status === 200 && partial.data?.paymentStatus === "partially_paid" && (await order(cryptoId))?.status === "awaiting_payment", JSON.stringify(partial.data));
    const withFee = { ...notice, fee: { currency: "usdc", depositFee: 0.1, withdrawalFee: 0, serviceFee: 0 } };
    const confirmed = await raw("/api/webhooks/nowpayments", withFee, { "x-nowpayments-sig": sign(withFee) });
    const paidCrypto = await order(cryptoId);
    check("IPN NOWPayments confirmado marca o pedido como pago com data e id do pagamento", confirmed.status === 200 && confirmed.data?.paid === true && paidCrypto?.status === "paid" && Boolean(paidCrypto?.paidAt) && paidCrypto?.payment?.url === null, JSON.stringify(confirmed.data));
    const replay = await raw("/api/webhooks/nowpayments", withFee, { "x-nowpayments-sig": sign(withFee) });
    check("IPN NOWPayments repetido é idempotente", replay.status === 200 && replay.data?.paid === true && replay.data?.changed === false && (await order(cryptoId))?.paidAt === paidCrypto?.paidAt, JSON.stringify(replay.data));

    const page = await newPage({});
    await page.goto("/minha-conta");
    await page.waitFor("!!document.querySelector('#tab-login')", { label: "login" });
    await page.type('input[name="email"]', email);
    await page.type('input[name="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitFor(`document.body.textContent.includes('Olá, Diana')`, { label: "conta logada" });

    await page.goto(`/pedido/confirmacao?order=${cardId}&transaction_nsu=e2e-pago&slug=E2E-${cardId}&capture_method=credit_card&receipt_url=https%3A%2F%2Fcomprovante.example%2F${cardId}`);
    await page.waitFor(`location.pathname === '/pedido/${cardId}' && !!document.querySelector('[data-order-status]')`, { label: "volta do checkout InfinitePay" });
    const cardPage = await page.evaluate(`(() => ({ status: document.querySelector('[data-order-status]')?.textContent.trim() ?? '', text: document.querySelector('section[aria-labelledby="order-payment-title"]')?.textContent.replace(/\\s+/g, ' ').trim() ?? '' }))()`);
    check("volta do checkout InfinitePay: a loja confirma no payment_check e mostra Pagamento aprovado", cardPage.status === "Pagamento aprovado" && /Pagamento aprovado em/.test(cardPage.text), JSON.stringify(cardPage));
    const paidCard = await order(cardId);
    check("InfinitePay: pedido pago guarda a transação do provedor e a data", paidCard?.status === "paid" && Boolean(paidCard?.paidAt), JSON.stringify(paidCard && [paidCard.status, paidCard.paidAt]));

    await page.goto(`/pedido/confirmacao?order=${cryptoId}&provider=nowpayments`);
    await page.waitFor(`location.pathname === '/pedido/${cryptoId}' && !!document.querySelector('[data-order-status]')`, { label: "volta da NOWPayments" });
    check("volta do checkout NOWPayments: página do pedido mostra Pagamento aprovado", (await page.text("[data-order-status]")) === "Pagamento aprovado");

    await page.goto(`/pedido/${pix.data?.orderId}`);
    await page.waitFor("!!document.querySelector('[data-pix-payment] svg[data-qr-size]')", { label: "QR Code do Pix" });
    const qr = await page.evaluate(`(() => { const path = document.querySelector('[data-pix-payment] svg path')?.getAttribute('d') ?? ''; return { size: Number(document.querySelector('[data-pix-payment] svg')?.dataset.qrSize), dark: path.split('h1v1h-1z').length - 1 }; })()`);
    check("pedido Pix Direto no navegador: QR Code em SVG com o BR Code da API", qr.size === 49 && qr.dark > 700 && (await page.value("#pix-code")) === pixCode, JSON.stringify(qr));

    await page.goto("/pedido/confirmacao?order=abc");
    await page.waitFor("document.body.textContent.includes('Não encontramos este pedido')", { label: "confirmação com pedido inválido" });
    check("/pedido/confirmacao com pedido inválido orienta a voltar", true);
  } finally {
    await new Promise((resolve) => mock.close(resolve));
  }
}
