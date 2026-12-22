import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ProductImage from "../components/ProductImage";
import Toast from "../components/Toast";
import { StatusBadge } from "../components/OrderParts";
import { AdminError, adminCancel, adminKpis, adminLogin, adminLogout, adminOrders, adminPay, adminReply, adminShip, adminTickets } from "../lib/admin";
import { copyText } from "../lib/clipboard";
import { CHECKLIST, CARRIERS, EXTENSION_READY_EVENT, dispatchAttributes, dispatchData, dispatchFields, emptyChecks, hasDispatchExtension, originLabel, readyToShip, sendDispatchToExtension } from "../lib/dispatch";
import { formatBRL, formatDateTime } from "../lib/format";
import { ERROR, INPUT, LABEL, PRIMARY } from "../lib/formStyles";
import { paymentLabel, paymentStatusLabel } from "../lib/orders";
import { useDebouncedValue } from "../lib/useDebouncedValue";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const CARD = "rounded-xl bg-white ring-1 ring-black/5";
const BUTTON = "rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-azul-logo transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60";
const DANGER = "rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-selo-vermelho ring-1 ring-selo-vermelho transition hover:bg-selo-vermelho/5 disabled:cursor-not-allowed disabled:opacity-60";
const CONFIRM = "rounded-lg bg-selo-verde px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60";
const FILTERS = [
  { id: "", label: "Todos" },
  { id: "paid", label: "Para enviar" },
  { id: "awaiting_payment", label: "Aguardando pagamento" },
  { id: "pix_cora", label: "Aguardando Pix (Cora)" },
  { id: "shipped", label: "Enviados" },
  { id: "delivered", label: "Entregues" },
  { id: "cancelled", label: "Cancelados" },
];
const KPIS = [
  ["revenueToday", "Faturamento hoje"],
  ["revenueMonth", "Faturamento do mês"],
  ["averageTicket", "Ticket médio (mês)"],
  ["openTickets", "Chamados abertos"],
];
const CORA = "pix_cora";
const filterQuery = (id) => (id === CORA ? { status: "awaiting_payment", method: CORA } : { status: id, method: "" });
const NOTICE = {
  awaiting_payment: ["bg-amarelo/25 ring-amarelo", "text-azul-marinho", "Aguardando pagamento"],
  paid: ["bg-selo-verde/10 ring-selo-verde/30", "text-selo-verde", "Pagamento confirmado"],
  shipped: ["bg-azul-vibrante/10 ring-azul-vibrante/30", "text-azul-vibrante", "Pedido enviado"],
  delivered: ["bg-selo-verde/10 ring-selo-verde/30", "text-selo-verde", "Pedido entregue"],
  cancelled: ["bg-selo-vermelho/10 ring-selo-vermelho/30", "text-selo-vermelho", "Pedido cancelado"],
};

