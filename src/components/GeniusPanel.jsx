import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ShareDialog from "./ShareDialog";
import { copyText } from "../lib/clipboard";
import { formatCpf } from "../lib/documents";
import { formatBRL, formatDateShort } from "../lib/format";
import { NETWORK_LABELS, geniusSummary } from "../lib/genius";
import { DISCOUNTS, priceBreakdown } from "../lib/geniusRules";
import { PRIMARY } from "../lib/formStyles";
import { useAuth } from "../lib/auth";

const LEVEL_NAMES = { 1: "Nível 1", 2: "Nível 2", 3: "Nível VIP" };
const STATUS = { active: "Ativo", used: "Usado", replaced: "Substituído", expired: "Expirado" };
const CARD = "rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6";
const EXAMPLE = priceBreakdown(100, { couponPercent: 10, method: "pix_cora" });

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const day = (stamp) => (stamp ? formatDateShort(stamp) : "");
const nameOf = (level) => LEVEL_NAMES[level] ?? `Nível ${level}`;
const describeRule = (rule) =>
  rule.level === 1
    ? `${plural(rule.purchases.need, "compra aprovada", "compras aprovadas")} ou ${plural(rule.shares.need, "compartilhamento validado", "compartilhamentos validados")}`
    : `${plural(rule.purchases.need, "compra aprovada", "compras aprovadas")} com ${plural(rule.shares.need, "compartilhamento validado", "compartilhamentos validados")} ou ${plural(rule.referrals.need, "indicação convertida", "indicações convertidas")}`;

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
      <p className="text-xs font-bold uppercase tracking-wide text-amarelo">{nameOf(coupon.level)} · Cupom Genius</p>
      <p className="mt-1 break-all font-mono text-2xl font-black tracking-wide">{coupon.code}</p>
      <p className="mt-2 text-sm font-semibold">
        {coupon.discountPercent}% OFF <span className="font-normal text-white/70">em todas as compras até {day(coupon.expiresAt)}</span>
      </p>
      <div className="mt-3 flex items-center justify-end">
        <button
          type="button"
          onClick={async () => setCopied(await copyText(coupon.code))}
          className="rounded-lg bg-amarelo px-3 py-2 text-xs font-black uppercase tracking-wide text-azul-marinho transition hover:bg-amarelo-capa"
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

  const { level, validUntil, since, coupon, referrals, clicks, next, keep } = data;
  const cpf = formatCpf(user.cpf ?? "");
  const cycleLine = next
    ? `Você já tem neste ciclo: ${next.shares.have} de ${next.shares.need} compartilhamentos, ${next.purchases.have} de ${next.purchases.need} compras e ${next.referrals.have}${
        next.referrals.need ? ` de ${next.referrals.need}` : ""
      } indicação(ões) convertida(s).`
    : "";

  return (
    <div className="space-y-6">
      <section className={CARD} aria-labelledby="genius-level">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-56 flex-1">
            <h2 id="genius-level" className="text-lg font-bold text-azul-marinho">
              {level > 0 ? `${nameOf(level)} · ${DISCOUNTS[level]}% OFF` : "Você ainda não tem cupom Genius"}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-azul-logo">
              {coupon
                ? `${DISCOUNTS[level]}% em todas as compras até ${day(validUntil)}. No checkout, digite o código do cupom com o CPF da sua conta. Ele soma com os 5% do Pix ou Cripto e vale enquanto o nível estiver ativo.`
                : level > 0
                  ? "Seu cupom deste nível não está ativo. Recarregue esta página ou fale com a gente."
                  : "Faça 1 compra aprovada ou valide 3 compartilhamentos para liberar 10% OFF por 12 meses."}
            </p>
          </div>
          {coupon && <CouponCard coupon={coupon} />}
        </div>
      </section>

      <section className={CARD} aria-labelledby="genius-goals">
        <h2 id="genius-goals" className="text-lg font-bold text-azul-marinho">
          Suas metas
        </h2>
        {level > 0 && keep ? (
          <div className="mt-3" data-goal="keep">
            <p className="text-sm leading-relaxed text-azul-logo">
              Para <strong className="font-semibold text-azul-marinho">manter o {nameOf(level)}</strong> depois de {day(validUntil)}, conte com o que você fizer até lá:
            </p>
            <p className="mt-1 text-sm font-semibold text-azul-marinho">{describeRule(keep)}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Bar label="Compartilhamentos validados" have={keep.shares.have} need={keep.shares.need} hint={keep.purchases.needsShares ? "valem junto com as compras" : "valem sozinhos"} />
              <Bar label="Compras aprovadas" have={keep.purchases.have} need={keep.purchases.need} hint={keep.purchases.needsShares ? "precisam dos compartilhamentos" : "valem sozinhas"} />
              <Bar label="Indicações convertidas" have={keep.referrals.have} need={keep.referrals.need} hint={keep.referrals.need ? "caminho alternativo" : "não valem para manter este nível"} />
            </div>
          </div>
        ) : null}
        {next ? (
          <div className={level > 0 ? "mt-6 border-t border-gray-100 pt-5" : "mt-3"} data-goal="next">
            <p className="text-sm leading-relaxed text-azul-logo">
              Para <strong className="font-semibold text-azul-marinho">{level > 0 ? `subir ao ${nameOf(next.level)} (${next.discount}% OFF)` : `liberar o ${nameOf(next.level)} (${next.discount}% OFF)`}</strong>
              {level > 0 ? ", contando o ciclo inteiro:" : ":"}
            </p>
            <p className="mt-1 text-sm font-semibold text-azul-marinho">{describeRule(next)}</p>
            {level > 0 ? (
              <p className="mt-1 text-sm text-azul-logo">{cycleLine}</p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Bar label="Compartilhamentos validados" have={next.shares.have} need={next.shares.need} />
                <Bar label="Compras aprovadas" have={next.purchases.have} need={next.purchases.need} hint="ou" />
                <Bar label="Indicações convertidas" have={referrals.converted} need={0} hint="total" />
              </div>
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm text-azul-logo">Você está no nível máximo. Mantenha o VIP com as metas acima.</p>
        )}
        <p className="mt-4 text-xs text-gray-500">Cada nível vale 12 meses. A contagem do ciclo começou em {day(since)}.</p>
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
          {plural(clicks, "clique recebido", "cliques recebidos")}, {plural(referrals.registered, "cadastro", "cadastros")} e{" "}
          {plural(referrals.converted, "indicação convertida", "indicações convertidas")} no total. Indicação convertida é alguém que se cadastrou pelo seu link e teve compra aprovada.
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
                {STATUS[item.status] ?? item.status}
                {item.status === "active"
                  ? ` até ${day(item.expiresAt)}`
                  : item.status === "expired"
                    ? ` em ${day(item.expiresAt)}`
                    : item.status === "replaced"
                      ? ` em ${day(item.createdAt)}`
                      : ` · usado ${plural(item.timesUsed, "vez", "vezes")}`}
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
                  {item.networks.map((network) => NETWORK_LABELS[network]).join(", ")} · {plural(item.clicks, "clique", "cliques")}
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
            <strong className="font-semibold text-azul-marinho">Nível 1 (10% OFF):</strong> 1 compra aprovada ou 3 compartilhamentos validados.
          </li>
          <li>
            <strong className="font-semibold text-azul-marinho">Nível 2 (15% OFF):</strong> 2 compras aprovadas com 3 compartilhamentos validados, ou 1 indicação convertida.
          </li>
          <li>
            <strong className="font-semibold text-azul-marinho">Nível VIP (20% OFF):</strong> 5 compras aprovadas com 3 compartilhamentos validados, ou 3 indicações convertidas.
          </li>
          <li>
            Cada nível vale <strong className="font-semibold text-azul-marinho">12 meses</strong> a partir do dia em que é alcançado, com desconto em todas as compras do período. Ao subir de nível, o cupom anterior é trocado pelo novo.
          </li>
          <li>
            Para manter o nível por mais 12 meses: Nível 1, 1 compra ou 1 compartilhamento; Nível 2, 1 compra com 1 compartilhamento, ou 1 indicação convertida; VIP, 2 compras com 1 compartilhamento, ou 2 indicações convertidas. Sem a manutenção, o nível e o cupom expiram juntos.
          </li>
          <li>
            O cupom é pessoal, vinculado ao seu CPF, não acumula com outros cupons e soma com os 5% do Pix ou Cripto. Compartilhamento validado é o que você conclui pela página do produto; a validação sai alguns segundos depois do clique.
          </li>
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
