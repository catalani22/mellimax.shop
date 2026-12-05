import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ProductImage from "./ProductImage";
import { StatusBadge } from "./OrderParts";
import { formatBRL, formatDateTime } from "../lib/format";
import { ERROR } from "../lib/formStyles";
import { listOrders, paymentLabel } from "../lib/orders";
import { useAuth } from "../lib/auth";
import { useCatalog } from "../lib/useCatalog";

const MAX_THUMBS = 3;
const THUMB = "flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-fundo ring-2 ring-white";

export default function OrderHistory() {
  const { status } = useAuth();
  const [attempt, retry] = useState(0);
  const [state, setState] = useState({ status: "loading", orders: [], message: "" });
  const { products = [] } = useCatalog({ enabled: state.orders.length > 0 });

  useEffect(() => {
    if (status !== "authenticated") return undefined;
    let alive = true;
    setState({ status: "loading", orders: [], message: "" });
    listOrders()
      .then((data) => {
        if (alive) setState({ status: "ready", orders: data.orders ?? [], message: "" });
      })
      .catch((error) => {
        if (alive) setState({ status: "error", orders: [], message: error.message });
      });
    return () => {
      alive = false;
    };
  }, [status, attempt]);

  const images = new Map(products.map((product) => [product.id, product.images[0]]));

  return (
    <section className="rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6" aria-labelledby="orders-title">
      <h2 id="orders-title" className="text-lg font-bold text-azul-marinho">
        Meus pedidos
      </h2>
      {state.status === "loading" && (
        <p role="status" className="mt-4 text-azul-logo">
          Carregando seus pedidos…
        </p>
      )}
      {state.status === "error" && (
        <>
          <p role="alert" className={`${ERROR} mt-4`}>
            {state.message}
          </p>
          <button type="button" onClick={() => retry((value) => value + 1)} className="mt-4 rounded-lg bg-white px-4 py-2 text-sm font-bold text-azul-vibrante ring-1 ring-azul-vibrante transition hover:bg-azul-vibrante/5">
            Tentar novamente
          </button>
        </>
      )}
      {state.status === "ready" && state.orders.length === 0 && (
        <>
          <p className="mt-2 leading-relaxed text-azul-logo">Você ainda não fez nenhum pedido. Seus pedidos, códigos de rastreio e pagamentos vão aparecer aqui.</p>
          <Link to="/" className="mt-4 inline-block text-sm font-semibold text-azul-vibrante hover:underline">
            Continuar comprando
          </Link>
        </>
      )}
      {state.status === "ready" && state.orders.length > 0 && (
        <ul className="mt-4 divide-y divide-gray-100" aria-label="Seus pedidos">
          {state.orders.map((order) => {
            const extra = order.items.length - 1;
            return (
              <li key={order.id} data-order={order.id}>
                <Link to={`/pedido/${order.id}`} className="flex gap-3 py-4 transition hover:bg-fundo/60 sm:gap-4">
                  <div className="flex shrink-0 -space-x-3" aria-hidden="true">
                    {order.items.slice(0, MAX_THUMBS).map((item) => (
                      <span key={`${item.productId}-${item.sku}`} className={THUMB}>
                        <ProductImage image={images.get(item.productId) ?? ""} alt="" size={96} className="h-full w-full object-contain" />
                      </span>
                    ))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-azul-marinho">Pedido #{order.id}</p>
                    <p className="text-xs text-azul-logo">
                      {formatDateTime(order.createdAt)} · {paymentLabel(order.paymentMethod)}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-sm text-azul-logo">
                      {order.items[0]?.title ?? ""}
                      {extra > 0 ? ` e mais ${extra} ${extra === 1 ? "item" : "itens"}` : ""}
                    </p>
                    <p className="mt-1 text-base font-black tabular-nums text-azul-marinho">{formatBRL(order.total)}</p>
                  </div>
                  <div className="shrink-0 self-start text-right">
                    <StatusBadge status={order.status} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
