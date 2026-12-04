import { requireUser } from "../_lib/auth.js";
import { validateCoupon } from "../_lib/genius.js";
import { handle, json, readJson } from "../_lib/http.js";

export const onRequestPost = handle(async ({ request, env }) => json(await validateCoupon(env.DB, await requireUser(env, request), await readJson(request))));
