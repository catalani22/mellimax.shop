import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AuthForm from "../components/AuthForm";
import { useAuth } from "../lib/auth";
import { getOrder, verifyInfinitePay } from "../lib/orders";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const RETRY_MS = 3000;
const RETRIES = 3;

function Page({ children }) {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-3xl font-black text-azul-marinho">Confirmação do pedido</h1>
      {children}
    </main>
  );
}

export default function OrderConfirmation() {
  useDocumentMeta("Confirmação do pedido", "Confirmação do pagamento do seu pedido na MeLLi Max Shop.", { robots: "noindex" });
  const { status } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const raw = params.get("order") ?? params.get("order_nsu") ?? "";
  const orderId = /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  const [attempts, setAttempts] = useState(0);

  useEffect(() => {
    if (status !== "authenticated" || !orderId) return undefined;
    let alive = true;
    let timer = null;
    const payload = { orderId, transactionNsu: params.get("transaction_nsu") ?? "", slug: params.get("slug") ?? "" };
    const verify = Boolean(payload.transactionNsu && payload.slug);
    let attempt = 0;
    const run = async () => {
      try {
        if (verify) await verifyInfinitePay(payload);
        else await getOrder(orderId);
        if (alive) navigate(`/pedido/${orderId}`, { replace: true });
      } catch (error) {
        attempt++;
        if (!alive) return;
        if (error.status === 502 && attempt <= RETRIES) {
          setAttempts(attempt);
          timer = setTimeout(run, RETRY_MS);
        } else navigate(`/pedido/${orderId}`, { replace: true });
      }
    };
    run();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [orderId, status, navigate, params]);

  if (!orderId) {
    return (
      <Page>
        <p className="mt-3 leading-relaxed text-azul-logo">Não encontramos este pedido.</p>
        <Link to="/minha-conta" className="mt-6 inline-block rounded-lg bg-azul-vibrante px-5 py-3 text-sm font-bold text-white transition hover:bg-azul-claro">
          Ver meus pedidos
        </Link>
      </Page>
    );
  }
  if (status === "anonymous") {
    return (
      <Page>
        <p className="mt-2 leading-relaxed text-azul-logo">Entre na sua conta para ver a confirmação do pedido #{orderId}.</p>
        <section className="mt-6 rounded-xl bg-white p-6 ring-1 ring-black/5" aria-labelledby="confirm-signin-title">
          <h2 id="confirm-signin-title" className="text-lg font-bold text-azul-marinho">
            Entre para continuar
          </h2>
          <div className="mt-4">
            <AuthForm />
          </div>
        </section>
      </Page>
    );
  }
  return (
    <Page>
      <p className="mt-3 text-azul-logo" role="status" data-confirming={attempts}>
        {attempts ? "Ainda confirmando com o meio de pagamento, aguarde…" : "Confirmando seu pagamento…"}
      </p>
    </Page>
  );
}
