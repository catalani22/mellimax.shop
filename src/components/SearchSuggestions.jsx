import { Link } from "react-router-dom";
import DepartmentIcon from "./DepartmentIcon";
import ProductImage from "./ProductImage";
import { formatBRL } from "../lib/format";
import { pixPrice } from "../lib/geniusRules";
import { departmentOf, shortCategory } from "../lib/departments";

export default function SearchSuggestions({ query, products, categories, total, activeIndex, onClose }) {
  if (!products.length && !categories.length) return null;
  const option = (index) => `sug-${index}`;
  const highlight = (index) => (index === activeIndex ? "bg-azul-vibrante/10" : "");

  return (
    <div
      id="search-suggestions"
      role="listbox"
      aria-label="Sugestões de busca"
      onMouseDown={(e) => e.preventDefault()}
      className="absolute inset-x-0 top-full z-50 mt-1 max-h-[70vh] overflow-y-auto rounded-xl bg-white shadow-xl ring-1 ring-black/10"
    >
      {products.length > 0 && <p className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-gray-500">Produtos</p>}
      <ul>
        {products.map((p, i) => (
          <li key={p.id} id={option(i)} role="option" aria-selected={i === activeIndex} className={highlight(i)}>
            <Link to={`/produto/${p.slug}`} onClick={onClose} className="flex items-center gap-3 px-3 py-2">
              <span className="h-10 w-10 shrink-0 overflow-hidden rounded bg-fundo">
                <ProductImage image={p.images[0]} alt="" size={200} className="h-full w-full object-contain" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-azul-marinho">{p.title}</span>
                <span className="block text-xs font-bold text-selo-verde">
                  {formatBRL(pixPrice(p.price_brl))} no Pix <span className="font-normal text-azul-logo">• {formatBRL(p.price_brl)} no cartão</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {categories.length > 0 && <p className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-gray-500">Categorias</p>}
      <ul>
        {categories.map((c, j) => {
          const i = products.length + j;
          return (
            <li key={c.name} id={option(i)} role="option" aria-selected={i === activeIndex} className={highlight(i)}>
              <Link to={`/?categoria=${encodeURIComponent(c.name)}`} onClick={onClose} className="flex items-center gap-3 px-3 py-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center text-azul-vibrante">
                  <DepartmentIcon id={departmentOf(c.name).id} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1 text-sm text-azul-marinho">
                  {shortCategory(c.name)} <span className="text-xs text-gray-400">({c.count})</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link
        to={`/?q=${encodeURIComponent(query)}`}
        onClick={onClose}
        className="block border-t border-black/5 px-3 py-2.5 text-center text-sm font-semibold text-azul-vibrante hover:bg-fundo"
      >
        Ver todos os {total} resultados para “{query}”
      </Link>
    </div>
  );
}
