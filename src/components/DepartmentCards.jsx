import { Link } from "react-router-dom";
import DepartmentIcon from "./DepartmentIcon";
import { useCategories } from "../lib/useCategories";

const MOBILE_VISIBLE = 8;

export default function DepartmentCards() {
  const { departments = [], status } = useCategories();
  if (status !== "ready") return null;

  return (
    <section aria-labelledby="departamentos" className="mx-auto w-full max-w-7xl px-4 pt-6 sm:pt-8">
      <h2 id="departamentos" className="text-lg font-black text-azul-marinho sm:text-xl">
        Compre por departamento
      </h2>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6">
        {departments.map((dept, i) => (
          <Link
            key={dept.id}
            to={`/?departamento=${dept.id}`}
            className={`group flex-col items-center gap-1.5 rounded-xl bg-white p-3 text-center ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-md ${
              i >= MOBILE_VISIBLE ? "hidden sm:flex" : "flex"
            }`}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-azul-vibrante/10 text-azul-vibrante transition-colors group-hover:bg-amarelo group-hover:text-azul-marinho">
              <DepartmentIcon id={dept.id} className="h-6 w-6" />
            </span>
            <span className="text-xs font-bold leading-tight text-azul-marinho sm:text-sm">{dept.name}</span>
            <span className="text-[11px] tabular-nums text-azul-logo">{dept.count} produtos</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
