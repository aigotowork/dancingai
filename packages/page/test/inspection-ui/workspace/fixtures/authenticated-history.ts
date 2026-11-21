import {type DurableReviewSession, RPC_METHODS} from "@dancingai/inspection-contracts/protocol";
import type {DevtoolsAuthenticatedAuthority, DevtoolsConnectionSnapshot, DevtoolsTransport, DevtoolsTransportRequest} from "@dancingai/api/inspection/transport";
export {deferred} from "./issues.js";

export const authority: DevtoolsAuthenticatedAuthority = {
  generation: 1,
  authenticatedAt: 1,
  expiresAt: 8_000_000_000_000,
  binding: {
    role: "client",
    profile: "durable-v1",
    projectId: "project_one",
    origin: "https://console.test",
  },
  methods: [
    RPC_METHODS.listAuthenticatedSessions,
    RPC_METHODS.listReviewSessions,
    RPC_METHODS.getReviewSession,
    RPC_METHODS.getReviewIssues,
    RPC_METHODS.getReviewTrace,
    RPC_METHODS.getReviewTimeline,
  ],
};
export function review(id = "review_one"): DurableReviewSession {
  return {
    projectId: "project_one",
    reviewSessionId: id,
    label: id,
    createdBy: "operator",
    status: "completed",
    revision: 2,
    createdAt: 1,
    terminalAt: 2,
  };
}
export function reviewPage(items = [review()], cursor?: string, nextCursor?: string) {
  return {
    projectId: "project_one",
    limit: 50,
    snapshotAt: 100,
    limitations: [],
    items,
    ...(cursor ? { cursor } : {}),
    ...(nextCursor ? { nextCursor } : {}),
  };
}
export class HistoryTransport implements DevtoolsTransport {
  snapshot: DevtoolsConnectionSnapshot = {
    status: "disconnected",
    failure: null,
    authentication: null,
  };
  readonly requests: DevtoolsTransportRequest[] = [];
  readonly responses = new Map<string, (request: DevtoolsTransportRequest) => unknown>();
  readonly listeners = new Set<(snapshot: DevtoolsConnectionSnapshot) => void>();
  getConnectionSnapshot() {
    return this.snapshot;
  }
  publish(snapshot: DevtoolsConnectionSnapshot) {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener(snapshot);
  }
  async connect() {
    this.publish({ status: "connected", failure: null, authentication: authority });
  }
  async disconnect() {
    this.publish({ status: "disconnected", failure: null, authentication: null });
  }
  async request(request: DevtoolsTransportRequest): Promise<unknown> {
    this.requests.push(request);
    const respond = this.responses.get(request.method);
    if (!respond) throw new Error(`Unexpected method ${request.method}`);
    return await respond(request);
  }
  subscribeConnection(listener: (snapshot: DevtoolsConnectionSnapshot) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  subscribeEvents() {
    return () => undefined;
  }
}
