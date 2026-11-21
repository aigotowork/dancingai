import {checkCompareVisualSnapshotsParamsConstraints} from "../visual/diff.js";
import {checkCreateVisualSnapshotParamsConstraints} from "../visual/snapshot.js";
import {checkVisualAnomalyTypeConstraints, checkDetectVisualAnomaliesParamsConstraints} from "../visual/anomaly.js";
import {checkGetStyleAttributionParamsConstraints} from "../visual/style-attribution.js";
import {checkGetStyleSourcesParamsConstraints, checkGetComputedStyleParamsConstraints, checkVisualStyleSourceConstraints, checkVisualViewportConstraints, checkCaptureVisualContextParamsConstraints, checkVisualBoxConstraints, checkGetComponentBoxParamsConstraints} from "../visual/component.js";
/** Native wire value schemas; public declarations infer their values from these definitions. */
import {z} from "zod";
import {ComponentSourceLocationSchema} from "./component.js";
import {CapturedEvidenceReferenceSchema, EvidenceLimitationSchema, EvidenceRectSchema, EvidenceTargetSchema} from "./evidence.js";

export const GetComponentBoxParamsSchema = z.object({"componentId": z.string()}).strict().refine((value: unknown): boolean => checkGetComponentBoxParamsConstraints(value));

export const VisualBoxSchema = z.object({"id": z.string(), "label": z.string().optional(), "visible": z.boolean(), "x": z.number(), "y": z.number(), "width": z.number(), "height": z.number()}).strict().refine((value: unknown): boolean => checkVisualBoxConstraints(value));

export const GetComponentBoxResultSchema = z.object({"componentId": z.string(), "box": VisualBoxSchema, "capturedAt": z.number()}).strict();

export const CaptureVisualContextParamsSchema = z.object({"componentId": z.string(), "includeChildren": z.union([z.literal(false), z.literal(true)]).optional(), "includeDom": z.union([z.literal(false), z.literal(true)]).optional(), "includeComputedStyle": z.union([z.literal(false), z.literal(true)]).optional(), "includeStyleSources": z.union([z.literal(false), z.literal(true)]).optional(), "maxBoxes": z.number().optional(), "maxCssProperties": z.number().optional()}).strict().refine((value: unknown): boolean => checkCaptureVisualContextParamsConstraints(value));

export const VisualViewportSchema = z.object({"width": z.number(), "height": z.number(), "deviceScaleFactor": z.number()}).strict().refine((value: unknown): boolean => checkVisualViewportConstraints(value));

export const VisualComputedStyleSchema = z.record(z.string(), z.string());

export const VisualStyleSourceReasonSchema = z.union([z.literal("no-matching-rule"), z.literal("stylesheet-unavailable"), z.literal("computed-style-unavailable")]);

export const VisualStyleSourceSchema = z.union([z.object({"type": z.literal("inline"), "provenance": z.literal("evidenced"), "declarations": VisualComputedStyleSchema}).strict(), z.object({"type": z.union([z.literal("class"), z.literal("stylesheet")]), "provenance": z.literal("evidenced"), "selector": z.string(), "declarations": VisualComputedStyleSchema}).strict(), z.object({"type": z.literal("unknown"), "provenance": z.literal("unresolved"), "reason": VisualStyleSourceReasonSchema, "declarations": VisualComputedStyleSchema.optional()}).strict()]).refine((value: unknown): boolean => checkVisualStyleSourceConstraints(value));

export const CaptureVisualContextResultSchema = z.object({"componentId": z.string(), "snapshotId": z.string(), "viewport": VisualViewportSchema, "componentBox": VisualBoxSchema, "childBoxes": z.array(VisualBoxSchema).optional(), "domBoxes": z.array(VisualBoxSchema).optional(), "computedStyle": VisualComputedStyleSchema.optional(), "styleSources": z.array(VisualStyleSourceSchema).optional(), "capturedAt": z.number()}).strict();

