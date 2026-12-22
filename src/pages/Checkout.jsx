import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AddressFields from "../components/AddressFields";
import AuthForm, { Field } from "../components/AuthForm";
import ProductImage from "../components/ProductImage";
import { UFS, emptyAddress } from "../lib/address";
import { useAuth } from "../lib/auth";
import { cartSubtotal, deliveryWindow, withCatalog } from "../lib/cart";
import { formatCep, formatCpf, formatPhone, isValidCpf, onlyDigits } from "../lib/documents";
import { formatBRL, formatDateShort } from "../lib/format";
import { ERROR, INPUT, PRIMARY } from "../lib/formStyles";
import { geniusSummary, validateCouponCode } from "../lib/genius";
import { PAYMENT_DISCOUNTS, priceBreakdown } from "../lib/geniusRules";
import { PAYMENT_OPTIONS, createOrder, paymentMethods } from "../lib/orders";
import { STORE } from "../lib/store";
import { useCart } from "../lib/useCart";
import { useCatalog } from "../lib/useCatalog";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const CARD = "rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6";
const SECONDARY = "rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-azul-vibrante ring-1 ring-azul-vibrante transition hover:bg-azul-vibrante/5 disabled:cursor-not-allowed disabled:opacity-60";
const INSTALLMENTS = 12;
const NO_COUPON = { state: "idle", percent: 0, validUntil: "", message: "" };
const ALL_METHODS = Object.fromEntries(PAYMENT_OPTIONS.map((option) => [option.id, true]));
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

function findProblems(form) {
  const problems = {};
  const text = (key) => String(form[key] ?? "").trim();
  if (text("fullName").length < 3) problems.fullName = "Informe o nome completo de quem recebe.";
  if (!isValidCpf(form.cpf)) problems.cpf = "Informe um CPF válido.";
  if (!form.birthDate) problems.birthDate = "Informe sua data de nascimento.";
  if (onlyDigits(form.phone).length < 10) problems.phone = "Informe um telefone com DDD.";
  if (onlyDigits(form.cep).length !== 8) problems.cep = "Informe um CEP válido.";
  if (text("street").length < 3) problems.street = "Informe a rua ou avenida.";
  if (!text("number")) problems.number = 'Informe o número. Se não houver, escreva "Sem número".';
  if (text("neighborhood").length < 2) problems.neighborhood = "Informe o bairro.";
  if (text("city").length < 2) problems.city = "Informe a cidade.";
  if (!UFS.includes(form.state)) problems.state = "Informe o estado (UF).";
  return problems;
}

function Page({ title, children }) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:py-12">
      <h1 className="text-3xl font-black text-azul-marinho">{title}</h1>
      {children}
    </main>
  );
}

function EmptyCart() {
  return (
    <Page title="Finalizar pedido">
      <div className="mx-auto mt-8 max-w-md rounded-xl bg-white p-8 text-center ring-1 ring-black/5">
        <p className="text-lg font-bold text-azul-marinho">Seu carrinho está vazio.</p>
        <p className="mt-2 leading-relaxed text-azul-logo">Adicione produtos para fechar o pedido.</p>
        <Link to="/" className={`${PRIMARY} mt-6 inline-flex`}>
          Ver produtos
        </Link>
      </div>
    </Page>
  );
}

