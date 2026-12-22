import { useEffect, useState } from "react";
import { ATTRIBUTION_OPTIONS, attributionLabel } from "../lib/attribution";
import { setOrderSource } from "../lib/orders";

const CHIP = "rounded-full bg-white px-3 py-2 text-xs font-bold text-azul-logo ring-1 ring-gray-300 transition hover:bg-azul-vibrante/5 hover:ring-azul-vibrante disabled:cursor-not-allowed disabled:opacity-60";

export default function AttributionPrompt({ order }) {
  const [saved, setSaved] = useState("");
  const [state, setState] = useState("idle");
  const answered = order.attributionSource || saved;

  useEffect(() => {
    if (order.attributionSource) setState("done");
  }, [order.attributionSource]);

  if (state === "done") {
    return (
      <p className="rounded-xl bg-selo-verde/10 px-4 py-3 text-sm font-semibold text-selo-verde" role="status" data-attribution-done data-attribution-saved={answered}>
        Como você nos encontrou: {attributionLabel(answered)}. Obrigado por responder!
      </p>
    );
  }

  const answer = async (source) => {
    setState("saving");
    try {
      const data = await setOrderSource(order.id, source);
      setSaved(data?.order?.attributionSource || source);
      setState("done");
    } catch {
      setState("error");
    }
  };

  return (
    <section className="rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6" aria-labelledby="attribution-title" data-attribution-prompt>
      <h2 id="attribution-title" className="text-lg font-bold text-azul-marinho">
        Como você nos encontrou?
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-azul-logo">Resposta opcional e anônima nos relatórios: ela ajuda a gente a investir no canal certo.</p>
      <div role="group" aria-label="Como você nos encontrou" className="mt-4 flex flex-wrap gap-2">
        {ATTRIBUTION_OPTIONS.map((source) => (
          <button key={source} type="button" data-attribution-option={source} disabled={state === "saving"} onClick={() => answer(source)} className={CHIP}>
            {source}
          </button>
        ))}
      </div>
      {state === "error" && (
        <p className="mt-3 text-sm font-semibold text-selo-vermelho" role="alert">
          Não foi possível salvar sua resposta agora. Tente de novo em alguns instantes.
        </p>
      )}
    </section>
  );
}
