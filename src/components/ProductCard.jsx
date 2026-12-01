import { useState } from "react";
import { Link } from "react-router-dom";
import { formatBRL } from "../lib/format";
import { productImage } from "../lib/images";

const ORIGIN = {
  BR: { label: "Envio Brasil • 4–8 dias úteis", className: "bg-selo-verde" },
  CN: { label: "Importação Direta • 12–22 dias úteis", className: "bg-selo-vermelho" },
};

function CardImage({ image, alt }) {
  const [src, setSrc] = useState(() => productImage(image));
  const [failed, setFailed] = useState(false);

  if (failed) return <div className="h-full w-full" />;

  return (
    <img
      src={src}
      alt={alt}
      width="640"
      height="640"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => (src !== image ? setSrc(image) : setFailed(true))}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
    />
  );
}

export default function ProductCard({ product }) {
  const origin = ORIGIN[product.origin_badge] ?? ORIGIN.CN;

  return (
    <Link
      to={`/produto/${product.slug}`}
      aria-label={`${product.title} — ${formatBRL(product.price_brl)}`}
      className="group flex h-full flex-col overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-square overflow-hidden bg-fundo">
        <CardImage image={product.images[0]} alt={product.title} />
        <span
          className={`absolute inset-x-0 top-0 px-2 py-1 text-center text-[11px] font-bold leading-tight text-white sm:text-xs ${origin.className}`}
        >
          {origin.label}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-5 text-azul-logo">{product.title}</h3>
        <div className="mt-auto">
          <p className="text-lg font-extrabold text-azul-marinho">{formatBRL(product.price_brl)}</p>
          <p className="text-xs font-semibold text-selo-verde">
            {formatBRL(product.pix_price_brl)} no Pix ou Cripto (5% OFF)
          </p>
        </div>
      </div>
    </Link>
  );
}
