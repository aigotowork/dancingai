import assert from "node:assert/strict";
import test from "node:test";
import { claimDelivery, isDeliveryDue, settleDelivery } from "@dancingai/api/events";

const policy = { deliveryLeaseMs: 30, maxAttempts: 3, retryBaseMs: 10, retryMaxMs: 15 };
const pending = () => ({
  id: "delivery-1",
  eventId: "event-1",
  status: "pending",
  attempts: 0,
  nextAttemptAt: 100,
});

test("due selection preserves terminal and missing-expiry semantics", () => {
  assert.equal(isDeliveryDue(pending(), 99), false);
  assert.equal(isDeliveryDue(pending(), 100), true);
  for (const status of ["delivered", "failed", "sending"])
    assert.equal(isDeliveryDue({ ...pending(), status }, 1000), false);
  assert.equal(isDeliveryDue({ ...pending(), status: "sending", leaseUntil: 100 }, 100), true);
});

test("unknown delivery retries the same identity, caps delay, then exhausts its budget", () => {
  const first = Object.freeze(pending());
  const claim1 = claimDelivery(first, 100, "attempt-1", policy);
  assert.equal(first.attempts, 0);
  assert.equal(claim1.attempts, 1);
  const retry = settleDelivery(claim1, "attempt-1", 101, false, policy);
  assert.deepEqual(retry, { ...first, attempts: 1, nextAttemptAt: 111 });
  assert.equal(claimDelivery(retry, 110, "early", policy), undefined);
  const claim2 = claimDelivery(retry, 111, "attempt-2", policy);
  const retry2 = settleDelivery(claim2, "attempt-2", 112, false, policy);
  assert.equal(retry2.nextAttemptAt, 127);
  const claim3 = claimDelivery(retry2, 127, "attempt-3", policy);
  const exhausted = settleDelivery(claim3, "attempt-3", 128, false, policy);
  assert.equal(exhausted.status, "failed");
  assert.equal(exhausted.id, first.id);
  assert.equal(exhausted.eventId, first.eventId);
  assert.equal(claimDelivery(exhausted, 1000, "extra", policy), undefined);
  assert.equal(claimDelivery({ ...first, attempts: 3 }, 1000, "extra", policy), undefined);
});

test("reclaimed attempt fences a late success or failure without losing domain metadata", () => {
  const row = { ...pending(), sourceId: 9223372036854775807n, raw: '{"id":9223372036854775807}' };
  const oldClaim = claimDelivery(row, 100, "old", policy);
  assert.equal(claimDelivery(oldClaim, 129, "too-early", policy), undefined);
  const newClaim = claimDelivery(oldClaim, 130, "new", policy);
  for (const succeeded of [true, false])
    assert.equal(settleDelivery(newClaim, "old", 131, succeeded, policy), undefined);
  const delivered = settleDelivery(newClaim, "new", 132, true, policy);
  assert.equal(delivered.status, "delivered");
  assert.equal(delivered.deliveredAt, 132);
  assert.equal(delivered.sourceId, row.sourceId);
  assert.equal(delivered.raw, row.raw);
  assert.equal("leaseToken" in delivered, false);
  assert.equal("leaseUntil" in delivered, false);
  assert.equal(settleDelivery(delivered, "new", 133, true, policy), undefined);
});

test("expiry alone permits settlement, while deletion never recreates a record", () => {
  const claimed = claimDelivery(pending(), 100, "attempt", policy);
  assert.equal(settleDelivery(claimed, "attempt", 200, true, policy).status, "delivered");
  assert.equal(settleDelivery(undefined, "attempt", 200, true, policy), undefined);
});
