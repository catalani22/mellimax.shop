import { AI_INFO } from "./aiInfo.js";
import { COMPANY, formatWhatsapp, socialLinks } from "./company.js";
import { BR_CARRIER, CN_CARRIER, CN_EXTENDED, CN_STANDARD, ORIGIN } from "./origin.js";
import { organizationJsonLd } from "./structuredData.js";
import { STORE } from "./store.js";

export const LEGAL_UPDATED = Object.freeze({ iso: "2026-12-30", label: "30 de dezembro de 2026" });
export const ANALYTICS_IDS = Object.freeze({ gtm: "GTM-N3MPZJGZ", ga4: "G-G9PB7N7TJ6" });

const owner = `${COMPANY.legalName}, inscrita no CNPJ sob o nº ${COMPANY.cnpj}`;
const email = COMPANY.supportEmail;
const whatsapp = formatWhatsapp(COMPANY.supportWhatsapp);

export const PRIVACIDADE = Object.freeze({
  path: "/privacidade",
  updated: LEGAL_UPDATED.label,
  title: "Política de Privacidade",
  description: "Política de privacidade da MeLLi Max Shop: quais dados coletamos, por que usamos, com quem compartilhamos e como exercer os seus direitos pela LGPD.",
  intro:
    "Esta Política de Privacidade explica como a MeLLi Max Shop coleta, usa, compartilha e protege os dados pessoais de visitantes e clientes, em conformidade com a Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018).",
  sections: [
    {
      heading: "Quem controla os seus dados",
      paragraphs: [
        `A MeLLi Max Shop é uma loja online operada por ${owner}, com endereço fiscal em ${COMPANY.fiscalAddress}.`,
        `Para assuntos de privacidade, inclusive pedidos sobre os seus dados, fale com o encarregado pelo e-mail ${email}.`,
      ],
    },
    {
      heading: "Dados que coletamos",
      list: [
        "Conta: nome, e-mail, senha (guardada apenas em forma criptografada irreversível), CPF, data de nascimento e endereço quando informados, além dos dados recebidos do Google quando você entra com a conta Google.",
        "Pedidos: produtos, valores, CPF, nome e telefone de contato, endereço de entrega, transportadora e código de rastreio.",
        "Pagamentos: forma de pagamento, provedor, identificador e situação da transação. Os dados de cartão são informados diretamente ao provedor de pagamento, na página dele; a loja não recebe nem guarda número, validade ou código de segurança.",
        "Programa Genius: compartilhamentos, cliques, indicações, cupons e compras aprovadas, usados para calcular os seus descontos.",
        "Atendimento: mensagens trocadas por e-mail ou WhatsApp e as informações que você enviar.",
        "Navegação: cookies necessários para manter o login e o armazenamento local do navegador, usado para lembrar o carrinho, o identificador do aparelho e os compartilhamentos do programa Genius. A infraestrutura de hospedagem registra dados técnicos (endereço IP, navegador, data e hora) para entregar o site e manter a segurança. A medição de uso é feita pelo Google Analytics 4, por meio do Google Tag Manager, só com dados de navegação, como descrito em “Cookies e medição”.",
      ],
    },
    {
      heading: "Como usamos os dados",
      list: [
        "Para criar e manter a sua conta e identificar você no login.",
        "Para receber pagamentos, confirmar pedidos, entregar os produtos e enviar o código de rastreio.",
        "Para cumprir obrigações legais, tributárias e contábeis e para defender direitos em disputas.",
        "Para aplicar as regras do programa Genius e dos cupons.",
        "Para enviar comunicações sobre pedidos, pagamentos, entregas e a sua conta, e para responder ao seu atendimento.",
        "Para prevenir fraudes, abusos e uso indevido de cupons e para manter a segurança do site.",
        "Para entender, de forma agregada, como a loja é usada e melhorá-la.",
      ],
      paragraphs: [
        "O tratamento dos dados tem como base a execução do contrato de compra e venda e dos serviços da conta (art. 7º, V, da LGPD), o cumprimento de obrigações legais e regulatórias (art. 7º, II), o exercício regular de direitos em processos (art. 7º, VI), o interesse legítimo (art. 7º, IX) e a proteção contra fraudes (art. 7º, X). Quando a lei exigir consentimento, ele será pedido de forma clara.",
      ],
    },
    {
      heading: "Com quem compartilhamos",
      list: [
        "Provedores de pagamento, apenas com os dados necessários a cada cobrança: Pix (Cora), cartão de crédito (InfinitePay) e criptomoedas (NOWPayments).",
        `Empresas de transporte (${BR_CARRIER} e ${CN_CARRIER}), com nome, endereço e telefone do destinatário para realizar a entrega.`,
        "Provedores de infraestrutura: hospedagem, banco de dados e e-mail transacional (Cloudflare e Resend).",
        "Google: quando você opta por entrar com a conta Google, e também na medição de uso (Google Tag Manager e Google Analytics 4), que recebe apenas os dados de navegação descritos em “Cookies e medição”, sem nome, e-mail, CPF, endereço ou telefone.",
        "Autoridades públicas, quando exigido por lei ou por ordem judicial.",
      ],
      paragraphs: ["Não vendemos, alugamos nem negociamos dados pessoais com terceiros para fins de publicidade."],
    },
    {
      heading: "Por quanto tempo guardamos",
      list: [
        "Dados da conta: enquanto a conta permanecer ativa. Você pode pedir a exclusão pelo nosso e-mail; dados ligados a pedidos podem precisar ser mantidos por lei.",
        "Dados de compras e pagamentos: pelo prazo exigido pela legislação tributária, contábil e civil.",
        "Registros de segurança e prevenção de fraudes: pelo tempo necessário a essas finalidades.",
        "Links de redefinição de senha: expiram automaticamente depois do uso ou ao fim do prazo de validade.",
      ],
    },
    {
      heading: "Os seus direitos",
      list: [
        "Confirmação de que tratamos os seus dados e acesso a eles.",
        "Correção de dados incompletos ou desatualizados.",
        "Anonimização, bloqueio ou eliminação de dados desnecessários, em excesso ou tratados em desconformidade com a lei.",
        "Portabilidade dos dados para outro fornecedor de serviço ou produto, observados os segredos comercial e industrial.",
        "Eliminação dos dados pessoais tratados com o seu consentimento.",
        "Informação sobre os terceiros com quem compartilhamos os dados.",
        "Revogação do consentimento.",
      ],
      paragraphs: [
        `Os pedidos são gratuitos e podem ser feitos pelo e-mail ${email}. Se você não concordar com a nossa resposta, pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).`,
      ],
    },
    {
      heading: "Segurança",
      list: [
        "As senhas são guardadas como hash derivado (PBKDF2), sem possibilidade de leitura.",
        "A sessão de login usa cookies protegidos contra leitura por scripts e contra envio em conexões não seguras.",
        "Os pagamentos são processados por provedores especializados, e os dados de cartão não passam pelos servidores da loja.",
      ],
      paragraphs: ["Ainda assim, nenhum ambiente é totalmente seguro. Use uma senha forte e exclusiva e avise a loja se suspeitar de uso indevido da sua conta."],
    },
    {
      heading: "Cookies e medição",
      paragraphs: [
        "O site usa cookies e armazenamento local necessários para o login, o carrinho e o programa Genius. Eles não dependem de consentimento porque, sem eles, a loja não funciona.",
        `A medição de uso é feita com o Google Tag Manager (conta ${ANALYTICS_IDS.gtm}) e o Google Analytics 4 (propriedade ${ANALYTICS_IDS.ga4}). Essas ferramentas recebem apenas: as páginas e os produtos vistos; os eventos do funil de compra (adicionar ao carrinho, iniciar o pagamento e compra concluída, com o número do pedido e o valor); o navegador, o sistema operacional e o tamanho da tela; a origem do acesso; e a cidade e a região aproximadas, deduzidas do endereço IP, que não é armazenado.`,
        "Nenhum dado pessoal — nome, e-mail, CPF, endereço, telefone ou dado de pagamento — é enviado a essas ferramentas. A loja não usa cookies de publicidade, remarketing nem Google Ads.",
        "A base legal é o interesse legítimo (art. 7º, IX, da LGPD) em entender, de forma agregada, como a loja é usada e melhorá-la. Para não ser medido, use a opção de desativar o Google Analytics oferecida pelo Google ou um bloqueador de scripts: a loja funciona normalmente.",
      ],
    },
    {
      heading: "Menores de idade",
      paragraphs: ["A loja é destinada a pessoas maiores de 18 anos. Menores só podem usar a conta e comprar com autorização e supervisão dos responsáveis."],
    },
    {
      heading: "Transferência para o exterior",
      paragraphs: [
        "Alguns dos provedores citados podem estar localizados fora do Brasil. Nesses casos, os dados continuam protegidos pela LGPD e pelos contratos firmados com esses provedores.",
      ],
    },
    {
      heading: "Alterações nesta Política",
      paragraphs: [
        "Podemos atualizar esta Política. A versão vigente é sempre a publicada nesta página, com a data da última atualização, e mudanças relevantes são comunicadas pelos canais da loja.",
      ],
    },
    {
      heading: "Páginas relacionadas",
      list: ["Termos de Uso e de Compra", "Contato", "Informações sobre a loja"],
      hrefs: ["/termos", "/contato", AI_INFO.path],
    },
  ],
});

