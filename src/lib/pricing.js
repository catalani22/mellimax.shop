// Tabela de precificação progressiva da loja. A faixa vem do custo total (produto + frete + imposto):
// até R$ 250, de R$ 250 a R$ 350 e acima de R$ 350. O preço de tabela sempre termina em ,90 e nunca fica
// abaixo do piso. Custo, margem e multiplicadores nunca saem da loja: daqui só o preço final é público.
export const PRICE_RULES = Object.freeze({
  FLOOR: 79.9,
  TAIL: 0.9,
  BANDS: Object.freeze([
    Object.freeze({ upTo: 250, BR: 2.8, CN: 3 }),
    Object.freeze({ upTo: 350, BR: 2, CN: 2 }),
    Object.freeze({ upTo: Infinity, BR: 1.8, CN: 1.8 }),
  ]),
});

const LAST_BAND = PRICE_RULES.BANDS[PRICE_RULES.BANDS.length - 1];
const positive = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number * 100 + 1e-9) / 100 : 0;
};
const round2 = (value) => Math.round(value * 100 + 1e-9) / 100;

export const bandOf = (totalCost) => PRICE_RULES.BANDS.find((band) => positive(totalCost) <= band.upTo) ?? LAST_BAND;
export const multiplierFor = (origin, totalCost) => bandOf(totalCost)[origin === "BR" ? "BR" : "CN"];

export const splitCosts = (costs) => {
  const source = costs && typeof costs === "object" ? costs : { total_landed_cost_brl: costs };
  const unit = positive(source.unit_cost_brl ?? source.total_landed_cost_brl);
  const shipping = positive(source.shipping_cost_brl);
  const tax = positive(source.import_tax_brl);
  const total = positive(source.total_landed_cost_brl) || round2(unit + shipping + tax);
  return { unit, shipping, tax, total };
};

// Preço de tabela: inteiro para baixo + ,90. A conta é inteira, em décimos de centavo, para nunca depender de arredondamento de ponto flutuante.
const FLOOR_CENTS = Math.round(PRICE_RULES.FLOOR * 100);
const TAIL_CENTS = Math.round(PRICE_RULES.TAIL * 100);
const listPrice = (tenths) => Math.max(FLOOR_CENTS, Math.floor(tenths / 1000) * 100 + TAIL_CENTS) / 100;
const productTenths = (cents, multiplier) => cents * Math.round(multiplier * 10);

// Selo Verde, estoque no Brasil: o multiplicador incide sobre o custo do produto.
export const brListPrice = (cost) => {
  const total = splitCosts(cost).total;
  return listPrice(productTenths(Math.round(total * 100), multiplierFor("BR", total)));
};

// Selo Vermelho, importação direta: o multiplicador incide só sobre o produto; frete e imposto entram em 1×.
export const cnListPrice = (costs) => {
  const { unit, shipping, tax, total } = splitCosts(costs);
  const extra = (Math.round(shipping * 100) + Math.round(tax * 100)) * 10;
  return listPrice(productTenths(Math.round(unit * 100), multiplierFor("CN", total)) + extra);
};

export const priceOf = (origin, costs) => (origin === "BR" ? brListPrice(costs) : cnListPrice(costs));

// Kit multi-quantidade (sem custo real por SKU na fonte): a 2ª unidade soma 35% e cada unidade seguinte mais 35%.
export const PACK_STEP = 0.35;
export const packFactor = (units) => 1 + PACK_STEP * Math.max(0, Math.trunc(Number(units) || 1) - 1);
export const packPrice = (basePrice, units) => listPrice(Math.round(positive(basePrice) * packFactor(units) * 1000));

const LABELS = Object.freeze(["até R$ 250,00", "de R$ 250,01 a R$ 350,00", "acima de R$ 350,00"]);
export const priceBand = (origin, totalCost) => {
  const index = PRICE_RULES.BANDS.indexOf(bandOf(totalCost));
  const multiplier = PRICE_RULES.BANDS[index][origin === "BR" ? "BR" : "CN"];
  return { index, label: LABELS[index], multiplier, upTo: PRICE_RULES.BANDS[index].upTo };
};
