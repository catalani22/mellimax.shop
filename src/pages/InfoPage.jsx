import { Link } from "react-router-dom";
import InstitutionalPage, { Section } from "../components/InstitutionalPage";
import JsonLd from "../components/JsonLd";

const EXTERNAL = /^[a-z][a-z0-9+.-]*:/i;

const LINK = "font-medium text-azul-vibrante hover:underline break-words";

export function PageLink({ href, children }) {
  if (typeof href === "string" && !EXTERNAL.test(href)) return <Link to={href} className={LINK}>{children}</Link>;
  return href ? <a href={href} rel="noopener" className={LINK}>{children}</a> : children;
}

export default function InfoPage({ page, jsonLd }) {
  return (
    <InstitutionalPage title={page.title} description={page.description} intro={page.intro}>
      {jsonLd && <JsonLd data={jsonLd} />}
      {page.sections.map((section) => {
        const links = section.links ?? (section.list ?? []).map((item, index) => ({ label: item, href: section.hrefs?.[index] }));
        return (
          <Section key={section.heading} title={section.heading}>
            {(section.paragraphs ?? []).map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {links.length > 0 && (
              <ul className="list-disc space-y-1 pl-5">
                {links.map((item) => (
                  <li key={item.label}>
                    <PageLink href={item.href}>{item.label}</PageLink>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        );
      })}
      {page.updated && <p className="mt-8 text-xs text-azul-logo">Última atualização: {page.updated}</p>}
    </InstitutionalPage>
  );
}
