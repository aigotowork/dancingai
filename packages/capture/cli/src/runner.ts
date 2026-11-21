/** @aiPurpose Route the retained broad CLI contract to the shared pure preview or original explicit import delivery. */
import {runSourcePreview} from './preview.js';
import type {SourcePreviewContext, CliCommandReport} from './preview.js';
import {hasImportControl, runImportControl} from './import-control.js';
import type {CaptureReceiptVerifier, CliImportClient, CliImportReport} from './import-control.js';
export type {CliCommandReport, CliPreviewItem, CliApplicationChecks, CliExternalFacts} from './preview.js';

/** Retained historical context; new read-only consumers select SourcePreviewContext on /cli/preview. */
export type SourceCliContext = Omit<SourcePreviewContext, 'client'> & {
  readonly client?: SourcePreviewContext['client'] & Partial<CliImportClient>;
  readonly verifyCaptureReceipt?: CaptureReceiptVerifier;
};
/** Distinguish local zero-write observations from original explicit delivery reports. */
export type SourceCliReport = CliCommandReport | CliImportReport;
/** Preserve the original router while sharing one preview implementation. */
export async function runSourceCli(argv: readonly string[], context: SourceCliContext): Promise<SourceCliReport> {
  return hasImportControl(argv) ? runImportControl(argv, context) : runSourcePreview(argv, context);
}
