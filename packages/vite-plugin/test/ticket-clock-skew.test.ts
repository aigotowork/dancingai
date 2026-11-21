/** @aiPurpose Preserve strict ticket expiry while tolerating bounded cross-host issuance clocks at the Node boundary. */
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { isConnectionTicketCurrent } from "@dancingai/inspection-contracts/protocol";
import { createServerTicketIssuer } from "../src/trusted-host/server-ticket-issuer.js";

const binding = {role: "runtime", profile: "durable-v1", projectId: "project", reviewSessionId: "review", origin: "http://127.0.0.1:15298"} as const;
afterEach(() => vi.unstubAllGlobals());
function fixture(offset: number, maxClockSkewMs = 1000) {
  let issuedAt = 0;
  const fetch = vi.fn(async (_url: string, options: RequestInit) => {
    const request = JSON.parse(String(options.body));
    issuedAt = Date.now() + offset;
    return new Response(JSON.stringify({type: "response", id: request.id, ok: true, result: {binding, ticket: randomUUID(), issuedAt, expiresAt: issuedAt + 30_000}}), {headers: {"Content-Type": "application/json"}});
  });
  vi.stubGlobal("fetch", fetch);
  const issue = createServerTicketIssuer({serverOrigin: "https://central.example", credential: "private-node-credential", maxClockSkewMs});
  return {fetch, issue, issuedAt: () => issuedAt};
}
it.each([-500, 100])("accepts bounded %ims issuance skew without rewriting or extending the ticket", async offset => {
  const f = fixture(offset);
  const ticket = await f.issue({binding, signal: new AbortController().signal});
  expect(ticket.issuedAt).toBe(f.issuedAt());
  expect(ticket.expiresAt).toBe(ticket.issuedAt + 30_000);
  expect(isConnectionTicketCurrent(ticket, Date.now())).toBe(true);
  expect(isConnectionTicketCurrent(ticket, ticket.expiresAt)).toBe(false);
  expect(f.fetch).toHaveBeenCalledTimes(1);
});
it.each([-2000, 2000, -31000])("rejects outside-skew or expired issuance %ims without replay", async offset => {
  const f = fixture(offset);
  await expect(f.issue({binding, signal: new AbortController().signal})).rejects.toThrow("unavailable");
  expect(f.fetch).toHaveBeenCalledTimes(1);
});
it("aborts during the future-issuance wait with no late delivery", async () => {
  const f = fixture(500);
  const controller = new AbortController();
  const result = f.issue({binding, signal: controller.signal});
  const expectation = expect(result).rejects.toThrow("unavailable");
  const timer = setTimeout(() => controller.abort(), 20);
  try {await expectation;} finally {clearTimeout(timer);}
  expect(f.fetch).toHaveBeenCalledTimes(1);
});
it.each([-100, 100])("keeps existing zero-skew callers strict for %ims", async offset => {
  const f = fixture(offset, 0);
  await expect(f.issue({binding, signal: new AbortController().signal})).rejects.toThrow("unavailable");
});
