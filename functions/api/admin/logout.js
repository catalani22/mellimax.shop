import { clearCookie } from "../_lib/admin.js";
import { handle, json } from "../_lib/http.js";

export const onRequestPost = handle(async ({ request }) => json({ ok: true }, 200, { "Set-Cookie": clearCookie(request) }));
