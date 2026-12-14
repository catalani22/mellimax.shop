(function () {
  "use strict";
  const NS = globalThis.MelliMaxDispatch;
  if (!NS || !NS.isStorePage(location.href)) return;

  const read = (element, name) => element?.getAttribute(`data-dispatch-${name}`) ?? "";

  function captureOrder() {
    const card = document.querySelector("#dispatch-card[data-dispatch-order]");
    if (!card) return null;
    return NS.sanitizeOrder({
      orderId: Number(read(card, "order")),
      name: read(card, "name"),
      cpf: read(card, "cpf"),
      phone: read(card, "phone"),
      cep: read(card, "cep"),
      street: read(card, "street"),
      number: read(card, "number"),
      complement: read(card, "complement"),
      neighborhood: read(card, "neighborhood"),
      city: read(card, "city"),
      state: read(card, "state"),
      items: [...card.querySelectorAll("[data-dispatch-item]")].map((item) => ({
        sku: read(item, "sku"),
        qty: Number(read(item, "qty")),
        title: read(item, "title"),
        supplierUrl: read(item, "supplier-url"),
      })),
    });
  }

  const save = (order) => chrome.storage.local.set({ [NS.STORAGE_KEY]: { order, savedAt: Date.now() } });
  const reply = (payload) => document.dispatchEvent(new CustomEvent("mellimax:dispatch-saved", { detail: JSON.stringify(payload) }));

  document.addEventListener("mellimax:dispatch", (event) => {
    let order = null;
    try {
      order = NS.sanitizeOrder(JSON.parse(String(event.detail ?? "")));
    } catch {
      order = null;
    }
    if (!order) {
      reply({ ok: false, error: "invalid" });
      return;
    }
    save(order).then(() => reply({ ok: true, orderId: order.orderId }), () => reply({ ok: false, error: "storage" }));
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || message?.channel !== NS.CHANNEL) return false;
    if (message.type === "capture") {
      sendResponse({ ok: true, order: captureOrder() });
      return false;
    }
    if (message.type === "store") {
      const order = NS.sanitizeOrder(message.order);
      if (!order) {
        sendResponse({ ok: false, error: "invalid" });
        return false;
      }
      save(order).then(() => sendResponse({ ok: true, orderId: order.orderId }), () => sendResponse({ ok: false, error: "storage" }));
      return true;
    }
    return false;
  });

  document.documentElement.dataset.mellimaxDispatch = "1";
  document.dispatchEvent(new CustomEvent("mellimax:extension-ready"));
})();
