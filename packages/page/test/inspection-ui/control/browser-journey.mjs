/** @aiPurpose Exercise the real terminal UI consuming the extracted feature, with real Runtime/server evidence. */
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";

export async function installPageControlProbe(page) {
  await page.addInitScript(() => {
    const attach = Element.prototype.attachShadow;
    globalThis.inspectionClosedRoots = [];
    Element.prototype.attachShadow = function (options) {
      const root = attach.call(this, options);
      if (options.mode === "closed") globalThis.inspectionClosedRoots.push(root);
      return root;
    };
  });
}

export async function verifyPageControlJourney(page, session, binding, screenshotPath) {
  await waitTask(page, "idle");
  if (screenshotPath) {
    await page.screenshot({path: screenshotPath.replace(/\.png$/, '-open.png')});
    await page.evaluate(() => {
      const root = globalThis.inspectionClosedRoots.find(root => root.querySelector('[data-dai-page-control="surface"]'));
      root.querySelector('[aria-label="收起页面工具"]').click();
    });
    await page.waitForFunction(() => globalThis.inspectionClosedRoots.some(root => root.querySelector('[data-presentation="docked"]')));
    await page.screenshot({path: screenshotPath.replace(/\.png$/, '-collapsed.png')});
  }
  await action(page, "pick");
  await waitTask(page, "inspect-selecting");
  await page.getByRole("button", { name: "Business count 1", exact: true }).click();
  await waitTask(page, "inspect-result");
  const selected = await surface(page);
  assert.equal(selected.control, "none");
  await page.getByRole("button", { name: "Business count 1", exact: true }).waitFor();
  assert.match(selected.text, /App/);
  await action(page, "dismiss-result");
  await waitTask(page, "idle");
  await action(page, "review");
  await waitTask(page, "review-selecting");
  await page.getByRole("heading", { name: "Observed business", exact: true }).click();
  await waitTask(page, "review-draft");
  assert.equal((await surface(page)).control, "none");
  await page.evaluate(() => {
    const root = globalThis.inspectionClosedRoots.find((root) =>
      root.querySelector('[data-dai-page-control="surface"]'),
    );
    const input = root.querySelector("textarea");
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(
      input,
      "Captured from the real page-control feature",
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await action(page, "submit-review");
  await waitTask(page, "submitted");
  const submitted = await surface(page);
  assert.match(submitted.text, /评论已保存/);
  const catalogue = binding.inspection.createRetainedCatalog({
    authorityId: "browser-test",
    projectId: session.projectId,
  });
  const issues = await catalogue.issues({ retainedSessionId: session.id });
  assert.equal(issues.status, "ok");
  const issue = issues.issues.find(
    (issue) => issue.annotation.content === "Captured from the real page-control feature",
  );
  assert(issue, JSON.stringify(issues));
  assert.equal(issue.target.type, "component");
  assert.equal(issue.component.displayName, "App");
  await action(page, "submission-details");
  await page.waitForFunction(() => {
    const root = globalThis.inspectionClosedRoots.find((root) =>
      root.querySelector('[data-dai-page-control="surface"]'),
    );
    return (
      root?.textContent.includes("已存评论") &&
      !root.textContent.includes("正在读取已存内容")
    );
  });
  const retained = await binding.inspection
    .createRetainedReader({ authorityId: "browser-test", projectId: session.projectId })
    .read({ retainedSessionId: session.id, issueId: issue.id, expectedRevision: issue.revision });
  assert.equal(retained.status, "found");
  if (process.env.INSPECTION_FEATURE_CAPTURE === "1" && screenshotPath) {
    assert.equal(retained.snapshot.trace.issue.evidence.screenshot.status, "captured", JSON.stringify(retained.snapshot.trace.issue.evidence.screenshot));
    const reference = retained.snapshot.trace.issue.evidence.screenshot.references[0];
    const bitmap = await binding.inspection.callRuntime(session.id, "get_issue_screenshot", {issueId:issue.id, referenceId:reference.id});
    assert.equal(bitmap.status, "found");
    await writeFile(screenshotPath.replace(/\.png$/, '-bitmap.png'), Buffer.from(bitmap.base64, 'base64'), {flag:'wx'});
  }

  assert(
    retained.snapshot.trace.issue.evidence.state.status === "captured",
    JSON.stringify(retained.snapshot.trace.issue.evidence),
  );
  await page.waitForFunction(() => {
    const root = globalThis.inspectionClosedRoots.find((root) =>
      root.querySelector('[data-dai-page-control="surface"]'),
    );
    return [...root.querySelectorAll("summary")].some((summary) => summary.textContent === "State");
  });
  const stateText = await page.evaluate(() => {
    const root = globalThis.inspectionClosedRoots.find((root) =>
      root.querySelector('[data-dai-page-control="surface"]'),
    );
    const summary = [...root.querySelectorAll("summary")].find(
      (summary) => summary.textContent === "State",
    );
    summary.click();
    return summary.parentElement.textContent;
  });
  assert.match(stateText, /count/);
  if (screenshotPath) await page.screenshot({ path: screenshotPath });
  await page.keyboard.press("Escape");
  await action(page, "remove");
  await page.waitForFunction(() => !document.querySelector("[data-dancingai-review-control-host]"));
  assert.equal(
    binding.inspection.listSessions()[0]?.id,
    session.id,
    "Closing the feature must preserve business Runtime",
  );
  await page.getByRole("button", { name: "Business count 1", exact: true }).click();
  await page.getByRole("button", { name: "Business count 2", exact: true }).waitFor();
  return {
    pick: "exact-component",
    review: "canonical-issue",
    issueId: issue.id,
    namedStateRetained: true,
    featureRemoved: true,
    runtimePreserved: true,
  };
}
async function action(page, name) {
  await page.evaluate((name) => {
    const root = globalThis.inspectionClosedRoots.find(root => root.querySelector('[data-dai-page-control="surface"]'));
    if (!root?.querySelector(`[data-dai-action="${name}"]`)) root?.querySelector('[data-dai-action="open-panel"]')?.click();
  }, name);
  await page.waitForFunction((name) => {
    const root = globalThis.inspectionClosedRoots.find((root) =>
      root.querySelector('[data-dai-page-control="surface"]'),
    );
    const control = root?.querySelector(`[data-dai-action="${name}"]`);
    return control && !control.disabled;
  }, name);
  await page.evaluate((name) => {
    const root = globalThis.inspectionClosedRoots.find((root) =>
      root.querySelector('[data-dai-page-control="surface"]'),
    );
    root.querySelector(`[data-dai-action="${name}"]`).click();
  }, name);
}
async function waitTask(page, task) {
  await page.waitForFunction(
    (task) =>
      globalThis.inspectionClosedRoots.some((root) =>
        root.querySelector(`[data-dai-page-control="surface"][data-task="${task}"]`),
      ),
    task,
  );
}
async function surface(page) {
  return page.evaluate(() => {
    const root = globalThis.inspectionClosedRoots.find((root) =>
      root.querySelector('[data-dai-page-control="surface"]'),
    );
    const element = root.querySelector('[data-dai-page-control="surface"]');
    return { control: element.dataset.control, text: root.textContent };
  });
}

export async function beginPagePick(page) {
  await waitTask(page, "idle");
  await action(page, "pick");
  await waitTask(page, "inspect-selecting");
}
