import assert from "node:assert/strict";
import { verifyVisibleCommentMovement } from "./comment-movement.mjs";

/** Continue the real 2050 local -> full editor. Owns no host, service, grant or RPC. */
export async function runNativeCommentJourney({
  page,
  context,
  native,
  comment,
  expect,
  wire,
  saveBundle,
  stage,
  record,
  checkpoint,
}) {
  const check = expect.configure({ timeout: 20_000 });
  const { tools, launcher, editor } = native;
  const body = comment.getByRole("textbox", { name: "反馈正文", exact: true });
  const titleButton = comment.getByRole("button", { name: "编辑反馈标题", exact: true });
  const titleInput = comment.getByRole("textbox", { name: "反馈标题", exact: true, includeHidden: true });
  const grip = comment.getByRole("button", { name: "移动评论", exact: true });
  const title = "原评论标题与移动守恒";
  let expectedBody = "让评论移开，保留原对象与材料 [#1]";
  let expectedTarget = "OrderCard";
  let originalTitle;

  async function originalEditor() {
    await check(comment).toBeVisible();
    await check(body).toHaveCount(1);
    await check(body).toBeVisible();
    await check(body).toBeEnabled();
    assert(await body.evaluate((node, original) => node === original, editor), "Original local editor replaced");
    await check(body).toHaveValue(expectedBody);
    if ((await tools.getAttribute("data-mode")) === "lightweight") {
      await check(comment.getByRole("button", { name: "对象资料", exact: true }).locator("strong"))
        .toHaveText(expectedTarget);
    }
    if (originalTitle) {
      assert(await titleInput.evaluate((node, original) => node === original, originalTitle), "Original title input replaced");
      await check(titleInput).toHaveValue(title);
    }
  }

  // Inline moves secondary controls into this real disclosure. Standard removes
  // the details node altogether; neither mode promises an always-visible title.
  async function supporting(action) {
    const mode = await tools.getAttribute("data-mode");
    assert(["lightweight", "standard"].includes(mode), "Unknown full presentation");
    const more = comment.locator("details.composer-more");
    const inline = mode === "lightweight";
    await check(more).toHaveCount(inline ? 1 : 0);
    let wasOpen = false;
    if (inline) {
      wasOpen = (await more.getAttribute("open")) !== null;
      if (!wasOpen) {
        const summary = more.locator(':scope > summary[aria-label="更多：资料、复制与提交"]');
        await reveal(summary, "open-supporting");
        await summary.click();
      }
      await check(more).toHaveAttribute("open", "");
    }
    const result = await action();
    if (inline && !wasOpen) {
      const summary = more.locator(':scope > summary[aria-label="更多：资料、复制与提交"]');
      await reveal(summary, "return-from-supporting");
      await summary.click();
      await check(more).not.toHaveAttribute("open", "");
    }
    // Return from supporting controls through normal scrolling, without Escape
    // (which may cancel the inline comment) or injecting focus/caret state.
    await reveal(body, "return-to-original-body");
    return result;
  }

  const sessions = () => [...new Set(wire
    .filter((value) => value.direction === "sent" && typeof value.sessionId === "string")
    .map((value) => value.sessionId))].sort();
  async function readInvariant() {
    const bundle = await supporting(async () => {
      const downloadButton = comment.getByRole("button", { name: "下载上下文 JSON", exact: true });
      await check(downloadButton).toBeVisible();
      await check(downloadButton).toBeEnabled();
      await reveal(downloadButton, "download-full-bundle");
      const [download, click] = await Promise.allSettled([
        page.waitForEvent("download", { timeout: 20_000 }),
        downloadButton.click(),
      ]);
      const failures = [download, click].filter((value) => value.status === "rejected");
      if (failures.length) {
        record({ name: "download-outcomes", event: download.status, click: click.status,
          ...(download.status === "rejected" ? { eventError: String(download.reason) } : {}),
          ...(click.status === "rejected" ? { clickError: String(click.reason) } : {}),
        });
        throw new AggregateError(failures.map((value) => value.reason), "Public bundle click/download did not both complete");
      }
      return saveBundle(download.value);
    });
    await originalEditor();
    const observedSessions = sessions();
    assert(observedSessions.length > 0, "No passive original WS session");
    return { bundle, sessions: observedSessions };
  }
  async function point() {
    const bounds = await comment.boundingBox();
    assert(bounds, "Original comment has no visible bounds");
    return { x: bounds.x, y: bounds.y };
  }
  async function atPoint(expected) {
    await check.poll(point).toEqual(expected);
  }
  async function reachable(control) {
    await check(control).toBeVisible();
    await check.poll(async () => {
      const bounds = await control.boundingBox(), viewport = page.viewportSize();
      return !!bounds && !!viewport && bounds.x >= 0 && bounds.y >= 0 &&
        bounds.x + bounds.width <= viewport.width && bounds.y + bounds.height <= viewport.height;
    }).toBe(true);
  }
  async function moveToTop(reason) {
    await reachable(grip);
    const before = await point();
    const keyStep = await comment.evaluate((node) =>
      Number.parseFloat(getComputedStyle(node).getPropertyValue("--dv-comment-key-step")),
    );
    assert(Number.isFinite(keyStep) && keyStep > 0, "No declared comment keyboard step");
    const upKeys = Math.ceil(before.y / keyStep);
    await grip.focus();
    for (let n = 0; n < upKeys; n++) await grip.press("ArrowUp");
    await atPoint({ x: before.x, y: 0 });
    record({ name: "public-comment-access", reason, before, keyStep, upKeys, after: await point(), privatePositionWrites: false });
  }
  async function reveal(control, reason) {
    await check(control).toBeVisible();
    const bounds = await control.boundingBox(), viewport = page.viewportSize();
    assert(bounds && viewport, "No public control bounds/declared viewport");
    if (bounds.y < 0 || bounds.y + bounds.height > viewport.height) {
      // Service submission and retained-reference controls can make either
      // presentation taller. Move the fixed shell through its public grip, then
      // let ordinary scrolling reveal the control within its actual ancestors.
      await moveToTop(reason);
    }
    await control.scrollIntoViewIfNeeded({ timeout: 20_000 });
    await reachable(control);
  }
  async function unchanged(initial) {
    assert.deepEqual(await readInvariant(), initial, "Original full bundle/session changed");
  }
  async function move(name, initial) {
    stage(name);
    await unchanged(initial);
    const result = await verifyVisibleCommentMovement({ page, comment, expect: check, readInvariant });
    record({ name, ...result });
    return point();
  }

  stage("title-disclosure-and-bundle");
  await check(tools).toHaveAttribute("data-mode", "lightweight");
  await check(tools).toHaveAttribute("data-picking", "false");
  await body.fill(expectedBody);
  await supporting(async () => {
    await reveal(titleButton, "edit-original-title");
    await titleButton.click();
    await check(titleInput).toBeVisible();
    originalTitle = await titleInput.elementHandle();
    assert(originalTitle, "No actual title editor");
    await titleInput.fill(title);
    await titleInput.press("Enter");
    await check(titleInput).toBeHidden();
    await check(titleButton).toHaveText(title);
  });
  const initial = await readInvariant();
  assert.equal(initial.bundle.format, "harness.context-bundle");
  assert.equal(initial.bundle.version, 1);
  assert.equal(initial.bundle.body, expectedBody);
  assert.equal(initial.bundle.title, title);
  assert.equal(initial.bundle.references.length, 1);
  assert.equal(initial.bundle.references[0].id, 1);
  const first = initial.bundle.references[0].context;
  assert.equal(first.kind, "component");
  assert.equal(first.basis, "runtime");
  assert.equal(first.component.displayName, "OrderCard");
  assert(initial.sessions.includes(first.scope.sessionId), "Reference outside the naturally observed session");
  record({ name: "title-disclosure-and-bundle", sameEditor: true, titleEntered: true, realReference: true });

  const lightPosition = await move("lightweight-movement", initial);
  await checkpoint("01-lightweight");
  stage("standard-movement");
  await launcher.getByRole("button", { name: "切换标准模式", exact: true }).click();
  await check(tools).toHaveAttribute("data-mode", "standard");
  const standardPosition = await move("standard-movement", initial);
  await checkpoint("02-standard");

  stage("close-reopen-original-record");
  // Standard closes the existing idea, whereas inline Cancel resumes picking.
  // Reopening does not imply library mode: enter it explicitly and select the
  // original titled record, not whichever row happens to be first.
  await comment.getByRole("button", { name: "关闭想法", exact: true }).click();
  await check(comment).toBeHidden();
  await launcher.getByRole("button", { name: "反馈", exact: true }).click();
  await check(comment).toBeVisible();
  const view = comment.getByRole("tab", { name: "反馈记录", exact: true });
  await view.click();
  await check(view).toHaveAttribute("aria-selected", "true");
  const list = comment.getByRole("list", { name: "草稿列表", exact: true });
  await check(list).toBeVisible();
  const row = list.getByRole("listitem").filter({ has: page.getByText(title, { exact: true }) });
  await check(row).toHaveCount(1);
  await check(row.locator(".ideas-row-title")).toHaveText(title);
  await row.locator(".ideas-row-open").click();
  await check(comment.getByRole("button", { name: "反馈记录", exact: true })).toHaveAttribute("aria-expanded", "false");
  await check(list).toBeHidden();
  await atPoint(standardPosition);
  await unchanged(initial);
  record({ name: "close-reopen-original-record", sameEditorTitle: true, sameBundleSession: true, samePosition: true });

  stage("mode-position-return");
  await launcher.getByRole("button", { name: "切换精简模式", exact: true }).click();
  await check(tools).toHaveAttribute("data-mode", "lightweight");
  await atPoint(lightPosition);
  await unchanged(initial);
  record({ name: "mode-position-return", sameEditorTitle: true, sameBundleSession: true, samePosition: true });

  stage("390-viewport");
  await page.setViewportSize({ width: 390, height: 844 });
  await originalEditor();
  await move("390-viewport", initial);
  // A normal edit interaction must not claim the dedicated move gesture.
  const beforeEditing = await point();
  await body.click();
  await check(grip).not.toHaveAttribute("data-hui-dragging", "");
  await atPoint(beforeEditing);
  await unchanged(initial);

  stage("touch-movement");
  const beforeTouch = await point();
  const g = await grip.boundingBox(), viewport = page.viewportSize();
  assert(g && viewport, "No reachable move control");
  const dy = beforeTouch.y >= 36 ? -36 : viewport.height - g.y - g.height >= 36 ? 36 : undefined;
  assert(dy !== undefined, "Finite touch scene has no 36px movement route");
  const cdp = await context.newCDPSession(page);
  try {
    const x = g.x + g.width / 2, y = g.y + g.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + dy, id: 1 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await atPoint({ x: beforeTouch.x, y: beforeTouch.y + dy });
    await unchanged(initial);
    const afterTouch = await point(), cancelGrip = await grip.boundingBox();
    assert(cancelGrip);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{
      x: cancelGrip.x + cancelGrip.width / 2, y: cancelGrip.y + cancelGrip.height / 2, id: 2,
    }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await check(grip).not.toHaveAttribute("data-hui-dragging", "");
    await atPoint(afterTouch);
  } finally {
    await cdp.detach();
  }
  record({ name: "touch-movement", emulatedTouch: true, realDevice: false, bundleSessionPreserved: true, cancelStable: true });

  stage("viewport-content-reachable");
  await page.setViewportSize({ width: 390, height: 500 });
  await reachable(grip);
  // Reachability preserves the grip, not the entire panel bottom. Bring the
  // retained panel up using the same public keyboard route before scrolling
  // lower controls; scrollIntoView alone cannot move a fixed offscreen shell.
  await moveToTop("shrunken-viewport");
  const cancel = comment.getByRole("button", { name: "取消", exact: true });
  await reveal(cancel, "narrow-cancel");
  await reveal(body, "narrow-original-body");
  await unchanged(initial);
  await reachable(grip);
  await checkpoint("03-narrow-touch");
  record({ name: "viewport-content-reachable", moveCancelBodyReachable: true, sameBundleSession: true });

  stage("new-target-manual-placement");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await unchanged(initial);
  // Real keyboard navigation records the insertion point in the original
  // editor. New capture adds exactly one marker there; no setSelectionRange.
  await body.press("Control+End");
  assert.equal(await body.evaluate((node) => node.selectionStart), expectedBody.length);
  const beforePick = await point();
  await launcher.getByRole("button", { name: "选择组件", exact: true }).click();
  await check(tools).toHaveAttribute("data-picking", "true");
  await check(launcher.getByRole("button", { name: "取消选择", exact: true })).toBeVisible();
  await page.getByRole("heading", { name: "订单工作台", exact: true }).click();
  expectedBody += `[#${initial.bundle.nextId}]`;
  expectedTarget = "App";
  await check(tools).toHaveAttribute("data-picking", "false");
  await originalEditor();
  // Prove the picker restored the same manual point before any deliberate
  // movement to reach export controls can establish a new user position.
  await atPoint(beforePick);
  const updated = await readInvariant();
  assert.deepEqual(updated.sessions, initial.sessions);
  assert.deepEqual(updated.bundle.references.slice(0, -1), initial.bundle.references, "Original reference/material changed");
  assert.equal(updated.bundle.references.length, initial.bundle.references.length + 1);
  const added = updated.bundle.references.at(-1);
  assert.equal(added.id, initial.bundle.nextId);
  assert.equal(added.context.kind, "component");
  assert.equal(added.context.basis, "runtime");
  assert.equal(added.context.component.displayName, "App");
  assert.notEqual(added.context.component.id, first.component.id);
  assert.equal(added.context.scope.sessionId, first.scope.sessionId);
  assert.deepEqual(updated.bundle, {
    ...initial.bundle,
    body: expectedBody,
    references: [...initial.bundle.references, added],
    nextId: initial.bundle.nextId + 1,
  });
  record({ name: "new-target-manual-placement", sameEditorTitleSession: true, oldMaterialsPreserved: true, realNewReference: true, manualPositionRestoredBeforeExport: true });
}
