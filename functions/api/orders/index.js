import { requireUser } from "../_lib/auth.js";
import { createOrder, findOrders } from "../_lib/orders.js";
import { handle, json, readJson } from "../_lib/http.js";

export const onRequestPost = handle(async ({ request, env }) => json(await createOrder(env.DB, await requireUser(env, request), await readJson(request, 8192)), 201));

export const onRequestGet = handle(async ({ request, env }) => json({ orders: await findOrders(env.DB, (await requireUser(env, request)).id) }));
