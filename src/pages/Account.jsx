import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AddressFields from "../components/AddressFields";
import Toast from "../components/Toast";
import { emptyAddress, hasAddress } from "../lib/address";
import { useAuth } from "../lib/auth";
import { formatCep, formatCpf, formatPhone, isValidCpf, onlyDigits } from "../lib/documents";
import { ERROR, INPUT, LABEL, PRIMARY } from "../lib/formStyles";
import { STORE } from "../lib/store";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const TABS = [
  { id: "dados", label: "Meus dados e endereço" },
  { id: "genius", label: "Cupons Genius" },
  { id: "pedidos", label: "Meus pedidos" },
];
const REQUIRED_ADDRESS = ["cep", "street", "number", "neighborhood", "city", "state"];
const GOOGLE_ERRORS = {
  indisponivel: "O login pelo Google ainda não está disponível nesta loja. Entre com e-mail e senha.",
  state: "A confirmação do Google expirou ou é inválida. Tente de novo.",
  unverified: "Confirme seu e-mail no Google antes de continuar.",
  falha: "Não foi possível entrar com o Google. Tente novamente.",
};
const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] || "cliente";
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

function Field({ label, hint, className = "", children }) {
  return (
    <label className={`block ${className}`}>
      <span className={LABEL}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </label>
  );
}

export default function Account() {
  useDocumentMeta("Minha conta", "Acesse sua conta MeLLi Max Shop para ver seus dados, endereço, cupons Genius e pedidos.", {
    robots: "noindex",
  });
  const { status } = useAuth();

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      {status === "loading" && <p className="text-azul-logo">Carregando sua conta…</p>}
      {status === "anonymous" && <AuthPanel />}
      {status === "authenticated" && <Dashboard />}
    </main>
  );
}

