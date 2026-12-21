import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import CategoriesDrawer from "./CategoriesDrawer";
import SearchSuggestions from "./SearchSuggestions";
import SocialLinks from "./SocialIcons";
import { normalizeText, useCatalog } from "../lib/useCatalog";
import { useDebouncedValue } from "../lib/useDebouncedValue";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/useCart";

const MIN_QUERY = 2;
const preloadCart = () => import("./CartDrawer");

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
  const [menuOpen, setMenuOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const { user, status: authStatus } = useAuth();
  const { count, drawerOpen, openDrawer } = useCart();
  const query = debounced.trim();
  const searching = value.trim().length >= MIN_QUERY;
  const { status, products = [], categories = [] } = useCatalog({ enabled: searching });

  const suggestions = useMemo(() => {
    const normalized = normalizeText(query);
    if (normalized.length < MIN_QUERY || status !== "ready") return { products: [], categories: [], total: 0 };
    const tokens = normalized.split(/\s+/).filter(Boolean);
    const matches = products.filter((p) => tokens.every((t) => p.search.includes(t)));
    const ranked = matches
      .map((p) => ({ p, boost: p.search.startsWith(normalized) ? 0 : 1 }))
      .sort((a, b) => a.boost - b.boost || a.p.id - b.p.id)
      .map((x) => x.p);
    const cats = categories
      .filter((c) => tokens.every((t) => normalizeText(c.name).includes(t)))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);
    return { products: ranked.slice(0, 5), categories: cats, total: matches.length };
  }, [query, status, products, categories]);

  const targets = useMemo(
    () => [
      ...suggestions.products.map((p) => ({ type: "product", to: `/produto/${p.slug}` })),
      ...suggestions.categories.map((c) => ({ type: "category", to: `/?categoria=${encodeURIComponent(c.name)}` })),
    ],
    [suggestions],
  );

  const latest = useRef({ q, pathname: location.pathname, setParams, navigate });
  latest.current = { q, pathname: location.pathname, setParams, navigate };
  const dirty = useRef(false);

  const applySearch = (next) => {
    pushed.current = next;
    if (latest.current.pathname === "/") latest.current.setParams((prev) => withSearch(prev, next), { replace: true });
    else latest.current.navigate(next ? `/?${new URLSearchParams({ q: next })}` : "/", { replace: true });
  };

  useEffect(() => {
    if (!dirty.current) return;
    dirty.current = false;
    const next = debounced.trim();
    if (next !== latest.current.q) applySearch(next);
  }, [debounced]);

  useEffect(() => {
    if (q !== pushed.current) {
      pushed.current = q;
      dirty.current = false;
      setValue(q);
    }
  }, [q]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [query]);

  const close = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const select = (target) => {
    setValue("");
    close();
    navigate(target.to);
  };

  const submit = () => {
    close();
    applySearch(value.trim());
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      close();
      return;
    }
    if (event.key === "Enter" && open && !targets.length) {
      event.preventDefault();
      submit();
      return;
    }
    if (!open || !targets.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i + (event.key === "ArrowDown" ? 1 : -1) + targets.length) % targets.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (activeIndex >= 0) select(targets[activeIndex]);
      else submit();
    }
  };

  const accountName = authStatus === "authenticated" ? String(user.name ?? "").trim().split(/\s+/)[0] || "Minha conta" : "Área do Cliente";
  const hasSuggestions = suggestions.products.length > 0 || suggestions.categories.length > 0;
  const showSuggestions = open && searching && status === "ready" && hasSuggestions;

  return (
    <header className="relative z-40 bg-azul-marinho">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="menu-categorias"
          aria-haspopup="dialog"
          onClick={() => setMenuOpen(true)}
          className="flex shrink-0 items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-white/20"
        >
          <span aria-hidden="true" className="text-base leading-none">
            ☰
          </span>
          <span className="sr-only sm:not-sr-only sm:inline">Categorias</span>
        </button>

        <Link to="/" aria-label="MeLLi Max Shop — início" className="flex shrink-0 items-center gap-2">
          <img src="/brand/logo-512.webp" alt="" width="44" height="44" className="h-11 w-11 rounded-md" />
          <span className="hidden leading-tight tracking-tight text-amarelo sm:block">
            <span className="block text-lg font-black">MeLLi Max</span>
            <span className="block text-[11px] font-bold tracking-[0.35em] text-white">SHOP</span>
          </span>
        </Link>

        <div className="relative order-3 block w-full md:order-2 md:w-auto md:flex-1">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-azul-logo"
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
            role="combobox"
            aria-label="Buscar produtos"
            aria-expanded={showSuggestions}
            aria-controls="search-suggestions"
            aria-autocomplete="list"
            aria-activedescendant={showSuggestions && activeIndex >= 0 ? `sug-${activeIndex}` : undefined}
            value={value}
            onChange={(e) => {
              dirty.current = true;
              setValue(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(close, 150)}
            onKeyDown={onKeyDown}
            placeholder="Buscar produtos…"
            className="w-full rounded-full border-0 bg-white py-2.5 pl-10 pr-4 text-sm text-azul-logo placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-amarelo"
          />
          {showSuggestions && (
            <SearchSuggestions
              query={query}
              products={suggestions.products}
              categories={suggestions.categories}
              total={suggestions.total}
              activeIndex={activeIndex}
              onClose={close}
            />
          )}
        </div>

        <nav className="order-2 ml-auto flex items-center gap-1 md:order-3 md:ml-0" aria-label="Blog, minha conta e carrinho">
          <Link
            to="/blog"
            className="rounded-full px-3 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            Blog
          </Link>
          <Link
            to="/minha-conta"
            aria-label={authStatus === "authenticated" ? `Minha conta de ${user.name}` : "Área do Cliente"}
            className="flex items-center gap-1.5 rounded-full px-2 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white sm:px-3"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            <span className="hidden sm:inline">{accountName}</span>
          </Link>
          <button
            id="cart-button"
            type="button"
            aria-label={`Carrinho: ${count} ${count === 1 ? "item" : "itens"}`}
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            onClick={openDrawer}
            onPointerEnter={preloadCart}
            onFocus={preloadCart}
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
            {count > 0 && (
              <span
                id="cart-count"
                aria-hidden="true"
                className="absolute -right-0.5 -top-0.5 min-w-[1.25rem] rounded-full bg-amarelo px-1 text-center text-[11px] font-bold leading-5 text-azul-marinho"
              >
                {count}
              </span>
            )}
          </button>
        </nav>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 bg-amarelo px-4 py-1.5 text-azul-marinho">
        <p className="text-[11px] font-bold uppercase tracking-wide sm:text-xs">
          Frete Grátis Brasil • 5% OFF no Pix ou Cripto • Estoque Brasil e Importação Direta
        </p>
        <SocialLinks tone="azul" label="Redes sociais e WhatsApp da MeLLi Max Shop" className="gap-0.5" />
      </div>

      <CategoriesDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
    </header>
  );
}
