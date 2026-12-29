// Regras determinísticas das variações: valor limpo, deduplicação sem diferenciar maiúsculas, rótulo semântico
// (Cor só para cor real) e leitura da quantidade do kit. Compartilhadas entre a importação, a loja e o servidor.
import { packPrice, priceOf } from "./pricing.js";

const norm = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
export const variantValueKey = (value) =>
  norm(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const COLOR = /\b(preto|branc|azul|vermelh|verde|amarel|rosa|rox|laranja|cinza|cinzent|marrom|caf[eé]|dourad|prata|pratead|transparent|transl[uú]cid|bege|creme|marfim|ivory|camuflad|multicolou?r|colorid|aleat[oó]ri|random|sortead|black|white|blue|red|green|yellow|pink|purple|violet|orange|gray|grey|brown|coffee|gold|golden|silver|clear|rose|wine|khaki|navy|beige|cream|colou?r)\b/i;
const SIZE = /^(pp|p|m|g|gg|xg|xgg|eg|eg\.|xl|xs|s|l|xxl|xxxl|\d{1,3}(,\d)?|\d{1,4}\s*(cm|mm)|\d{1,4}\s*[x×]\s*\d{1,4}\s*(cm|mm)?|tamanho\s*\w{1,5})$/i;
const VOLTAGE = /\b(110|115|127|220|240|bivolt|dual\s*volt|auto\s*volt|wide\s*voltage)\s*v(olts?)?\b/i;
const UNIT_WORD = /\b(un|unid\.?|unidades?|pcs?|p[cç][sç]?s?|pe[cç]as?|pares?|pairs?|folhas?|sheets?|rolos?|rolls?|c[aá]psulas?|capsulas?|pilhas?|batter(?:y|ies)|units?|conjuntos?|jogos?)\b/i;
const QTY_PREFIX = /^(\(?\s*(kit|pacote|pack|lote|conjunto|combo)\s*\)?\s*)?\(?\s*(\d{1,4})\s*(?=[a-zà-ú])/i;

const NAME_MAP = {
  tamanho: "Tamanho",
  size: "Tamanho",
  voltagem: "Voltagem",
  voltage: "Voltagem",
  bivolt: "Voltagem",
  quantidade: "Quantidade",
  quantity: "Quantidade",
  qty: "Quantidade",
  "pacote / kit": "Quantidade",
  "pacote kit": "Quantidade",
  pacote: "Quantidade",
  kit: "Quantidade",
  pack: "Quantidade",
  lote: "Quantidade",
  modelo: "Modelo",
  model: "Modelo",
  style: "Modelo",
  estilo: "Modelo",
  "switch modelo": "Modelo",
  bearing: "Opção",
  prescription: "Opção",
  source: "Opção",
  nominal: "Opção",
  customized: "Opção",
  range: "Opção",
  "eua": "Opção",
  "us": "Opção",
  "type": "Tipo",
};

const isColorName = (key) => /^(cor|color|colour)(\s+.*)?$/.test(key) || /^cor (da|do|das|dos)\b/.test(key);
const every = (values, test) => values.length > 0 && values.every((value) => test(norm(value)));

// Cor: só quando todos os valores são cores de verdade; quantidade, tamanho e voltagem ganham o rótulo certo.
export function attributeLabel(name, values = []) {
  const key = variantValueKey(name);
  if (key === "cor" || key === "color" || key === "colour") {
    if (every(values, (value) => QTY_PREFIX.test(value) && UNIT_WORD.test(value))) return "Quantidade";
    if (every(values, (value) => SIZE.test(value))) return "Tamanho";
    if (every(values, (value) => VOLTAGE.test(value))) return "Voltagem";
    if (!values.some((value) => COLOR.test(norm(value))) && every(values, (value) => !QTY_PREFIX.test(value))) return "Opção";
    return "Cor";
  }
  if (isColorName(key)) return norm(name);
  return NAME_MAP[key] ?? norm(name);
}

// Quantidade de unidades de uma opção de kit ("2 unidades" → 2). Zero quando o valor não é uma quantidade.
export function quantityOf(value) {
  const match = QTY_PREFIX.exec(norm(value));
  if (!match) return 0;
  const rest = norm(value).slice(match[0].length - 1);
  return UNIT_WORD.test(rest) || UNIT_WORD.test(norm(value)) ? Number(match[3]) : 0;
}

export const SYNTHETIC_SKU = /^(opt|opc|opcao|opção|op)[-_]?\d+$/i;
export const isSyntheticSku = (sku) => !norm(sku) || SYNTHETIC_SKU.test(norm(sku));

// Entre as grafias do mesmo valor fica a que começa com maiúscula e, entre iguais, a mais frequente.
const canonical = (values) => {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const ranked = (list) => [...new Set(list)].sort((a, b) => counts.get(b) - counts.get(a))[0];
  return ranked(values.filter((value) => /^[A-ZÀ-Ú]/.test(value))) ?? ranked(values) ?? "";
};

// Deduplica valores e opções sem diferenciar maiúsculas/acentos, aplica os rótulos e remove variação que não existe.
export function normalizeVariants(variants, stats) {
  if (!variants || typeof variants !== "object") return null;
  const source = Object.entries(variants.attributes ?? {}).filter(([, values]) => Array.isArray(values) && values.length);
  if (!source.length) return null;
  const attributes = {};
  const names = new Map();
  const shown = new Map();
  const owners = new Map();
  for (const [rawName, values] of source) {
    const buckets = new Map();
    for (const value of values) {
      const clean = norm(value);
      const key = variantValueKey(clean);
      if (key) buckets.set(key, [...(buckets.get(key) ?? []), clean]);
    }
    const unique = [...buckets.values()];
    if (unique.length < new Set(values.map(norm)).size) stats?.deduped?.();
    let name = attributeLabel(rawName, unique.map(canonical));
    if (owners.has(name) && owners.get(name) !== variantValueKey(rawName)) name = norm(rawName);
    owners.set(name, variantValueKey(rawName));
    if (name !== norm(rawName)) stats?.renamed?.();
    names.set(variantValueKey(rawName), name);
    for (const bucket of unique) shown.set(`${name}\u0000${variantValueKey(bucket[0])}`, canonical(bucket));
    attributes[name] = unique.map((bucket) => shown.get(`${name}\u0000${variantValueKey(bucket[0])}`));
  }
  const real = Object.values(attributes).some((values) => values.length > 1);
  const options = [];
  for (const option of variants.options ?? []) {
    const entries = [];
    for (const [rawName, value] of Object.entries(option?.options ?? {})) {
      const key = variantValueKey(value);
      if (!key) continue;
      const name = names.get(variantValueKey(rawName)) ?? norm(rawName);
      entries.push([name, shown.get(`${name}\u0000${key}`) ?? norm(value)]);
    }
    if (!entries.length) continue;
    const signature = JSON.stringify([...entries].sort((a, b) => a[0].localeCompare(b[0])).map(([name, value]) => [name, variantValueKey(value)]));
    const index = options.findIndex((item) => item.signature === signature);
    if (index >= 0) {
      stats?.merged?.();
      if (isSyntheticSku(options[index].option.sku) && !isSyntheticSku(option.sku)) options[index].option = { ...options[index].option, sku: norm(option.sku) };
      continue;
    }
    options.push({ signature, option: { ...option, options: Object.fromEntries(entries) } });
  }
  if (!real) {
    stats?.dropped?.();
    return null;
  }
  return { attributes, options: options.map((item) => item.option) };
}

// Preço de cada opção: custo real por SKU na fonte (regra da tabela pelo custo) ou kit multi-quantidade.
export function priceVariants(variants, { price, origin }, stats) {
  if (!variants?.options?.length) return variants;
  const quantityName = Object.keys(variants.attributes ?? {}).find((name) => name === "Quantidade");
  const costs = variants.options.map((option) => Number(option.cost) || 0);
  const byCost = costs.some((cost) => cost > 0) && new Set(costs.map((cost) => cost.toFixed(2))).size > 1;
  const base = Math.round(Number(price) * 100);
  const options = variants.options.map((option, index) => {
    const { cost, ...rest } = option;
    let value = 0;
    if (byCost && costs[index] > 0) {
      value = priceOf(origin, { unit_cost_brl: costs[index], total_landed_cost_brl: costs[index] });
      if (Math.round(value * 100) !== base) stats?.costPriced?.();
    } else if (!byCost && quantityName && quantityOf(option.options?.[quantityName]) > 1) {
      value = packPrice(price, quantityOf(option.options[quantityName]));
      stats?.packPriced?.();
    }
    return value > 0 && Math.round(value * 100) !== base ? { ...rest, price: value } : rest;
  });
  return { ...variants, options };
}

// Produtos sem seletor em que o comprador escolhe cor ou modelo na hora de comprar.
const TYPICAL_CHOICE = /\b(rel[oó]gio|smartwatch|smartwatches|pulseira|pulseiras|fone|fones|earphone|headset|mochila|mochilas|bolsa|bolsas|necessaire|carteira|carteiras|bon[eé]|camiseta|jaqueta|[oó]culos de sol|garrafa|caneca|mouse ?pad|cinto|chap[eé]u|meias?|t[eê]nis|almofada)\b/i;
const ASSORTED = /\b(sortid[oa]|aleat[oó]ri[oa]|random|variad[oa]|diversas cores|v[aá]rias cores|multic?olou?r|envio aleat[oó]rio|surpresa|mix de|v[aá]rios modelos|diversos modelos|\d+ modelos|\d+ estilos|a escolha)\b/i;
export function needsChoice({ title, description, hasPicker }) {
  if (hasPicker) return false;
  const heading = String(title ?? "");
  const text = `${heading} ${description ?? ""}`;
  const colors = new Set([...text.matchAll(new RegExp(COLOR.source, "gi"))].map((match) => match[0].toLowerCase()));
  return colors.size >= 2 && ASSORTED.test(text) ? true : !COLOR.test(heading) && TYPICAL_CHOICE.test(heading);
}
