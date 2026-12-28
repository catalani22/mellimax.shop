import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import AttributionPrompt from "../components/AttributionPrompt";
import AuthForm from "../components/AuthForm";
import OrderTickets from "../components/OrderTickets";
import { OrderItems, OrderTotals, ShippingCard, StatusBadge } from "../components/OrderParts";
import QrCode from "../components/QrCode";
import { useAuth } from "../lib/auth";
import { copyText } from "../lib/clipboard";
import { COMPANY, whatsappLink } from "../lib/company.js";
import { formatBRL, formatDateTime } from "../lib/format";
import { INPUT, LABEL, PRIMARY } from "../lib/formStyles";
import { getOrder, isHostedPayment, paymentLabel, paymentStatusLabel, statusLabel } from "../lib/orders";
import { STORE } from "../lib/store";
import { useCatalog } from "../lib/useCatalog";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const CARD = "rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6";
const SECONDARY = "rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-azul-vibrante ring-1 ring-azul-vibrante transition hover:bg-azul-vibrante/5 disabled:cursor-not-allowed disabled:opacity-60";
const POLL_MS = 5000;
const POLL_LIMIT = 60;
const providerUrl = (url) => (typeof url === "string" && /^https:\/\//.test(url) ? url : "");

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

function CopyPixButton({ value }) {
  const [state, setState] = useState("");
  useEffect(() => {
    if (!state) return undefined;
    const timer = setTimeout(() => setState(""), 2400);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" id="pix-copy" onClick={async () => setState((await copyText(value)) ? "ok" : "fail")} className={SECONDARY}>
        {state === "ok" ? "Copiado!" : "Copiar código Pix"}
      </button>
      {state === "ok" && (
        <span className="text-xs font-bold text-selo-verde" role="status">
          Código Pix copiado!
        </span>
      )}
      {state === "fail" && (
        <span className="text-xs font-bold text-selo-vermelho" role="alert">
          Não foi possível copiar. Selecione o código acima e copie manualmente.
        </span>
      )}
    </span>
  );
}

function PixPayment({ order }) {
  const code = typeof order.payment?.brCode === "string" ? order.payment.brCode : "";
  const whatsapp = whatsappLink(COMPANY.supportWhatsapp);
  const message = encodeURIComponent(`Olá! Paguei o pedido #${order.id} (${formatBRL(order.total)}) na MeLLi Max Shop pelo Pix e segue o comprovante.`);
  return (
    <div className="rounded-xl bg-white p-4 ring-1 ring-black/5" data-pix-payment>
      <p className="text-sm font-black text-azul-marinho">
        Pague {formatBRL(order.total)} por Pix para confirmar o pedido #{order.id}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-azul-logo">
        Aponte a câmera do app do seu banco para o QR Code ou use o copia e cola. A loja confirma o pedido assim que o Pix cai e esta página atualiza sozinha.
      </p>
      {code ? (
        <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <QrCode value={code} title="QR Code Pix do pedido" className="h-56 w-56 shrink-0 rounded-lg" />
          <div className="w-full min-w-0">
            <label htmlFor="pix-code" className={LABEL}>
              Pix Copia e Cola
            </label>
            <textarea id="pix-code" data-pix-code readOnly rows={5} value={code} onFocus={(event) => event.target.select()} className={`${INPUT} mt-1 resize-none bg-fundo font-mono text-xs`} />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <CopyPixButton value={code} />
              {whatsapp && (
                <a href={`${whatsapp}?text=${message}`} target="_blank" rel="noopener noreferrer" id="pix-whatsapp" className={SECONDARY}>
                  Enviar comprovante no WhatsApp
                </a>
              )}
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-azul-logo">
          O código Pix deste pedido não está mais disponível. Fale com a gente em{" "}
          <a href={`mailto:${STORE.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
            {STORE.supportEmail}
          </a>
          .
        </p>
      )}
    </div>
  );
}

function HostedPayment({ order }) {
  const url = providerUrl(order.payment?.url);
  const provider = order.paymentMethod === "infinitepay" ? "InfinitePay" : "NOWPayments";
  const partial = order.payment?.status === "partially_paid";
  return (
    <div className="rounded-xl bg-amarelo/25 p-4 ring-1 ring-amarelo" role="status" data-hosted-payment>
      <p className="text-sm font-black text-azul-marinho">{paymentStatusLabel(order.payment?.status)}</p>
      <p className="mt-1 text-sm leading-relaxed text-azul-logo">
        Seu pedido de {formatBRL(order.total)} aguarda a confirmação do pagamento pela {provider}.
        {partial ? " Recebemos só uma parte do valor: complete o pagamento para o pedido ser aprovado." : " Quando o pagamento for aprovado, este pedido passa a \"Pagamento aprovado\" sozinho."}
      </p>
      {url && isHostedPayment(order.paymentMethod) && (
        <a href={url} target="_blank" rel="noopener noreferrer" id="payment-continue" className={`${PRIMARY} mt-3 inline-flex`}>
          Continuar pagamento
        </a>
      )}
    </div>
  );
}

function PaymentNotice({ order }) {
  if (order.status === "awaiting_payment") {
    if (order.paymentMethod === "pix_cora") return <PixPayment order={order} />;
    if (isHostedPayment(order.paymentMethod)) return <HostedPayment order={order} />;
    return (
      <div className="rounded-xl bg-amarelo/25 p-4 ring-1 ring-amarelo" role="status">
        <p className="text-sm font-black text-azul-marinho">Aguardando pagamento</p>
        <p className="mt-1 text-sm leading-relaxed text-azul-logo">
          Recebemos seu pedido de {formatBRL(order.total)}. Para concluir a compra, fale com a gente em{" "}
          <a href={`mailto:${STORE.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
            {STORE.supportEmail}
          </a>
          .
        </p>
      </div>
    );
  }
  const refunded = order.payment?.status === "refunded";
  const closed = CLOSED.has(order.status);
  return (
    <div className={closed ? "rounded-xl bg-selo-vermelho/10 p-4 ring-1 ring-selo-vermelho/30" : "rounded-xl bg-selo-verde/10 p-4 ring-1 ring-selo-verde/30"} role="status" data-refunded={refunded ? "true" : undefined}>
      <p className={`text-sm font-black ${closed ? "text-selo-vermelho" : "text-selo-verde"}`}>{refunded ? "Pagamento estornado" : statusLabel(order.status)}</p>
      <p className="mt-1 text-sm leading-relaxed text-azul-logo">
        {refunded
          ? `O pagamento de ${formatBRL(order.total)} foi estornado e volta pelo mesmo meio de pagamento, no prazo do seu banco ou da operadora. `
          : order.paidAt
            ? `Pagamento aprovado em ${formatDateTime(order.paidAt)}. `
            : ""}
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
    let timer = null;
    let attempts = 0;
    setState({ status: "loading", order: null, message: "" });
    const load = () =>
      getOrder(orderId)
        .then((data) => {
          if (!alive) return;
          setState({ status: "ready", order: data.order, message: "" });
          if (data.order?.status === "awaiting_payment" && attempts < POLL_LIMIT) {
            attempts++;
            timer = setTimeout(load, POLL_MS);
          }
        })
        .catch((error) => {
          if (alive) setState((current) => (current.status === "ready" ? current : { status: "error", order: null, message: error.message }));
        });
    load();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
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
            {order.review && (
              <p className="mt-4 rounded-xl bg-fundo px-4 py-3 text-sm text-azul-logo" data-order-review>
                Como foi receber seu pedido?{" "}
                <Link to={order.review.url} id="order-review-link" className="font-bold text-azul-vibrante hover:underline">
                  Avaliar minha compra
                </Link>
              </p>
            )}
            {order.status === "awaiting_payment" && (
              <p className="mt-2 text-xs text-azul-logo" role="status" data-order-polling>
                Verificando o pagamento automaticamente…
              </p>
            )}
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
          <OrderTickets key={`${order.id}-tickets`} orderId={order.id} />
          {order.status !== "cancelled" && <AttributionPrompt key={`${order.id}-attribution`} order={order} />}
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
