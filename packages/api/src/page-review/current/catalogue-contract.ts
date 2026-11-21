/** @aiPurpose Publish original Inspection discovery/read values independently from old Feedback workflow sessions. */
import type {RetainedInspectionCatalog, RetainedInspectionReader, RetainedInspectionSelection, RetainedScreenshotSelection, RetainedReferenceImageSelection} from '../../inspection/server/index.js';
export type RetainedSessionPage = NonNullable<Parameters<RetainedInspectionCatalog['sessions']>[0]>;
export type RetainedIssuePage = Parameters<RetainedInspectionCatalog['issues']>[0];
export type RetainedCatalogueRequest =
  | {action: 'sessions'; input: {instanceId: string; selection: RetainedSessionPage}}
  | {action: 'issues'; input: {instanceId: string; selection: RetainedIssuePage}}
  | {action: 'trace'; input: {instanceId: string; selection: RetainedInspectionSelection}}
  | {action: 'screenshot'; input: {instanceId: string; selection: RetainedScreenshotSelection}}
  | {action: 'reference-image'; input: {instanceId: string; selection: RetainedReferenceImageSelection}};
/** @aiPurpose Report absent host selection explicitly, without inventing a project or reader. */
export type RetainedNotConfigured = {status: 'not-configured'; authorityId: string; projectId: string};
export type RetainedCatalogueResults = {
  sessions: Awaited<ReturnType<RetainedInspectionCatalog['sessions']>> | RetainedNotConfigured;
  issues: Awaited<ReturnType<RetainedInspectionCatalog['issues']>> | RetainedNotConfigured;
  trace: Awaited<ReturnType<RetainedInspectionReader['read']>>;
  screenshot: Awaited<ReturnType<NonNullable<RetainedInspectionReader['readScreenshot']>>> | RetainedNotConfigured;
  'reference-image': Awaited<ReturnType<NonNullable<RetainedInspectionReader['readReferenceImage']>>> | RetainedNotConfigured;
};
export type RetainedCatalogueResult = {[K in keyof RetainedCatalogueResults]: {action: K; value: RetainedCatalogueResults[K]}}[keyof RetainedCatalogueResults];
