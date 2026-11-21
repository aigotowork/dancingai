import {InspectionAnnotationAggregate, type InspectionHandlingRequest, type InspectionHandlingResult, type InspectionReplyRequest, type InspectionReplyResult} from '@dancingai/inspection-contracts/values';
import {runtimeAnnotation, runtimeIssue, type RuntimeAnnotation} from './annotation.js';
import { createId, type TimelineRecord } from "@dancingai/inspection-contracts/values";
import { cloneTimelineRecord } from "../timeline-store.js";
import { cloneIssue, cloneIssueMutationIdentity } from "./issue-clone.js";
import type {
  IssueListFilter,
  IssueListResult,
  IssueMutationIdentity,
  RuntimeIssue,
} from "./issue-contracts.js";
import { DEFAULT_ISSUE_LIMIT, MAX_ISSUE_LIMIT } from "./issue-contracts.js";
import { normalizeIssueListFilter, readIssueLimit } from "./issue-request.js";

export interface IssueMutationStoreOptions {
  readonly limit?: number;
}

export interface StoredIssue {
  readonly sequence: number;
  readonly identity: IssueMutationIdentity;
  readonly fingerprint: string;
  readonly state: "pending" | "committed" | "expired";
  readonly issue?: RuntimeIssue;
  readonly lifecycle?: TimelineRecord;
}

export interface IssueMutationClaimResult {
  readonly claimed: boolean;
  readonly evictedIssueIds: readonly string[];
}

/** Bounded Issue and mutation authority. Persistence remains a Server concern. */
export class IssueMutationStore {
  readonly #limit: number;
  readonly #issues: CanonicalStoredIssue[] = [];
  readonly #delegated = new Set<string>();
  readonly #evictedMutations = new Map<string, StoredIssue>();
  #sequence = 0;
  #disposed = false;

  constructor(options: IssueMutationStoreOptions = {}) {
    this.#limit = readIssueLimit(options.limit, DEFAULT_ISSUE_LIMIT, MAX_ISSUE_LIMIT, "Issue");
  }

  get size(): number {
    return this.#issues.reduce((count, entry) => count + (entry.annotation === undefined ? 0 : 1), 0);
  }

  get disposed(): boolean {
    return this.#disposed;
  }