export const TERMOS = Object.freeze({
  path: "/termos",
  updated: LEGAL_UPDATED.label,
  title: "Termos de Uso e de Compra",
  description: "Termos de uso e de compra da MeLLi Max Shop: conta, preços e pagamentos, prazos de entrega, trocas, garantia e regras do programa Genius.",
  intro:
    "Estes Termos regem o uso do site e as compras na MeLLi Max Shop. Ao navegar, criar uma conta ou comprar, você concorda com eles. As relações de consumo continuam protegidas pelo Código de Defesa do Consumidor.",
  sections: [
    {
      heading: "A empresa",
      paragraphs: [
        `${owner}, inscrição estadual ${COMPANY.ie}, com endereço fiscal em ${COMPANY.fiscalAddress}, opera a loja online MeLLi Max Shop (${STORE.url}).`,
        `O atendimento é feito pelo e-mail ${email} e pelo WhatsApp ${whatsapp}.`,
      ],
    },
    {
      heading: "Conta",
      list: [
        "O cadastro é gratuito e pede nome, e-mail e senha; a compra pede CPF, telefone e endereço de entrega.",
        "Somente maiores de 18 anos podem criar conta e comprar. Menores precisam da autorização dos responsáveis.",
        "Você é responsável pela veracidade dos seus dados e pela segurança da senha. Avise imediatamente se suspeitar de uso indevido da conta.",
        "É permitida uma conta por pessoa, e os cupons são pessoais e intransferíveis.",
      ],
    },
    {
      heading: "Preços e pagamentos",
      list: [
        "Os preços são em reais e já incluem todos os impostos. O frete é grátis para todo o Brasil.",
        "Pix e criptomoedas têm 5% de desconto sobre o preço do produto. O cartão de crédito segue o preço principal, parcelado em até 12x, conforme as condições exibidas no checkout.",
        "O cupom Genius soma com o desconto do Pix ou da cripto, conforme as regras do programa.",
        "O pedido é confirmado depois da aprovação do pagamento pelo provedor: Cora para Pix, InfinitePay para cartão e NOWPayments para criptomoedas.",
        "Os preços e as condições podem mudar a qualquer momento. Prevalece o valor exibido no fechamento do pedido, e o valor pago não muda depois da confirmação.",
        "Se um produto deixar de estar disponível ou houver erro evidente de preço, a loja cancela o pedido e reembolsa integralmente pelo mesmo meio de pagamento.",
      ],
    },
    {
      heading: "Entrega",
      list: [
        `Selo Verde: produto em estoque no Brasil, com entrega em todo o Brasil de ${ORIGIN.BR.days} pela ${BR_CARRIER}.`,
        `Selo Vermelho: importação direta, com entrega em ${CN_STANDARD} (ou ${CN_EXTENDED} nos itens que exibem esse prazo), por ${CN_CARRIER}, com tributos já inclusos no preço.`,
        "Os prazos contam a partir da confirmação do pagamento e podem variar conforme o CEP de destino.",
        "A entrega é feita no endereço cadastrado no pedido, sem retirada em agência.",
        "O código de rastreio é enviado por e-mail quando o pedido é despachado.",
      ],
    },
    {
      heading: "Trocas, devoluções e garantia",
      list: [
        "Você pode desistir da compra em até 7 dias corridos depois de receber o produto (art. 49 do CDC), com frete de devolução por conta da loja.",
        "Produtos com defeito de fabricação têm 30 dias de garantia, contados do recebimento.",
        "O reembolso é feito pelo mesmo meio de pagamento usado na compra.",
      ],
      paragraphs: ["O passo a passo completo está na página Trocas e Devoluções."],
    },
    {
      heading: "Programa Genius",
      list: [
        "Os descontos de 10%, 15% e 20% seguem as regras publicadas nas perguntas frequentes e em Minha conta.",
        "O cupom é pessoal, vinculado ao CPF e não acumula com outros cupons.",
        "Compartilhamentos, cliques ou indicações fraudulentos e o abuso do programa levam ao cancelamento dos benefícios.",
      ],
    },
    {
      heading: "Uso do site",
      list: [
        "É proibido usar o site para fraude, engano, invasão, coleta de dados de terceiros ou qualquer finalidade ilegal.",
        "Marcas, logotipos e imagens de terceiros pertencem aos seus titulares e servem para identificar os produtos vendidos.",
        "Os textos, as imagens, o layout e a marca MeLLi Max Shop não podem ser copiados para uso comercial sem autorização.",
      ],
    },
    {
      heading: "Indisponibilidade e responsabilidade",
      paragraphs: [
        "A loja pode suspender o site, ou parte dele, para manutenção, por segurança ou por falhas de terceiros, como hospedagem, provedores de pagamento e transportadoras. Em caso de atraso ou problema de entrega, acompanhamos o caso e garantimos o direito a reembolso ou nova entrega. Nada nestes Termos afasta direitos do Código de Defesa do Consumidor.",
      ],
    },
    {
      heading: "Suspensão de contas",
      paragraphs: [
        "Contas envolvidas em fraude, uso indevido de cupons ou descumprimento destes Termos podem ser suspensas ou canceladas, preservados os pedidos já pagos.",
      ],
    },
    {
      heading: "Legislação e foro",
      paragraphs: ["Estes Termos são regidos pela legislação brasileira. Nas relações de consumo, é competente o foro do domicílio do consumidor."],
    },
    {
      heading: "Alterações e contato",
      paragraphs: [
        `Podemos atualizar estes Termos; a versão vigente é a publicada nesta página, com a data da última atualização. Dúvidas podem ser enviadas para ${email}.`,
      ],
    },
    {
      heading: "Páginas relacionadas",
      list: ["Política de Privacidade", "Contato", "Perguntas frequentes", "Trocas e Devoluções"],
      hrefs: [PRIVACIDADE.path, "/contato", "/faq", "/trocas"],
    },
  ],
});

