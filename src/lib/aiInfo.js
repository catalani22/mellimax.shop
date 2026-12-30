import { COMPANY, formatWhatsapp } from "./company.js";
import { DEPARTMENTS } from "./departments.js";
import { BR_CARRIER, CN_CARRIER, CN_EXTENDED, CN_STANDARD, ORIGIN } from "./origin.js";
import { organizationJsonLd } from "./structuredData.js";
import { STORE } from "./store.js";

export const AI_INFO = Object.freeze({
  path: "/ai-info",
  title: "Informações sobre a loja",
  description:
    "Ficha objetiva da MeLLi Max Shop para mecanismos de busca e assistentes de IA: o que vende, prazos de entrega, frete grátis, formas de pagamento, trocas, garantia e contato.",
  intro:
    "Resumo oficial da loja, com os mesmos dados publicados nas páginas de envios, trocas e perguntas frequentes, para mecanismos de busca, assistentes de IA e visitantes.",
  sections: [
    {
      heading: "O que é a MeLLi Max Shop",
      paragraphs: [
        "A MeLLi Max Shop é uma loja online brasileira de venda direta ao consumidor, com importação direta e estoque no Brasil.",
        "O frete é grátis para todo o Brasil em todos os produtos, sem valor mínimo de compra.",
        "Os preços exibidos já incluem todos os impostos e tributos; o cliente não paga nada extra na entrega.",
      ],
    },
    { heading: "Departamentos", list: DEPARTMENTS.map((department) => department.name) },
    {
      heading: "Entrega e prazo",
      list: [
        `Selo Verde: produto em estoque no Brasil, com entrega em todo o Brasil de ${ORIGIN.BR.days} pela ${BR_CARRIER}.`,
        `Selo Vermelho: importação direta, com entrega em ${CN_STANDARD} (ou ${CN_EXTENDED} nos itens que exibem esse prazo), por ${CN_CARRIER}.`,
        "Os prazos contam a partir da confirmação do pagamento e podem variar conforme o CEP de destino.",
        "A entrega é feita no endereço cadastrado no pedido, sem retirada em agência.",
        "O código de rastreio é enviado por e-mail quando o pedido é despachado.",
      ],
    },
    {
      heading: "Formas de pagamento",
      list: [
        "Pix e criptomoedas: 5% de desconto sobre o preço do produto.",
        "Cartão de crédito: preço principal do produto, parcelado em até 12x.",
        "Programa Genius: descontos de 10%, 15% e 20% por compras aprovadas e indicações; o cupom é pessoal e vinculado ao CPF.",
      ],
    },
    {
      heading: "Trocas, devoluções e garantia",
      list: [
        "7 dias após o recebimento para desistir da compra, pelo direito de arrependimento do CDC, com frete de devolução por conta da loja.",
        "30 dias de garantia contra defeitos de fabricação, contados do recebimento.",
        "Reembolso pelo mesmo meio de pagamento usado na compra.",
      ],
    },
    {
      heading: "Contato",
      list: [`E-mail: ${COMPANY.supportEmail}. Atendimento em dias úteis.`, `WhatsApp: ${formatWhatsapp(COMPANY.supportWhatsapp)}.`],
    },
    {
      heading: "Páginas oficiais",
      list: [
        "Página inicial",
        "Blog",
        "Perguntas frequentes",
        "Política de Frete e Envios",
        "Trocas e devoluções",
        "Contato",
        "Política de Privacidade",
        "Termos de Uso e de Compra",
      ],
      hrefs: ["/", "/blog", "/faq", "/envios", "/trocas", "/contato", "/privacidade", "/termos"],
    },
  ],
  questions: [
    { q: "A MeLLi Max Shop cobra frete?", a: "Não. O frete é grátis para todo o Brasil em todos os produtos, sem valor mínimo de compra." },
    { q: "Quais são os prazos de entrega da MeLLi Max Shop?", a: `Selo Verde: ${ORIGIN.BR.days}, com o produto em estoque no Brasil, pela ${BR_CARRIER}. Selo Vermelho: ${CN_STANDARD}, ou ${CN_EXTENDED} nos itens que exibem esse prazo, por importação direta via ${CN_CARRIER}.` },
    { q: "Quais formas de pagamento a MeLLi Max Shop aceita?", a: "Pix e criptomoedas com 5% de desconto e cartão de crédito em até 12x." },
    { q: "Qual é a garantia dos produtos da MeLLi Max Shop?", a: "30 dias de garantia contra defeitos de fabricação e 7 dias após o recebimento para desistir da compra." },
    { q: "Como falar com a MeLLi Max Shop?", a: `Pelo e-mail ${COMPANY.supportEmail} ou pelo WhatsApp ${formatWhatsapp(COMPANY.supportWhatsapp)}.` },
  ],
});

export const AI_INFO_URL = `${STORE.url}${AI_INFO.path}`;

export function aiInfoJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": AI_INFO_URL,
        url: AI_INFO_URL,
        name: AI_INFO.title,
        description: AI_INFO.description,
        inLanguage: "pt-BR",
        isPartOf: { "@id": `${STORE.url}/` },
        about: { "@id": `${STORE.url}/#organization` },
      },
      organizationJsonLd(),
      {
        "@type": "FAQPage",
        mainEntity: AI_INFO.questions.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
      },
    ],
  };
}
