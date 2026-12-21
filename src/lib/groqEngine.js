export const GROQ_MODEL = "openai/gpt-oss-120b";
export const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

const numericSuffix = (name) => Number(name.split("_").at(-1)) || 1;

export function groqKeys(env = {}) {
  const keys = [];
  const add = (value) => {
    const key = String(value ?? "").trim().replace(/^["']|["']$/g, "");
    if (key && !keys.includes(key)) keys.push(key);
  };
  const names = Object.keys(env).filter((name) => /^GROQ_API_(KEY_)?\d+$/.test(name) || name === "GROQ_API_KEY");
  for (const name of names.filter((item) => /^GROQ_API_\d+$/.test(item)).sort((a, b) => numericSuffix(a) - numericSuffix(b))) add(env[name]);
  for (const name of names.filter((item) => !/^GROQ_API_\d+$/.test(item)).sort((a, b) => numericSuffix(a) - numericSuffix(b))) add(env[name]);
  return keys;
}

export async function callGroq(
  key,
  messages,
  { fetcher = fetch, endpoint = GROQ_ENDPOINT, model = GROQ_MODEL, maxTokens = 4000, reasoningEffort = "low", temperature = 0.4, timeout = 150000, json = true } = {},
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature, reasoning_effort: reasoningEffort, ...(json ? { response_format: { type: "json_object" } } : {}) }),
      signal: controller.signal,
    });
    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {}
    if (!response.ok) {
      const error = new Error(`HTTP ${response.status} no Groq${response.status === 429 ? " (limite de uso da chave)" : ""}`);
      error.status = response.status;
      error.retryable = response.status === 429 || response.status >= 500;
      error.retryAfter = (Number(response.headers.get("retry-after")) || 0) * 1000;
      throw error;
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      const error = new Error("resposta do Groq sem conteúdo");
      error.retryable = true;
      error.kind = "groq";
      throw error;
    }
    return { content, finishReason: data.choices[0].finish_reason ?? "", usage: data.usage ?? null };
  } catch (error) {
    if (error.status || error.kind === "groq") throw error;
    const wrapped = new Error(`falha ao chamar o Groq (${error.name === "AbortError" ? "tempo esgotado" : "erro de rede"})`);
    wrapped.retryable = true;
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }
}

export function createKeyRing(keys, { now = Date.now, cooldownMs = 12000 } = {}) {
  const state = keys.map((key, index) => ({ key, index, readyAt: 0, limited: 0 }));
  let cursor = 0;
  return {
    async acquire(wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
      for (let attempt = 0; attempt <= state.length * 6; attempt++) {
        const available = state.filter((entry) => entry.readyAt <= now());
        if (available.length) {
          const entry = available.find((item) => item.index === cursor % Math.max(state.length, 1)) ?? available[0];
          cursor = (entry.index + 1) % Math.max(state.length, 1);
          return entry;
        }
        await wait(Math.max(500, Math.min(...state.map((entry) => entry.readyAt)) - now()));
      }
      throw new Error("nenhuma chave do Groq ficou disponível");
    },
    release(entry, { limited = false, retryAfter = 0 } = {}) {
      if (limited && entry) {
        entry.limited++;
        entry.readyAt = now() + Math.max(retryAfter, cooldownMs);
      }
    },
    report: () => state.map((entry) => ({ chave: entry.index + 1, limitada: entry.limited })),
    get size() {
      return state.length;
    },
  };
}
