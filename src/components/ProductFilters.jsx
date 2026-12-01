const ORIGINS = [
  { value: "", label: "Todos" },
  { value: "BR", label: "Selo Verde Brasil", dot: "bg-selo-verde" },
  { value: "CN", label: "Selo Vermelho China", dot: "bg-selo-vermelho" },
];

const SORTS = [
  { value: "relevancia", label: "Relevância" },
  { value: "menor", label: "Menor Preço" },
  { value: "maior", label: "Maior Preço" },
];

const select =
  "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-azul-logo focus:border-azul-vibrante focus:outline-none focus:ring-2 focus:ring-amarelo";

export default function ProductFilters({ categories, allCount, total, filters, onChange }) {
  const hasFilters = Boolean(filters.q || filters.category || filters.origin);

  return (
    <div className="mb-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-azul-logo" aria-live="polite">
          {total} {total === 1 ? "produto encontrado" : "produtos encontrados"}
        </p>
        {hasFilters && (
          <button type="button" onClick={() => onChange("limpar", "")} className="text-sm font-semibold text-azul-vibrante hover:underline">
            Limpar filtros
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_auto]">
        <label className="block">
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

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Origem">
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

        <label className="block">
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
