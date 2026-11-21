/** A caller-owned, synchronous audit function. The adapter never stores its Document. */
export type BrowserAuditRunner = (
  document: Document,
  options: { readonly maxFindings: number },
) => unknown;

export interface BrowserAuditRequest {
  readonly document?: Document;
  readonly maxFindings?: number;
}

export type BrowserAuditInvocation<T = unknown> =
  | { readonly status: "completed"; readonly value: T }
  | { readonly status: "unavailable"; readonly reason: string };

/**
 * Explicit request bridge for a pure DOM audit producer. It has no install hook,
 * timer, observer, cache, Issue sink, or background scan.
 */
export class BrowserRequestAuditAdapter {
  readonly #runner: BrowserAuditRunner | undefined;
  #disposed = false;

  constructor(runner?: BrowserAuditRunner) {
    this.#runner = runner;
  }

  run(request: BrowserAuditRequest = {}): BrowserAuditInvocation {
    if (this.#disposed) return { status: "unavailable", reason: "audit-adapter-disposed" };
    if (request.document === undefined) {
      return { status: "unavailable", reason: "document-unavailable" };
    }
    if (this.#runner === undefined) {
      return { status: "unavailable", reason: "audit-runner-unavailable" };
    }
    const maxFindings = normalizeMaximum(request.maxFindings);
    try {
      return {
        status: "completed",
        value: this.#runner(request.document, { maxFindings }),
      };
    } catch {
      return { status: "unavailable", reason: "audit-runner-failed" };
    }
  }

  invoke(request: BrowserAuditRequest = {}): BrowserAuditInvocation {
    return this.run(request);
  }

  dispose(): void {
    this.#disposed = true;
  }
}

export const BrowserAuditAdapter = BrowserRequestAuditAdapter;

export function createBrowserAuditAdapter(runner?: BrowserAuditRunner): BrowserRequestAuditAdapter {
  return new BrowserRequestAuditAdapter(runner);
}

function normalizeMaximum(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 32;
  return Math.max(1, Math.min(64, Math.floor(value)));
}
