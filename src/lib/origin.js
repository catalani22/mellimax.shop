export const ORIGIN = {
  BR: {
    name: "Selo Verde",
    short: "Envio Brasil • 4–8 dias úteis",
    full: "Envio do Brasil • 4 a 8 dias úteis • Frete Grátis",
    days: "4 a 8 dias úteis",
    daysRange: [4, 8],
    from: "estoque no Brasil",
    className: "bg-selo-verde",
  },
  CN: {
    name: "Selo Vermelho",
    short: "Importação Direta • 12–22 dias úteis",
    full: "Importação Direta • 12 a 22 dias úteis • Tributos inclusos • Frete Grátis",
    days: "12 a 22 dias úteis",
    daysRange: [12, 22],
    from: "fornecedor no exterior",
    className: "bg-selo-vermelho",
  },
};

export const originOf = (badge) => ORIGIN[badge] ?? ORIGIN.CN;
