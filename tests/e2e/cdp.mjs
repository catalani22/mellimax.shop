import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const KEYS = { Enter: 13, Tab: 9, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Backspace: 8, " ": 32 };

const findChrome = () => {
  const candidates = [process.env.CHROME_PATH, "google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"].filter(Boolean);
  for (const name of candidates) {
    const direct = name.includes("/") && fs.existsSync(name) ? name : "";
    const system = `/usr/bin/${name}`;
    if (direct) return direct;
    if (fs.existsSync(system)) return system;
  }
  throw new Error("Chrome/Chromium não encontrado. Defina CHROME_PATH.");
};

export function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let nextId = 0;
    const pending = new Map();
    const listeners = new Map();
    const send = (method, params = {}, sessionId) =>
      new Promise((res, rej) => {
        const id = ++nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(new Error(`CDP sem resposta em 60 s: ${method}`));
        }, 60000);
        pending.set(id, {
          res: (value) => {
            clearTimeout(timer);
            res(value);
          },
          rej: (error) => {
            clearTimeout(timer);
            rej(error);
          },
        });
        ws.send(JSON.stringify({ id, method, params, sessionId }));
      });
    const on = (method, fn) => {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method).add(fn);
      return () => listeners.get(method)?.delete(fn);
    };
    ws.onerror = () => reject(new Error("Falha ao conectar no Chrome (CDP)."));
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const job = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) job.rej(new Error(`${message.error.message}${message.error.data ? `: ${message.error.data}` : ""}`));
        else job.res(message.result);
      } else if (message.method) {
        for (const fn of listeners.get(message.method) ?? []) fn(message.params, message.sessionId);
      }
    };
    ws.onopen = () => resolve({ send, on, close: () => ws.close() });
  });
}

