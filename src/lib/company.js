import { onlyDigits } from "./documents.js";

export const COMPANY = Object.freeze({
  brandName: "MeLLi Max Shop",
  legalName: "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA",
  cnpj: "70.543.694/0001-99",
  ie: "16911569",
  fiscalAddress: "Rua Doutor Lacerda Sobrinho, 255, Bloco 01 Apt 1201, Centro, Campos dos Goytacazes/RJ, CEP 28.010-076",
  supportEmail: "suporte@mellimax.shop",
  supportWhatsapp: "5521986271011",
  social: [
    { key: "instagram", label: "Instagram", handle: "@mellimax.shop", url: "https://www.instagram.com/mellimax.shop" },
    { key: "facebook", label: "Facebook", handle: "/mellimax.shop", url: "https://www.facebook.com/mellimax.shop" },
    { key: "tiktok", label: "TikTok", handle: "@mellimax.shop", url: "https://www.tiktok.com/@mellimax.shop" },
  ],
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
    { key: "ie", label: "Inscrição estadual (RJ)", value: String(company.ie ?? "").trim() },
    { key: "fiscalAddress", label: "Endereço fiscal", value: String(company.fiscalAddress ?? "").trim() },
  ].filter((line) => line.value);
}

export function fiscalAddressParts(value) {
  const match = /^(.*),\s*([^,]+)\/([A-Za-z]{2}),\s*CEP\s*([\d.-]+?)\s*$/.exec(String(value ?? "").trim());
  if (!match) return null;
  return { street: match[1].trim(), city: match[2].trim(), state: match[3].toUpperCase(), postalCode: match[4].replace(/\D/g, "").replace(/^(\d{5})(\d{3})$/, "$1-$2") };
}

export const formatWhatsapp = (value) => {
  const digits = onlyDigits(value);
  if (!digits) return "";
  return digits.length === 13 && digits.startsWith("55") ? `+55 ${digits.slice(2, 4)} ${digits.slice(4, 9)}-${digits.slice(9)}` : `+${digits}`;
};

export function supportContacts(company = COMPANY) {
  const whatsapp = whatsappLink(company.supportWhatsapp);
  return [
    { key: "email", label: "E-mail", value: String(company.supportEmail ?? "").trim(), href: company.supportEmail ? `mailto:${company.supportEmail}` : "" },
    { key: "whatsapp", label: "WhatsApp", value: formatWhatsapp(company.supportWhatsapp), href: whatsapp },
  ].filter((contact) => contact.value && contact.href);
}

const SOCIAL_HOSTS = /^(?:www\.)?(?:instagram\.com|facebook\.com|tiktok\.com)$/;

export function socialLinks(company = COMPANY) {
  return (Array.isArray(company?.social) ? company.social : []).filter((link) => {
    try {
      const url = new URL(String(link?.url ?? ""));
      return url.protocol === "https:" && SOCIAL_HOSTS.test(url.hostname) && url.pathname.replace(/\/$/, "").length > 1 && !url.search && !url.hash;
    } catch {
      return false;
    }
  });
}
