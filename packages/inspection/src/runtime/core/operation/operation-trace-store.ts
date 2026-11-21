import type {
  NormalizedOperationTraceQuery,
  OperationTerminalTrace,
  OperationTraceResult,
  RecentOperationTraceResult,
} from "./operation-contracts.js";
import { cloneOperationTrace } from "./operation-snapshot.js";

export class OperationTraceStore {
  readonly #limit: number;
  readonly #traces: OperationTerminalTrace[] = [];

  constructor(limit: number) {
    this.#limit = limit;
  }

  append(trace: OperationTerminalTrace): void {
    this.#traces.push(cloneOperationTrace(trace));
    if (this.#traces.length > this.#limit) this.#traces.shift();
  }

  get(traceId: string): OperationTraceResult {
    const trace = this.#traces.find((candidate) => candidate.id === traceId);
    return trace === undefined
      ? { status: "not-found", traceId }
      : { status: "found", trace: cloneOperationTrace(trace) };
  }

  recent(options: NormalizedOperationTraceQuery): RecentOperationTraceResult {
    const matching = this.#traces.filter((trace) =>
      options.componentId === undefined ? true : trace.componentId === options.componentId,
    );
    return {
      traces: matching.slice(-options.limit).reverse().map(cloneOperationTrace),
      truncated: matching.length > options.limit,
    };
  }
}
