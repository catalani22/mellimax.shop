import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { formatCpf, isValidCpf } from "../lib/documents";
import { ERROR, INPUT, LABEL, PRIMARY } from "../lib/formStyles";
import { getReferral } from "../lib/referral";

const GOOGLE_ERRORS = {
  indisponivel: "O login pelo Google ainda não está disponível nesta loja. Entre com e-mail e senha.",
  state: "A confirmação do Google expirou ou é inválida. Tente de novo.",
  unverified: "Confirme seu e-mail no Google antes de continuar.",
  falha: "Não foi possível entrar com o Google. Tente novamente.",
};

export function Field({ label, hint, className = "", error = "", children }) {
  return (
    <label className={`block ${className}`}>
      <span className={LABEL}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
      {error && <span className={`${ERROR} mt-1 block`}>{error}</span>}
    </label>
  );
}

export default function AuthForm({ onDone }) {
  const { login, register, requestPasswordReset } = useAuth();
  const [params] = useSearchParams();
  const [mode, setMode] = useState("login");
  const [google, setGoogle] = useState(false);
  const [cpf, setCpf] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState("");
  const [forgotEmail, setForgotEmail] = useState("");
  const emailRef = useRef(null);
  const googleError = GOOGLE_ERRORS[params.get("erro")?.replace(/^google_/, "")];
  const ref = getReferral();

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
      onDone?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitForgot = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      setSent((await requestPasswordReset({ email: String(form.get("email") ?? "") })).message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const openForgot = () => {
    setForgotEmail(emailRef.current?.value ?? "");
    setSent("");
    setError("");
    setForgot(true);
  };

  if (forgot) {
    return (
      <form key="forgot" onSubmit={submitForgot} noValidate className="mt-4 space-y-4">
        <h2 id="forgot-title" className="text-lg font-bold text-azul-marinho">
          Redefinir senha
        </h2>
        <p className="text-sm leading-relaxed text-azul-logo">Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha.</p>
        <Field label="E-mail">
          <input
            ref={emailRef}
            id="forgot-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            defaultValue={forgotEmail}
            className={INPUT}
            required
          />
        </Field>
        {error && (
          <p role="alert" className={ERROR}>
            {error}
          </p>
        )}
        {sent && (
          <p role="status" id="forgot-status" className="rounded-lg bg-green-50 p-3 text-sm font-semibold leading-relaxed text-green-800 ring-1 ring-green-600/20">
            {sent}
          </p>
        )}
        <button type="submit" id="forgot-submit" disabled={busy} className={`${PRIMARY} w-full`}>
          {busy ? "Enviando…" : "Enviar link"}
        </button>
        <button
          type="button"
          id="forgot-back"
          onClick={() => {
            setForgot(false);
            setSent("");
            setError("");
          }}
          className="w-full py-1 text-center text-sm font-semibold text-azul-vibrante hover:underline"
        >
          Voltar para o login
        </button>
      </form>
    );
  }

  return (
    <>
      <div role="tablist" aria-label="Entrar ou criar conta" className="grid grid-cols-2 gap-1 rounded-lg bg-white p-1 ring-1 ring-black/5">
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
          href={ref ? `/api/auth/google?ref=${ref}` : "/api/auth/google"}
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
          <input ref={mode === "login" ? emailRef : null} name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} className={INPUT} required />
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
        {mode === "register" ? (
          <Field label="Confirmar senha">
            <input name="confirm" type="password" autoComplete="new-password" className={INPUT} required minLength={8} maxLength={128} />
          </Field>
        ) : (
          <button type="button" id="forgot-link" onClick={openForgot} className="-mt-2 block text-left text-sm font-semibold text-azul-vibrante hover:underline">
            Esqueci minha senha
          </button>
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
    </>
  );
}
