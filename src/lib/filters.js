export const ORIGINS = [
  { value: "", label: "Todos" },
  { value: "BR", label: "Selo Verde Brasil", dot: "bg-selo-verde" },
  { value: "CN", label: "Selo Vermelho China", dot: "bg-selo-vermelho" },
];

export const SORTS = [
  { value: "relevancia", label: "Relevância" },
  { value: "menor", label: "Menor Preço" },
  { value: "maior", label: "Maior Preço" },
];

export const PRICE_RANGES = [
  { value: "", label: "Todas as faixas de preço" },
  { value: "ate-100", label: "Até R$ 100" },
  { value: "100-200", label: "R$ 100 a R$ 200" },
  { value: "acima-200", label: "Acima de R$ 200" },
];

const PRICE_TESTS = {
  "ate-100": (price) => price <= 100,
  "100-200": (price) => price > 100 && price <= 200,
  "acima-200": (price) => price > 200,
};

export function inPriceRange(range, price) {
  if (!range) return true;
  return PRICE_TESTS[range]?.(price) ?? true;
}
export const priceLabel = (range) => PRICE_RANGES.find((r) => r.value === range)?.label ?? "";
export const originLabel = (value) => ORIGINS.find((o) => o.value === value)?.label ?? "";