const contactLinks = [
  { label: `E-mail: ${email}`, href: `mailto:${email}` },
  { label: `WhatsApp: ${whatsapp}`, href: `https://wa.me/${COMPANY.supportWhatsapp}` },
  ...socialLinks().map((social) => ({ label: `${social.label}: ${social.handle}`, href: social.url })),
];

export const CONTATO = Object.freeze({
  path: "/contato",
  updated: LEGAL_UPDATED.label,
  title: "Contato",
  description: "Fale com a MeLLi Max Shop: e-mail, WhatsApp e redes sociais oficiais, além dos dados da empresa e das páginas de atendimento.",
  intro:
    "O atendimento da MeLLi Max Shop é feito por e-mail e WhatsApp, em dias úteis. Informe o número do pedido, se houver, para agilizar.",
  sections: [
    { heading: "Canais de atendimento", links: contactLinks },
    {
      heading: "Para agilizar o atendimento",
      list: [
        "Número do pedido, que aparece em Minha conta e nos e-mails de confirmação.",
        "E-mail usado na compra.",
        "SKU do produto, exibido na página do produto e no pedido.",
        "Fotos, quando houver defeito ou avaria.",
      ],
    },
    {
      heading: "Assuntos que resolvemos por aqui",
      list: [
        "Dúvidas sobre produtos, prazos e frete grátis.",
        "Pagamento, confirmação e estorno.",
        "Rastreio, atrasos e problemas de entrega.",
        "Trocas, devoluções e garantia.",
        "Conta, senha, cupons Genius e privacidade.",
      ],
    },
    {
      heading: "Dados da empresa",
      list: [`Razão social: ${COMPANY.legalName}`, `CNPJ: ${COMPANY.cnpj}`, `Inscrição estadual (RJ): ${COMPANY.ie}`, `Endereço fiscal: ${COMPANY.fiscalAddress}`],
    },
    {
      heading: "Páginas de ajuda",
      list: ["Perguntas frequentes", "Política de Frete e Envios", "Trocas e Devoluções", "Política de Privacidade", "Termos de Uso e de Compra"],
      hrefs: ["/faq", "/envios", "/trocas", PRIVACIDADE.path, TERMOS.path],
    },
  ],
});

export const LEGAL_PAGES = Object.freeze([PRIVACIDADE, TERMOS, CONTATO]);
export const SITE_PAGES = Object.freeze([AI_INFO, ...LEGAL_PAGES]);

export const sitePage = (path) => SITE_PAGES.find((page) => page.path === path) ?? null;
export const sitePageUrl = (page) => `${STORE.url}${page.path}`;

export function infoJsonLd(page) {
  const url = sitePageUrl(page);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": page === CONTATO ? "ContactPage" : "WebPage",
        "@id": url,
        url,
        name: page.title,
        description: page.description,
        inLanguage: "pt-BR",
        dateModified: LEGAL_UPDATED.iso,
        isPartOf: { "@id": `${STORE.url}/` },
        about: { "@id": `${STORE.url}/#organization` },
      },
      organizationJsonLd(),
    ],
  };
}
