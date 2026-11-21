/** Public UI acceptance helper. The integration owner supplies the real installed
 * React/local consumer, browser, service and evidence writer; this launches nothing. */
import assert from "node:assert/strict";
import { verifyVisibleCommentMovement } from "../lightweight/comment-movement.mjs";

/** Observe closed roots without changing their mode or any product state. Install
 * before navigation, as in the existing native public consumer. */
export async function installLocalPresentationObserver(page, selectors) {
  await selectors.register("local-ui", () => ({
    query(root, selector) {
      return this.queryAll(root, selector)[0] ?? null;
    },
    queryAll(root, selector) {
      const roots = (globalThis.__localPresentationRoots ?? []).filter(
        (scope) => scope.host.isConnected,
      );
      const owner = document.querySelector('[data-dancingai-page-tools="local"]');
      const boundary = root === document ? roots.find((scope) => scope.host === owner) : root;
      if (!boundary) return [];
      const within = (element) => {
        let node = element;
        while (node) {
          if (node === boundary || boundary.contains(node)) return true;
          const scope = node.getRootNode();
          node = scope instanceof ShadowRoot ? scope.host : null;
        }
        return false;
      };
      return [
        ...new Set(
          [boundary, ...roots.filter((scope) => scope !== boundary && within(scope.host))].flatMap(
            (scope) => [...scope.querySelectorAll(selector)],
          ),
        ),
      ];
    },
  }));
  await page.addInitScript(() => {
    globalThis.__localPresentationRoots = [];
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (options) {
      const root = attach.call(this, options);
      globalThis.__localPresentationRoots.push(root);
      return root;
    };
  });
}

/** Preconditions: a fresh private context, actual published /react or /local with
 * initiallyOpen, default presentation preference, two real business targets, and no
 * Runtime/plugin in this basic scene. saveBundle reads the actual download;
 * checkpoint retains a viewport screenshot plus supplied scalar state. */
