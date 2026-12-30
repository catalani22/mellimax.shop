import { Link } from "react-router-dom";
import JsonLd from "../components/JsonLd";
import InstitutionalPage from "../components/InstitutionalPage";
import { BR_CARRIER, CN_CARRIER, CN_EXTENDED, CN_STANDARD, ORIGIN } from "../lib/origin";
import { COMPANY } from "../lib/company.js";

const FAQ = [
  {
    q: "Quais são os prazos de entrega?",
    a: [
      `Selo Verde (${ORIGIN.BR.days}): o produto já está no nosso estoque no Brasil, sai de São Paulo/SP e é entregue pela ${BR_CARRIER}.`,
      `Selo Vermelho (${CN_STANDARD}; ${CN_EXTENDED} nos itens que exibem esse prazo): importação direta, com envio por ${CN_CARRIER} e todos os tributos já inclusos no preço.`,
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
      "Cada compartilhamento por WhatsApp, Facebook, X, Telegram ou pelo menu do aparelho conta uma vez por rede e por produto. Ele é validado alguns segundos depois do clique, quando você conclui a publicação e volta ao site.",
      "Nível 1 (10% OFF): 1 compra aprovada ou 3 compartilhamentos validados. Nível 2 (15% OFF): 2 compras aprovadas com 3 compartilhamentos validados, ou 1 indicado que comprou. Nível VIP (20% OFF): 5 compras aprovadas com 3 compartilhamentos validados, ou 3 indicados que compraram.",
      "Cada nível vale 12 meses a partir do dia em que foi alcançado, com desconto em todas as compras desse período. Para manter por mais 12 meses: Nível 1, 1 compra ou 1 compartilhamento; Nível 2, 1 compra com 1 compartilhamento, ou 1 indicado que comprou; VIP, 2 compras com 1 compartilhamento, ou 2 indicados que compraram.",
      "O cupom é pessoal, fica vinculado ao seu CPF, não acumula com outros cupons e soma com os 5% do Pix ou Cripto. Quem compra pelo seu link não paga nada a mais: o desconto sai da loja.",
      "Acompanhe seus cupons, metas, cliques e indicações em Minha conta › Cupons Genius.",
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
    a: [`Pelo e-mail ${COMPANY.supportEmail}. Atendemos em dias úteis.`],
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
        <a href={`mailto:${COMPANY.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
          {COMPANY.supportEmail}
        </a>
        . Veja também{" "}
        <Link to="/envios" className="font-semibold text-azul-vibrante hover:underline">
          política de frete e envios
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
