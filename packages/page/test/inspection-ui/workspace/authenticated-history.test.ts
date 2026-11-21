import { RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import { describe, expect, it } from "vitest";
import {
  authority,
  deferred,
  HistoryTransport,
  reviewPage,
} from "./fixtures/authenticated-history.js";
import { createAuthenticatedHistoryReader } from "../../../src/inspection-ui/workspace/authenticated-history/index.js";

async function setup() {
  const transport = new HistoryTransport();
  await transport.connect();
  const reader = createAuthenticatedHistoryReader({ transport });
  transport.responses.set(RPC_METHODS.listReviewSessions, () => reviewPage());
  return { transport, reader };
}
describe("independent authenticated Review history lifetime", () => {
  it("borrows a connection without automatic reads and clears disposed state without closing it", async () => {
    const { transport, reader } = await setup();
    expect(transport.requests).toHaveLength(0);
    await reader.commands.refreshReviews();
    expect(reader.getState().history.reviews.pages).toHaveLength(1);
    expect(transport.requests[0]).not.toHaveProperty("sessionId");
    reader.dispose();
    reader.dispose();
    expect(reader.getState().history.reviews.pages).toHaveLength(0);
    expect(transport.listeners.size).toBe(0);
    expect(transport.snapshot.status).toBe("connected");
    await expect(reader.commands.selectHistoryReview(null)).rejects.toThrow("disposed");
  });
  it("a replacement generation clears rows and fences a late reply; explicit read uses new authority", async () => {
    const { transport, reader } = await setup();
    const pending = deferred<ReturnType<typeof reviewPage>>();
    transport.responses.set(RPC_METHODS.listReviewSessions, () => pending.promise);
    const loading = reader.commands.refreshReviews();
    transport.publish({ ...transport.snapshot, authentication: { ...authority, generation: 2 } });
    expect(reader.getState().history.reviews.resource.status).toBe("idle");
    expect(transport.requests).toHaveLength(1);
    pending.resolve(reviewPage());
    await loading;
    expect(reader.getState().history.reviews.pages).toHaveLength(0);
    transport.responses.set(RPC_METHODS.listReviewSessions, () => reviewPage());
    await reader.commands.refreshReviews();
    expect(reader.getState().history.reviews.pages).toHaveLength(1);
    reader.dispose();
  });
  it("disposal prevents late publication and method withdrawal prevents another RPC", async () => {
    const { transport, reader } = await setup();
    const pending = deferred<ReturnType<typeof reviewPage>>();
    transport.responses.set(RPC_METHODS.listReviewSessions, () => pending.promise);
    let updates = 0;
    reader.subscribe(() => updates++);
    const loading = reader.commands.refreshReviews();
    reader.dispose();
    const count = updates;
    pending.resolve(reviewPage());
    await loading;
    expect(updates).toBe(count);
    const replacement = createAuthenticatedHistoryReader({ transport });
    transport.publish({ ...transport.snapshot, authentication: { ...authority, methods: [] } });
    await replacement.commands.refreshReviews();
    expect(replacement.getState().history.reviews.resource).toMatchObject({
      status: "error",
      failure: { code: "METHOD_UNAVAILABLE" },
    });
    expect(transport.requests).toHaveLength(1);
    replacement.dispose();
  });
  it("refuses the implicit local transport profile", () => {
    const transport = new HistoryTransport();
    transport.snapshot = { status: "connected", failure: null };
    expect(() => createAuthenticatedHistoryReader({ transport })).toThrow(
      "explicitly authenticated",
    );
    expect(transport.listeners.size).toBe(0);
  });
});
