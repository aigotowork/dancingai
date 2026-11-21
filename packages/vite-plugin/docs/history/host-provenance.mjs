import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../../v1/dancingai/", import.meta.url));
const phase = process.argv[2];
if (!["before-build", "after-build", "before-integration", "final"].includes(phase))
  throw new Error("Use a build/integration/final phase; reviewed source snapshot is immutable.");
const paths = new Map();
async function tree(path, category) {
  for (const entry of await readdir(join(root, path), { withFileTypes: true })) {
    const child = path + "/" + entry.name;
    if (entry.isDirectory()) await tree(child, category);
    else if (entry.isFile()) paths.set(child, category);
  }
}
for (const path of ["src", "test", "scripts"])
  await tree("../../packages/vite-plugin/" + path, "owned-input");
for (const path of ["host", "src", "test"]) await tree("examples/saas-host/" + path, "owned-input");
for (const path of [
  "package.json",
  "tsconfig.base.json",
  "vitest.config.ts",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
])
  paths.set(path, "root-input");
for (const path of [
  "../../packages/vite-plugin/package.json",
  "../../packages/vite-plugin/tsconfig.json",
  "examples/saas-host/package.json",
  "examples/saas-host/index.html",
])
  paths.set(path, "owned-input");
// Source checks use real fixture files; external versions are pinned by the lockfile.
for (const name of ["react-basic", "incident-triage", "refund-resolution"]) {
  await tree("examples/" + name + "/src", "check-fixture");
  paths.set("examples/" + name + "/package.json", "check-fixture");
}
const dependencies = new Set();
async function dependency(name, includeSource) {
  if (dependencies.has(name)) return;
  dependencies.add(name);
  const extracted = "../../capabilities/inspection/" + name;
  const base =
    name !== "server" && existsSync(join(root, extracted, "package.json"))
      ? extracted
      : "packages/" + name;
  const manifest = JSON.parse(await readFile(join(root, base, "package.json"), "utf8"));
  paths.set(base + "/package.json", "dependency-input");
  await tree(base + "/dist", "dependency-output");
  // The repository tsconfig redirects workspace types to source during source/DTS checks.
  if (includeSource) {
    await tree(base + "/src", "dependency-type-input");
    paths.set(base + "/tsconfig.json", "dependency-type-input");
  }
  for (const key of Object.keys(manifest.dependencies ?? {}))
    if (key.startsWith("@dancingai/")) await dependency(key.slice(11), includeSource);
}
for (const name of ["client", "protocol", "devtools-web", "shared"]) await dependency(name, true);
await dependency("server", false);
await tree("../../packages/vite-plugin/dist", "owned-output");
if (phase === "final") await tree("examples/saas-host/dist", "production-output");
const files = [];
for (const [path, category] of [...paths].sort(([a], [b]) => a.localeCompare(b))) {
  const bytes = await readFile(join(root, path));
  files.push({
    path,
    category,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
}
const output = {
  task: "server-saas.operational-host-001",
  phase,
  recordedAt: new Date().toISOString(),
  node: process.version,
  files,
};
await writeFile(
  join(
    root,
    "../../packages/vite-plugin/.controller/reports/server-saas.operational-host-001." +
      phase +
      ".json",
  ),
  JSON.stringify(output, null, 2) + "\n",
);
console.log("Recorded " + phase + " provenance for " + files.length + " files.");
