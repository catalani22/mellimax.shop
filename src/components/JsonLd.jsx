import { useEffect } from "react";

export default function JsonLd({ data }) {
  useEffect(() => {
    if (!data) return;
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.text = JSON.stringify(data);
    document.head.appendChild(script);
    return () => script.remove();
  }, [data]);

  return null;
}
