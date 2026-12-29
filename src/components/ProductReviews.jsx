import { useEffect, useRef, useState } from "react";
import { formatDateShort } from "../lib/format";
import { EMPTY_REVIEWS, productReviews } from "../lib/reviews";

const PAGE = 10;
const SCORE_LABEL = ["", "1 estrela", "2 estrelas", "3 estrelas", "4 estrelas", "5 estrelas"];

export function Stars({ value, size = "text-lg", label = "" }) {
  const rounded = Math.round(Number(value) || 0);
  return (
    <span className={`${size} leading-none text-amarelo`} role="img" aria-label={label || SCORE_LABEL[rounded] || "Sem nota"} data-rating={rounded}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span key={star} className={star <= rounded ? "" : "text-gray-300"} aria-hidden="true">
          ★
        </span>
      ))}
    </span>
  );
}

const LOOKAHEAD = 120;

// A página só pede as avaliações quando o visitante rola a tela (rodinha, dedo ou teclas de rolagem) e o bloco delas está perto de aparecer, nunca no carregamento nem num clique.
const SCROLL_KEYS = /^(Arrow(Up|Down)|Page(Up|Down)|Home|End| $)$/;
export default function ProductReviews({ productId, onData }) {
  const [state, setState] = useState({ status: "idle", data: EMPTY_REVIEWS });
  const [shown, setShown] = useState(PAGE);
  const root = useRef(null);

  useEffect(() => {
    let alive = true;
    let onMove = null;
    setState({ status: "idle", data: EMPTY_REVIEWS });
    const load = () => {
      setState({ status: "loading", data: EMPTY_REVIEWS });
      productReviews(productId)
        .then((data) => {
          if (!alive) return;
          const next = data && data.summary ? data : EMPTY_REVIEWS;
          setState({ status: "ready", data: next });
          onData?.(next);
        })
        .catch(() => {
          if (alive) setState({ status: "error", data: EMPTY_REVIEWS });
        });
    };
    const stop = () => {
      if (!onMove) return;
      for (const event of ["wheel", "touchmove", "keydown"]) window.removeEventListener(event, onMove);
      onMove = null;
    };
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") load();
    else {
      onMove = (event) => {
        if (event?.type === "keydown" && !SCROLL_KEYS.test(event.key)) return;
        const box = root.current?.getBoundingClientRect();
        if (!box || box.top > window.innerHeight + LOOKAHEAD || box.bottom < -LOOKAHEAD) return;
        stop();
        load();
      };
      for (const event of ["wheel", "touchmove", "keydown"]) window.addEventListener(event, onMove, { passive: true });
    }
    return () => {
      alive = false;
      stop();
    };
  }, [productId, onData]);

  const { summary, reviews } = state.data;
  if (state.status !== "ready" || !(summary.count > 0)) return <div ref={root} data-reviews-root data-review-status={state.status} />;
  return (
    <div ref={root} data-reviews-root data-review-status={state.status}>
    <section aria-labelledby="avaliacoes-title" className="mt-12 rounded-xl bg-white p-6 ring-1 ring-black/5" data-reviews data-review-count={summary.count} data-review-average={summary.average}>
      <h2 id="avaliacoes-title" className="text-xl font-bold text-azul-marinho">
        Avaliações dos clientes
      </h2>
      <div className="mt-4 flex flex-wrap items-center gap-6">
        <p className="text-4xl font-black tabular-nums text-azul-marinho" data-review-score>
          {summary.average.toFixed(1).replace(".", ",")}
        </p>
        <div>
          <Stars value={summary.average} size="text-2xl" label={`Média ${summary.average.toFixed(1).replace(".", ",")} de 5`} />
          <p className="mt-1 text-sm text-azul-logo">
            {summary.count} {summary.count === 1 ? "avaliação" : "avaliações"} de quem comprou
          </p>
        </div>
        <dl className="min-w-[14rem] flex-1 space-y-1">
          {[5, 4, 3, 2, 1].map((score) => (
            <div key={score} className="flex items-center gap-2 text-xs text-azul-logo">
              <dt className="w-8 tabular-nums">
                {score} ★
              </dt>
              <dd className="h-2 flex-1 overflow-hidden rounded-full bg-fundo">
                <span className="block h-full rounded-full bg-amarelo" style={{ width: `${summary.count ? Math.round((summary.distribution[score] / summary.count) * 100) : 0}%` }} />
              </dd>
              <dd className="w-6 text-right tabular-nums">{summary.distribution[score]}</dd>
            </div>
          ))}
        </dl>
      </div>
      {reviews.length > 0 && (
        <ol className="mt-6 space-y-5">
          {reviews.slice(0, shown).map((review) => (
            <li key={review.id} data-review={review.id} className="border-t border-gray-100 pt-4 first:border-t-0 first:pt-0">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Stars value={review.rating} />
                <strong className="font-bold text-azul-marinho">{review.name || "Cliente"}</strong>
                <span className="text-xs text-azul-logo">· {formatDateShort(review.date)}</span>
              </div>
              {review.comment && <p className="mt-2 leading-relaxed text-azul-logo">{review.comment}</p>}
            </li>
          ))}
        </ol>
      )}
      {reviews.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE)} className="mt-4 text-sm font-bold text-azul-vibrante hover:underline">
          Mostrar mais avaliações
        </button>
      )}
      <p className="mt-4 text-xs leading-relaxed text-azul-logo">Só quem comprou pode avaliar, pelo link pessoal enviado por e-mail depois da entrega. Preço e condições estão sempre na página do produto.</p>
    </section>
    </div>
  );
}
