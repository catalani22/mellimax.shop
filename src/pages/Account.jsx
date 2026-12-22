import { useState } from "react";
import { Link } from "react-router-dom";
import AddressFields from "../components/AddressFields";
import AuthForm, { Field } from "../components/AuthForm";
import GeniusPanel from "../components/GeniusPanel";
import OrderHistory from "../components/OrderHistory";
import Toast from "../components/Toast";
import { emptyAddress, hasAddress } from "../lib/address";
import { useAuth } from "../lib/auth";
import { formatCep, formatCpf, formatPhone, isValidCpf, onlyDigits } from "../lib/documents";
import { ERROR, INPUT, PRIMARY } from "../lib/formStyles";
import { STORE } from "../lib/store";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const TABS = [
  { id: "dados", label: "Meus dados e endereço" },
  { id: "genius", label: "Cupons Genius" },
  { id: "pedidos", label: "Meus pedidos" },
];
const REQUIRED_ADDRESS = ["cep", "street", "number", "neighborhood", "city", "state"];
const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] || "cliente";
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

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
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-3xl font-black text-azul-marinho">Minha conta</h1>
      <p className="mt-2 leading-relaxed text-azul-logo">
        Entre para acompanhar pedidos, cupons Genius e seus dados de entrega.
      </p>
      <div className="mt-6">
        <AuthForm />
      </div>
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
        {tab === "dados" && (
          <>
            <ProfileForm user={user} onSaved={(message) => setToast({ id: Date.now(), message })} />
            <PasswordForm user={user} onSaved={(message) => setToast({ id: Date.now(), message })} />
          </>
        )}
        {tab === "genius" && <GeniusPanel />}
        {tab === "pedidos" && <OrderHistory />}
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

function PasswordForm({ user, onSaved }) {
  const { changePassword } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const next = String(form.get("newPassword") ?? "");
    setError("");
    if (next.length < 8) {
      setError("A nova senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    if (next !== form.get("confirmPassword")) {
      setError("As senhas não conferem.");
      return;
    }
    setBusy(true);
    try {
      await changePassword({ currentPassword: String(form.get("currentPassword") ?? ""), newPassword: next });
      formElement.reset();
      onSaved("Senha alterada.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6" aria-labelledby="security-title">
      <h2 id="security-title" className="text-lg font-bold text-azul-marinho">
        Segurança
      </h2>
      {user.hasPassword === false ? (
        <p className="mt-3 text-sm leading-relaxed text-azul-logo">Você entra com o botão do Google, então sua conta não tem senha para alterar.</p>
      ) : (
        <>
          <p className="mt-1 text-sm leading-relaxed text-azul-logo">Ao trocar a senha, os outros dispositivos são desconectados.</p>
          <form onSubmit={submit} noValidate className="mt-4 space-y-4">
            <Field label="Senha atual">
              <input id="current-password" name="currentPassword" type="password" autoComplete="current-password" className={INPUT} required maxLength={128} />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Nova senha" hint="Mínimo de 8 caracteres.">
                <input id="new-password" name="newPassword" type="password" autoComplete="new-password" className={INPUT} required minLength={8} maxLength={128} />
              </Field>
              <Field label="Confirmar nova senha">
                <input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" className={INPUT} required minLength={8} maxLength={128} />
              </Field>
            </div>
            {error && (
              <p role="alert" className={ERROR}>
                {error}
              </p>
            )}
            <button type="submit" id="password-submit" disabled={busy} className={PRIMARY}>
              {busy ? "Salvando…" : "Trocar senha"}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
