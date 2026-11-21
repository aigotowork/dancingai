/** Public local-first entry and passive native witnesses; no launch, mount or RPC. */
export async function registerNativeCommentSelector(selectors) {
  await selectors.register("light", () => ({
    query(root, selector) {
      return this.queryAll(root, selector)[0] ?? null;
    },
    queryAll(root, selector) {
      const scopes = root === document
        ? (globalThis.__lightRoots ?? []).filter((scope) =>
            scope.host.isConnected && scope.host.matches('[data-dancingai-page-tools="local"],[data-dancingai-page-tools="v2"]'),
          )
        : [root];
      return [...new Set(scopes.flatMap((scope) => [...scope.querySelectorAll(selector)]))];
    },
  }));
}

/** Observe natural requests/replies only. Never retain params, auth or arbitrary result bodies. */
export function observeNativeCommentWire(page, wire, requests) {
  let sequence = 0;
  const listener = (socket) => {
    const connection = ++sequence, pending = new Map();
    for (const [event, direction] of [["framesent", "sent"], ["framereceived", "received"]]) {
      socket.on(event, (frame) => {
        let value;
        try { value = JSON.parse(String(frame.payload)); } catch { return; }
        if (value?.type === "request" && typeof value.method === "string") {
          if (/auth|ticket|token|credential|grant/i.test(value.method)) return;
          if (typeof value.id !== "string") return;
          const request = {
            connection, direction, type: "request", id: value.id, method: value.method,
            ...(typeof value.sessionId === "string" ? {sessionId: value.sessionId} : {}),
            ...(value.method === "runtime.register" && typeof value.params?.protocolVersion === "number" ? {protocolVersion: value.params.protocolVersion} : {}),
            ...(value.method === "overlay.set_inspect_mode" && typeof value.params?.enabled === "boolean" ? {enabled: value.params.enabled} : {}),
          };
          pending.set(`${direction}:${value.id}`, request);
          wire.push(request); requests.push(request);
        } else if (value?.type === "response") {
          const key = `${direction === "received" ? "sent" : "received"}:${value.id}`;
          const request = pending.get(key);
          if (!request) return;
          pending.delete(key);
          wire.push({
            connection, direction, type: "response", id: value.id, method: request.method,
            ok: value.ok === true,
            ...(typeof request.sessionId === "string" ? {sessionId: request.sessionId} : {}),
            ...(value.ok === false && typeof value.error?.code === "string" ? {code: value.error.code} : {}),
            ...(request.method === "runtime.register" && typeof value.result?.id === "string" ? {registeredSessionId: value.result.id} : {}),
            ...(request.method === "overlay.set_inspect_mode" ? {enabled: request.enabled} : {}),
            ...(request.method === "overlay.set_inspect_mode" && typeof value.result?.enabled === "boolean" ? {resultEnabled: value.result.enabled} : {}),
          });
        }
      });
    }
  };
  page.on("websocket", listener);
  return {
    registered: () => wire.some((value) => value.type === "response" && value.direction === "received" && value.method === "runtime.register" && value.ok && value.registeredSessionId),
    inspectEnabled: () => wire.some((value) => value.type === "response" && value.method === "overlay.set_inspect_mode" && value.direction === "received" && value.ok && value.enabled === true && value.resultEnabled === true),
  };
}

/** Safe failure/phase facts, including the nearest actual Page owner of each editor. */
export async function readNativeCommentEntry(page) {
  return page.evaluate(() => {
    const roots = (globalThis.__lightRoots ?? []).filter((root) => root.host.isConnected);
    const editors = [...new Set(roots.flatMap((root) => [...root.querySelectorAll('textarea[aria-label="反馈正文"]')]))];
    return {
      activation: new URLSearchParams(location.search).getAll("dancingai"),
      installationPresent: !!window.dancingai?.runtime,
      readiness: globalThis.__nativeCommentReadiness ?? null,
      identityStatus: window.dancingai?.runtime?.identityStatus?.status ?? null,
      roots: roots.filter((root) => root.host.hasAttribute("data-dancingai-page-tools")).map((root) => ({
        owner: root.host.getAttribute("data-dancingai-page-tools"),
        localToolbars: root.querySelectorAll(".inspection-local-toolbar").length,
        fullTools: root.querySelectorAll(".dv-tools").length,
      })),
      editors: editors.map((editor) => {
        let node = editor, owner = null;
        while (node) {
          if (node instanceof Element && node.hasAttribute("data-dancingai-page-tools")) {
            owner = node.getAttribute("data-dancingai-page-tools"); break;
          }
          node = node.parentNode ?? (node instanceof ShadowRoot ? node.host : null);
        }
        const box = editor.getBoundingClientRect();
        return {owner, connected: editor.isConnected, visible: box.width > 0 && box.height > 0, disabled: editor.disabled};
      }),
    };
  });
}

