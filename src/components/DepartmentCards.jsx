import { Link } from "react-router-dom";
import DepartmentIcon from "./DepartmentIcon";
import { useCategories } from "../lib/useCategories";

export default function DepartmentCards() {
  const { departments = [], status } = useCategories();
  if (status !== "ready") return null;

  return (
    <section aria-labelledby="departamentos" className="mx-auto w-full max-w-7xl px-4 pt-6 sm:pt-8">
      <h2 id="departamentos" className="text-lg font-black text-azul-marinho sm:text-xl">
        Compre por departamento
      </h2>
      <div className="relative -mx-4 mt-3 sm:mx-0">
        <div className="no-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-6">
          {departments.map((dept) => (
            <Link
              key={dept.id}
              to={`/?departamento=${dept.id}`}
              data-department-card={dept.id}
              className="group flex w-24 shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl bg-white p-2 text-center ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-md sm:w-auto sm:p-3"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-azul-vibrante/10 text-azul-vibrante transition-colors group-hover:bg-amarelo group-hover:text-azul-marinho">
                <DepartmentIcon id={dept.id} className="h-6 w-6" />
              </span>
              <span className="text-xs font-bold leading-tight text-azul-marinho sm:text-sm">{dept.name}</span>
              <span className="text-[11px] tabular-nums text-azul-logo">{dept.count} produtos</span>
            </Link>
          ))}
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-fundo to-transparent sm:hidden" />
      </div>
    </section>
  );
}
