import type {ElementContext, InspectionStructure} from '@dancingai/inspection-contracts/context';

/** One original selected element and its host-owned observation/clipboard lifetime. */
export interface BrowserHtmlInspectionDetailsOptions {
  container: HTMLElement;
  context: ElementContext;
  /** Read the selected subtree at this depth through the existing provider. */
  readStructure(depth: number): Promise<InspectionStructure>;
  /** Original selection, provider scope and Document are still admitted. */
  isCurrent(): boolean;
  copyText(text: string): Promise<void>;
}

export interface BrowserHtmlInspectionDetails {
  /** Terminal and idempotent; rejects late reads/copy feedback and releases owned UI. */
  dispose(): void;
}
