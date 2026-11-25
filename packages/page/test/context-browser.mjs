/** @aiPurpose Exercise unsaved component/region Agent context in the real Page, Runtime and Chrome. */
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {join} from "node:path";

export async function verifyPageContext({page, v, button, binding, evidenceDir}) {
  await page.waitForFunction(() => globalThis.contextMount);
  await page.evaluate(() => globalThis.contextMount.open());
  await v('textarea[aria-label="反馈正文"]').waitFor();
  await page.waitForFunction(() => globalThis.contextMount.controller.getSnapshot().task === "review-draft");
  assert.equal(await button("记录").count(), 0);
  const annotation = "订单金额对齐不一致，请根据原组件和状态分析。无需先保存。";
  await v('textarea[aria-label="反馈正文"]').fill(annotation);
  await page.getByRole("button", {name: "处理订单 0"}).first().click();
  await button("改选对象").click();
  await v(".dv-selection-note").waitFor();
  await page.getByRole("button", {name: "处理订单 1"}).click();
  await v(".dv-selection-note").waitFor({state: "detached"});
  await page.waitForFunction(() => globalThis.contextMount.controller.getSnapshot().component?.displayName === "OrderCard");
  const selected = await page.evaluate(() => globalThis.contextMount.controller.getSnapshot());
  assert.equal(selected.annotation, annotation);
  assert.equal(selected.component.source.file.endsWith("App.tsx"), true);
  // Actual clipboard permission in this disposable context, followed by a separate denied path.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await button("采集现场并复制给 Agent").click();
  await v('textarea[aria-label="Agent 上下文"]').waitFor();
  await v('[aria-label="复制页面上下文"]').filter({hasText: "已复制，可直接粘贴"}).waitFor();
  const text = await v('textarea[aria-label="Agent 上下文"]').inputValue();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), text);
  for (const expected of [annotation, "组件：OrderCard", "App.tsx:", "count", "原始现场", "截图（单独附加图片）"]) assert(text.includes(expected), expected);
  assert(!text.includes("现场缺口")); assert(!text.includes("图片与使用边界"));
  assert(!/\b(?:dancingai|icomment) file\b/.test(text));
  await writeFile(join(evidenceDir, "component-context.txt"), text);
  await v('textarea[aria-label="Agent 上下文"]').scrollIntoViewIfNeeded();
  await page.screenshot({path: join(evidenceDir, "component-copy.png")});
  const images = await v('[aria-label="单独附加图片"] a').count();
  assert(images > 0, "Real screenshot is separately downloadable");
  const screenshot = await v('[aria-label="单独附加图片"] a').first().getAttribute("href");
  assert(screenshot.startsWith("data:image/"));
  await writeFile(join(evidenceDir, "original-component.png"), Buffer.from(screenshot.split(",")[1], "base64"));
  const session = binding.inspection.listSessions().find(value => value.projectId === "page-v2-browser");
  const issueScope = {projectId: session.projectId, sessionId: session.id};
  const issues = await binding.inspection.listIssues(issueScope, {});
  assert.equal(issues.issues.length, 0, "Copy never creates an Issue");
  assert.equal(await v('textarea[aria-label="反馈正文"]').inputValue(), annotation);
  // A region remains a region, and the user can still copy when clipboard access fails.
  await button("框选区域").click();
  await v(".dv-selection-note").waitFor();
  await page.mouse.move(45, 180); await page.mouse.down(); await page.mouse.move(380, 420, {steps: 6}); await page.mouse.up();
  await v(".dv-selection-note").waitFor({state: "detached"});
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {configurable: true, value: {writeText: async () => {throw new Error("denied by browser");}}}));
  await button("采集现场并复制给 Agent").click();
  await v('textarea[aria-label="Agent 上下文"]').waitFor();
  await v('[aria-label="复制页面上下文"]').filter({hasText: "手动复制全文"}).waitFor();
  const region = await v('textarea[aria-label="Agent 上下文"]').inputValue();
  assert(region.includes('"type": "region"')); assert(region.includes(annotation));
  await button("选择全文").click();
  assert.equal(await v('textarea[aria-label="Agent 上下文"]').evaluate(node => node.selectionEnd - node.selectionStart), region.length);
  await writeFile(join(evidenceDir, "region-context.txt"), region);
  await page.setViewportSize({width: 390, height: 844});
  await v('textarea[aria-label="Agent 上下文"]').scrollIntoViewIfNeeded();
  const box = await v(".dv-shell").boundingBox(); assert(box.x >= 0 && box.width <= 390);
  await page.screenshot({path: join(evidenceDir, "mobile-manual-copy.png")});
  const finalIssues = await binding.inspection.listIssues(issueScope, {});
  assert.equal(finalIssues.issues.length, 0);
  // Explicit disconnect leaves scratch copy available; no Runtime request is needed.
  await binding.close();
  await v('[aria-label="复制页面上下文"]').filter({hasText: "当前未连接，仍可复制文字"}).waitFor();
  await button("仅复制文字与对象").click();
  const plain = await v('textarea[aria-label="Agent 上下文"]').inputValue();
  assert(!plain.includes("原始现场")); assert(!plain.includes("现场缺口")); assert(!plain.includes("图片与使用边界")); assert(plain.includes(annotation));

  return [{scene: "direct-context", originalComponent: selected.component, clipboard: "actual Chromium clipboard success and explicit denial fallback", capturedImages: images, componentAndRegion: true, noIssuesCreated: true, draftPreserved: true, narrowViewport: true, disconnectedTextCopy: true}];
}
