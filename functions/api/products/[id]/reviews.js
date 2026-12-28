import { json } from "../../_lib/http.js";
import { reviewsOf } from "../../_lib/reviews.js";

const EMPTY = { summary: { count: 0, average: 0, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } }, reviews: [] };

export async function onRequestGet({ params, env }) {
  if (!/^\d{1,9}$/.test(String(params.id ?? ""))) return json(EMPTY, 404, { "Cache-Control": "no-store" });
  try {
    return json(await reviewsOf(env.DB, params.id), 200, { "Cache-Control": "public, max-age=300, s-maxage=900" });
  } catch (error) {
    console.error("reviews: falha ao ler avaliações", error?.message ?? error);
    return json(EMPTY, 200, { "Cache-Control": "no-store" });
  }
}
