/** Attach to real Chrome sidepanel targets, which Playwright deliberately omits from context.pages(). */
export async function attachTarget(cdp, targetId) {
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId });
  let sequence = 0;
  const pending = new Map();
  const listeners = new Map();
  const receive = (event) => {
    if (event.sessionId !== sessionId) return;
    const reply = JSON.parse(event.message);
    if (reply.method)
      for (const listener of listeners.get(reply.method) ?? []) listener(reply.params);
    const task = pending.get(reply.id);
    if (task) {
      pending.delete(reply.id);
      reply.error
        ? task.reject(new Error(JSON.stringify(reply.error)))
        : task.resolve(reply.result);
    }
  };
  cdp.on("Target.receivedMessageFromTarget", receive);
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("CDP target timed out: " + method));
      }, 15000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      void cdp
        .send("Target.sendMessageToTarget", {
          sessionId,
          message: JSON.stringify({ id, method, params }),
        })
        .catch(reject);
    });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const wait = async (expression, label) => {
    const found = await evaluate(
      `new Promise(resolve=>{const deadline=Date.now()+10000;const check=()=>{if(${expression})resolve(true);else if(Date.now()>deadline)resolve(false);else setTimeout(check,50);};check();})`,
    );
    if (!found)
      throw new Error(
        "Sidepanel wait failed: " + label + "; " + (await evaluate("document.body.innerText")),
      );
  };
  return {
    send,
    evaluate,
    wait,
    on(method, listener) {
      const items = listeners.get(method) ?? [];
      items.push(listener);
      listeners.set(method, items);
    },
    click: (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`),
    clickText: (text) =>
      evaluate(
        `[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(text)}).click()`,
      ),
    fill: (selector, value) =>
      evaluate(
        `(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
      ),
    check: (selector) =>
      evaluate(`document.querySelector(${JSON.stringify(selector)}).checked=true`),
    text: (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent`),
    async screenshot(path) {
      const { writeFile } = await import("node:fs/promises");
      const image = await send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: false,
      });
      await writeFile(path, Buffer.from(image.data, "base64"));
    },
    close() {
      cdp.off("Target.receivedMessageFromTarget", receive);
      return cdp.send("Target.detachFromTarget", { sessionId });
    },
  };
}
