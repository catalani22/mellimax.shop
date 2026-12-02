import { Link } from "react-router-dom";
import ProductImage from "../components/ProductImage";
import { formatDate } from "../lib/format";
import { STORE } from "../lib/store";
import { useDocumentMeta } from "../lib/useDocumentMeta";
import { usePosts } from "../lib/usePosts";

const DESCRIPTION =
  "Notícias, novidades e achados do catálogo da MeLLi Max Shop: tecnologia, casa, cozinha e presentes com frete grátis e 5% OFF no Pix ou Cripto.";

function PostCard({ post, featured = false }) {
  return (
    <Link
      to={`/blog/${post.slug}`}
      className={`group flex h-full flex-col overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-lg ${
        featured ? "sm:flex-row" : ""
      }`}
    >
      <div className={`shrink-0 overflow-hidden bg-white ${featured ? "aspect-[4/3] sm:aspect-auto sm:w-1/2" : "aspect-[4/3]"}`}>
        <ProductImage
          image={post.image}
          alt=""
          size={640}
          className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-105"
        />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4 sm:p-5">
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-azul-vibrante/10 px-2.5 py-1 font-bold text-azul-vibrante">{post.category}</span>
          <time dateTime={post.date} className="text-azul-logo">
            {formatDate(post.date)}
          </time>
        </p>
        <h2 className={`font-black leading-tight text-azul-marinho ${featured ? "text-xl sm:text-2xl" : "text-base"}`}>{post.title}</h2>
        <p className="line-clamp-3 text-sm leading-relaxed text-azul-logo">{post.subtitle}</p>
      </div>
    </Link>
  );
}

function SkeletonGrid() {
  return (
    <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5">
          <div className="aspect-[4/3] animate-pulse bg-fundo" />
          <div className="space-y-2 p-4">
            <div className="h-4 w-1/2 animate-pulse rounded bg-fundo" />
            <div className="h-4 w-full animate-pulse rounded bg-fundo" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-fundo" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Blog() {
  const { status, posts = [], retry } = usePosts();
  useDocumentMeta("Blog da MeLLi Max Shop", DESCRIPTION, { url: `${STORE.url}/blog`, type: "website" });

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="text-xs text-azul-logo">
        <Link to="/" className="font-semibold text-azul-vibrante hover:underline">
          Início
        </Link>
        <span aria-hidden="true"> › </span>
        <span aria-current="page">Blog</span>
      </nav>
      <h1 className="mt-3 text-3xl font-black text-azul-marinho">Blog da MeLLi Max Shop</h1>
      <p className="mt-3 max-w-2xl leading-relaxed text-azul-logo">
        Notícias, novidades e achados do nosso catálogo, com frete grátis para todo o Brasil e 5% OFF no Pix ou Cripto.
      </p>

      {status === "loading" && <SkeletonGrid />}
      {status === "error" && (
        <div className="mt-8 rounded-xl bg-white px-6 py-16 text-center shadow-sm ring-1 ring-black/5">
          <p className="text-lg font-semibold text-azul-marinho">Não foi possível carregar o blog.</p>
          <button type="button" onClick={retry} className="mt-4 rounded-lg bg-azul-vibrante px-5 py-2.5 text-sm font-semibold text-white hover:bg-azul-claro">
            Tentar novamente
          </button>
        </div>
      )}

      {status === "ready" && (
        <>
          {posts[0] && (
            <div className="mt-8">
              <PostCard post={posts[0]} featured />
            </div>
          )}
          {posts.length > 1 && (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {posts.slice(1).map((post) => (
                <PostCard key={post.slug} post={post} />
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
