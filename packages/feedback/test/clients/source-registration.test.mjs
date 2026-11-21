import test from "node:test";
import assert from "node:assert/strict";
import * as C from "@dancingai/feedback/history-model";
import { unsavedFileFixture } from "@dancingai/feedback/model/fixtures";
import { callClientCommand, parseClientCommandRequest, parseClientCommandResult, parseClientReceiptLookup } from "@dancingai/feedback/clients";
import { inspectSource } from "../../clients/examples/source-registration.mjs";

const original = structuredClone(unsavedFileFixture.input);
const source = { ...original.source, sourceId: "source-client-registration", externalIdentity: " Workspace:Exact/ ", sourceVersion: "runtime/7", profile: { ...original.source.profile, version: "profile/2" } };
const key = { projectId: source.projectId, actorId: original.capture.createdBy.actorId, operation: "registerSource", clientMutationId: "register-original" };
const request = { source, clientMutationId: key.clientMutationId };
const receipt = (value = source, commandKey = key) => ({ key: commandKey, value, requestSignature: C.canonicalJson({ source: value }), expiresAt: "2026-10-22T01:00:00.000Z", replayed: false });
const committed = (value = source, commandKey = key) => ({ status: "committed", receipt: receipt(value, commandKey) });
const valid = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
const invalid = result => { assert.equal(result.ok, false, JSON.stringify(result)); assert.equal(result.error.code, "validation"); };
const client = response => ({ projectId: source.projectId, getSource: async () => response });

test("registration preserves the complete exact source and independent versions", () => {
  const before = structuredClone(request);
  const parsed = valid(parseClientCommandRequest("registerSource", request, key));
  assert.deepEqual(parsed, request);
  assert.equal(parsed.source.externalIdentity, " Workspace:Exact/ ");
  assert.equal(parsed.source.sourceVersion, "runtime/7");
  assert.equal(parsed.source.profile.version, "profile/2");
  assert.deepEqual(request, before, "Client validation does not rewrite the caller-owned frozen plan");
});

test("registration validates active state, profile, scope, original key and closed input", () => {
  const invalidSources = [
    { ...source, status: "offline" }, { ...source, status: "revoked" },
    { ...source, profile: { ...source.profile, sourceType: "cli" } },
    { ...source, sourceVersion: "" }, { ...source, projectId: "foreign-project" },
    { ...source, createdAt: "invalid" }, { ...source, version: 2 },
  ];
  for (const changed of invalidSources) invalid(parseClientCommandRequest("registerSource", { ...request, source: changed }, key));
  invalid(parseClientCommandRequest("registerSource", { ...request, expectedVersion: 1 }, key));
  invalid(parseClientCommandRequest("registerSource", { ...request, project: original.project }, key));
  invalid(parseClientCommandRequest("registerSource", { ...request, clientMutationId: "changed-key" }, key));
  invalid(parseClientCommandRequest("registerSource", request, { ...key, operation: "createReview" }));
  valid(parseClientCommandRequest("registerSource", { ...request, source: { ...source, projectId: "other" } }));
});

test("registration decodes the complete committed value and original receipt", () => {
  assert.deepEqual(valid(parseClientCommandResult(key, committed())), committed());
  const found = valid(parseClientReceiptLookup(key, { status: "found", receipt: receipt() }));
  assert.deepEqual(found.receipt.value, source);
  assert.equal(found.receipt.requestSignature, C.canonicalJson({ source }));
  assert.notEqual(found.receipt.requestSignature, C.canonicalJson(source));
  const replay = { ...receipt(), replayed: true };
  assert.deepEqual(valid(parseClientCommandResult(key, { status: "committed", receipt: replay })).receipt, replay);
});

test("registration rejects foreign, inactive and wrong-shaped committed values", () => {
  for (const value of [{ ...source, projectId: "foreign" }, { ...source, status: "offline" }, original.project, { source }]) {
    invalid(parseClientCommandResult(key, committed(value)));
    invalid(parseClientReceiptLookup(key, { status: "found", receipt: receipt(value) }));
  }
});

