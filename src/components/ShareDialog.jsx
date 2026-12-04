import { useCallback, useEffect, useState } from "react";
import Modal from "./Modal";
import { copyText } from "../lib/clipboard";
import { formatDateShort } from "../lib/format";
import { NETWORK_LABELS, canNativeShare, flushPendingShares, nativeShare, openShare, referralLink, socialNetworks, startShareFlow } from "../lib/genius";
import { STORE } from "../lib/store";

const BUTTON =
  "flex items-center justify-center rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold text-azul-marinho transition hover:border-azul-vibrante hover:bg-azul-vibrante/5 disabled:cursor-not-allowed disabled:opacity-60";
const TONES = {
  ok: "mt-3 rounded-lg bg-selo-verde/10 px-3 py-2 text-sm font-semibold text-selo-verde",
  info: "mt-3 rounded-lg bg-fundo px-3 py-2 text-sm font-semibold text-azul-logo",
  error: "mt-3 text-sm font-semibold text-red-600",
};

const describe = (data) => {
  const until = data.validUntil ? ` até ${formatDateShort(data.validUntil)}` : "";
  if (data.newCoupon) return { tone: "ok", text: `Você liberou o cupom ${data.newCoupon.code} (${data.newCoupon.discountPercent}% OFF em todas as compras${until}). Veja em Minha conta › Cupons Genius.` };
  if (!data.counted) return { tone: "info", text: "Esse compartilhamento já contou para este produto. Use outra rede ou outro produto para somar." };
  if (data.coupon) return { tone: "ok", text: `Compartilhamento validado. Seu cupom ${data.coupon.code} (${data.coupon.discountPercent}% OFF) segue ativo${until}.` };
  return { tone: "ok", text: `Compartilhamento validado: ${data.shares} de ${data.required} para o cupom de 10% OFF.` };
};

export default function ShareDialog({ open, onClose, code, product, onSynced }) {
  const [phase, setPhase] = useState("idle");
  const [countdown, setCountdown] = useState(0);
  const busy = phase !== "idle";
  const [message, setMessage] = useState(null);
  const url = referralLink(code, product?.path ?? "/");
  const text = product?.title ?? `${STORE.name} — ${STORE.tagline}`;

  const finish = useCallback(async () => {
    const results = await flushPendingShares({ force: true });
    const data = results[results.length - 1];
    setPhase("idle");
    setCountdown(0);
    if (data) {
      setMessage(describe(data));
      onSynced?.();
    }
  }, [onSynced]);

  useEffect(() => {
    if (!open || phase !== "counting") return undefined;
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown((value) => value - 1), 1000);
      return () => clearTimeout(timer);
    }
    finish().catch(() => {
      setPhase("idle");
      setMessage({ tone: "info", text: "Sua conexão falhou. Validamos este compartilhamento quando você voltar ao site." });
    });
    return undefined;
  }, [open, phase, countdown, finish]);

  const share = async (network) => {
    openShare(network, { url, title: text });
    if (!product?.id) return;
    setPhase("starting");
    setMessage({ tone: "info", text: "Compartilhamento iniciado. Publique na rede e volte para este site." });
    try {
      const { waitSeconds } = await startShareFlow(product.id, network);
      setCountdown(waitSeconds);
      setPhase("counting");
    } catch (error) {
      setPhase("idle");
      setMessage({ tone: "error", text: error.message });
    }
  };

  const more = async () => {
    try {
      if (await nativeShare({ url, title: STORE.name, text })) await share("share");
    } catch {
      setMessage({ tone: "error", text: "Não foi possível abrir o menu de compartilhar." });
    }
  };

  const copy = async () =>
    setMessage({
      tone: "info",
      text: (await copyText(url)) ? "Link copiado! Cole onde quiser. Copiar o link não conta como compartilhamento validado." : "Não foi possível copiar. Selecione o link acima e copie manualmente.",
    });

  const close = () => {
    setMessage(null);
    onClose();
  };

  return (
    <Modal open={open} onClose={close} labelledBy="share-title">
      <h2 id="share-title" className="pr-10 text-xl font-black leading-tight text-azul-marinho">
        {product ? "Compartilhe e ganhe desconto" : "Seu link de indicação"}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-azul-logo">{product ? <span className="line-clamp-2">{product.title}</span> : `Indique a ${STORE.name}. Quando alguém compra pelo seu link, conta como indicação convertida.`}</p>

      <label className="mt-4 block">
        <span className="text-xs font-bold uppercase tracking-wide text-azul-logo">Link com o seu código</span>
        <input
          id="share-link"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
          className="mt-1 w-full rounded-lg border border-gray-200 bg-fundo px-3 py-2.5 text-xs text-azul-logo"
        />
      </label>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {socialNetworks.map((network) => (
          <button key={network} type="button" data-network={network} disabled={busy} onClick={() => share(network)} className={BUTTON}>
            {NETWORK_LABELS[network]}
          </button>
        ))}
        <button type="button" id="share-copy" onClick={copy} className={`${BUTTON} last:col-span-2`}>
          Copiar link
        </button>
        {canNativeShare() && (
          <button type="button" data-network="share" disabled={busy} onClick={more} className={BUTTON}>
            {NETWORK_LABELS.share}
          </button>
        )}
      </div>

      <p className="mt-3 text-xs leading-relaxed text-gray-500">
        {product
          ? "Cada rede conta uma vez por produto. A validação sai alguns segundos depois do clique, quando você conclui a publicação e volta ao site. Com 3 compartilhamentos você libera um cupom pessoal de 10% OFF por 12 meses."
          : "Quem entra e compra pelo seu link conta como indicação convertida e sobe o seu nível de desconto."}
      </p>
      <div role="status" aria-live="polite">
        {message && <p className={TONES[message.tone]}>{message.text}</p>}
        {countdown > 0 && <p className="mt-2 text-xs font-semibold tabular-nums text-gray-500">Validando em {countdown}s…</p>}
      </div>
    </Modal>
  );
}
