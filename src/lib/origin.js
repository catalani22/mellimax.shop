export const ORIGIN = {
  BR: {
    name: "Selo Verde",
    short: "Entrega em todo Brasil de 4 a 8 dias úteis",
    full: "Entrega em todo Brasil de 4 a 8 dias úteis • Frete Grátis",
    days: "4 a 8 dias úteis",
    daysRange: [4, 8],
    from: "estoque no Brasil",
    className: "bg-selo-verde",
  },
  CN: {
    name: "Selo Vermelho",
    short: "Importação • Entrega em 12 a 22 dias úteis",
    full: "Importação • Entrega em 12 a 22 dias úteis • Tributos inclusos • Frete Grátis",
    days: "12 a 22 dias úteis",
    daysRange: [12, 22],
    from: "fornecedor no exterior",
    className: "bg-selo-vermelho",
  },
};

export const originOf = (badge) => ORIGIN[badge] ?? ORIGIN.CN;
