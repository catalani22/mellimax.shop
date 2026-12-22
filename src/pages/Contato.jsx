import { CONTATO, infoJsonLd } from "../lib/legal";
import InfoPage from "./InfoPage";

export default function Contato() {
  return <InfoPage page={CONTATO} jsonLd={infoJsonLd(CONTATO)} />;
}
