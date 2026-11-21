/** @aiPurpose Borrow one canonical design reader with explicit Document and revision admission. */
import type {DesignDocumentContext, DesignReader} from '@dancingai/inspection-contracts/design-context';

/** @aiPurpose Bind authored intent to the inspected Document. @aiUsage Create a native reader from validated or unknown publication; replace/remount on publication/context changes. Page owns no loader, store, or design authority. */
export interface PageDesignContextOptions {
  /** Publication location for relative resources; public mounts capture document.baseURI when omitted. */
  readonly resourceBaseUrl?: string;
  readonly reader: DesignReader;
  readonly context: DesignDocumentContext;
}
