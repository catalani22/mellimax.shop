import { readFileSync } from "node:fs";

import { createD1 } from "./d1.mjs";

export { createD1 };

export const SECRET = "unit-test-secret-0123456789abcdef0123456789abcdef";
export const ORIGIN = "https://mellimax.shop";
export const SCHEMA = readFileSync(new URL("../../db/schema.sql", import.meta.url), "utf8");

export const setup = (extra = {}) => ({ DB: createD1(SCHEMA), AUTH_SECRET: SECRET, ...extra });

export const request = (method, path, { body, cookie, headers = {} } = {}) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(method === "POST" || method === "PUT" || method === "PATCH" ? { Origin: ORIGIN } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

export const get = (path, options) => request("GET", path, options);
export const post = (path, body, options) => request("POST", path, { ...options, body });
export const put = (path, body, options) => request("PUT", path, { ...options, body });

export const setCookies = (response) => response.headers.getSetCookie();
export const pickCookie = (response, name) => setCookies(response).find((c) => c.startsWith(`${name}=`));
export const cookiePair = (response, name) => pickCookie(response, name)?.split(";")[0];
export const sessionOf = (response) => cookiePair(response, "mm_session");

export const cpfFrom = (seed) => {
  const base = String(100000000 + (seed % 900000000)).slice(0, 9);
  const check = (value) => {
    let sum = 0;
    for (let i = 0; i < value.length; i++) sum += Number(value[i]) * (value.length + 1 - i);
    return ((sum * 10) % 11) % 10;
  };
  const first = check(base);
  return `${base}${first}${check(`${base}${first}`)}`;
};

export const member = async (path) => {
  const mod = await import(path);
  const name = Object.keys(mod).find((k) => k.startsWith("onRequest"));
  if (!name) throw new Error(`sem handler em ${path}`);
  return mod[name];
};
