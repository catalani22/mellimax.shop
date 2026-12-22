import { PRIVACIDADE, infoJsonLd } from "../lib/legal";
import InfoPage from "./InfoPage";

export default function Privacidade() {
  return <InfoPage page={PRIVACIDADE} jsonLd={infoJsonLd(PRIVACIDADE)} />;
}