function Summary({ lines, subtotal, couponPercent = 0, method = "pix_cora", coupon = null, note = "" }) {
  const totals = priceBreakdown(subtotal, { couponPercent, method });
  const windowDays = deliveryWindow(lines);
  return (
    <aside className={CARD} aria-labelledby="summary-title">
      <h2 id="summary-title" className="text-lg font-bold text-azul-marinho">
        Resumo do pedido
      </h2>
      <ul className="mt-3 divide-y divide-gray-100" aria-label="Produtos do pedido">
        {lines.map((line) => (
          <li key={line.id} className="flex gap-3 py-3">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-fundo" aria-hidden="true">
              <ProductImage image={line.image} alt="" size={128} className="h-full w-full object-contain" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-semibold leading-5 text-azul-marinho">{line.title}</p>
              {line.variant?.label && <p className="text-xs font-semibold text-azul-logo">{line.variant.label}</p>}
              <p className="mt-1 text-xs tabular-nums text-azul-logo">{line.qty} × {formatBRL(line.price)}</p>
            </div>
            <p className="shrink-0 text-sm font-bold tabular-nums text-azul-marinho">{formatBRL((Math.round(line.price * 100) * line.qty) / 100)}</p>
          </li>
        ))}
      </ul>
      <dl className="mt-3 space-y-1.5 border-t border-gray-100 pt-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-azul-logo">Subtotal</dt>
          <dd className="tabular-nums text-azul-logo">{formatBRL(totals.subtotal)}</dd>
        </div>
        {totals.coupon > 0 && (
          <div className="flex justify-between gap-4 text-selo-verde">
            <dt>Cupom Genius ({couponPercent}%)</dt>
            <dd className="tabular-nums">−{formatBRL(totals.coupon)}</dd>
          </div>
        )}
        {totals.payment > 0 && (
          <div className="flex justify-between gap-4 text-selo-verde">
            <dt>Desconto de {PAYMENT_DISCOUNTS[method] ?? 0}% ({method === "pix_cora" ? "Pix Direto" : "Cripto"})</dt>
            <dd className="tabular-nums">−{formatBRL(totals.payment)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4">
          <dt className="text-azul-logo">Frete</dt>
          <dd className="font-semibold text-selo-verde">Grátis</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-gray-200 pt-2 text-xl font-black text-azul-marinho">
          <dt>Total</dt>
          <dd className="tabular-nums" id="checkout-total">
            {formatBRL(totals.total)}
          </dd>
        </div>
      </dl>
      {method === "infinitepay" && (
        <p className="mt-1 text-xs text-azul-logo">
          ou até {INSTALLMENTS}x de {formatBRL(totals.total / INSTALLMENTS)} no cartão de crédito, nas condições do checkout da InfinitePay
        </p>
      )}
      {coupon?.state === "valid" && (
        <p className="mt-2 text-xs leading-relaxed text-azul-logo">
          Cupom Genius de {couponPercent}% aplicado{coupon.validUntil ? `, válido até ${formatDateShort(coupon.validUntil)}` : ""}. Ele soma com o desconto da forma de pagamento.
        </p>
      )}
      <p className="mt-3 text-xs leading-relaxed text-azul-logo">
        Entrega em todo Brasil de {windowDays ? `${windowDays[0]} a ${windowDays[1]}` : "4 a 8"} dias úteis. Preço final com todos os impostos e tributos já inclusos.
      </p>
      {note && <p className="mt-3 text-xs leading-relaxed text-azul-logo">{note}</p>}
    </aside>
  );
}

function SignIn({ lines, subtotal }) {
  return (
    <Page title="Finalizar pedido">
      <p className="mt-2 leading-relaxed text-azul-logo">Entre na sua conta ou crie uma para continuar. Seu carrinho continua salvo.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <section className={`${CARD} mx-auto w-full max-w-md lg:mx-0`} aria-labelledby="signin-title">
          <h2 id="signin-title" className="text-lg font-bold text-azul-marinho">
            Entre para continuar
          </h2>
          <div className="mt-4">
            <AuthForm />
          </div>
        </section>
        <div>
          <Summary lines={lines} subtotal={subtotal} note="Depois de entrar você escolhe a forma de pagamento e aplica seu cupom Genius, se tiver." />
        </div>
      </div>
    </Page>
  );
}

function PaymentMethods({ method, methods, subtotal, couponPercent, onSelect }) {
  return (
    <section className={CARD} aria-labelledby="payment-title">
      <h2 id="payment-title" className="text-lg font-bold text-azul-marinho">
        4. Forma de pagamento
      </h2>
      <div className="mt-4 grid gap-3" role="radiogroup" aria-label="Forma de pagamento">
        {PAYMENT_OPTIONS.map((option) => {
          const selected = method === option.id;
          const available = methods[option.id] !== false;
          const optionTotal = priceBreakdown(subtotal, { couponPercent, method: option.id }).total;
          return (
            <label
              key={option.id}
              id={`payment-${option.id}`}
              aria-disabled={available ? undefined : true}
              className={`flex w-full cursor-pointer flex-col gap-3 rounded-xl p-4 ring-1 transition ${available ? "" : "cursor-not-allowed opacity-60"} ${
                selected ? "bg-azul-vibrante/5 ring-2 ring-azul-vibrante" : "ring-gray-200 hover:ring-azul-vibrante/50"
              }`}
            >
              <span className="flex items-center gap-3">
                <input type="radio" name="paymentMethod" value={option.id} checked={selected} disabled={!available} onChange={() => onSelect(option.id)} className="sr-only" />
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${selected ? "border-azul-vibrante" : "border-gray-300"}`}
                >
                  {selected && <span className="h-2 w-2 rounded-full bg-azul-vibrante" />}
                </span>
                <img src={option.logo.src} alt={option.logo.alt} width={option.logo.width} height={option.logo.height} data-payment-logo className="shrink-0" />
                <span data-payment-badge className="ml-auto text-right text-xs font-bold text-selo-verde">
                  {option.badge}
                </span>
              </span>
              <span className="flex items-end justify-between gap-4">
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-azul-marinho">{option.label}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-azul-logo">{available ? option.note : "Indisponível no momento."}</span>
                </span>
                <span className="shrink-0 text-base font-black tabular-nums text-azul-marinho">{formatBRL(optionTotal)}</span>
              </span>
              {available && option.marks.length > 0 && (
                <span className="flex flex-wrap items-center gap-2" aria-hidden="true">
                  {option.marks.map((mark) => (
                    <img key={mark.src} src={mark.src} alt="" width={mark.width} height={mark.height} className={mark.wide ? "h-auto w-32 rounded-md bg-white" : "shrink-0"} />
                  ))}
                </span>
              )}
            </label>
          );
        })}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-azul-logo">
        Os 5% do Pix ou da Cripto e o cupom Genius entram no total acima. No InfinitePay o valor é cheio: você parcela em até {INSTALLMENTS}x ou paga por Pix automático com
        5% OFF.
      </p>
    </section>
  );
}

function CheckoutForm({ user, lines, subtotal }) {
  const navigate = useNavigate();
  const { clear, remove, reprice } = useCart();
  const [form, setForm] = useState(() => ({
    fullName: user.name ?? "",
    cpf: formatCpf(user.cpf ?? ""),
    birthDate: user.birth_date ?? "",
    phone: formatPhone(user.phone ?? ""),
    ...emptyAddress(),
    ...(user.address ?? {}),
    cep: formatCep(user.address?.cep ?? ""),
  }));
  const [method, setMethod] = useState("pix_cora");
  const [methods, setMethods] = useState(ALL_METHODS);
  const [couponCode, setCouponCode] = useState("");
  const [coupon, setCoupon] = useState(NO_COUPON);
  const [couponBusy, setCouponBusy] = useState(false);
  const [problems, setProblems] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const totals = priceBreakdown(subtotal, { couponPercent: coupon.percent, method });
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  useEffect(() => {
    let alive = true;
    paymentMethods()
      .then((data) => {
        if (!alive || !data?.methods) return;
        setMethods(data.methods);
        setMethod((current) => (data.methods[current] === false ? (PAYMENT_OPTIONS.find((option) => data.methods[option.id] !== false)?.id ?? current) : current));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    geniusSummary()
      .then((data) => {
        if (!alive || data.coupon?.status !== "active") return;
        setCouponCode(data.coupon.code);
        setCoupon({ state: "valid", percent: Number(data.discountPercent) || 0, validUntil: data.validUntil ?? "", message: "" });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const applyCoupon = async () => {
    const code = couponCode.trim();
    setError("");
    if (!code) {
      setCoupon(NO_COUPON);
      return;
    }
    setCouponBusy(true);
    try {
      const data = await validateCouponCode(code, onlyDigits(form.cpf));
      setCoupon(
        data.valid
          ? { state: "valid", percent: Number(data.discountPercent) || 0, validUntil: data.validUntil ?? "", message: "" }
          : { state: "invalid", percent: 0, validUntil: "", message: data.reason },
      );
    } catch (err) {
      setCoupon({ state: "invalid", percent: 0, validUntil: "", message: err.message });
    } finally {
      setCouponBusy(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    const found = findProblems(form);
    setProblems(found);
    if (Object.keys(found).length) {
      setError("Confira os campos destacados para continuar.");
      document.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const text = (key) => form[key].trim();
      const data = await createOrder({
        items: lines.map((line) => ({ productId: line.id, qty: line.qty, ...(line.variant ? { variantLabel: line.variant.label, variantSku: line.variant.sku } : {}) })),
        paymentMethod: method,
        ...(coupon.state === "valid" ? { couponCode: couponCode.trim().toUpperCase() } : {}),
        shipping: {
          fullName: text("fullName"),
          cpf: onlyDigits(form.cpf),
          birthDate: form.birthDate,
          phone: onlyDigits(form.phone),
          cep: onlyDigits(form.cep),
          street: text("street"),
          number: text("number"),
          complement: text("complement"),
          neighborhood: text("neighborhood"),
          city: text("city"),
          state: form.state,
        },
        expectedSubtotal: subtotal,
      });
      const redirect = typeof data.payment?.redirectUrl === "string" && /^https:\/\//.test(data.payment.redirectUrl) ? data.payment.redirectUrl : "";
      clear();
      if (redirect) {
        window.location.assign(redirect);
        return;
      }
      navigate(`/pedido/${data.orderId}`);
    } catch (err) {
      if (err.status === 409 && err.data?.priceChanged) {
        reprice(err.data.items);
        setError("O preço de um produto do carrinho mudou. Confira os novos valores e confirme o pedido.");
      } else if (err.status === 409 && Array.isArray(err.data?.unavailable)) {
        for (const id of err.data.unavailable) remove(id);
        setError("Alguns produtos saíram do carrinho porque não estão mais disponíveis. Confira o pedido e confirme.");
      } else if (err.status === 422 && /cupom|CPF da sua conta/i.test(err.message)) {
        setCoupon({ ...NO_COUPON, state: "invalid", message: err.message });
        setError(err.message);
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title="Finalizar pedido">
      <p className="mt-2 text-azul-logo">
        {plural(lines.length, "produto", "produtos")} · Frete grátis para todo o Brasil · Pagamento em Pix, Cripto ou cartão em até {INSTALLMENTS}x
      </p>
      <form id="checkout-form" onSubmit={submit} noValidate className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="space-y-6">
          <section className={CARD} aria-labelledby="receiver-title">
            <h2 id="receiver-title" className="text-lg font-bold text-azul-marinho">
              1. Quem recebe
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Nome completo" className="sm:col-span-2" error={problems.fullName}>
                <input
                  name="fullName"
                  autoComplete="name"
                  maxLength={120}
                  value={form.fullName}
                  onChange={set("fullName")}
                  aria-invalid={problems.fullName ? true : undefined}
                  className={INPUT}
                />
              </Field>
              <Field label="CPF" hint="Usado na nota e na importação do produto." error={problems.cpf}>
                <input
                  name="cpf"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="000.000.000-00"
                  maxLength={14}
                  value={form.cpf}
                  onChange={(event) => setForm((current) => ({ ...current, cpf: formatCpf(event.target.value) }))}
                  aria-invalid={problems.cpf ? true : undefined}
                  className={INPUT}
                />
              </Field>
              <Field label="Data de nascimento" hint="Obrigatória para a transportadora." error={problems.birthDate}>
                <input
                  type="date"
                  name="birthDate"
                  autoComplete="bday"
                  max={today()}
                  value={form.birthDate}
                  onChange={set("birthDate")}
                  aria-invalid={problems.birthDate ? true : undefined}
                  className={INPUT}
                />
              </Field>
              <Field label="Telefone / WhatsApp" error={problems.phone}>
                <input
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  maxLength={15}
                  placeholder="(11) 99999-9999"
                  value={form.phone}
                  onChange={(event) => setForm((current) => ({ ...current, phone: formatPhone(event.target.value) }))}
                  aria-invalid={problems.phone ? true : undefined}
                  className={INPUT}
                />
              </Field>
            </div>
          </section>

          <section className={CARD} aria-labelledby="address-title">
            <h2 id="address-title" className="text-lg font-bold text-azul-marinho">
              2. Endereço de entrega
            </h2>
            <p className="mt-1 text-sm text-azul-logo">Informe o CEP e o restante é preenchido automaticamente.</p>
            <div className="mt-4">
              <AddressFields address={form} onChange={(next) => setForm((current) => ({ ...current, ...next }))} errors={problems} />
            </div>
          </section>

          <section className={CARD} aria-labelledby="coupon-title">
            <h2 id="coupon-title" className="text-lg font-bold text-azul-marinho">
              3. Cupom Genius
            </h2>
            <p className="mt-1 text-sm text-azul-logo">Seu cupom é pessoal e vinculado ao CPF da sua conta. Veja o seu em Minha conta › Cupons Genius.</p>
            <div className="mt-4 flex gap-2">
              <input
                id="coupon-code"
                name="couponCode"
                autoComplete="off"
                maxLength={24}
                placeholder="GENIUS-XXXXXXXX"
                value={couponCode}
                onChange={(event) => {
                  setCouponCode(event.target.value.toUpperCase());
                  if (coupon.state !== "idle") setCoupon(NO_COUPON);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyCoupon();
                  }
                }}
                className={INPUT}
              />
              <button type="button" id="coupon-apply" disabled={couponBusy || !couponCode.trim()} onClick={applyCoupon} className={SECONDARY}>
                {couponBusy ? "Verificando…" : "Aplicar"}
              </button>
            </div>
            {coupon.state === "valid" && (
              <p role="status" className="mt-2 text-sm font-semibold text-selo-verde">
                {coupon.percent}% OFF aplicado{coupon.validUntil ? `, válido até ${formatDateShort(coupon.validUntil)}` : ""}.
              </p>
            )}
            {coupon.state === "invalid" && (
              <p role="alert" className={`${ERROR} mt-2`}>
                {coupon.message}
              </p>
            )}
          </section>

        </div>

        <div className="space-y-4">
          <Summary lines={lines} subtotal={subtotal} couponPercent={coupon.percent} method={method} coupon={coupon} />
          <PaymentMethods method={method} methods={methods} subtotal={subtotal} couponPercent={coupon.percent} onSelect={setMethod} />
          {error && (
            <p role="alert" id="checkout-error" className={`${ERROR} rounded-xl bg-red-50 px-4 py-3 ring-1 ring-red-100`}>
              {error}
            </p>
          )}
          <button type="submit" id="checkout-submit" disabled={busy} className={`${PRIMARY} w-full text-base`}>
            {busy ? "Enviando pedido…" : `Finalizar pedido · ${formatBRL(totals.total)}`}
          </button>
          <p className="text-xs leading-relaxed text-gray-500">
            Ao finalizar, o pedido fica salvo como "Aguardando pagamento". Dúvidas?{" "}
            <a href={`mailto:${STORE.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
              {STORE.supportEmail}
            </a>
          </p>
        </div>
      </form>
    </Page>
  );
}
export default function Checkout() {
  useDocumentMeta("Finalizar pedido", "Finalize seu pedido na MeLLi Max Shop com frete grátis para todo o Brasil e 5% OFF no Pix ou Cripto.", { robots: "noindex" });
  const { status, user } = useAuth();
  const { items } = useCart();
  const { status: catalogStatus, products } = useCatalog({ enabled: items.length > 0 });
  const lines = useMemo(
    () => items.map((item) => withCatalog(item, catalogStatus === "ready" ? products.find((product) => product.id === item.id) : null)),
    [items, catalogStatus, products],
  );
  const subtotal = cartSubtotal(lines);

  if (items.length === 0) return <EmptyCart />;
  if (status === "loading") {
    return (
      <Page title="Finalizar pedido">
        <p className="mt-6 text-azul-logo">Carregando…</p>
      </Page>
    );
  }
  if (status === "anonymous") return <SignIn lines={lines} subtotal={subtotal} />;
  return <CheckoutForm key={user.id} user={user} lines={lines} subtotal={subtotal} />;
}
