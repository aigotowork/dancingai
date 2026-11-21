/** @aiPurpose Verify the canonical activation module with real Chrome storage, navigation and denial. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";

const require = createRequire(
  new URL("../../../../../.tools/inspection-development/package.json", import.meta.url),
);
const { chromium } = require("@playwright/test");
const ts = require("typescript");
const source = await readFile(
  new URL("../../../src/client/page/page-host-lifecycle.js", import.meta.url),
  "utf8",
);
// The module has only erased type imports. Exercise its actual implementation without a copied parser.
const moduleSource = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const server = createServer((request, response) => {
  if (request.url === "/activation.js") {
    response.writeHead(200, { "content-type": "text/javascript" });
    response.end(moduleSource);
    return;
  }
  response.writeHead(200, { "content-type": "text/html" });
  response.end(`<!doctype html><title>Activation probe</title><main>Business page available</main>
    <script type="module">
      import { isClientReviewPageHostActivation } from '/activation.js';
      window.activation = isClientReviewPageHostActivation();
    </script>`);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.PLAYWRIGHT_CHROME_EXECUTABLE ??
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const observations = [];
  async function observe(label, expected) {
    await page.waitForFunction(() => typeof window.activation === "boolean");
    const actual = await page.evaluate(() => ({
      activation: window.activation,
      business: document.querySelector("main")?.textContent,
    }));
    assert.equal(actual.activation, expected, label);
    assert.equal(actual.business, "Business page available");
    observations.push({ label, ...actual });
  }
  for (const [path, expected] of [
    ["/?other=1&dancingai=true", true],
    ["/next?tab=settings", true],
    ["/next", true],
  ]) {
    await page.goto(origin + path);
    await observe(path, expected);
  }
  await page.reload();
  await observe("reload without query", true);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("dancingai.pageTools.enabled")),
    "true",
  );
  await page.goto(`${origin}/?dancingai=true&dancingai=false&other=1`);
  await observe("explicit off wins duplicates", false);
  await page.goto(`${origin}/next`);
  await observe("off persists on navigation", false);
  await page.reload();
  await observe("off persists on reload", false);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("dancingai.pageTools.enabled")),
    "false",
  );
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage denied", "SecurityError");
      },
    }),
  );
  for (const [path, expected] of [
    ["/?dancingai=true", true],
    ["/?dancingai=false", false],
    ["/", false],
  ]) {
    await page.goto(origin + path);
    await observe(`denied storage ${path}`, expected);
  }
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({ browser: await browser.version(), observations, pageErrors: errors }, null, 2),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
