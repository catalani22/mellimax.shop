import { api } from "./auth";

export const EMPTY_REVIEWS = Object.freeze({
  summary: { count: 0, average: 0, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } },
  reviews: [],
});

export const productReviews = (id) => api(`/api/products/${id}/reviews`);
export const reviewRequest = (token) => api(`/api/reviews/${encodeURIComponent(token)}`);
export const submitReviews = (token, payload) => api(`/api/reviews/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify(payload) });
