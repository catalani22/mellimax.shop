import test from "node:test";
import assert from "node:assert/strict";
import { CART_KEY, MAX_ITEMS, MAX_QTY, addToCart, cartCount, cartSubtotal, deliveryWindow, readCart, removeFromCart, setCartQty, updateCartPrices, withCatalog, writeCart } from "../../src/lib/cart.js";

const storage = () => {
  const map = new Map();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key), map };
};
const product = (id, price, origin = "BR") => ({ id, slug: `produto-${id}`, title: `Produto ${id}`, price_brl: price, images: [`https://img.example/${id}.jpg`], origin_badge: origin });

test("cart: leitura ignora armazenamento vazio ou corrompido", () => {
  const empty = storage();
  assert.deepEqual(readCart(empty), []);
  empty.setItem(CART_KEY, "{nao e json");
  assert.deepEqual(readCart(empty), []);
  empty.setItem(CART_KEY, JSON.stringify({ id: 1 }));
  assert.deepEqual(readCart(empty), []);
  empty.setItem(CART_KEY, JSON.stringify([{ id: 1, slug: "a", title: "A", price: 10, qty: 2 }, { id: "x", slug: "b", title: "B", price: 10, qty: 1 }, null, { id: 2, slug: "c", title: "C", price: "caro", qty: 1 }]));
  assert.deepEqual(readCart(empty).map((item) => item.id), [1]);
});

test("cart: escrita persiste e limpa o armazenamento quando fica vazio", () => {
  const store = storage();
  const items = addToCart([], product(1, 79.9));
  writeCart(items, store);
  assert.deepEqual(readCart(store), items);
  writeCart([], store);
  assert.equal(store.getItem(CART_KEY), null);
  const broken = { getItem() { throw new Error("bloqueado"); }, setItem() { throw new Error("bloqueado"); }, removeItem() { throw new Error("bloqueado"); } };
  assert.doesNotThrow(() => writeCart(items, broken));
  assert.deepEqual(readCart(broken), []);
});

test("cart: adicionar guarda um retrato do produto e soma quantidades repetidas", () => {
  const item = addToCart([], product(7, 96.8, "CN"))[0];
  assert.deepEqual(item, { id: 7, slug: "produto-7", title: "Produto 7", price: 96.8, image: "https://img.example/7.jpg", origin: "CN", qty: 1 });
  const twice = addToCart([item], product(7, 96.8), 2);
  assert.equal(twice.length, 1);
  assert.equal(twice[0].qty, 3);
  const refreshed = addToCart(twice, { ...product(7, 100), title: "Nome novo", images: ["https://img.example/novo.jpg"] });
  assert.equal(refreshed[0].price, 100);
  assert.equal(refreshed[0].title, "Nome novo");
  assert.equal(refreshed[0].image, "https://img.example/novo.jpg");
  assert.equal(refreshed[0].qty, 4);
});

test("cart: limites de 10 unidades por produto e 20 produtos diferentes", () => {
  let items = addToCart([], product(1, 79.9), 3);
  items = addToCart(items, product(1, 79.9), 50);
  assert.equal(items[0].qty, MAX_QTY);
  let many = [];
  for (let id = 2; id < MAX_ITEMS + 2; id++) many = addToCart(many, product(id, 79.9));
  assert.equal(many.length, MAX_ITEMS);
  assert.equal(addToCart(many, product(999, 79.9)).length, MAX_ITEMS);
  assert.equal(addToCart(many, product(5, 79.9)).length, MAX_ITEMS);
  assert.equal(addToCart([], product(1, 79.9), 0)[0].qty, 1);
});

test("cart: alterar quantidade, remover e contar", () => {
  const items = [addToCart([], product(1, 79.9))[0], addToCart([], product(2, 96.8))[0]];
  let next = setCartQty(items, 1, 4);
  assert.equal(next[0].qty, 4);
  assert.equal(next[1].qty, 1);
  assert.equal(setCartQty(next, 1, 99)[0].qty, MAX_QTY);
  assert.equal(setCartQty(next, 1, 2.9)[0].qty, 2);
  assert.deepEqual(setCartQty(next, 1, 0).map((item) => item.id), [2]);
  assert.deepEqual(setCartQty(next, 1, "abc").map((item) => item.id), [2]);
  assert.deepEqual(removeFromCart(next, 2).map((item) => item.id), [1]);
  assert.equal(cartCount(next), 5);
  assert.equal(cartCount([]), 0);
});

