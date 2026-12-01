import { Link, useParams } from "react-router-dom";
import { formatBRL } from "../lib/format";
import { productImage } from "../lib/images";
import { useCatalog } from "../lib/useCatalog";

export default function Product() {
  const { slug } = useParams();
  const { status, products = [] } = useCatalog();
  const product = products.find((p) => p.slug === slug);

  if (status === "loading") {
    return <main className="mx-auto max-w-7xl px-4 py-20 text-center text-azul-logo">Carregando produto…</main>;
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

  return (
    <main className="mx-auto grid max-w-7xl gap-8 px-4 py-10 md:grid-cols-2">
      <img
        src={productImage(product.images[0], 960)}
        alt={product.title}
        width="960"
        height="960"
        decoding="async"
        referrerPolicy="no-referrer"
        className="aspect-square w-full rounded-xl bg-white object-cover shadow-sm ring-1 ring-black/5"
      />
      <div>
        <Link to="/" className="text-sm font-semibold text-azul-vibrante hover:underline">
          ← Voltar para a loja
        </Link>
        <h1 className="mt-3 text-2xl font-black text-azul-marinho sm:text-3xl">{product.title}</h1>
        <p className="mt-1 text-sm text-azul-logo">{product.category}</p>
        <p className="mt-6 text-3xl font-extrabold text-azul-marinho">{formatBRL(product.price_brl)}</p>
        <p className="mt-1 text-sm font-semibold text-selo-verde">
          {formatBRL(product.pix_price_brl)} no Pix ou Cripto (5% OFF)
        </p>
        <p className="mt-1 text-sm text-azul-logo">Envio: {product.delivery_days}</p>
      </div>
    </main>
  );
}
