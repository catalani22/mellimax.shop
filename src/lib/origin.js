export const ORIGIN = {
  BR: {
    name: "Selo Verde",
    short: "Entrega em todo Brasil de 4 a 8 dias úteis",
    full: "Entrega em todo Brasil de 4 a 8 dias úteis • Frete Grátis",
    days: "4 a 8 dias úteis",
    daysRange: [4, 8],
    carrier: "J&T Express",
    from: "estoque no Brasil",
    className: "bg-selo-verde",
  },
  CN: {
    name: "Selo Vermelho",
    short: "Importação • Entrega em 12 a 22 dias úteis",
    full: "Importação • Entrega em 12 a 22 dias úteis • Tributos inclusos • Frete Grátis",
    days: "12 a 22 dias úteis",
    daysRange: [12, 22],
    carrier: "Correios ou transportadora parceira",
    from: "fornecedor no exterior",
    className: "bg-selo-vermelho",
  },
};

export const originOf = (badge) => ORIGIN[badge] ?? ORIGIN.CN;
// Prazos e transportadoras declarados na política de frete e envios, nas perguntas frequentes e nas páginas de IA.
export const BR_CARRIER = ORIGIN.BR.carrier;
export const CN_CARRIER = ORIGIN.CN.carrier;
export const CN_STANDARD = "10 a 16 dias úteis";
export const CN_EXTENDED = "12 a 22 dias úteis";
export const CN_WINDOW = "10 a 22 dias úteis";

export const deliveryRange = (days) => {
  const match = /(\d+)\s*(?:a|-|–)\s*(\d+)\s*dias/i.exec(String(days ?? ""));
  if (!match) return null;
  const range = [Number(match[1]), Number(match[2])];
  return range[0] > 0 && range[1] >= range[0] ? range : null;
};

export function originFor(product) {
  const base = originOf(product?.origin_badge);
  const range = deliveryRange(product?.delivery_days);
  if (!range || (range[0] === base.daysRange[0] && range[1] === base.daysRange[1])) return base;
  const days = `${range[0]} a ${range[1]} dias úteis`;
  return { ...base, days, daysRange: range, short: base.short.replace(base.days, days), full: base.full.replace(base.days, days) };
}