export async function runLocalPresentationJourney({
  page,
  context,
  expect,
  businessTarget,
  saveBundle,
  checkpoint,
  nextBusinessTarget,
}) {
  const check = expect.configure({ timeout: 20_000 });
  let checkpoints = 0;
  async function record(name, value) {
    await checkpoint(name, value);
    checkpoints++;
  }
  page.setDefaultTimeout(20_000);
  const tools = page.locator("local-ui=.dv-tools");
  const launcher = tools.locator(".dv-tool-launcher");
  const comment = tools.locator('[data-surface="feedback"]');
  const body = comment.locator('local-ui=textarea[aria-label="反馈正文"]');
  await check(tools).toHaveCount(1);
  await check(tools).toHaveAttribute("data-mode", "lightweight");
  await check(body).toBeVisible();
  await check(body).toBeEnabled();
  await check(
    page.locator("local-ui=.inspection-local-toolbar,.inspection-local-panel"),
  ).toHaveCount(0);
  await check(
    launcher.getByRole("button", { name: "Runtime Inspection", exact: true }),
  ).toHaveCount(0);
  const editor = await body.elementHandle();
  const originalViewport = page.viewportSize();
  assert(
    originalViewport && nextBusinessTarget,
    "Declare a viewport and a different real business target",
  );
  await record("local-default-comments", {
    mode: "lightweight",
    sharedShell: true,
    noRuntimeControls: true,
  });
  const originalBody = await body.inputValue();
  await body.fill(originalBody || "评论移开，保留对象与原材料。");
  await launcher.getByRole("button", { name: "选择 HTML 元素", exact: true }).click();
  await check(launcher.getByRole("button", { name: "取消选择", exact: true })).toBeVisible();
  await businessTarget.click();
  await check(body).toBeVisible();
  await check(body).toHaveValue(/\[#1\]/);
  let expectedBody = await body.inputValue();
  const grip = comment.locator(':scope > header[aria-label="移动想法面板"]');
  const title = "同一 DancingAI 评论与材料";
  const titleInput = comment.locator('local-ui=input[aria-label="反馈标题"]');
  let originalTitle;
  async function reveal(control) {
    await check(control).toBeVisible();
    const box = await control.boundingBox(),
      viewport = page.viewportSize();
    assert(box && viewport, "No visible public control bounds");
    if (box.y < 0 || box.y + box.height > viewport.height) {
      // Use the original move grip to make lower controls reachable; do not write
      // private coordinates or use Escape (which changes the comment/picker mode).
      const point = await comment.boundingBox();
      const step = await comment.evaluate((node) =>
        Number.parseFloat(getComputedStyle(node).getPropertyValue("--dv-comment-key-step")),
      );
      assert(point && Number.isFinite(step) && step > 0);
      await grip.focus();
      for (let n = 0; n < Math.ceil(point.y / step); n++) await grip.press("ArrowUp");
    }
    await control.scrollIntoViewIfNeeded();
  }
  async function supporting(action) {
    const more = comment.locator("local-ui=details.composer-more");
    const inline = (await tools.getAttribute("data-mode")) === "lightweight";
    await check(more).toHaveCount(inline ? 1 : 0);
    const reopen = inline && (await more.getAttribute("open")) === null;
    const summary = more.locator(':scope > summary[aria-label="更多：资料、复制与提交"]');
    if (reopen) {
      await reveal(summary);
      await summary.click();
    }
    const result = await action();
    if (reopen) {
      await reveal(summary);
      await summary.click();
    }
    await reveal(body);
    return result;
  }
  await supporting(async () => {
    const titleButton = comment.getByRole("button", { name: "编辑反馈标题", exact: true });
    await reveal(titleButton);
    await titleButton.click();
    await check(titleInput).toBeVisible();
    originalTitle = await titleInput.elementHandle();
    await titleInput.fill(title);
    await titleInput.press("Enter");
    await check(titleInput).toBeHidden();
    await check(titleButton).toHaveText(title);
  });
  // The same original detail component is loaded by the actual object action.
  await comment.getByRole("button", { name: "对象资料", exact: true }).click();
  const html = tools.locator('[data-surface="html"]');
  await check(html).toBeVisible();
  await check.poll(() => html.locator("local-ui=[data-tree-node-id]").count()).toBeGreaterThan(0);
  await check(html.locator('local-ui=[aria-label="HTML 元素详情"]')).toHaveAttribute(
    "data-empty",
    "false",
  );
  await html.getByRole("button", { name: "关闭HTML Inspection", exact: true }).click();
  await check(body).toBeHidden();
  await launcher.getByRole("button", { name: "反馈", exact: true }).click();
  await check(body).toBeVisible();

  async function readInvariant() {
    await check(body).toHaveCount(1);
    await check(body).toBeEnabled();
    assert(
      await body.evaluate((node, original) => node === original, editor),
      "Local mode replaced the original editor",
    );
    await check(body).toHaveValue(expectedBody);
    assert(
      await titleInput.evaluate((node, original) => node === original, originalTitle),
      "Original title input replaced",
    );
    await check(titleInput).toHaveValue(title);
    const bundle = await supporting(async () => {
      const download = comment.locator('local-ui=button[aria-label="下载上下文 JSON"]');
      await reveal(download);
      await check(download).toBeEnabled();
      const [file, click] = await Promise.allSettled([
        page.waitForEvent("download", { timeout: 20_000 }),
        download.click(),
      ]);
      if (file.status !== "fulfilled" || click.status !== "fulfilled")
        throw new AggregateError(
          [file, click].filter((value) => value.status === "rejected").map((value) => value.reason),
          "Original bundle export did not complete",
        );
      return saveBundle(file.value);
    });
    return bundle;
  }
  // Movement's existing author helper requires controls in the same Locator; its
  // role/text queries pierce these actual open Ideas/Composer roots naturally.
  const initial = await readInvariant();
  await record("local-inline", { mode: "lightweight", originalEditor: true, bundle: initial });
  const inlineMove = await verifyVisibleCommentMovement({
    page,
    comment,
    expect: check,
    readInvariant,
  });
  const inlinePosition = { x: inlineMove.moved.x, y: inlineMove.moved.y };
  await record("local-inline-moved", inlineMove);
  const caret = await body.evaluate((node) => ({
    start: node.selectionStart,
    end: node.selectionEnd,
  }));
  await launcher.getByRole("button", { name: "切换标准模式", exact: true }).click();
  await check(tools).toHaveAttribute("data-mode", "standard");
  check(await readInvariant()).toEqual(initial);
  check(
    await body.evaluate((node) => ({ start: node.selectionStart, end: node.selectionEnd })),
  ).toEqual(caret);
  await check(launcher.getByRole("button", { name: "HTML Inspection", exact: true })).toBeVisible();
  const standardMove = await verifyVisibleCommentMovement({
    page,
    comment,
    expect: check,
    readInvariant,
  });
  await record("local-standard-moved", standardMove);
  await launcher.getByRole("button", { name: "切换精简模式", exact: true }).click();
  await check
    .poll(async () => {
      const box = await comment.boundingBox();
      return box && { x: box.x, y: box.y };
    })
    .toEqual(inlinePosition);
  check(await readInvariant()).toEqual(initial);
  await launcher.getByRole("button", { name: "收起 Inspection", exact: true }).click();
  await check(comment).toBeHidden();
  await launcher.getByRole("button", { name: "展开 Inspection", exact: true }).click();
  await check(launcher.getByRole("button", { name: "取消选择", exact: true })).toBeHidden();
  await launcher.getByRole("button", { name: "评论与已有想法", exact: true }).click();
  const originalRecord = comment.locator("local-ui=.ideas-row-open");
  await check(originalRecord).toHaveCount(1);
  await originalRecord.click();
  check(await readInvariant()).toEqual(initial);
  await record("local-same-record-reopen", { originalEditor: true, originalBundle: true });

  await page.setViewportSize({ width: 390, height: 844 });
  const narrow = await verifyVisibleCommentMovement({
    page,
    comment,
    expect: check,
    readInvariant,
  });
  const box = await grip.boundingBox(),
    before = await comment.boundingBox();
  assert(box && before, "Narrow comment/move grip is not reachable");
  const viewport = page.viewportSize();
  assert(
    box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= viewport.width &&
      box.y + box.height <= viewport.height,
  );
  const cdp = await context.newCDPSession(page);
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const dx = before.x >= 20 ? -20 : 20;
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y, id: 1 }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + dx, y, id: 1 }],
    });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }
  await check.poll(async () => (await comment.boundingBox())?.x).toBe(before.x + dx);
  check(await readInvariant()).toEqual(initial);
  await record("local-390-touch", {
    ...narrow,
    touchDelta: dx,
    originalEditor: true,
    originalBundle: true,
  });
  await page.setViewportSize(originalViewport);
  const point = await comment.boundingBox();
  assert(point);
  await launcher.getByRole("button", { name: "选择 HTML 元素", exact: true }).click();
  await check(launcher.getByRole("button", { name: "取消选择", exact: true })).toBeVisible();
  await nextBusinessTarget.click();
  await check(body).toHaveValue(/\[#2\]/);
  expectedBody = await body.inputValue();
  const extended = await readInvariant();
  check(extended.title).toBe(initial.title);
  check(extended.references.slice(0, initial.references.length)).toEqual(initial.references);
  check(extended.references).toHaveLength(initial.references.length + 1);
  check(extended.resources ?? []).toEqual(initial.resources ?? []);
  check(extended.images ?? []).toEqual(initial.images ?? []);
  await check
    .poll(async () => {
      const box = await comment.boundingBox();
      return box && { x: box.x, y: box.y };
    })
    .toEqual({ x: point.x, y: point.y });
  await record("local-new-target-retains-original", {
    originalEditor: true,
    originalReferences: true,
    positionRetained: true,
    bundle: extended,
  });
  return { checkpoints, originalEditor: true, originalBundle: true, noRuntimeRequired: true };
}
