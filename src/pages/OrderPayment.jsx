import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import AuthForm from "../components/AuthForm";
import { OrderItems, OrderTotals, ShippingCard, StatusBadge } from "../components/OrderParts";
import { useAuth } from "../lib/auth";
import { formatBRL, formatDateTime } from "../lib/format";
import { getOrder, paymentLabel, statusLabel } from "../lib/orders";
import { STORE } from "../lib/store";
import { useCatalog } from "../lib/useCatalog";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const CARD = "rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6";

function Page({ title, top = null, children }) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:py-12">
      {top}
      <h1 className="mt-3 text-3xl font-black text-azul-marinho">{title}</h1>
      {children}
    </main>
  );
}

function Breadcrumb({ orderId }) {
  return (
    <nav aria-label="Breadcrumb" className="text-xs text-azul-logo">
      <Link to="/" className="font-semibold text-azul-vibrante hover:underline">
        Início
      </Link>
      <span aria-hidden="true"> › </span>
      <Link to="/minha-conta" className="font-semibold text-azul-vibrante hover:underline">
        Minha conta
      </Link>
      <span aria-hidden="true"> › </span>
      <span aria-current="page">Pedido #{orderId}</span>
    </nav>
  );
}

function NotFound({ message }) {
  return (
    <Page title="Pedido não encontrado">
      <p className="mt-2 leading-relaxed text-azul-logo">{message || "Não encontramos este pedido na sua conta."}</p>
      <Link to="/minha-conta" className="mt-6 inline-block rounded-lg bg-azul-vibrante px-5 py-3 text-sm font-bold text-white transition hover:bg-azul-claro">
        Ver meus pedidos
      </Link>
    </Page>
  );
}

function SignIn() {
  return (
    <Page title="Seu pedido">
      <p className="mt-2 leading-relaxed text-azul-logo">Entre na sua conta para ver o pedido.</p>
      <section className={`${CARD} mx-auto mt-6 w-full max-w-md`} aria-labelledby="order-signin-title">
        <h2 id="order-signin-title" className="text-lg font-bold text-azul-marinho">
          Entre para continuar
        </h2>
        <div className="mt-4">
          <AuthForm />
        </div>
      </section>
    </Page>
  );
}

const CLOSED = new Set(["cancelled", "canceled", "refunded"]);

