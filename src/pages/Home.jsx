import { useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import HeroBanner from "../components/HeroBanner";
import JsonLd from "../components/JsonLd";
import DepartmentCards from "../components/DepartmentCards";
import ProductFilters from "../components/ProductFilters";
import ProductCard from "../components/ProductCard";
import Pagination from "../components/Pagination";
import { departmentOf, departmentParam } from "../lib/departments";
import { inPriceRange } from "../lib/filters";
import { normalizeText, useCatalog } from "../lib/useCatalog";
import { organizationJsonLd } from "../lib/structuredData";
import { STORE } from "../lib/store";
import { useDocumentMeta } from "../lib/useDocumentMeta";

const PER_PAGE = 24;
const ORIGINS = ["BR", "CN"];
const SORTS = ["relevancia", "menor", "maior"];
const PRICE_RANGES = ["ate-100", "100-200", "acima-200"];

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5">
          <div className="aspect-square animate-pulse bg-fundo" />
          <div className="space-y-2 p-3">
            <div className="h-4 animate-pulse rounded bg-fundo" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-fundo" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-fundo" />
          </div>
        </div>
      ))}
    </div>
  );
}

function StateBox({ title, text, action }) {
  return (
    <div className="rounded-xl bg-white px-6 py-16 text-center shadow-sm ring-1 ring-black/5">
      <p className="text-lg font-semibold text-azul-marinho">{title}</p>
      {text && <p className="mt-1 text-sm text-azul-logo">{text}</p>}
      {action && (
        <button
          type="button"
          onClick={action}
          className="mt-4 rounded-lg bg-azul-vibrante px-5 py-2.5 text-sm font-semibold text-white hover:bg-azul-claro"
        >
          {title === "Não foi possível carregar o catálogo." ? "Tentar novamente" : "Limpar filtros"}
        </button>
      )}
    </div>
  );
}

export default function Home() {
  const { status, products = [], categories = [], retry } = useCatalog();
  const [params, setParams] = useSearchParams();
  useDocumentMeta(null, "MeLLi Max Shop — importação direta e estoque no Brasil com frete grátis.", {
    url: `${STORE.url}/`,
    image: `${STORE.url}/brand/capa-1-1600.webp`,
    type: "website",
  });

  const q = (params.get("q") ?? "").trim();
  const category = params.get("categoria") ?? "";
  const department = departmentParam(params.get("departamento"));
  const requestedOrigin = params.get("origem");
  const origin = ORIGINS.includes(requestedOrigin) ? requestedOrigin : "";
  const requestedSort = params.get("ordenar");
  const sort = SORTS.includes(requestedSort) ? requestedSort : "relevancia";
  const requestedPrice = params.get("preco");
  const price = PRICE_RANGES.includes(requestedPrice) ? requestedPrice : "";
  const requestedPage = Number.parseInt(params.get("pagina") ?? "1", 10);

  const departmentCategories = useMemo(
    () => new Set(categories.filter((c) => departmentOf(c.name).id === department).map((c) => c.name)),
    [categories, department],
  );

  const result = useMemo(() => {
    const tokens = normalizeText(q).split(/\s+/).filter(Boolean);
    const list = products.filter(
      (p) =>
        (!category || p.category === category) &&
        (!department || departmentCategories.has(p.category)) &&
        (!origin || p.origin_badge === origin) &&
        inPriceRange(price, p.price_brl) &&
        (!tokens.length || tokens.every((t) => p.search.includes(t))),
    );
    if (sort === "relevancia") return list;
    return [...list].sort((a, b) => (sort === "menor" ? a.price_brl - b.price_brl : b.price_brl - a.price_brl));
  }, [products, q, category, department, departmentCategories, origin, price, sort]);

  const totalPages = Math.max(1, Math.ceil(result.length / PER_PAGE));
  const page = Math.min(Math.max(1, Number.isFinite(requestedPage) ? requestedPage : 1), totalPages);
  const items = result.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const update = (key, value) => {
    if (key === "limpar") {
      setParams({}, { replace: true });
      return;
    }
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (key !== "pagina") next.delete("pagina");
        if (value) next.set(key, String(value));
        else next.delete(key);
        return next;
      },
      { replace: key !== "pagina" },
    );
  };

  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [page]);

  const scope = `${department}|${category}`;
  const previousScope = useRef(scope);
  const firstScope = useRef(true);
  useEffect(() => {
    const changed = previousScope.current !== scope;
    const initial = firstScope.current;
    previousScope.current = scope;
    firstScope.current = false;
    if (!scope.replace("|", "") || (!changed && !initial)) return;
    const id = requestAnimationFrame(() => document.getElementById("vitrine")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return () => cancelAnimationFrame(id);
  }, [scope]);

  return (
    <main>
      <JsonLd data={organizationJsonLd()} />
      <h1 className="sr-only">MeLLi Max Shop — importação direta e estoque no Brasil com frete grátis</h1>
      <HeroBanner products={products} />
      <DepartmentCards />
      <section id="vitrine" aria-label="Produtos" className="mx-auto w-full max-w-7xl scroll-mt-2 px-4 py-6 sm:py-8">
        {status === "ready" && (
          <ProductFilters
            categories={categories}
            allCount={products.length}
            total={result.length}
            filters={{ q, category, department, origin, price, sort }}
            onChange={update}
          />
        )}

        {status === "loading" && <SkeletonGrid />}
        {status === "error" && <StateBox title="Não foi possível carregar o catálogo." action={retry} />}

        {status === "ready" && items.length > 0 && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
              {items.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
            <Pagination page={page} totalPages={totalPages} onChange={(n) => update("pagina", n)} />
          </>
        )}

        {status === "ready" && items.length === 0 && (
          <StateBox title="Nenhum produto encontrado." text="Tente outro termo ou remova os filtros selecionados." action={() => update("limpar", "")} />
        )}
      </section>
    </main>
  );
}
