import { handle, json } from "./_lib/http.js";
import { paymentAvailability } from "./_lib/payments.js";

export const onRequestGet = handle(async ({ env }) => json({ methods: paymentAvailability(env) }, 200, { "Cache-Control": "no-store" }));
