/** @aiPurpose Supply explicit persistent project-token entry without a terminal approval ceremony. */
import type { TrustedDevelopmentBrowserOptions } from "./contracts.js";

/** @aiPurpose Generate only public selection and a browser-owned token lifecycle. @aiUsage Invoke before Runtime installation so human input has no handshake deadline. */
export function createTokenBrowserSource(options: TrustedDevelopmentBrowserOptions): string {
  return `const __dancingaiTokenAccess = (${browserTokenAccess.toString()})(${JSON.stringify({serverOrigin: options.tokenStorageOrigin, projectId: options.binding.projectId, basePath: options.basePath ?? "/"})});`;
}

/** Self-contained serialized browser program; configured Node credentials never enter this function. */
function browserTokenAccess(config: {serverOrigin: string; projectId: string; basePath: string}) {
  const namespace = config.basePath === "/" ? config.serverOrigin : config.serverOrigin + config.basePath;
  const key = `dancingai:token:${namespace}:${config.projectId}`;
  const lifetime = new AbortController();
  let token = "";
  try { token = localStorage.getItem(key) ?? ""; } catch {}
  let pending: {resolve: (value: string) => void; reject: () => void} | undefined;
  let panel: HTMLElement | undefined;
  let established = false;
  const failure = () => new Error("DancingAI access cancelled");
  const persist = (value: string) => {
    token = value;
    try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); }
    catch { return false; }
    return true;
  };
  function render(message: string, entry: boolean) {
    panel?.remove();
    panel = document.createElement("aside");
    panel.dataset.dancingaiTokenAccess = "";
    panel.setAttribute("aria-label", "DancingAI Server access");
    panel.style.cssText = "position:fixed;left:16px;bottom:16px;z-index:2147483647;max-width:420px;padding:12px;color:#0f172a;background:#f8fafc;border:1px solid #94a3b8;border-radius:8px;font:13px/1.5 system-ui";
    const status = document.createElement("p"); status.textContent = message; status.setAttribute("role", "status");
    const identity = document.createElement("p"); identity.textContent = `${config.serverOrigin} · ${config.projectId}`;
    panel.append(status, identity);
    const submit = (value: string) => {
      if (!value || !/^[\x21-\x7e]{16,4096}$/.test(value)) {status.textContent = "请输入有效的项目访问令牌。"; return;}
      const saved = persist(value);
      const waiter = pending; pending = undefined;
      if (waiter) {render(saved ? "正在连接…" : "无法保存到浏览器；本页仍可连接。", false); waiter.resolve(value);}
      else if (established) location.reload();
    };
    if (entry) {
      const form = document.createElement("form");
      const label = document.createElement("label"); label.textContent = "项目访问令牌";
      const input = document.createElement("input"); input.type = "password"; input.autocomplete = "off"; input.maxLength = 4096; input.setAttribute("aria-label", "项目访问令牌");
      label.append(input);
      const button = document.createElement("button"); button.type = "submit"; button.textContent = "保存并连接";
      form.append(label, button);
      form.onsubmit = event => {event.preventDefault(); const value = input.value.trim(); input.value = ""; submit(value);};
      panel.append(form);
    }
    const button = (title: string, action: () => void) => {
      const element = document.createElement("button"); element.type = "button"; element.textContent = title; element.onclick = action; panel!.append(element);
    };
    if (pending && token) button("重试连接", () => submit(token));
    button("更换令牌", () => render("输入项目令牌；仅在此网站浏览器中保存。", true));
    button("清除令牌", () => {
      persist("");
      if (established && !pending) location.reload();
      else render("令牌已清除。请输入项目令牌。", true);
    });
    document.body.append(panel);
  }
  function compact() {
    panel?.remove();
    panel = document.createElement("aside"); panel.dataset.dancingaiTokenAccess = "";
    panel.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:2147483647;font:12px system-ui";
    const button = document.createElement("button"); button.type = "button"; button.textContent = "Server · 更换令牌";
    button.onclick = () => render("Server 已连接。可更换或清除本网站保存的令牌。", true);
    panel.append(button); document.body.append(panel);
  }
  function prompt(message: string, signal: AbortSignal, entry = true): Promise<string> {
    return new Promise((resolve, reject) => {
      const abort = () => {if (pending?.reject === abort) pending = undefined; cleanup(); reject(failure());};
      const cleanup = () => {signal.removeEventListener("abort", abort); lifetime.signal.removeEventListener("abort", abort);};
      if (signal.aborted || lifetime.signal.aborted) {reject(failure()); return;}
      pending = {resolve: value => {cleanup(); resolve(value);}, reject: abort};
      signal.addEventListener("abort", abort, {once: true}); lifetime.signal.addEventListener("abort", abort, {once: true});
      render(message, entry);
    });
  }
  async function acquire(path: string, documentId: string, signal: AbortSignal, deadlineMs: number) {
    if (!token) await prompt("输入一次项目令牌，刷新和新标签页将自动连接。", signal);
    while (!signal.aborted && !lifetime.signal.aborted) {
      const attempted = token;
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal.addEventListener("abort", abort, {once: true}); lifetime.signal.addEventListener("abort", abort, {once: true});
      const timer = setTimeout(abort, deadlineMs);
      let rejected = false;
      try {
        const response = await fetch(path, {method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store",
          headers: {"Content-Type": "application/json", "X-DancingAI-Document": documentId, Authorization: `Bearer ${attempted}`}, body: "{}", signal: controller.signal});
        rejected = response.status === 401 || response.status === 403;
        if (!response.ok || response.headers.get("content-type") !== "application/json" || !response.body) throw failure();
        const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
        try {
          for (;;) {const {done, value} = await reader.read(); if (done) break; size += value.length; if (size > 8192) throw failure(); chunks.push(value);}
          const bytes = new Uint8Array(size); let offset = 0;
          for (const chunk of chunks) {bytes.set(chunk, offset); offset += chunk.length;}
          const value = JSON.parse(new TextDecoder().decode(bytes));
          if (signal.aborted || lifetime.signal.aborted || controller.signal.aborted) throw failure();
          if (established) compact(); else render("Server 访问已准备。", false);
          return value;
        } finally {void reader.cancel().catch(() => undefined);}
      } catch {
        if (signal.aborted || lifetime.signal.aborted) throw failure();
      } finally {
        clearTimeout(timer); signal.removeEventListener("abort", abort); lifetime.signal.removeEventListener("abort", abort); controller.abort();
      }
      if (rejected && token === attempted) persist("");
      await prompt(rejected ? "令牌无效、已过期或无访问权限，请更换令牌。" : "暂时无法连接 Server。令牌已保留，可重试或更换。", signal, rejected);
    }
    throw failure();
  }
  function dispose() {lifetime.abort(); pending?.reject(); pending = undefined; panel?.remove(); panel = undefined; globalThis.removeEventListener("pagehide", dispose);}
  globalThis.addEventListener("pagehide", dispose, {once: true});
  return {acquire, dispose, connected() {established = true; compact();}};
}
