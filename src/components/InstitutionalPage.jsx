import { Link, useLocation } from "react-router-dom";
import { STORE } from "../lib/store";
import CompanyIdentity from "./CompanyIdentity";
import { useDocumentMeta } from "../lib/useDocumentMeta";

export default function InstitutionalPage({ title, description, intro, children }) {
  const { pathname } = useLocation();
  useDocumentMeta(title, description, { url: `${STORE.url}${pathname}`, type: "website" });

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="text-xs text-azul-logo">
        <Link to="/" className="font-semibold text-azul-vibrante hover:underline">
          Início
        </Link>
        <span aria-hidden="true"> › </span>
        <span aria-current="page">{title}</span>
      </nav>
      <h1 className="mt-3 text-3xl font-black text-azul-marinho">{title}</h1>
      <p className="mt-3 leading-relaxed text-azul-logo">{intro}</p>
      <div className="mt-8 space-y-10">{children}</div>
      <div className="mt-10">
        <CompanyIdentity />
      </div>
    </main>
  );
}

export function Section({ title, children }) {
  return (
    <section className="scroll-mt-24">
      <h2 className="text-xl font-bold text-azul-marinho">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-azul-logo">{children}</div>
    </section>
  );
}
