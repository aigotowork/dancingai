/** @aiPurpose Exercise v2 against a real disposable multi-project API, Runtime and installed MV3 sidepanel. */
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
import { chromium, expect } from "@playwright/test";
import { createMultiProjectApplication } from "@dancingai/api";
import {
  initializeLocalProject,
  projectRegistration,
  readProjectDescriptor,
} from "@dancingai/api/projects/node";
import { createProjectDirectoryClient } from "@dancingai/api/projects";
import { attachTarget } from "./cdp-target.mjs";
import { openFeedbackRuntime } from "@dancingai/feedback/node";
import { describeBrowserSource } from "@icomment/sources/browser";

const root = resolve(import.meta.dirname, "../../.."),
  app = join(root, "apps/browser");
const development = createRequire(join(root, "examples/admin/package.json"));
const { createServer } = await import(pathToFileURL(development.resolve("vite")));
const react = (await import(pathToFileURL(development.resolve("@vitejs/plugin-react")))).default;
const { debugToolsPlugin } = await import(
  pathToFileURL(join(root, "capabilities/inspection/vite-plugin/dist/index.js"))
);
const directory = await realpath(await mkdtemp(join(tmpdir(), "harness-browser-projects-")));
const evidence = process.env.BROWSER_V2_EVIDENCE;
const candidate = resolve(process.env.BROWSER_V2_ARTIFACT ?? join(app, "dist-v2"));
if (!evidence) throw new Error("Set BROWSER_V2_EVIDENCE to a new directory");
await mkdir(evidence);
await cp(import.meta.filename, join(evidence, "driver.mjs"));
const checks = [],
  errors = [],
  hashes = {},
  vites = [];
