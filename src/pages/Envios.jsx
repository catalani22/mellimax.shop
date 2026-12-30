import { Link } from "react-router-dom";
import InstitutionalPage, { Section } from "../components/InstitutionalPage";
import { BR_CARRIER, CN_CARRIER, CN_EXTENDED, CN_STANDARD, ORIGIN } from "../lib/origin";
import { COMPANY } from "../lib/company.js";

const SEALS = [
  {
    ...ORIGIN.BR,
    items: [
      "Produto já disponível no nosso estoque no Brasil, em São Paulo/SP.",
      `Entrega em ${ORIGIN.BR.days} após a confirmação do pagamento, feita pela ${BR_CARRIER}.`,
      "Sem imposto ou taxa extra na entrega.",
      "Código de rastreio enviado por e-mail após o despacho.",
    ],
  },
  {
    ...ORIGIN.CN,
    items: [
      "Produto enviado diretamente do fornecedor no exterior (importação direta).",
      `Entrega em ${CN_STANDARD} após a confirmação do pagamento; alguns itens levam de ${CN_EXTENDED} (o prazo aparece na página de cada item).`,
      "Todos os tributos de importação já inclusos no preço: você não paga nada na entrega.",
      `Enviado por ${CN_CARRIER}, com código de rastreio enviado por e-mail após o despacho.`,
    ],
  },
];

const COMPARE = [
  ["Origem", "Estoque no Brasil (São Paulo/SP)", "Fornecedor no exterior"],
  ["Prazo", ORIGIN.BR.days, `${CN_STANDARD} (ou ${CN_EXTENDED} nos itens que exibem esse prazo)`],
  ["Transportadora", BR_CARRIER, CN_CARRIER],
  ["Tributos", "Inclusos no preço", "Inclusos no preço"],
  ["Frete", "Grátis", "Grátis"],
  ["Rastreio", "Sim", "Sim"],
];

export default function Envios() {
  return (
    <InstitutionalPage
      title="Política de Frete e Envios"
      description="Política de frete e envios da MeLLi Max Shop: frete grátis para todo o Brasil, sem valor mínimo. Selo Verde: estoque no Brasil, entrega em 4 a 8 dias úteis pela J&T Express. Selo Vermelho: importação direta, entrega em 10 a 16 dias úteis (12 a 22 dias úteis nos itens que exibem esse prazo), por Correios ou transportadora parceira."
      intro="Todo produto sai com frete grátis para todo o Brasil, sem valor mínimo de compra. O selo na foto do produto indica de onde ele sai, quanto tempo leva e quem entrega — sem surpresa na entrega."
    >
      <section aria-label="Selos de envio" className="grid gap-4 sm:grid-cols-2">
        {SEALS.map((seal) => (
          <article key={seal.name} className="overflow-hidden rounded-xl bg-white ring-1 ring-black/5">
            <h2 className={`px-5 py-3 text-sm font-bold leading-snug text-white ${seal.className}`}>{seal.full}</h2>
            <ul className="list-disc space-y-2 px-5 py-4 pl-9 leading-relaxed text-azul-logo marker:text-azul-vibrante">
              {seal.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <Section title="Comparativo">
        <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-black/5">
          <table className="w-full min-w-[28rem] text-sm">
            <thead className="bg-azul-marinho text-left text-white">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">
                  
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Selo Verde
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Selo Vermelho
                </th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map(([label, br, cn]) => (
                <tr key={label} className="border-t border-black/5">
                  <th scope="row" className="px-4 py-3 text-left font-semibold text-azul-marinho">
                    {label}
                  </th>
                  <td className="px-4 py-3 text-azul-logo">{br}</td>
                  <td className="px-4 py-3 text-azul-logo">{cn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Como os prazos funcionam">
        <ul className="list-disc space-y-2 pl-5 marker:text-azul-vibrante">
          <li>O prazo começa a contar na confirmação do pagamento e pode variar conforme o CEP de destino.</li>
          <li>As entregas acontecem em dias úteis, no endereço cadastrado no pedido; não há retirada em agência.</li>
          <li>Eventos externos, como greves de transportadoras ou alta temporada, podem alterar o prazo; nesses casos, acompanhe pelo código de rastreio.</li>
        </ul>
      </Section>

      <Section title="Rastreamento">
        <p>
          Assim que o pedido é despachado, o código de rastreio é enviado para o seu e-mail. Com ele, você acompanha cada etapa da entrega diretamente no site da transportadora: {BR_CARRIER} nos produtos com Selo Verde e {CN_CARRIER} nos produtos com Selo Vermelho.
        </p>
        <p>
          Dúvidas sobre a sua entrega? Escreva para{" "}
          <a href={`mailto:${COMPANY.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
            {COMPANY.supportEmail}
          </a>{" "}
          informando o número do pedido.
        </p>
      </Section>

      <p className="text-sm text-azul-logo">
        Veja também{" "}
        <Link to="/faq" className="font-semibold text-azul-vibrante hover:underline">
          perguntas frequentes
        </Link>{" "}
        e a{" "}
        <Link to="/trocas" className="font-semibold text-azul-vibrante hover:underline">
          política de trocas e devoluções
        </Link>
        .
      </p>
    </InstitutionalPage>
  );
}
