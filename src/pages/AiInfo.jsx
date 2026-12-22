import { AI_INFO, aiInfoJsonLd } from "../lib/aiInfo";
import InfoPage from "./InfoPage";

export default function AiInfo() {
  return <InfoPage page={AI_INFO} jsonLd={aiInfoJsonLd()} />;
}
