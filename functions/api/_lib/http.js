import { ApiError, createSession, publicUser, sessionCookies } from "./auth.js";

export const withHeaders = (headers) => {
  const out = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    for (const item of Array.isArray(value) ? value : [value]) out.append(name, item);
  }
  return out;
};

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: withHeaders({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }),
  });

export async function authed(request, secret, user, status = 200) {
  const token = await createSession(secret, user.id, user.token_version);
  return json({ user: publicUser(user) }, status, { "Set-Cookie": sessionCookies(request, token) });
}

export async function readJson(request, maxBytes = 4096) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "Envie os dados em JSON.");
  }
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw new ApiError(413, "Requisição grande demais.");
  const text = await request.text();
  if (text.length > maxBytes) throw new ApiError(413, "Requisição grande demais.");
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("shape");
    return data;
  } catch {
    throw new ApiError(400, "Dados inválidos.");
  }
}

export function textField(value, { min = 1, max = 200, label = "Campo inválido." }) {
  const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (text.length < min || text.length > max) throw new ApiError(400, label);
  return text;
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function assertSameOrigin(request) {
  if (!MUTATING.has(request.method)) return;
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new ApiError(403, "Origem não permitida.");
}

const missingDatabase = () => {
  throw new ApiError(503, "Recurso temporariamente indisponível. Tente novamente em instantes.");
};
const NO_DATABASE = { prepare: missingDatabase, batch: missingDatabase };

export const handle =
  (fn) =>
  async (context) => {
    try {
      assertSameOrigin(context.request);
      return await fn(context.env?.DB ? context : Object.assign(Object.create(Object.getPrototypeOf(context)), context, { env: { ...context.env, DB: NO_DATABASE } }));
    } catch (error) {
      if (error instanceof ApiError) return json(error.details ? { error: error.message, ...error.details } : { error: error.message }, error.status, error.headers);
      console.error(error?.stack || error);
      return json({ error: "Erro interno. Tente novamente em instantes." }, 500);
    }
  };