test("cart: subtotal em centavos e atualização de preços", () => {
  const items = [addToCart([], product(1, 79.9), 3)[0], addToCart([], product(2, 96.8))[0], addToCart([], product(3, 0.1), 3)[0], addToCart([], product(4, 0.2))[0]];
  assert.equal(cartSubtotal(items), 337);
  assert.equal(cartSubtotal([]), 0);
  const repriced = updateCartPrices(items, [{ productId: 2, unitPrice: 100 }, { productId: 3, unitPrice: 0 }, { productId: 9, unitPrice: 5 }]);
  assert.deepEqual(repriced.map((item) => item.price), [79.9, 100, 0.1, 0.2]);
  assert.deepEqual(updateCartPrices(items, null), items);
});

test("cart: prazo de entrega consolidado por origem", () => {
  assert.deepEqual(deliveryWindow([]), null);
  assert.deepEqual(deliveryWindow([addToCart([], product(1, 79.9))[0], addToCart([], product(2, 79.9))[0]]), [4, 8]);
  assert.deepEqual(deliveryWindow([addToCart([], product(1, 79.9))[0], addToCart([], product(2, 79.9, "CN"))[0]]), [4, 22]);
  assert.deepEqual(deliveryWindow([addToCart([], product(2, 79.9, "CN"))[0]]), [12, 22]);
});

test("cart: catálogo atualiza o retrato do item", () => {
  const item = addToCart([], product(1, 79.9))[0];
  assert.equal(withCatalog(item, null), item);
  assert.deepEqual(withCatalog(item, product(1, 89.9, "CN")), { ...item, price: 89.9, origin: "CN" });
  assert.deepEqual(withCatalog(item, { id: 1 }), item);
});

test("cart: item com variação de preço próprio (kit multi-quantidade) guarda o preço da opção e sobrevive à atualização pelo catálogo", () => {
  const base = addToCart([], product(7, 79.9));
  const two = addToCart(base, product(7, 79.9), 1, { label: "Quantidade: 2 unidades", sku: "", price: 107.9 });
  const three = addToCart(two, product(7, 79.9), 2, { label: "Quantidade: 3 unidades", sku: "", price: 135.9 });
  assert.deepEqual(three.map((item) => [item.variant?.label ?? "", item.price, item.qty]), [["", 79.9, 1], ["Quantidade: 2 unidades", 107.9, 1], ["Quantidade: 3 unidades", 135.9, 2]]);
  assert.equal(cartSubtotal(three), 459.6);
  assert.equal(addToCart(three, product(7, 80.9), 1, { label: "Quantidade: 2 unidades", sku: "" })[1].qty, 2, "mesma variação junta no mesmo item");
  assert.equal(addToCart(three, product(7, 80.9), 1, { label: "Quantidade: 2 unidades", sku: "" })[1].price, 107.9, "o preço da opção prevalece sobre o preço novo do produto");
  const refreshed = three.map((item) => withCatalog(item, product(7, 80.9)));
  assert.deepEqual(refreshed.map((item) => item.price), [80.9, 107.9, 135.9]);
  assert.deepEqual(three.map((item) => withCatalog(item, undefined).price), [79.9, 107.9, 135.9]);
  const repriced = updateCartPrices(three, [
    { productId: 7, unitPrice: 81.9, variantSku: "", variantLabel: "" },
    { productId: 7, unitPrice: 109.9, variantSku: "", variantLabel: "Quantidade: 2 unidades" },
  ]);
  assert.deepEqual(repriced.map((item) => [item.price, item.variant?.price ?? null]), [[81.9, null], [109.9, 109.9], [135.9, 135.9]], "o 409 do servidor reprecisa cada linha pela variação");
  assert.deepEqual(updateCartPrices(three, [{ productId: 7, unitPrice: 90 }]).map((item) => item.price), [90, 107.9, 135.9], "linha sem variação no aviso não mexe nas opções com preço próprio");
  assert.equal(addToCart([], product(8, 100), 1, { label: "Cor: Azul", sku: "A", price: "caro" })[0].price, 100, "preço inválido da opção cai fora");
  assert.equal(readCart({ ...storage(), getItem: () => JSON.stringify([{ id: 7, slug: "p", title: "P", price: 107.9, qty: 1, variant: { label: "Quantidade: 2 unidades", sku: "", price: 107.9 } }]) })[0].variant.price, 107.9);
});
