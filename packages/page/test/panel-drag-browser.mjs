/** Source-rendered Page frames: real pointer gestures, retained children and embedded subject exclusion. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname } from "node:path";
const requireUi = createRequire(new URL("../../ui/package.json", import.meta.url));
const requirePage = createRequire(new URL("../package.json", import.meta.url));
const { build } = requireUi("esbuild"),
  { chromium } = requireUi("playwright");

const output = await build({
  stdin: {
    loader: "tsx",
    resolveDir: new URL("../", import.meta.url).pathname,
    contents: `
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {installStyles} from '@dancingai/ui/styles';
import {TwoPanelLayout, ToolPanel, twoPanelStyles} from './src/v2/layouts/two-panel-layout.js';
import {lightweightStyles} from './src/v2/lightweight/styles.js';
window.mountPanels = subject => {
  const host = document.createElement('div'); document.body.append(host);
  if (subject) host.style.cssText = 'width:420px;height:700px;container-type:size';
  const shadow = host.attachShadow({mode:'closed'}), lease = installStyles(shadow);
  const style = document.createElement('style'); style.textContent = twoPanelStyles + lightweightStyles; shadow.append(style);
  const surface = document.createElement('div'); surface.className = 'hui-root'; shadow.append(surface);
  const root = createRoot(surface);
  function Fixture() {
    const [state, setState] = useState({feedback:true, inspection:true, foreground:'feedback', picking:false, mode:'standard'});
    window.setPanelState = patch => setState(current => ({...current,...patch}));
    return <TwoPanelLayout subject={subject} mode={state.mode} foreground={state.foreground} picking={state.picking} launcher={<><button onClick={() => setState(current => ({...current, mode: current.mode === 'standard' ? 'lightweight' : 'standard'}))}>Tools</button><button>Inspect page content, components, styles and feedback</button></>}
      feedback={<ToolPanel surface="feedback" document={document} subject={subject} name="反馈" open={state.feedback} onClose={() => window.setPanelState({feedback:false})}><textarea defaultValue="Original draft"/></ToolPanel>}
      inspection={<ToolPanel surface="runtime" document={document} subject={subject} name="Runtime Inspection" open={state.inspection} picking={state.picking} onClose={() => window.setPanelState({inspection:false})}><p data-selected>Selected component A</p></ToolPanel>}/>;
  }
  root.render(<Fixture/>); window.panelShadow = shadow;
  window.disposePanels = () => {root.unmount(); lease.release(); host.remove();};
};`,
  },
  bundle: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  alias: {
    react: dirname(requirePage.resolve("react/package.json")),
    "react-dom": dirname(requirePage.resolve("react-dom/package.json")),
  },
});
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.PLAYWRIGHT_CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } }),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("http://launcher.test/**", route => route.fulfill({contentType:"text/html", body:"<main>Independent business page</main>"}));
  await page.goto("http://launcher.test/");
  await page.addScriptTag({ content: output.outputFiles[0].text });
  await page.evaluate(() => window.mountPanels(false));
  await page.waitForFunction(
    () => window.panelShadow.querySelectorAll("[data-harness-panel-drag-handle]").length === 2,
  );
  const selector = (name) => `.dv-tool-panel[aria-label="${name}"]`;
  const rect = (name, header = false) =>
    page.evaluate(
      ({ selector, header }) => {
        const panel = window.panelShadow.querySelector(selector);
        return (
          header
            ? (panel.querySelector('[aria-label="移动评论"]') ?? panel.querySelector("header"))
            : panel
        )
          .getBoundingClientRect()
          .toJSON();
      },
      { selector: selector(name), header },
    );
  async function move(name, dx, dy) {
    const box = await rect(name, true),
      offsetX = Math.min(24, box.width / 2),
      offsetY = Math.min(20, box.height / 2);
    await page.mouse.move(box.x + offsetX, box.y + offsetY);
    await page.mouse.down();
    await page.mouse.move(box.x + offsetX + dx, box.y + offsetY + dy, { steps: 8 });
    await page.mouse.up();
  }
  async function change(patch) {
    await page.evaluate((patch) => window.setPanelState(patch), patch);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  }
  const feedback = "反馈",
    inspection = "Runtime Inspection";
  await page.evaluate(() => {
    window.originalEditor = window.panelShadow.querySelector("textarea");
    window.originalEditor.value = "Preserved draft with [#1] and [#2]";
    window.originalSelection = window.panelShadow.querySelector("[data-selected]");
  });
  const feedbackInitial = await rect(feedback),
    inspectionInitial = await rect(inspection);
  const launcherInitial = await page.evaluate(() =>
    window.panelShadow.querySelector(".dv-tool-launcher").getBoundingClientRect().toJSON(),
  );
  const grip = await page.evaluate(() =>
    window.panelShadow
      .querySelector("[data-harness-launcher-drag-handle]")
      .getBoundingClientRect()
      .toJSON(),
  );
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 - 100, grip.y + grip.height / 2 + 50, { steps: 8 });
  await page.mouse.up();
  const launcherMoved = await page.evaluate(() =>
    window.panelShadow.querySelector(".dv-tool-launcher").getBoundingClientRect().toJSON(),
  );
  assert.equal(launcherMoved.x, launcherInitial.x - 100);
  assert.equal(launcherMoved.y, launcherInitial.y + 50);
  assert.deepEqual(await rect(feedback), feedbackInitial);
  assert.deepEqual(await rect(inspection), inspectionInitial);
  await move(feedback, 80, 100);
  const feedbackMoved = await rect(feedback);
  assert.equal(feedbackMoved.x, feedbackInitial.x + 80);
  assert.equal(feedbackMoved.y, feedbackInitial.y + 100);
  assert.deepEqual(await rect(inspection), inspectionInitial);
  await move(inspection, -40, 200);
  const inspectionMoved = await rect(inspection);
  assert.equal(inspectionMoved.x, inspectionInitial.x - 40);
  assert.equal(inspectionMoved.y, inspectionInitial.y + 200);
  assert.deepEqual(await rect(feedback), feedbackMoved);
  const close = await page.evaluate(
    (selector) =>
      window.panelShadow
        .querySelector(selector + ">header button")
        .getBoundingClientRect()
        .toJSON(),
    selector(feedback),
  );
  await page.mouse.click(close.x + close.width / 2, close.y + close.height / 2);
  await page.waitForFunction(
    (selector) => window.panelShadow.querySelector(selector).hidden,
    selector(feedback),
  );
  await change({ feedback: true });
  assert.deepEqual(await rect(feedback), feedbackMoved);
  assert.deepEqual(await rect(inspection), inspectionMoved);
  await change({ picking: true });
  assert.equal((await rect(inspection)).height, 96);
  assert.equal((await rect(inspection)).y, inspectionMoved.y);
  assert.equal((await rect(inspection, true)).height > 0, true);
  await move(inspection, 10, 30);
  const pickingMoved = await rect(inspection);
  await change({ picking: false });
  assert.equal((await rect(inspection)).x, pickingMoved.x);
  assert.equal((await rect(inspection)).y, pickingMoved.y);
  assert.deepEqual(await rect(feedback), feedbackMoved);
  // Viewport foreground changes hide the same panels rather than recreating them.
  await page.setViewportSize({ width: 600, height: 420 });
  await change({ foreground: "runtime" });
  await move(inspection, -20, 40);
  const narrowInspection = await rect(inspection);
  await change({ foreground: "feedback" });
  await change({ foreground: "runtime" });
  assert.deepEqual(await rect(inspection), narrowInspection);
  const heading = await rect(inspection, true);
  assert.ok(heading.left >= 0 && heading.right <= 600 && heading.top >= 0 && heading.bottom <= 420);
  const preserved = await page.evaluate(() => ({
    editor: window.panelShadow.querySelector("textarea") === window.originalEditor,
    body: window.originalEditor.value,
    selection: window.panelShadow.querySelector("[data-selected]") === window.originalSelection,
  }));
  assert.deepEqual(preserved, {
    editor: true,
    body: "Preserved draft with [#1] and [#2]",
    selection: true,
  });
  await page.setViewportSize({width:1200, height:900});
  // The same launcher must release standard drag offsets before docking at the bottom.
  const launcher = await page.evaluateHandle(() => window.panelShadow.querySelector(".dv-tool-launcher"));
  const toggleMode = async () => {
    const button = await page.evaluateHandle(() => window.panelShadow.querySelector(".dv-tool-launcher button"));
    await button.asElement().click();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const assertLauncherVisible = async () => {
    const geometry = await launcher.asElement().boundingBox();
    const viewport = page.viewportSize();
    assert.ok(geometry && geometry.x >= 0 && geometry.y >= 0 && geometry.x + geometry.width <= viewport.width && geometry.y + geometry.height <= viewport.height);
    assert.equal(await page.evaluate(() => window.panelShadow.querySelector("textarea") === window.originalEditor), true);
  };
  await toggleMode();
  await assertLauncherVisible();
  await toggleMode();
  assert.deepEqual(await launcher.asElement().boundingBox(), {x: launcherMoved.x, y: launcherMoved.y, width: launcherMoved.width, height: launcherMoved.height});
  await page.setViewportSize({width:390, height:844});
  await assertLauncherVisible();
  await toggleMode();
  await assertLauncherVisible();
  await toggleMode();
  await assertLauncherVisible();
  await page.evaluate(() => {
    window.preferencesBeforeClamp = JSON.stringify({position:{x:1800,y:1500}});
    localStorage.setItem("harness.panel-layout.v1:page:launcher.test:launcher", window.preferencesBeforeClamp);
    window.disposePanels(); window.mountPanels(false);
  });
  await page.waitForFunction(() => window.panelShadow.querySelector(".dv-tool-launcher"));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const restored = await page.evaluate(() => window.panelShadow.querySelector(".dv-tool-launcher").getBoundingClientRect().toJSON());
  assert.ok(restored.left >= 0 && restored.right <= 390 && restored.top >= 0 && restored.bottom <= 844);
  assert.equal(await page.evaluate(() => localStorage.getItem("harness.panel-layout.v1:page:launcher.test:launcher") === window.preferencesBeforeClamp), true);
  await page.evaluate(() => {
    window.disposePanels();
    window.mountPanels(true);
  });
  await page.waitForFunction(
    () => window.panelShadow.querySelectorAll(".dv-tool-panel").length === 2,
  );
  assert.equal(
    await page.evaluate(
      () => window.panelShadow.querySelectorAll("[data-harness-panel-drag-handle]").length,
    ),
    0,
  );
  assert.equal(
    await page.evaluate(
      () => window.panelShadow.querySelectorAll("[data-harness-launcher-drag-handle]").length,
    ),
    0,
  );
  const embedded = await rect(feedback);
  await move(feedback, 40, 50);
  assert.deepEqual(await rect(feedback), embedded);
  assert.equal(
    await page.evaluate(() =>
      [...window.panelShadow.querySelectorAll(".dv-tool-panel")].every(
        (panel) => panel.style.translate === "",
      ),
    ),
    true,
  );
  await page.evaluate(() => window.disposePanels());
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      independent: true,
      modeSwitchAfterDrag: true,
      narrowModeSwitch: true,
      restoredLauncherFullyVisible: true,
      pickingAndReopen: true,
      narrowForeground: true,
      headerReachable: true,
      sameDraftAndSelection: true,
      embeddedSubjectExcluded: true,
    }),
  );
} finally {
  await browser.close();
}
