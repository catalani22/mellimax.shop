import { adminLogout } from "../_lib/admin.js";
import { handle, json } from "../_lib/http.js";

export const onRequestPost = handle(async ({ request, env }) => json({ ok: true }, 200, { "Set-Cookie": await adminLogout(env, request) }));
