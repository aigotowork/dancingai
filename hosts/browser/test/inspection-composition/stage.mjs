/** Sync only current owned source inputs into an already isolated installed development composition. */
import { cp, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const repository = resolve(import.meta.dirname, "../../../..");
const input = JSON.parse(
  await readFile(
    join(repository, "apps/browser/.docs/inspection-composition/staging.json"),
    "utf8",
  ),
);
const stage = resolve(input.directory);
if (!stage.includes("/toto-browser-inspection-") || input.closed)
  throw new Error("Expected current owned stage");
for (const entry of [
  "apps/browser/src",
  "apps/browser/test",
  "apps/browser/package.json",
  "apps/browser/vite.config.ts",
  "apps/browser/manifest.json",
  "apps/browser/tsconfig.json",
  "apps/browser/vitest.config.ts",
  "capabilities/inspection/workspace/src",
  "capabilities/inspection/workspace/test",
  "capabilities/inspection/workspace/package.json",
]) {
  await cp(join(repository, entry), join(stage, entry), { recursive: true });
}
console.log(stage);
