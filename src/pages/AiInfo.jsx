import { Link } from "react-router-dom";
import InstitutionalPage, { Section } from "../components/InstitutionalPage";
import JsonLd from "../components/JsonLd";
import { AI_INFO, aiInfoJsonLd } from "../lib/aiInfo";

export default function AiInfo() {
  return (
    <InstitutionalPage title={AI_INFO.title} description={AI_INFO.description} intro={AI_INFO.intro}>
      <JsonLd data={aiInfoJsonLd()} />
      {AI_INFO.sections.map((section) => (
        <Section key={section.heading} title={section.heading}>
          {(section.paragraphs ?? []).map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {section.list && (
            <ul className="list-disc space-y-1 pl-5">
              {section.list.map((item, index) => (
                <li key={item}>{section.hrefs?.[index] ? <Link to={section.hrefs[index]}>{item}</Link> : item}</li>
              ))}
            </ul>
          )}
        </Section>
      ))}
    </InstitutionalPage>
  );
}
