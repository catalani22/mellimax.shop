import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { departmentOf } from "../src/lib/departments.js";
import { generate as generateSeo, loadCatalog, loadDetails, loadPosts } from "./generate_seo.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "public", "data");
const PUBLIC_DIR = path.join(ROOT, "public");
const MODEL = "openai/gpt-oss-120b";
const MAX_TOKENS = 1600;
const REASONING_EFFORT = "low";
const ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const REQUEST_TIMEOUT = 120000;
const DEFAULT_COUNT = 2;
const MAX_COUNT = 10;
const MAX_ATTEMPTS = 3;
const DEFAULT_KEYS_FILE = process.env.GROQ_KEYS_FILE ?? "/home/netuno/melimax-backup-ml/chaves/backend.env.20261124-1300";
const STORE = { nome: "MeLLi Max Shop", politicas_estaveis: ["frete grátis para todo o Brasil", "5% OFF no Pix ou Cripto"] };
export const BLOG_CATEGORIES = ["Tecnologia", "Casa e Cozinha", "Beleza e Cuidados", "Esporte e Lazer", "Pets", "Automotivo", "Ferramentas e Utilidades", "Papelaria e Arte", "Moda e Acessórios", "Bebês e Brinquedos", "Presentes", "Iluminação"];
const DEPARTMENT_CATEGORY = { iluminacao: "Iluminação", importados: "Presentes", ferramentas: "Ferramentas e Utilidades", tecnologia: "Tecnologia", beleza: "Beleza e Cuidados", moda: "Moda e Acessórios", esporte: "Esporte e Lazer", pets: "Pets", automotivo: "Automotivo", "bebes-brinquedos": "Bebês e Brinquedos", papelaria: "Papelaria e Arte", "casa-cozinha": "Casa e Cozinha", relogios: "Moda e Acessórios", games: "Tecnologia", "casa-inteligente": "Tecnologia", "cozinha-gourmet": "Casa e Cozinha", viagem: "Esporte e Lazer", "jardim-camping": "Esporte e Lazer" };
const VIDEO = /^https?:\/\/\S+\.mp4$/;
const FACT_NOISE = /rastream|entrega|disponibil|territorio nacional|taxas|cobrancas|marca: gen|ficha tecnica|principais benef|detalhes e caracter|variacao|modelos?:|color:|envia de|destaque de uso|pronta entrega|estoque fisico|garantia|frete|envio|postagem|produto novo|nota fiscal|compra 100|recomend|pode comprar|sem medo|aproximad|conteudo da embalagem|referencia tecnica|^\d+x\s|^o que (nao |não )?(esta|está) incluido|^como funciona|^condicao:|amei o|gostei|recomendo|comprei|comprem|adorei|chegou (rapido|certinho|bem)|veio (certinho|bem)|otimo produto|produto muito bom|custo beneficio|facil conservacao|proporcionar praticidade|facil manuseio|excelente desempenho no uso|especificacoes tecnicas e fotos|uso pratico e direto/i;
const FACT_OPINION = /\b(achei|gostei|amei|adorei|recomendo|comprei|comprem|compro|vendedor|bem embalado|igual ao anunciado|chegou|veio|vai ser|entregou|funcionando|funcionand|segunda vez|muito boa|muito bom|e otima|vale a pena|valeu|serviu|serve bem|recomendad|entrega rapida|qualidade do produto|e 10\b|otimo|excelente|maravilh|perfeit|supreendeu|atendeu|esperado|anunciado|bom e|e bem|cabe no)\b|\b(para|de|do|no|em) brasil\b/i;
const FACT_HEADING = /^(principais )?beneficios|^caracteristicas|^especificacoes|^ficha tecnica|^detalhes|^informacoes|^descricao|conteudo da caixa|^itens inclusos|^o que voce|^sobre o produto/i;
const BANNED =
  /\b(cura|curar|curavel|trata|tratamento|remedio|remedios|medicamento|emagrec|perda de peso|perder peso|detox|diagnostic|previne|prevencao de doenc|cancer|infarto|testosterona|libido|afrodisi|anti idade|antiaging|botox|queima gordura|barriga seca|cicatriz|impenetravel|garantido|garantida|garantidos|sem medo|incrivel|incriveis|excelente custo beneficio|comprovado cientificamente|aprovado pela anvisa|aprovado pelo fda|100% eficaz|livre de risco|sem efeitos colaterais|milagre|sensacional|impressionante|revolucionario)\b/i;