test("registration result, unknown and receipt retain every original key field", () => {
  for (const field of ["operation", "projectId", "actorId", "clientMutationId"]) {
    const changed = { ...key, [field]: field === "operation" ? "createReview" : "foreign" };
    invalid(parseClientCommandResult(key, committed(source, changed)));
    invalid(parseClientCommandResult(key, { status: "unknown", key: changed, cause: "transport" }));
    invalid(parseClientReceiptLookup(key, { status: "found", receipt: receipt(source, changed) }));
  }
});

test("current source discovery preserves active, offline and revoked values", async () => {
  for (const status of ["active", "offline", "revoked"]) {
    const current = { ...source, status };
    const result = await inspectSource(client({ ok: true, value: current }), source.sourceId);
    assert.deepEqual(result, { ok: true, value: current });
  }
});

test("current source reads reject another source or project without manufacturing absence", async () => {
  for (const changed of [{ ...source, projectId: "foreign" }, { ...source, sourceId: "other-source" }]) {
    const result = await inspectSource(client({ ok: true, value: changed }), source.sourceId);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "invalid-response");
  }
});

test("source discovery preserves not-found, permission and provider failures", async () => {
  const errors = [
    { kind: "domain", error: { code: "not-found", message: "Missing source", retryable: false } },
    { kind: "domain", error: { code: "permission-denied", message: "Denied", retryable: false } },
    { kind: "provider", code: "unavailable", message: "Unavailable", retryable: true },
    { kind: "provider", code: "integrity", message: "Broken membership", retryable: false },
  ];
  for (const error of errors) assert.deepEqual(await inspectSource(client({ ok: false, error }), source.sourceId), { ok: false, error });
});

test("pre-dispatch cancellation sends zero registration or discovery calls", async () => {
  const controller = new AbortController();
  controller.abort();
  let sends = 0;
  const result = await callClientCommand(key, async () => { sends++; return committed(); }, { signal: controller.signal });
  assert.equal(result.status, "rejected");
  assert.equal(result.error.code, "cancelled");
  const queried = await inspectSource({ projectId: source.projectId, getSource: async () => { sends++; return { ok: true, value: source }; } }, source.sourceId, { signal: controller.signal });
  assert.equal(queried.ok, false);
  assert.equal(queried.error.code, "cancelled");
  assert.equal(sends, 0);
});

test("post-dispatch cancellation and lost response retain the original registration key", async () => {
  const controller = new AbortController();
  let sends = 0;
  const cancelled = await callClientCommand(key, async () => { sends++; controller.abort(); return committed(); }, { signal: controller.signal });
  assert.deepEqual(cancelled, { status: "unknown", key, cause: "cancelled" });
  assert.equal(sends, 1);
  const lost = await callClientCommand(key, async () => { throw new Error("response lost after possible commit"); });
  assert.deepEqual(lost, { status: "unknown", key, cause: "transport" });
});

test("receipt absence, expiry and unavailability retain the original unresolved identity", () => {
  for (const lookup of [{ status: "not-found", key }, { status: "expired", key }, { status: "unavailable", key, reason: "offline" }]) {
    assert.deepEqual(valid(parseClientReceiptLookup(key, lookup)), lookup);
  }
});

test("canonical same-value confirmation decodes only its own new receipt, never an old unknown", () => {
  const project = { ...original.project, sourceIds: [original.source.sourceId, source.sourceId] };
  assert.deepEqual(valid(C.validateSourceRegistrations(project, [original.source, source], [source])), []);
  const confirmationKey = { ...key, clientMutationId: "explicit-confirmation" };
  assert.deepEqual(valid(parseClientCommandResult(confirmationKey, committed(source, confirmationKey))).receipt.value, source);
  invalid(parseClientReceiptLookup(key, { status: "found", receipt: receipt(source, confirmationKey) }));
});

test("canonical tuple conflict and same-key changed input remain exact rejected errors", async () => {
  const project = { ...original.project, sourceIds: [original.source.sourceId, source.sourceId] };
  const conflict = C.validateSourceRegistrations(project, [original.source, source], [{ ...source, sourceId: "competing-id" }]);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, "version-conflict");
  const errors = [
    { kind: "domain", error: conflict.error },
    { kind: "domain", error: { code: "idempotency-conflict", message: "Original key belongs to another payload", retryable: false } },
  ];
  for (const error of errors) assert.deepEqual(await callClientCommand(key, async () => ({ status: "rejected", error })), { status: "rejected", error });
});
