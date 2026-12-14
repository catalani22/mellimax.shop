import { onlyDigits } from "./documents.js";

export const COMPANY = Object.freeze({
  brandName: "MeLLi Max Shop",
  legalName: "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA",
  cnpj: "",
  fiscalAddress: "",
  supportEmail: "suporte@mellimax.shop",
  supportWhatsapp: "",
});

export const formatCnpj = (value) => {
  const digits = onlyDigits(value);
  if (digits.length !== 14) return String(value ?? "").trim();
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
};

export const whatsappLink = (value) => {
  const digits = onlyDigits(value);
  return digits.length >= 10 && digits.length <= 13 ? `https://wa.me/${digits}` : "";
};

export function companyLines(company = COMPANY) {
  return [
    { key: "legalName", label: "Razão social", value: String(company.legalName ?? "").trim() },
    { key: "cnpj", label: "CNPJ", value: company.cnpj ? formatCnpj(company.cnpj) : "" },
    { key: "fiscalAddress", label: "Endereço fiscal", value: String(company.fiscalAddress ?? "").trim() },
  ].filter((line) => line.value);
}

export function supportContacts(company = COMPANY) {
  const whatsapp = whatsappLink(company.supportWhatsapp);
  return [
    { key: "email", label: "E-mail", value: String(company.supportEmail ?? "").trim(), href: company.supportEmail ? `mailto:${company.supportEmail}` : "" },
    { key: "whatsapp", label: "WhatsApp", value: company.supportWhatsapp ? `+${onlyDigits(company.supportWhatsapp)}` : "", href: whatsapp },
  ].filter((contact) => contact.value && contact.href);
}
