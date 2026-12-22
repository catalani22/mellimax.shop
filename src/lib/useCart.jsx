import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CART_KEY, addToCart, cartCount, cartSubtotal, readCart, removeFromCart, setCartQty, updateCartPrices, writeCart } from "./cart";

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, setItems] = useState(readCart);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    writeCart(items);
  }, [items]);

  useEffect(() => {
    const sync = (event) => {
      if (event.key === CART_KEY) setItems(readCart());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const add = useCallback((product, qty = 1, variant = null) => setItems((current) => addToCart(current, product, qty, variant)), []);
  const setQty = useCallback((id, qty) => setItems((current) => setCartQty(current, id, qty)), []);
  const remove = useCallback((id) => setItems((current) => removeFromCart(current, id)), []);
  const clear = useCallback(() => setItems([]), []);
  const reprice = useCallback((lines) => setItems((current) => updateCartPrices(current, lines)), []);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const value = useMemo(
    () => ({ items, count: cartCount(items), subtotal: cartSubtotal(items), add, setQty, remove, clear, reprice, drawerOpen, openDrawer, closeDrawer }),
    [items, add, setQty, remove, clear, reprice, drawerOpen, openDrawer, closeDrawer],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart precisa estar dentro de CartProvider");
  return context;
}
