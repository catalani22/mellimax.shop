import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import ProductImage from "./ProductImage";
import { MAX_QTY, cartLineKey } from "../lib/cart";
import { formatBRL } from "../lib/format";
import { priceBreakdown } from "../lib/geniusRules";
import { PRIMARY } from "../lib/formStyles";
import { useDialog } from "../lib/useDialog";
import { useCart } from "../lib/useCart";

const STEP =
  "flex h-9 w-9 items-center justify-center rounded-lg text-lg font-bold leading-none text-azul-marinho transition hover:bg-azul-vibrante/10 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

export default function CartDrawer() {
  const { items, count, subtotal, setQty, remove, drawerOpen, closeDrawer } = useCart();
  const ref = useDialog(drawerOpen, closeDrawer);
  const location = useLocation();
  const navigate = useNavigate();
  const here = useRef(location);

  useEffect(() => {
    if (here.current !== location) closeDrawer();
    here.current = location;
  }, [location, closeDrawer]);

  if (!drawerOpen) return null;

  return (
    <div className="fixed inset-0 z-[70]">
      <div className="absolute inset-0 bg-azul-marinho/60" onClick={closeDrawer} aria-hidden="true" />
      <aside
        ref={ref}
        id="cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        className="drawer-right-in absolute inset-y-0 right-0 flex w-[min(24rem,92vw)] flex-col bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between bg-azul-marinho px-4 py-3 text-white">
          <h2 id="cart-title" className="text-lg font-black">
            Seu carrinho
          </h2>
          <button type="button" onClick={closeDrawer} aria-label="Fechar carrinho" className="rounded-full p-2 transition-colors hover:bg-white/10">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="m6 6 12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <p className="text-lg font-bold text-azul-marinho">Seu carrinho está vazio.</p>
            <p className="text-sm leading-relaxed text-azul-logo">Adicione produtos clicando em "Adicionar ao carrinho" ou "Comprar agora".</p>
            <Link to="/" onClick={closeDrawer} className={`${PRIMARY} inline-flex`}>
              Ver produtos
            </Link>
          </div>
        ) : (
          <>
            <p className="sr-only" role="status" aria-live="polite">
              {count} {count === 1 ? "item" : "itens"} no carrinho
            </p>
            <ul className="flex-1 divide-y divide-gray-100 overflow-y-auto px-4" aria-label="Itens do carrinho">
              {items.map((item) => (
                <li key={cartLineKey(item)} data-cart-item={item.id} data-cart-variant={item.variant?.label ?? ""} className="flex gap-3 py-4">
                  <Link
                    to={`/produto/${item.slug}`}
                    onClick={closeDrawer}
                    tabIndex={-1}
                    aria-hidden="true"
                    className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-fundo"
                  >
                    <ProductImage image={item.image} alt="" size={160} className="h-full w-full object-contain" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link to={`/produto/${item.slug}`} onClick={closeDrawer} className="line-clamp-2 text-sm font-semibold leading-5 text-azul-marinho hover:underline">
                      {item.title}
                    </Link>
                    {item.variant?.label && <p data-cart-variant-label className="mt-0.5 text-xs font-semibold text-azul-logo">{item.variant.label}</p>}
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <div className="flex items-center rounded-lg ring-1 ring-gray-300" role="group" aria-label={`Quantidade de ${item.title}`}>
                        <button
                          type="button"
                          data-action="decrease"
                          aria-label={`Diminuir ${item.title}`}
                          disabled={item.qty <= 1}
                          onClick={() => setQty(cartLineKey(item), item.qty - 1)}
                          className={STEP}
                        >
                          −
                        </button>
                        <span className="w-8 text-center text-sm font-bold tabular-nums text-azul-marinho" aria-live="polite">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          data-action="increase"
                          aria-label={`Aumentar ${item.title}`}
                          disabled={item.qty >= MAX_QTY}
                          onClick={() => setQty(cartLineKey(item), item.qty + 1)}
                          className={STEP}
                        >
                          +
                        </button>
                      </div>
                      <p className="text-sm font-bold tabular-nums text-azul-marinho">{formatBRL(item.price * item.qty)}</p>
                    </div>
                    <button
                      type="button"
                      data-action="remove"
                      onClick={() => remove(cartLineKey(item))}
                      className="mt-1 text-xs font-semibold text-azul-logo underline hover:text-selo-vermelho"
                    >
                      Remover do carrinho
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <footer className="border-t border-gray-200 px-4 py-4">
              <p className="flex items-baseline justify-between text-base font-black text-azul-marinho">
                <span>
                  Subtotal ({count} {count === 1 ? "item" : "itens"})
                </span>
                <span className="tabular-nums">{formatBRL(subtotal)}</span>
              </p>
              <p id="cart-pix" className="mt-1 text-xs font-bold text-selo-verde">
                {formatBRL(priceBreakdown(subtotal, { method: "pix_cora" }).total)} no Pix ou Cripto (5% OFF)
              </p>
              <p className="mt-1 text-xs leading-relaxed text-azul-logo">Frete grátis para todo o Brasil. Seu cupom Genius, se tiver, é aplicado no checkout.</p>
              <button
                type="button"
                id="cart-checkout"
                onClick={() => {
                  closeDrawer();
                  navigate("/checkout");
                }}
                className={`${PRIMARY} mt-4 w-full`}
              >
                Fechar pedido
              </button>
              <button type="button" onClick={closeDrawer} className="mt-2 w-full rounded-lg py-2 text-sm font-bold text-azul-logo hover:underline">
                Continuar comprando
              </button>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
