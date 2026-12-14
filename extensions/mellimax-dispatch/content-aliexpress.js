(function () {
  "use strict";
  const NS = globalThis.MelliMaxDispatch;
  if (!NS || !NS.urlMatches(location.href, NS.HOSTS.supplier)) return;

  const CONTROL_SELECTOR = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="password"]):not([type="file"]):not([type="email"]), textarea, select, [contenteditable="true"], [role="combobox"]';
  const OPTION_SELECTOR = '[role="option"], [role="menuitem"], li, [class*="option"], [class*="item"]';
  const MENU_SELECTOR = '[role="listbox"], [role="menu"], [class*="dropdown"], [class*="popup"], [class*="select"], [class*="menu"], ul';
  const FILL_ORDER = ["cep", "street", "number", "complement", "neighborhood", "city", "state", "name", "phone", "cpf"];
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const text = (node) => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
  let toastTimer = 0;

  const visible = (element) => {
    if (!element?.isConnected) return false;
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };

  const controls = () => [...document.querySelectorAll(CONTROL_SELECTOR)].filter((element) => visible(element) && !element.disabled);

  function descriptor(element) {
    const labels = [];
    if (element.id) for (const label of document.querySelectorAll(`label[for="${CSS.escape(element.id)}"]`)) labels.push(text(label));
    const wrapper = element.closest("label");
    if (wrapper) labels.push(text(wrapper));
    const aria = element.getAttribute("aria-label");
    if (aria) labels.push(aria);
    for (const id of (element.getAttribute("aria-labelledby") ?? "").split(/\s+/)) if (id) labels.push(text(document.getElementById(id)));
    let group = "";
    for (let node = element.parentElement, depth = 0; node && depth < 5 && !group; node = node.parentElement, depth++) {
      const candidate = node.querySelector(":scope > label, :scope > [class*='label'], :scope > [class*='Label'], :scope > legend, :scope [class*='form-item-label'], :scope [class*='label-text']");
      const value = text(candidate);
      if (value && value.length <= 60) group = value;
    }
    return {
      label: labels.join(" | "),
      placeholder: element.getAttribute("placeholder") ?? "",
      autocomplete: element.getAttribute("autocomplete") ?? "",
      attrs: ["name", "id", "placeholder"].map((name) => element.getAttribute(name) ?? "").join(" "),
      group,
    };
  }

  function setValue(element, value) {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value").set;
    element.scrollIntoView({ block: "center", inline: "center" });
    element.focus({ preventScroll: true });
    if (element.isContentEditable) element.textContent = value;
    else setter.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function selectValue(select, values) {
    const wanted = values.map(NS.fold);
    const options = [...select.options];
    const option =
      options.find((item) => wanted.includes(NS.fold(text(item)))) ??
      options.find((item) => wanted.some((value) => NS.fold(text(item)).includes(value))) ??
      options.find((item) => wanted.some((value) => value.length === 2 && NS.fold(item.value) === value));
    if (!option) return false;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, option.value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  async function pickOption(trigger, values) {
    const identity = `${trigger.getAttribute("aria-label") ?? ""} ${trigger.id} ${typeof trigger.className === "string" ? trigger.className : ""}`;
    if (NS.isForbiddenText(identity) || trigger.matches("button[type='submit'], [type='submit']")) return false;
    const before = new Set([...document.querySelectorAll(OPTION_SELECTOR)].filter(visible));
    trigger.scrollIntoView({ block: "center", inline: "center" });
    trigger.focus({ preventScroll: true });
    trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window }));
    trigger.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: window }));
    trigger.click();
    const wanted = values.map(NS.fold);
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const fresh = [...document.querySelectorAll(OPTION_SELECTOR)].filter((option) => option !== trigger && visible(option) && !before.has(option) && option.closest(MENU_SELECTOR));
      const option =
        fresh.find((item) => wanted.includes(NS.fold(text(item)))) ??
        fresh.find((item) => wanted.some((value) => NS.fold(text(item)).startsWith(value) || NS.fold(text(item)).includes(value)));
      if (option) {
        if (NS.isForbiddenText(text(option))) break;
        option.scrollIntoView({ block: "center" });
        option.click();
        await sleep(250);
        return true;
      }
      await sleep(120);
    }
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return false;
  }

  function toast(message, tone = "info") {
    document.getElementById("mellimax-dispatch-toast")?.remove();
    const palette = tone === "warn" ? "#7a4f00" : tone === "error" ? "#7d1d2a" : "#0b2a5b";
    const host = document.createElement("div");
    host.id = "mellimax-dispatch-toast";
    host.style.cssText = "all:initial!important;position:fixed!important;right:16px!important;bottom:16px!important;z-index:2147483647!important;";
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>
      .box{all:initial;box-sizing:border-box;display:block;width:320px;max-width:calc(100vw - 32px);padding:12px 14px;border-radius:10px;background:${palette};color:#fff;font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28)}
      .brand{display:block;font-weight:700;font-size:11px;letter-spacing:.06em;text-transform:uppercase;opacity:.85;margin-bottom:4px}
      button{all:initial;float:right;cursor:pointer;color:#fff;opacity:.75;font:700 14px/1 system-ui,sans-serif;margin-left:8px}
    </style><div class="box" role="status" aria-live="polite"><button type="button" aria-label="Fechar">×</button><span class="brand">MeLLi Max Dispatch</span><span class="text"></span></div>`;
    shadow.querySelector(".text").textContent = message;
    shadow.querySelector("button").addEventListener("click", () => host.remove());
    document.documentElement.appendChild(host);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => host.remove(), 16000);
  }

  async function fill(order) {
    const filled = [];
    const manual = [];
    const hasNumber = controls().some((element) => NS.fieldFor(descriptor(element)) === "number");
    const values = {
      cep: [order.cep],
      street: [hasNumber || !order.number ? order.street : order.streetAndNumber],
      number: [order.number],
      complement: [order.complement],
      neighborhood: [order.neighborhood],
      city: [order.city],
      state: order.state ? [NS.stateName(order.state), order.state] : [],
      name: [order.name],
      phone: [order.phone],
      cpf: [order.cpf],
    };
    const used = new Set();
    for (const key of FILL_ORDER) {
      const candidates = values[key].filter(Boolean);
      if (!candidates.length || (key === "street" && !candidates[0]) || (key === "number" && !hasNumber)) continue;
      const target = controls().find((element) => !used.has(element) && NS.fieldFor(descriptor(element)) === key);
      if (!target) {
        manual.push(key);
        continue;
      }
      used.add(target);
      let ok = false;
      try {
        if (target instanceof HTMLSelectElement) ok = selectValue(target, candidates);
        else if (target.readOnly || target.getAttribute("role") === "combobox" || target.isContentEditable) ok = target.isContentEditable ? setValue(target, candidates[0]) : await pickOption(target, candidates);
        else ok = setValue(target, candidates[0]);
      } catch {
        ok = false;
      }
      if (ok) filled.push(key);
      else manual.push(key);
      if (key === "cep" && ok) await sleep(600);
    }
    return { filled, manual };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || message?.channel !== NS.CHANNEL || message.type !== "fill") return false;
    const order = NS.sanitizeOrder(message.order);
    if (!order) {
      sendResponse({ ok: false, error: "invalid" });
      return false;
    }
    fill(order)
      .then((result) => {
        const done = result.filled.length > 0;
        toast(`${NS.describeFill(result)} Revise os dados antes de pagar: a extensão nunca finaliza a compra.`, done ? (result.manual.length ? "warn" : "info") : "error");
        sendResponse({ ok: done, ...result });
      })
      .catch((error) => sendResponse({ ok: false, error: String(error?.message ?? error) }));
    return true;
  });
})();