let host, context, panel, result, plainServer;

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
    const source = await readFile(join(projectRoot, "src/main.tsx"), "utf8");
    await writeFile(
      join(projectRoot, "src/App.tsx"),
      source
        .replace('import { createRoot } from "react-dom/client";', "")
        .replace('createRoot(document.getElementById("root")!).render(<InspectionSample />);', "")
        .replace('<button type="button" onClick={() => setReviewCount((value) => value + 1)}>', '<form onSubmit={event => {event.preventDefault();setReviewCount(value => value+1);}}><button type="submit">')
        .replace('</button>', '</button></form>'),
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
      pageClientOrigins: [pageOrigin],
    });
    if (true) {
      const { application } = await readProjectDescriptor(project.descriptorPath);
      const runtime = await openFeedbackRuntime(application.storage);
      assert(runtime.ok);
      const sourceId = crypto.randomUUID();
      const source = {
        sourceId,
        projectId: project.descriptor.projectId,
        sourceType: "browser",
        sourceVersion: "0.0.0",
        label: "Screenshot feedback",
        externalIdentity: sourceId,
        profile: describeBrowserSource({ version: "0.0.0" }, true).profile,
        status: "active",
        createdAt: new Date().toISOString(),
      };
      try {
        const receipt = await runtime.value
          .project(application.workbench.scope)
          .registerSource({ clientMutationId: crypto.randomUUID(), source });
        assert.equal(receipt.status, "committed");
      } finally {
        await runtime.value.close();
      }
      await writeFile(
        project.descriptorPath,
        JSON.stringify({
          ...project.descriptor,
          application: { ...project.descriptor.application, browser: { sourceId } },
        }),
      );
    }
    if (true)
      await writeFile(
        join(projectRoot, "src/screenshot-provider.ts"),
        'export {default} from "@dancingai/inspection-page/screenshot-provider";',
      );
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
            registration: projectRegistration({
              origin,
              descriptorPath: project.descriptorPath,
              pageClientOrigin: pageOrigin,
            }),
          },
          wrapper: false,
          ...(true
            ? {
                screenshotProviderEntry: "/src/screenshot-provider.ts",
                reviewPageHostEntry: "@dancingai/inspection-page",
              }
            : {}),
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
    viewport: null,
    args: ["--enable-unsafe-extension-debugging", "--disable-background-networking"],
    ignoreDefaultArgs: ["--disable-extensions"],
  });
  context.setDefaultTimeout(10000);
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
  await panel.evaluate(`(()=>{globalThis.allWire=[];const send=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=async(message,...args)=>{const item={at:Date.now(),type:message?.type,channel:message?.channel,operation:message?.operation,action:message?.action,command:message?.command};allWire.push(item);try{const reply=await send(message,...args);Object.assign(item,{end:Date.now(),replyType:reply?.type,ok:reply?.ok,reason:reply?.reason,error:reply?.error,resultStatus:reply?.result?.status,resultState:reply?.result?.state});return reply;}catch(error){item.error=String(error);throw error;}};})()`);
  // Interaction helpers operate React controlled fields using their native value setter.
  const input = (selector, value) => panel.evaluate(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(!element)throw Error('Missing input');const proto=element instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:element instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(element,${JSON.stringify(value)});element.dispatchEvent(new Event(element.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
  const clickText = async text => { const selector=`[...document.querySelectorAll('button')].find(element=>element.checkVisibility()&&element.textContent.trim()===${JSON.stringify(text)}&&!element.disabled)`; await panel.wait(selector,'enabled '+text); return panel.evaluate(selector+'.click()'); };
  const waitText = text => panel.wait(`[...document.querySelectorAll('*')].some(element=>element.checkVisibility()&&element.childElementCount===0&&element.textContent.includes(${JSON.stringify(text)}))`,text);
  await panel.wait('document.querySelector(".v2")', 'v2 entry mounted');
  await panel.click('[aria-label="连接与设置"]');
  await input('.v2-settings input[type="url"]', origin);
  await panel.wait(`document.querySelector('.v2-settings input[type="url"]').value===${JSON.stringify(origin)}`,'edited explicit Server origin');
  await panel.evaluate('document.querySelector(".v2-settings form").requestSubmit()');
  await expect.poll(async () => (await snapshot()).state.page?.binding.projectId,{timeout:25000}).toBe(projects[0].projectId);
  await panel.send('Emulation.setDeviceMetricsOverride',{width:384,height:800,deviceScaleFactor:1,mobile:false});
  await panel.click('[aria-label="连接与设置"]');
  await panel.wait('document.querySelector(".v2-context").textContent.includes("Runtime 在线")','actual admitted runtime shown');
  await panel.screenshot(join(evidence,'feedback-384.png'));
  assert(await panel.evaluate('document.documentElement.scrollWidth<=innerWidth'));
  checks.push('Actual MV3 sidepanel connects disposable project and shows the original Runtime, v2 three-tab workspace and independent tray.');
  await panel.click('#v2-tab-inspect');
  await waitText('组件');
  await panel.screenshot(join(evidence,'inspect-384.png'));
  await panel.click('#v2-tab-opinions');
  await waitText('全项目');
  await panel.screenshot(join(evidence,'opinions-384.png'));
  await panel.send('Emulation.setDeviceMetricsOverride',{width:320,height:620,deviceScaleFactor:1,mobile:false});
  assert(await panel.evaluate('document.documentElement.scrollWidth<=innerWidth'));
  await panel.screenshot(join(evidence,'opinions-320.png'));
  checks.push('Opinion scope/status/type navigation remains inside a 320px viewport; project history available separately from Runtime.');
  await panel.click('#v2-tab-feedback');
  await clickText('文字');
  await panel.wait('!document.querySelector("#feedback-body").disabled','ordinary feedback editor ready');
  const body='v2 实际意见：按钮反馈需要更明确，并保留原页面证据。';
  await input('#feedback-body',body);
  await panel.click('#v2-tab-inspect');
  await panel.click('#v2-tab-feedback');
  assert.equal(await panel.evaluate('document.querySelector("#feedback-body").value'),body);
  await panel.click('.v2-tray-toggle');
  await panel.wait('document.querySelector(".v2-tray-items").innerText.includes("v2 实际意见")','real draft appears in tray');
  await panel.click('.v2-tray-toggle');
  // Gap consent belongs to the exact preview; click only a real displayed consent.
  await panel.evaluate('document.querySelector(".feedback-consent input:not(:checked)")?.click()');
  await panel.wait('!document.querySelector(".feedback-primary").disabled','real preview permits save');
  await panel.screenshot(join(evidence,'feedback-draft-320.png'));
  await panel.evaluate(`(()=>{globalThis.v2Wire=[];const original=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=async(message,...args)=>{if(message?.channel==='harness:feedback/1')v2Wire.push(structuredClone(message));return original(message,...args)};})()`);
  await panel.evaluate('document.querySelector(".feedback-primary").click();document.querySelector(".feedback-primary").click()');
  await panel.wait('document.querySelector(".feedback-success")','ordinary canonical save confirmed');
  assert.equal(await panel.evaluate('v2Wire.filter(message=>message.operation==="save").length'),1);
  await panel.screenshot(join(evidence,'feedback-saved-320.png'));
  checks.push('Real Feedback preview, original text/viewport evidence, draft survives tab switches and appears in tray; double click sends exactly one canonical save.');
  await clickText('查看记录');
  await panel.wait('document.querySelector(".op-list")?.innerText.includes("v2 实际意见")','saved feedback appears in actual project history');
  await panel.click('.op-row');
  await panel.wait('document.querySelector(".op-body")?.innerText.includes("v2 实际意见")','frozen body read in detail');
  await panel.screenshot(join(evidence,'opinion-detail-320.png'));
  await input('.op-reply textarea','设计调整会保留原截图供核对。');
  await clickText('发送回复');
  await panel.wait('document.querySelector(".op-thread")?.innerText.includes("设计调整会保留原截图供核对")','canonical discussion reply');
  checks.push('Saved ordinary feedback is read back from project history through the real Browser API.');
  await panel.click('#v2-tab-inspect');
  await panel.click('[aria-label="展开InspectionSample"]');
  await panel.wait('[...document.querySelectorAll(".inspect-tree-name")].some(element=>element.textContent.includes("InspectionChild"))','actual child branch');
  await panel.evaluate('[...document.querySelectorAll(".inspect-tree-name")].find(element=>element.textContent.includes("InspectionChild")).click()');
  await panel.wait('document.querySelector(".inspect-card.inspect-stack")?.innerText.includes("InspectionChild")','selected component overview');
  await clickText('状态');
  await clickText('读取当前状态');
  await panel.wait('document.querySelector(".v2-inspection")?.innerText.includes("reviewCount")','real named component state');
  await panel.screenshot(join(evidence,'component-state-320.png'));
  await clickText('比较');
  await panel.evaluate('[...document.querySelectorAll(".inspect-snapshot-slots button")][0].click()');
  await panel.wait('document.querySelectorAll(".inspect-snapshot-slots .inspect-success").length===1','real before snapshot');
  await projects[0].page.getByRole('button',{name:'Increment review count'}).click();
  await panel.wait('!document.querySelectorAll(".inspect-snapshot-slots button")[1].disabled','after slot ready');
  await panel.evaluate('[...document.querySelectorAll(".inspect-snapshot-slots button")][1].click()');
  await panel.wait('document.querySelectorAll(".inspect-snapshot-slots .inspect-success").length===2','real after snapshot');
  await clickText('比较原快照');
  await panel.wait('document.querySelector(".v2-inspection").innerText.includes("无法判断的部分") || document.querySelector(".v2-inspection").innerText.includes("快照不兼容")','canonical comparison outcome');
  await panel.screenshot(join(evidence,'visual-comparison-320.png'));
  checks.push('Real component branch and named state read; before/after visual snapshots and canonical comparison report changes or explicit incompatibility without inventing a diff.');
  await clickText('操作');
  await clickText('读取声明的操作');
  await panel.wait('document.querySelector(".inspect-operation")?.innerText.includes("submit")','actual declared submit operation');
  await panel.click('.inspect-operation');
  await clickText('核对并执行');
  await panel.screenshot(join(evidence,'operation-confirmation-320.png'));
  await clickText('确认本次执行');
  await projects[0].page.getByText('Review count: 9').waitFor();
  await waitText('已确认执行结果');
  checks.push('Real component submit operation is discovered from its explicit form, requires confirmation and increments the original fixture exactly once.');
  if (process.env.BROWSER_V2_SKIP_AUDIT !== '1') {
  await panel.evaluate('[...document.querySelectorAll(".inspect-tabs button")].find(element=>element.textContent.trim()==="检查").click()');
  await clickText('整个页面');
  await panel.wait('![...document.querySelectorAll(".v2-inspection button")].find(element=>element.textContent.trim()==="读取当前页面")?.disabled','previous inspection request settled');
  await clickText('保留整页检查');
  await panel.wait('document.querySelector("[data-run-id]")','actual retained whole-page audit');
  await panel.screenshot(join(evidence,'page-audit-320.png'));
  checks.push('Explicit whole-page audit executes against the original Runtime and retained run is read back.');
  }
  await clickText('组件');
  await clickText('对此组件评论');
  await panel.wait('document.querySelector(".v2-inspection textarea")','pinned runtime draft');
  await input('.v2-inspection textarea','组件意见：这里需要更清晰的交互反馈。');
  await panel.wait('document.querySelector(".v2-inspection").innerText.includes("核对于") && ![...document.querySelectorAll(".v2-inspection button")].find(element=>element.textContent==="核对采集计划")?.disabled','runtime plan settled');
  await panel.evaluate('document.querySelector(".inspect-gap-consent input:not(:checked)")?.click()');
  await panel.wait('[...document.querySelectorAll(".v2-inspection button")].some(element=>element.textContent.trim()==="保存意见"&&!element.disabled)','runtime capture plan and consent ready');
  await panel.evaluate(`(()=>{const original=chrome.runtime.sendMessage.bind(chrome.runtime);globalThis.runtimeWire=[];globalThis.dropCreateReply=true;chrome.runtime.sendMessage=async(message,...args)=>{if(message?.type==='dancingai.sidepanel.workflow.request')runtimeWire.push(structuredClone(message));const reply=await original(message,...args);if(message?.action==='create'&&globalThis.dropCreateReply){dropCreateReply=false;throw Error('dropped actual create reply');}return reply;};})()`);
  await clickText('保存意见');
  await waitText('保存结果待确认');
  const creates=await panel.evaluate('runtimeWire.filter(message=>message.action==="create").length');
  await panel.screenshot(join(evidence,'runtime-unknown-320.png'));
  await clickText('核对原保存结果');
  await waitText('检查意见已保存');
  assert.equal(await panel.evaluate('runtimeWire.filter(message=>message.action==="create").length'),creates);
  await panel.screenshot(join(evidence,'runtime-saved-320.png'));
  checks.push('Real Runtime Issue create succeeds with deliberately dropped reply; v2 freezes original draft and confirms original receipt without another create.');
  await panel.click('#v2-tab-inspect');
  await panel.evaluate('[...document.querySelectorAll(".v2-inspection details")].find(element=>element.querySelector("summary")?.textContent.includes("已存检查意见")).open=true');
  await clickText('读取意见');
  await panel.wait('[...document.querySelectorAll(".inspect-issue-row")].some(element=>element.textContent.includes("组件意见"))','created Issue in actual session list');
  await panel.evaluate('[...document.querySelectorAll(".inspect-issue-row")].find(element=>element.textContent.includes("组件意见")).click()');
  await clickText('标记检查意见已处理');
  await panel.wait('document.querySelector("[aria-label=检查意见处理]")?.innerText.includes("处理状态 · 已处理")','actual Issue resolved revision');
  await panel.screenshot(join(evidence,'issue-resolved-320.png'));
  await clickText('重新打开检查意见');
  await panel.wait('document.querySelector("[aria-label=检查意见处理]")?.innerText.includes("处理状态 · 待处理")','actual Issue reopened revision');
  await clickText('关闭详情');
  await panel.click('#v2-tab-feedback');
  checks.push('Canonical Inspection Issue resolve and reopen each retain exact original Issue/revision, independently of Feedback workflow.');
  await clickText('写下一条');
  await clickText('区域');
  await clickText('开始框选');
  await panel.wait('document.querySelector(".v2-inspection").innerText.includes("拖动框选区域")','region picker active');
  await projects[0].page.locator('[data-dancingai-extension-region]').waitFor({state:'visible'});
  await projects[0].page.screenshot({path:join(evidence,'region-overlay.png')});
  await projects[0].page.mouse.move(24,40);
  await projects[0].page.mouse.down();
  await projects[0].page.mouse.move(260,170,{steps:8});
  await projects[0].page.mouse.up();
  await panel.wait('document.querySelector(".inspect-target")?.innerText.includes("已框选的页面区域")','actual canonical region selected');
  await panel.screenshot(join(evidence,'region-draft-320.png'));
  checks.push('Actual content overlay pointer drag returns a canonical region under the original Document; no mock geometry is injected.');
  await input('.v2-inspection textarea','保留区域草稿，页面变化后不得静默迁移。');
  plainServer=httpServer((_request,response)=>{response.writeHead(200,{'content-type':'text/html; charset=utf-8'});response.end('<!doctype html><title>普通网页</title><h1>没有 Runtime 的阅读页面</h1><p>普通网页意见与项目历史</p>');});
  plainServer.listen(0,'127.0.0.1');await once(plainServer,'listening');
  projects[0].url=`http://127.0.0.1:${plainServer.address().port}/`;
  await projects[0].page.goto(projects[0].url);
  await native(projects[0]);
  await expect.poll(async()=>(await snapshot()).state.pageStatus,{timeout:20000}).toBe('no-runtime');
  assert.equal(await panel.evaluate('document.querySelector(".v2-inspection textarea").value'),'保留区域草稿，页面变化后不得静默迁移。');
  await clickText('整页');
  await clickText('再提一条');
  await panel.wait('!document.querySelector("#feedback-body").disabled','ordinary no-Runtime editor');
  await input('#feedback-body','普通网页无需 Runtime 也可以保存意见。');
  await panel.wait('!document.querySelector(".feedback-consent input")?.disabled','ordinary preview ready');
  await panel.evaluate('document.querySelector(".feedback-consent input:not(:checked)")?.click()');
  await clickText('提交意见');
  await waitText('意见已保存');
  await panel.screenshot(join(evidence,'plain-page-saved-320.png'));
  await panel.click('#v2-tab-opinions');
  if (await panel.evaluate('[...document.querySelectorAll("button")].some(element=>element.checkVisibility()&&element.textContent.trim()==="返回意见列表")')) await clickText('返回意见列表');
  await clickText('全项目');
  await clickText('刷新');
  await panel.wait('document.querySelector(".op-list")?.innerText.includes("组件意见")','retained Inspection history without Runtime');
  await panel.screenshot(join(evidence,'history-without-runtime-320.png'));
  checks.push('Moving to an ordinary no-Runtime page preserves original region draft; page feedback saves and retained project Inspection history remains readable.');
  assert.equal(errors.length,0,'no page runtime errors');
  result={status:'pass',candidate,hashes,checks,errors,wire:await panel.evaluate('globalThis.allWire')};
} catch(error) {
  result={status:'fail',candidate,hashes,checks,errors,wire:await panel?.evaluate('globalThis.allWire').catch(()=>null),error:String(error),state:panel?await snapshot().catch(()=>null):null,panel:await panel?.evaluate('document.body.innerText').catch(()=>null)};
  await panel?.screenshot(join(evidence,'failure.png')).catch(()=>{});
  process.exitCode=1;
} finally {
  await panel?.close().catch(()=>{});
  await context?.close();
  for (const vite of vites) await vite.close();
  if(plainServer) await new Promise(done=>plainServer.close(done));
  if(host){await host.close();await host.whenClosed();}
  await rm(directory,{recursive:true,force:true});
  await writeFile(join(evidence,'result.json'),JSON.stringify({...result,cleanup:{closed:true,removed:true}},null,2));
  console.log(JSON.stringify({status:result?.status,checks,evidence}));
}
