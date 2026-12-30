// Limpeza dos títulos para o Google Shopping: listas de cores/tamanhos, "cores variadas" e códigos internos
// (AE-123456) saem quando não agregam ao consumidor. Cor única, modelo e medida ficam. O slug não muda.
const COLOR = "(?:preto|branco|azul|vermelh[oa]|verde|amarel[oa]|rosa|rox[oa]|laranja|cinza|marrom|dourad[oa]|prata|bege|creme|transparente|black|white|blue|red|green|yellow|pink|purple|orange|gray|grey|golden|silver|wine|khaki|navy|camuflad[oa]|aleat[oó]ri[oa]|alea|random|colorid[oa]|multic?olou?r)";
const SIZE = "(?:pp|p|m|g|gg|xg|xgg|eg|xl|xxl|xxxl|xs|\\d{1,3}\\s?(?:cm|mm|m)\\b)";
const LIST = `(?:(?:${COLOR}|${SIZE})\\s*(?:,\\s*|/\\s*|\\s+e\\s+|\\s+ou\\s+|\\s)){1,}(?:${COLOR}|${SIZE})(?![a-zà-ú])`;
const PHRASE = "\\s*[-–—(]?\\s*(?:dispon[ií]vel(?:is)?\\s+)?(?:(?:nas?|em|de)\\s+)?cores?\\s*[:\\-]?\\s*";
const ASSORTED = new RegExp(`${PHRASE}(?:variad[oa]s|m[úu]ltipl[oa]s|divers[oa]s|sortid[oa]s|aleat[oó]ri[oa]s)\\s*[)]?`, "gi");
const PHRASE_LIST = new RegExp(`${PHRASE}${LIST}\\s*[)]?`, "gi");
const TRAILING_LIST = new RegExp(`\\s+${LIST}\\s*[)]?\\s*$`, "i");
const LEADING_LIST = new RegExp(`^${LIST}\\s+(?:[-–—]\\s*)?`, "i");
const INTERNAL_CODE = /,?\s*\(?\s*\b(?:AE|CN)[- ]?\d{5,7}\b\s*\)?\s*$/i;
const CODE_AFTER_MODEL = /\b(?:modelo|model|ref|refer[eê]ncia|c[oó]digo)\s*:?\s*$/i;
const TAIL_JUNK = /(\s*[-–—:,;]\s*|\s+(?:e|ou|com|em|de|para|nas|na|dispon[ií]vel(?:is)?)\s*)$/i;

const stripCodes = (title) => {
  let out = title;
  for (let guard = 0; guard < 4; guard++) {
    const match = INTERNAL_CODE.exec(out);
    if (!match || CODE_AFTER_MODEL.test(out.slice(0, match.index))) break;
    out = out.slice(0, match.index).replace(TAIL_JUNK, "");
  }
  return out;
};

const tidy = (value) =>
  value
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(TAIL_JUNK, "")
    .replace(TAIL_JUNK, "")
    .trim();

// Sufixo entre parênteses com rótulo e valor ("(Cor: Preto)", "(Tamanho: 30cm)") que diferencia um título repetido.
const LABELED_SUFFIX = /^(.*?)\s*\(([^()]{3,60})\)$/;
const LABELED = /^[A-ZÀ-Ú][^:]{1,24}:\s*\S/;
const LIST_SEPARATOR = /(?:,\s|\s,|\/|\s+e\s+|\s+ou\s+)/;

export function cleanTitle(title) {
  const original = String(title ?? "").replace(/\s+/g, " ").trim();
  const labeled = original.match(LABELED_SUFFIX);
  const labeledOk = labeled && LABELED.test(labeled[2]);
  const base = labeledOk ? labeled[1].trim() : original;
  // O sufixo só fica quando informa uma escolha única; uma lista de cores dentro dele sai inteira.
  const suffix = labeledOk && !LIST_SEPARATOR.test(labeled[2].split(":")[1]) ? ` (${labeled[2].trim()})` : "";
  let out = base.replace(ASSORTED, " ").replace(PHRASE_LIST, " ");
  for (let guard = 0; guard < 3 && (TRAILING_LIST.test(out) || LEADING_LIST.test(out)); guard++) out = out.replace(TRAILING_LIST, "").replace(LEADING_LIST, "");
  out = tidy(stripCodes(out));
  // Um título que é só uma lista de cores ou tamanhos não tem o que conservar: fica como está.
  if (!out || (out.split(" ").length < 2 && base.split(" ").length > 1)) return original;
  out = out[0].toUpperCase() + out.slice(1);
  if (out === base && suffix) return original;
  return `${out}${suffix}`;
}

// Título depois da limpeza quando havia algo a limpar; vazio quando já estava limpo.
export function titleDebris(title) {
  const original = String(title ?? "").replace(/\s+/g, " ").trim();
  const cleaned = cleanTitle(original);
  return cleaned === original ? "" : cleaned;
}
