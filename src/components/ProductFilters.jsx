import { departmentById, shortCategory } from "../lib/departments";
import { ORIGINS, PRICE_RANGES, SORTS, originLabel, priceLabel } from "../lib/filters";

const select =
  "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-azul-logo focus:border-azul-vibrante focus:outline-none focus:ring-2 focus:ring-amarelo";

const ChipIcon = () => (
  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
    <path d="m6 6 12 12M18 6 6 18" />
  </svg>
);

export default function ProductFilters({ categories, allCount, total, filters, onChange }) {
  const chips = [
    filters.q && { key: "q", label: `Busca: ${filters.q}` },
    filters.department && { key: "departamento", label: departmentById(filters.department)?.name ?? filters.department },
    filters.category && { key: "categoria", label: shortCategory(filters.category) },
    filters.origin && { key: "origem", label: originLabel(filters.origin) },
    filters.price && { key: "preco", label: priceLabel(filters.price) },
  ].filter(Boolean);

  return (
    <div className="mb-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-azul-logo" aria-live="polite">
          {total} {total === 1 ? "produto encontrado" : "produtos encontrados"}
          {chips.length > 0 && <span className="text-azul-logo/70"> de {allCount}</span>}
        </p>
        {chips.length > 0 && (
          <button
            type="button"
            onClick={() => onChange("limpar", "")}
            className="rounded-lg bg-amarelo px-4 py-2 text-sm font-black text-azul-marinho shadow-sm transition hover:brightness-95"
          >
            Limpar tudo / Ver todos
          </button>
        )}
      </div>

      {chips.length > 0 && (
        <ul className="flex flex-wrap items-center gap-2" aria-label="Filtros ativos">
          {chips.map((chip) => (
            <li
              key={chip.key}
              className="inline-flex max-w-full items-center gap-1 rounded-full bg-azul-vibrante/10 py-1 pl-3 pr-1 text-xs font-semibold text-azul-vibrante"
            >
              <span className="truncate">{chip.label}</span>
              <button
                type="button"
                onClick={() => onChange(chip.key, "")}
                aria-label={`Remover filtro: ${chip.label}`}
                className="rounded-full p-1 transition-colors hover:bg-azul-vibrante/20"
              >
                <ChipIcon />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto_auto]">
        <label className="block col-span-2 md:col-span-1">
          <span className="sr-only">Categoria</span>
          <select value={filters.category} onChange={(e) => onChange("categoria", e.target.value)} className={select}>
            <option value="">Todas as categorias ({allCount})</option>
            {categories.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.count})
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="sr-only">Faixa de preço</span>
          <select value={filters.price} onChange={(e) => onChange("preco", e.target.value)} className={select}>
            {PRICE_RANGES.map((r) => (
              <option key={r.value || "todas"} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>

        <div className="col-span-2 flex flex-wrap gap-1.5 md:col-span-1" role="group" aria-label="Origem">
          {ORIGINS.map((o) => {
            const active = filters.origin === o.value;
            return (
              <button
                key={o.value || "todos"}
                type="button"
                aria-pressed={active}
                onClick={() => onChange("origem", o.value)}
                className={`flex items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active ? "bg-azul-marinho text-white" : "bg-white text-azul-logo ring-1 ring-gray-200 hover:bg-gray-100"
                }`}
              >
                {o.dot && <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${o.dot}`} />}
                {o.label}
              </button>
            );
          })}
        </div>

        <label className="block col-span-2 md:col-span-1">
          <span className="sr-only">Ordenar</span>
          <select value={filters.sort} onChange={(e) => onChange("ordenar", e.target.value)} className={select}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
