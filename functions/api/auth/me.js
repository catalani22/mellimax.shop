import { publicUser, requireUser } from "../_lib/auth.js";
import { handle, json } from "../_lib/http.js";

export const onRequestGet = handle(async ({ request, env }) => json({ user: publicUser(await requireUser(env, request)) }));
