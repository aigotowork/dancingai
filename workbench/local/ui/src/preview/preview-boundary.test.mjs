/** @aiPurpose Verify that the production browser entry excludes development fixtures from every emitted chunk. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { build } from "vite";

test("production startup excludes controlled preview modules and data", async () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const result = await build({ root, configFile: fileURLToPath(new URL("../../vite.config.ts", import.meta.url)), mode: "production", logLevel: "error", build: { write: false } });
  const output = (Array.isArray(result) ? result : [result]).flatMap(bundle => bundle.output);
  const chunks = output.filter(entry => entry.type === "chunk");
  const modules = chunks.flatMap(chunk => Object.keys(chunk.modules));
  assert.ok(modules.some(id => id.endsWith("/src/app/focused/ProductLocalApp.tsx")), "production must retain the normal focused entry");
  const legacy = chunks.find(chunk => Object.keys(chunk.modules).some(id => id.endsWith("/src/app/focused/FilesWorkspace.tsx")));
  assert.ok(legacy?.isDynamicEntry, "old file locator reader must be loaded only on demand");
  assert.ok(!chunks.filter(chunk => chunk.isEntry).some(chunk => chunk.imports.includes(legacy.fileName)));
  assert.deepEqual(modules.filter(id => id.endsWith("/src/app/WorkbenchBootstrap.tsx")), [], "original writable bootstrap must be absent");
  assert.deepEqual(modules.filter(id => id.includes("/src/preview/")), [], "preview code must be absent from all production chunks");
  assert.deepEqual(modules.filter(id => id.includes("/src/current-preview/")), [], "current demonstration modules must be absent from all production chunks");
  for (const chunk of chunks) assert.equal(/preview-only-current|demonstration-limit|controlled-preview-process|controlled-preview-drafts|preview-fixed-packet|controlled adapter/.test(chunk.code), false, `${chunk.fileName} contains preview identity or data`);
  // An explicitly supplied disposable directory lets the browser check consume these exact inspected bytes.
  if (process.env.WORKBENCH_CHECK_DIST) for (const entry of output) {
    const path = join(process.env.WORKBENCH_CHECK_DIST, entry.fileName);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, entry.type === "chunk" ? entry.code : entry.source);
  }
});
