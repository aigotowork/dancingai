import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";

const repository = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const require = createRequire(join(repository, ".tools/inspection-development/package.json"));
const { chromium } = require("@playwright/test");
const { build } = createRequire(require.resolve("tsup"))("esbuild");
const react = createRequire(join(repository, "examples/admin/package.json"));
const outputDirectory = resolve(process.argv[2]);
await mkdir(outputDirectory, { recursive: false });
const aliases = Object.fromEntries(["shared", "protocol", "runtime-core", "overlay-agent"].map((name) => [`@dancingai/${name}`, join(repository, `capabilities/inspection/${name}/src/index.ts`)]));
const output = await build({
  entryPoints: [new URL("identity-fixture.js", import.meta.url).pathname], bundle: true, format: "esm", write: false,
  target: "es2022", platform: "browser", define: { "process.env.NODE_ENV": '"development"' },
  alias: { ...aliases, react: dirname(react.resolve("react/package.json")), "react-dom": dirname(react.resolve("react-dom/package.json")) },
});
const server = createServer((request, response) => {
  if (request.url === "/fixture.js") { response.setHeader("content-type", "text/javascript"); response.end(output.outputFiles[0].text); }
  else response.end('<!doctype html><title>Identity and comments</title><body style="font:16px system-ui"><h1>Saved component comment</h1><script type="module" src="/fixture.js"></script>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 760 } });
const checks = [], errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/orders`);
  await page.waitForFunction(() => globalThis.identityFixture);
  const original = await page.evaluate(() => identityFixture.save());
  assert(original.component.locator);
  assert.equal(await page.evaluate(() => identityFixture.markerCount()), 1);
  checks.push("saved original comment has a current marker");
  await page.screenshot({ path: join(outputDirectory, "saved.png") });
  const duplicate = await page.evaluate(() => identityFixture.component("duplicate-a"));
  assert.equal(duplicate.locator, undefined);
  checks.push("unkeyed repeated use-sites do not receive a locator");
  await page.evaluate(() => identityFixture.order(["b", "a"]));
  assert.equal((await page.evaluate(() => identityFixture.component("a"))).id, original.component.id);
  assert.equal(await page.evaluate(() => identityFixture.click()), original.id);
  checks.push("keyed reorder preserves instance and marker opens original issue");
  await page.evaluate(() => identityFixture.hmr());
  assert.equal(await page.evaluate(() => identityFixture.markerCount()), 1);
  checks.push("same-definition HMR refresh preserves locator");
  await page.evaluate(() => identityFixture.automatic(false));
  await page.waitForTimeout(5200);
  assert.equal(await page.evaluate(() => identityFixture.markerCount()), 0);
  await page.evaluate(() => identityFixture.automatic(true));
  await page.waitForFunction(() => identityFixture.markerCount() === 1);
  checks.push("expired geometry clears then automatically recovers");
  await page.reload();
  await page.waitForFunction(() => globalThis.identityFixture);
  await page.evaluate((issue) => identityFixture.restore(issue), original);
  const refreshed = await page.evaluate(() => identityFixture.component("a"));
  assert.notEqual(refreshed.id, original.component.id);
  assert.deepEqual(refreshed.locator, original.component.locator);
  assert.equal(await page.evaluate(() => identityFixture.markerCount()), 1);
  assert.equal(await page.evaluate(() => identityFixture.click()), original.id);
  checks.push("new Document uses unique locator while preserving original issue identity");
  await page.screenshot({ path: join(outputDirectory, "reloaded.png") });
  await page.evaluate(() => identityFixture.order(["b"]));
  assert.equal(await page.evaluate(() => identityFixture.markerCount()), 0);
  assert.equal((await page.evaluate(() => identityFixture.locations()))[0].reason, "not-mounted");
  checks.push("removed keyed target never drifts to its same-name sibling");
  await page.evaluate(() => identityFixture.order(["a", "b"]));
  assert.equal(await page.evaluate(() => identityFixture.markerCount()), 1);
  checks.push("remounted logical keyed target can be located independently from instance ID");
  await page.evaluate(() => identityFixture.layout());
  assert.equal(await page.evaluate(() => identityFixture.markerCount()), 0);
  await page.evaluate(() => window.scrollTo(0, 980));
  await page.waitForFunction(() => identityFixture.markerCount() === 1);
  assert.equal(await page.evaluate(() => identityFixture.click()), original.id);
  checks.push("reflow hides offscreen geometry and scroll automatically restores the original marker");
  await page.screenshot({path: join(outputDirectory, "scrolled.png")});
  assert.deepEqual(errors, []);
  await writeFile(join(outputDirectory, "result.json"), JSON.stringify({ react: await page.evaluate(() => identityFixture.version), checks, original, refreshed, limits: ["source-bundled isolated React and Browser marker implementation", "public API persistence, true Vite HMR and extension Worker recovery belong to final examples integration"] }, null, 2));
  console.log(JSON.stringify({ checks, outputDirectory }));
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
