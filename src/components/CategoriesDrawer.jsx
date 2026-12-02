import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import DepartmentIcon from "./DepartmentIcon";
import { shortCategory } from "../lib/departments";
import { useCategories } from "../lib/useCategories";

export default function CategoriesDrawer({ open, onClose }) {
  const { departments = [], total, status } = useCategories();
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const location = useLocation();

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      previousFocus?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (open) onCloseRef.current();
  }, [location.pathname, location.search]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-black/50" />
      <div id="menu-categorias" role="dialog" aria-modal="true" aria-label="Categorias" className="drawer-in absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-azul-marinho px-4 py-3 text-white">
          <h2 className="text-lg font-black">Categorias</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Fechar categorias" className="rounded-full p-2 transition-colors hover:bg-white/10">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="p-3">
          <Link to="/" className="block rounded-lg bg-amarelo px-4 py-3 text-center text-sm font-black text-azul-marinho shadow-sm transition hover:brightness-95">
            Ver todos os produtos {total != null ? `(${total})` : ""}
          </Link>
        </div>
        <nav aria-label="Departamentos" aria-busy={status === "loading"} className="flex-1 overflow-y-auto px-3 pb-6">
          <ul className="space-y-1">
            {departments.map((dept) => (
              <li key={dept.id}>
                <details className="group rounded-lg ring-1 ring-black/5 open:ring-azul-vibrante/40">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 text-azul-marinho [&::-webkit-details-marker]:hidden">
                    <span className="shrink-0 text-azul-vibrante">
                      <DepartmentIcon id={dept.id} />
                    </span>
                    <span className="flex-1 text-sm font-bold">{dept.name}</span>
                    <span className="text-xs tabular-nums text-azul-logo">{dept.count}</span>
                    <span aria-hidden="true" className="text-sm text-azul-vibrante transition-transform duration-200 group-open:rotate-90">
                      ›
                    </span>
                  </summary>
                  <div className="pb-2 pl-11 pr-3">
                    <Link to={`/?departamento=${dept.id}`} className="block py-1 text-sm font-semibold text-azul-vibrante hover:underline">
                      Ver tudo em {dept.name} ({dept.count})
                    </Link>
                    <ul className="mt-1 space-y-0.5">
                      {dept.categories.map((c) => (
                        <li key={c.name}>
                          <Link to={`/?categoria=${encodeURIComponent(c.name)}`} className="block py-1 text-xs leading-snug text-azul-logo hover:text-azul-vibrante hover:underline">
                            {shortCategory(c.name)} <span className="text-gray-400">({c.count})</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