const VOLATILE = /\br\$|\b(parcela|parcelas|estoque limitado|ultimas unidades|por tempo limitado|chegou agora|de graca|gratis hoje|promocao relampago|preco especial|com desconto)\b|\b\d+\s+a\s+\d+\s+dias\b|\bdias uteis\b/i;
const SYSTEM =
  "Você é redator sênior de conteúdo de uma loja virtual brasileira e escreve artigos-guia curtos, objetivos e úteis, em português natural do Brasil. " +
  "Responda SOMENTE com um objeto JSON válido, sem markdown, sem comentários e sem qualquer texto fora do JSON.";
const FORMAT = {
  title: "string com 50 a 70 caracteres",
  subtitle: "string com 90 a 155 caracteres",
  paragraphs: "array com 3 ou 4 strings; cada parágrafo com 2 a 4 frases",
  highlights: "array com 2 a 5 strings; cada destaque com 8 a 90 caracteres",
  tags: "array com 3 a 6 strings; cada tag com 2 a 30 caracteres",
  category: "string com uma das categorias permitidas",
  product_slugs: "array com 1 a 4 strings com slugs reais dos produtos citados",
};
const RULES = [
  "Os fatos listados em fatos são a única fonte sobre este produto específico. Você pode usar conhecimento geral sobre o tipo de produto (para que serve, como usar, como escolher), mas não invente especificações, medidas, materiais, marcas, certificações, potências, compatibilidades ou recursos deste produto que não estejam nos fatos nem no título.",
  "Não cite preços, promoções, estoque, prazos de entrega, avaliações ou números de vendas. As únicas políticas da loja que podem aparecer são as de politicas_estaveis, e apenas no último parágrafo.",
  "Não fale de entrega, rastreamento, embalagem, pagamento ou pós-venda nos três primeiros parágrafos: fale apenas do produto e do uso.",
  "Nenhuma promessa de saúde, de beleza milagrosa, de cura, de emagrecimento ou de resultado garantido. Sem superlativos como o melhor, o único, 100% ou garantido.",
  "title: comece pelo tipo do produto, usando as palavras do título original, e inclua um uso prático ou benefício concreto. Sem clickbait, sem pontos de exclamação, sem o nome da loja.",
  "subtitle: resuma em 1 frase o que o leitor encontra no artigo.",
  "paragraphs: (1) para que o produto serve e quem usa, (2) como os destaques reais ajudam no dia a dia, (3) como escolher ou usar bem, (4, opcional) por que comprar na loja, citando as politicas_estaveis.",
  "highlights: 2 a 5 frases curtas com destaques reais do produto. Parta das frases de base_para_destaques e reescreva cada uma apenas com as palavras delas (pode cortar palavras ou mudar a ordem, nunca acrescentar recursos, materiais, medidas ou funções).",
  "tags: escolha 3 a 6 expressões de tags_sugeridas; só proponha outra tag se ela usar exclusivamente palavras do título do produto.",
  "category: use categoria_sugerida, salvo se outra categoria permitida descrever melhor o produto.",
  "product_slugs: comece pelo slug do produto principal e acrescente apenas slugs de produtos_relacionados que você mencionou de fato no texto.",
  "Escreva com acentuação correta, sem emojis, sem caracteres decorativos e sem markdown.",
  "Exemplo do que é um destaque com base: para o título fictício Abajur de Mesa LED com 3 Níveis de Brilho e o fato Alimentação: USB, são destaques válidos: Abajur de mesa com LED, Três níveis de brilho ajustáveis, Alimentação por USB. Não são válidos: Lâmpada incandescente, Bateria de longa duração, Controle por voz.",
];

