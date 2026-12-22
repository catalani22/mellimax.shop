import { availableValues } from "../lib/variants";

const keyOf = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");

const LEGEND = "text-sm font-bold text-azul-marinho";
const LABEL = "flex h-4 items-center text-xs font-semibold text-azul-logo";
const ROW = "mt-1.5 flex flex-nowrap gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
const CHIP = "h-9 shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold";

export default function VariantPicker({ variants, selection, onSelect, groups = 1 }) {
  const ready = Boolean(variants);
  const attributes = ready ? Object.entries(availableValues(variants, selection)).filter(([, values]) => values.length > 1) : [];
  const rows = ready ? attributes : Array.from({ length: Math.max(groups, 1) }, (_, index) => [String(index), []]);

  return (
    <fieldset id="variant-picker" className="min-w-0" aria-busy={!ready}>
      <legend className={LEGEND}>{ready ? "Escolha as opções" : "Carregando opções"}</legend>
      {rows.map(([name, values]) => (
        <div key={name} className="mt-3" data-variant-attribute={ready ? name : undefined}>
          <p id={`variant-label-${keyOf(name)}`} className={LABEL}>
            {ready ? (
              <>
                {name}: <span className="truncate font-bold text-azul-marinho">{selection?.[name] ?? "selecione"}</span>
              </>
            ) : (
              <span className="inline-block h-3 w-16 animate-pulse rounded bg-fundo" />
            )}
          </p>
          {ready ? (
            <div role="radiogroup" aria-labelledby={`variant-label-${keyOf(name)}`} className={ROW}>
              {values.map(({ value, available }) => {
                const selected = selection?.[name] === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-variant-value={value}
                    disabled={!available}
                    title={value}
                    onClick={() => onSelect(name, value)}
                    className={`${CHIP} max-w-full truncate transition disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
                      selected ? "border-azul-vibrante bg-azul-vibrante text-white" : "border-gray-300 bg-white text-azul-marinho hover:border-azul-vibrante hover:bg-azul-vibrante/5"
                    }`}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
          ) : (
            <div aria-hidden="true" className={ROW}>
              {[0, 1, 2].map((index) => (
                <span key={index} className="h-9 w-20 shrink-0 animate-pulse rounded-full bg-fundo" />
              ))}
            </div>
          )}
        </div>
      ))}
    </fieldset>
  );
}
