import { attributeLabel } from "./variantRules.js";
import { titleDebris } from "./titleRules.js";
const GENERIC_BRANDS = new Set(["", "-", "n/a", "na", "none", "null", "other", "outros", "sem marca", "genérica", "generica", "generic", "generics", "oem china", "oem", "sem marca/genérica", "marca própria", "marca generica"]);
const GENERIC_MODELS = new Set(["", "-", "padrão", "padrao", "genérico", "generico", "genérica", "generica", "geral", "n/a", "na", "null", "outros", "sem modelo"]);
const PROMOTION =
  /\bfrete\s+gr[áa]tis(?:\s+para\s+(?:o\s+)?(?:todo\s+(?:o\s+)?)?brasil)?|\b(?:promo[çc][ãa]o|descontos?|ofertas?|baratos?|liquida[çc][ãa]o|gr[áa]tis|cripto)\b|\b\d+\s*%\s*(?:off|de\s+desconto)\b|\bpix\b/gi;
const BROKEN_TRANSLATION = /a-prova-d|proof-d|d['’]agua|d\s*water\s*proof|waterproof|anti\d/i;
const ENGLISH_LOANWORDS = /\b(waterproof|women|men|proof|wireless|earphone)\b|\bhot\b(?!\s*-?\s*swap)|\bnew\s+(?:arrival|style|design|version)\b/i;
const FORBIDDEN_IN_CONTENT = /\b(?:https?:\/\/|www\.|@[a-z0-9.-]+\.[a-z]{2,})|\b(?:r\$|pre[çc]o|promo[çc][ãa]o|desconto|oferta|liquida[çc][ãa]o|barato|custo|margem|lucro|fornecedor|atacado|aliexpress|mercado\s+livre|mercado\s+envios|mercado\s+pago|shopee|amazon)\b/i;
const DELIVERY_PROMISE = /\b\d+\s*a\s*\d+\s*dias\b|\bdias\s+(corridos|[úu]teis)\b|prazo (estimado )?de entrega/i;
const HEALTH_CLAIMS = /\b(?:cura|curar|tratamento|rem[ée]dio|medicamento|emagrec|perder\s+peso|detox|diagn[óo]stic|previne|c[âa]ncer|afrodis[íi]aco|anti\s+idade)\b/i;
const KNOWN_BRANDS = /\b(?:iphone|ipad|samsung|xiaomi|redmi|huawei|motorola|sony|apple|nintendo|playstation|ps[45]|xbox|macbook|lenovo|dell|acer|asus)\b/gi;
export const MAX_TITLE = 150;
export const MIN_TITLE = 15;

const stripAccents = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export const normalizeKey = (value) =>
  stripAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function isValidGtin(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(digits.length)) return false;
  let sum = 0;
  for (let index = digits.length - 1, position = 0; index >= 0; index--, position++) sum += Number(digits[index]) * (position % 2 === 0 ? 1 : 3);
  return sum % 10 === 0;
}

export const isGenericBrand = (brand) => GENERIC_BRANDS.has(String(brand ?? "").trim().toLowerCase());
export const isGenericModel = (model) => GENERIC_MODELS.has(String(model ?? "").trim().toLowerCase());
export const realBrand = (brand) => (isGenericBrand(brand) ? "" : String(brand ?? "").trim());

