/** @aiPurpose Verify an actual domain dispatcher fences a late attempt after lease recovery. */
import { expect, it } from "vitest";
import { createLocalRepositories, type EventPublisher } from "../../../src/inspection/server/index.js";
import { setupFoundation } from "./service-fixtures.js";

it("preserves the recovered delivery when an expired publisher later fails", async () => {
  let now = 1_000_000;
  let firstStarted = () => {};
  let releaseFirst = () => {};
  const started = new Promise<void>((resolve) => {
    firstStarted = resolve;
  });
  const release = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const attempts: { id: string; eventId: string; token: string | undefined }[] = [];
  const publisher: EventPublisher = {
    validateDestination() {},
    async publish(_destination, delivery, event) {
      attempts.push({ id: delivery.id, eventId: event.id, token: delivery.leaseToken });
      if (attempts.length === 1) {
        firstStarted();
        await release;
        throw new Error("late response lost after possible remote acceptance");
      }
    },
  };
  const f = await setupFoundation(
    createLocalRepositories(),
    { now: () => now },
    {
      publisher,
      ioTimeoutMs: 10,
      deliveryLeaseMs: 30,
    },
  );
  let first: Promise<number> | undefined;
  try {
    await f.app.deliveries.configure(f.context, {
      url: "https://hooks.example.test/",
      keyId: "primary",
      enabled: true,
    });
    first = f.app.deliveries.dispatchDue(f.operator);
    await started;
    now += 30;
    expect(await f.app.deliveries.dispatchDue(f.operator)).toBe(1);
    const completed = (await f.app.deliveries.list(f.context)).records;
    expect(completed[0]).toMatchObject({ status: "delivered", attempts: 2 });
    releaseFirst();
    await first;
    expect((await f.app.deliveries.list(f.context)).records).toEqual(completed);
    expect(attempts).toHaveLength(2);
    expect(attempts[1]?.id).toBe(attempts[0]?.id);
    expect(attempts[1]?.eventId).toBe(attempts[0]?.eventId);
    expect(attempts[1]?.token).not.toBe(attempts[0]?.token);
  } finally {
    releaseFirst();
    await first;
    await f.app.dispose();
  }
});