export async function launchChrome({ port = 9333 } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mm-chrome-"));
  const child = spawn(
    findChrome(),
    [
      "--headless=new",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--hide-scrollbars",
      "--disable-extensions",
      "--mute-audio",
      "--window-size=1366,900",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let version = null;
  for (let i = 0; i < 150 && !version; i++) {
    try {
      version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    } catch {
      await sleep(100);
    }
  }
  if (!version) {
    child.kill("SIGKILL");
    throw new Error("Chrome não iniciou o remote debugging.");
  }
  const browser = await connect(version.webSocketDebuggerUrl);
  return {
    browser,
    close: () => {
      browser.close();
      child.kill("SIGKILL");
      spawnSync("rm", ["-rf", profile]);
    },
  };
}

export async function launchChromeWithExtension({ port = 9333, extensionPath, extraArgs = [] } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mm-chrome-ext-"));
  const child = spawn(
    findChrome(),
    [
      "--headless=new",
      `--remote-debugging-port=${port}`,
      "--remote-debugging-pipe",
      "--enable-unsafe-extension-debugging",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--hide-scrollbars",
      "--mute-audio",
      "--window-size=1366,900",
      ...extraArgs,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
  );
  let version = null;
  for (let i = 0; i < 150 && !version; i++) {
    try {
      version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    } catch {
      await sleep(100);
    }
  }
  if (!version) {
    child.kill("SIGKILL");
    throw new Error("Chrome não iniciou o remote debugging.");
  }
  const browser = await connect(version.webSocketDebuggerUrl);
  const close = () => {
    browser.close();
    child.stdio[3].destroy();
    child.stdio[4].destroy();
    child.kill("SIGKILL");
    spawnSync("rm", ["-rf", profile]);
  };
  const extensionId = await new Promise((resolve, reject) => {
    let buffer = "";
    const finish = (error, id) => {
      clearTimeout(timer);
      child.stdio[4].off("data", onData);
      if (error) reject(error);
      else resolve(id);
    };
    const onData = (chunk) => {
      buffer += chunk.toString();
      const end = buffer.indexOf("\0");
      if (end < 0) return;
      try {
        const message = JSON.parse(buffer.slice(0, end));
        finish(message.error ? new Error(`Chrome recusou a extensão: ${message.error.message}`) : null, message.result?.id);
      } catch (error) {
        finish(error);
      }
    };
    const timer = setTimeout(() => finish(new Error("Chrome não respondeu Extensions.loadUnpacked.")), 15000);
    child.stdio[4].on("data", onData);
    child.stdio[3].write(`${JSON.stringify({ id: 1, method: "Extensions.loadUnpacked", params: { path: extensionPath } })}\0`);
  }).catch((error) => {
    close();
    throw error;
  });
  child.stdio[4].resume();
  return { browser, extensionId, close };
}

export async function newPage(browser, { base, mobile = false, permissions = [], isolated = true } = {}) {
  const width = mobile ? 390 : 1366;
  const height = mobile ? 844 : 900;
  const { browserContextId } = isolated ? await browser.send("Target.createBrowserContext", { disposeOnDetach: true }) : {};
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", ...(browserContextId ? { browserContextId } : {}) });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const requests = [];
  const statuses = new Map();
  const failed = [];
  const errors = [];

  browser.on("Network.requestWillBeSent", (params, sid) => {
    if (sid === sessionId) requests.push({ url: params.request.url, method: params.request.method, id: params.requestId });
  });
  browser.on("Network.responseReceived", (params, sid) => {
    if (sid === sessionId) statuses.set(params.requestId, params.response.status);
  });
  browser.on("Network.loadingFailed", (params, sid) => {
    if (sid === sessionId && !params.canceled) failed.push(params.errorText);
  });
  browser.on("Runtime.exceptionThrown", (params, sid) => {
    if (sid === sessionId) errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  });
  browser.on("Runtime.consoleAPICalled", (params, sid) => {
    if (sid === sessionId && params.type === "error") errors.push(params.args.map((arg) => arg.value ?? arg.description ?? "").join(" "));
  });

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  if (permissions.length) await browser.send("Browser.grantPermissions", { origin: base, permissions, ...(browserContextId ? { browserContextId } : {}) });
  if (mobile) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 3, mobile: true });
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  }

  const evaluate = async (expression) => {
    const out = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (out.exceptionDetails) {
      throw new Error(out.exceptionDetails.exception?.description ?? out.exceptionDetails.text);
    }
    return out.result.value;
  };

  const page = {
    base,
    mobile,
    requests,
    errors,
    failed,
    evaluate,
    send,
    async goto(urlPath) {
      const loaded = new Promise((resolve) => {
        const off = browser.on("Page.loadEventFired", (_params, sid) => {
          if (sid !== sessionId) return;
          off();
          resolve();
        });
      });
      await send("Page.navigate", { url: `${base}${urlPath}` });
      await Promise.race([loaded, sleep(15000)]);
    },
    async waitFor(expression, { timeout = 15000, label = expression } = {}) {
      const started = Date.now();
      let lastError = "";
      while (Date.now() - started < timeout) {
        try {
          const value = await evaluate(expression);
          if (value) return value;
        } catch (error) {
          lastError = error.message;
        }
        await sleep(100);
      }
      throw new Error(`Timeout esperando: ${label}${lastError ? ` (${lastError.slice(0, 160)})` : ""}`);
    },
    async rect(selector) {
      const read = () =>
        evaluate(`(() => {
          const el = document.querySelector(${JSON.stringify(selector)});
          if (!el) return null;
          el.scrollIntoView({ block: "center", inline: "center" });
          const b = el.getBoundingClientRect();
          return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height };
        })()`);
      let previous = await this.waitFor(`(() => { const b = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return b ? b.width > 0 && b.height > 0 : false; })()`, {
        label: `elemento visível ${selector}`,
      }).then(read);
      for (let i = 0; i < 5; i++) {
        await sleep(80);
        const current = await read();
        if (!current) break;
        if (Math.abs(current.x - previous.x) < 0.5 && Math.abs(current.y - previous.y) < 0.5 && current.w > 0 && current.h > 0) return current;
        previous = current;
      }
      return previous?.w > 0 && previous?.h > 0 ? previous : null;
    },
    async click(selector) {
      await send("Page.bringToFront").catch(() => {});
      const point = await this.rect(selector);
      if (!point) throw new Error(`Sem área clicável: ${selector}`);
      const common = { x: Math.round(point.x), y: Math.round(point.y), button: "left" };
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: common.x, y: common.y });
      await send("Input.dispatchMouseEvent", { type: "mousePressed", ...common, clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...common, clickCount: 1 });
    },
    async type(selector, text) {
      await this.click(selector);
      await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); if (!el.value) return true; el.select(); return true; })()`);
      await send("Input.insertText", { text });
    },
    setValue(selector, value) {
      return evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      })()`);
    },
    async press(key) {
      const code = KEYS[key];
      if (!code) throw new Error(`Tecla sem mapeamento: ${key}`);
      const params = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
      await send("Input.dispatchKeyEvent", { type: "keyDown", ...params });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
    },
    text(selector) {
      return evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim() ?? null`);
    },
    value(selector) {
      return evaluate(`document.querySelector(${JSON.stringify(selector)})?.value ?? null`);
    },
    exists(selector) {
      return evaluate(`!!document.querySelector(${JSON.stringify(selector)})`);
    },
    url() {
      return evaluate("location.pathname + location.search");
    },
    count(selector) {
      return evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
    },
    apiCalls() {
      return requests.filter((r) => new URL(r.url).pathname.startsWith("/api/")).map((r) => `${r.method} ${new URL(r.url).pathname}`);
    },
    hits(pattern) {
      return requests.filter((r) => pattern.test(r.url)).length;
    },
    async screenshot(file) {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(data, "base64"));
      return file;
    },
    async close() {
      await browser.send("Target.closeTarget", { targetId }).catch(() => {});
      if (browserContextId) await browser.send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
    },
  };
  return page;
}

export function reporter(title) {
  let pass = 0;
  const failures = [];
  const verbose = process.env.E2E_VERBOSE === "1";
  const check = (name, ok, detail = "") => {
    if (ok) {
      pass++;
      if (verbose) console.log(`  ok   ${name}`);
    } else {
      failures.push(`${name}${detail ? ` — ${String(detail).slice(0, 300)}` : ""}`);
      console.log(`  FALHOU ${name}${detail ? ` — ${String(detail).slice(0, 300)}` : ""}`);
    }
  };
  return {
    title,
    check,
    summary() {
      return { title, pass, failures };
    },
  };
}
