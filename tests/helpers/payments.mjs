import { createHmac } from "node:crypto";

export const PIX_KEY = "chave-pix-de-teste@example.com";
export const PAY_ENV = Object.freeze({
  CORA_PIX_KEY: PIX_KEY,
  INFINITEPAY_HANDLE: "loja-teste",
  INFINITEPAY_API_KEY: "inchk_teste_000000000000",
  NOWPAYMENTS_API_KEY: "chave-nowpayments-de-teste",
  NOWPAYMENTS_IPN_SECRET: "segredo-ipn-de-teste-0123456789",
});

export const sortKeys = (value) =>
  Array.isArray(value) ? value.map(sortKeys) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])])) : value;

export const ipnSignature = (payload, secret = PAY_ENV.NOWPAYMENTS_IPN_SECRET) => createHmac("sha512", secret).update(JSON.stringify(sortKeys(payload))).digest("hex");

export const infinitePayOk = (url = "https://checkout.infinitepay.io/ABC123", extra = {}) => ({ status: 200, body: { success: true, url, order_nsu: "1", slug: "ABC123", ...extra } });
export const nowPaymentsOk = (id = "4522625843") => ({ status: 201, body: { id, invoice_url: `https://nowpayments.io/payment/?iid=${id}`, price_amount: "75.9", price_currency: "brl" } });

export const providerFetch = (handler) => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const call = { url: String(url), method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ? JSON.parse(init.body) : null };
    calls.push(call);
    const result = handler(call);
    if (result instanceof Error) throw result;
    return new Response(JSON.stringify(result.body ?? {}), { status: result.status ?? 200, headers: { "Content-Type": "application/json" } });
  };
  return { fetchImpl, calls };
};

export const happyProviders = (calls = []) =>
  providerFetch((call) => {
    calls.push(call);
    return call.url.includes("infinitepay") ? infinitePayOk() : nowPaymentsOk();
  }).fetchImpl;
