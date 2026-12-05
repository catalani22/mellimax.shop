import { api } from "./auth";

export const ORDER_STATUS = {
  pending: "Aguardando pagamento",
  paid: "Pagamento aprovado",
  shipped: "Enviado",
  delivered: "Entregue",
  cancelled: "Cancelado",
  canceled: "Cancelado",
  refunded: "Reembolsado",
};

export const PAYMENT_LABELS = { pix: "Pix", card: "Cartão de crédito", crypto: "Cripto" };

export const PAYMENT_OPTIONS = [
  { id: "pix", label: "Pix", note: "5% OFF e aprovação na hora" },
  { id: "crypto", label: "Cripto (USDT ou BTC)", note: "5% OFF" },
  { id: "card", label: "Cartão de crédito", note: "até 12x sem juros" },
];

export const statusLabel = (status) => ORDER_STATUS[status] ?? "Em análise";
export const paymentLabel = (method) => PAYMENT_LABELS[method] ?? String(method ?? "");
export const createOrder = (payload) => api("/api/orders", { method: "POST", body: JSON.stringify(payload) });
export const listOrders = () => api("/api/orders");
export const getOrder = (id) => api(`/api/orders/${id}`);
