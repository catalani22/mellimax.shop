import { TERMOS, infoJsonLd } from "../lib/legal";
import InfoPage from "./InfoPage";

export default function Termos() {
  return <InfoPage page={TERMOS} jsonLd={infoJsonLd(TERMOS)} />;
}
