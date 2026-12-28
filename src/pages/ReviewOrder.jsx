import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ProductImage from "../components/ProductImage";
import { ERROR, INPUT, LABEL, PRIMARY } from "../lib/formStyles";
import { reviewRequest, submitReviews } from "../lib/reviews";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const COMMENT_MAX = 1000;
const CARD = "rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6";

function Page({ title, children }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <h1 className="text-3xl font-black text-azul-marinho">{title}</h1>
      {children}
    </main>
  );
}

function RatingPicker({ value, onChange, disabled }) {
  return (
    <div role="radiogroup" aria-label="Sua nota" className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((score) => (
        <button
          key={score}
          type="button"
          role="radio"
          aria-checked={value === score}
          aria-label={`${score} ${score === 1 ? "estrela" : "estrelas"}`}
          data-rating-option={score}
          disabled={disabled}
          onClick={() => onChange(score)}
          className={`px-0.5 text-3xl leading-none transition hover:scale-110 disabled:opacity-60 ${value >= score ? "text-amarelo" : "text-gray-300"}`}
        >
          <span aria-hidden="true">★</span>
        </button>
      ))}
    </div>
  );
}

export default function ReviewOrder() {
  useDocumentMeta("Avalie sua compra", undefined, { robots: "noindex, nofollow" });
  const [state, setState] = useState({ status: "loading" });
  const [ratings, setRatings] = useState({});
  const [comments, setComments] = useState({});
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const { token = "" } = useParams();

  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    setDone("");
    reviewRequest(token)
      .then((data) => {
        if (!alive) return;
        setState({ status: "ready", review: data.review });
        setName(data.review?.name ?? "");
      })
      .catch((err) => {
        if (alive) setState({ status: "error", message: err.message });
      });
    return () => {
      alive = false;
    };
  }, [token]);

  const pending = (state.review?.items ?? []).filter((item) => !item.reviewed);
  const ready = pending.some((item) => ratings[item.productId]);

  const submit = async (event) => {
    event.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const reviews = pending.filter((item) => ratings[item.productId]).map((item) => ({ productId: item.productId, rating: ratings[item.productId], comment: (comments[item.productId] ?? "").trim() }));
      const data = await submitReviews(token, { reviews, name: name.trim(), website });
      const sent = new Set(reviews.map((review) => review.productId));
      setState((current) => (current.review ? { ...current, review: { ...current.review, items: current.review.items.map((item) => (sent.has(item.productId) ? { ...item, reviewed: true } : item)) } } : current));
      setDone(data.status === "published" ? "Obrigado! Sua avaliação foi publicada." : "Obrigado! Sua avaliação foi recebida e vai aparecer no produto em breve.");
      setRatings({});
      setComments({});
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (state.status === "loading") {
    return (
      <Page title="Avalie sua compra">
        <p className="mt-4 text-azul-logo" role="status">
          Abrindo sua avaliação…
        </p>
      </Page>
    );
  }
  if (state.status === "error") {
    return (
      <Page title="Avalie sua compra">
        <p className={`${ERROR} mt-4`} role="alert">
          {state.message}
        </p>
        <Link to="/minha-conta" className="mt-4 inline-block font-semibold text-azul-vibrante hover:underline">
          Ir para meus pedidos
        </Link>
      </Page>
    );
  }

  const { review } = state;
  return (
    <Page title="Avalie sua compra">
      <p className="mt-2 text-azul-logo">
        Pedido nº {review.orderId} · Sua opinião ajuda outros clientes a escolher. Leva menos de um minuto.
      </p>
      {done && (
        <p className="mt-4 rounded-xl bg-selo-verde/10 px-4 py-3 text-sm font-semibold text-selo-verde" role="status" data-review-done>
          {done}
        </p>
      )}
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate data-review-form>
        {review.items.map((item) => (
          <section key={item.productId} className={`${CARD} flex flex-col gap-4 sm:flex-row sm:items-start`} data-review-item={item.productId} data-reviewed={item.reviewed ? "true" : undefined}>
            <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-fundo" aria-hidden="true">
              <ProductImage image={item.image} alt="" size={160} className="h-full w-full object-contain" />
            </span>
            <div className="min-w-0 flex-1">
              <Link to={`/produto/${item.slug}`} className="text-sm font-bold text-azul-marinho hover:underline">
                {item.title}
                {item.qty > 1 ? ` (${item.qty} un.)` : ""}
              </Link>
              {item.reviewed ? (
                <p className="mt-2 text-sm font-semibold text-selo-verde">Você já avaliou este produto.</p>
              ) : (
                <>
                  <div className="mt-2">
                    <RatingPicker value={ratings[item.productId] ?? 0} onChange={(score) => setRatings((current) => ({ ...current, [item.productId]: score }))} disabled={busy} />
                  </div>
                  <label htmlFor={`comment-${item.productId}`} className={`${LABEL} mt-3 block`}>
                    Comentário (opcional)
                  </label>
                  <textarea
                    id={`comment-${item.productId}`}
                    rows={3}
                    maxLength={COMMENT_MAX}
                    value={comments[item.productId] ?? ""}
                    onChange={(event) => setComments((current) => ({ ...current, [item.productId]: event.target.value }))}
                    placeholder="Como foi usar? Conte os pontos que você sentiu falta antes de comprar."
                    className={`${INPUT} mt-1 resize-y`}
                  />
                </>
              )}
            </div>
          </section>
        ))}
        <div className="hidden" aria-hidden="true">
          <label htmlFor="review-website">Site</label>
          <input id="review-website" type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
        </div>
        {pending.length > 0 && (
          <>
            <div className={CARD}>
              <label htmlFor="review-name" className={LABEL}>
                Seu nome (opcional)
              </label>
              <input id="review-name" type="text" maxLength={40} autoComplete="given-name" value={name} onChange={(event) => setName(event.target.value)} className={`${INPUT} mt-1`} />
              <p className="mt-2 text-xs leading-relaxed text-azul-logo">Sem números nem links. Se deixar em branco, usamos o primeiro nome da sua conta.</p>
            </div>
            {error && (
              <p className={`${ERROR} rounded-xl bg-red-50 px-4 py-3 ring-1 ring-red-100`} role="alert">
                {error}
              </p>
            )}
            <button type="submit" id="review-submit" disabled={busy || !ready} className={`${PRIMARY} w-full sm:w-auto`}>
              {busy ? "Enviando…" : "Enviar avaliação"}
            </button>
            <p className="text-xs leading-relaxed text-azul-logo">Escolha pelo menos uma nota para enviar. Uma avaliação por produto.</p>
          </>
        )}
      </form>
      <Link to="/minha-conta" className="mt-6 inline-block text-sm font-semibold text-azul-vibrante hover:underline">
        Voltar para meus pedidos
      </Link>
    </Page>
  );
}
