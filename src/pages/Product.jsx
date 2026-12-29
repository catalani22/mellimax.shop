import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import JsonLd from "../components/JsonLd";
import ProductCard from "../components/ProductCard";
import ProductImage from "../components/ProductImage";
import VariantPicker from "../components/VariantPicker";
import { formatBRL } from "../lib/format";
import { pixPrice } from "../lib/geniusRules";
import { productImage } from "../lib/images";
import { useAuth } from "../lib/auth";
import { originFor } from "../lib/origin";
import { trackReferralClick } from "../lib/referral";
import { STORE } from "../lib/store";
import { useCatalog } from "../lib/useCatalog";
import ProductNote, { CHOICE_REQUIRED_MESSAGE } from "../components/ProductNote";
import ProductReviews from "../components/ProductReviews";
import { productJsonLd, WARRANTY_DAYS } from "../lib/structuredData";
import { useDocumentMeta } from "../lib/useDocumentMeta";
import { useProductDetails } from "../lib/useProductDetails";
import { useCart } from "../lib/useCart";
import { hasVariants, initialSelection, noteVariant, PICKER_GROUP, PICKER_HEADER, resolveVariant, selectionComplete, variantGroups } from "../lib/variants";

const AuthModal = lazy(() => import("../components/AuthModal"));
const ShareDialog = lazy(() => import("../components/ShareDialog"));
const preloadCart = () => import("../components/CartDrawer");
const preloadShare = () => {
  import("../components/AuthModal");
  import("../components/ShareDialog");
};
const INSTALLMENTS = 12;
const TRUST = [
  { to: "/envios", label: "Frete grátis para todo o Brasil" },
  { to: "/trocas", label: `Garantia de ${WARRANTY_DAYS} dias` },
  { to: "/trocas", label: "7 dias para se arrepender" },
  { to: "/faq", label: "Código de rastreio" },
];

function Check() {
  return (
    <svg className="h-4 w-4 shrink-0 text-selo-verde" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12 5 5L20 7" />
    </svg>
  );
}

function Gallery({ images, imageCount, title, video, focusImage = "" }) {
  const expected = Math.max(imageCount ?? images.length, images.length);
  const total = expected + (video ? 1 : 0);
  const galleryImages = useMemo(() => (focusImage && !images.includes(focusImage) ? [focusImage, ...images] : images), [images, focusImage]);
  const items = useMemo(
    () => [...galleryImages.map((image) => ({ type: "image", image })), ...(video ? [{ type: "video", url: video }] : [])],
    [galleryImages, video],
  );
  const [selected, setSelected] = useState(null);
  useEffect(() => {
    if (focusImage) setSelected(focusImage);
  }, [focusImage]);
  const keyOf = (item) => (item.type === "video" ? "video" : item.image);
  const current = selected ? items.findIndex((item) => keyOf(item) === selected) : 0;
  const index = current >= 0 ? current : 0;
  const touchX = useRef(null);

  const go = (delta) => {
    const next = (index + delta + items.length) % items.length;
    setSelected(keyOf(items[next]));
  };

  const onKeyDown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    if (items.length < 2) return;
    go(event.key === "ArrowRight" ? 1 : -1);
  };

  const onTouchStart = (event) => {
    touchX.current = event.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (event) => {
    const start = touchX.current;
    touchX.current = null;
    if (start == null || items.length < 2) return;
    const delta = (event.changedTouches[0]?.clientX ?? start) - start;
    if (Math.abs(delta) >= 40) go(delta < 0 ? 1 : -1);
  };

  const arrow =
    "absolute top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-azul-marinho shadow-md ring-1 ring-black/10 backdrop-blur transition hover:bg-white";
  const thumb = "aspect-square w-12 shrink-0 overflow-hidden rounded-lg bg-white ring-2 transition sm:w-20";
  const active = (item) => keyOf(item) === keyOf(items[index]);
  const thumbnails = [
    ...items.slice(0, images.length).map((item, i) => (
      <button
        key={item.image}
        type="button"
        onClick={() => setSelected(item.image)}
        aria-label={`Ver foto ${i + 1} de ${expected}`}
        aria-pressed={active(item)}
        className={`${thumb} ${active(item) ? "ring-azul-vibrante" : "ring-black/10 hover:ring-azul-vibrante/50"}`}
      >
        <ProductImage image={item.image} alt="" size={200} className="h-full w-full object-cover" />
      </button>
    )),
    ...Array.from({ length: expected - images.length }, (_, i) => <span key={`pendente-${i}`} aria-hidden="true" className={`${thumb} animate-pulse bg-fundo ring-black/10`} />),
    ...(video
      ? [
          <button
            key="video"
            type="button"
            onClick={() => setSelected("video")}
            aria-label="Assistir vídeo do produto"
            aria-pressed={active(items[items.length - 1])}
            className={`${thumb} ${active(items[items.length - 1]) ? "ring-azul-vibrante" : "ring-black/10 hover:ring-azul-vibrante/50"}`}
          >
            <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-azul-marinho text-white">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5.5v13l11-6.5z" />
              </svg>
              <span className="text-[10px] font-bold leading-none sm:text-[11px]">Vídeo</span>
            </span>
          </button>,
        ]
      : []),
  ];

  return (
    <div onKeyDown={onKeyDown} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} className="min-w-0">
      <div className="relative aspect-square overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5">
        {items[index].type === "video" ? (
          <video
            controls
            muted
            playsInline
            preload="none"
            poster={productImage(images[0], 960)}
            aria-label={`Vídeo de ${title}`}
            className="h-full w-full bg-black object-contain"
          >
            <source src={items[index].url} type="video/mp4" />
          </video>
        ) : (
          <ProductImage
            key={items[index].image}
            image={items[index].image}
            alt={`${title} — foto ${index + 1} de ${expected}`}
            size={960}
            loading="eager"
            fetchPriority="high"
            className="h-full w-full object-contain"
          />
        )}
        {total > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Anterior" className={`${arrow} left-2`}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 6-6 6 6 6" />
              </svg>
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Próxima" className={`${arrow} right-2`}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
            <span className="absolute right-3 top-3 rounded-full bg-black/55 px-2 py-0.5 text-xs font-bold tabular-nums text-white" aria-live="polite">
              {index + 1} / {total}
            </span>
          </>
        )}
      </div>
      {total > 1 && (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto" role="group" aria-label="Fotos do produto">
          {thumbnails}
        </div>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 md:grid-cols-2" aria-busy="true" aria-label="Carregando produto">
      <div className="aspect-square animate-pulse rounded-xl bg-white" />
      <div className="space-y-4">
        <div className="h-6 w-1/2 animate-pulse rounded bg-white" />
        <div className="h-8 w-full animate-pulse rounded bg-white" />
        <div className="h-8 w-2/3 animate-pulse rounded bg-white" />
        <div className="h-24 animate-pulse rounded-xl bg-white" />
        <div className="h-12 animate-pulse rounded-lg bg-white" />
        <div className="h-12 animate-pulse rounded-lg bg-white" />
      </div>
    </div>
  );
}

