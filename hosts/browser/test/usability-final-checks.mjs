/** @aiPurpose Check the final UI seams once; the prior run retains picker/Page/recovery evidence. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expandOpaqueId } from "@dancingai/inspection-contracts/values";

export async function finalChecks({
  panel,
  page,
  native,
  project,
  context,
  evidence,
  checks,
  openPlain,
}) {
  await panel.evaluate(`(()=>{
    globalThis.feedbackCalls=[];
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage=async(message,...args)=>{const reply=await send(message,...args);if(message?.channel==='harness:feedback/1')feedbackCalls.push({message,reply});return reply;};
    const write=navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText=async text=>{try{await write(text);globalThis.copiedReference=text;}catch(error){globalThis.clipboardFailure={name:error.name,message:error.message,focused:document.hasFocus()};throw error;}};
  })()`);
  let reference, href;
  if (process.env.BROWSER_USABILITY_FINAL_TEXT_ONLY !== "1") {
    // One original Issue supplies a real copy/history destination; previous component battery is not rerun.
    await panel.click('[aria-label="展开 InspectionSample 的子组件"]');
    await panel.wait(
      'document.querySelector("[aria-label=InspectionChild]")',
      "component supplied by producer",
    );
    await panel.click('[aria-label="InspectionChild"]');
    await panel.clickText("写评论");
    await panel.wait('document.querySelector(".comment-editor textarea")', "direct editor");
    assert(
      await panel.evaluate(
        'document.activeElement===document.querySelector(".comment-editor textarea")',
      ),
    );
    await panel.evaluate(
      `(()=>{const el=document.querySelector('.comment-editor textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'保存后的引用应能准确打开这条原评论。');el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
    await panel.wait(
      `[...document.querySelectorAll('button')].some(el=>el.textContent.trim()==='保存评论'&&!el.disabled)`,
      "plan ready",
    );
    await panel.screenshot(join(evidence, "editor-360.png"));
    await panel.clickText("保存评论");
    await panel.wait('document.querySelector(".save-confirmed")', "original issue saved");
    await panel.wait(
      'document.querySelector(".saved-screenshot")?.naturalWidth>0',
      "saved thumbnail rendered",
    );
    await panel.screenshot(join(evidence, "saved-360.png"));
    const issue = await panel.evaluate(
      'uiReplies.filter(x=>x.action==="create").at(-1).result.value.issue',
    );
    await panel.send("Page.bringToFront");
    const copyBox = await panel.evaluate(
      `(()=>{const el=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='复制评论引用');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`,
    );
    await panel.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      button: "left",
      clickCount: 1,
      ...copyBox,
    });
    await panel.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      button: "left",
      clickCount: 1,
      ...copyBox,
    });
    await panel.wait("globalThis.copiedReference", "actual clipboard write completed");
    reference = await panel.evaluate("globalThis.copiedReference");
    const [grammar, ...parts] = reference.split(":");
    assert.equal(grammar, "inspection2");
    assert.deepEqual(
      parts.slice(0, 3).map((x) => expandOpaqueId(decodeURIComponent(x))),
      [issue.scope.projectId, issue.scope.sessionId, issue.id],
    );
    assert.equal(parts[3], String(issue.revision));
    const oldReference = `inspection:${issue.scope.projectId}:${issue.scope.sessionId}:${issue.id}:${issue.revision}`;
    assert(reference.length < oldReference.length);
    await panel.wait('document.querySelector(".saved-location a")', "exact original history link");
    href = await panel.evaluate('document.querySelector(".saved-location a").href');
    const destination = new URL(href),
      query = new URLSearchParams(destination.hash.split("?")[1]);
    assert.equal(query.get("session"), issue.scope.sessionId);
    assert.equal(query.get("issue"), issue.id);
    assert.equal(query.get("version"), String(issue.revision));
    const opened = context.waitForEvent("page");
    await panel.click(".saved-location a");
    const historyPage = await opened;
    await historyPage.waitForURL(href);
    await historyPage.close();
    await page.bringToFront();
    await writeFile(
      join(evidence, "original-reference.json"),
      JSON.stringify({ issue, reference, oldReference, href }, null, 2),
    );
    checks.push(
      "Saved comment writes a lossless compact inspection2 reference to the actual clipboard and opens original session/Issue/revision URL",
    );
    await panel.clickText("继续评论");
  }
  await page.locator("h1").evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise((resolve,reject)=>{
      let quiet;const deadline=setTimeout(()=>{observer.disconnect();clearTimeout(quiet);reject(new Error("Fixture did not settle before explicit capture"));},5000);
      const done=()=>{observer.disconnect();clearTimeout(deadline);resolve();};
      const reset=()=>{clearTimeout(quiet);quiet=setTimeout(done,700);};
      const observer=new MutationObserver(reset);observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});reset();
    });
  });
  await panel.clickText("选文批注");
  await panel.wait(
    '!document.querySelector(".feedback [data-refresh]").disabled',
    "automatic text capture finished",
  );
  await panel.fill(".feedback [data-body]", "选文批注：请保持标题和页面内容一致。");
  await panel.wait(
    '!document.querySelector(".feedback [data-save]").disabled',
    "selected text preview ready",
  );
  assert(
    await panel.evaluate(
      'document.querySelector(".feedback [data-selection]").textContent.includes("Browser inspection sample")',
    ),
  );
  await writeFile(
    join(evidence, "text-capture.json"),
    JSON.stringify(
      await panel.evaluate(
        'chrome.runtime.sendMessage({channel:"harness:feedback/1",operation:"state"})',
      ),
      null,
      2,
    ),
  );
  await panel.screenshot(join(evidence, "text-editor-360.png"));
  await panel.click(".feedback [data-save]");
  await panel.wait(
    'document.querySelector(".feedback [data-status]").textContent.includes("文字评论已保存")',
    "text save confirmed",
  );
  await panel.wait(
    'document.querySelector(".saved-feedback-screenshot")?.naturalWidth>0',
    "persisted text image decoded",
  );
  const textImage = await panel.evaluate(
    'document.querySelector(".saved-feedback-screenshot").src',
  );
  const textRead = await panel.evaluate(
    'feedbackCalls.filter(x=>x.message.operation==="screenshot").at(-1)',
  );
  assert.equal(textRead.reply.screenshot.status, "available");
  assert.equal(textRead.reply.screenshot.dataUrl, textImage);
  await writeFile(
    join(evidence, "text-bitmap.png"),
    Buffer.from(textImage.split(",")[1], "base64"),
  );
  await panel.screenshot(join(evidence, "text-saved-360.png"));
  await panel.click(".feedback [data-continue]");
  await panel.wait(
    '!document.querySelector(".feedback [data-editor]").hidden&&!document.querySelector(".feedback [data-refresh]").disabled',
    "continue opens new editor",
  );
  assert.equal(await panel.evaluate('document.querySelector(".feedback [data-body]").value'), "");
  assert(
    await panel.evaluate(
      'document.activeElement===document.querySelector(".feedback [data-body]")',
    ),
  );
  checks.push(
    "Selected text saves default real persisted bitmap; continue opens an empty focused editor without replaying the original save",
  );
  await panel.clickText("返回页面意见");
  await panel.send("Emulation.setDeviceMetricsOverride", {
    width: 320,
    height: 620,
    deviceScaleFactor: 1,
    mobile: false,
  });
  assert(await panel.evaluate("document.documentElement.scrollWidth<=innerWidth"));
  await panel.screenshot(join(evidence, "navigation-320.png"));
  await openPlain();
  await native(project);
  await panel.wait('document.querySelector(".page-availability")', "ordinary page alternative");
  await panel.screenshot(join(evidence, "ordinary-entry-320.png"));
  // A separate explicit capture follows the broker's documented 600ms interval.
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,700)));
  await panel.clickText("给网页留言");
  await panel.wait(
    '!document.querySelector(".feedback [data-refresh]").disabled',
    "ordinary capture settled",
  );
  await panel.fill(".feedback [data-body]", "普通网页留言：默认附上当前页面图片。");
  await panel.wait(
    '!document.querySelector(".feedback [data-save]").disabled',
    "ordinary preview ready",
  );
  await panel.screenshot(join(evidence, "ordinary-editor-320.png"));
  await panel.click(".feedback [data-save]");
  await panel.wait(
    'document.querySelector(".feedback [data-status]").textContent.includes("文字评论已保存")',
    "ordinary saved",
  );
  await panel.wait(
    'feedbackCalls.filter(x=>x.message.operation==="screenshot"&&x.reply.screenshot?.status==="available").length>=2',
    "second original persisted image read",
  );
  const ordinaryRead = await panel.evaluate(
    'feedbackCalls.filter(x=>x.message.operation==="screenshot").at(-1)',
  );
  assert.equal(ordinaryRead.reply.screenshot.status, "available");
  assert.notEqual(ordinaryRead.message.input.intentId, textRead.message.input.intentId);
  const originalSave = await panel.evaluate(
    'feedbackCalls.filter(x=>x.message.operation==="save").at(-1)',
  );
  assert.equal(originalSave.reply.outcome.status, "committed");
  const originalRecord = originalSave.reply.state.pending.find(
    (record) => record.intent.id === ordinaryRead.message.input.intentId,
  );
  assert(
    originalRecord &&
      originalRecord.intent.request.body.text === "普通网页留言：默认附上当前页面图片。",
  );
  await panel.wait(
    `[...document.querySelectorAll('.saved-feedback-screenshot')].some(img=>img.naturalWidth>0&&img.src===${JSON.stringify(ordinaryRead.reply.screenshot.dataUrl)})`,
    "ordinary persisted image displayed",
  );
  await writeFile(
    join(evidence, "ordinary-bitmap.png"),
    Buffer.from(ordinaryRead.reply.screenshot.dataUrl.split(",")[1], "base64"),
  );
  assert(
    await panel.evaluate(
      'document.querySelector(".feedback [data-pending] article").textContent.includes("普通网页留言：默认附上当前页面图片。")',
    ),
  );
  await panel.screenshot(join(evidence, "ordinary-saved-320.png"));
  const calls = await panel.evaluate("globalThis.feedbackCalls");
  assert.equal(calls.filter((x) => x.message.operation === "save").length, 2);
  await writeFile(join(evidence, "feedback-calls.json"), JSON.stringify(calls, null, 2));
  checks.push(
    "Ordinary page without Runtime provides usable feedback with real saved screenshot at 320px; one create for each of two ordinary comments",
  );
  return {
    reference,
    href,
    historyMarker:
      "separate historical callback tests; persisted reload chain belongs to examples final acceptance",
  };
}
