import type { z } from 'zod';
import type { designSubjectReadQuerySchema } from './schema.js';
import type { designSubjectSchema, designResourceSchema, designScenarioSchema, designProcessStepSchema, designProcessSchema, designRelationshipSchema, designTargetSchema, designBindingSchema, designManifestSchema, designBindingIndexSchema, designPublicationSchema, designDocumentContextSchema, designReadQuerySchema, designSourceMapReferenceSchema } from './schema.js';

/** Public values derive from the native validated schema; intent is never execution evidence. */
export type DesignSubject = z.infer<typeof designSubjectSchema>;
export type DesignResource = z.infer<typeof designResourceSchema>;
export type DesignScenario = z.infer<typeof designScenarioSchema>;
export type DesignProcessStep = z.infer<typeof designProcessStepSchema>;
export type DesignProcess = z.infer<typeof designProcessSchema>;
export type DesignRelationship = z.infer<typeof designRelationshipSchema>;
export type DesignTarget = z.infer<typeof designTargetSchema>;
export type DesignBinding = z.infer<typeof designBindingSchema>;
export type DesignManifest = z.infer<typeof designManifestSchema>;
export type DesignBindingIndex = z.infer<typeof designBindingIndexSchema>;
export type DesignPublication = z.infer<typeof designPublicationSchema>;
export type DesignDocumentContext = z.infer<typeof designDocumentContextSchema>;
export type DesignReadQuery = z.infer<typeof designReadQuerySchema>;
export type DesignSubjectReadQuery = z.infer<typeof designSubjectReadQuerySchema>;
export type DesignSourceMapReference = z.infer<typeof designSourceMapReferenceSchema>;

export interface DesignIssue { path: string; code: string; message: string }
export type DesignValidation<T> = { status: 'valid'; value: T } | { status: 'invalid'; issues: DesignIssue[] };
export type DesignReadStatus = 'ready' | 'partial' | 'missing' | 'ambiguous' | 'stale' | 'mismatch' | 'invalid' | 'unavailable';
export interface DesignReadResult {
  status: DesignReadStatus; subjects: DesignSubject[]; resources: DesignResource[];
  scenarios: DesignScenario[]; processes: DesignProcess[];
  relationships: DesignRelationship[]; bindings: DesignBinding[]; issues: DesignIssue[];
}
export interface DesignReader {
  readonly validation: DesignValidation<DesignPublication> | { status: 'unavailable' };
  read(query: DesignReadQuery): DesignReadResult;
  /** Publication-only reading. No document or DOM association is claimed. */
  readSubjects(query: DesignSubjectReadQuery): DesignReadResult;
}
export interface DesignMarkerSelection { subjectIds: string[]; bindingIds: string[]; targets: DesignTarget[] }
