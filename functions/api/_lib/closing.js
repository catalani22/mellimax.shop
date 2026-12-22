import { ApiError } from "./auth.js";
import { COMPANY } from "../../../src/lib/company.js";

export const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const FIRST_MONTH = "2025-01";
export const METHOD_LABELS = Object.freeze({ pix_cora: "Pix (Cora)", infinitepay: "InfinitePay (cartão ou Pix)", crypto_nowpayments: "Criptomoedas (NOWPayments)" });
export const METHOD_ORDER = ["pix_cora", "infinitepay", "crypto_nowpayments"];
const PAID_STATUSES = "('paid', 'shipped', 'delivered')";
const BRASILIA_OFFSET_MS = 3 * 3600 * 1000;
const BOM = "\uFEFF";

const number = (value) => Number(value ?? 0);
const round = (value) => Math.round(number(value) * 100) / 100;
const sum = (values) => round(values.reduce((total, value) => total + number(value), 0));
const stamp = (date) => date.toISOString().slice(0, 19).replace("T", " ");

export function brasiliaMonth(now = new Date()) {
  const local = new Date(now.getTime() - BRASILIA_OFFSET_MS);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function localTime(value) {
  const text = String(value ?? "");
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text) ? `${text.replace(" ", "T")}Z` : text);
  if (Number.isNaN(date.getTime())) return text;
  const local = new Date(date.getTime() - BRASILIA_OFFSET_MS);
  const pad = (part) => String(part).padStart(2, "0");
  return `${pad(local.getUTCDate())}/${pad(local.getUTCMonth() + 1)}/${local.getUTCFullYear()} ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

export function monthBounds(month, now = new Date()) {
  if (typeof month !== "string" || !MONTH_PATTERN.test(month)) throw new ApiError(400, "Informe o mês no formato AAAA-MM.");
  if (month < FIRST_MONTH || month > brasiliaMonth(now)) throw new ApiError(400, "Mês fora do período permitido.");
  const [year, index] = month.split("-").map(Number);
  const from = new Date(Date.UTC(year, index - 1, 1, 3, 0, 0));
  const to = new Date(Date.UTC(year, index, 1, 3, 0, 0));
  const day = (date) => `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;
  return { month, from: stamp(from), to: stamp(to), periodLabel: `${day(new Date(from.getTime() - BRASILIA_OFFSET_MS))} a ${day(new Date(to.getTime() - 1000 - BRASILIA_OFFSET_MS))}` };
}

