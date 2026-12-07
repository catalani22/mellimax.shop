import { adminLogin } from "../_lib/admin.js";
import { handle, json, readJson } from "../_lib/http.js";

export const onRequestPost = handle(async ({ request, env }) => json({ ok: true }, 200, { "Set-Cookie": (await adminLogin(env, request, await readJson(request, 2048))).cookie }));
