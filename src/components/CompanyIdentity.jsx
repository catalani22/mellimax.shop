import { companyLines, supportContacts } from "../lib/company.js";

export function CompanyLines({ className = "", company } = {}) {
  return (
    <dl data-company className={className}>
      {companyLines(company).map((line) => (
        <div key={line.key} data-company-line={line.key}>
          <dt className="inline">{line.label}: </dt>
          <dd className="inline">{line.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function CompanyIdentity({ company } = {}) {
  return (
    <section aria-labelledby="company-title" className="scroll-mt-24 rounded-xl bg-white p-5 ring-1 ring-black/5" data-company-card>
      <h2 id="company-title" className="text-xl font-bold text-azul-marinho">
        Dados da empresa
      </h2>
      <CompanyLines className="mt-3 space-y-1 text-sm leading-relaxed text-azul-logo" company={company} />
      <ul className="mt-3 space-y-1 text-sm leading-relaxed text-azul-logo" aria-label="Canais de atendimento">
        {supportContacts(company).map((contact) => (
          <li key={contact.key}>
            {contact.label}:{" "}
            <a href={contact.href} {...(contact.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="font-semibold text-azul-vibrante hover:underline">
              {contact.value}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