function AuthPanel() {
  const { login, register } = useAuth();
  const [params] = useSearchParams();
  const [mode, setMode] = useState("login");
  const [google, setGoogle] = useState(false);
  const [cpf, setCpf] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const googleError = GOOGLE_ERRORS[params.get("erro")?.replace(/^google_/, "")];

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/config", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => {
        if (alive) setGoogle(Boolean(data.google));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    setError("");
    if (mode === "register" && !isValidCpf(cpf)) {
      setError("Informe um CPF válido.");
      return;
    }
    if (mode === "register" && password !== form.get("confirm")) {
      setError("As senhas não conferem.");
      return;
    }
    setBusy(true);
    try {
      const payload = { email: String(form.get("email") ?? ""), password };
      await (mode === "login" ? login : register)(mode === "login" ? payload : { ...payload, name: String(form.get("name") ?? ""), cpf });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-3xl font-black text-azul-marinho">Minha conta</h1>
      <p className="mt-2 leading-relaxed text-azul-logo">
        Entre para acompanhar pedidos, cupons Genius e seus dados de entrega.
      </p>

      <div role="tablist" aria-label="Entrar ou criar conta" className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-white p-1 ring-1 ring-black/5">
        {[
          ["login", "Entrar"],
          ["register", "Criar conta"],
        ].map(([id, label]) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => {
              setMode(id);
              setCpf("");
              setError("");
            }}
            className={`rounded-md px-4 py-2 text-sm font-bold transition ${
              mode === id ? "bg-azul-vibrante text-white shadow-sm" : "text-azul-logo hover:bg-black/5"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {googleError && (
        <p role="alert" className={`${ERROR} mt-4`}>
          {googleError}
        </p>
      )}

      {google && (
        <a
          href="/api/auth/google"
          className="mt-4 flex items-center justify-center rounded-lg border border-gray-300 bg-white px-5 py-3 text-sm font-bold text-azul-logo transition hover:bg-gray-50"
        >
          Entrar com Google
        </a>
      )}
      {google && <p className="my-3 text-center text-xs font-semibold uppercase tracking-wide text-gray-500">ou com e-mail e senha</p>}

      <form key={mode} onSubmit={submit} noValidate className="mt-4 space-y-4">
        {mode === "register" && (
          <Field label="Nome completo">
            <input name="name" autoComplete="name" maxLength={120} className={INPUT} required />
          </Field>
        )}
        <Field label="E-mail">
          <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} className={INPUT} required />
        </Field>
        {mode === "register" && (
          <Field label="CPF" hint="Identifica seus cupons Genius e seus pedidos.">
            <input
              name="cpf"
              inputMode="numeric"
              autoComplete="off"
              placeholder="000.000.000-00"
              maxLength={14}
              value={cpf}
              onChange={(event) => setCpf(formatCpf(event.target.value))}
              className={INPUT}
              required
            />
          </Field>
        )}
        <Field label="Senha">
          <input
            name="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            className={INPUT}
            required
            minLength={8}
            maxLength={128}
          />
        </Field>
        {mode === "register" && (
          <Field label="Confirmar senha">
            <input name="confirm" type="password" autoComplete="new-password" className={INPUT} required minLength={8} maxLength={128} />
          </Field>
        )}
        {error && (
          <p role="alert" className={ERROR}>
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${PRIMARY} w-full`}>
          {busy ? "Aguarde…" : mode === "login" ? "Entrar" : "Criar conta"}
        </button>
      </form>
      <p className="mt-4 text-xs leading-relaxed text-azul-logo">
        Seus dados são usados apenas para entregas, pedidos e o programa Genius. Dúvidas? Escreva para{" "}
        <a href={`mailto:${STORE.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
          {STORE.supportEmail}
        </a>
        .
      </p>
    </div>
  );
}

function ComingSoon({ title, text, children }) {
  return (
    <section className="rounded-xl bg-white p-6 ring-1 ring-black/5">
      <h2 className="text-lg font-bold text-azul-marinho">{title}</h2>
      <p className="mt-2 leading-relaxed text-azul-logo">{text}</p>
      <span className="mt-4 inline-block rounded-full bg-amarelo px-3 py-1 text-xs font-black uppercase tracking-wide text-azul-marinho">
        Em breve
      </span>
      {children}
    </section>
  );
}

function Dashboard() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState("dados");
  const [toast, setToast] = useState(null);

  const onTabKey = (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const index = TABS.findIndex((item) => item.id === tab);
    const next = TABS[(index + (event.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length];
    setTab(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  };

  const leave = async () => {
    try {
      await logout();
    } catch (error) {
      setToast({ id: Date.now(), message: error.message });
    }
  };

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-xs text-azul-logo">
        <Link to="/" className="font-semibold text-azul-vibrante hover:underline">
          Início
        </Link>
        <span aria-hidden="true"> › </span>
        <span aria-current="page">Minha conta</span>
      </nav>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black text-azul-marinho">Minha conta</h1>
          <p className="mt-2 text-azul-logo">
            Olá, {firstName(user.name)}. Seus dados, cupons e pedidos em um só lugar.
          </p>
        </div>
        <button
          id="account-logout"
          type="button"
          onClick={leave}
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-azul-logo transition hover:bg-gray-50"
        >
          Sair
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Áreas da conta"
        onKeyDown={onTabKey}
        className="no-scrollbar mt-6 flex gap-1 overflow-x-auto border-b border-gray-200"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            id={`tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls="account-panel"
            onClick={() => setTab(item.id)}
            className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-bold transition ${
              tab === item.id ? "border-azul-vibrante text-azul-vibrante" : "border-transparent text-azul-logo hover:text-azul-marinho"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div id="account-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-6">
        {tab === "dados" && <ProfileForm user={user} onSaved={(message) => setToast({ id: Date.now(), message })} />}
        {tab === "genius" && (
          <ComingSoon title="Cupons Genius" text="Compartilhe produtos com o seu link e acumule descontos de 10%, 15% e 20% para a próxima compra, vinculados ao seu CPF. Seus cupons e o seu link vão aparecer aqui.">
            <Link to="/faq" className="mt-4 inline-block text-sm font-semibold text-azul-vibrante hover:underline">
              Como funciona o programa Genius
            </Link>
          </ComingSoon>
        )}
        {tab === "pedidos" && (
          <ComingSoon title="Meus pedidos" text="Seus pedidos, códigos de rastreio e chamados de suporte vão aparecer aqui depois da primeira compra.">
            <Link to="/" className="mt-4 inline-block text-sm font-semibold text-azul-vibrante hover:underline">
              Continuar comprando
            </Link>
          </ComingSoon>
        )}
      </div>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </>
  );
}

function ProfileForm({ user, onSaved }) {
  const { saveProfile, updateUser } = useAuth();
  const [name, setName] = useState(user.name);
  const [cpf, setCpf] = useState(() => formatCpf(user.cpf ?? ""));
  const [birthDate, setBirthDate] = useState(user.birth_date ?? "");
  const [phone, setPhone] = useState(() => formatPhone(user.phone ?? ""));
  const [address, setAddress] = useState(() => ({ ...emptyAddress(), ...(user.address ?? {}), cep: formatCep(user.address?.cep ?? "") }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    const cleanCpf = onlyDigits(cpf);
    if (cleanCpf && !isValidCpf(cleanCpf)) {
      setError("Informe um CPF válido.");
      return;
    }
    const complete = hasAddress(address) && REQUIRED_ADDRESS.every((key) => String(address[key] ?? "").trim());
    if (hasAddress(address) && !complete) {
      setError("Complete o endereço: CEP, rua, número, bairro, cidade e estado.");
      return;
    }
    setBusy(true);
    try {
      updateUser(
        await saveProfile({
          name,
          cpf: cleanCpf,
          birth_date: birthDate,
          phone: onlyDigits(phone),
          address: complete ? { ...address, cep: onlyDigits(address.cep) } : {},
        }),
      );
      onSaved("Dados salvos.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <section className="rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6">
        <h2 className="text-lg font-bold text-azul-marinho">Meus dados</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Nome completo" className="sm:col-span-2">
            <input name="name" autoComplete="name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={INPUT} />
          </Field>
          <Field label="E-mail">
            <input value={user.email} readOnly className={`${INPUT} bg-gray-50 text-gray-500`} />
          </Field>
          <Field label="CPF">
            <input
              name="cpf"
              inputMode="numeric"
              maxLength={14}
              value={cpf}
              onChange={(event) => setCpf(formatCpf(event.target.value))}
              className={INPUT}
            />
          </Field>
          <Field label="Data de nascimento">
            <input
              type="date"
              name="birth_date"
              max={today()}
              value={birthDate}
              onChange={(event) => setBirthDate(event.target.value)}
              className={INPUT}
            />
          </Field>
          <Field label="Telefone / WhatsApp">
            <input
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              maxLength={15}
              placeholder="(11) 99999-9999"
              value={phone}
              onChange={(event) => setPhone(formatPhone(event.target.value))}
              className={INPUT}
            />
          </Field>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          Para trocar o e-mail, escreva para{" "}
          <a href={`mailto:${STORE.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
            {STORE.supportEmail}
          </a>
          .
        </p>
      </section>

      <section className="rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6">
        <h2 className="text-lg font-bold text-azul-marinho">Endereço de entrega</h2>
        <p className="mt-1 text-sm text-azul-logo">Informe o CEP e o restante é preenchido automaticamente.</p>
        <div className="mt-4">
          <AddressFields address={address} onChange={setAddress} />
        </div>
      </section>

      {error && (
        <p role="alert" className={ERROR}>
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={PRIMARY}>
        {busy ? "Salvando…" : "Salvar alterações"}
      </button>
    </form>
  );
}
