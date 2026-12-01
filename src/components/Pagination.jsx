export default function Pagination({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;

  const lo = Math.max(2, Math.min(page - 2, totalPages - 5));
  const hi = Math.min(totalPages - 1, lo + 4);
  const pages = [];
  for (let p = lo; p <= hi; p++) pages.push(p);

  const base = "min-w-[2.25rem] rounded-lg px-2 py-1.5 text-sm font-medium transition-colors disabled:opacity-40";
  const idle = "bg-white text-azul-logo hover:bg-gray-100";
  const active = "bg-azul-vibrante text-white";

  const Number = ({ n }) => (
    <button
      type="button"
      aria-label={`Página ${n}`}
      aria-current={n === page ? "page" : undefined}
      onClick={() => onChange(n)}
      className={`${base} ${n === page ? active : idle}`}
    >
      {n}
    </button>
  );

  return (
    <nav aria-label="Paginação" className="mt-8 flex flex-wrap items-center justify-center gap-1.5">
      <button type="button" disabled={page === 1} onClick={() => onChange(page - 1)} className={`${base} ${idle}`}>
        ‹ Anterior
      </button>
      <Number n={1} />
      {lo > 2 && <span className="px-1 text-azul-logo">…</span>}
      {pages.map((n) => (
        <Number key={n} n={n} />
      ))}
      {hi < totalPages - 1 && <span className="px-1 text-azul-logo">…</span>}
      <Number n={totalPages} />
      <button type="button" disabled={page === totalPages} onClick={() => onChange(page + 1)} className={`${base} ${idle}`}>
        Próxima ›
      </button>
    </nav>
  );
}
