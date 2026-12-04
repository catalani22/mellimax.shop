import { clearCookies } from "../_lib/auth.js";
import { json } from "../_lib/http.js";

export const onRequestPost = ({ request }) => json({ ok: true }, 200, { "Set-Cookie": clearCookies(request) });