const stripAccents = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const saoPauloDate = (now) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export function cleanText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, "")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‘’‛′]/g, "'")
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/…/g, "...")
    .replace(/[•‣◦·]/g, "-")
    .replace(/[\u00A0\u202F]/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\p{Extended_Pictographic}|\p{So}|\p{Sk}|\p{Cn}|\p{Cs}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const slugify = (text) =>
  stripAccents(String(text ?? ""))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");

export function uniqueSlug(base, taken) {
  const root = slugify(base) || "artigo";
  let slug = root;
  for (let i = 2; taken.has(slug); i++) slug = `${root.replace(/-\d+$/, "")}-${i}`;
  return slug;
}

export function loadKeys({ env = process.env, file = DEFAULT_KEYS_FILE } = {}) {
  const keys = [];
  const add = (value) => {
    const key = String(value ?? "").trim().replace(/^["']|["']$/g, "");
    if (key && !keys.includes(key)) keys.push(key);
  };
  const order = (name) => Number(name.split("_").pop()) || 1;
  for (const name of Object.keys(env).filter((name) => /^GROQ_API_KEY(_\d+)?$/.test(name)).sort((a, b) => order(a) - order(b))) add(env[name]);
  if (!keys.length && file && fs.existsSync(file)) {
    const found = [];
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const match = line.match(/^\s*(?:export\s+)?(GROQ_API_KEY(?:_\d+)?)\s*=\s*(.*?)\s*$/);
      if (match) found.push({ name: match[1], value: match[2] });
    }
    for (const entry of found.sort((a, b) => order(a.name) - order(b.name))) add(entry.value);
  }
  return keys;
}

export function parseArgs(argv) {
  const options = { dryRun: false, count: DEFAULT_COUNT };
  for (const arg of argv) {
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg.startsWith("--count=")) options.count = Number(arg.slice("--count=".length));
    else throw new Error(`opção desconhecida: ${arg}`);
  }
  if (!Number.isInteger(options.count) || options.count < 1 || options.count > MAX_COUNT) throw new Error(`--count deve ser um número inteiro de 1 a ${MAX_COUNT}.`);
  return options;
}

export const MIN_FACTS = 0;
export const RICH_FACTS = 3;
const NUMBER_WORDS = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12 };
const numbersIn = (text) => {
  const plain = stripAccents(text).toLowerCase().replace(/(\d)[\s.](\d{3})\b/g, "$1$2");
  const found = new Set((plain.match(/\d+(?:[.,]\d+)?/g) ?? []).map((number) => number.replace(",", ".")));
  for (const [word, digit] of Object.entries(NUMBER_WORDS)) if (new RegExp(`\\b${word}\\b`).test(plain)) found.add(String(digit));
  return found;
};

export const MAX_TRIES_FACTOR = 3;

export function pickCandidates(catalog, posts, count, details, limit = count * MAX_TRIES_FACTOR) {
  const published = new Set(posts.flatMap((post) => post.products ?? []));
  const facts = new Map(catalog.map((product) => [product.slug, factsOf(product, details).length]));
  const rank = (product) => {
    const total = facts.get(product.slug);
    return (product.video_url ? 6 : 0) + (product.origin_badge === "BR" ? 1 : 0) + (total >= RICH_FACTS ? 4 : total >= 2 ? 2 : total >= 1 ? 1 : 0) + Math.min(total, 12) / 100;
  };
  const pool = catalog
    .filter((product) => product.active === 1 && product.merchant_eligible === 1 && product.images.length && !published.has(product.slug) && facts.get(product.slug) >= MIN_FACTS)
    .sort((a, b) => rank(b) - rank(a) || b.price_brl - a.price_brl || a.id - b.id);
  const chosen = [];
  const departments = new Set();
  for (const product of pool) {
    const department = departmentOf(product.category).id;
    if (departments.has(department)) continue;
    departments.add(department);
    chosen.push(product);
    if (chosen.length === limit) break;
  }
  return chosen;
}

