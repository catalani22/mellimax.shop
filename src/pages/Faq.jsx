import { Link } from "react-router-dom";
import JsonLd from "../components/JsonLd";
import InstitutionalPage from "../components/InstitutionalPage";
import { ORIGIN } from "../lib/origin";
import { STORE } from "../lib/store";

const FAQ = [
  {
    q: "Quais são os prazos de entrega?",
    a: [
      `Selo Verde (${ORIGIN.BR.days}): o produto já está no nosso estoque no Brasil e sai de São Paulo/SP.`,
      `Selo Vermelho (${ORIGIN.CN.days}): importação direta, com todos os tributos já inclusos no preço.`,
      "Os prazos contam a partir da confirmação do pagamento e podem variar conforme o CEP de destino.",
    ],
  },
  {
    q: "O frete é realmente grátis?",
    a: [
      "Sim. O frete é grátis para todo o Brasil em todos os produtos, sem valor mínimo de compra.",
      "A entrega é feita no endereço cadastrado no pedido, sem retirada em agência.",
    ],
  },
  {
    q: "Como funciona o desconto de 5% no Pix ou Cripto?",
    a: [
      "O preço com 5% de desconto aparece em cada produto como “no Pix ou Cripto” e é aplicado automaticamente quando você escolhe Pix ou criptomoeda no pagamento.",
      "No cartão de crédito vale o preço principal, que pode ser parcelado em até 12x.",
    ],
  },
  {
    q: "Como funciona o programa Genius (compartilhar e ganhar desconto)?",
    a: [
      "Entre na sua conta e use o botão “Compartilhar e ganhe desconto Genius” em qualquer produto: o link sai com o seu código de indicação.",
      "Cada compartilhamento por WhatsApp, Facebook, X, Telegram ou pelo menu do aparelho conta uma vez por rede e por produto. Com 3 compartilhamentos validados, ou com a sua primeira compra aprovada, você libera um cupom pessoal de 10% OFF.",
      "Com 2 compras aprovadas (mais os 3 compartilhamentos) ou 1 indicado que comprou, o cupom sobe para 15% OFF. Com 5 compras aprovadas (mais os 3 compartilhamentos) ou 3 indicados que compraram, ele vira VIP de 20% OFF.",
      "Os cupons são pessoais, ficam vinculados ao seu CPF, valem para 1 compra e somam com os 5% do Pix ou Cripto. Quem compra pelo seu link não paga nada a mais: o desconto sai da loja.",
      "Acompanhe seus cupons, cliques e indicações em Minha conta › Cupons Genius.",
    ],
  },
  {
    q: "Como acompanho meu pedido?",
    a: [
      "Assim que o pedido é despachado, enviamos o código de rastreio por e-mail.",
      "Se necessário, solicitamos o código novamente pelo nosso e-mail de atendimento informando o número do pedido.",
    ],
  },
  {
    q: "Qual é a garantia dos produtos?",
    a: [
      "Todos os produtos têm 30 dias de garantia contra defeitos de fabricação, contados do recebimento.",
      "Você também tem 7 dias após o recebimento para desistir da compra, pelo direito de arrependimento do CDC.",
    ],
  },
  {
    q: "Os preços já incluem impostos?",
    a: [
      "Sim. O preço final inclui todos os impostos e tributos, inclusive nos produtos de importação direta (Selo Vermelho).",
      "Você não paga nada extra na entrega.",
    ],
  },
  {
    q: "Quais formas de pagamento são aceitas?",
    a: ["Pix (5% OFF), cartão de crédito em até 12x e criptomoedas (5% OFF)."],
  },
  {
    q: "Como falo com a loja?",
    a: [`Pelo e-mail ${STORE.supportEmail}. Atendemos em dias úteis.`],
  },
];

export default function Faq() {
  return (
    <InstitutionalPage
      title="Perguntas frequentes"
      description="Prazos de entrega, Pix e Cripto com 5% OFF, programa Genius, rastreamento e garantia da MeLLi Max Shop."
      intro="Respostas diretas sobre prazos, pagamento, rastreamento e garantia. Não achou sua dúvida? Fale com a gente pelo e-mail de atendimento."
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: FAQ.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: { "@type": "Answer", text: item.a.join(" ") },
          })),
        }}
      />
      <div className="space-y-3">
        {FAQ.map((item) => (
          <details key={item.q} className="group rounded-xl bg-white ring-1 ring-black/5 open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-bold text-azul-marinho [&::-webkit-details-marker]:hidden">
              {item.q}
              <span aria-hidden="true" className="text-azul-vibrante transition-transform duration-200 group-open:rotate-180">
                ▾
              </span>
            </summary>
            <div className="space-y-2 px-5 pb-5 leading-relaxed text-azul-logo">
              {item.a.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </details>
        ))}
      </div>
      <p className="text-sm text-azul-logo">
        Outras dúvidas? Escreva para{" "}
        <a href={`mailto:${STORE.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
          {STORE.supportEmail}
        </a>
        . Veja também{" "}
        <Link to="/envios" className="font-semibold text-azul-vibrante hover:underline">
          envios e prazos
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