export default function Admin() {
  useDocumentMeta("Painel", undefined, { robots: "noindex, nofollow" });
  const [session, setSession] = useState("loading");
  const [kpis, setKpis] = useState(null);
  const [attempt, retry] = useState(0);

  const guard = useCallback(async (request) => {
    try {
      return { ok: true, data: await request() };
    } catch (error) {
      if (error.status === 401) setSession("anonymous");
      else if (error.status === 503) setSession("unavailable");
      return { ok: false, error };
    }
  }, []);
  const refreshKpis = useCallback(async () => {
    const result = await guard(adminKpis);
    if (result.ok) setKpis(result.data.kpis);
    return result;
  }, [guard]);

  useEffect(() => {
    let alive = true;
    adminKpis()
      .then((data) => {
        if (!alive) return;
        setKpis(data.kpis);
        setSession("ready");
      })
      .catch((error) => {
        if (alive) setSession(error.status === 503 ? "unavailable" : "anonymous");
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  if (session === "loading") {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center text-azul-logo" role="status">
        Abrindo o painel…
      </main>
    );
  }
  if (session === "unavailable") {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <h1 className="text-3xl font-black text-azul-marinho">Painel indisponível no momento</h1>
        <p className="mt-3 leading-relaxed text-azul-logo" id="admin-unavailable">
          A chave de acesso do painel ainda não foi configurada neste ambiente. Depois que ela for cadastrada, este painel volta a funcionar.
        </p>
        <button type="button" onClick={() => retry((value) => value + 1)} className={`${PRIMARY} mt-6`}>
          Tentar novamente
        </button>
      </main>
    );
  }
  if (session === "anonymous") return <LoginScreen onEnter={(data) => (setKpis(data.kpis), setSession("ready"))} />;
  return (
    <Panel
      kpis={kpis}
      guard={guard}
      refreshKpis={refreshKpis}
      leave={async () => {
        await adminLogout().catch(() => {});
        setSession("anonymous");
      }}
    />
  );
}

function LoginScreen({ onEnter }) {
  const [token, setToken] = useState("");
  const [state, setState] = useState({ busy: false, message: "" });

  const submit = async (event) => {
    event.preventDefault();
    if (state.busy) return;
    const value = token.trim();
    if (!value) {
      setState({ busy: false, message: "Informe a chave de acesso." });
      return;
    }
    setState({ busy: true, message: "" });
    try {
      await adminLogin(value);
      const data = await adminKpis();
      setToken("");
      onEnter(data);
    } catch (error) {
      setState({ busy: false, message: error instanceof AdminError ? error.message : "Não foi possível entrar. Tente novamente." });
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <h1 className="text-3xl font-black text-azul-marinho">Painel MeLLi Max</h1>
      <p className="mt-2 leading-relaxed text-azul-logo">Acesso restrito à equipe da loja. Entre com a chave de acesso do painel.</p>
      <form onSubmit={submit} className={`${CARD} mt-6 p-5 sm:p-6`} aria-labelledby="admin-login-title">
        <h2 id="admin-login-title" className="text-lg font-bold text-azul-marinho">
          Entrar no painel
        </h2>
        <label htmlFor="admin-token" className={`${LABEL} mt-4 block`}>
          Chave de acesso
        </label>
        <input
          id="admin-token"
          type="password"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck="false"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          className={INPUT}
        />
        <button type="submit" id="admin-login" disabled={state.busy} className={`${PRIMARY} mt-4 w-full`}>
          {state.busy ? "Entrando…" : "Entrar"}
        </button>
        {state.message && (
          <p className={`${ERROR} mt-3`} id="admin-error" role="alert">
            {state.message}
          </p>
        )}
      </form>
    </main>
  );
}

function Panel({ kpis, guard, refreshKpis, leave }) {
  const [tab, setTab] = useState("orders");
  const [version, bump] = useState(0);
  const [toast, setToast] = useState(null);
  const notify = (message) => setToast({ id: Date.now(), message });
  const changed = useCallback(() => bump((value) => value + 1), []);
  const onChanged = useCallback(async () => {
    await refreshKpis();
    changed();
  }, [refreshKpis, changed]);

  const onTabKey = (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    setTab(tab === "orders" ? "tickets" : "orders");
    document.getElementById(`admin-tab-${tab === "orders" ? "tickets" : "orders"}`)?.focus();
  };

  return (
    <div className="min-h-screen bg-fundo text-azul-logo">
      <header className="bg-azul-marinho text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <h1 className="text-lg font-black">Painel MeLLi Max</h1>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                refreshKpis().then((result) => result.ok && notify("Indicadores atualizados."));
                changed();
              }}
              className="rounded-lg border border-white/40 px-3 py-2 text-sm font-bold transition hover:bg-white/10"
            >
              Atualizar
            </button>
            <button type="button" id="admin-logout" onClick={leave} className="rounded-lg bg-white px-4 py-2 text-sm font-bold text-azul-marinho transition hover:bg-gray-100">
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {KPIS.map(([key, label]) => (
            <div key={key} data-kpi={key} className={`${CARD} p-4`}>
              <p className="text-xs font-bold uppercase tracking-wide text-azul-logo">{label}</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-azul-marinho">{key === "openTickets" ? kpis?.[key] ?? 0 : formatBRL(kpis?.[key] ?? 0)}</p>
            </div>
          ))}
        </section>

        <div role="tablist" aria-label="Áreas do painel" onKeyDown={onTabKey} className="mt-6 flex gap-1 border-b border-gray-200">
          {[
            ["orders", "Pedidos"],
            ["tickets", `Chamados${kpis?.openTickets ? ` (${kpis.openTickets})` : ""}`],
          ].map(([id, label]) => (
            <button
              key={id}
              id={`admin-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls="admin-panel"
              onClick={() => setTab(id)}
              className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-bold transition ${tab === id ? "border-azul-vibrante text-azul-vibrante" : "border-transparent hover:text-azul-marinho"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${tab}`} className="mt-4">
          {tab === "orders" ? (
            <OrdersQueue kpis={kpis} version={version} notify={notify} guard={guard} onChanged={onChanged} />
          ) : (
            <TicketsQueue version={version} notify={notify} guard={guard} />
          )}
        </div>
      </main>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

function ConfirmButton({ id, label, confirmLabel, onConfirm, busy, className }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const timer = setTimeout(() => setArmed(false), 8000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        id={id}
        type="button"
        aria-pressed={armed}
        disabled={busy}
        onClick={() => {
          if (!armed) setArmed(true);
          else {
            setArmed(false);
            onConfirm();
          }
        }}
        className={className}
      >
        {armed ? confirmLabel : label}
      </button>
      {armed && (
        <button type="button" onClick={() => setArmed(false)} className="text-xs font-semibold text-azul-logo underline">
          Cancelar
        </button>
      )}
    </span>
  );
}

function CopyBlock({ field }) {
  const [state, setState] = useState("");
  useEffect(() => {
    if (!state) return undefined;
    const timer = setTimeout(() => setState(""), 1800);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <li data-copy={field.key} className="rounded-lg bg-fundo p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-azul-logo">{field.label}</p>
      <p className="mt-0.5 break-words text-sm font-semibold text-azul-marinho" data-value>
        {field.value || <span className="font-normal text-azul-logo">{field.empty}</span>}
      </p>
      {field.value && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={`Copiar ${field.label}`}
            onClick={async () => setState((await copyText(field.value)) ? "ok" : "fail")}
            className="rounded-md bg-white px-2.5 py-1 text-xs font-bold text-azul-vibrante ring-1 ring-azul-vibrante transition hover:bg-azul-vibrante/5"
          >
            Copiar
          </button>
          {state === "ok" && <span className="text-xs font-bold text-selo-verde">Copiado!</span>}
          {state === "fail" && <span className="text-xs font-bold text-selo-vermelho">Não foi possível copiar</span>}
        </div>
      )}
    </li>
  );
}

function StatusNotice({ order }) {
  const [tone, color, title] = NOTICE[order.status] ?? ["bg-gray-100 ring-gray-200", "text-azul-marinho", "Em análise"];
  const detail = {
    awaiting_payment:
      order.paymentMethod === "infinitepay"
        ? "A confirmação chega sozinha quando o pagamento é aprovado na InfinitePay; confira antes de enviar."
        : order.paymentMethod === "crypto_nowpayments"
          ? "A confirmação chega sozinha quando a blockchain confirma o pagamento; confira antes de enviar."
          : "Confira o extrato da conta Cora e confirme abaixo somente depois que o dinheiro cair.",
    paid: `Recebido em ${order.paidAt ? formatDateTime(order.paidAt) : "data não registrada"}. Faça a conferência obrigatória e salve o envio.`,
    shipped: `Enviado ${order.shippedAt ? `em ${formatDateTime(order.shippedAt)}` : ""} por ${order.carrier || "transportadora não registrada"}. Rastreio: ${order.trackingCode || "não informado"}.`,
    delivered: `Rastreio: ${order.trackingCode || "não informado"}.`,
    cancelled: "Pedido cancelado. Nenhum envio é necessário.",
  }[order.status];
  return (
    <div className={`rounded-xl p-4 ring-1 ${tone}`} role="status">
      <p className={`text-sm font-black ${color}`}>{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-azul-logo">{detail}</p>
    </div>
  );
}

function DispatchCard({ order, notify, guard, onChanged }) {
  const [checks, setChecks] = useState(emptyChecks);
  const [form, setForm] = useState({ trackingCode: "", carrier: "" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [extension, setExtension] = useState(hasDispatchExtension);
  const [sending, setSending] = useState(false);
  const fields = useMemo(() => dispatchFields(order.customer), [order.customer]);
  const shippable = order.status === "paid";
  const ready = shippable && readyToShip(order, checks, form) && !busy;

  const act = async (name, request, message) => {
    setBusy(name);
    setError("");
    const result = await guard(request);
    setBusy("");
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    notify(message);
    await onChanged();
  };

  useEffect(() => {
    const ready = () => setExtension(true);
    document.addEventListener(EXTENSION_READY_EVENT, ready);
    return () => document.removeEventListener(EXTENSION_READY_EVENT, ready);
  }, []);

  const sendToExtension = async () => {
    setSending(true);
    const result = await sendDispatchToExtension(dispatchData(order));
    setSending(false);
    notify(result?.ok ? `Pedido #${order.id} pronto na extensão.` : "Não foi possível enviar o pedido para a extensão. Abra o ícone dela nesta página do painel e tente de novo.");
  };

  return (
    <section id="dispatch-card" className={CARD} aria-labelledby="dispatch-title" {...dispatchAttributes(order)}>
      <header className="border-b border-gray-100 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="dispatch-title" className="text-xl font-black text-azul-marinho">
            Despacho do pedido #{order.id}
          </h2>
          <StatusBadge status={order.status} />
        </div>
        <p className="mt-1 break-words text-sm text-azul-logo">
          Feito em {formatDateTime(order.createdAt)} · {paymentLabel(order.paymentMethod)}
          {order.customer.email ? ` · ${order.customer.email}` : ""}
        </p>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {[
            ...(order.paymentMethod === CORA && order.paymentTxid ? [["Txid Pix", order.paymentTxid]] : []),
            ...(order.status === "awaiting_payment" && order.paymentStatus && order.paymentStatus !== "awaiting" ? [["Situação do pagamento", paymentStatusLabel(order.paymentStatus)]] : []),
            ["Subtotal", formatBRL(order.subtotal)],
            ...(order.couponDiscount > 0 ? [[`Cupom Genius ${order.couponCode}`.trim(), `−${formatBRL(order.couponDiscount)}`]] : []),
            ...(order.paymentDiscount > 0 ? [[`Desconto no ${paymentLabel(order.paymentMethod)}`, `−${formatBRL(order.paymentDiscount)}`]] : []),
            ["Total", formatBRL(order.total)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="inline text-azul-logo">{label} </dt>
              <dd className={`inline tabular-nums ${label === "Total" ? "font-black text-azul-marinho" : "text-azul-logo"}`}>{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <div className="space-y-6 p-5 sm:p-6">
        <StatusNotice order={order} />

        {order.status === "awaiting_payment" && (
          <div className="flex flex-wrap items-center gap-2">
            {order.paymentMethod === CORA ? (
              <button type="button" id="confirm-payment" disabled={Boolean(busy)} onClick={() => act("pay", () => adminPay(order.id), `Pagamento do pedido #${order.id} confirmado.`)} className={CONFIRM}>
                Confirmar Pagamento
              </button>
            ) : (
              <ConfirmButton
                id="confirm-payment"
                label="Confirmar pagamento recebido"
                confirmLabel={`Clique de novo para confirmar ${formatBRL(order.total)}`}
                busy={Boolean(busy)}
                onConfirm={() => act("pay", () => adminPay(order.id), `Pagamento do pedido #${order.id} confirmado.`)}
                className={CONFIRM}
              />
            )}
            <ConfirmButton
              id="cancel-order"
              label="Cancelar pedido"
              confirmLabel="Clique de novo para cancelar"
              busy={Boolean(busy)}
              onConfirm={() => act("cancel", () => adminCancel(order.id), `Pedido #${order.id} cancelado.`)}
              className={DANGER}
            />
          </div>
        )}

        <section aria-labelledby="dispatch-items-title">
          <h3 id="dispatch-items-title" className="text-base font-bold text-azul-marinho">
            {shippable ? "Produtos para comprar" : "Produtos do pedido"}
          </h3>
          <ul className="mt-2 divide-y divide-gray-100">
            {order.items.map((item) => (
              <li
                key={`${item.productId}-${item.sku}`}
                data-dispatch-item
                data-dispatch-sku={item.sku}
                data-dispatch-qty={item.qty}
                data-dispatch-title={item.title}
                data-dispatch-supplier-url={item.supplierUrl ?? ""}
                data-dispatch-variant={item.variantLabel ?? ""}
                className="flex gap-3 py-3"
              >
                <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-fundo" aria-hidden="true">
                  <ProductImage image={item.image} alt="" size={128} className="h-full w-full object-contain" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-5 text-azul-marinho">{item.title}</p>
                  {item.variantLabel && (
                    <p data-dispatch-variant-label className="mt-1 rounded-md bg-fundo px-2 py-1 text-xs font-bold text-azul-marinho">
                      Variação escolhida: {item.variantLabel}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-azul-logo">
                    SKU <span data-sku>{item.sku}</span> · Quantidade <span data-qty>{item.qty}</span> · Origem: {originLabel(item.origin)}
                  </p>
                  {item.supplierUrl ? (
                    <a
                      href={item.supplierUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="mt-2 inline-block rounded-lg bg-amarelo px-3 py-1.5 text-xs font-black text-azul-marinho transition hover:bg-amarelo-capa"
                    >
                      Abrir Fornecedor no AliExpress
                    </a>
                  ) : (
                    <span className="mt-2 inline-block rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-bold text-azul-logo">Fornecedor sem link cadastrado</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="dispatch-address-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 id="dispatch-address-title" className="text-base font-bold text-azul-marinho">
                Dados de quem recebe
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-azul-logo">Copie um campo de cada vez e cole no formulário do fornecedor.</p>
            </div>
            {extension && (
              <button type="button" id="dispatch-send-extension" disabled={sending} onClick={sendToExtension} className={BUTTON}>
                {sending ? "Enviando…" : "Enviar para Extensão"}
              </button>
            )}
          </div>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {fields.map((field) => (
              <CopyBlock key={field.key} field={field} />
            ))}
          </ul>
        </section>

        {shippable && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (ready) act("ship", () => adminShip(order.id, { trackingCode: form.trackingCode.trim(), carrier: form.carrier.trim() }), `Envio do pedido #${order.id} salvo com o rastreio.`);
            }}
          >
            <fieldset className="rounded-xl bg-fundo p-4" aria-describedby="ship-hint">
              <legend className="sr-only">Conferência obrigatória antes de enviar</legend>
              <p className="text-sm font-black text-azul-marinho" aria-hidden="true">
                Conferência obrigatória antes de enviar
              </p>
              <ul className="mt-3 space-y-2">
                {CHECKLIST.map((item, index) => (
                  <li key={item.key}>
                    <label className="flex cursor-pointer items-start gap-2 text-sm font-semibold text-azul-logo">
                      <input
                        type="checkbox"
                        data-check={item.key}
                        checked={checks[item.key]}
                        disabled={Boolean(busy)}
                        onChange={(event) => setChecks((current) => ({ ...current, [item.key]: event.target.checked }))}
                        className="mt-0.5 h-5 w-5 accent-selo-verde"
                      />
                      <span>
                        {index + 1}. {item.label}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="tracking-code" className={LABEL}>
                  Código de rastreio
                </label>
                <input
                  id="tracking-code"
                  value={form.trackingCode}
                  disabled={Boolean(busy)}
                  onChange={(event) => setForm((current) => ({ ...current, trackingCode: event.target.value }))}
                  className={INPUT}
                  placeholder="Ex.: JTBR12345678"
                  autoComplete="off"
                />
              </div>
              <div>
                <label htmlFor="carrier" className={LABEL}>
                  Transportadora
                </label>
                <input
                  id="carrier"
                  list="carrier-list"
                  value={form.carrier}
                  disabled={Boolean(busy)}
                  onChange={(event) => setForm((current) => ({ ...current, carrier: event.target.value }))}
                  className={INPUT}
                  placeholder="Ex.: J&T Express"
                  autoComplete="off"
                />
                <datalist id="carrier-list">
                  {CARRIERS.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="submit" id="ship-submit" disabled={!ready} className={PRIMARY}>
                {busy ? "Salvando…" : "Salvar envio"}
              </button>
              <p id="ship-hint" className="text-xs leading-relaxed text-azul-logo">
                {ready ? "Confira o rastreio e salve o envio." : "Para salvar, marque as 4 conferências e preencha o código de rastreio e a transportadora."}
              </p>
            </div>
          </form>
        )}
        {error && (
          <p className={ERROR} role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

function OrdersQueue({ kpis, version, notify, guard, onChanged }) {
  const [filter, setFilter] = useState("paid");
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search, 300);
  const query = `${filter}|${term.trim()}`;
  const [state, setState] = useState({ status: "loading", query: "", version: -1, orders: [], message: "" });
  const [selected, setSelected] = useState(null);
  const [confirming, setConfirming] = useState(0);
  const busy = state.status === "loading" || state.query !== query || state.version !== version;
  const orders = state.query === query ? state.orders : [];
  const total = Object.values(kpis?.byStatus ?? {}).reduce((sum, value) => sum + value, 0);

  const sequence = useRef(0);
  const load = useCallback(async () => {
    const current = ++sequence.current;
    const result = await guard(() => adminOrders({ ...filterQuery(filter), q: term.trim() }));
    if (current !== sequence.current) return;
    if (result.ok) setState({ status: "ready", query, version, orders: result.data.orders ?? [], message: "" });
    else setState({ status: "error", query, version, orders: [], message: result.error.message });
  }, [filter, term, query, version, guard]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!orders.some((order) => order.id === selected)) setSelected(orders[0]?.id ?? null);
  }, [orders, selected]);

  const order = orders.find((entry) => entry.id === selected) ?? null;

  const confirmPix = async (entry) => {
    setConfirming(entry.id);
    const result = await guard(() => adminPay(entry.id));
    setConfirming(0);
    if (!result.ok) {
      notify(result.error.message);
      return;
    }
    notify(`Pagamento do pedido #${entry.id} confirmado.`);
    await onChanged();
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <section className={`${CARD} order-last self-start p-4 lg:order-first`} aria-labelledby="queue-title">
        <h2 id="queue-title" className="text-base font-bold text-azul-marinho">
          Fila de pedidos
        </h2>
        <div role="group" aria-label="Filtrar pedidos por status" className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
          {FILTERS.map((item) => {
            const count = item.id === CORA ? kpis?.awaitingByMethod?.pix_cora ?? 0 : item.id ? kpis?.byStatus?.[item.id] ?? 0 : total;
            return (
              <button
                key={item.id}
                type="button"
                data-filter={item.id || "all"}
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${filter === item.id ? "bg-azul-marinho text-white" : "bg-white text-azul-logo ring-1 ring-gray-300 hover:bg-gray-50"}`}
              >
                {item.label} <span className="tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>
        <label htmlFor="order-search" className={`${LABEL} mt-3 block`}>
          Buscar pedido
        </label>
        <input
          id="order-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Número, nome, CPF ou e-mail"
          className={INPUT}
        />
        <p className="mt-3 text-xs text-azul-logo" role="status">
          {busy ? "Carregando pedidos…" : `${orders.length} ${orders.length === 1 ? "pedido" : "pedidos"} nesta fila`}
        </p>
        {state.status === "error" && !busy && (
          <div className={`${ERROR} mt-2`} role="alert">
            {state.message}
            <button type="button" onClick={load} className="ml-2 font-bold text-azul-vibrante underline">
              Tentar novamente
            </button>
          </div>
        )}
        {!busy && state.status !== "error" && orders.length === 0 && (
          <p className="mt-3 rounded-lg bg-fundo p-4 text-sm leading-relaxed text-azul-logo">Nenhum pedido nesta fila.</p>
        )}
        {orders.length > 0 && (
          <ul className={`mt-3 space-y-2 ${busy ? "pointer-events-none opacity-50" : ""}`} aria-label="Pedidos" aria-busy={busy}>
            {orders.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  data-order-row={entry.id}
                  aria-pressed={entry.id === selected}
                  onClick={() => setSelected(entry.id)}
                  className={`w-full rounded-lg p-3 text-left transition ${entry.id === selected ? "bg-azul-vibrante/10 ring-2 ring-azul-vibrante" : "bg-fundo hover:bg-gray-100"}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-black text-azul-marinho">#{entry.id}</span>
                    <StatusBadge status={entry.status} />
                  </span>
                  <span className="mt-1 block truncate text-sm text-azul-logo">{entry.customer.fullName || entry.customer.email || "Sem nome"}</span>
                  <span className="mt-0.5 flex items-center justify-between gap-2 text-xs text-azul-logo">
                    <span>{formatDateTime(entry.createdAt)}</span>
                    <span className="font-bold tabular-nums text-azul-marinho">{formatBRL(entry.total)}</span>
                  </span>
                </button>
                {filter === CORA && (
                  <span className="mt-1.5 flex flex-wrap items-center gap-2 pl-1">
                    <span className="break-all font-mono text-xs text-azul-logo" data-order-txid={entry.id}>
                      Txid {entry.paymentTxid || "não registrado"}
                    </span>
                    <button type="button" id={`confirm-pix-${entry.id}`} disabled={Boolean(confirming)} onClick={() => confirmPix(entry)} className={`${CONFIRM} px-3 py-1.5 text-xs disabled:opacity-60`}>
                      {confirming === entry.id ? "Confirmando…" : "Confirmar Pagamento"}
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="order-first lg:order-last">
        {order ? (
          <DispatchCard key={order.id} order={order} notify={notify} guard={guard} onChanged={onChanged} />
        ) : (
          <section className={`${CARD} p-6 text-sm leading-relaxed text-azul-logo`}>
            Escolha um pedido na fila para abrir o card de despacho com os dados de quem recebe e a conferência obrigatória.
          </section>
        )}
      </div>
    </div>
  );
}

function TicketsQueue({ version, notify, guard }) {
  const [state, setState] = useState({ status: "loading", tickets: [], message: "" });
  const [replies, setReplies] = useState({});
  const [busy, setBusy] = useState(0);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    let alive = true;
    setState((current) => ({ ...current, status: "loading" }));
    adminTickets()
      .then((data) => {
        if (alive) setState({ status: "ready", tickets: data.tickets ?? [], message: "" });
      })
      .catch((error) => {
        if (!alive) return;
        if (error.status === 401 || error.status === 503) guard(() => Promise.reject(error));
        setState({ status: "ready", tickets: [], message: error.message });
      });
    return () => {
      alive = false;
    };
  }, [version, guard]);

  const answer = async (ticket, payload) => {
    setBusy(ticket.id);
    setErrors((current) => ({ ...current, [ticket.id]: "" }));
    const result = await guard(() => adminReply(ticket.id, payload));
    setBusy(0);
    if (!result.ok) {
      setErrors((current) => ({ ...current, [ticket.id]: result.error.message }));
      return;
    }
    setReplies((current) => ({ ...current, [ticket.id]: "" }));
    notify(payload.close ? `Chamado #${ticket.id} encerrado.` : `Resposta do chamado #${ticket.id} salva.`);
    const fresh = await guard(adminTickets);
    if (fresh.ok) setState({ status: "ready", tickets: fresh.data.tickets ?? [], message: "" });
  };

  return (
    <section className={CARD} aria-labelledby="tickets-title">
      <h2 id="tickets-title" className="border-b border-gray-100 p-5 text-lg font-bold text-azul-marinho sm:p-6">
        Chamados de pós-venda
      </h2>
      <div className="p-5 sm:p-6">
        {state.status === "loading" && (
          <p className="text-azul-logo" role="status">
            Carregando chamados…
          </p>
        )}
        {state.message && (
          <p className={ERROR} role="alert">
            {state.message}
          </p>
        )}
        {state.status === "ready" && !state.message && state.tickets.length === 0 && <p className="text-sm leading-relaxed text-azul-logo">Nenhum chamado no momento.</p>}
        <ul className="space-y-3">
          {state.tickets.map((ticket) => (
            <li key={ticket.id} data-ticket={ticket.id} className="rounded-xl bg-fundo p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-black text-azul-marinho">
                  #{ticket.id} · {ticket.subject}
                </p>
                <span className={`rounded-full px-3 py-1 text-xs font-black uppercase tracking-wide ${ticket.status === "open" ? "bg-amarelo text-azul-marinho" : "bg-selo-verde/10 text-selo-verde"}`}>
                  {ticket.status === "open" ? "Aberto" : "Encerrado"}
                </span>
              </div>
              <p className="mt-1 text-xs text-azul-logo">
                {ticket.customer.name || "Sem nome"}
                {ticket.customer.email ? ` · ${ticket.customer.email}` : ""}
                {ticket.orderId ? ` · Pedido #${ticket.orderId}` : ""} · {formatDateTime(ticket.createdAt)}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-azul-logo">{ticket.message}</p>
              {ticket.status === "open" ? (
                <div className="mt-3">
                  <label htmlFor={`ticket-reply-${ticket.id}`} className={LABEL}>
                    Resposta
                  </label>
                  <textarea
                    id={`ticket-reply-${ticket.id}`}
                    rows={3}
                    value={replies[ticket.id] ?? ""}
                    onChange={(event) => setReplies((current) => ({ ...current, [ticket.id]: event.target.value }))}
                    className={`${INPUT} resize-y`}
                    placeholder="Escreva a resposta ao cliente"
                  />
                  {errors[ticket.id] && (
                    <p className={`${ERROR} mt-2`} role="alert">
                      {errors[ticket.id]}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-ticket-action="reply"
                      disabled={busy === ticket.id || !(replies[ticket.id] ?? "").trim()}
                      onClick={() => answer(ticket, { reply: replies[ticket.id] })}
                      className={BUTTON}
                    >
                      Responder
                    </button>
                    <button
                      type="button"
                      data-ticket-action="close"
                      disabled={busy === ticket.id || !(replies[ticket.id] ?? "").trim()}
                      onClick={() => answer(ticket, { reply: replies[ticket.id], close: true })}
                      className={CONFIRM}
                    >
                      Responder e encerrar
                    </button>
                    <ConfirmButton
                      label="Encerrar sem resposta"
                      confirmLabel="Clique de novo para encerrar"
                      busy={busy === ticket.id}
                      onConfirm={() => answer(ticket, { close: true })}
                      className={DANGER}
                    />
                  </div>
                </div>
              ) : (
                <p className="mt-3 rounded-lg bg-white p-3 text-sm leading-relaxed text-azul-logo">
                  <strong className="font-bold text-azul-marinho">Resposta: </strong>
                  {ticket.adminReply || "Encerrado sem resposta."}
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