export function relatedProducts(product, catalog, limit = 3) {
  const near = (a, b) => Math.abs(a.price_brl - product.price_brl) - Math.abs(b.price_brl - product.price_brl) || a.id - b.id;
  const valid = (item) => item.slug !== product.slug && item.images.length && item.active === 1 && item.merchant_eligible === 1;
  const sameCategory = catalog.filter((item) => valid(item) && item.category === product.category).sort(near);
  const sameDepartment = catalog
    .filter((item) => valid(item) && departmentOf(item.category).id === departmentOf(product.category).id && item.category !== product.category)
    .sort(near);
  return [...sameCategory, ...sameDepartment].slice(0, limit);
}

export function factsOf(product, details) {
  const entry = details[product.slug] ?? {};
  const lines = [...(entry.intro ?? []), ...((entry.sections ?? []).flatMap((section) => (section.heading ? [section.heading] : []).concat(section.items ?? [])))];
  const facts = [];
  const titleWords = stripAccents(product.title).toLowerCase().match(/[a-z0-9]+/g) ?? [];
  for (const line of lines) {
    const text = cleanText(line).replace(/[.;\s]+$/, "");
    if (text.length < 6 || text.length > 180 || /R\$|mercado ?livre|aliexpress|shopee|amazon/i.test(text)) continue;
    if (FACT_NOISE.test(stripAccents(text))) continue;
    if (text.length < 40 && FACT_HEADING.test(stripAccents(text))) continue;
    if (stripAccents(text).toLowerCase() === stripAccents(product.title).toLowerCase()) continue;
    if (!/^[A-Z0-9]/.test(text)) continue;
    if (FACT_OPINION.test(stripAccents(text))) continue;
    const words = stripAccents(text).toLowerCase().match(/[a-z0-9]+/g) ?? [];
    if (words.length >= 4 && words.every((word) => titleWords.includes(word))) continue;
    if (!facts.includes(text)) facts.push(text);
    if (facts.length === 14) break;
  }
  return facts;
}

export const suggestedCategory = (product) => DEPARTMENT_CATEGORY[departmentOf(product.category).id] ?? "Presentes";

export function buildMessages({ product, related, details, feedback = [], catalog = [] }) {
  const user = {
    tarefa: "Escreva 1 artigo-guia de blog sobre o produto principal, citando produtos relacionados apenas quando fizer sentido para o leitor.",
    formato: FORMAT,
    regras: RULES,
    loja: STORE,
    categoria_sugerida: suggestedCategory(product),
    base_para_destaques: [product.title, ...factsOf(product, details)].slice(0, 7),
    tags_sugeridas: suggestTags(product, catalog),
    categorias_permitidas: BLOG_CATEGORIES,
    produto_principal: {
      slug: product.slug,
      titulo: product.title,
      categoria_loja: product.category,
      origem: product.origin_badge === "BR" ? "enviado do estoque no Brasil" : "importação direta",
      tem_video: Boolean(product.video_url),
      fatos: factsOf(product, details),
    },
    produtos_relacionados: related.map((item) => ({ slug: item.slug, titulo: item.title, fatos: factsOf(item, details).slice(0, 4) })),
  };
  const messages = [
    { role: "system", content: SYSTEM },
    { role: "user", content: JSON.stringify(user) },
  ];
  if (feedback.length) messages.push({ role: "user", content: `Sua resposta anterior foi recusada pelos motivos abaixo. Corrija e responda de novo, apenas com o JSON do artigo.\n- ${feedback.join("\n- ")}` });
  return messages;
}

export async function callGroq(key, messages, { fetcher = fetch, endpoint = ENDPOINT, model = MODEL, maxTokens = MAX_TOKENS, reasoningEffort = REASONING_EFFORT, timeout = REQUEST_TIMEOUT } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, reasoning_effort: reasoningEffort, response_format: { type: "json_object" } }),
      signal: controller.signal,
    });
    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {}
    if (!response.ok) {
      const error = new Error(`HTTP ${response.status} no Groq${response.status === 429 ? " (limite de uso da chave)" : ""}`);
      error.status = response.status;
      error.retryable = response.status === 429 || response.status >= 500;
      throw error;
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      const error = new Error("resposta do Groq sem conteúdo");
      error.retryable = true;
      throw error;
    }
    return { content, finishReason: data.choices[0].finish_reason ?? "", usage: data.usage ?? null };
  } catch (error) {
    if (error.status) throw error;
    const wrapped = new Error(`falha ao chamar o Groq (${error.name === "AbortError" ? "tempo esgotado" : "erro de rede"})`);
    wrapped.retryable = true;
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }
}

