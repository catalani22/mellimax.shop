import { Link } from "react-router-dom";
import { COMPANY, formatWhatsapp, socialLinks, whatsappLink } from "../lib/company.js";
import { STORE } from "../lib/store.js";
import { CompanyLines } from "./CompanyIdentity.jsx";

const INSTITUTIONAL = [
  { to: "/blog", label: "Blog" },
  { to: "/faq", label: "FAQ" },
  { to: "/envios", label: "Envios" },
  { to: "/trocas", label: "Trocas e Devoluções" },
];

const PAYMENTS = ["Pix", "Cartão de Crédito", "Cripto"];

export default function Footer() {
  const whatsapp = whatsappLink(COMPANY.supportWhatsapp);
  const social = socialLinks();
  return (
    <footer className="bg-azul-marinho text-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <img src="/brand/logo-512.webp" alt="MeLLi Max Shop" width="48" height="48" loading="lazy" className="h-12 w-12 rounded-md" />
          <p className="mt-3 text-sm text-white/80">{STORE.tagline}</p>
          <CompanyLines className="mt-3 text-xs leading-relaxed text-white/70" />
        </div>

        <div>
          <h4 className="text-sm font-bold text-amarelo">Atendimento</h4>
          <a href={`mailto:${COMPANY.supportEmail}`} className="mt-2 block text-sm text-white/80 hover:text-amarelo">
            {COMPANY.supportEmail}
          </a>
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" data-contact="whatsapp" className="mt-1.5 block text-sm text-white/80 hover:text-amarelo">
              WhatsApp {formatWhatsapp(COMPANY.supportWhatsapp)}
            </a>
          )}
          {social.length > 0 && (
            <ul className="mt-3 space-y-1.5" aria-label="Redes sociais">
              {social.map((network) => (
                <li key={network.key}>
                  <a href={network.url} target="_blank" rel="noopener noreferrer" data-social={network.key} className="text-sm text-white/80 hover:text-amarelo">
                    {network.label} <span className="text-white/60">{network.handle}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h4 className="text-sm font-bold text-amarelo">Institucional</h4>
          <ul className="mt-2 space-y-1.5">
            {INSTITUTIONAL.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="text-sm text-white/80 hover:text-amarelo">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-bold text-amarelo">Pagamento</h4>
          <ul className="mt-2 flex flex-wrap gap-2">
            {PAYMENTS.map((p) => (
              <li key={p} className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <p className="border-t border-white/10 px-4 py-4 text-center text-xs text-white/70">
        © {new Date().getFullYear()} {STORE.name}. Todos os direitos reservados.
      </p>
    </footer>
  );
}
