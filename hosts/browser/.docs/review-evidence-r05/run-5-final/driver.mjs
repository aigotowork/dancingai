/** @aiPurpose Exercise explicit shortcut screenshot intent, real PNG capture and original-request recovery in isolated Chrome. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer as httpServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { WebSocket } from "ws";
import { isGetIssueScreenshotResult } from "@dancingai/inspection-contracts/protocol";
import { chromium, expect } from "@playwright/test";
import { createMultiProjectApplication } from "@dancingai/api";
import { initializeLocalProject, projectRegistration } from "@dancingai/api/projects/node";
import { createProjectDirectoryClient, projectTransport } from "@dancingai/api/projects";
import { attachTarget } from "./cdp-target.mjs";

const root = resolve(import.meta.dirname, "../../.."),
  app = join(root, "apps/browser");
const development = createRequire(join(root, "examples/admin/package.json"));
const { createServer } = await import(pathToFileURL(development.resolve("vite")));
const react = (await import(pathToFileURL(development.resolve("@vitejs/plugin-react")))).default;
const { debugToolsPlugin } = await import(
  pathToFileURL(join(root, "capabilities/inspection/vite-plugin/dist/index.js"))
);
const directory = await realpath(await mkdtemp(join(tmpdir(), "harness-browser-projects-")));
const evidence =
  process.env.BROWSER_R05_EVIDENCE;
if (!evidence) throw new Error("Set BROWSER_R05_EVIDENCE to a new empty output directory");
const candidate = resolve(process.env.BROWSER_R05_ARTIFACT ?? join(app, "dist-r05"));
await mkdir(evidence, { recursive: true });
if ((await readdir(evidence)).length) throw new Error("Preserve existing evidence; choose an empty directory");
const checks = [],
  errors = [],
  hashes = {},
  vites = [];
let host, context, panel, result;
let captureMode = "capture";
const captures = [], checkpoints = [];
const provider = process.env.BROWSER_R05_PROVIDER !== "absent";
async function files(path, prefix = "") {
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const file = join(path, entry.name),
      label = prefix + entry.name;
    if (entry.isDirectory()) await files(file, label + "/");
    else
      hashes[label] = createHash("sha256")
        .update(await readFile(file))
        .digest("hex");
  }
}
async function unusedPort() {
  const server = httpServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((done) => server.close(done));
  return port;
}
const local = (operation) =>
  panel.evaluate(
    `chrome.runtime.sendMessage(${JSON.stringify({ channel: "harness:local-server/1", ...operation })})`,
  );
const snapshot = () => local({ operation: "state" });
try {
  await files(candidate);
  await cp(import.meta.filename,join(evidence,'driver.mjs'));
  hashes['driver.mjs']=createHash('sha256').update(await readFile(import.meta.filename)).digest('hex');
  await cp(candidate, join(directory, "extension"), { recursive: true });
  const port = await unusedPort(),
    origin = `http://127.0.0.1:${port}`,
    registryPath = join(directory, "registry.json");
  host = await createMultiProjectApplication({ registryPath, port });
  await host.start();
  const client = createProjectDirectoryClient({ origin }),
    projects = [];
  for (const name of ["订单项目"]) {
    const projectRoot = join(directory, name);
    await mkdir(projectRoot);
    await writeFile(
      join(projectRoot, "plain.html"),
      "<!doctype html><title>普通网页</title><h1>普通网页文字评论</h1><p>没有组件 Runtime 的阅读页面。</p>",
    );
    await cp(join(app, "test/inspection-composition/fixture"), projectRoot, { recursive: true });
    await symlink(
      join(root, "examples/admin/node_modules"),
      join(projectRoot, "node_modules"),
      "dir",
    );
    await writeFile(join(projectRoot, "src/screenshot-provider.ts"), `
export default async function capture(request) {
  const result = await globalThis.__r05Screenshot(request.anchor);
  if (request.signal.aborted) return {status:"unavailable",code:"target-unavailable"};
  return result;
}`);
    const source = await readFile(join(projectRoot, "src/main.tsx"), "utf8");
    await writeFile(
      join(projectRoot, "src/App.tsx"),
      source
        .replace('import { createRoot } from "react-dom/client";', "")
        .replace('createRoot(document.getElementById("root")!).render(<InspectionSample />);', ""),
    );
    await writeFile(
      join(projectRoot, "src/main.tsx"),
      'import {createRoot} from "react-dom/client";import {InspectionSample} from "./App";createRoot(document.getElementById("root")!).render(<InspectionSample/>);',
    );
    const pagePort = await unusedPort(),
      pageOrigin = `http://127.0.0.1:${pagePort}`;
    const project = await initializeLocalProject({
      projectRoot,
      name,
      runtimeOrigins: [pageOrigin],
    });
    const vite = await createServer({
      root: projectRoot,
      configFile: false,
      cacheDir: join(directory, "cache-" + name),
      logLevel: "error",
      optimizeDeps: { include: ["react", "react-dom/client"] },
      plugins: [
        react(),
        debugToolsPlugin({
          localProject: {
            registration: projectRegistration({ origin, descriptorPath: project.descriptorPath }),
          },
          ...(provider ? { screenshotProviderEntry: "/src/screenshot-provider.ts" } : {}),
          wrapper: false,
          include: ["src/**/*.tsx"],
          exclude: [],
        }),
      ],
      resolve: { dedupe: ["react", "react-dom"] },
      server: {
        host: "127.0.0.1",
        port: pagePort,
        strictPort: true,
        fs: { allow: [root, directory] },
      },
    });
    vites.push(vite);
    await vite.listen();
    projects.push({ name, projectId: project.descriptor.projectId, url: pageOrigin + "/" });
  }
  context = await chromium.launchPersistentContext(join(directory, "profile"), {
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: false,
    args: ["--enable-unsafe-extension-debugging", "--disable-background-networking"],
    ignoreDefaultArgs: ["--disable-extensions"],
  });
  context.setDefaultTimeout(10000);
  await context.exposeBinding("__r05Screenshot", async ({page}, anchor) => {
    assert.equal(page, projects[0].page, "provider stays on the selected fixture page");
    if (captureMode === "deny") {
      captures.push({status:"unavailable",code:"permission-denied",anchor});
      return {status:"unavailable",code:"permission-denied"};
    }
    const document = await page.evaluate(() => performance.timeOrigin);
    const png = await page.screenshot({clip:anchor.rect, type:"png", scale:"css"});
    assert.equal(await page.evaluate(() => performance.timeOrigin), document);
    const artifact = {mimeType:"image/png",width:png.readUInt32BE(16),height:png.readUInt32BE(20),base64:png.toString("base64")};
    captures.push({status:"captured",anchor,document,width:artifact.width,height:artifact.height,sha256:createHash("sha256").update(png).digest("hex")});
    await writeFile(join(evidence, `provider-${captures.length}.png`), png);
    return {status:"captured",artifact};
  });
  const browser = context.browser(),
    cdp = await browser.newBrowserCDPSession();
  const extension = await cdp.send("Extensions.loadUnpacked", {
    path: join(directory, "extension"),
  });
  for (const project of projects) {
    project.page = await context.newPage();
    project.page.on("pageerror", (error) => errors.push(error.message));
    await project.page.goto(project.url);
    await expect(
      project.page.getByRole("heading", { name: "Browser inspection sample" }),
    ).toBeVisible();
  }
  await expect
    .poll(
      async () =>
        (await client.list()).projects.filter((p) =>
          p.pages?.some((page) => page.presence?.componentReadiness === "ready"),
        ).length,
      { timeout: 20000 },
    )
    .toBe(projects.length);
  const native = async (project) => {
    await project.page.bringToFront();
    await project.page.locator("h1").evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    const target = (
      await cdp.send("Target.getTargets", {
        filter: [{ type: "tab", exclude: false }, { exclude: true }],
      })
    ).targetInfos.find((t) => t.url === project.url);
    assert(target);
    await cdp.send("Extensions.triggerAction", { id: extension.id, targetId: target.targetId });
  };
  await native(projects[0]);
  let panelTarget;
  await expect
    .poll(
      async () =>
        !!(panelTarget = (await cdp.send("Target.getTargets")).targetInfos.find(
          (t) => t.url === `chrome-extension://${extension.id}/sidepanel/index.html`,
        )),
    )
    .toBe(true);
  panel = await attachTarget(cdp, panelTarget.targetId);
  await panel.evaluate(
    `(()=>{globalThis.reviewObservations=[];chrome.runtime.onMessage.addListener((message)=>{if(message?.channel==='harness:page-picker/1')reviewObservations.push(message)});document.addEventListener('click',event=>reviewObservations.push({clicked:event.target.closest('button')?.getAttribute('aria-label')??event.target.closest('button')?.textContent}));})()`,
  );
  await panel.wait('document.querySelector("[data-server-origin]")', "one Server form");
  await panel.fill("[data-server-origin]", origin);
  await panel.evaluate('document.querySelector("[data-server-form]").requestSubmit()');
  await expect
    .poll(async () => (await snapshot()).state.page?.binding.projectId, { timeout: 25000 })
    .toBe(projects[0].projectId);
  await panel.wait('document.querySelector(".component-name")', "real components");
  await panel.send("Emulation.setDeviceMetricsOverride", {width:360,height:740,deviceScaleFactor:1,mobile:false});
  // Observe actual envelopes; the single lost reply is injected only after a real Worker commit.
  await panel.evaluate(`(()=>{
    globalThis.r05Requests=[]; globalThis.r05Replies=[];
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage=async(message,...args)=>{
      if(message?.type==='dancingai.sidepanel.workflow.request') r05Requests.push(structuredClone(message));
      const result=await send(message,...args);
      if(message?.type==='dancingai.sidepanel.workflow.request') {
        r05Replies.push(structuredClone(result));
        if(message.action==='create' && globalThis.r05LoseReply){globalThis.r05LoseReply=false;throw new Error('r05-lost-panel-reply');}
      }
      return result;
    };
  })()`);
  const requests = () => panel.evaluate('globalThis.r05Requests');
  const response = async (action) => panel.evaluate(`globalThis.r05Replies.filter(x=>x?.action===${JSON.stringify(action)}).at(-1)`);
  const saveReady = () => panel.wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='保存评论'&&!x.disabled)`,"plan permits save");
  const begin = async (text) => {
    await panel.clickText("写评论");
    await panel.wait('document.querySelector(".comment-editor textarea")',"comment draft");
    await panel.evaluate(`(()=>{const el=document.querySelector('.comment-editor textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(text)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await saveReady();
  };
  const checkbox = '.comment-editor input[type=checkbox]';
  const optIn = async () => {await panel.click(checkbox);await saveReady();};
  const saved = async () => {
    await panel.clickText("保存评论");
    await panel.wait('document.querySelector(".save-confirmed")',"saved real Issue");
    return (await response("create")).result.value.issue;
  };
  const checkpoint = async (name, extra={}) => {
    const dom = await panel.evaluate(`({text:document.body.innerText,width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth,controls:[...document.querySelectorAll('.workflow-detail input,.workflow-detail button')].map(e=>({role:e.type,text:e.textContent,disabled:e.disabled,checked:e.checked}))})`);
    assert.equal(dom.overflow,false);
    const record={name,dom,...extra};checkpoints.push(record);
    await writeFile(join(evidence,name+'.json'),JSON.stringify(record,null,2));
    await panel.screenshot(join(evidence,name+'.png'));
    if (name==='07-unknown' || name==='09-document-replaced' || name==='03-provider-absent-plan') {
      await panel.evaluate(`document.querySelector('[aria-label=截图状态]').scrollIntoView({block:'center'})`);
      await panel.screenshot(join(evidence,name+'-evidence.png'));
    }
  };
  await panel.click('[aria-label="展开 InspectionSample 的子组件"]');
  await panel.wait('document.querySelector("[aria-label=InspectionChild]")',"child list");
  await panel.click('[aria-label="InspectionChild"]');

  await begin("R05 默认不截图");
  assert.equal(await panel.evaluate(`document.querySelector('${checkbox}').checked`),false);
  assert.equal((await response('plan')).result.plan.plan.lanes.screenshot.intent,'not-requested');
  await checkpoint('01-default-plan',{plan:await response('plan')});
  const plain = await saved();
  assert.equal(plain.evidence.screenshot.status,'not-requested');
  assert.equal(captures.length,0);
  await checkpoint('02-default-saved',{issue:plain});
  await panel.clickText('完成');
  checks.push('默认未请求截图，真实保存一次，provider 调用为零');

  if (!provider) {
    await begin('R05 当前页面没有截图能力');
    await optIn();
    const plan=(await response('plan')).result.plan;
    assert.equal(plan.plan.lanes.screenshot.intent,'requested');
    assert.equal(plan.plan.lanes.screenshot.readiness,'unavailable');
    assert.equal(plan.plan.lanes.screenshot.reason,'provider-not-registered');
    assert((await panel.text('[aria-label="截图状态"]')).includes('当前页面未提供截图能力'));
    await checkpoint('03-provider-absent-plan',{plan});
    const issue=await saved();
    assert.equal(issue.evidence.screenshot.status,'unavailable');
    assert.equal(issue.evidence.screenshot.reason,'provider-not-registered');
    assert.equal(captures.length,0);
    await checkpoint('04-provider-absent-saved',{issue,plan});
    checks.push('未安装 Provider 的真实页面允许明确请求，计划和保存都显示 provider-not-registered，绝不伪造 bitmap');
  } else {
  await begin('R05 显式截图');
  await optIn();
  const requestedPlan = (await response('plan')).result.plan;
  assert.equal(requestedPlan.plan.lanes.screenshot.intent,'requested');
  assert.equal(requestedPlan.plan.lanes.screenshot.readiness,'ready');
  assert.equal(captures.length,0,'plan must not collect');
  // Explicit refusal before submit withdraws only the screenshot request.
  await optIn();
  assert.equal((await response('plan')).result.plan.plan.lanes.screenshot.intent,'not-requested');
  assert.equal(captures.length,0);
  await optIn();
  const originalPlan=(await response('plan')).result.plan;
  await checkpoint('03-explicit-plan',{plan:originalPlan});
  const visual=await saved();
  assert.equal(visual.evidence.screenshot.status,'captured',JSON.stringify(visual.evidence.screenshot));
  assert.equal(captures.length,1);
  const screenshotParams={issueId:visual.id,referenceId:visual.evidence.screenshot.references[0].id};
  const socket = new WebSocket(projectTransport(await client.get(projects[0].projectId),origin).inspectionClientUrl);
  let bitmap;
  try {
    await once(socket,'open');
    bitmap=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error('original bitmap reply timeout')),10000);
      socket.on('message',data=>{const msg=JSON.parse(data.toString());if(msg.id==='r05-original-bitmap'){clearTimeout(timeout);msg.error?reject(new Error(JSON.stringify(msg.error))):resolve(msg.result);}});
      socket.send(JSON.stringify({type:'request',id:'r05-original-bitmap',method:'get_issue_screenshot',params:screenshotParams,sessionId:visual.scope.sessionId}));
    });
  } finally { socket.terminate(); }
  assert(isGetIssueScreenshotResult(bitmap,screenshotParams,visual.scope.sessionId));
  assert.equal(bitmap.status,'found');
  assert.equal(bitmap.width,captures[0].width);
  assert.equal(bitmap.height,captures[0].height);
  assert.equal(createHash('sha256').update(Buffer.from(bitmap.base64,'base64')).digest('hex'),captures[0].sha256);
  assert((await panel.text('[aria-label="截图状态"]')).includes('原图未归档'));
  await checkpoint('04-captured-saved',{issue:visual,originalPlan,capture:captures[0],byteRead:{status:bitmap.status,issueId:bitmap.issueId,referenceId:bitmap.referenceId,projectId:bitmap.projectId,sessionId:bitmap.sessionId,width:bitmap.width,height:bitmap.height,sha256:createHash('sha256').update(Buffer.from(bitmap.base64,'base64')).digest('hex')}});
  await panel.clickText('查看已保存评论');
  await panel.wait(`document.querySelector('.workflow-detail h2')?.textContent==='R05 显式截图'`,'same retained Issue');
  await checkpoint('05-saved-reading',{issueId:visual.id,context:await response('context')});
  await panel.click('.draft-return');
  await panel.wait('document.querySelector(".save-confirmed")','original receipt');
  await panel.clickText('完成');
  checks.push('显式请求与撤回只读取计划；重新 opt-in 后真实 CDP PNG 采集一次并保存同一 Issue 引用，保存详情明确未归档');

  captureMode='deny';
  await begin('R05 截图权限被拒绝');
  await optIn();
  const deniedPlan=(await response('plan')).result.plan;
  const denied=await saved();
  assert.equal(denied.evidence.screenshot.status,'unavailable');
  assert.equal(denied.evidence.screenshot.reason,'permission-denied');
  assert((await panel.text('[aria-label="截图状态"]')).includes('截图权限被拒绝'));
  await checkpoint('06-denied',{issue:denied,originalPlan:deniedPlan});
  await panel.clickText('完成');
  checks.push('支持能力在计划后拒绝 capture：保存评论及 permission-denied 缺口，原 ready 计划保留');

  captureMode='capture';
  await begin('R05 丢失保存回复只核对原请求');
  await optIn();
  const pendingPlan=(await response('plan')).result.plan;
  await panel.evaluate('globalThis.r05LoseReply=true');
  await panel.clickText('保存评论');
  await panel.wait(`document.querySelector('.comment-editor h2')?.textContent==='保存结果尚未确认'`,'unknown original save');
  assert.equal(await panel.evaluate(`document.querySelector('${checkbox}').disabled`),true);
  const retained=JSON.parse(await panel.evaluate(`document.querySelector('.comment-editor pre').textContent`));
  assert.deepEqual(retained.plan,pendingPlan);
  const original=(await requests()).filter(x=>x.action==='create').at(-1);
  const beforeRecovery=captures.length;
  await checkpoint('07-unknown',{original,plan:pendingPlan});
  await panel.clickText('核对原请求结果');
  await panel.wait('document.querySelector(".save-confirmed")','original receipt recovery');
  const recovery=(await requests()).filter(x=>x.action==='submission').at(-1);
  assert.deepEqual(recovery.params,original.params);
  assert.deepEqual(recovery.target,original.target);
  assert.equal(captures.length,beforeRecovery);
  assert.equal((await requests()).filter(x=>x.action==='create').length,4);
  await checkpoint('08-recovered',{original,recovery,result:await response('submission')});
  await panel.clickText('完成');
  checks.push('真实 create 已提交后丢 Panel 回复；unknown 冻结意图/原计划，仅 submission receipt read 恢复，无第二次 create/capture');

  await begin('R05 Document 变化保留原计划');
  await optIn();
  const fixed=await panel.evaluate(`document.querySelector('.comment-editor pre').textContent`);
  await projects[0].page.reload();
  await panel.wait(`!document.querySelector('.comment-editor')`,'old Document admission withdrawn');
  await panel.click('.draft-return');
  await panel.wait(`document.querySelector('.comment-editor')`,'return to original draft');
  assert.equal(await panel.evaluate(`document.querySelector('.comment-editor pre').textContent`),fixed);
  assert.equal(await panel.evaluate(`document.querySelector('${checkbox}').disabled`),true);
  assert.equal(await panel.evaluate(`[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='保存评论').disabled`),true);
  assert.equal((await requests()).filter(x=>x.action==='create').length,4);
  await checkpoint('09-document-replaced',{original:JSON.parse(fixed)});
  checks.push('真实 Document 替换：草稿/selection/截图意图/原计划保留，不能迁移保存到新 Document');
  }
  assert.deepEqual(errors,[]);
  result={status:'pass',provider,byteRetention:'runtime-session-only',node:process.version,chrome:browser.version(),extensionId:extension.id,candidate,hashes,checks,captures,checkpoints,requests:await requests(),replies:await panel.evaluate('globalThis.r05Replies'),errors};
} catch(error) {
  result={status:'fail',error:String(error),candidate,hashes,checks,captures,errors,panel:await panel?.evaluate('document.body.innerText').catch(()=>null),requests:await panel?.evaluate('globalThis.r05Requests').catch(()=>null),replies:await panel?.evaluate('globalThis.r05Replies').catch(()=>null)};
  await panel?.screenshot(join(evidence,'failure.png')).catch(()=>{});
  throw error;
} finally {
  await panel?.close().catch(()=>{});
  await context?.close();
  for(const vite of vites) await vite.close();
  if(host){await host.close();await host.whenClosed();}
  await rm(directory,{recursive:true,force:true});
  await writeFile(join(evidence,'result.json'),JSON.stringify({...result,cleanup:{directory,closed:true,removed:true}},null,2));
  console.log(JSON.stringify({status:result?.status,checks,evidence}));
}
