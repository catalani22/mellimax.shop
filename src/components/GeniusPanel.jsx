import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ShareDialog from "./ShareDialog";
import { copyText } from "../lib/clipboard";
import { formatCpf } from "../lib/documents";
import { formatBRL, formatDate } from "../lib/format";
import { NETWORK_LABELS, geniusSummary } from "../lib/genius";
import { DISCOUNTS, RULES, priceBreakdown } from "../lib/geniusRules";
import { PRIMARY } from "../lib/formStyles";
import { useAuth } from "../lib/auth";

const LEVEL_NAMES = { 1: "Nível 1", 2: "Nível 2", 3: "Nível VIP" };
const STATUS = { active: "Ativo", used: "Usado", replaced: "Substituído" };
const CARD = "rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6";
const EXAMPLE = priceBreakdown(100, { couponPercent: 10, method: "pix" });

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function Bar({ label, hint, have, need }) {
  const done = need > 0 && have >= need;
  const value = need > 0 ? Math.min(have, need) : have;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold text-azul-marinho">
          {label}
          {hint && <span className="font-normal text-gray-500"> · {hint}</span>}
        </span>
        <span className="shrink-0 tabular-nums text-azul-logo">{need > 0 ? `${value}/${need}` : String(value)}</span>
      </div>
      {need > 0 && (
        <div
          role="progressbar"
          aria-label={`${label}${hint ? ` (${hint})` : ""}`}
          aria-valuemin={0}
          aria-valuemax={need}
          aria-valuenow={value}
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-fundo"
        >
          <div className={`h-full rounded-full ${done ? "bg-selo-verde" : "bg-azul-vibrante"}`} style={{ width: `${Math.round((value / need) * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

function CouponCard({ coupon }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="w-full min-w-64 flex-1 rounded-xl bg-azul-marinho p-4 text-white sm:max-w-xs">
      <p className="text-xs font-bold uppercase tracking-wide text-amarelo">{LEVEL_NAMES[coupon.level]} · Cupom Genius</p>
      <p className="mt-1 break-all font-mono text-2xl font-black tracking-wide">{coupon.code}</p>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">
          {coupon.discountPercent}% OFF <span className="font-normal text-white/70">para {plural(coupon.usesLeft, "compra", "compras")}</span>
        </p>
        <button
          type="button"
          onClick={async () => setCopied(await copyText(coupon.code))}
          className="shrink-0 rounded-lg bg-amarelo px-3 py-2 text-xs font-black uppercase tracking-wide text-azul-marinho transition hover:bg-amarelo-capa"
        >
          {copied ? "Copiado!" : "Copiar"}
        </button>
      </div>
    </div>
  );
}

export default function GeniusPanel() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await geniusSummary());
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return (
      <section className={CARD}>
        <h2 className="text-lg font-bold text-azul-marinho">Cupons Genius</h2>
        {error ? <p className="mt-2 text-sm text-azul-logo">{error}</p> : <p className="mt-2 text-sm text-azul-logo">Carregando o seu programa Genius…</p>}
        {error && (
          <button type="button" onClick={load} className={`${PRIMARY} mt-4`}>
            Tentar novamente
          </button>
        )}
      </section>
    );
  }

  const { level, next, coupon, shares, purchases, referrals, clicks } = data;
  const cpf = formatCpf(user.cpf ?? "");
  const nextDiscount = next?.discount ?? DISCOUNTS[3];
  const goal = next
    ? next.level === 1
      ? `Para liberar o cupom de ${nextDiscount}% OFF: faça ${plural(next.purchases.need, "compra aprovada", `${next.purchases.need} compras aprovadas`)} ou valide ${plural(next.shares.need, "compartilhamento", `${next.shares.need} compartilhamentos`)}.`
      : `Para chegar ao ${next.level === 3 ? "Nível VIP" : `Nível ${next.level}`} (${nextDiscount}% OFF): ${plural(next.purchases.need, "compra aprovada", `${next.purchases.need} compras aprovadas`)} com ${plural(next.shares.need, "compartilhamento validado", `${next.shares.need} compartilhamentos validados`)} ou ${plural(next.referrals.need, "indicação convertida", `${next.referrals.need} indicações convertidas`)}.`
    : "Você está no nível máximo. Seu cupom VIP continua valendo para a próxima compra.";

  return (
    <div className="space-y-6">
      <section className={CARD} aria-labelledby="genius-level">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-56 flex-1">
            <h2 id="genius-level" className="text-lg font-bold text-azul-marinho">
              {level > 0 ? `${LEVEL_NAMES[level]} · ${DISCOUNTS[level]}% OFF` : "Você ainda não tem cupom Genius"}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-azul-logo">
              {coupon
                ? "No checkout, digite o código do cupom com o CPF da sua conta. Ele soma com os 5% do Pix ou Cripto e é usado só quando o pagamento é confirmado."
                : level > 0
                  ? "Seu cupom deste nível já foi usado. Suba de nível para ganhar um novo."
                  : "Compartilhe produtos ou faça sua primeira compra para liberar o cupom de 10% OFF."}
            </p>
          </div>
          {coupon && <CouponCard coupon={coupon} />}
        </div>
      </section>

      <section className={CARD} aria-labelledby="genius-progress">
        <h2 id="genius-progress" className="text-lg font-bold text-azul-marinho">
          Seu progresso
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-azul-logo">{goal}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Bar label="Compartilhamentos validados" have={shares} need={next?.shares.need ?? RULES.sharesRequired} hint={level > 0 ? "junto com as compras" : ""} />
          <Bar label="Compras aprovadas" have={purchases} need={next?.purchases.need ?? RULES.purchases[3]} />
          <Bar label="Cadastros pelo seu link" have={referrals.registered} need={0} />
          <Bar label="Indicações convertidas" have={referrals.converted} need={next?.referrals.need || 0} hint={next?.referrals.need ? "" : "indicados que compraram"} />
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link to="/" className="rounded-lg bg-white px-5 py-3 text-sm font-bold text-azul-vibrante ring-1 ring-azul-vibrante transition hover:bg-azul-vibrante/5">
            Escolher produtos para compartilhar
          </Link>
        </div>
      </section>

      <section className={CARD} aria-labelledby="genius-link">
        <h2 id="genius-link" className="text-lg font-bold text-azul-marinho">
          Seu link de indicação
        </h2>
        <p className="mt-1 text-sm text-azul-logo">
          {plural(clicks, "clique recebido", `${clicks} cliques recebidos`)}. Cada pessoa que se cadastra pelo link e compra conta como indicação convertida.
        </p>
        <input
          id="genius-referral-link"
          readOnly
          value={data.referral.url}
          onFocus={(event) => event.currentTarget.select()}
          aria-label="Seu link de indicação"
          className="mt-3 w-full rounded-lg border border-gray-200 bg-fundo px-3 py-2.5 text-xs text-azul-logo"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => setNotice((await copyText(data.referral.url)) ? "Link copiado!" : "Não foi possível copiar. Selecione o link acima.")}
            className="rounded-lg bg-white px-4 py-2 text-sm font-bold text-azul-vibrante ring-1 ring-azul-vibrante transition hover:bg-azul-vibrante/5"
          >
            Copiar link
          </button>
          <button type="button" onClick={() => setShareOpen(true)} className="rounded-lg bg-white px-4 py-2 text-sm font-bold text-azul-marinho ring-1 ring-black/10 transition hover:bg-fundo">
            Compartilhar
          </button>
        </div>
        <p role="status" aria-live="polite" className="mt-2 text-sm font-semibold text-selo-verde">
          {notice}
        </p>
      </section>

      <section className={CARD} aria-labelledby="genius-coupons">
        <h2 id="genius-coupons" className="text-lg font-bold text-azul-marinho">
          Seus cupons
        </h2>
        {coupon && (
          <p className="mt-1 text-sm text-azul-logo">
            CPF vinculado: <strong className="font-semibold text-azul-marinho">{cpf}</strong>
          </p>
        )}
        <ul className="mt-3 divide-y divide-gray-100">
          {data.coupons.map((item) => (
            <li key={item.code} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="break-all font-mono font-semibold text-azul-marinho">
                {item.code} <span className="font-sans font-bold text-azul-vibrante">{item.discountPercent}% OFF</span>
              </span>
              <span className="text-azul-logo">
                {STATUS[item.status]}
                {item.status === "used" && item.usedAt ? ` em ${formatDate(item.usedAt.slice(0, 10))}` : item.status === "active" ? "" : ` · emitido em ${formatDate(item.createdAt.slice(0, 10))}`}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {data.shared.length > 0 && (
        <section className={CARD} aria-labelledby="genius-shared">
          <h2 id="genius-shared" className="text-lg font-bold text-azul-marinho">
            Produtos que você compartilhou
          </h2>
          <ul className="mt-3 divide-y divide-gray-100">
            {data.shared.map((item) => (
              <li key={item.productId} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <Link to={`/produto/${item.slug}`} className="min-w-0 truncate font-semibold text-azul-marinho hover:text-azul-vibrante hover:underline">
                  {item.title}
                </Link>
                <span className="text-azul-logo">
                  {item.networks.map((network) => NETWORK_LABELS[network]).join(", ")} · {plural(item.clicks, "clique", `${item.clicks} cliques`)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={CARD} aria-labelledby="genius-rules">
        <h2 id="genius-rules" className="text-lg font-bold text-azul-marinho">
          Como funciona
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-azul-logo marker:font-bold marker:text-azul-vibrante">
          <li>
            <strong className="font-semibold text-azul-marinho">{LEVEL_NAMES[1]} (10% OFF):</strong> {plural(RULES.purchases[1], "compra aprovada", `${RULES.purchases[1]} compras aprovadas`)} ou {plural(RULES.sharesRequired, "compartilhamento validado", "compartilhamentos validados")} (uma vez por rede e por produto).
          </li>
          <li>
            <strong className="font-semibold text-azul-marinho">{LEVEL_NAMES[2]} (15% OFF):</strong> {plural(RULES.purchases[2], "compra aprovada", "compras aprovadas")} com os {plural(RULES.sharesRequired, "compartilhamento", "compartilhamentos")} ou {plural(RULES.referrals[2], "indicação convertida", "indicações convertidas")}.
          </li>
          <li>
            <strong className="font-semibold text-azul-marinho">{LEVEL_NAMES[3]} (20% OFF):</strong> {plural(RULES.purchases[3], "compra aprovada", "compras aprovadas")} com os {plural(RULES.sharesRequired, "compartilhamento", "compartilhamentos")} ou {plural(RULES.referrals[3], "indicação convertida", "indicações convertidas")}.
          </li>
          <li>Ao subir de nível, o cupom anterior que ainda não foi usado é trocado pelo novo. O nível alcançado não volta.</li>
        </ol>
        <p className="mt-3 rounded-lg bg-fundo px-3 py-2 text-xs leading-relaxed text-azul-logo">
          Exemplo: produto de {formatBRL(EXAMPLE.subtotal)} com cupom de 10% pagando no Pix = {formatBRL(EXAMPLE.coupon)} de cupom + {formatBRL(EXAMPLE.payment)} de desconto Pix, total {formatBRL(EXAMPLE.total)}.
        </p>
        <p className="mt-3 text-xs text-gray-500">
          Dúvidas? Veja o <Link to="/faq" className="font-semibold text-azul-vibrante hover:underline">FAQ do programa Genius</Link>.
        </p>
      </section>

      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} code={data.referral.code} />
    </div>
  );
}
