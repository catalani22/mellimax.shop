import { adminKpis } from "../_lib/admin.js";
import { handle, json } from "../_lib/http.js";

export const onRequestGet = handle(async ({ env }) => json({ kpis: await adminKpis(env.DB) }));
