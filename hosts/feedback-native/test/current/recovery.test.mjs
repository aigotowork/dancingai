/** Real framed readonly v2 consumers, original lost result and import-denied writer closure. */
import test from "node:test";
import assert from "node:assert/strict";
import { createBrowserRecoveryPort } from "../../dist/browser.js";
import { fixture, configuration, ok, hashes } from "../recovery/fixture.mjs";
for (const backend of ["sqlite", "filesystem"])
  test(`${backend} frozen real originals -> closed copies -> readonly native v2`, async (t) => {
    const f = await fixture(backend, process.env.NATIVE_RECOVERY_MAIN);
    t.after(() => f.close());
    const before = await hashes(f.root),
      port = createBrowserRecoveryPort({ ...configuration, runtime: f.runtime() });
    assert.deepEqual(ok(await port.listProfiles()), [f.profile]);
    const session = ok(await port.acquire(f.profile));
    const records = ok(await session.call("list", "review"));
    assert.equal(records[0].reference, f.reference);
    assert.equal(records[0].record.inspection.dispatch, "dispatched");
    assert.equal(records[0].record.inspection.outcome, undefined);
    const result = ok(await session.call("observe", "review", f.reference));
    assert.equal(result.provider.state, "recorded");
    assert.equal(result.record.inspection.outcome, undefined);
    assert.equal(result.provider.receipt.value.title, "原结果未知的 Review");
    assert.equal((await session.call("execute", "review", f.reference)).ok, false);
    assert.equal(
      ok(await session.call("lookupReceipt", { ...result.record.key, clientMutationId: "absent-original" })).state,
      "unknown",
    );
    ok(await session.close());
    for (const child of f.children) assert.equal((await child.exited).code, 0, JSON.stringify(await child.exited));
    assert.deepEqual(await hashes(f.root), before);
    t.diagnostic(
      JSON.stringify({
        backend,
        reference: f.reference,
        children: await Promise.all(f.children.map((c) => c.exited)),
        unchangedFiles: Object.keys(before).length,
        installedLookup: "not-tested",
      }),
    );
  });
