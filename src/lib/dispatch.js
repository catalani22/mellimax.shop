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

export const CARRIERS = ["J&T Express", "Correios", "Cainiao", "Shopee Xpress", "DHL", "FedEx", "UPS", "Flash Express", "Anjun"];
