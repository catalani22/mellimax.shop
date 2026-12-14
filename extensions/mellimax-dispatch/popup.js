(function () {
  "use strict";
  const NS = globalThis.MelliMaxDispatch;
  const $ = (selector) => document.querySelector(selector);
  const store = () => chrome.storage.local;
  const state = { order: null, panelOrder: null, activeId: null, target: null, status: null };

  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const readStored = async () => {
    const entry = (await store().get(NS.STORAGE_KEY))[NS.STORAGE_KEY];
    if (!entry) return null;
    if (Date.now() - (Number(entry.savedAt) || 0) > NS.STORAGE_TTL_MS) {
      await store().remove(NS.STORAGE_KEY);
      return null;
    }
    return NS.sanitizeOrder(entry.order);
  };
  const writeStored = (order) => store().set({ [NS.STORAGE_KEY]: { order, savedAt: Date.now() } });
  const message = (tabId, payload) =>
    new Promise((resolve, reject) =>
      chrome.tabs.sendMessage(tabId, payload, (response) => (chrome.runtime.lastError ? reject(new Error("sem resposta da aba")) : resolve(response))),
    );
  const activeTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0] ?? null;
  const supplierTabs = async () => {
    try {
      return await chrome.tabs.query({ url: [...NS.HOSTS.supplier] });
    } catch {
      return [];
    }
  };

  const setStatus = (tone, text) => {
    state.status = { tone, text };
  };
  const showStatus = () => {
    const node = $("#status");
    node.className = `status${state.status ? ` ${state.status.tone}` : ""}`;
    node.textContent = state.status?.text ?? "";
  };

  async function copyText(value, button) {
    const label = button.textContent;
    try {
      await navigator.clipboard.writeText(value);
      button.textContent = "Copiado";
    } catch {
      button.textContent = "Falhou";
    }
    setTimeout(() => {
      button.textContent = label;
    }, 1600);
  }

  function render() {
    const { order } = state;
    $("#estado-vazio").hidden = Boolean(order);
    $("#estado-pedido").hidden = !order;
    if (!order) {
      showStatus();
      return;
    }
    $("#pedido-numero").textContent = `#${order.orderId}`;
    $("#pedido-salvo").textContent = `salvo às ${new Date(order.capturedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;

    const campos = $("#campos");
    campos.replaceChildren();
    for (const field of NS.fieldsOf(order)) {
      const copy = element("button", "botao", "Copiar");
      copy.type = "button";
      copy.dataset.copiar = field.key;
      copy.setAttribute("aria-label", `Copiar ${field.label}`);
      copy.addEventListener("click", () => copyText(field.value, copy));
      const item = element("li");
      item.dataset.campo = field.key;
      item.append(element("span", "rotulo", field.label), element("span", "valor", field.value), copy);
      campos.append(item);
    }

    const itens = $("#itens");
    itens.replaceChildren();
    for (const item of order.items) {
      const open = element("button", "botao", "Abrir fornecedor");
      open.type = "button";
      open.dataset.fornecedor = item.sku;
      open.disabled = !NS.isSupplierUrl(item.supplierUrl);
      open.title = item.supplierUrl ? item.supplierUrl : "Fornecedor sem link cadastrado";
      open.addEventListener("click", () => chrome.tabs.create({ url: item.supplierUrl }));
      const row = element("li");
      row.dataset.item = item.sku;
      row.append(element("p", "", `${item.qty > 1 ? `${item.qty}× ` : ""}${item.title || item.sku}`), element("p", "item-meta", `SKU ${item.sku} · Quantidade ${item.qty}`), open);
      itens.append(row);
    }

    const notice = $("#painel-aviso");
    notice.replaceChildren();
    notice.hidden = !(state.panelOrder && state.panelOrder.orderId !== order.orderId);
    if (!notice.hidden) {
      const use = element("button", "botao", "Usar este pedido");
      use.type = "button";
      use.id = "usar-painel";
      use.addEventListener("click", async () => {
        await writeStored(state.panelOrder);
        state.order = state.panelOrder;
        setStatus("ok", `Pedido #${state.order.orderId} carregado do painel.`);
        render();
      });
      notice.append(element("span", "", `Painel aberto: pedido #${state.panelOrder.orderId} selecionado.`), use);
    }

    const fill = $("#preencher");
    const current = Boolean(state.target && state.target.id === state.activeId);
    fill.textContent = current ? "Preencher endereço na aba atual" : state.target ? `Preencher na aba “${(state.target.title || "AliExpress").slice(0, 32)}”` : "Preencher endereço na aba atual";
    fill.disabled = !state.target;
    showStatus();
  }

  async function fill() {
    if (!state.target || !state.order) return;
    const button = $("#preencher");
    button.disabled = true;
    button.textContent = "Preenchendo…";
    try {
      const response = await message(state.target.id, { channel: NS.CHANNEL, type: "fill", order: state.order });
      if (response?.ok) setStatus(response.manual?.length ? "atencao" : "ok", `${NS.describeFill(response)} Confira os campos na página antes de pagar.`);
      else setStatus("erro", "Esta aba não tem o formulário de endereço do fornecedor. Abra o endereço de entrega e tente de novo.");
    } catch {
      setStatus("erro", "A aba não respondeu. Abra a página de endereço do AliExpress e tente de novo.");
    }
    render();
  }

  async function clear() {
    await store().remove(NS.STORAGE_KEY);
    state.order = null;
    setStatus("ok", "Pedido removido da extensão.");
    render();
  }

  async function init() {
    $("#preencher").addEventListener("click", fill);
    $("#limpar").addEventListener("click", clear);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes[NS.STORAGE_KEY]) return;
      readStored().then((order) => {
        state.order = order;
        render();
      });
    });

    state.order = await readStored();
    const active = await activeTab();
    state.activeId = active?.id ?? null;
    if (active?.id !== undefined && NS.isStorePage(active.url)) {
      try {
        const response = await message(active.id, { channel: NS.CHANNEL, type: "capture" });
        state.panelOrder = response?.ok ? response.order : null;
      } catch {
        state.panelOrder = null;
      }
      if (state.panelOrder && !state.order) {
        await writeStored(state.panelOrder);
        state.order = state.panelOrder;
        setStatus("ok", `Pedido #${state.order.orderId} carregado do painel.`);
      }
    }
    const tabs = await supplierTabs();
    state.target = tabs.find((tab) => tab.id === state.activeId) ?? tabs[0] ?? null;
    if (state.order && !state.target && !state.status) setStatus("", "Abra a página de endereço do AliExpress e abra a extensão de novo nela.");
    render();
  }

  document.addEventListener("DOMContentLoaded", init, { once: true });
})();
