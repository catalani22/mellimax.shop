import { requireUser } from "../_lib/auth.js";
import { handle, json, readJson } from "../_lib/http.js";
import { notifyOrderCreated } from "../_lib/mail.js";
import { createOrder, findOrders } from "../_lib/orders.js";

export const onRequestPost = handle(async (context) => {
  const { request, env } = context;
  const order = await createOrder(env.DB, await requireUser(env, request), await readJson(request, 8192), env, request);
  await notifyOrderCreated(context, env, order.orderId, request);
  return json(order, 201);
});

export const onRequestGet = handle(async ({ request, env }) => json({ orders: await findOrders(env.DB, (await requireUser(env, request)).id) }));