export async function chatWithRotation(keys, messages, context, { call = callGroq, fetcher } = {}) {
  const failures = [];
  const start = context.cursor ?? 0;
  for (let attempt = 0; attempt < keys.length; attempt++) {
    const index = (start + attempt) % keys.length;
    context.cursor = (index + 1) % keys.length;
    try {
      return await call(keys[index], messages, { fetcher });
    } catch (error) {
      failures.push(`chave ${index + 1}: ${error.message}`);
      if (!error.retryable) continue;
    }
  }
  throw new Error(`todas as ${keys.length} chaves falharam (${failures.join("; ")})`);
}

export function parseArticle(raw) {
  const text = String(raw ?? "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return { article: null, problem: "a resposta não contém um objeto JSON" };
  try {
    const article = JSON.parse(text.slice(start, end + 1));
    if (!article || typeof article !== "object" || Array.isArray(article)) return { article: null, problem: "a resposta não é um objeto JSON" };
    return { article, problem: "" };
  } catch {
    return { article: null, problem: "JSON inválido ou cortado" };
  }
}

const SHORT_WORDS = new Set("para com sem uma um dos das seu sua mais pelo pela ate aos nos nas nao sim ja que ele ela eles elas este esta isso esse essa outro outra outros outras quando onde porque tambem assim como todo todos cada".split(" "));
const stems = (text) =>
  new Set(
    (stripAccents(text).toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((word) => word.length >= 5 || !SHORT_WORDS.has(word)).map((word) => (word.length >= 5 ? word.slice(0, 4) : word)),
  );

export const matchesSearch = (query, products) => {
  const tokens = stripAccents(query).toLowerCase().trim().split(/\s+/).filter(Boolean);
  return tokens.length > 0 && products.some((item) => item.active === 1 && tokens.every((token) => stripAccents(item.title).toLowerCase().includes(token)));
};

const TAG_STOP = new Set("de para com sem em um uma dois duas tres quatro e a o os as do da dos das ao no na nos nas por que ao".split(" "));
export function suggestTags(product, catalog, limit = 8) {
  const tokens = cleanText(product.title).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((word) => word && !/^\d+$/.test(word));
  const isStop = (word) => word.length < 3 || TAG_STOP.has(word);
  const grams = [];
  const push = (size) => {
    for (let i = 0; i + size <= tokens.length; i++) {
      const gram = tokens.slice(i, i + size);
      if (isStop(gram[0]) || isStop(gram[gram.length - 1])) continue;
      if (gram.filter(isStop).length >= 2) continue;
      const tag = gram.join(" ");
      if (!grams.includes(tag) && matchesSearch(tag, catalog)) grams.push(tag);
    }
  };
  [3, 4, 2].forEach(push);
  return grams.slice(0, limit);
}

export function validateArticle(article, { product, allowedSlugs, facts, products }) {
  const problems = [];
  const fail = (message) => problems.push(message);
  const text = (value, label, min, max) => {
    if (typeof value !== "string") {
      fail(`${label} ausente ou com tipo errado`);
      return "";
    }
    const cleaned = cleanText(value);
    if (cleaned.length < min || cleaned.length > max) fail(`${label} fora do tamanho (${cleaned.length} caracteres; esperado de ${min} a ${max})`);
    return cleaned;
  };
  const list = (value, label, min, max) => {
    if (!Array.isArray(value)) {
      fail(`${label} ausente ou com tipo errado`);
      return [];
    }
    if (value.length < min || value.length > max) fail(`${label} com ${value.length} itens; esperado de ${min} a ${max}`);
    return value;
  };

  const title = text(article.title, "title", 30, 80);
  const subtitle = text(article.subtitle, "subtitle", 40, 160);
  const paragraphs = list(article.paragraphs, "paragraphs", 3, 4).map((paragraph, index) => text(paragraph, `paragraphs[${index}]`, 40, 700));
  const highlights = list(article.highlights, "highlights", 2, 5).map((item, index) => text(item, `highlights[${index}]`, 8, 120));
  const tags = list(article.tags, "tags", 3, 6).map((tag, index) => text(tag, `tags[${index}]`, 2, 30));
  const category = typeof article.category === "string" ? cleanText(article.category) : "";
  const slugs = Array.isArray(article.product_slugs) ? article.product_slugs : [];

  if (category && !BLOG_CATEGORIES.includes(category)) fail(`category fora da lista permitida: ${category}`);
  if (new Set(tags.map((tag) => tag.toLowerCase())).size !== tags.length) fail("tags repetidas");
  if (category && tags.some((tag) => tag.toLowerCase() === category.toLowerCase())) fail("tag igual ao nome da categoria");
  const searchTags = tags.filter((tag) => !products || matchesSearch(tag, products));
  if (products && searchTags.length < 3) fail("tags sem resultado na busca da loja; use as tags_sugeridas ou apenas palavras do título do produto");
  if (new Set(paragraphs).size !== paragraphs.length) fail("parágrafos repetidos");
  if (slugs.length && (slugs[0] !== product.slug || slugs.length > 4 || slugs.some((slug) => !allowedSlugs.includes(slug)) || new Set(slugs).size !== slugs.length))
    fail("product_slugs deve começar pelo produto principal e conter apenas slugs permitidos, sem repetição");

  const corpus = stems([product.title, ...facts].join(" "));
  const knownNumbers = numbersIn([product.title, ...facts, STORE.politicas_estaveis.join(" ")].join(" "));
  const grounded = highlights.filter((highlight) => {
    const words = [...stems(highlight)];
    return words.length && words.filter((word) => corpus.has(word)).length / words.length >= 0.7;
  });
  if (highlights.length && grounded.length < 2) fail("destaques sem base no título e nos fatos; use apenas palavras do título e dos fatos em cada destaque");
  for (const fact of facts) {
    const denied = fact.match(/^(.+?):\s*(?:no|nao|não)\.?$/i);
    if (!denied) continue;
    const subject = [...stems(denied[1])];
    for (const [index, paragraph] of [...paragraphs, ...highlights].entries()) {
      const plain = stripAccents(paragraph);
      if (subject.some((word) => stems(paragraph).has(word)) && /\b(incluid[ao]s?|acompanha|vem com)\b/i.test(plain) && !/\b(sem|nao|necessidade|excluid[ao]s?)\b/i.test(plain))
        fail(`frase contraria o fato "${fact}": "${paragraph.slice(0, 70)}" (item ${index})`);
    }
  }
  for (const paragraph of [...paragraphs, ...highlights]) {
    const unknown = [...numbersIn(paragraph)].filter((number) => !knownNumbers.has(number));
    if (unknown.length) fail(`número sem base nos fatos (${unknown.join(", ")}) em: "${paragraph.slice(0, 70)}"`);
  }
  for (const [label, value] of [["title", title], ["subtitle", subtitle], ...paragraphs.map((p, i) => [`paragraphs[${i}]`, p]), ...highlights.map((h, i) => [`highlights[${i}]`, h]), ...tags.map((t, i) => [`tags[${i}]`, t])]) {
    const plain = stripAccents(value).toLowerCase();
    const banned = BANNED.exec(plain);
    const volatile = VOLATILE.exec(plain);
    if (banned) fail(`${label} com promessa ou termo proibido: "${banned[0]}"`);
    if (volatile) fail(`${label} com preço, prazo ou promoção: "${volatile[0]}"`);
  }
  if (/\s{2,}|[^\S ]/.test([title, subtitle, ...paragraphs].join(""))) fail("espaços duplicados ou invisíveis");

  return { problems, value: { title, subtitle, paragraphs, highlights: grounded, tags: searchTags, category, product_slugs: slugs } };
}

export function toPost(value, product, { date, slug }) {
  return {
    slug,
    title: value.title,
    subtitle: value.subtitle,
    date,
    category: value.category,
    image: product.images[0],
    ...(VIDEO.test(product.video_url ?? "") && { video: product.video_url }),
    products: value.product_slugs,
    body: value.paragraphs,
    highlights: value.highlights,
    tags: value.tags,
  };
}

export async function run({ count = DEFAULT_COUNT, dryRun = false, dataDir = DATA_DIR, publicDir = PUBLIC_DIR, keys, call, fetcher, log = console.log, now = new Date() } = {}) {
  if (!keys?.length) throw new Error("nenhuma chave do Groq encontrada: defina GROQ_API_KEY (e GROQ_API_KEY_2..10) no ambiente ou informe GROQ_KEYS_FILE.");
  const catalog = loadCatalog(dataDir);
  const posts = loadPosts(dataDir);
  const details = loadDetails(path.join(dataDir, "details"));
  const date = saoPauloDate(now);
  const candidates = pickCandidates(catalog, posts, count, details);
  const taken = new Set(posts.map((post) => post.slug));
  const context = { cursor: 0 };
  const generated = [];
  const skipped = [];
  const usage = { requests: 0, promptTokens: 0, completionTokens: 0 };

  for (const product of candidates) {
    if (generated.length >= count) break;
    const related = relatedProducts(product, catalog);
    const facts = factsOf(product, details);
    const feedback = [];
    let value = null;
    let attempts = 0;
    for (; attempts < MAX_ATTEMPTS && !value; attempts++) {
      let result;
      try {
        result = await chatWithRotation(keys, buildMessages({ product, related, details, feedback, catalog }), context, { call, fetcher });
      } catch (error) {
        feedback.push(error.message);
        break;
      }
      usage.requests++;
      usage.promptTokens += result.usage?.prompt_tokens ?? 0;
      usage.completionTokens += result.usage?.completion_tokens ?? 0;
      if (result.finishReason === "length") {
        feedback.push("a resposta foi cortada antes do fim do JSON; escreva um artigo mais curto");
        continue;
      }
      const parsed = parseArticle(result.content);
      if (!parsed.article) {
        feedback.push(parsed.problem);
        continue;
      }
      const validation = validateArticle(parsed.article, { product, allowedSlugs: [product.slug, ...related.map((item) => item.slug)], facts, products: catalog });
      feedback.push(...validation.problems.slice(0, 4));
      if (!validation.problems.length) value = validation.value;
    }
    if (value) {
      const slug = uniqueSlug(value.title, taken);
      taken.add(slug);
      generated.push({ post: toPost(value, product, { date, slug }), product, attempts });
    } else {
      skipped.push({ product, reason: feedback.at(-1) ?? "sem resposta", reasons: [...new Set(feedback)].slice(-5) });
    }
  }

  if (!dryRun && generated.length) {
    const file = path.join(dataDir, "posts.json");
    fs.writeFileSync(file, `${JSON.stringify([...posts, ...generated.map((entry) => entry.post)], null, 2)}\n`);
    generateSeo({ dataDir, publicDir, log });
  }
  return { generated, skipped, dryRun, date, keys: keys.length, usage };
}

async function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    const summary = await run({ ...options, keys: loadKeys() });
    console.log(
      `blog diario${summary.dryRun ? " (dry-run, nada foi gravado)" : ""}: ${summary.generated.length} post(s) gerado(s) em ${summary.date}, ${summary.skipped.length} pulado(s) | chaves do Groq: ${summary.keys} | requisicoes: ${summary.usage.requests}, tokens: ${summary.usage.promptTokens} de entrada + ${summary.usage.completionTokens} de saida`,
    );
    for (const { post, product, attempts } of summary.generated) console.log(`  + ${post.slug} | ${post.title} | ${post.category} | produtos: ${post.products.length} | tentativas: ${attempts} | produto: ${product.title.slice(0, 60)}`);
    for (const { product, reason } of summary.skipped) console.log(`  - pulado ${product.slug}: ${reason.slice(0, 200)}`);
    if (summary.skipped.length) process.exitCode = 2;
  } catch (error) {
    console.error(`ERRO: ${error.message}`);
    process.exitCode = 1;
  }
}


if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
