import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, lstat, mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inspectPacketBundle } from "@icomment/sources/cli";
import { exportFixture, hostile } from "./fixtures.mjs";

const [distArg, rootArg] = process.argv.slice(2);
assert(distArg && rootArg, "Usage: verify-cli.mjs DIST NEW_FIXTURE_ROOT");
const dist = resolve(distArg), root = resolve(rootArg);
assert.match(root, /^\/(?:private\/)?tmp\/icomment-offline-packet-review-toto-[^/]+\//);
await mkdir(root, { mode: 0o700 });
const stat = await lstat(root); assert(!stat.isSymbolicLink() && stat.uid === process.getuid());
const hashes = async path => {
  const result = {};
  async function walk(dir, prefix = "") { for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = prefix + entry.name, child = join(dir, entry.name);
    if (entry.isDirectory()) await walk(child, name + "/");
    else result[name] = createHash("sha256").update(await readFile(child)).digest("hex");
  } }
  await walk(path); return result;
};
const receipts = [], guard = fileURLToPath(new URL("./offline-guard.mjs", import.meta.url));
const cli = (...args) => {
  const run = spawnSync(process.execPath, ["--import", guard, join(dist, "local/cli.js"), ...args], {
    encoding: "utf8", timeout: 15000, env: { ...process.env, ICOMMENT_CONFIG: "/must-not-read/config", ICOMMENT_SESSION: "/must-not-read/session", ICOMMENT_PACKET_BUNDLE: "", ICOMMENT_REVIEW_OUTPUT: "", ICOMMENT_PACKET_MAX_BYTES: "67108864" },
  });
  assert.ifError(run.error);
  receipts.push({ args, status: run.status, stdout: run.stdout.slice(0,6000), stderr: run.stderr });
  return run;
};
const exists = async path => lstat(path).then(() => true, error => { if (error.code === "ENOENT") return false; throw error; });
const render = (bundle, output, extras = []) => cli("packet", "review", "--bundle", join(root, bundle), "--output", join(root, output), ...extras);
assert.equal(cli("--help").status, 0);
assert.equal(cli("packet", "review", "--help").status, 0);
for (const kind of ["normal", "partial", "empty"]) {
  await exportFixture(join(root, kind), kind);
  const before = await hashes(join(root, kind));
  const run = render(kind, kind + ".html"); assert.equal(run.status, kind === "partial" ? 2 : 0, run.stderr + run.stdout);
  const report = JSON.parse(run.stdout); assert.equal(report.status, "published"); assert.equal(report.domainWrites, 0);
  assert.deepEqual(await hashes(join(root, kind)), before);
  const html = await readFile(join(root, kind + ".html"), "utf8");
  assert(!html.includes(hostile)); assert(html.includes("Content-Security-Policy"));
  const data = JSON.parse(html.match(/<script id="packet-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  const checked = await inspectPacketBundle({ bundleDirectory: join(root, kind) });
  assert.deepEqual(data, { manifest: checked.report.manifest, slots: checked.report.slots, evidence: checked.report.evidence });
}
const normalBefore = await hashes(join(root, "normal"));
const outputBefore = await readFile(join(root, "normal.html"));
assert.equal(render("normal", "normal.html").status, 1);
assert.deepEqual(await readFile(join(root, "normal.html")), outputBefore);
await mkdir(join(root, "existing-directory")); assert.equal(render("normal", "existing-directory").status, 1);
await symlink(join(root, "normal.html"), join(root, "output-link.html")); assert.equal(render("normal", "output-link.html").status, 1);
assert.deepEqual(await readFile(join(root, "normal.html")), outputBefore);
assert.equal(render("normal", "normal/inside.html").status, 1);
assert.deepEqual(await hashes(join(root, "normal")), normalBefore);
assert.equal(render("normal", "too-small.html", ["--max-bytes", "1"]).status, 1); assert(!await exists(join(root, "too-small.html")));
for (const options of [["--config", "/nonexistent"], ["--max-bytes", "0"], ["--output", join(root, "duplicate.html")], ["--allow-partial"], ["--page-size", "1"]]) assert.equal(render("normal", "invalid.html", options).status, 1);
assert(!await exists(join(root, "invalid.html")));
for (const kind of ["corrupt", "unsupported"]) {
  await cp(join(root, "normal"), join(root, kind), { recursive: true, errorOnExist: true, force: false });
  if (kind === "corrupt") await writeFile(join(root, kind, "REVIEW.md"), "tampered");
  else {
    const path = join(root, kind, "manifest.json"), manifest = JSON.parse(await readFile(path, "utf8")); manifest.schemaVersion = "icomment.packet-export/999";
    const content = JSON.stringify(manifest); await writeFile(path, content);
    const markerPath = join(root, kind, "publication.json"), marker = JSON.parse(await readFile(markerPath, "utf8"));
    marker.manifestDigest = "sha256:" + createHash("sha256").update(content).digest("hex"); await writeFile(markerPath, JSON.stringify(marker));
  }
  const run = render(kind, kind + ".html"); assert.equal(run.status, 1); assert(!await exists(join(root, kind + ".html")));
  assert.equal(JSON.parse(run.stdout).inspection.status, kind);
}
const { createPacketReview } = await import(pathToFileURL(join(dist, "packet-review/index.js")).href);
const controller = new AbortController(); controller.abort(new Error("Fixture cancellation"));
const cancelled = await createPacketReview({ bundleDirectory: join(root, "normal"), outputFile: join(root, "cancelled.html") }, { signal: controller.signal });
assert.equal(cancelled.exitCode, 130); assert(!await exists(join(root, "cancelled.html")));
assert(!(await readdir(root)).some(name => name.startsWith(".icomment-review-")));
await writeFile(join(root, "cli-evidence.json"), JSON.stringify({ layer: "actual Product CLI process with public Sources exporter/inspector; controlled read-only Client fixture (not provider evidence)", dist, root, receipts, cancelled, sourceBundleUnchanged: true }, null, 2));
console.log(JSON.stringify({ ok: true, commands: receipts.length, root }));
