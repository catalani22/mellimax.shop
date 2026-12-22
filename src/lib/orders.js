import { api } from "./auth";

export const ORDER_STATUS = {
  awaiting_payment: "Aguardando pagamento",
  paid: "Pagamento aprovado",
  shipped: "Enviado",
  delivered: "Entregue",
  cancelled: "Cancelado",
  canceled: "Cancelado",
  refunded: "Reembolsado",
};

export const PAYMENT_LABELS = {
  pix_cora: "Pix Direto (Cora)",
  infinitepay: "Cartão ou Pix (InfinitePay)",
  crypto_nowpayments: "Criptomoedas (NOWPayments)",
};

const badge = (name, alt, width, height) => ({ src: `/brand/payments/${name}`, alt, width, height });

export const PAYMENT_OPTIONS = [
  {
    id: "pix_cora",
    label: "Pix",
    badge: "5% OFF · Instantâneo",
    note: "QR Code e copia e cola gerados na hora, com 5% de desconto.",
    logo: badge("pix.webp", "Pix", 68, 24),
    marks: [],
  },
  {
    id: "infinitepay",
    label: "InfinitePay",
    badge: "Até 12x · Aprovação rápida",
    note: "Você termina no checkout da InfinitePay: cartão em até 12x ou Pix automático com 5% OFF.",
    logo: badge("infinitepay.svg", "InfinitePay", 99, 22),
    marks: [{ ...badge("bandeiras-infinitepay.webp", "Visa, Mastercard, Elo, Hipercard, American Express, Apple Pay, Samsung Pay, Google Pay e Pix", 128, 48), wide: true }],
  },
  {
    id: "crypto_nowpayments",
    label: "NOWPayments",
    badge: "5% OFF · BTC / USDC",
    note: "Criptomoedas no checkout da NOWPayments: BTC, USDC e outras moedas, com 5% de desconto.",
    logo: badge("nowpayments.svg", "NOWPayments", 118, 16),
    marks: [badge("btc.svg", "Bitcoin", 20, 20), badge("usdc.svg", "USDC", 20, 20), badge("sol.svg", "Solana", 22, 17), badge("bnb.svg", "BNB", 20, 20), badge("avax.svg", "Avalanche", 20, 20)],
  },
];

export const PAYMENT_STATUS = {
  awaiting: "Aguardando pagamento",
  waiting: "Aguardando pagamento",
  confirming: "Confirmando na blockchain",
  partially_paid: "Pagamento parcial recebido",
  sending: "Processando o pagamento",
  paid: "Pagamento aprovado",
  failed: "Pagamento não concluído",
  expired: "Pagamento expirado",
  refunded: "Pagamento estornado",
};

export const statusLabel = (status) => ORDER_STATUS[status] ?? "Em análise";
export const paymentLabel = (method) => PAYMENT_LABELS[method] ?? String(method ?? "");
export const paymentStatusLabel = (status) => PAYMENT_STATUS[status] ?? "Aguardando pagamento";
export const isHostedPayment = (method) => method === "infinitepay" || method === "crypto_nowpayments";

export const createOrder = (payload) => api("/api/orders", { method: "POST", body: JSON.stringify(payload) });
export const listOrders = () => api("/api/orders");
export const getOrder = (id) => api(`/api/orders/${id}`);
export const setOrderSource = (id, source) => api(`/api/orders/${id}/source`, { method: "POST", body: JSON.stringify({ source }) });
export const verifyInfinitePay = (payload) => api("/api/orders/verify-infinitepay", { method: "POST", body: JSON.stringify(payload) });
export const paymentMethods = () => api("/api/payments");
