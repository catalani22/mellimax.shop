import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Field } from "../components/AuthForm";
import { useAuth } from "../lib/auth";
import { ERROR, INPUT, PRIMARY } from "../lib/formStyles";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const MIN_LENGTH = 8;
const EXPIRED = "Link inválido ou expirado. Peça um novo link para redefinir a senha.";

function Centered({ children }) {
  return (
    <main className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <h1 className="text-3xl font-black text-azul-marinho">Redefinir senha</h1>
      <section className="mt-6 rounded-xl bg-white p-6 ring-1 ring-black/5" aria-labelledby="reset-title">
        <h2 id="reset-title" className="text-lg font-bold text-azul-marinho">
          Criar nova senha
        </h2>
        {children}
      </section>
    </main>
  );
}

function InvalidLink() {
  return (
    <Centered>
      <p role="alert" className="mt-3 leading-relaxed text-azul-logo">
        {EXPIRED}
      </p>
      <Link
        to="/minha-conta"
        className="mt-5 inline-block rounded-lg bg-azul-vibrante px-5 py-3 text-sm font-bold text-white transition hover:bg-azul-claro"
      >
        Pedir um novo link
      </Link>
    </Centered>
  );
}

export default function ResetPassword() {
  useDocumentMeta("Redefinir senha", "Crie uma nova senha para a sua conta MeLLi Max Shop.", { robots: "noindex" });
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const { resetPassword } = useAuth();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (!TOKEN.test(token)) return <InvalidLink />;

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    setError("");
    if (password.length < MIN_LENGTH) {
      setError(`A senha precisa ter pelo menos ${MIN_LENGTH} caracteres.`);
      return;
    }
    if (password !== form.get("confirm")) {
      setError("As senhas não conferem.");
      return;
    }
    setBusy(true);
    try {
      await resetPassword({ token, password });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Centered>
        <p role="status" id="reset-status" className="mt-3 leading-relaxed text-azul-logo">
          Sua senha foi criada e você já está dentro da sua conta. Os outros dispositivos foram desconectados.
        </p>
        <Link
          to="/minha-conta"
          className="mt-5 inline-block rounded-lg bg-azul-vibrante px-5 py-3 text-sm font-bold text-white transition hover:bg-azul-claro"
        >
          Ir para minha conta
        </Link>
      </Centered>
    );
  }

  return (
    <Centered>
      <p className="mt-2 text-sm leading-relaxed text-azul-logo">Escolha uma senha nova para a sua conta. Use pelo menos {MIN_LENGTH} caracteres.</p>
      <form onSubmit={submit} noValidate className="mt-4 space-y-4">
        <Field label="Nova senha" hint={`Mínimo de ${MIN_LENGTH} caracteres.`}>
          <input id="reset-password" name="password" type="password" autoComplete="new-password" className={INPUT} required minLength={MIN_LENGTH} maxLength={128} />
        </Field>
        <Field label="Confirmar nova senha">
          <input id="reset-confirm" name="confirm" type="password" autoComplete="new-password" className={INPUT} required minLength={MIN_LENGTH} maxLength={128} />
        </Field>
        {error && (
          <p role="alert" className={ERROR}>
            {error}
          </p>
        )}
        <button type="submit" id="reset-submit" disabled={busy} className={`${PRIMARY} w-full`}>
          {busy ? "Salvando…" : "Salvar nova senha"}
        </button>
      </form>
    </Centered>
  );
}
