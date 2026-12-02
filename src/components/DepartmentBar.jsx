import { Link, useSearchParams } from "react-router-dom";
import DepartmentIcon from "./DepartmentIcon";
import { departmentParam } from "../lib/departments";
import { useCategories } from "../lib/useCategories";

export default function DepartmentBar() {
  const { departments = [], total } = useCategories();
  const [params] = useSearchParams();
  const current = departmentParam(params.get("departamento"));
  const browsing = current !== "";

  return (
    <nav aria-label="Departamentos" className="relative z-10 border-b border-black/5 bg-white">
      <div className="no-scrollbar flex items-stretch gap-1 overflow-x-auto px-2 sm:px-4">
        <div className="sticky left-0 z-10 flex items-stretch bg-white pl-1 pr-3">
          <Link
            to="/"
            aria-current={browsing ? undefined : "page"}
            className={`my-2 flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-black transition-colors ${
              browsing ? "text-azul-marinho ring-1 ring-black/10 hover:bg-fundo" : "bg-azul-marinho text-white"
            }`}
          >
            Todos {total != null && <span className="tabular-nums opacity-80">({total})</span>}
          </Link>
        </div>
        {departments.map((dept) => {
          const active = dept.id === current;
          return (
            <Link
              key={dept.id}
              to={`/?departamento=${dept.id}`}
              aria-current={active ? "page" : undefined}
              className={`my-2 flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                active ? "bg-azul-vibrante text-white" : "text-azul-marinho hover:bg-fundo"
              }`}
            >
              <DepartmentIcon id={dept.id} className="h-4 w-4" />
              {dept.name}
              <span className="tabular-nums text-xs opacity-70">({dept.count})</span>
            </Link>
          );
        })}
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent" />
    </nav>
  );
}
