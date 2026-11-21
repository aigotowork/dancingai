import test from "node:test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdtemp, realpath, cp, readdir, readFile, writeFile, rm, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { openVscodeCaptureHistory } from "../../dist/vscode/src/history-reading/index.js";
import { openCliImportHistory } from "../../dist/cli/src/history-reading/index.js";
const available = (r) => {
  assert.equal(r.status, "available", JSON.stringify(r));
  return r.value;
};
async function hashes(root) {
  root = root.replace(/\/+$/, "");
  const out = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) {
      const p = join(entry.parentPath, entry.name);
      out[p.slice(root.length)] = createHash("sha256")
        .update(await readFile(p))
        .digest("hex");
    }
  return out;
}
async function copyFixture(t, kind) {
  const source = fileURLToPath(new URL("./fixtures/" + kind + "/", import.meta.url));
  const saved = JSON.parse(await readFile(join(source, "sha256.json"), "utf8")),
    actual = await hashes(source);
  for (const [file, digest] of Object.entries(saved)) assert.equal(actual[file], digest, file);
  const facts = JSON.parse(await readFile(join(source, "facts.json"), "utf8")),
    root = await realpath(await mkdtemp(join(tmpdir(), "kulo-queue-copy-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(join(source, "records"), join(root, "records"), { recursive: true });
  for (const directory of JSON.parse(await readFile(join(source, "directories.json"), "utf8")))
    await mkdir(join(root, directory), { recursive: true });
  return { root, source, facts };
}
function probe(input) {
  assert.equal(
    JSON.parse(
      execFileSync(
        process.execPath,
        [fileURLToPath(new URL("./denied-consumer.mjs", import.meta.url)), JSON.stringify(input)],
        { encoding: "utf8" },
      ),
    ).read,
    "available",
  );
}
test("frozen real VSCode queue: requested identity, original bytes, bounds and unchanged copy", async (t) => {
  const f = await copyFixture(t, "vscode"),
    before = await hashes(f.root),
    input = {
      directory: join(f.root, "records"),
      limits: { maxEntries: 256, maxBytes: 4194304 },
      verifyReceipt: () => {
        throw Error("unconfirmed has no receipt");
      },
    };
  probe({ ...input, kind: "vscode" });
  const reader = available(await openVscodeCaptureHistory(input)),
    record = available(reader.inspect(f.facts.reference));
  assert.equal(record.targetEvidence, "requested");
  assert.deepEqual(
    record.value.bytes[0],
    Uint8Array.from(await readFile(join(f.source, "records", "intents", f.facts.reference, "0.bin"))),
  );
  assert.equal(available(reader.associations())[0].association.actorId, f.facts.target.actor.actorId);
  assert.equal(
    (
      await reader.observe(f.facts.reference, {
        target: f.facts.target,
        lookup: () => {
          throw Error("must not lookup");
        },
      })
    ).reason,
    "invalid",
  );
  await reader.close();
  assert.equal(reader.list().reason, "closed");
  assert.deepEqual(await hashes(f.root), before);
  assert.equal(
    (await openVscodeCaptureHistory({ ...input, limits: { maxEntries: 2, maxBytes: 4194304 } })).reason,
    "limit",
  );
  await writeFile(join(input.directory, ".writer"), "retained");
  assert.equal((await openVscodeCaptureHistory(input)).reason, "integrity");
  await rm(join(input.directory, ".writer"));
  await writeFile(join(input.directory, "intents", f.facts.reference, "0.bin"), "corrupt");
  assert.equal((await openVscodeCaptureHistory(input)).reason, "integrity");
});
test("frozen real CLI batch: original unknown, exact bytes, target, lock refusal and no sidecars", async (t) => {
  const f = await copyFixture(t, "cli"),
    before = await hashes(f.root),
    input = {
      directory: join(f.root, "records"),
      target: f.facts.target,
      limits: { maxEntries: 64, maxBytes: 4194304, maxFileBytes: 1048576 },
      verifyReceipt: () => {
        throw Error("no receipt fixture");
      },
    };
  probe({ ...input, kind: "cli" });
  const reader = available(await openCliImportHistory(input)),
    record = available(reader.inspect());
  assert.equal(record.state.items[0].phase, "unknown");
  assert.equal(record.plan.items[0].key.clientMutationId, f.facts.reference);
  const attachment = record.plan.items[0].attachments[0];
  assert.deepEqual(
    available(reader.bytes(0))[0].bytes,
    Uint8Array.from(await readFile(join(f.source, "records", attachment.filename))),
  );
  assert.equal(
    available(
      await reader.observe(0, {
        target: f.facts.target,
        lookup: async () => ({ state: "unknown", reason: "not retained" }),
      }),
    ).provider.state,
    "unknown",
  );
  await reader.close();
  assert.deepEqual(await hashes(f.root), before);
  assert.equal(
    (
      await openCliImportHistory({
        ...input,
        target: { ...f.facts.target, actor: { ...f.facts.target.actor, displayName: "wrong" } },
      })
    ).reason,
    "invalid",
  );
  await writeFile(join(input.directory, "writer.lock"), "old");
  assert.equal((await openCliImportHistory(input)).reason, "integrity");
  await rm(join(input.directory, "writer.lock"));
  await writeFile(join(input.directory, attachment.filename), "wrong");
  assert.equal((await openCliImportHistory(input)).reason, "integrity");
});
