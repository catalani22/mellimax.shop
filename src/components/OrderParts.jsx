import ProductImage from "./ProductImage";
import { formatCep, formatCpf, formatPhone } from "../lib/documents";
import { formatBRL, formatDateShort } from "../lib/format";
import { paymentLabel, statusLabel } from "../lib/orders";

const STATUS_CLASS = {
  awaiting_payment: "bg-amarelo text-azul-marinho",
  paid: "bg-azul-vibrante/10 text-azul-vibrante",
  shipped: "bg-azul-vibrante/10 text-azul-vibrante",
  delivered: "bg-selo-verde/10 text-selo-verde",
  cancelled: "bg-selo-vermelho/10 text-selo-vermelho",
  canceled: "bg-selo-vermelho/10 text-selo-vermelho",
  refunded: "bg-selo-vermelho/10 text-selo-vermelho",
};

export function StatusBadge({ status }) {
  return (
    <span
      data-order-status={status}
      className={`inline-block rounded-full px-3 py-1 text-xs font-black uppercase tracking-wide ${STATUS_CLASS[status] ?? "bg-gray-100 text-azul-logo"}`}
    >
      {statusLabel(status)}
    </span>
  );
}

export function OrderItems({ items, images = {} }) {
  return (
    <ul className="divide-y divide-gray-100">
      {items.map((item) => (
        <li key={`${item.productId}-${item.sku}-${item.variantSku ?? ""}-${item.variantLabel ?? ""}`} className="flex gap-3 py-3">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-fundo" aria-hidden="true">
            <ProductImage image={images[item.productId] ?? ""} alt="" size={128} className="h-full w-full object-contain" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-sm font-semibold leading-5 text-azul-marinho">{item.title}</p>
            {item.variantLabel && <p data-order-variant className="mt-0.5 text-xs font-semibold text-azul-logo">{item.variantLabel}</p>}
            <p className="mt-1 text-xs tabular-nums text-azul-logo">
              {item.qty} × {formatBRL(item.unitPrice)} · SKU {item.sku}
            </p>
          </div>
          <p className="shrink-0 text-sm font-bold tabular-nums text-azul-marinho">{formatBRL(item.total)}</p>
        </li>
      ))}
    </ul>
  );
}

export function OrderTotals({ order }) {
  const rows = [
    ["Subtotal", formatBRL(order.subtotal)],
    ...(order.couponDiscount > 0 ? [[`Cupom Genius ${order.couponCode}`.trim(), `−${formatBRL(order.couponDiscount)}`]] : []),
    ...(order.paymentDiscount > 0 ? [[`Desconto no ${paymentLabel(order.paymentMethod)}`, `−${formatBRL(order.paymentDiscount)}`]] : []),
    ["Frete", "Grátis"],
  ];
  return (
    <dl className="space-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-azul-logo">{label}</dt>
          <dd className="tabular-nums text-azul-logo">{value}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 border-t border-gray-200 pt-2 text-base font-black text-azul-marinho">
        <dt>Total</dt>
        <dd className="tabular-nums">{formatBRL(order.total)}</dd>
      </div>
    </dl>
  );
}

export function ShippingCard({ shipping }) {
  return (
    <address className="text-sm leading-relaxed text-azul-logo not-italic">
      <strong className="font-semibold text-azul-marinho">{shipping.fullName}</strong>
      <br />
      CPF {formatCpf(shipping.cpf)} · Nascimento {formatDateShort(shipping.birthDate)}
      <br />
      Telefone {formatPhone(shipping.phone)}
      <br />
      {shipping.street}, {shipping.number}
      {shipping.complement ? ` – ${shipping.complement}` : ""}
      <br />
      {shipping.neighborhood}, {shipping.city}/{shipping.state} · CEP {formatCep(shipping.cep)}
    </address>
  );
}
