import { Link } from "react-router-dom";
import { formatBRL } from "../lib/format";
import { pixPrice } from "../lib/geniusRules";
import { originOf } from "../lib/origin";
import ProductImage from "./ProductImage";

export default function ProductCard({ product }) {
  const origin = originOf(product.origin_badge);

  return (
    <Link
      to={`/produto/${product.slug}`}
      aria-label={`${product.title} — ${formatBRL(product.price_brl)}`}
      className="group flex h-full flex-col overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-square overflow-hidden bg-fundo">
        <ProductImage
          key={product.images[0]}
          image={product.images[0]}
          alt={product.title}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <span
          className={`absolute inset-x-0 top-0 flex min-h-10 items-center justify-center px-2 py-1.5 text-center text-[11px] font-bold leading-[1.25] text-balance text-white sm:min-h-11 sm:text-xs ${origin.className}`}
        >
          {origin.short}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-5 text-azul-logo">{product.title}</h3>
        <div className="mt-auto">
          <p className="text-lg font-extrabold text-azul-marinho">{formatBRL(product.price_brl)}</p>
          <p className="text-xs font-semibold text-selo-verde">
            {formatBRL(pixPrice(product.price_brl))} no Pix ou Cripto (5% OFF)
          </p>
        </div>
      </div>
    </Link>
  );
}
