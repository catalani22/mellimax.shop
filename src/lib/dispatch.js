import { onlyDigits } from "./documents.js";

const NO_COMPLEMENT = "Sem complemento";

const text = (value) => String(value ?? "").trim();
const join = (parts, separator) => parts.map(text).filter(Boolean).join(separator);

export const CHECKLIST = [
  { key: "cart", label: "Carrinho AliExpress vazio" },
  { key: "origin", label: "Origem BR/CN conferida" },
  { key: "address", label: "Endereço/Complemento/CPF batendo 100%" },
  { key: "paid", label: "Pix pago" },
];

export const emptyChecks = () => Object.fromEntries(CHECKLIST.map((item) => [item.key, false]));

export function dispatchFields(shipping = {}) {
  const complement = text(shipping.complement);
  const birth = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(shipping.birthDate));
  return [
    { key: "name", label: "Nome Completo", value: text(shipping.fullName) },
    { key: "cpf", label: "CPF", value: onlyDigits(shipping.cpf) },
    { key: "birthDate", label: "Data de Nascimento", value: birth ? `${birth[3]}/${birth[2]}/${birth[1]}` : "" },
    { key: "phone", label: "Telefone", value: onlyDigits(shipping.phone) },
    { key: "cep", label: "CEP", value: onlyDigits(shipping.cep) },
    { key: "street", label: "Endereço + Número", value: join([shipping.street, shipping.number], ", ") },
    {
      key: "complement",
      label: "Complemento",
      value: complement === NO_COMPLEMENT ? "" : complement,
      empty: complement === NO_COMPLEMENT ? NO_COMPLEMENT : "Não informado",
    },
    { key: "neighborhood", label: "Bairro", value: text(shipping.neighborhood) },
    { key: "city", label: "Cidade/UF", value: join([shipping.city, shipping.state], "/") },
  ];
}

export function readyToShip(order, checks, form) {
  if (order?.status !== "paid") return false;
  if (!CHECKLIST.every((item) => checks?.[item.key] === true)) return false;
  return text(form?.trackingCode).length >= 3 && text(form?.carrier).length >= 2;
}

export const originLabel = (origin) => (origin === "CN" ? "China (importação)" : origin === "BR" ? "Brasil" : "Não informada");

export const EXTENSION_FLAG = "mellimaxDispatch";
export const EXTENSION_READY_EVENT = "mellimax:extension-ready";
export const DISPATCH_EVENT = "mellimax:dispatch";
export const DISPATCH_RESULT_EVENT = "mellimax:dispatch-saved";

export function dispatchData(order) {
  const shipping = order?.customer ?? {};
  const complement = text(shipping.complement);
  return {
    orderId: order?.id,
    name: text(shipping.fullName),
    cpf: onlyDigits(shipping.cpf),
    phone: onlyDigits(shipping.phone),
    cep: onlyDigits(shipping.cep),
    street: text(shipping.street),
    number: text(shipping.number),
    complement: complement === NO_COMPLEMENT ? "" : complement,
    neighborhood: text(shipping.neighborhood),
    city: text(shipping.city),
    state: text(shipping.state).toUpperCase(),
    items: (order?.items ?? []).map((item) => ({ sku: item.sku, qty: item.qty, title: item.title, supplierUrl: item.supplierUrl ?? "" })),
  };
}

export function dispatchAttributes(order) {
  const data = dispatchData(order);
  return {
    "data-dispatch-order": String(data.orderId ?? ""),
    "data-dispatch-name": data.name,
    "data-dispatch-cpf": data.cpf,
    "data-dispatch-phone": data.phone,
    "data-dispatch-cep": data.cep,
    "data-dispatch-street": data.street,
    "data-dispatch-number": data.number,
    "data-dispatch-complement": data.complement,
    "data-dispatch-neighborhood": data.neighborhood,
    "data-dispatch-city": data.city,
    "data-dispatch-state": data.state,
  };
}

export const hasDispatchExtension = () => typeof document === "object" && document.documentElement?.dataset?.[EXTENSION_FLAG] === "1";

export function sendOrderToExtension(payload) {
  if (!hasDispatchExtension()) return false;
  document.dispatchEvent(new CustomEvent(DISPATCH_EVENT, { detail: JSON.stringify(payload) }));
  return true;
}

export function onDispatchResult(handler) {
  const listener = (event) => {
    let result = null;
    try {
      result = JSON.parse(String(event.detail ?? ""));
    } catch {
      result = null;
    }
    if (result) handler(result);
  };
  document.addEventListener(DISPATCH_RESULT_EVENT, listener);
  return () => document.removeEventListener(DISPATCH_RESULT_EVENT, listener);
}

export function sendDispatchToExtension(payload, { timeout = 2500 } = {}) {
  if (!hasDispatchExtension()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      off();
      resolve(null);
    }, timeout);
    const off = onDispatchResult((result) => {
      clearTimeout(timer);
      off();
      resolve(result);
    });
    sendOrderToExtension(payload);
  });
}

export const CARRIERS = ["J&T Express", "Correios", "Cainiao", "Shopee Xpress", "DHL", "FedEx", "UPS", "Flash Express", "Anjun"];