/** Use the real generated installation and new public default; return before a user pick. */
export async function enterNativeCommentPage({page, expect, probe, checkpoint}) {
  const check = expect.configure({timeout: 20_000});
  page.setDefaultTimeout(20_000);
  const localToolbar = page.locator("light=.inspection-local-toolbar");
  const localPanel = page.locator("light=.inspection-local-panel");
  const tools = page.locator("light=.dv-tools"), launcher = tools.locator(".dv-tool-launcher");
  // Arm these public observations before waiting for either UI, so an entry failure
  // still distinguishes installation/session readiness from host presentation.
  await check.poll(() => page.evaluate(() => !!window.dancingai?.runtime)).toBe(true);
  await page.evaluate(() => {
    const instance = window.dancingai.runtime;
    const state = globalThis.__nativeCommentReadiness = {ready: "pending", identity: "pending"};
    void instance.ready.then(() => {state.ready = "fulfilled";}, () => {state.ready = "rejected";});
    void instance.identityReady.then((outcome) => {state.identity = outcome.status;}, () => {state.identity = "rejected";});
  });
  await check(localToolbar).toHaveCount(1);
  await check(localToolbar.getByRole("button", {name: "展开 Inspection", exact: true})).toBeVisible();
  await localToolbar.getByRole("button", {name: "展开 Inspection", exact: true}).click();
  const originalEditor = localPanel.getByRole("textbox", {name: "反馈正文", exact: true});
  await check(originalEditor).toBeVisible();
  await check(originalEditor).toBeEnabled();
  const editor = await originalEditor.elementHandle();
  await checkpoint("local-editor-ready", await readNativeCommentEntry(page));

  await page.locator("light=.inspection-local-enhancements").getByRole("button", {name: "完整检查", exact: true}).click();
  await check(tools).toHaveCount(1);
  await check(localToolbar).toBeHidden();
  await check(localPanel).toBeHidden();
  await check.poll(() => tools.evaluate((node) => {
    const local = document.querySelectorAll('[data-dancingai-page-tools="local"]');
    let root = node.getRootNode();
    const full = root instanceof ShadowRoot && root.host.getAttribute("data-dancingai-page-tools") === "v2";
    while (root instanceof ShadowRoot) {
      if (root.host === local[0]) return full && local.length === 1;
      root = root.host.getRootNode();
    }
    return false;
  })).toBe(true);
  await check.poll(probe.registered).toBeTruthy();
  await check.poll(() => page.evaluate(() => globalThis.__nativeCommentReadiness)).toEqual({ready: "fulfilled", identity: "committed"});
  await check.poll(() => page.evaluate(() => window.dancingai.runtime.identityStatus.status)).toBe("ready");
  await check(tools).toHaveAttribute("data-mode", /^(lightweight|standard)$/);
  const mode = await tools.getAttribute("data-mode");
  if (mode === "standard") await launcher.getByRole("button", {name: "切换精简模式", exact: true}).click();
  await check(tools).toHaveAttribute("data-mode", "lightweight");
  if ((await tools.getAttribute("data-light-expanded")) === "false") {
    const ring = launcher.getByRole("button", {name: "展开 Inspection", exact: true});
    await check(ring).toHaveAttribute("data-picker", "runtime");
  } else {
    // Switching presentation may cancel a pick. This control proves a current Runtime scope.
    await check(launcher.getByRole("button", {name: "选择组件", exact: true})).toBeVisible();
  }
  await checkpoint("full-native-ready", {...await readNativeCommentEntry(page), initialMode: mode});
  return {tools, launcher, editor};
}

/** Expand starts picking; an already expanded presentation has a separate native pick action. */
export async function startNativeCommentPick({tools, launcher, expect, probe}) {
  const check = expect.configure({timeout: 20_000});
  if ((await tools.getAttribute("data-light-expanded")) === "false") {
    await launcher.getByRole("button", {name: "展开 Inspection", exact: true}).click();
  } else {
    await launcher.getByRole("button", {name: "选择组件", exact: true}).click();
  }
  await check(tools).toHaveAttribute("data-picking", "true");
  await check(launcher.getByRole("button", {name: "取消选择", exact: true})).toBeVisible();
  await check.poll(probe.inspectEnabled).toBe(true);
}
