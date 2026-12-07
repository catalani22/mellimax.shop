import { requireAdmin, requireAdminToken } from "../_lib/admin.js";
import { ApiError } from "../_lib/auth.js";
import { json } from "../_lib/http.js";

const OPEN = new Set(["/api/admin/login", "/api/admin/logout"]);

export async function onRequest(context) {
  try {
    requireAdminToken(context.env);
    if (!OPEN.has(new URL(context.request.url).pathname.replace(/\/+$/, "").toLowerCase())) await requireAdmin(context.env, context.request);
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status, error.headers);
    console.error(error?.stack || error);
    return json({ error: "Erro interno. Tente novamente em instantes." }, 500);
  }
  return context.next();
}