function PaymentNotice({ order }) {
  if (order.status === "pending") {
    return (
      <div className="rounded-xl bg-amarelo/25 p-4 ring-1 ring-amarelo" role="status">
        <p className="text-sm font-black text-azul-marinho">Pagamento online ainda não disponível</p>
        <p className="mt-1 text-sm leading-relaxed text-azul-logo">
          Recebemos seu pedido de {formatBRL(order.total)} na forma {paymentLabel(order.paymentMethod)}. Ele está salvo como "Aguardando pagamento". Para concluir a
          compra, fale com a gente em{" "}
          <a href={`mailto:${STORE.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
            {STORE.supportEmail}
          </a>
          .
        </p>
      </div>
    );
  }
  return (
    <div className={CLOSED.has(order.status) ? "rounded-xl bg-selo-vermelho/10 p-4 ring-1 ring-selo-vermelho/30" : "rounded-xl bg-selo-verde/10 p-4 ring-1 ring-selo-verde/30"} role="status">
      <p className={`text-sm font-black ${CLOSED.has(order.status) ? "text-selo-vermelho" : "text-selo-verde"}`}>{statusLabel(order.status)}</p>
      <p className="mt-1 text-sm leading-relaxed text-azul-logo">
        {order.paidAt ? `Pagamento aprovado em ${formatDateTime(order.paidAt)}. ` : ""}
        {order.trackingCode
          ? `${order.carrier ? `Enviado por ${order.carrier}. ` : ""}Código de rastreio: ${order.trackingCode}.`
          : "O código de rastreio aparece aqui quando o pedido for enviado."}
      </p>
    </div>
  );
}

function OrderDetails({ orderId }) {
  const { status } = useAuth();
  const [state, setState] = useState({ status: "loading", order: null, message: "" });
  const { products = [] } = useCatalog();

  useEffect(() => {
    if (status !== "authenticated") return undefined;
    let alive = true;
    setState({ status: "loading", order: null, message: "" });
    getOrder(orderId)
      .then((data) => {
        if (alive) setState({ status: "ready", order: data.order, message: "" });
      })
      .catch((error) => {
        if (alive) setState({ status: "error", order: null, message: error.message });
      });
    return () => {
      alive = false;
    };
  }, [orderId, status]);

  if (state.status === "loading") {
    return (
      <Page title={`Pedido #${orderId}`} top={null}>
        <p className="mt-3 text-azul-logo" role="status">
          Carregando pedido…
        </p>
      </Page>
    );
  }
  if (state.status === "error") return <NotFound message={state.message} />;

  const order = state.order;
  const images = Object.fromEntries(products.map((product) => [product.id, product.images[0]]));
  return (
    <Page title={`Pedido #${order.id}`} top={<Breadcrumb orderId={order.id} />}>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-azul-logo">Feito em {formatDateTime(order.createdAt)}</p>
        <StatusBadge status={order.status} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="space-y-6">
          <section className={CARD} aria-labelledby="order-payment-title">
            <h2 id="order-payment-title" className="text-lg font-bold text-azul-marinho">
              Pagamento
            </h2>
            <div className="mt-4">
              <PaymentNotice order={order} />
            </div>
          </section>
          <section className={CARD} aria-labelledby="order-items-title">
            <h2 id="order-items-title" className="text-lg font-bold text-azul-marinho">
              Produtos
            </h2>
            <div className="mt-2">
              <OrderItems items={order.items} images={images} />
            </div>
          </section>
          <section className={CARD} aria-labelledby="order-shipping-title">
            <h2 id="order-shipping-title" className="text-lg font-bold text-azul-marinho">
              Entrega
            </h2>
            <div className="mt-3">
              <ShippingCard shipping={order.shipping} />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-azul-logo">Frete grátis para todo o Brasil, sem cobrança extra na entrega.</p>
          </section>
        </div>
        <aside className={`${CARD} self-start lg:sticky lg:top-4`} aria-labelledby="order-total-title">
          <h2 id="order-total-title" className="text-lg font-bold text-azul-marinho">
            Resumo
          </h2>
          <p className="mt-1 text-sm text-azul-logo">
            Forma de pagamento: <strong className="font-semibold text-azul-marinho">{paymentLabel(order.paymentMethod)}</strong>
          </p>
          <div className="mt-4">
            <OrderTotals order={order} />
          </div>
          <div className="mt-6 grid gap-2">
            <Link to="/minha-conta" className="rounded-lg bg-azul-vibrante px-4 py-3 text-center text-sm font-bold text-white transition hover:bg-azul-claro">
              Ver meus pedidos
            </Link>
            <Link to="/" className="rounded-lg bg-white px-4 py-3 text-center text-sm font-bold text-azul-vibrante ring-1 ring-azul-vibrante transition hover:bg-azul-vibrante/5">
              Continuar comprando
            </Link>
          </div>
        </aside>
      </div>
    </Page>
  );
}

export default function OrderPayment() {
  const { id } = useParams();
  const { status } = useAuth();
  useDocumentMeta("Seu pedido", "Acompanhe seu pedido na MeLLi Max Shop.", { robots: "noindex" });
  const orderId = String(id ?? "");

  if (!/^\d{1,9}$/.test(orderId)) return <NotFound />;
  if (status === "anonymous") return <SignIn />;
  if (status === "loading") {
    return (
      <Page title="Seu pedido" top={null}>
        <p className="mt-3 text-azul-logo" role="status">
          Carregando…
        </p>
      </Page>
    );
  }
  return <OrderDetails key={orderId} orderId={Number(orderId)} />;
}
