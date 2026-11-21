import {requireArtifact} from '../../../.tools/common-development/artifacts/input.mjs';
/** @aiPurpose Exercise default v2 against a real Vite/Runtime/local Server, keeping closed-shadow probing test-only. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { installSelectionLayoutProbe, verifySelectionLayout } from "./v2-selection-layout-browser.mjs";
import {verifyPageContext} from "./context-browser.mjs";
const pageArtifact = requireArtifact('INSPECTION_PAGE_ARTIFACT', ['index.js', 'screenshot-provider.js']);
const contextMode = process.env.INSPECTION_PAGE_CONTEXT === "1";
const selectionLayout = process.env.INSPECTION_SELECTION_LAYOUT === "1";
const workspace = fileURLToPath(
	new URL("../../../.tools/inspection-development/", import.meta.url),
);
const require = createRequire(join(workspace, "package.json"));
const { chromium, selectors } = require("@playwright/test");
const example = join(workspace, "examples/react-basic");
const exampleRequire = createRequire(join(example, "package.json"));
const { createServer } = await import(
	pathToFileURL(exampleRequire.resolve("vite"))
);
const react = exampleRequire("@vitejs/plugin-react");
const { createLocalInspectionBinding } = await import(
	"../../api/dist/inspection/server/index.js"
);
const { debugToolsPlugin } = await import(
	"../../vite-plugin/dist/index.js"
);
const { installPageControlProbe } = await import(
	"./inspection-ui/control/browser-journey.mjs"
);
await selectors.register("v2", () => ({
	query(_root, selector) {
		return (
			globalThis.inspectionClosedRoots
				?.find((root) => root.querySelector(".dv-shell"))
				?.querySelector(selector) ?? null
		);
	},
	queryAll(_root, selector) {
		return [
			...(globalThis.inspectionClosedRoots
				?.find((root) => root.querySelector(".dv-shell"))
				?.querySelectorAll(selector) ?? []),
		];
	},
}));
const fixture = await mkdtemp(join(example, "runtime-v2-"));
const evidenceBase = fileURLToPath(
	new URL(contextMode ? "../../../products/.controller/inspection-page-first/evidence/page/" : selectionLayout ? "../.controller/runtime-ui-v2/selection-layout-evidence/" : "../.controller/runtime-ui-v2/evidence/", import.meta.url),
);
const evidenceDir = contextMode ? join(evidenceBase, new Date().toISOString().replaceAll(":", "-")) : evidenceBase;
await mkdir(evidenceDir, { recursive: true });
const binding = createLocalInspectionBinding({ projectId: "page-v2-browser" });
const http = createHttpServer((request, response) => {
	if (!binding.handleRequest(request, response)) response.writeHead(404).end();
});
http.on("upgrade", (request, socket, head) => {
	if (!binding.handleUpgrade(request, socket, head)) socket.destroy();
});
let browser, vite, page;
const errors = [],
	evidence = [];
try {
	await mkdir(join(fixture, "src"));
	await writeFile(
		join(fixture, "index.html"),
		'<html><head><meta charset="UTF-8"/><title>订单工作台</title><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
	);
	await writeFile(
		join(fixture, "src/main.tsx"),
		'import React from "react"; import {createRoot} from "react-dom/client"; import {App} from "./App"; createRoot(document.getElementById("root")!).render(<App/>);',
	);
	await writeFile(
		join(fixture, "src/App.tsx"),
		`import {useState} from 'react';
  function OrderCard({name}){const [count,setCount]=useState(0);return <article style={{padding:24,background:'white',border:'1px solid #dce6f4',borderRadius:14,width:280}}><h2>{name}</h2><p>待处理订单 · 华东仓库</p><button onClick={()=>setCount(count+1)}>处理订单 {count}</button></article>}
  export function App(){return <main style={{fontFamily:'system-ui',padding:36,minHeight:'100vh',background:'#f3f6fb',color:'#253755'}}><small>ACME / OPERATIONS</small><h1>订单工作台</h1><p>在真实页面中查看和处理订单</p><label>业务搜索 <input aria-label="业务搜索" /></label><div style={{display:'flex',gap:20,flexWrap:'wrap',marginTop:28}}><OrderCard name="今日订单"/><OrderCard name="异常订单"/></div></main>}`,
	);
	const pageEntry = join(pageArtifact, "index.js");
	await writeFile(join(fixture, "src/page-host.ts"), contextMode
    ? `import mount from ${JSON.stringify(pageEntry)}; export default function(bridge, options) { const page = mount(bridge, options); globalThis.contextMount = page; return page; }`
    : `export {default} from ${JSON.stringify(pageEntry)};`);

	await writeFile(
		join(fixture, "src/screenshot.ts"),
		`export {default} from ${JSON.stringify(join(pageArtifact, "screenshot-provider.js"))};`,
	);
	await binding.open();
	http.listen(0, "127.0.0.1");
	await once(http, "listening");
	process.env.DANCINGAI_E2E_INSTALLATION_ORACLE = "1";
	vite = await createServer({
		root: fixture,
		configFile: false,
		cacheDir: join(fixture, "node_modules/.vite"),
		logLevel: "error",
		resolve: { dedupe: ["react", "react-dom"] },
		optimizeDeps: {
			include: ["react", "react-dom/client", "@dancingai/inspection-page"],
		},
		plugins: [
			react(),
			debugToolsPlugin({
				serverUrl: `ws://127.0.0.1:${http.address().port}/runtime`,
				projectId: "page-v2-browser",
				reviewPageHostEntry: "/src/page-host.ts",
				screenshotProviderEntry: "/src/screenshot.ts",
			}),
		],
		server: {
			host: "127.0.0.1",
			port: contextMode ? 5199 : 0,
			fs: { allow: [resolve(workspace, "../..")] },
		},
	});
	await vite.listen();
	browser = await chromium.launch({
		headless: true,
		executablePath:
			process.env.PLAYWRIGHT_CHROME_EXECUTABLE ??
			"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	});
	page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
	page.on("pageerror", (error) => errors.push(error.stack));
	page.on("console", (message) => {
		if (
			message.type() === "error" &&
			/same key|cannot be a descendant|Invalid hook|Maximum update/.test(
				message.text(),
			)
		)
			errors.push(message.text());
	});
	await installPageControlProbe(page);
	if (selectionLayout) await installSelectionLayoutProbe(page);
	const url = `http://127.0.0.1:${vite.httpServer.address().port}/?dancingai=true`;
	await page.goto(url);
	const v = (css) => page.locator(`v2=${css}`);
	const button = (text) =>
		v("button")
			.filter({ visible: true })
			.filter({ hasText: new RegExp(`^${text}$`) });
	if (contextMode) {
    evidence.push(...await verifyPageContext({page, v, button, binding, evidenceDir}));
  } else {
	await v('textarea[aria-label="反馈正文"]').waitFor();
	await page.waitForFunction(() => {
		const root = globalThis.inspectionClosedRoots.find((root) =>
			root.querySelector(".dv-shell"),
		);
		return root?.querySelector("textarea")?.disabled === false;
	});
	let session = binding.inspection
		.listSessions()
		.find((session) => session.projectId === "page-v2-browser");
	assert(session);
	if (selectionLayout) {
    evidence.push(await verifySelectionLayout({ page, session, port: http.address().port, evidenceDir }));
    session = binding.inspection.listSessions().find(session => session.projectId === "page-v2-browser");
    assert(session, "Original Runtime was replaced by reload; use only the new admission");
  }
	await page.screenshot({ path: join(evidenceDir, "01-desktop-feedback.png") });
	assert.equal(
		await page
			.locator("[data-dancingai-page-tools]")
			.evaluate((host) => host.shadowRoot),
		null,
	);
	await page.getByRole("textbox", { name: "业务搜索" }).fill("sf");
	assert.equal(
		await v(".dv-selection-note").count(),
		0,
		"Business input does not trigger shortcuts",
	);
	await v('textarea[aria-label="反馈正文"]').pressSequentially("sf");
	assert.equal(
		await v(".dv-selection-note").count(),
		0,
		"Closed-shadow author input does not trigger shortcuts",
	);
	assert.equal(await v('textarea[aria-label="反馈正文"]').inputValue(), "sf");
	await v('textarea[aria-label="反馈正文"]').fill(
		"订单金额的对齐不一致，请保留现场并核对。",
	);
	await button("对象详情").click();
	await button("反馈").click();
	assert.equal(
		await v('textarea[aria-label="反馈正文"]').inputValue(),
		"订单金额的对齐不一致，请保留现场并核对。",
	);
	await v('[aria-label="收起面板"]').click();
	await page.getByRole("button", { name: "处理订单 0" }).first().click();
	await page.getByRole("button", { name: "处理订单 1" }).waitFor();
	await page.screenshot({ path: join(evidenceDir, "02-collapsed.png") });
	await v('[aria-label="展开面板"]').click();
	await button("改选对象").click();
	await v(".dv-selection-note").waitFor();
	await page.getByRole("button", { name: "处理订单 1" }).click();
	await v(".dv-selection-note").waitFor({ state: "detached" });
	assert.equal(
		await page.getByRole("button", { name: "处理订单 1" }).count(),
		1,
		"Picking does not invoke the business action",
	);
	await v('[aria-label="搜索组件"]').click();
	await v('input[aria-label="组件名称"]').fill("OrderCard");
	await v(".dv-object-list button").first().waitFor();
	await v(".dv-object-list button").first().click();
	await page.waitForFunction(() =>
		globalThis.inspectionClosedRoots.some(
			(root) =>
				root.querySelector(".dv-object-title")?.textContent === "OrderCard",
		),
	);
	assert.equal(
		await v('textarea[aria-label="反馈正文"]').inputValue(),
		"订单金额的对齐不一致，请保留现场并核对。",
	);
	await v(".dv-picker").waitFor({ state: "detached" });
	await button("对象详情").click();
	await button("重新读取").click();
	await v('section[aria-label="组件状态"] .dv-card').first().waitFor();
	assert.match(await v('section[aria-label="组件状态"]').innerText(), /count/);
	await page.screenshot({ path: join(evidenceDir, "03-object-details.png") });
	await button("视觉").click();
	await button("读取几何与样式").click();
	await v('section[aria-label="视觉证据"]')
		.filter({ hasText: "采集于" })
		.waitFor();
	await page.screenshot({ path: join(evidenceDir, "03b-visual.png") });
	await button("检查").click();
	await button("检查整个页面").click();
	await v('section[aria-label="检查"]')
		.filter({ hasText: /检查完成/ })
		.waitFor();
	await page.screenshot({ path: join(evidenceDir, "03c-checks.png") });
	await button("反馈").click();
	await v("input[type=file]").setInputFiles({
		name: "reference.png",
		mimeType: "image/png",
		buffer: Buffer.from(
			await page.evaluate(() => {
				const canvas = document.createElement("canvas");
				canvas.width = 120;
				canvas.height = 80;
				const context = canvas.getContext("2d");
				context.fillStyle = "#eaf2ff";
				context.fillRect(0, 0, 120, 80);
				context.fillStyle = "#347cf5";
				context.fillRect(12, 24, 96, 28);
				return canvas.toDataURL("image/png").split(",")[1];
			}),
			"base64",
		),
	});
	await v("[data-reference-images] img").first().waitFor();
	await v('textarea[aria-label="反馈正文"]').focus();
	await page.keyboard.press("Control+Enter");
	await v(".dv-result h2")
		.filter({ hasText: "反馈已保存" })
		.waitFor({ timeout: 20000 });
	await page.screenshot({ path: join(evidenceDir, "04-saved-receipt.png") });
	const catalogue = binding.inspection.createRetainedCatalog({
		authorityId: "v2-browser-test",
		projectId: session.projectId,
	});
	const issues = await catalogue.issues({ retainedSessionId: session.id });
	assert.equal(issues.status, "ok");
	const issue = issues.issues.find(
		(issue) =>
			issue.annotation?.content === "订单金额的对齐不一致，请保留现场并核对。",
	);
	assert(issue);
	assert.equal(issue.referenceImages?.length, 1);
	assert.equal(issue.target.type, "component");
	assert.equal(issue.component.displayName, "OrderCard");
	const retained = await binding.inspection
		.createRetainedReader({
			authorityId: "v2-browser-test",
			projectId: session.projectId,
		})
		.read({
			retainedSessionId: session.id,
			issueId: issue.id,
			expectedRevision: issue.revision,
		});
	assert.equal(retained.status, "found");
	evidence.push({
		scene: "component-feedback",
		issueId: issue.id,
		target: issue.target.type,
		evidence: retained.snapshot.trace.issue.evidence,
	});
	await button("查看这条反馈").click();
	await v('section[aria-label="已保存反馈"]').waitFor();
	await v('section[aria-label="已保存反馈"]')
		.filter({ hasText: "已保存上下文" })
		.waitFor();
	assert.equal(
		await v(".dv-error").filter({ hasText: "上下文不属于当前反馈单" }).count(),
		0,
	);
	await button("读取原截图").click();
	await v('section[aria-label="已保存反馈"] img').first().waitFor();
	await button("读取原参考图").click();
	await v('img[alt*="参考"]').last().waitFor();
	await button("解决此反馈单").click();
	await button("重新打开").waitFor();
	await button("重新打开").click();
	await button("解决此反馈单").waitFor();
	await page.screenshot({ path: join(evidenceDir, "05-history.png") });
	evidence.push({
		scene: "investigation-and-history",
		stateRead: true,
		visualRead: true,
		pageAudit: true,
		referenceImagePersisted: true,
		screenshotLoaded: true,
		resolvedAndReopened: true,
	});
	await button("反馈").click();
	await button("再提一条").click();
	await v('textarea[aria-label="反馈正文"]').fill("刷新后继续整理的整页草稿");
	await page.reload();
	await v(".dv-warning")
		.filter({ hasText: "已恢复上一次的文字草稿" })
		.waitFor();
	assert.equal(
		await v('textarea[aria-label="反馈正文"]').inputValue(),
		"刷新后继续整理的整页草稿",
	);
	assert.equal(await button("提交反馈").isDisabled(), true);
	await button("整个页面").click();
	await button("框选区域").click();
	await v(".dv-selection-note").waitFor();
	await page.mouse.move(60, 180);
	await page.mouse.down();
	await page.mouse.move(380, 430, { steps: 8 });
	await page.mouse.up();
	await v(".dv-selection-note").waitFor({ state: "detached" });
	assert.match(await v(".dv-object").innerText(), /区域/);
	await button("整个页面").click();
	await v('[aria-label="拖动工具；方向键调整位置"]').focus();
	for (let n = 0; n < 20; n++) await page.keyboard.press("ArrowDown");
	const dragged = await v(".dv-shell").boundingBox();
	assert(
		dragged && dragged.y + dragged.height <= 1000,
		"Dragging retains the complete workspace in the viewport",
	);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.screenshot({ path: join(evidenceDir, "06-mobile.png") });
	const rect = await v(".dv-shell").boundingBox();
	assert(rect && rect.x >= 0 && rect.width <= 390 && rect.y >= 0);
	if (selectionLayout) {
    await page.setViewportSize({ width: 320, height: 740 });
    const toolbar = await v(".dv-toolbar").evaluate(node => ({ width: node.clientWidth, scroll: node.scrollWidth }));
    assert(toolbar.scroll <= toolbar.width, "New layout button fits the narrow toolbar");
    await page.screenshot({ path: join(evidenceDir, "06b-narrow-mobile.png") });
    await page.setViewportSize({ width: 390, height: 844 });
  }
	await v('[aria-label="工具设置"]').click();
	await button("停靠左侧").click();
	await v('[aria-label="关闭设置"]').click();
	await page.setViewportSize({ width: 1440, height: 1000 });
	if (selectionLayout) {
    await v('[aria-label="组件布局"]').click();
    await page.locator("[data-dancingai-component-overview] .box").first().waitFor();
  }
	await v('.dv-toolbar [aria-label="关闭"]').click();
	await button("保留文字并退出").click();
	await page
		.locator("[data-dancingai-page-tools]")
		.waitFor({ state: "detached" });
	if (selectionLayout) assert.equal(await page.locator("[data-dancingai-component-overview]").count(), 0, "Host removal disposes active layout");
	await page.getByRole("button", { name: "处理订单 0" }).first().click();
	await page.getByRole("button", { name: "处理订单 1" }).waitFor();
	assert(
		binding.inspection.listSessions().length === 1,
		"Business Runtime remains after tool exit",
	);
	evidence.push({
		scene: "lifetime",
		closedShadow: true,
		businessInputShortcuts: false,
		draftSurvivesTaskSwitch: true,
		draftSurvivesReload: true,
		historicalTargetRequiresConfirmation: true,
		mobileContained: true,
		businessRuntimeSurvivesExit: true,
	});
	}
	assert.deepEqual(errors, []);
	await writeFile(
		join(evidenceDir, "browser-result.json"),
		JSON.stringify(
			{ checkedAt: new Date().toISOString(), evidence, errors },
			null,
			2,
		),
	);
	console.log(
		JSON.stringify(
			{ passed: true, evidenceDir, scenes: evidence.length },
			null,
			2,
		),
	);
} catch (error) {
	console.error(JSON.stringify({ errors, url: page?.url() }, null, 2));
	if (page) {
		await page
			.screenshot({ path: join(evidenceDir, "failure.png") })
			.catch(() => {});
		await writeFile(
			join(evidenceDir, "failure.txt"),
			await page
				.evaluate(() =>
					globalThis.inspectionClosedRoots
						?.map((root) => root.textContent)
						.join("\n"),
				)
				.catch(() => ""),
		);
	}
	throw error;
} finally {
	await browser?.close();
	await vite?.close();
	await binding.close();
	await new Promise((resolve) => http.close(resolve));
	await rm(fixture, { recursive: true, force: true });
}
