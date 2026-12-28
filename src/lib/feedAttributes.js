const COLORS = [
  ["Multicolor", /multicolor|colorid[ao]s?\b|v[áa]rias cores|colorid[ao]\b/i],
  ["Azul marinho", /\bazul[- ]marinho\b/i],
  ["Verde militar", /\bverde[- ]militar\b/i],
  ["Preto", /\bpret[ao]s?\b|\bblack\b/i],
  ["Branco", /\bbranc[ao]s?\b|\bwhite\b/i],
  ["Cinza", /\bcinz[ao]s?\b|\bgra?y\b/i],
  ["Azul", /\bazul\b|\bblue\b/i],
  ["Vermelho", /\bvermelh[ao]s?\b|\bred\b/i],
  ["Verde", /\bverde\b|\bgreen\b/i],
  ["Rosa", /\brosa\b|\bpink\b/i],
  ["Amarelo", /\bamarel[ao]s?\b|\byellow\b/i],
  ["Roxo", /\brox[ao]s?\b|\bpurple\b/i],
  ["Laranja", /\blaranja\b|\borange\b/i],
  ["Marrom", /\bmarrom\b|\bbrown\b/i],
  ["Bege", /\bbege?\b|\bbeige\b/i],
  ["Dourado", /\bdourad[ao]s?\b|\bgold\b/i],
  ["Prata", /\bprata\b|\bsilver\b/i],
  ["Lilás", /\blil[áa]s\b/i],
  ["Vinho", /\bvinho\b/i],
  ["Coral", /\bcoral\b/i],
  ["Turquesa", /\bturquesa\b/i],
  ["Caqui", /\bcaqui\b|\bc[áa]qui\b/i],
  ["Transparente", /\btransparente\b|\btransl[úu]cid[ao]\b/i],
];
const APPAREL = /Rel[óo]gios|Óculos|Carteiras|Cal[çc]ados|Roupas|Bolsas|Acess[óo]rios de Moda|Acess[óo]rios Esportivos|\bModa\b/i;
const ONE_SIZE = /(?<![\p{L}])(meias?|mei[ãa]o|mei[ãa]s|sacos?|bolsas?|mochilas?|carteiras?|[óo]culos|rel[óo]gios?|bon[ée]s?|chap[ée]us?|cintos?|luvas?|cachec[óo]is?|toucas?|bandanas?)(?![\p{L}])/iu;
const SIZE_SET = /\b(PP|P|M|G|GG|XG|XGG|EG)\s?(?:\/|-)\s?(PP|P|M|G|GG|XG|XGG|EG)(?:\s?(?:\/|-)\s?(PP|P|M|G|GG|XG|XGG|EG))?(?![\p{L}])/u;
const SIZE_RANGE = /\b(3[3-9]|4[0-6])\s?(?:-|–|a)\s?(3[3-9]|4[0-6])\b(?!\s*mmhg)/i;
const SIZE_NAMED = /\btamanho\s+([a-z0-9]{1,6})\b/i;
const CAPACITY = /\b(\d{1,4})\s?(l|ml|litros?)\b(?![a-z])/i;
const KIDS = /infantil|crian[çc]as?|\bkids?\b|beb[êe]s?\b|rec[ée]m[- ]nascido/i;
const COLOR_LINE = /^\s*(?:cor|color)\s*:\s*(.{2,40})$/i;

const sizeOf = (title) => {
  const set = SIZE_SET.exec(title);
  if (set) return set[0].replace(/\s+/g, "");
  const range = SIZE_RANGE.exec(title);
  if (range) return range[0].replace(/\s+/g, "");
  const named = SIZE_NAMED.exec(title);
  if (named) return /^(?:[úu]nico|[úu]nica|unique)$/i.test(named[1]) ? "one size" : named[1].toUpperCase();
  const capacity = CAPACITY.exec(title);
  if (capacity) return `${capacity[1]} ${capacity[2].toUpperCase()}`;
  return ONE_SIZE.test(title) ? "one size" : "";
};

export const isApparelCategory = (category) => APPAREL.test(String(category ?? ""));

export function apparelAttributes({ title, category, facts = [] }) {
  if (!isApparelCategory(category)) return {};
  const text = String(title ?? "");
  const colorLine = facts.map((fact) => COLOR_LINE.exec(String(fact))?.[1]).find(Boolean);
  const colors = COLORS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  const lower = text.toLowerCase();
  const gender = /feminin|mulher|woman|\bf[êe]mea\b/i.test(lower) ? "female" : /masculin|\bhomens?\b|\bman\b/i.test(lower) ? "male" : /unissex|unisex/i.test(lower) ? "unisex" : "unisex";
  const size = sizeOf(text);
  return {
    ...(colors.length ? { color: colors.slice(0, 3).join(", ") } : colorLine ? { color: colorLine.replace(/[.;,]+$/, "").trim() } : {}),
    gender,
    age_group: KIDS.test(lower) ? "kids" : "adult",
    ...(size ? { size } : {}),
  };
}
