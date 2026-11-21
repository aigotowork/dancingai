import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, writeFile, readFile, rm, cp, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { inspectProductPlan, openProductIntentHistory } from "../../dist/intent-history/node.js";
const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url)),
  facts = JSON.parse(await readFile(join(fixtures, "facts.json"), "utf8")),
  { target, limits } = facts;
const available = (r) => {
  assert.equal(r.status, "available", JSON.stringify(r));
  return r.value;
};
async function copyFixture(t, family) {
  const hashes = JSON.parse(await readFile(join(fixtures, "sha256.json"), "utf8"));
  for (const [file, digest] of Object.entries(hashes))
    assert.equal(
      createHash("sha256")
        .update(await readFile(join(fixtures, file)))
        .digest("hex"),
      digest,
      file,
    );
  const dir = await realpath(await mkdtemp(join(tmpdir(), "kulo-plan-copy-")));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(join(fixtures, family), dir, { recursive: true });
  return dir;
}
test("frozen real exact-file plans retain human family checks and original target", async (t) => {
  const dir = await copyFixture(t, "exact"),
    path = join(dir, "arbitrary old filename.json"),
    before = await readFile(path),
    record = available(await inspectProductPlan({ path, target, limits }));
  assert.deepEqual(record.inspection.plan, JSON.parse(before));
  assert.equal(record.category, "workflow");
  assert.equal(record.source.path, path);
  assert.equal(record.target.dataDir, "/original-provider");
  assert.equal(
    (
      await inspectProductPlan({
        path,
        target: { ...target, actor: { ...target.actor, displayName: "changed" } },
        limits,
      })
    ).reason,
    "invalid",
  );
  assert.equal((await inspectProductPlan({ path, target, limits: { ...limits, maxFileBytes: 1 } })).reason, "limit");
  const marker = { key: record.key, requestSignature: record.inspection.plan.requestSignature };
  await writeFile(path + ".dispatch.json", JSON.stringify(marker));
  assert.equal(available(await inspectProductPlan({ path, target, limits })).inspection.dispatch, "dispatched");
  await writeFile(
    path + ".dispatch.json",
    JSON.stringify({ ...marker, key: { ...record.key, clientMutationId: "other" } }),
  );
  assert.equal((await inspectProductPlan({ path, target, limits })).reason, "integrity");
  assert.deepEqual(await readFile(path), before);
  assert.equal((await inspectProductPlan({ path: join(dir, "nonhuman.json"), limits })).reason, "integrity");
  const packet = available(await inspectProductPlan({ path: join(dir, "packet-note.json"), target, limits }));
  assert.equal(packet.category, "packet-response");
  assert.deepEqual(packet.inspection.plan, JSON.parse(await readFile(join(dir, "packet-note.json"), "utf8")));
  assert.equal((await inspectProductPlan({ path: join(dir, "wrong-note.json"), target, limits })).reason, "integrity");
});
test("frozen real finite family drains admitted observations and preserves unknown", async (t) => {
  const directory = await copyFixture(t, "family"),
    reference = (await readdir(directory))[0].replace(".native.json", ""),
    reader = available(await openProductIntentHistory({ directory, extension: ".native.json", target, limits }));
  let release, entered;
  const wait = new Promise((r) => (release = r)),
    started = new Promise((r) => (entered = r)),
    observation = reader.observe(reference, {
      target,
      lookup: async () => {
        entered();
        await wait;
        return { state: "unknown", reason: "no original retained receipt" };
      },
    });
  await started;
  let closed = false;
  const closing = reader.close().then(() => (closed = true));
  assert.equal(reader.inspect(reference).reason, "closed");
  assert.equal(closed, false);
  release();
  assert.equal(available(await observation).provider.state, "unknown");
  await closing;
});
