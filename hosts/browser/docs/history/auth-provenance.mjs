import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const extension = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(extension, "../..");
const manifestPath = resolve(
  extension,
  ".controller/reports/server-saas.extension-auth-001-provenance.json",
);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function tree(path) {
  const entries = await readdir(resolve(root, path), { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) =>
        entry.isDirectory() ? tree(`${path}/${entry.name}`) : `${path}/${entry.name}`,
      ),
    )
  ).flat();
}
async function capture(paths) {
  return Object.fromEntries(
    await Promise.all(
      [...new Set(paths)].sort().map(async (path) => {
        const bytes = await readFile(resolve(root, path));
        return [path, { bytes: bytes.length, sha256: digest(bytes) }];
      }),
    ),
  );
}
async function inputs() {
  const source = await capture([
    ...(await tree("apps/browser/src")),
    ...(await tree("apps/browser/test")),
    ...(await tree("apps/browser/scripts")),
    ...["package.json", "manifest.json", "tsconfig.json", "vite.config.ts", "vitest.config.ts"].map(
      (path) => `apps/browser/${path}`,
    ),
  ]);
  const dependencies = await capture([
    "v1/dancingai/package.json",
    "v1/dancingai/pnpm-lock.yaml",
    "v1/dancingai/pnpm-workspace.yaml",
    "v1/dancingai/tsconfig.base.json",
    ...(await tree("capabilities/inspection/audit-core/src")),
    "capabilities/inspection/audit-core/package.json",
    // TypeScript resolves workspace imports through root paths; Vite/tests use built roots.
    ...(await tree("capabilities/inspection/protocol/src")),
    ...(await tree("capabilities/inspection/shared/src")),
    ...(
      await Promise.all(
        ["protocol", "shared", "server"].map(async (name) => [
          `${name === "server" ? "v1/dancingai/packages" : "capabilities/inspection"}/${name}/package.json`,
          ...(await tree(`${name === "server" ? "v1/dancingai/packages" : "capabilities/inspection"}/${name}/dist`)),
        ]),
      )
    ).flat(),
  ]);
  return { source, dependencies };
}
const mode = process.argv[2];
if (mode === "record-source") {
  const current = await inputs();
  await writeFile(
    manifestPath,
    `${JSON.stringify({ stage: "source-ready", capturedAt: new Date().toISOString(), ...current }, null, 2)}\n`,
  );
} else if (mode === "record-build" || mode === "verify") {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const current = await inputs();
  assert.deepEqual(current.source, manifest.source, "Extension source inputs drifted");
  assert.deepEqual(current.dependencies, manifest.dependencies, "Dependency inputs drifted");
  if (mode === "record-build") {
    manifest.outputs = await capture(await tree("apps/browser/dist"));
    manifest.stage = "built";
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  } else if (manifest.outputs) {
    assert.deepEqual(
      await capture(await tree("apps/browser/dist")),
      manifest.outputs,
      "Extension outputs drifted",
    );
  }
} else throw new Error("Use record-source, record-build or verify; never build from this script.");
const recorded = JSON.parse(await readFile(manifestPath, "utf8"));
console.log(
  JSON.stringify({
    file: relative(root, manifestPath),
    stage: recorded.stage,
    sources: Object.keys(recorded.source).length,
    dependencies: Object.keys(recorded.dependencies).length,
    outputs: Object.keys(recorded.outputs ?? {}).length,
    sha256: digest(await readFile(manifestPath)),
  }),
);
