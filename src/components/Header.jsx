import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useDebouncedValue } from "../lib/useDebouncedValue";

const CART_COUNT = 0;

const withSearch = (prev, value) => {
  const next = new URLSearchParams(prev);
  if (value) next.set("q", value);
  else next.delete("q");
  next.delete("pagina");
  return next;
};

export default function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const [value, setValue] = useState(q);
  const pushed = useRef(q);
  const debounced = useDebouncedValue(value, 250);

  useEffect(() => {
    const next = debounced.trim();
    if (next === q) return;
    pushed.current = next;
    if (location.pathname === "/") setParams((prev) => withSearch(prev, next), { replace: true });
    else navigate(next ? `/?${new URLSearchParams({ q: next })}` : "/", { replace: true });
  }, [debounced, q, setParams, location.pathname, navigate]);

  useEffect(() => {
    if (q !== pushed.current) {
      pushed.current = q;
      setValue(q);
    }
  }, [q]);

  return (
    <header className="bg-azul-marinho">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
        <Link to="/" aria-label="MeLLi Max Shop — início" className="flex shrink-0 items-center gap-2">
          <img src="/brand/logo-512.webp" alt="" width="44" height="44" className="h-11 w-11 rounded-md" />
          <span className="hidden leading-tight tracking-tight text-amarelo sm:block">
            <span className="block text-lg font-black">MeLLi Max</span>
            <span className="block text-[11px] font-bold tracking-[0.35em] text-white">SHOP</span>
          </span>
        </Link>

        <label className="relative order-3 block w-full md:order-2 md:w-auto md:flex-1">
          <span className="sr-only">Buscar produtos</span>
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-azul-logo"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="m21 21-4.3-4.3" />
            <circle cx="11" cy="11" r="7" />
          </svg>
          <input
            type="search"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Buscar produtos…"
            className="w-full rounded-full border-0 bg-white py-2.5 pl-10 pr-4 text-sm text-azul-logo placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-amarelo"
          />
        </label>

        <nav className="order-2 ml-auto flex items-center gap-1 md:order-3 md:ml-0" aria-label="Blog, conta e carrinho">
          <Link
            to="/blog"
            className="rounded-full px-3 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            Blog
          </Link>
          <span
            role="link"
            aria-disabled="true"
            title="Em breve"
            className="hidden cursor-not-allowed rounded-full px-3 py-2 text-sm font-medium text-white/60 sm:block"
          >
            Área do Cliente
          </span>
          <button
            type="button"
            aria-label={`Carrinho: ${CART_COUNT} ${CART_COUNT === 1 ? "item" : "itens"}`}
            className="relative rounded-full p-2 text-white transition-colors hover:bg-white/10"
          >
            <svg
              className="h-6 w-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            <span className="absolute -right-0.5 -top-0.5 min-w-[1.25rem] rounded-full bg-amarelo px-1 text-center text-[11px] font-bold leading-5 text-azul-marinho">
              {CART_COUNT}
            </span>
          </button>
        </nav>
      </div>

      <p className="bg-amarelo px-4 py-1.5 text-center text-[11px] font-bold uppercase tracking-wide text-azul-marinho sm:text-xs">
        Frete Grátis Brasil • 5% OFF no Pix ou Cripto • Estoque Brasil e Importação Direta
      </p>
    </header>
  );
}