const TITLE_FIXES = [
  [/\b(?:a|à)\s*-?\s*prova\s*-?\s*d\s*-?\s*water\s*-?\s*proof\s*-?\s*([áa]gua)\b/gi, "à prova d'água"],
  [/\bd\s*-?\s*water\s*-?\s*proof\s*-?\s*([áa]gua)\b/gi, "d'água"],
  [/\bd\s*-?\s*water\s*-?\s*proof\b/gi, "d'água"],
  [/\bprova\s+d\s+([áa]gua)\b/gi, "prova d'$1"],
  [/\bwater\s*-?\s*proof\b/gi, "à prova d'água"],
  [/\bproof\s*-?\s*d\s*['’]?\s*-?\s*([áa]gua)\b/gi, "d'água"],
  [/\ba\s*-\s*prova\s*-\s*d\b/gi, "à prova d"],
  [/\bwomen\b/gi, "Feminino"],
  [/\bmen\b/gi, "Masculino"],
  [/\bwireless\b/gi, "Sem Fio"],
  [/\bearphone\b/gi, "Fone de Ouvido"],
  [/\banti(?=\d)/gi, "anti "],
];

const tidy = (value) => {
  const out = [];
  for (const part of value.replace(/\(\s*\)/g, " ").split(/(\s*[,;|]\s*|\s+-\s+|\s+–\s+|\s+—\s+)/)) {
    const piece = part.trim();
    if (!piece) continue;
    if (/^[-–—]$/.test(piece)) {
      if (out.length && !/^[-–—]$/.test(out.at(-1))) out.push("-");
      continue;
    }
    if (/^[,;|]$/.test(piece)) {
      if (out.length && !/^[-–—]$/.test(out.at(-1))) out.push(piece);
      continue;
    }
    out.push(piece.replace(/\s{2,}/g, " "));
  }
  while (out.length && /^[-–—,.:;|]$/.test(out.at(-1))) out.pop();
  return out
    .join(" ")
    .replace(/ ([,;|]) /g, "$1 ")
    .replace(/ - /g, " - ")
    .trim();
};

export function titleIssues(title) {
  const text = String(title ?? "").trim();
  if (!text) return ["vazio"];
  const issues = [];
  if (text.length > MAX_TITLE) issues.push(">150");
  if (text.length < MIN_TITLE) issues.push("<15");
  if (PROMOTION.test(text)) issues.push("promocional");
  if (BROKEN_TRANSLATION.test(text)) issues.push("traducao_quebrada");
  const counts = new Map();
  for (const word of text.toLowerCase().match(/[a-zà-ú]{4,}/g) ?? []) counts.set(word, (counts.get(word) ?? 0) + 1);
  if ([...counts.values()].some((count) => count >= 3)) issues.push("stuffing");
  if (ENGLISH_LOANWORDS.test(text)) issues.push("pt_en");
  if (text === text.toUpperCase() && /[A-ZÀ-Ú]{3}/.test(text)) issues.push("caixa_alta");
  return issues;
}

export function cutStuffing(title) {
  let text = String(title ?? "").trim();
  for (let guard = 0; guard < 8; guard++) {
    const counts = new Map();
    let cutAt = -1;
    for (const match of text.matchAll(/[A-Za-zÀ-ú]{3,}/g)) {
      const key = match[0].toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (counts.get(key) >= 3) {
        cutAt = match.index;
        break;
      }
    }
    if (cutAt < 0) return text;
    const before = text.slice(0, cutAt);
    const boundaries = [before.lastIndexOf(","), before.lastIndexOf(" - "), before.lastIndexOf(" | "), before.lastIndexOf(";"), before.lastIndexOf(" com "), before.lastIndexOf(" para "), before.lastIndexOf(" e ")];
    const boundary = Math.max(...boundaries);
    let next = (boundary >= Math.min(40, before.length - 1) ? before.slice(0, boundary) : before).replace(/[\s\-–—|,;:]+$/, "");
    next = next.replace(/\s+\S+$/, (word) => (/^\s+(?:de|da|do|das|dos|para|com|e|em|ou|a|o)$/i.test(word) ? "" : word));
    if (next.trim().length < MIN_TITLE) return text;
    text = next.trim();
  }
  return text;
}

const capTitle = (title, max = MAX_TITLE) => {
  const text = title.trim();
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const boundary = Math.max(head.lastIndexOf(","), head.lastIndexOf(" - "), head.lastIndexOf(" | "), head.lastIndexOf(" com "), head.lastIndexOf(" para "), head.lastIndexOf(" e "), head.lastIndexOf(" "));
  return (boundary >= max * 0.6 ? head.slice(0, boundary) : head).replace(/[\s\-–—|,;:]+$/, "").trim();
};

export function normalizeTitle(raw, { brand = "", model = "" } = {}) {
  let text = String(raw ?? "");
  for (const [pattern, replacement] of TITLE_FIXES) text = text.replace(pattern, replacement);
  text = tidy(text.replace(PROMOTION, " "));
  text = cutStuffing(text);
  const known = realBrand(brand);
  if (known && !normalizeKey(text).includes(normalizeKey(known)) && `${known} ${text}`.length <= MAX_TITLE) text = `${known} ${text}`;
  text = capTitle(text);
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : String(raw ?? "").trim();
}

// Sufixo que diferencia um título repetido: modelo real, atributo que o comprador escolhe ou a ordem entre os iguais.
// Nunca o código interno do anúncio do fornecedor.
const GENERIC_ATTRIBUTES = /^(origem|marca|pa[íi]s|departamento|categoria|tipo de anúncio|unidades vendidas|avalia[çc][ãa]o|sku|c[óo]digo|modelo do item|nome do item|id)$/i;
const suffixFor = (product, used, order) => {
  const digits = String(product.model ?? "").replace(/\D/g, "");
  const code = String(product.itemId ?? product.id ?? product.sku ?? "").replace(/\D/g, "");
  const model = isGenericModel(product.model) ? "" : String(product.model).trim();
  // O "modelo" de muitos anúncios é o número interno do item: não diferencia nada para o comprador.
  const internal = /^ae-?\d{4,9}$/i.test(model) || (digits.length >= 5 && code.includes(digits));
  if (model && !used.has(model) && !internal) return model;
  const attributes = Object.entries(product.attributes ?? {})
    .filter(([name, values]) => Array.isArray(values) && values.length && !GENERIC_ATTRIBUTES.test(name.trim()) && !titleDebris(String(values[0])) && !/\s(?:e|ou|,)\s/.test(String(values[0])))
    .map(([name, values]) => `${attributeLabel(name, values)}: ${String(values[0]).trim()}`)
    .find((suffix) => !used.has(suffix));
  if (attributes) return attributes;
  return `Opção ${order}`;
};

export function dedupeTitles(products) {
  const groups = new Map();
  for (const product of products) {
    const key = normalizeKey(product.title);
    if (key) groups.set(key, [...(groups.get(key) ?? []), product]);
  }
  let renamed = 0;
  for (const members of groups.values()) {
    const used = new Set();
    members.slice(1).forEach((product, index) => {
      let suffix = suffixFor(product, used, index + 2);
      for (let attempt = 2; used.has(suffix); attempt++) suffix = `${suffixFor(product, used)} ${attempt}`;
      used.add(suffix);
      const title = `${capTitle(product.title, MAX_TITLE - suffix.length - 3)} (${suffix})`;
      if (normalizeKey(title) !== normalizeKey(product.title)) {
        product.title = title;
        renamed++;
      }
    });
  }
  return renamed;
}

const formatMeasure = (value, decimals = 1) => {
  const number = Number(value);
  if (!(number > 0)) return "";
  return String(Math.round(number * 10 ** decimals) / 10 ** decimals).replace(".", ",");
};

export function fallbackDescription(facts) {
  const intro = [`${String(facts.rawTitle ?? facts.title ?? "").replace(/[.;\s]+$/, "")}.`];
  const items = [];
  const attributes = Object.entries(facts.attributes ?? {}).filter(([, values]) => Array.isArray(values) && values.length);
  for (const [name, values] of attributes) items.push(`${name}: ${values.slice(0, 6).join(", ")}${values.length > 6 ? ` e mais ${values.length - 6} opções` : ""}.`);
  const measures = [
    Number(facts.dimensions?.length_cm) > 0 ? `${formatMeasure(facts.dimensions.length_cm)} cm de comprimento` : "",
    Number(facts.dimensions?.width_cm) > 0 ? `${formatMeasure(facts.dimensions.width_cm)} cm de largura` : "",
    Number(facts.dimensions?.height_cm) > 0 ? `${formatMeasure(facts.dimensions.height_cm)} cm de altura` : "",
  ].filter(Boolean);
  if (measures.length) items.push(`Medidas aproximadas: ${measures.join(" × ")}${Number(facts.dimensions?.weight_kg) > 0 ? `; peso aproximado de ${formatMeasure(facts.dimensions.weight_kg, 2)} kg` : ""}.`);
  const brand = realBrand(facts.brand);
  if (brand) items.push(`Marca: ${brand}${isGenericModel(facts.model) ? "" : `; modelo: ${String(facts.model).trim()}`}.`);
  return {
    intro,
    sections: items.length ? [{ heading: "Opções, medidas e marca", items }] : [],
  };
}

export function detailsText(details) {
  return [...(details?.intro ?? []), ...((details?.sections ?? []).flatMap((section) => [section.heading, ...(section.items ?? [])]).filter(Boolean))].join("\n\n");
}

const contentWords = (text) => new Set((stripAccents(text).toLowerCase().match(/[a-z]{3,}/g) ?? []));
const relatedness = (title, factsText) => {
  const words = [...contentWords(title)];
  const known = contentWords(factsText);
  return words.length ? words.filter((word) => known.has(word)).length / words.length : 0;
};

const numbersIn = (text) =>
  new Set(
    (String(text).match(/\d+(?:[.,]\d+)?/g) ?? []).map((number) => {
      const plain = number.replace(",", ".");
      return String(Number(plain));
    }),
  );

export function factsBag(facts) {
  const text = [
    facts.rawTitle,
    facts.title,
    facts.brand,
    facts.model,
    facts.category,
    facts.sourceDescription,
    ...Object.entries(facts.attributes ?? {}).flatMap(([name, values]) => [name, ...(values ?? [])]),
    facts.dimensions?.length_cm,
    facts.dimensions?.width_cm,
    facts.dimensions?.height_cm,
    facts.dimensions?.weight_kg,
  ]
    .filter(Boolean)
    .join(" \n ");
  const numbers = numbersIn(text);
  for (const allowed of [30, 7, ...(facts.origin === "CN" ? [12, 22] : [4, 8])]) numbers.add(String(allowed));
  return { text, numbers };
}

export function textIssues(text, facts, bag = factsBag(facts)) {
  const value = String(text ?? "");
  const reasons = [];
  if (FORBIDDEN_IN_CONTENT.test(value)) reasons.push("menção proibida (preço, promoção, marketplace ou custo)");
  if (HEALTH_CLAIMS.test(value)) reasons.push("promessa de saúde");
  if (DELIVERY_PROMISE.test(value)) reasons.push("promessa de prazo de entrega");
  for (const number of numbersIn(value)) if (!bag.numbers.has(number)) reasons.push("número fora dos fatos");
  for (const brand of value.match(KNOWN_BRANDS) ?? []) if (!bag.text.toLowerCase().includes(brand.toLowerCase())) reasons.push("marca compatível citada sem estar nos fatos");
  if (!String(facts.model ?? "").trim() && /\bmodelos?\s*[:：]?\s*[A-Z0-9][A-Z0-9-]{2,}/.test(value)) reasons.push("modelo citado sem estar nos fatos");
  if (/(.)\1{39,}/.test(value)) reasons.push("texto repetitivo");
  return reasons;
}

export function validateContent({ title, paragraphs = [], bullets = [] }, facts) {
  const reasons = [];
  const bag = factsBag(facts);
  if (typeof title !== "string" || title.trim().length < MIN_TITLE || title.length > MAX_TITLE) reasons.push("título fora do tamanho");
  else {
    if (titleIssues(title).length) reasons.push(`título com problema: ${titleIssues(title).join(", ")}`);
    if (relatedness(title, bag.text) < 0.6) reasons.push("título sem relação com o produto");
  }
  if (!Array.isArray(paragraphs) || paragraphs.length < 1 || paragraphs.length > 5) reasons.push("quantidade de parágrafos inválida");
  else {
    const total = paragraphs.join(" ").length;
    if (total < 80 || total > 1600) reasons.push("descrição fora do tamanho");
    if (paragraphs.some((paragraph) => typeof paragraph !== "string" || paragraph.length > 600 || /^[\s-•*]/.test(paragraph))) reasons.push("parágrafo inválido");
  }
  if (!Array.isArray(bullets) || bullets.length > 8 || bullets.some((bullet) => typeof bullet !== "string")) reasons.push("bullet inválido");
  const pieces = [title, ...(Array.isArray(paragraphs) ? paragraphs : []), ...(Array.isArray(bullets) ? bullets : [])];
  for (const piece of pieces) if (typeof piece === "string") reasons.push(...textIssues(piece, facts, bag));
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}

export function factsOf(product) {
  return {
    sku: product.sku,
    origin: product.origin_badge,
    rawTitle: product.sourceTitle ?? product.title,
    title: product.title,
    brand: product.brand ?? "",
    model: product.model ?? "",
    category: product.category ?? "",
    sourceDescription: String(product.sourceDescription ?? "").replace(/\s+/g, " ").trim().slice(0, 1200),
    attributes: product.attributes ?? {},
    dimensions: product.dimensions ?? null,
  };
}

export function factsHash(facts) {
  const text = JSON.stringify([facts.rawTitle, facts.brand, facts.model, facts.category, facts.sourceDescription, facts.attributes, facts.dimensions]);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
