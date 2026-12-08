import { productImage } from "./images.js";
import { originOf } from "./origin.js";
import { STORE } from "./store.js";

export const RETURN_DAYS = 7;
export const HANDLING_DAYS = [0, 1];

const days = (minValue, maxValue) => ({ "@type": "QuantitativeValue", minValue, maxValue, unitCode: "DAY" });

export const RETURN_POLICY = Object.freeze({
  "@type": "MerchantReturnPolicy",
  applicableCountry: "BR",
  returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturn",
  merchantReturnDays: RETURN_DAYS,
  returnMethod: "https://schema.org/ReturnByMail",
  returnFees: "https://schema.org/FreeReturn",
  url: `${STORE.url}/trocas`,
});

export function productJsonLd(product, details, description, url) {
  const [minDays, maxDays] = originOf(product.origin_badge).daysRange;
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
      seller: { "@type": "Organization", name: STORE.name },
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
