import test from "node:test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdtemp, realpath, cp, readdir, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { openCaptureHistory } from "../../dist/delivery/history-reading/node.js";
import {
  verifyCaptureReceipt,
  observeHistoryReceipt,
} from "@dancingai/feedback/intent-history";
import { openFeedbackHistory } from "@dancingai/feedback/history-reading/node";
const value = (result) => {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
};
const available = (result) => {
  assert.equal(result.status, "available", JSON.stringify(result));
  return result.value;
};
async function hashes(root) {
  root = root.replace(/\/+$/, "");
  const out = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      out[path.slice(root.length)] = createHash("sha256")
        .update(await readFile(path))
        .digest("hex");
    }
  return out;
}
for (const backend of ["sqlite", "filesystem"])
  test(`${backend} frozen real Capture originals -> immutable copies and receipt observation`, async (t) => {
    const sourceDirectory = fileURLToPath(new URL("./fixtures/capture-" + backend + "/", import.meta.url));
    const expected = JSON.parse(await readFile(join(sourceDirectory, "sha256.json"), "utf8"));
    const sourceHashes = await hashes(sourceDirectory);
    for (const [file, digest] of Object.entries(expected)) assert.equal(sourceHashes[file], digest, file);
    const facts = JSON.parse(await readFile(join(sourceDirectory, "facts.json"), "utf8"));
    const root = await realpath(await mkdtemp(join(tmpdir(), "capture-history-copy-")));
    t.after(() => rm(root, { recursive: true, force: true }));
    await cp(join(sourceDirectory, "journal"), join(root, "journal-copy"), { recursive: true });
    await cp(join(sourceDirectory, "provider"), join(root, "provider-copy"), { recursive: true });
    const target = facts.target,
      original = { intent: { id: facts.reference } },
      bytes = Uint8Array.from(facts.bytes),
      scope = { projectId: target.projectId, actor: target.actor };
    const session = { verifyCaptureReceipt: (request, receipt) => verifyCaptureReceipt(scope, request, receipt) };
    const before = await hashes(root),
      input = {
        directory: join(root, "journal-copy"),
        target,
        limits: { maxEntries: 16, maxBytes: 1048576, maxDatabaseBytes: 4194304 },
        verifyReceipt: session.verifyCaptureReceipt,
      };
    const probe = execFileSync(
      process.execPath,
      [fileURLToPath(new URL("./denied-consumer.mjs", import.meta.url)), JSON.stringify({ ...input, kind: "capture" })],
      { encoding: "utf8" },
    );
    assert.equal(JSON.parse(probe).read, "available");
    const reader = available(await openCaptureHistory(input)),
      history = available(
        await openFeedbackHistory({
          sourceId: "original-copy",
          backend,
          dataDirectory: join(root, "provider-copy"),
          projectId: scope.projectId,
        }),
      );
    const record = available(reader.inspect(original.intent.id));
    assert.deepEqual(record.intent.attachments[0].bytes, Uint8Array.from(bytes));
    assert.equal(record.delivery.status, "unknown");
    const observed = available(
      await reader.observe(original.intent.id, {
        target,
        lookup: async (key) => observeHistoryReceipt(history, target, key),
      }),
    );
    assert.equal(observed.provider.state, "recorded");
    assert.equal(observed.record.delivery.status, "unknown");
    assert.equal(
      (
        await reader.observe(original.intent.id, {
          target: { ...target, actor: { ...target.actor, displayName: "other" } },
          lookup: async () => {
            throw Error("must not run");
          },
        })
      ).reason,
      "invalid",
    );
    assert.equal(
      available(
        await reader.observe(original.intent.id, {
          target,
          lookup: async () => ({ state: "unknown", reason: "not retained" }),
        }),
      ).provider.state,
      "unknown",
    );
    let resolve, entered;
    const gate = new Promise((r) => (resolve = r)),
      start = new Promise((r) => (entered = r));
    const pending = reader.observe(original.intent.id, {
      target,
      lookup: async () => {
        entered();
        await gate;
        return { state: "unknown", reason: "delayed" };
      },
    });
    await start;
    let drained = false;
    const closing = reader.close().then(() => (drained = true));
    assert.equal(reader.inspect(original.intent.id).reason, "closed");
    assert.equal(drained, false);
    resolve();
    await pending;
    await closing;
    await history.close();
    assert.deepEqual(await hashes(root), before);
    assert.equal(
      (await openCaptureHistory({ ...input, target: { ...target, dataDir: "/wrong-original" } })).reason,
      "invalid",
    );
    assert.equal((await openCaptureHistory({ ...input, limits: { ...input.limits, maxBytes: 10 } })).reason, "limit");
    await writeFile(join(input.directory, "capture-journal.sqlite-wal"), "not closed");
    assert.equal((await openCaptureHistory(input)).reason, "unsupported");
    await rm(join(input.directory, "capture-journal.sqlite-wal"));
    const db = new DatabaseSync(join(input.directory, "capture-journal.sqlite"));
    db.exec("UPDATE captures SET digest='sha256:wrong'");
    db.close();
    assert.equal((await openCaptureHistory(input)).reason, "integrity");
    t.diagnostic(
      JSON.stringify({
        backend,
        reference: original.intent.id,
        hashesUnchanged: true,
        sourceAndCopyFiles: Object.keys(before).length,
        resources: "closed and removed",
      }),
    );
  });