  claim(identity: IssueMutationIdentity, fingerprint: string): IssueMutationClaimResult {
    if (this.#disposed) return { claimed: false, evictedIssueIds: [] };
    if (
      this.#evictedMutations.has(identity.clientMutationId) ||
      this.#issues.some(
        ({ identity: current }) => current.clientMutationId === identity.clientMutationId,
      )
    ) {
      return { claimed: false, evictedIssueIds: [] };
    }
    const evictedIssueIds: string[] = [];
    while (this.#issues.length >= this.#limit) {
      const evictable = this.#issues.findIndex(({ state }) => state !== "pending");
      if (evictable < 0) return { claimed: false, evictedIssueIds: [] };
      const [evicted] = this.#issues.splice(evictable, 1);
      if (evicted !== undefined) {
        if (evicted.annotation !== undefined) evictedIssueIds.push(evicted.annotation.annotation.address);
        this.#evictedMutations.set(evicted.identity.clientMutationId, {
          sequence: evicted.sequence,
          identity: cloneIssueMutationIdentity(evicted.identity),
          fingerprint: evicted.fingerprint,
          state: "expired",
        });
        if (this.#evictedMutations.size > this.#limit) {
          const oldest = this.#evictedMutations.keys().next().value;
          if (oldest !== undefined) this.#evictedMutations.delete(oldest);
        }
      }
    }
    this.#issues.push({
      sequence: ++this.#sequence,
      identity: cloneIssueMutationIdentity(identity),
      fingerprint,
      state: "pending",
    });
    return { claimed: true, evictedIssueIds };
  }

  commit(clientMutationId: string, issue: RuntimeIssue, lifecycle: TimelineRecord): boolean {
    if (this.#disposed) return false;
    const index = this.#issues.findIndex(
      ({ identity }) => identity.clientMutationId === clientMutationId,
    );
    const current = index < 0 ? undefined : this.#issues[index];
    if (current === undefined || current.state !== "pending") return false;
    this.#issues[index] = {
      ...current,
      state: "committed",
      annotation: runtimeAnnotation(cloneIssue(issue)),
      lifecycle: cloneTimelineRecord(lifecycle),
    };
    return true;
  }

  release(clientMutationId: string): void {
    const index = this.#issues.findIndex(
      ({ identity }) => identity.clientMutationId === clientMutationId,
    );
    if (index >= 0 && this.#issues[index]?.state === "pending") this.#issues.splice(index, 1);
  }

  getMutation(clientMutationId: string): StoredIssue | undefined {
    const stored =
      this.#issues.find(({ identity }) => identity.clientMutationId === clientMutationId) ??
      this.#evictedMutations.get(clientMutationId);
    return stored === undefined ? undefined : projectStoredIssue(stored);
  }

  handleAnnotation(issueId: string, input: InspectionHandlingRequest, at: number): InspectionHandlingResult<RuntimeAnnotation['context']> {
    const index = this.#issues.findIndex(({annotation}) => annotation?.annotation.address === issueId);
    const current = this.#issues[index];
    if (this.#delegated.has(issueId)) return {status: 'conflict', message: 'Handling belongs to the retained authority.'};
    if (this.#disposed || !current?.annotation) return {status: 'not-found'};
    const result = new InspectionAnnotationAggregate(current.annotation).handle(input, at);
    if (result.status === 'updated') this.#issues[index] = {...current, annotation: structuredClone(result.value)};
    return result;
  }

  delegateAnnotation(issueId: string): void { this.#delegated.add(issueId); }
  isDelegated(issueId: string): boolean { return this.#delegated.has(issueId); }
  replyAnnotation(issueId: string, input: InspectionReplyRequest): InspectionReplyResult<RuntimeAnnotation['context']> {
    if (this.#delegated.has(issueId)) return {status: 'conflict', message: 'Replies belong to the retained authority.'};
    const index = this.#issues.findIndex(({annotation}) => annotation?.annotation.address === issueId), current = this.#issues[index];
    if (this.#disposed || !current?.annotation) return {status: 'not-found'};
    const result = new InspectionAnnotationAggregate(current.annotation).reply(input);
    if (result.status === 'created') this.#issues[index] = {...current, annotation: structuredClone(result.value)};
    return result;
  }

  getAnnotation(issueId: string): RuntimeAnnotation | undefined {
    return this.#delegated.has(issueId) ? undefined : this.getCapturedAnnotation(issueId);
  }
  getCapturedAnnotation(issueId: string): RuntimeAnnotation | undefined {
    const entry = this.#issues.find(({annotation}) => annotation?.annotation.address === issueId);
    return entry?.annotation === undefined ? undefined : structuredClone(entry.annotation);
  }

  get(issueId: string): RuntimeIssue | undefined {
    const stored = this.#issues.find(({ annotation }) => annotation?.annotation.address === issueId);
    return stored?.annotation === undefined ? undefined : runtimeIssue(stored.annotation);
  }

  replace(issue: RuntimeIssue): boolean {
    if (this.#disposed) return false;
    const index = this.#issues.findIndex(({ annotation }) => annotation?.annotation.address === issue.id);
    if (index < 0) return false;
    const current = this.#issues[index];
    if (current === undefined) return false;
    if (!current.annotation) return false;
    this.#issues[index] = { ...current, annotation: new InspectionAnnotationAggregate(current.annotation).setResolution(issue.resolution, current.annotation.revision) };
    return true;
  }

  list(filter: IssueListFilter = {}): IssueListResult {
    const normalized = normalizeIssueListFilter(filter);
    const matching = this.#issues.map(projectStoredIssue)
      .filter(
        (entry): entry is StoredIssue & { readonly issue: RuntimeIssue } =>
          entry.issue !== undefined &&
          (normalized.componentId === undefined ||
            entry.issue.component?.id === normalized.componentId) &&
          (normalized.type === undefined || entry.issue.type === normalized.type) &&
          (normalized.resolved === undefined || entry.issue.resolved === normalized.resolved),
      )
      .sort((left, right) =>
        right.issue.timestamp === left.issue.timestamp
          ? right.sequence - left.sequence
          : right.issue.timestamp - left.issue.timestamp,
      );
    return {
      issues: matching.slice(0, normalized.limit).map(({ issue }) => cloneIssue(issue)),
      truncated: matching.length > normalized.limit,
    };
  }

  allocateIssueId(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const id = createId("issue");
      if (!this.#issues.some(({ annotation }) => annotation?.annotation.address === id)) return id;
    }
    throw new Error("Unable to allocate a unique Issue id");
  }

  expireActive(): readonly string[] {
    const removed: string[] = [];
    for (let index = 0; index < this.#issues.length; index += 1) {
      const current = this.#issues[index];
      if (current === undefined || current.state === "expired") continue;
      if (current.annotation !== undefined) removed.push(current.annotation.annotation.address);
      this.#issues[index] = {
        sequence: current.sequence,
        identity: cloneIssueMutationIdentity(current.identity),
        fingerprint: current.fingerprint,
        state: "expired",
      };
    }
    this.#delegated.clear();
    return removed;
  }

  dispose(): void {
    this.#delegated.clear();
    this.#issues.length = 0;
    this.#evictedMutations.clear();
    this.#disposed = true;
  }
}

function cloneStoredIssue(stored: StoredIssue): StoredIssue {
  return {
    sequence: stored.sequence,
    identity: cloneIssueMutationIdentity(stored.identity),
    fingerprint: stored.fingerprint,
    state: stored.state,
    ...(stored.issue === undefined ? {} : { issue: cloneIssue(stored.issue) }),
    ...(stored.lifecycle === undefined ? {} : { lifecycle: cloneTimelineRecord(stored.lifecycle) }),
  };
}

interface CanonicalStoredIssue extends Omit<StoredIssue, 'issue'> { readonly annotation?: RuntimeAnnotation; }
function projectStoredIssue(stored: CanonicalStoredIssue | StoredIssue): StoredIssue {
  if ('annotation' in stored) {
    const {annotation, ...rest} = stored;
    return cloneStoredIssue({...rest, ...(annotation === undefined ? {} : {issue: runtimeIssue(annotation)})});
  }
  return cloneStoredIssue(stored);
}
