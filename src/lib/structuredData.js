import { onlyDigits } from "./documents.js";
import { COMPANY, fiscalAddressParts, socialLinks } from "./company.js";
import { productImage } from "./images.js";
import { originFor } from "./origin.js";
import { STORE } from "./store.js";

export const RETURN_DAYS = 7;
export const HANDLING_DAYS = [0, 1];
export const WARRANTY_DAYS = 30;

const days = (minValue, maxValue) => ({ "@type": "QuantitativeValue", minValue, maxValue, unitCode: "DAY" });

export const RETURN_POLICY = Object.freeze({
  "@type": "MerchantReturnPolicy",
  applicableCountry: "BR",
  returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
  merchantReturnDays: RETURN_DAYS,
  returnMethod: "https://schema.org/ReturnByMail",
  returnFees: "https://schema.org/FreeReturn",
  url: `${STORE.url}/trocas`,
});

export function organizationNode(extra = {}, company = COMPANY) {
  return { "@type": "Organization", name: company.brandName, legalName: company.legalName, ...extra };
}

export function postalAddress(company = COMPANY) {
  if (!company.fiscalAddress) return null;
  const parts = fiscalAddressParts(company.fiscalAddress);
  if (!parts) return { "@type": "PostalAddress", streetAddress: company.fiscalAddress, addressCountry: "BR" };
  return { "@type": "PostalAddress", streetAddress: parts.street, addressLocality: parts.city, addressRegion: parts.state, postalCode: parts.postalCode, addressCountry: "BR" };
}

export function organizationJsonLd(company = COMPANY) {
  const node = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${STORE.url}/#organization`,
    ...organizationNode(
      {
        url: STORE.url,
        logo: `${STORE.url}/brand/logo-512.webp`,
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer service",
          email: company.supportEmail,
          ...(company.supportWhatsapp ? { telephone: `+${onlyDigits(company.supportWhatsapp)}` } : {}),
          availableLanguage: "Portuguese",
        },
      },
      company,
    ),
  };
  const social = socialLinks(company).map((link) => link.url);
  if (social.length) node.sameAs = social;
  if (company.cnpj) node.taxID = company.cnpj;
  const address = postalAddress(company);
  if (address) node.address = address;
  return node;
}

export function productJsonLd(product, details, description, url) {
  const [minDays, maxDays] = originFor(product).daysRange;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    image: (details?.images?.length ? details.images : product.images).map((u) => productImage(u, 960)),
    description,
    sku: product.sku,
    mpn: product.sku,
    category: product.category,
    brand: { "@type": "Brand", name: details?.brand || STORE.name },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "BRL",
      price: product.price_brl.toFixed(2),
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: organizationNode(),
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "BRL" },
        shippingDestination: { "@type": "DefinedRegion", addressCountry: "BR" },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: days(...HANDLING_DAYS),
          transitTime: days(minDays, maxDays),
        },
      },
      hasMerchantReturnPolicy: { ...RETURN_POLICY },
    },
  };
}

export function articleJsonLd(post, url) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.subtitle,
    image: [post.image],
    datePublished: post.date,
    dateModified: post.updated ?? post.date,
    articleSection: post.category,
    inLanguage: "pt-BR",
    author: organizationNode({ url: STORE.url }),
    publisher: organizationNode({ logo: { "@type": "ImageObject", url: `${STORE.url}/brand/logo-512.webp` } }),
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
  };
}
