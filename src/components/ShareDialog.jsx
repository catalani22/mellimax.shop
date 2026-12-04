import { useState } from "react";
import Modal from "./Modal";
import { copyText } from "../lib/clipboard";
import { NETWORK_LABELS, canNativeShare, nativeShare, openShare, referralLink, reportShare, socialNetworks } from "../lib/genius";
import { RULES } from "../lib/geniusRules";
import { STORE } from "../lib/store";

const BUTTON =
  "flex items-center justify-center rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold text-azul-marinho transition hover:border-azul-vibrante hover:bg-azul-vibrante/5 disabled:cursor-not-allowed disabled:opacity-60";
const TONES = {
  ok: "mt-3 rounded-lg bg-selo-verde/10 px-3 py-2 text-sm font-semibold text-selo-verde",
  info: "mt-3 rounded-lg bg-fundo px-3 py-2 text-sm font-semibold text-azul-logo",
  error: "mt-3 text-sm font-semibold text-red-600",
};

const describe = (data) => {
  if (data.newCoupon) return { tone: "ok", text: `Você liberou o cupom ${data.newCoupon.code} (${data.newCoupon.discountPercent}% OFF)! Ele já está em Minha conta › Cupons Genius.` };
  if (!data.counted) return { tone: "info", text: "Esse compartilhamento já contou. Use outra rede ou outro produto para somar." };
  if (data.coupon) return { tone: "ok", text: `Compartilhamento validado. Seu cupom ${data.coupon.code} (${data.coupon.discountPercent}% OFF) continua ativo.` };
  const left = data.required - data.shares;
  return { tone: "ok", text: `Compartilhamento validado: ${data.shares} de ${data.required}. Faltam ${left} para o cupom de 10% OFF.` };
};

export default function ShareDialog({ open, onClose, code, product, onSynced }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const url = referralLink(code, product?.path ?? "/");
  const text = product?.title ?? `${STORE.name} — ${STORE.tagline}`;

  const report = async (network) => {
    if (!product?.id) return;
    setBusy(true);
    try {
      const data = await reportShare(product.id, network);
      onSynced?.();
      setMessage(describe(data));
    } catch (error) {
      setMessage({ tone: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  };

  const share = (network) => {
    openShare(network, { url, title: text });
    report(network);
  };

  const more = async () => {
    try {
      if (await nativeShare({ url, title: STORE.name, text })) await report("share");
    } catch {
      setMessage({ tone: "error", text: "Não foi possível abrir o menu de compartilhar." });
    }
  };

  const copy = async () =>
    setMessage({
      tone: "info",
      text: (await copyText(url)) ? "Link copiado! Cole onde quiser. Quando alguém compra pelo seu link, você sobe de nível." : "Não foi possível copiar. Selecione o link acima e copie manualmente.",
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
          ? `Cada rede conta uma vez por produto. Com ${RULES.sharesRequired} compartilhamentos você libera um cupom pessoal de 10% OFF, vinculado ao seu CPF e válido para uma compra.`
          : "Quem entra e compra pelo seu link conta como indicação convertida e sobe o seu nível de desconto."}
      </p>
      <div role="status" aria-live="polite">
        {message && <p className={TONES[message.tone]}>{message.text}</p>}
      </div>
    </Modal>
  );
}
