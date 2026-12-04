import { json } from "../_lib/http.js";

export const onRequestGet = ({ env }) =>
  json({ google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
