import type {
  DesignDocumentContext, DesignIssue, DesignPublication, DesignReadResult, DesignValidation,
} from '@dancingai/inspection-contracts/design-context';
import type { DesignPublicationSource } from './loading.js';

export type { DesignPublicationSource } from './loading.js';

export interface DesignBrowserOptions {
  document?: Document;
  source?: DesignPublicationSource;
  /** Explicit context overrides metadata on contextRoot (default: documentElement). */
  context?: DesignDocumentContext;
  contextRoot?: Element;
  fetch?: typeof fetch;
  timeoutMs?: number;
}
export interface DesignBrowserFailure {
  code: 'missing-source' | 'invalid-json' | 'load-failed' | 'invalid-publication' | 'timeout';
  message: string;
  issues?: DesignIssue[];
}
export interface DesignBrowserState {
  readonly status: 'idle' | 'loading' | 'ready' | 'error' | 'disposed';
  readonly loadId: number;
  readonly picking: boolean;
  readonly publication: DesignPublication | null;
  /** Location admitted with this publication; relative resources use the canonical resolver. */
  readonly resourceBaseUrl: string | null;
  readonly validation: DesignValidation<DesignPublication> | null;
  readonly context: DesignDocumentContext | null;
  readonly reading: DesignReadResult | null;
  readonly selection: Element | null;
  /** Authored catalog selection is independent of the current DOM association. */
  readonly catalogSubjectIds: readonly string[];
  readonly catalogReading: DesignReadResult | null;
  readonly failure: DesignBrowserFailure | null;
  /** Publication admission can be ready while page/element association has no context. */
  readonly associationFailure: { code: 'missing-context'; message: string } | null;
}
export interface DesignBrowserController {
  readonly document: Document;
  /** Settles for the latest update. Older pending loads settle when replaced/disposed. */
  readonly ready: Promise<DesignBrowserState>;
  getState(): DesignBrowserState;
  subscribe(listener: (state: DesignBrowserState) => void): () => void;
  /** Partial host options; passing source replaces the entire source. Document cannot change. */
  update(options: Omit<DesignBrowserOptions, 'document'>): Promise<DesignBrowserState>;
  refresh(): Promise<DesignBrowserState>;
  /** Reads only this element's explicit markers; no ancestor inheritance. */
  inspect(element: Element | null): DesignReadResult | null;
  /** Empty selection returns the shell to its current page/element reading. */
  selectSubjects(subjectIds: readonly string[]): DesignReadResult | null;
  setPicking(active: boolean): void;
  dispose(): void;
}
/** Optional provider-authored display facts leave the original native value intact. */
export type DesignEvidenceLane = { status: 'available'; source: string; value: unknown; facts?: readonly { label: string; value: string | number | boolean | null }[] } | { status: 'unavailable'; source: string; reason: string };
export interface DesignEvidenceRequest { document: Document; element: Element | null; context: DesignDocumentContext | null; subjectIds: readonly string[]; signal: AbortSignal }
export interface DesignEvidenceResult { implementation: DesignEvidenceLane; runtime: DesignEvidenceLane }
export type DesignEvidenceProvider = (request: DesignEvidenceRequest) => Promise<DesignEvidenceResult>;
export interface DesignDomObservation {
  capturedAt: string; documentUrl: string; tagName: string; id: string; text: string;
  attributes: Record<string, string>; rect: { x: number; y: number; width: number; height: number };
  computedStyle: { display: string; color: string; fontSize: string; backgroundColor: string };
  viewport: { width: number; height: number; dpr: number };
  value?: string; checked?: boolean; disabled?: boolean;
}
export interface DesignBrowserViewState {
  source: 'design' | 'implementation' | 'observation'; subjectIds: readonly string[];
  catalogReading: DesignReadResult | null;
  observation: DesignDomObservation | null;
  evidence: { status: 'idle' | 'loading' | 'ready' | 'error'; result: DesignEvidenceResult | null; message: string | null };
}
export interface DesignBrowserShellOptions { container?: Element; evidenceProvider?: DesignEvidenceProvider }
export interface DesignBrowserShell { readonly element: HTMLElement; getViewState(): DesignBrowserViewState; dispose(): void }
export interface DesignDocumentWorkspaceOptions {
  container: Element; frame: HTMLIFrameElement;
  browser?: Omit<DesignBrowserOptions, 'document'>;
  evidenceProvider?: DesignEvidenceProvider;
}
export interface DesignDocumentWorkspaceState { status: 'loading' | 'ready' | 'unavailable' | 'disposed'; controller: DesignBrowserController | null; message: string | null; publication: DesignPublication | null; catalogReading: DesignReadResult | null }
export interface DesignDocumentWorkspace {
  readonly element: HTMLElement; readonly frame: HTMLIFrameElement;
  readonly ready: Promise<DesignDocumentWorkspaceState>;
  getState(): DesignDocumentWorkspaceState; getViewState(): DesignBrowserViewState;
  subscribe(listener: (state: DesignDocumentWorkspaceState) => void): () => void;
  selectSubjects(subjectIds: readonly string[]): DesignReadResult | null;
  refresh(): void; dispose(): void;
}
