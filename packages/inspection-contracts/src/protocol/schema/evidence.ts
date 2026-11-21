import {checkEvidenceTargetConstraints, checkEvidenceRectConstraints, checkEvidenceLimitationConstraints} from "../evidence.js";
/** Native wire value schemas; public declarations infer their values from these definitions. */
import {z} from "zod";
import {ScreenshotSamplingSchema} from "./shared.js";

export const EvidenceLimitationSchema = z.object({"code": z.string(), "message": z.string()}).strict().refine((value: unknown): boolean => checkEvidenceLimitationConstraints(value));

export const EvidenceRectSchema = z.object({"x": z.number(), "y": z.number(), "width": z.number(), "height": z.number()}).strict().refine((value: unknown): boolean => checkEvidenceRectConstraints(value));

export const IssueEvidenceScopeSchema = z.object({"route": z.string().optional(), "url": z.string().optional(), "projectId": z.string(), "sessionId": z.string()}).strict();

export const EvidenceReferenceKindSchema = z.union([z.literal("visual-snapshot"), z.literal("visual-anomaly"), z.literal("state-snapshot"), z.literal("screenshot"), z.literal("operation-trace"), z.literal("network-record"), z.literal("error-record"), z.literal("interaction-record"), z.literal("visual-diff")]);

export const CapturedEvidenceReferenceSchema = z.object({"sampling": ScreenshotSamplingSchema.optional(), "role": z.union([z.literal("component"), z.literal("page"), z.literal("parent")]).optional(), "sourceComponentId": z.string().optional(), "kind": EvidenceReferenceKindSchema, "id": z.string(), "capturedAt": z.number(), "componentId": z.string().optional(), "projectId": z.string(), "sessionId": z.string()}).strict();

export const EvidenceAvailabilitySchema = z.union([z.object({"status": z.literal("captured"), "capturedAt": z.number(), "references": z.array(CapturedEvidenceReferenceSchema), "partial": z.boolean(), "truncated": z.boolean(), "limitations": z.array(EvidenceLimitationSchema)}).strict(), z.object({"status": z.literal("unavailable"), "reason": z.string()}).strict(), z.object({"status": z.literal("error"), "code": z.string(), "message": z.string()}).strict(), z.object({"status": z.literal("not-requested")}).strict()]);

export const EvidenceScopeSchema = z.object({"projectId": z.string(), "sessionId": z.string()}).strict();

export const EvidenceTargetSchema = z.union([z.object({"type": z.literal("component"), "componentId": z.string()}).strict(), z.object({"type": z.literal("region"), "rect": EvidenceRectSchema, "componentId": z.string().optional()}).strict()]).refine((value: unknown): boolean => checkEvidenceTargetConstraints(value));
