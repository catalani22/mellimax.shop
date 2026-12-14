(function (root) {
  "use strict";
  const HOSTS = root.MelliMaxDispatch?.HOSTS ?? { store: [], supplier: [] };
  const STATES = {
    AC: "Acre",
    AL: "Alagoas",
    AP: "Amapá",
    AM: "Amazonas",
    BA: "Bahia",
    CE: "Ceará",
    DF: "Distrito Federal",
    ES: "Espírito Santo",
    GO: "Goiás",
    MA: "Maranhão",
    MT: "Mato Grosso",
    MS: "Mato Grosso do Sul",
    MG: "Minas Gerais",
    PA: "Pará",
    PB: "Paraíba",
    PR: "Paraná",
    PE: "Pernambuco",
    PI: "Piauí",
    RJ: "Rio de Janeiro",
    RN: "Rio Grande do Norte",
    RS: "Rio Grande do Sul",
    RO: "Rondônia",
    RR: "Roraima",
    SC: "Santa Catarina",
    SP: "São Paulo",
    SE: "Sergipe",
    TO: "Tocantins",
  };

  const onlyDigits = (value) => String(value ?? "").replace(/\D/g, "");
  const fold = (value) =>
    String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const cleanText = (value, max = 120) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

  const normalizeCpf = (value) => (onlyDigits(value).length === 11 ? onlyDigits(value) : "");
  const formatCpf = (digits) => {
    const value = onlyDigits(digits);
    return value.length === 11 ? `${value.slice(0, 3)}.${value.slice(3, 6)}.${value.slice(6, 9)}-${value.slice(9)}` : value;
  };
  const isValidCpf = (value) => {
    const cpf = onlyDigits(value);
    if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;
    const check = (length) => {
      let sum = 0;
      for (let index = 0; index < length; index++) sum += Number(cpf[index]) * (length + 1 - index);
      return (sum * 10) % 11 % 10;
    };
    return check(9) === Number(cpf[9]) && check(10) === Number(cpf[10]);
  };

  const normalizePhone = (value) => {
    let digits = onlyDigits(value);
    if (digits.length >= 12 && digits.startsWith("55")) digits = digits.slice(2);
    return digits.length === 10 || digits.length === 11 ? digits : "";
  };
  const formatPhone = (digits) => {
    const value = onlyDigits(digits);
    if (value.length === 11) return `(${value.slice(0, 2)}) ${value.slice(2, 7)}-${value.slice(7)}`;
    if (value.length === 10) return `(${value.slice(0, 2)}) ${value.slice(2, 6)}-${value.slice(6)}`;
    return value;
  };

  const normalizeCep = (value) => (onlyDigits(value).length === 8 ? onlyDigits(value) : "");
  const formatCep = (digits) => {
    const value = onlyDigits(digits);
    return value.length === 8 ? `${value.slice(0, 5)}-${value.slice(5)}` : value;
  };

  const normalizeState = (value) => {
    const raw = String(value ?? "").trim();
    const upper = raw.toUpperCase();
    if (STATES[upper]) return upper;
    const folded = fold(raw);
    const found = Object.entries(STATES).find(([, name]) => fold(name) === folded);
    return found ? found[0] : "";
  };
  const stateName = (state) => STATES[String(state ?? "").toUpperCase()] ?? "";

  const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patternCache = new Map();
  const patternToRegExp = (pattern) => {
    if (patternCache.has(pattern)) return patternCache.get(pattern);
    const match = /^(\*|https?|file|ftp):\/\/(\*|(?:\*\.)?[^/*]+)\/(.*)$/.exec(String(pattern));
    if (!match) return null;
    const host = match[2] === "*" ? "[^/]+" : match[2].startsWith("*.") ? `(?:[a-z0-9-]+\\.)*${escapeRe(match[2].slice(2))}` : escapeRe(match[2]);
    const expression = `^${match[1] === "*" ? "(?:https?|file|ftp)" : match[1]}://${host}/${match[3].split("*").map(escapeRe).join(".*")}$`;
    const regexp = new RegExp(expression, "i");
    patternCache.set(pattern, regexp);
    return regexp;
  };
  const urlMatches = (url, patterns) => {
    const value = String(url ?? "");
    return (patterns ?? []).some((pattern) => patternToRegExp(pattern)?.test(value));
  };
  const isStorePage = (url) => urlMatches(url, HOSTS.store) && /\/painel-mx(?:[/?#]|$)/.test(String(url ?? ""));
  const isSupplierUrl = (url) => /^https:\/\//i.test(String(url ?? "")) && urlMatches(url, HOSTS.supplier);

  const sanitizeOrder = (input) => {
    if (!input || typeof input !== "object") return null;
    const orderId = Number(input.orderId);
    const text = (value, max = 120) => cleanText(value, max);
    const street = text(input.street, 140);
    const number = text(input.number, 20);
    const city = text(input.city, 80);
    const state = normalizeState(input.state);
    const complement = text(input.complement, 120);
    const neighborhood = text(input.neighborhood, 80);
    const items = (Array.isArray(input.items) ? input.items : [])
      .map((item) => ({
        sku: text(item?.sku, 60),
        qty: Number(item?.qty) || 0,
        title: text(item?.title, 200),
        supplierUrl: isSupplierUrl(item?.supplierUrl) ? String(item.supplierUrl) : "",
      }))
      .filter((item) => item.sku || item.title);
    if (!Number.isInteger(orderId) || orderId <= 0) return null;
    if (!text(input.name, 120)) return null;
    const order = {
      orderId,
      name: text(input.name, 120),
      cpf: normalizeCpf(input.cpf),
      phone: normalizePhone(input.phone),
      cep: normalizeCep(input.cep),
      street,
      number,
      complement: /^(sem complemento|nao informado|não informado|-)$/i.test(complement) ? "" : complement,
      neighborhood,
      city,
      state,
      items,
      capturedAt: Number(input.capturedAt) || Date.now(),
    };
    if (!order.cep && !(order.street && order.city)) return null;
    order.streetAndNumber = [order.street, order.number].filter(Boolean).join(", ");
    order.fullAddress = [order.streetAndNumber, order.complement, order.neighborhood, [order.city, order.state].filter(Boolean).join(" — ")].filter(Boolean).join(", ");
    return order;
  };

  const fieldsOf = (order) =>
    [
      { key: "order", label: "Pedido", value: `#${order.orderId}` },
      { key: "name", label: "Nome completo", value: order.name },
      { key: "cpf", label: "CPF", value: order.cpf ? formatCpf(order.cpf) : "" },
      { key: "phone", label: "Telefone", value: order.phone ? `+55 ${formatPhone(order.phone)}` : "" },
      { key: "cep", label: "CEP", value: order.cep ? formatCep(order.cep) : "" },
      { key: "streetAndNumber", label: "Endereço", value: order.streetAndNumber },
      { key: "complement", label: "Complemento", value: order.complement },
      { key: "neighborhood", label: "Bairro", value: order.neighborhood },
      { key: "city", label: "Cidade", value: order.city },
      { key: "state", label: "Estado", value: order.state ? [order.state, stateName(order.state)].filter(Boolean).join(" — ") : "" },
      { key: "fullAddress", label: "Endereço completo", value: order.fullAddress },
    ].filter((field) => field.value);

  const FIELD_LABELS = { name: "nome", cpf: "CPF", phone: "telefone", cep: "CEP", street: "rua", number: "número", complement: "complemento", neighborhood: "bairro", city: "cidade", state: "estado" };
  const describeFill = (result) => {
    const filled = (result?.filled ?? []).length;
    const manual = (result?.manual ?? []).map((key) => FIELD_LABELS[key] ?? key);
    const head = filled === 1 ? "1 campo preenchido" : `${filled} campos preenchidos`;
    return manual.length ? `${head}. Conferir manualmente: ${manual.join(", ")}.` : `${head}. Nada ficou para conferir.`;
  };

  root.MelliMaxDispatch = Object.assign(root.MelliMaxDispatch || {}, {
    STATES: Object.freeze(STATES),
    onlyDigits,
    fold,
    cleanText,
    normalizeCpf,
    formatCpf,
    isValidCpf,
    normalizePhone,
    formatPhone,
    normalizeCep,
    formatCep,
    normalizeState,
    stateName,
    urlMatches,
    isStorePage,
    isSupplierUrl,
    sanitizeOrder,
    fieldsOf,
    describeFill,
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