export const GetComputedStyleParamsSchema = z.object({"componentId": z.string(), "properties": z.array(z.string()).optional(), "includeCustomProperties": z.union([z.literal(false), z.literal(true)]).optional(), "maxProperties": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetComputedStyleParamsConstraints(value));

export const GetComputedStyleResultSchema = z.object({"componentId": z.string(), "computedStyle": VisualComputedStyleSchema, "capturedAt": z.number()}).strict();

export const GetStyleSourcesParamsSchema = z.object({"componentId": z.string(), "properties": z.array(z.string()).optional(), "maxSources": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetStyleSourcesParamsConstraints(value));

export const GetStyleSourcesResultSchema = z.object({"componentId": z.string(), "styleSources": z.array(VisualStyleSourceSchema), "capturedAt": z.number()}).strict();

export const GetStyleAttributionParamsSchema = z.object({"componentId": z.string(), "properties": z.array(z.string()).optional(), "maxSources": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetStyleAttributionParamsConstraints(value));

export const StyleAttributionSourceSchema = z.union([z.object({"id": z.string(), "tier": z.literal("runtime-declaration"), "kind": z.union([z.literal("inline"), z.literal("stylesheet")]), "label": z.string(), "componentId": z.string(), "elementId": z.string(), "visualRevision": z.number(), "selector": z.string().optional(), "declarations": VisualComputedStyleSchema}).strict(), z.object({"id": z.string(), "tier": z.literal("generated-hint"), "kind": z.union([z.literal("tailwind-token"), z.literal("css-module-local")]), "label": z.string(), "useSiteId": z.string(), "hintGeneration": z.number(), "hintId": z.string(), "source": ComponentSourceLocationSchema}).strict(), z.object({"id": z.string(), "tier": z.literal("adapter-attribution"), "label": z.string(), "adapterId": z.string(), "adapterVersion": z.string(), "adapterEpoch": z.number(), "componentId": z.string(), "useSiteId": z.string(), "inputHintIds": z.array(z.string()), "declarations": VisualComputedStyleSchema}).strict()]);

export const StylePropertyAttributionSchema = z.object({"property": z.string(), "computedValue": z.string(), "state": z.union([z.literal("single-source"), z.literal("corroborated"), z.literal("conflict")]), "sourceIds": z.array(z.string())}).strict();

export const UnresolvedStyleReasonSchema = z.union([z.literal("no-matching-rule"), z.literal("stylesheet-unavailable"), z.literal("computed-style-unavailable"), z.literal("identity-unproven"), z.literal("adapter-unavailable"), z.literal("source-conflict"), z.literal("source-limit")]);

export const UnresolvedStyleGroupSchema = z.object({"reason": UnresolvedStyleReasonSchema, "properties": z.array(z.object({"property": z.string(), "computedValue": z.string().optional()}).strict())}).strict();

export const GetStyleAttributionResultSchema = z.union([z.object({"status": z.literal("captured"), "componentId": z.string(), "captureId": z.string(), "capturedAt": z.number(), "sources": z.array(StyleAttributionSourceSchema), "properties": z.array(StylePropertyAttributionSchema), "unresolved": z.array(UnresolvedStyleGroupSchema), "partial": z.boolean(), "truncated": z.boolean(), "limitations": z.array(EvidenceLimitationSchema)}).strict(), z.object({"status": z.literal("unavailable"), "componentId": z.string(), "reason": z.union([z.literal("component-unavailable"), z.literal("evidence-stale")])}).strict()]);

export const VisualAnomalyTypeSchema = z.union([z.literal("overflow"), z.literal("clipping"), z.literal("overlap"), z.literal("click-blocked"), z.literal("invisible"), z.literal("zero-size"), z.literal("alignment"), z.literal("spacing"), z.literal("responsive"), z.literal("contrast")]).refine((value: unknown): boolean => checkVisualAnomalyTypeConstraints(value));

export const DetectVisualAnomaliesParamsSchema = z.object({"target": EvidenceTargetSchema, "detectors": z.array(VisualAnomalyTypeSchema).optional(), "maxAnomalies": z.number().optional()}).strict().refine((value: unknown): boolean => checkDetectVisualAnomaliesParamsConstraints(value));

export const VisualAnomalySeveritySchema = z.union([z.literal("error"), z.literal("suggestion"), z.literal("warning")]);

export const VisualMeasurementSchema = z.object({"name": z.string(), "value": z.number(), "unit": z.string().exactOptional()}).strict();

export const VisualAnomalyEvidenceSchema = z.object({"id": z.string(), "type": VisualAnomalyTypeSchema, "severity": VisualAnomalySeveritySchema, "confidence": z.union([z.literal("high"), z.literal("medium"), z.literal("low")]), "message": z.string(), "target": EvidenceTargetSchema, "elementIds": z.array(z.string()), "relatedTargets": z.array(EvidenceTargetSchema), "measurements": z.array(VisualMeasurementSchema), "references": z.array(CapturedEvidenceReferenceSchema), "limitations": z.array(EvidenceLimitationSchema)}).strict();

export const DetectVisualAnomaliesResultSchema = z.object({"status": z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]), "snapshotId": z.string(), "anomalies": z.array(VisualAnomalyEvidenceSchema), "limitations": z.array(EvidenceLimitationSchema), "capturedAt": z.number(), "truncated": z.boolean(), "projectId": z.string(), "sessionId": z.string()}).strict();

export const CreateVisualSnapshotParamsSchema = z.object({"target": EvidenceTargetSchema, "label": z.string().optional(), "includeComputedStyle": z.union([z.literal(false), z.literal(true)]).optional(), "includeRelations": z.union([z.literal(false), z.literal(true)]).optional(), "includeAnomalies": z.union([z.literal(false), z.literal(true)]).optional(), "maxBoxes": z.number().optional(), "maxCssProperties": z.number().optional(), "maxAnomalies": z.number().optional()}).strict().refine((value: unknown): boolean => checkCreateVisualSnapshotParamsConstraints(value));

export const VisualSnapshotDescriptorSchema = z.object({"id": z.string(), "target": EvidenceTargetSchema, "viewport": VisualViewportSchema, "label": z.string().optional(), "contentHash": z.string().optional(), "capturedAt": z.number(), "limitations": z.array(EvidenceLimitationSchema), "projectId": z.string(), "sessionId": z.string()}).strict();

export const CreateVisualSnapshotResultSchema = z.object({"status": z.literal("created"), "snapshot": VisualSnapshotDescriptorSchema}).strict();

export const CompareVisualSnapshotsParamsSchema = z.object({"beforeSnapshotId": z.string(), "afterSnapshotId": z.string(), "maxChanges": z.number().optional()}).strict().refine((value: unknown): boolean => checkCompareVisualSnapshotsParamsConstraints(value));

export const VisualDiffChangeSchema = z.union([z.object({"kind": z.literal("box"), "id": z.string(), "before": EvidenceRectSchema.optional(), "after": EvidenceRectSchema.optional()}).strict(), z.object({"kind": z.literal("style"), "property": z.string(), "before": z.string().optional(), "after": z.string().optional()}).strict(), z.object({"kind": z.literal("anomaly"), "type": VisualAnomalyTypeSchema, "beforeCount": z.number(), "afterCount": z.number()}).strict()]);

export const VisualSnapshotDiffSchema = z.object({"beforeSnapshotId": z.string(), "afterSnapshotId": z.string(), "changed": z.boolean(), "metrics": z.object({"changedBoxCount": z.number(), "changedStyleCount": z.number(), "addedAnomalyCount": z.number(), "removedAnomalyCount": z.number(), "screenshotChanged": z.boolean()}).strict(), "changes": z.array(VisualDiffChangeSchema), "limitations": z.array(EvidenceLimitationSchema), "truncated": z.boolean(), "projectId": z.string(), "sessionId": z.string()}).strict();

export const CompareVisualSnapshotsResultSchema = z.union([z.object({"status": z.literal("compared"), "diff": VisualSnapshotDiffSchema}).strict(), z.object({"status": z.literal("not-found"), "missingSnapshotIds": z.array(z.string()), "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"status": z.literal("incompatible"), "beforeSnapshotId": z.string(), "afterSnapshotId": z.string(), "reason": z.string(), "limitations": z.array(EvidenceLimitationSchema), "projectId": z.string(), "sessionId": z.string()}).strict()]);