export const csvCell = (value) => {
  const text = String(value ?? "");
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const csvDocument = (rows) => `${BOM}${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}\r\n`;
export const money = (value) => number(value).toFixed(2).replace(".", ",");

const addressOf = (value) => {
  try {
    return JSON.parse(value || "{}") ?? {};
  } catch {
    return {};
  }
};

export function refundedAt(row) {
  try {
    const events = JSON.parse(row.payment_payload || "{}")?.events;
    if (!Array.isArray(events)) return "";
    for (let index = events.length - 1; index >= 0; index--) if (events[index]?.status === "refunded") return String(events[index].at ?? "");
  } catch {
    return "";
  }
  return "";
}

const isRefunded = (row) => row.payment_status === "refunded";
const methodLabel = (method) => METHOD_LABELS[method] ?? String(method ?? "");
const transactionOf = (row) => row.payment_txid || row.payment_provider_id || "";
const fullName = (row) => addressOf(row.shipping_address_json).fullName || row.customer_name || "";

export async function buildClosing(db, month, { now = new Date() } = {}) {
  const bounds = monthBounds(month, now);
  const [paid, items, closed] = await Promise.all([
    db
      .prepare(
        `SELECT o.id, o.status, o.payment_method, o.payment_status, o.payment_provider_id, o.payment_txid, o.subtotal_brl, o.discount_genius_brl, o.discount_pix_brl, o.total_brl, o.coupon_code, o.paid_at, o.shipping_address_json, u.name AS customer_name, u.email AS customer_email
         FROM orders o LEFT JOIN users u ON u.id = o.user_id
         WHERE o.paid_at >= ? AND o.paid_at < ? AND (o.status IN ${PAID_STATUSES} OR o.payment_status = 'refunded')
         ORDER BY o.paid_at, o.id`,
      )
      .bind(bounds.from, bounds.to)
      .all(),
    db
      .prepare(
        `SELECT i.order_id, i.sku, i.title, i.qty, i.unit_price_brl, i.variant_label, i.variant_sku FROM order_items i
         JOIN orders o ON o.id = i.order_id WHERE o.paid_at >= ? AND o.paid_at < ? AND (o.status IN ${PAID_STATUSES} OR o.payment_status = 'refunded')
         ORDER BY i.id`,
      )
      .bind(bounds.from, bounds.to)
      .all(),
    db
      .prepare(
        `SELECT o.id, o.status, o.payment_method, o.payment_status, o.payment_provider_id, o.payment_txid, o.total_brl, o.paid_at, o.updated_at, o.payment_payload, o.shipping_address_json, u.name AS customer_name, u.email AS customer_email
         FROM orders o LEFT JOIN users u ON u.id = o.user_id
         WHERE (o.status = 'cancelled' OR o.payment_status = 'refunded') AND o.updated_at >= ? AND o.updated_at < ?
         ORDER BY o.updated_at, o.id`,
      )
      .bind(bounds.from, bounds.to)
      .all(),
  ]);

  const paidRows = paid.results ?? [];
  const itemRows = items.results ?? [];
  const closedRows = closed.results ?? [];
  const paidAt = new Map(paidRows.map((row) => [number(row.id), row.paid_at]));
  const itemsOf = new Map();
  for (const item of itemRows) {
    const list = itemsOf.get(number(item.order_id)) ?? [];
    list.push(item);
    itemsOf.set(number(item.order_id), list);
  }

  const ordersCsv = [
    ["pedido", "data_pagamento", "meio_pagamento", "situacao", "subtotal_brl", "desconto_cupom_brl", "desconto_pagamento_brl", "total_brl", "cupom", "id_transacao", "cliente", "cpf", "email", "cep", "cidade", "uf", "itens"],
    ...paidRows.map((row) => {
      const address = addressOf(row.shipping_address_json);
      return [
        row.id,
        localTime(row.paid_at),
        methodLabel(row.payment_method),
        isRefunded(row) ? "estornado" : row.status,
        money(row.subtotal_brl),
        money(row.discount_genius_brl),
        money(row.discount_pix_brl),
        money(row.total_brl),
        row.coupon_code ?? "",
        transactionOf(row),
        fullName(row),
        address.cpf ?? "",
        row.customer_email ?? "",
        address.cep ?? "",
        address.city ?? "",
        address.state ?? "",
        (itemsOf.get(number(row.id)) ?? []).reduce((text, item) => `${text}${text ? " | " : ""}${item.qty}x ${item.title}${item.variant_label ? ` (${item.variant_label})` : ""}`, ""),
      ];
    }),
  ];

  const itemsCsv = [
    ["pedido", "data_pagamento", "sku", "produto", "variacao", "sku_variacao", "quantidade", "valor_unitario_brl", "valor_total_brl"],
    ...itemRows.map((item) => {
      const when = paidAt.get(number(item.order_id));
      return [item.order_id, when ? localTime(when) : "", item.sku, item.title, item.variant_label ?? "", item.variant_sku ?? "", item.qty, money(item.unit_price_brl), money(number(item.unit_price_brl) * number(item.qty))];
    }),
  ];

  const byMethod = METHOD_ORDER.map((method) => {
    const rows = paidRows.filter((row) => row.payment_method === method);
    const refunds = rows.filter(isRefunded);
    return { method, label: methodLabel(method), orders: rows.length, subtotal: sum(rows.map((row) => row.subtotal_brl)), total: sum(rows.map((row) => row.total_brl)), refunded: refunds.length, refundedTotal: sum(refunds.map((row) => row.total_brl)) };
  }).filter((entry) => entry.orders > 0);

  const refunds = closedRows.filter(isRefunded);
  const cancellations = closedRows.filter((row) => !isRefunded(row));
  const closedCsv = [
    ["tipo", "pedido", "data", "meio_pagamento", "valor_brl", "data_pagamento", "id_transacao", "cliente", "email"],
    ...closedRows.map((row) => {
      const refunded = isRefunded(row);
      return [
        refunded ? "estorno" : "cancelamento_nao_pago",
        row.id,
        localTime(refunded ? refundedAt(row) || row.updated_at : row.updated_at),
        methodLabel(row.payment_method),
        money(refunded ? row.total_brl : 0),
        refunded ? localTime(row.paid_at) : "",
        transactionOf(row),
        fullName(row),
        row.customer_email ?? "",
      ];
    }),
  ];

  const totals = {
    paidOrders: paidRows.length,
    paidItems: itemRows.reduce((total, item) => total + number(item.qty), 0),
    subtotal: sum(paidRows.map((row) => row.subtotal_brl)),
    couponDiscounts: sum(paidRows.map((row) => row.discount_genius_brl)),
    paymentDiscounts: sum(paidRows.map((row) => row.discount_pix_brl)),
    paidTotal: sum(paidRows.map((row) => row.total_brl)),
    refundsInMonth: refunds.length,
    refundedTotal: sum(refunds.map((row) => row.total_brl)),
    refundedPaidOrders: byMethod.reduce((total, entry) => total + entry.refunded, 0),
    refundedPaidTotal: sum(byMethod.map((entry) => entry.refundedTotal)),
    cancellationsInMonth: cancellations.length,
    netTotal: round(sum(paidRows.map((row) => row.total_brl)) - sum(refunds.map((row) => row.total_brl))),
  };

  const summaryCsv = [
    ["meio_pagamento", "pedidos_pagos", "subtotal_brl", "desconto_cupom_brl", "desconto_pagamento_brl", "total_pago_brl", "pedidos_estornados", "total_estornado_brl"],
    ...byMethod.map((entry) => {
      const rows = paidRows.filter((row) => row.payment_method === entry.method);
      return [entry.label, entry.orders, money(entry.subtotal), money(sum(rows.map((row) => row.discount_genius_brl))), money(sum(rows.map((row) => row.discount_pix_brl))), money(entry.total), entry.refunded, money(entry.refundedTotal)];
    }),
    ["TOTAL", totals.paidOrders, money(totals.subtotal), money(totals.couponDiscounts), money(totals.paymentDiscounts), money(totals.paidTotal), totals.refundedPaidOrders, money(totals.refundedPaidTotal)],
  ];

  const readme = [
    `FECHAMENTO CONTABIL ${bounds.month} - ${COMPANY.brandName}`,
    `${COMPANY.legalName} · CNPJ ${COMPANY.cnpj}`,
    "",
    `Periodo: ${bounds.periodLabel} (fuso de Brasilia).`,
    `Gerado em: ${localTime(now.toISOString())}.`,
    "",
    "RESUMO DO PERIODO",
    `Pedidos pagos no periodo: ${totals.paidOrders} (${totals.paidItems} itens)`,
    `Subtotal dos produtos: R$ ${money(totals.subtotal)}`,
    `Descontos de cupom Genius: R$ ${money(totals.couponDiscounts)}`,
    `Descontos de pagamento (Pix e cripto): R$ ${money(totals.paymentDiscounts)}`,
    `Total pago no periodo: R$ ${money(totals.paidTotal)}`,
    `Estornos ocorridos no periodo: ${totals.refundsInMonth} pedido(s), R$ ${money(totals.refundedTotal)}`,
    `Cancelamentos de pedidos nao pagos no periodo: ${totals.cancellationsInMonth}`,
    `Receita liquida do periodo (total pago menos estornos do periodo): R$ ${money(totals.netTotal)}`,
    "",
    "POR MEIO DE PAGAMENTO",
    ...(byMethod.length ? byMethod.map((entry) => `${entry.label}: ${entry.orders} pedido(s), R$ ${money(entry.total)}`) : ["Nenhum pedido pago no periodo."]),
    "",
    "ARQUIVOS",
    "pedidos-pagos.csv: um pedido pago por linha, com totais, cliente e endereco.",
    "itens-pagos.csv: um produto por linha, com SKU, quantidade e valores.",
    "resumo-por-meio.csv: consolidado por meio de pagamento (Pix, InfinitePay, cripto).",
    "cancelamentos-estornos.csv: pedidos cancelados sem pagamento e estornos feitos no periodo.",
    "",
    "CRITERIOS",
    "1. Entra o pedido cujo pagamento foi confirmado dentro do periodo, por qualquer meio (Pix Cora, InfinitePay ou NOWPayments).",
    "2. O total de cada pedido ja tem os descontos deduzidos e nao inclui frete: o frete e gratuito para todo o Brasil.",
    "3. Para o Simples Nacional, a receita bruta do periodo e o total pago menos os estornos ocorridos no proprio periodo.",
    "4. Estorno e o valor devolvido ao cliente em pedido que ja tinha sido pago; cancelamento e pedido anulado antes do pagamento e nao movimenta caixa.",
    "5. As taxas cobradas pelas operadoras (Cora, InfinitePay, NOWPayments) nao entram aqui: use os extratos de cada operadora para apurar as taxas.",
    "6. Os CSV usam ponto e virgula como separador, valores em reais com virgula decimal e estao prontos para abrir no Excel.",
  ].join("\r\n");

  return {
    month: bounds.month,
    periodLabel: bounds.periodLabel,
    totals,
    byMethod,
    files: [
      { name: "README.txt", data: readme },
      { name: "resumo-por-meio.csv", data: csvDocument(summaryCsv) },
      { name: "pedidos-pagos.csv", data: csvDocument(ordersCsv) },
      { name: "itens-pagos.csv", data: csvDocument(itemsCsv) },
      { name: "cancelamentos-estornos.csv", data: csvDocument(closedCsv) },
    ],
  };
}
