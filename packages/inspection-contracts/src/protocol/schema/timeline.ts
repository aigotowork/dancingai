import {checkReadNetworkEvidenceParamsConstraints} from "../timeline/network-evidence-guards.js";
/** Native wire value schemas; public declarations infer their values from these definitions. */
import {z} from "zod";
import {NetworkRecordSchema} from "./shared.js";

export const NetworkEvidenceScopeSchema = z.union([z.object({"type": z.literal("page")}).strict(), z.object({"type": z.literal("component"), "componentId": z.string()}).strict()]);

export const NetworkEvidenceCursorSchema = z.object({"sourceId": z.string(), "scope": NetworkEvidenceScopeSchema, "afterSequence": z.number(), "throughSequence": z.number().optional()}).strict();

export const ReadNetworkEvidenceParamsSchema = z.object({"scope": NetworkEvidenceScopeSchema, "cursor": NetworkEvidenceCursorSchema.optional(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkReadNetworkEvidenceParamsConstraints(value));

export const NetworkEvidenceEventSchema = z.object({"id": z.string(), "sequence": z.number(), "occurredAt": z.number(), "componentId": z.string().optional(), "payload": z.union([z.object({"status": z.literal("available"), "schema": z.union([z.literal("dancingai.network-record.v1"), z.literal("dancingai.network-record.v2")]), "value": NetworkRecordSchema}).strict(), z.object({"status": z.literal("unavailable"), "reason": z.union([z.literal("payload-too-large"), z.literal("payload-invalid")])}).strict()])}).strict();

export const NetworkEvidenceCoverageSchema = z.object({"partial": z.boolean(), "truncated": z.boolean(), "evicted": z.number(), "oldestRetainedSequence": z.number(), "limitations": z.array(z.union([z.literal("fetch-xhr-metadata-only"), z.literal("fetch-xhr-configured-bodies"), z.literal("producer-redacted-and-bounded"), z.literal("unattributed-page-network-excluded"), z.literal("timeline-evicted"), z.literal("page-limit"), z.literal("payload-unavailable")]))}).strict();

export const ReadNetworkEvidenceResultSchema = z.union([z.object({"projectId": z.string(), "sessionId": z.string(), "status": z.literal("unavailable"), "reason": z.union([z.literal("runtime-not-ready"), z.literal("document-unavailable"), z.literal("source-changed"), z.literal("invalid-cursor")])}).strict(), z.object({"projectId": z.string(), "sessionId": z.string(), "status": z.literal("read"), "scope": NetworkEvidenceScopeSchema, "sourceId": z.string(), "afterSequence": z.number(), "throughSequence": z.number(), "limit": z.number(), "events": z.array(NetworkEvidenceEventSchema), "coverage": NetworkEvidenceCoverageSchema, "nextCursor": z.union([z.null(), NetworkEvidenceCursorSchema]), "resumeCursor": NetworkEvidenceCursorSchema}).strict()]);
