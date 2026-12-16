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

export const PAYMENT_OPTIONS = [
  { id: "pix_cora", label: "Pix Direto (Cora PJ)", badge: "5% OFF · Instantâneo", note: "QR Code e copia e cola gerados na hora, com 5% de desconto." },
  { id: "infinitepay", label: "Cartão ou Pix (InfinitePay)", badge: "Até 12x · Aprovação rápida", note: "Você termina no checkout da InfinitePay: cartão em até 12x ou Pix automático com 5% OFF." },
  { id: "crypto_nowpayments", label: "Criptomoedas (NOWPayments)", badge: "5% OFF · BTC / USDC", note: "BTC, USDC e outras moedas no checkout da NOWPayments, com 5% de desconto." },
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
export const verifyInfinitePay = (payload) => api("/api/orders/verify-infinitepay", { method: "POST", body: JSON.stringify(payload) });
export const paymentMethods = () => api("/api/payments");
