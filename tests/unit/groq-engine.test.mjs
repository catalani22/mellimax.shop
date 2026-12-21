import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { callGroq, createKeyRing, groqKeys } from "../../src/lib/groqEngine.js";
import { acceptContent, buildMessages, loadKeys, parseProducts, run } from "../../scripts/optimize_content.mjs";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

test("chaves do Groq: lê GROQ_API_1..N na ordem e ignora repetidas ou vazias", () => {
  assert.deepEqual(groqKeys({ GROQ_API_3: "c", GROQ_API_1: "a", GROQ_API_2: "a ", GROQ_OUTRA: "x" }), ["a", "c"]);
  assert.deepEqual(groqKeys({ GROQ_API_KEY_2: "b", GROQ_API_KEY: "k", GROQ_API_1: "a" }), ["a", "k", "b"]);
  assert.deepEqual(groqKeys({}), []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-groq-"));
  const file = path.join(dir, "groq.env");
  fs.writeFileSync(file, "# comentario\nGROQ_API_2=\"b\"\nexport GROQ_API_1='a'\nOUTRO=1\n");
  assert.deepEqual(loadKeys({ env: {}, file }), ["a", "b"]);
  assert.deepEqual(loadKeys({ env: { GROQ_API_1: "env" }, file }), ["env"]);
  assert.deepEqual(loadKeys({ env: {}, file: path.join(dir, "nao-existe") }), []);
  assert.equal(/gsk_|[A-Za-z0-9]{40,}/.test(read("src/lib/groqEngine.js")), false, "nenhuma chave dentro do código");
});

test("callGroq: devolve o conteúdo, trata 429 e 5xx como re tentáveis e rede como falha re tentável", async () => {
  const ok = await callGroq("k", [{ role: "user", content: "oi" }], {
    fetcher: async (url, init) => {
      assert.match(url, /chat\/completions$/);
      const body = JSON.parse(init.body);
      assert.equal(body.model, "openai/gpt-oss-120b");
      assert.equal(body.response_format.type, "json_object");
      assert.equal(init.headers.Authorization, "Bearer k");
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' }, finish_reason: "stop" }], usage: { total_tokens: 10 } }), { status: 200 });
    },
  });
  assert.equal(ok.content, '{"ok":true}');
  await assert.rejects(
    callGroq("k", [], {
      fetcher: async () => new Response("{}", { status: 429, headers: { "retry-after": "7" } }),
    }),
    (error) => error.status === 429 && error.retryable && error.retryAfter === 7000 && /limite de uso/.test(error.message),
  );
  await assert.rejects(callGroq("k", [], { fetcher: async () => new Response("{}", { status: 503 }) }), (error) => error.retryable === true);
  await assert.rejects(callGroq("k", [], { fetcher: async () => new Response("{}", { status: 401 }) }), (error) => error.retryable !== true);
  await assert.rejects(callGroq("k", [], { fetcher: async () => new Response("{}", { status: 200 }) }), /sem conte[úu]do/);
  await assert.rejects(callGroq("k", [], { fetcher: async () => { throw new Error("boom"); } }), /falha ao chamar o Groq/);
});

test("key ring: alterna entre as chaves, respeita o tempo de espera de uma chave limitada e volta sozinha", async () => {
  let clock = 0;
  const waits = [];
  const ring = createKeyRing(["a", "b", "c"], { now: () => clock, cooldownMs: 12000 });
  const wait = async (ms) => {
    waits.push(ms);
    clock += ms;
  };
  const first = await ring.acquire(wait);
  const second = await ring.acquire(wait);
  const third = await ring.acquire(wait);
  assert.deepEqual([first.index, second.index, third.index], [0, 1, 2]);
  ring.release(first, { limited: true });
  ring.release(second, { limited: true, retryAfter: 40000 });
  ring.release(third, { limited: false });
  const fourth = await ring.acquire(wait);
  assert.equal(fourth.index, 2, "chave não limitada continua disponível");
  assert.equal(fourth.key, "c");
  ring.release(fourth, { limited: true });
  const fifth = await ring.acquire(wait);
  assert.ok([0, 1].includes(fifth.index) && clock >= 12000, "espera a primeira chave sair do limite");
  assert.deepEqual(ring.report().map((entry) => entry.limitada), [1, 1, 1]);
  assert.equal(ring.size, 3);
  assert.deepEqual(waits.filter((ms) => ms > 0).length >= 1, true);
});

const FACTS = [
  { sku: "CN-1", origin: "CN", rawTitle: "Luminária LED com sensor de movimento, 20 cm", title: "Luminária LED com sensor de movimento, 20 cm", brand: "Xiaomi", model: "", category: "Iluminação", sourceDescription: "Recarregável por USB.", attributes: { Cor: ["Branco", "Preto"] }, dimensions: { length_cm: 20 } },
  { sku: "CN-2", origin: "CN", rawTitle: "Suporte de celular para carro com ventosa", title: "Suporte de celular para carro com ventosa", brand: "", model: "", category: "Acessórios", sourceDescription: "", attributes: { Cor: ["Preto"] }, dimensions: null },
  { sku: "AE-3", origin: "BR", rawTitle: "Fone de ouvido bluetooth com microfone", title: "Fone de ouvido bluetooth com microfone", brand: "", model: "", category: "Áudio", sourceDescription: "Fone dobrável.", attributes: {}, dimensions: null },
];

const factsOf = (messages) => JSON.parse(messages[1].content.slice(messages[1].content.indexOf("\n[") + 1));

const answer = (messages) => ({
  content: JSON.stringify({
    produtos: factsOf(messages).map((item, index) => ({
      n: index + 1,
      title: item.titulo_original,
      paragraphs: [`${item.titulo_original}. ${item.descricao_da_fonte === "(vazia)" ? "Produto enviado pela MeLLi Max Shop." : item.descricao_da_fonte}`, "Garantia de 30 dias contra defeitos de fabricação."],
      bullets: ["Categoria: " + item.categoria],
    })),
  }),
});

test("otimização: prompt manda só os fatos, a resposta é aceita quando passa na validação e o que falha cai na regra", async () => {
  const messages = buildMessages(FACTS);
  assert.match(messages[0].content, /SOMENTE com os fatos/);
  const user = factsOf(messages);
  assert.deepEqual(
    user.map((item) => item.n),
    [1, 2, 3],
  );
  assert.equal(user[0].sku, undefined, "o sku não vai para o modelo, evitando vazar para o texto");
  assert.equal(user[1].marca, "(não informada)");
  assert.deepEqual(user[0].opcoes, { Cor: ["Branco", "Preto"] });
  assert.equal(user[1].medidas, null);
  assert.doesNotMatch(messages[1].content.slice(messages[1].content.indexOf("\n[")), /pre[çc]o|custo|price_brl|cost|total_landed/i);

  const parsed = parseProducts('lixo antes {"produtos":[{"n":1,"title":"A","paragraphs":["p"],"bullets":["b"]}]} lixo depois');
  assert.equal(parsed.length, 1);
  assert.deepEqual(parseProducts("sem json"), []);
  assert.deepEqual(parseProducts('{"produtos":"x"}'), []);

  const facts = FACTS[2];
  const accepted = acceptContent({ n: 1, title: "Fone de ouvido bluetooth com microfone", paragraphs: ["Fone de ouvido bluetooth com microfone. Fone dobrável para uso diário.", "Opções de cor: branco e preto, conforme o modelo."], bullets: ["Categoria: Áudio", "Dobrável"] }, facts);
  assert.equal(accepted.override.titulo, "Fone de ouvido bluetooth com microfone");
  assert.equal(accepted.override.fatos.length, 8);
  assert.deepEqual(acceptContent(null, facts).override, null);
  assert.ok(acceptContent({ n: 1, title: "Fone de ouvido 5000 mAh", paragraphs: ["Fone de ouvido com bateria de longa duração e microfone embutido.", "Opções de cor: branco e preto, conforme o modelo."], bullets: [] }, facts).reasons.length > 0, "número que não está nos fatos no título");
  const repaired = acceptContent({ n: 1, title: "Fone de ouvido bluetooth com microfone", paragraphs: ["Fone de ouvido bluetooth com microfone. Fone dobrável para uso diário.", "Opções de cor: branco e preto, conforme o modelo."], bullets: ["Categoria: Áudio", "Bateria: 5000 mAh", "x".repeat(130)] }, facts);
  assert.deepEqual(repaired.override.bullets, ["Categoria: Áudio"], "bullet com número inventado ou longo é descartado sem perder o produto");
});

test("otimização: roda em lotes com concorrência, pula o que já está feito, reenfileira lote que bateu em 429 e nunca trava sem rede", async () => {
  const calls = [];
  let limitedOnce = false;
  const call = async (key, messages) => {
    calls.push(key);
    if (!limitedOnce && key === "a") {
      limitedOnce = true;
      const error = new Error("HTTP 429 no Groq (limite de uso da chave)");
      error.status = 429;
      error.retryable = true;
      throw error;
    }
    return answer(messages);
  };
  const ring = createKeyRing(["a", "b"], { cooldownMs: 0 });
  const { state, store } = await run({ factsList: FACTS, overrides: {}, keys: ["a", "b"], options: { batch: 2, concurrency: 2 }, call, ring });
  assert.equal(state.ok, 3);
  assert.equal(state.failed, 0);
  assert.equal(Object.keys(store.itens).length, 3);
  assert.ok(store.itens["CN-1"].paragrafos.length >= 2);
  assert.equal(state.batches >= 2, true);

  const again = await run({ factsList: FACTS, overrides: store, keys: ["a"], options: { batch: 2, concurrency: 1 }, call: async () => { throw new Error("não deveria chamar"); } });
  assert.equal(again.state.batches, 0);
  assert.equal(again.pendentes, 0);

  const broken = await run({ factsList: FACTS.slice(0, 1), overrides: {}, keys: ["z"], options: { batch: 2, concurrency: 1 }, call: async () => { throw new Error("fora do ar"); }, log: () => {} });
  assert.equal(broken.state.failed, 1);
  assert.deepEqual(broken.store.itens, {});
});
