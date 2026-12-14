import { useCallback, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import JsonLd from "../components/JsonLd";
import ProductCard from "../components/ProductCard";
import ProductImage from "../components/ProductImage";
import Toast from "../components/Toast";
import { copyText } from "../lib/clipboard";
import { formatDate } from "../lib/format";
import { organizationNode } from "../lib/structuredData";
import { STORE } from "../lib/store";
import { useCatalog } from "../lib/useCatalog";
import { useDocumentMeta } from "../lib/useDocumentMeta";
import { usePosts } from "../lib/usePosts";

const ICON = "h-4 w-4 shrink-0";
const ICONS = {
  whatsapp: (
    <svg className={ICON} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2Zm0 2a8 8 0 1 1-4.1 14.9l-.3-.2-3 .8.8-3-.2-.3A8 8 0 0 1 12 4ZM9 7.8c-.2 0-.5.1-.7.3-.2.3-.9 1-.9 2.3s.9 2.6 1.1 2.8c.1.2 1.9 3 4.7 4.1.6.2 1.1.3 1.5.4.6.1 1.2.1 1.7.1.5-.1 1.6-.7 1.9-1.3.2-.6.2-1.2.2-1.3-.1-.1-.2-.2-.5-.3l-1.9-.9c-.2-.1-.4-.1-.6.1l-.9 1.1c-.1.2-.3.2-.5.1a7 7 0 0 1-3.5-3.1c-.3-.4 0-.5.1-.7l.8-.9c.1-.2.1-.4 0-.5L9.9 8.3c-.2-.4-.4-.5-.6-.5h-.3Z" />
    </svg>
  ),
  facebook: (
    <svg className={ICON} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.5 22v-8.1h2.7l.4-3.2h-3.1V8.4c0-.9.3-1.6 1.7-1.6h1.6V4.1c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.2v2.5H7.7v3.2h2.7V22h3.1Z" />
    </svg>
  ),
  x: (
    <svg className={ICON} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.5 3h3l-6.6 7.6L21.7 21h-6.1l-4.8-6.3L5.3 21h-3l7.1-8.1L2.5 3h6.2l4.3 5.7L17.5 3Zm-1.1 16.2h1.7L7.7 4.7H5.9l10.5 14.5Z" />
    </svg>
  ),
  link: (
    <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </svg>
  ),
};

function ShareButtons({ post, url }) {
  const [toast, setToast] = useState(null);
  const toastId = useRef(0);
  const closeToast = useCallback(() => setToast(null), []);
  const notify = useCallback((message) => setToast({ id: ++toastId.current, message }), []);
  const text = encodeURIComponent(post.title);
  const link = encodeURIComponent(url);
  const links = [
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${text}%20${link}` },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${link}` },
    { id: "x", label: "X", href: `https://twitter.com/intent/tweet?url=${link}&text=${text}` },
  ];

  const copy = async () => {
    const ok = await copyText(url);
    notify(ok ? "Link copiado!" : "Não foi possível copiar automaticamente. Copie o link pela barra de endereço do navegador.");
  };

  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {links.map((item) => (
          <li key={item.id}>
            <a
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-azul-marinho ring-1 ring-black/10 transition hover:bg-fundo"
            >
              {ICONS[item.id]}
              {item.label}
            </a>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-2 rounded-lg bg-azul-vibrante px-4 py-2.5 text-sm font-bold text-white transition hover:bg-azul-claro"
          >
            {ICONS.link}
            Copiar link
          </button>
        </li>
      </ul>
      <Toast toast={toast} onClose={closeToast} />
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mt-8 space-y-6" aria-busy="true" aria-label="Carregando notícia">
      <div className="h-4 w-40 animate-pulse rounded bg-white" />
      <div className="h-10 w-full animate-pulse rounded bg-white" />
      <div className="h-4 w-2/3 animate-pulse rounded bg-white" />
      <div className="aspect-[4/3] animate-pulse rounded-xl bg-white" />
    </div>
  );
}

function Check() {
  return (
    <svg className="mt-0.5 h-4 w-4 shrink-0 text-selo-verde" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12 5 5L20 7" />
    </svg>
  );
}

export default function BlogPost() {
  const { slug } = useParams();
  const { status, posts = [] } = usePosts();
  const { status: catalogStatus, products = [] } = useCatalog();
  const post = posts.find((p) => p.slug === slug);
  const others = useMemo(() => posts.filter((p) => p.slug !== slug).slice(0, 3), [posts, slug]);
  const items = useMemo(() => {
    const bySlug = new Map(products.map((p) => [p.slug, p]));
    return (post?.products ?? []).map((s) => bySlug.get(s)).filter(Boolean);
  }, [products, post]);

  const url = post ? `${STORE.url}/blog/${post.slug}` : undefined;
  const shareUrl = `${window.location.origin}/blog/${post?.slug ?? ""}`;
  useDocumentMeta(post?.title, post?.subtitle?.slice(0, 160), { url, image: post?.image, type: "article" });

  const jsonLd = useMemo(
    () =>
      post
        ? {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: post.title,
            description: post.subtitle,
            image: [post.image],
            datePublished: post.date,
            dateModified: post.updated ?? post.date,
            articleSection: post.category,
            inLanguage: "pt-BR",
            author: organizationNode({ url: STORE.url }),
            publisher: organizationNode({ logo: { "@type": "ImageObject", url: `${STORE.url}/brand/logo-512.webp` } }),
            mainEntityOfPage: { "@type": "WebPage", "@id": url },
          }
        : null,
    [post, url],
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <JsonLd data={jsonLd} />
      <nav aria-label="Breadcrumb" className="text-xs text-azul-logo">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link to="/" className="font-semibold text-azul-vibrante hover:underline">
              Início
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li>
            <Link to="/blog" className="hover:underline">
              Blog
            </Link>
          </li>
          {post && (
            <>
              <li aria-hidden="true">›</li>
              <li aria-current="page" className="max-w-[16rem] truncate">
                {post.title}
              </li>
            </>
          )}
        </ol>
      </nav>

      {status === "loading" && <Skeleton />}
      {status === "error" && (
        <div className="mt-8 rounded-xl bg-white px-6 py-16 text-center shadow-sm ring-1 ring-black/5">
          <p className="text-lg font-semibold text-azul-marinho">Não foi possível carregar o blog.</p>
          <Link to="/blog" className="mt-4 inline-block font-semibold text-azul-vibrante hover:underline">
            Voltar para o blog
          </Link>
        </div>
      )}
      {status === "ready" && !post && (
        <div className="mt-12 text-center">
          <h1 className="text-2xl font-black text-azul-marinho">Notícia não encontrada</h1>
          <Link to="/blog" className="mt-4 inline-block font-semibold text-azul-vibrante hover:underline">
            Voltar para o blog
          </Link>
        </div>
      )}

      {status === "ready" && post && (
        <article>
          <header className="mt-6">
            <p className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-azul-vibrante/10 px-2.5 py-1 font-bold text-azul-vibrante">{post.category}</span>
              <time dateTime={post.date} className="font-medium text-azul-logo">
                {formatDate(post.date)}
              </time>
            </p>
            <h1 className="mt-3 text-3xl font-black leading-tight text-azul-marinho sm:text-4xl">{post.title}</h1>
            <p className="mt-3 text-lg leading-relaxed text-azul-logo">{post.subtitle}</p>
            <p className="mt-3 text-xs text-azul-logo">
              Por <strong className="font-semibold text-azul-marinho">{STORE.name}</strong>
              {post.updated && post.updated !== post.date && ` • atualizado em ${formatDate(post.updated)}`}
            </p>
          </header>

          {post.highlights?.length > 0 && (
            <section aria-labelledby="destaques-do-produto" className="mt-6 rounded-xl bg-white p-5 ring-1 ring-black/5">
              <h2 id="destaques-do-produto" className="text-lg font-bold text-azul-marinho">
                Destaques do produto
              </h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {post.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm leading-relaxed text-azul-logo">
                    <Check />
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <figure className="mt-6 overflow-hidden rounded-xl bg-white p-4 ring-1 ring-black/5">
            <ProductImage image={post.image} alt={post.title} size={960} loading="eager" fetchPriority="high" className="aspect-[4/3] w-full object-contain" />
            <figcaption className="sr-only">Imagem de destaque: {post.title}</figcaption>
          </figure>

          {post.video && (
            <video
              controls
              muted
              playsInline
              preload="none"
              poster={post.image}
              aria-label={`Vídeo: ${post.title}`}
              className="mt-4 aspect-video w-full rounded-xl bg-black"
            >
              <source src={post.video} type="video/mp4" />
            </video>
          )}

          <div className="mt-8 space-y-5 leading-relaxed text-azul-logo">
            {post.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>

          {items.length > 0 && (
            <section aria-labelledby="produtos-da-noticia" className="mt-10 rounded-xl bg-white p-5 ring-1 ring-black/5">
              <h2 id="produtos-da-noticia" className="text-xl font-bold text-azul-marinho">
                Produtos desta notícia
              </h2>
              <p className="mt-1 text-sm text-azul-logo">Preços com 5% OFF no Pix ou Cripto e frete grátis para todo o Brasil.</p>
              <div className={`mt-4 grid grid-cols-2 gap-3 sm:gap-4 ${items.length >= 4 ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
                {items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            </section>
          )}
          {catalogStatus !== "ready" && post.products?.length > 0 && (
            <div className="mt-10 h-40 animate-pulse rounded-xl bg-white" aria-busy="true" aria-label="Carregando produtos" />
          )}

          {post.tags?.length > 0 && (
            <ul aria-label="Tags" className="mt-10 flex flex-wrap gap-2">
              {post.tags.map((tag) => (
                <li key={tag}>
                  <Link to={`/?q=${encodeURIComponent(tag)}`} className="inline-block rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-azul-vibrante ring-1 ring-black/10 transition hover:bg-fundo">
                    {tag}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>
      )}

      {status === "ready" && post && (
        <>
          <section aria-labelledby="compartilhe" className="mt-10">
            <h2 id="compartilhe" className="text-xl font-bold text-azul-marinho">
              Compartilhe esta notícia
            </h2>
            <div className="mt-4">
              <ShareButtons post={post} url={shareUrl} />
            </div>
          </section>

          {others.length > 0 && (
            <section aria-labelledby="leia-tambem" className="mt-10">
              <h2 id="leia-tambem" className="text-xl font-bold text-azul-marinho">
                Leia também
              </h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-3">
                {others.map((other) => (
                  <li key={other.slug}>
                    <Link to={`/blog/${other.slug}`} className="group flex h-full gap-3 rounded-xl bg-white p-3 ring-1 ring-black/5 transition hover:shadow-md">
                      <div className="aspect-square w-20 shrink-0 overflow-hidden rounded-lg bg-white">
                        <ProductImage image={other.image} alt="" size={200} className="h-full w-full object-contain" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-azul-vibrante">{other.category}</p>
                        <h3 className="mt-1 line-clamp-3 text-sm font-semibold leading-snug text-azul-marinho group-hover:underline">{other.title}</h3>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