export default function Product() {
  const { slug } = useParams();
  const { user, status: authStatus } = useAuth();
  const { add, openDrawer } = useCart();
  const navigate = useNavigate();
  const { status, products = [], retry } = useCatalog();
  const product = products.find((p) => p.slug === slug);
  const productId = product?.id ?? 0;
  const { status: detailsStatus, details } = useProductDetails(product?.slug ?? "");
  const [authOpen, setAuthOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const shareAfterLogin = useRef(false);
  const variants = details?.variants ?? null;
  const groups = product?.variant_groups ?? variantGroups(variants);
  const [selection, setSelection] = useState({});
  const [note, setNote] = useState("");
  const [variantError, setVariantError] = useState("");
  const chosen = useMemo(() => resolveVariant(variants, selection), [variants, selection]);
  const listPrice = chosen?.price ?? product?.price_brl;

  useEffect(() => {
    setSelection(initialSelection(variants));
    setVariantError("");
  }, [product?.slug, Boolean(variants)]);

  useEffect(() => {
    if (productId) trackReferralClick(productId, { delay: 0 });
  }, [productId]);

  useEffect(() => {
    if (authStatus !== "authenticated" || !authOpen) return;
    setAuthOpen(false);
    if (shareAfterLogin.current) {
      shareAfterLogin.current = false;
      setShareOpen(true);
    }
  }, [authStatus, authOpen]);

  const pick = () => {
    if (hasVariants(variants)) {
      if (!selectionComplete(variants, selection)) {
        setVariantError("Escolha as opções do produto antes de continuar.");
        document.querySelector("#variant-picker [role='radio']:not([disabled])")?.focus();
        return undefined;
      }
      return { label: chosen.label, sku: chosen.sku, ...(chosen.price && { price: chosen.price }) };
    }
    if (product?.needs_choice && !note.trim()) {
      setVariantError(CHOICE_REQUIRED_MESSAGE);
      document.querySelector("#product-note")?.focus();
      return undefined;
    }
    return noteVariant(note);
  };

  const buyNow = () => {
    const variant = pick();
    if (variant === undefined) return;
    add(product, 1, variant);
    navigate("/checkout");
  };

  const addToCart = () => {
    const variant = pick();
    if (variant === undefined) return;
    add(product, 1, variant);
    openDrawer();
  };

  const share = () => {
    if (authStatus === "authenticated") setShareOpen(true);
    else {
      shareAfterLogin.current = true;
      setAuthOpen(true);
    }
  };

  const body = useMemo(() => {
    if (detailsStatus === "ready" && details) return details;
    const title = product?.title.replace(/[.;\s]+$/, "");
    return { intro: product ? [`${title}. ${originFor(product).full}. Garantia de ${WARRANTY_DAYS} dias contra defeitos de fabricação.`] : [], sections: [] };
  }, [detailsStatus, details, product]);

  const description = useMemo(
    () =>
      [...body.intro, ...(body.sections ?? []).map((s) => [s.heading, ...s.items].filter(Boolean).join(" "))].filter(Boolean).join("\n\n"),
    [body],
  );
  const metaDescription = useMemo(() => (body.intro[0] ?? "").slice(0, 155), [body]);

  const related = useMemo(() => {
    if (!product) return [];
    return products
      .filter((p) => p.category === product.category && p.id !== product.id)
      .sort((a, b) => Math.abs(a.price_brl - product.price_brl) - Math.abs(b.price_brl - product.price_brl) || a.id - b.id)
      .slice(0, 4);
  }, [products, product]);

  const [reviews, setReviews] = useState(null);
  const onReviews = useCallback((data) => setReviews(data), []);
  const jsonLd = useMemo(
    () => (product ? productJsonLd(product, details, description, window.location.origin + window.location.pathname, reviews) : null),
    [product, details, description, reviews],
  );

  useDocumentMeta(product?.title, metaDescription || undefined, {
    url: product ? `${STORE.url}/produto/${product.slug}` : undefined,
    image: product?.images[0],
    type: "website",
    robots: status === "ready" && !product ? "noindex, follow" : undefined,
  });

  if (status === "loading") return <Skeleton />;
  if (status === "error") {
    return (
      <main className="mx-auto max-w-7xl px-4 py-20 text-center">
        <h1 className="text-2xl font-black text-azul-marinho">Não foi possível carregar o catálogo.</h1>
        <button type="button" onClick={retry} className="mt-4 rounded-lg bg-azul-vibrante px-5 py-2.5 text-sm font-semibold text-white hover:bg-azul-claro">
          Tentar novamente
        </button>
      </main>
    );
  }
  if (!product) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-20 text-center">
        <h1 className="text-2xl font-black text-azul-marinho">Produto não encontrado</h1>
        <Link to="/" className="mt-4 inline-block font-semibold text-azul-vibrante hover:underline">
          Voltar para a loja
        </Link>
      </main>
    );
  }

  const origin = originFor(product);
  const categoryLink = `/?categoria=${encodeURIComponent(product.category)}`;
  const gallery = details?.images?.length ? details.images : product.images;

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:py-10">
      <JsonLd data={jsonLd} />

      <Suspense fallback={null}>
        {authOpen && <AuthModal open onClose={() => setAuthOpen(false)} />}
      </Suspense>
      <Suspense fallback={null}>
        {shareOpen && (
          <ShareDialog
            open
            onClose={() => setShareOpen(false)}
            code={user.referral_code}
            product={{ id: product.id, title: product.title, path: `/produto/${product.slug}` }}
          />
        )}
      </Suspense>

      <nav aria-label="Breadcrumb" className="mb-4 text-xs text-azul-logo">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link to="/" className="font-semibold text-azul-vibrante hover:underline">
              Início
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li>
            <Link to={categoryLink} className="hover:underline">
              {product.category}
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li aria-current="page" className="max-w-[16rem] truncate">
            {product.title}
          </li>
        </ol>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Gallery key={product.slug} images={gallery} imageCount={product.image_count} title={product.title} video={product.video_url} focusImage={chosen?.image ?? ""} />

        <div className="min-w-0">
          <span className={`inline-block rounded-lg px-3 py-1.5 text-sm font-bold leading-snug text-white ${origin.className}`}>{origin.full}</span>
          <h1 className="mt-3 text-2xl font-black leading-tight text-azul-marinho sm:text-3xl">{product.title}</h1>
          <p className="mt-1 text-sm text-azul-logo">
            Entrega em <strong className="font-semibold">{origin.days}</strong> • Frete grátis
          </p>

          <div className="mt-6 rounded-xl bg-white p-5 ring-1 ring-black/5">
            <p data-price className="text-4xl font-black text-azul-marinho">{formatBRL(listPrice)}</p>
            <p className="mt-1 text-sm text-azul-logo">
              no cartão de crédito em até {INSTALLMENTS}x de {formatBRL(listPrice / INSTALLMENTS)} (simulação; as condições ficam no checkout da InfinitePay)
            </p>
            <p className="mt-3 inline-flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg bg-selo-verde/10 px-3 py-2">
              <span className="text-2xl font-extrabold text-selo-verde">{formatBRL(pixPrice(listPrice))}</span>
              <span className="text-sm font-semibold text-selo-verde">no Pix ou Cripto (5% OFF)</span>
            </p>
            <p className="mt-3 text-xs leading-relaxed text-azul-logo">
              Preço final com todos os impostos e tributos já inclusos. Frete grátis para todo o Brasil, sem cobrança extra na entrega.
            </p>
          </div>

          {groups > 0 ? (
            <div id="variant-slot" className="mt-5" style={{ minHeight: PICKER_HEADER + PICKER_GROUP * groups }}>
              <VariantPicker variants={hasVariants(variants) ? variants : null} groups={groups} selection={selection} onSelect={(name, value) => {
                setVariantError("");
                setSelection((current) => ({ ...current, [name]: value }));
              }} />
            </div>
          ) : (
            <ProductNote
              value={note}
              onChange={(value) => {
                setNote(value);
                if (variantError === CHOICE_REQUIRED_MESSAGE) setVariantError("");
              }}
              required={Boolean(product?.needs_choice)}
              invalid={variantError === CHOICE_REQUIRED_MESSAGE}
            />
          )}
          {variantError && (
            <p role="alert" id="variant-error" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-selo-vermelho ring-1 ring-red-100">
              {variantError}
            </p>
          )}

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              id="buy-now"
              onClick={buyNow}
              onPointerEnter={preloadCart}
              onFocus={preloadCart}
              className="rounded-lg bg-azul-vibrante px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-azul-claro"
            >
              Comprar agora
            </button>
            <button
              type="button"
              id="add-to-cart"
              onClick={addToCart}
              onPointerEnter={preloadCart}
              onFocus={preloadCart}
              className="rounded-lg bg-white px-5 py-3 text-base font-bold text-azul-vibrante ring-1 ring-azul-vibrante transition hover:bg-azul-vibrante/5"
            >
              Adicionar ao carrinho
            </button>
            <button
              type="button"
              id="share-genius"
              onClick={share}
              onPointerEnter={preloadShare}
              onFocus={preloadShare}
              className="flex items-center justify-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-bold text-azul-marinho ring-1 ring-black/10 transition hover:bg-fundo sm:col-span-2"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
              </svg>
              Compartilhar e ganhe desconto Genius
            </button>
          </div>

          <ul className="mt-5 grid gap-2 text-sm text-azul-logo sm:grid-cols-2">
            {TRUST.map((item) => (
              <li key={item.label} className="flex items-center gap-2">
                <Check />
                <Link to={item.to} className="hover:underline">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>

          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl bg-white p-5 text-sm ring-1 ring-black/5">
            <dt className="font-semibold text-azul-marinho">SKU</dt>
            <dd className="break-all text-azul-logo">{product.sku}</dd>
            <dt className="font-semibold text-azul-marinho">Garantia</dt>
            <dd className="text-azul-logo">{WARRANTY_DAYS} dias contra defeitos de fabricação</dd>
            <dt className="font-semibold text-azul-marinho">Categoria</dt>
            <dd className="text-azul-logo">
              <Link to={categoryLink} className="text-azul-vibrante hover:underline">
                {product.category}
              </Link>
            </dd>
            {details && (
              <>
                <dt className="font-semibold text-azul-marinho">Marca</dt>
                <dd className="text-azul-logo">{details.brand || STORE.name}</dd>
              </>
            )}
            {details?.model && (
              <>
                <dt className="font-semibold text-azul-marinho">Modelo</dt>
                <dd className="text-azul-logo">{details.model}</dd>
              </>
            )}
          </dl>
        </div>
      </div>

      <section aria-labelledby="descricao" className="mt-12 rounded-xl bg-white p-6 ring-1 ring-black/5">
        <h2 id="descricao" className="text-xl font-bold text-azul-marinho">
          Descrição
        </h2>
        {detailsStatus === "loading" && (
          <div className="mt-4 space-y-3" aria-busy="true">
            <div className="h-4 w-full animate-pulse rounded bg-fundo" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-fundo" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-fundo" />
          </div>
        )}
        {detailsStatus === "error" && (
          <p className="mt-4 text-sm text-azul-logo">A descrição detalhada deste produto não está disponível no momento.</p>
        )}
        {detailsStatus === "ready" && (
          <div className="mt-4 space-y-6 leading-relaxed text-azul-logo">
            {body.intro.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {body.sections.map((section) => (
              <section key={section.heading || section.items[0]}>
                {section.heading && <h3 className="text-base font-bold text-azul-marinho">{section.heading}</h3>}
                <ul className="mt-2 list-disc space-y-1.5 pl-5 marker:text-azul-vibrante">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>

      <ProductReviews productId={product.id} onData={onReviews} />

      {related.length > 0 && (
        <section aria-labelledby="relacionados" className="mt-12">
          <h2 id="relacionados" className="text-xl font-bold text-azul-marinho">
            Produtos relacionados
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
