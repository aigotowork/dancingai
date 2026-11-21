import {checkGetRecentOperationTracesParamsConstraints} from "../operation/history.js";
import {checkOperationTerminalConstraints, checkOperationTraceConstraints, checkOperationPolicyDecisionConstraints} from "../operation/trace.js";
import {checkInvokeComponentOperationParamsConstraints} from "../operation/invocation.js";
import {checkOperationDiscoveryFailureConstraints, checkGetComponentOperationsParamsConstraints} from "../operation/discovery.js";
/** Native wire value schemas; public declarations infer their values from these definitions. */
import {z} from "zod";
import {ComponentOperationSchema} from "./shared.js";
import {SerializedValueSchema} from "./serialized-value.js";

export const GetComponentOperationsParamsSchema = z.object({"componentId": z.string()}).strict().refine((value: unknown): boolean => checkGetComponentOperationsParamsConstraints(value));

export const OperationDiscoverySuccessStatusSchema = z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]);

export const OperationProviderFailureSchema = z.object({"providerId": z.string(), "code": z.union([z.literal("provider-failed"), z.literal("invalid-result"), z.literal("aborted")]), "message": z.string()}).strict();

export const ComponentOperationsSuccessResultSchema = z.object({"status": OperationDiscoverySuccessStatusSchema, "componentId": z.string(), "revision": z.string(), "operations": z.array(ComponentOperationSchema), "cacheStatus": z.union([z.literal("hit"), z.literal("miss")]), "providerErrors": z.array(OperationProviderFailureSchema), "truncated": z.boolean()}).strict();

export const ComponentOperationsNotFoundResultSchema = z.object({"status": z.literal("not-found"), "componentId": z.string()}).strict();

export const ComponentOperationsUnavailableResultSchema = z.object({"status": z.literal("unavailable"), "componentId": z.string(), "reason": z.literal("provider-not-registered")}).strict();

export const OperationDiscoveryFailureCodeSchema = z.union([z.literal("invalid-component-id"), z.literal("discovery-failed"), z.literal("collection-invalidated")]);

export const OperationDiscoveryFailureSchema = z.object({"code": OperationDiscoveryFailureCodeSchema, "message": z.string()}).strict().refine((value: unknown): boolean => checkOperationDiscoveryFailureConstraints(value));

export const ComponentOperationsErrorResultSchema = z.object({"status": z.literal("error"), "componentId": z.string(), "error": OperationDiscoveryFailureSchema, "providerErrors": z.array(OperationProviderFailureSchema)}).strict();

export const GetComponentOperationsResultSchema = z.union([ComponentOperationsSuccessResultSchema, ComponentOperationsNotFoundResultSchema, ComponentOperationsUnavailableResultSchema, ComponentOperationsErrorResultSchema]);

export const InvokeComponentOperationParamsSchema = z.object({"componentId": z.string(), "operationId": z.string(), "discoveryRevision": z.string(), "args": z.array(SerializedValueSchema), "confirmed": z.boolean(), "initiator": z.union([z.literal("human"), z.literal("ai"), z.literal("replay")]).exactOptional()}).strict().refine((value: unknown): boolean => checkInvokeComponentOperationParamsConstraints(value));

export const OperationPolicyOutcomeSchema = z.union([z.literal("allowed"), z.literal("denied")]);

export const OperationPolicySafetySchema = z.union([z.literal("read"), z.literal("local-state"), z.literal("network-read"), z.literal("mutation"), z.literal("dangerous"), z.literal("unclassified")]);

export const OperationPolicyReasonSchema = z.union([z.literal("aborted"), z.literal("discovery-failed"), z.literal("allowed-by-default"), z.literal("confirmed"), z.literal("confirmation-required"), z.literal("dangerous-denied"), z.literal("unclassified-denied"), z.literal("invalid-request"), z.literal("component-not-found"), z.literal("operations-unavailable"), z.literal("operation-not-found"), z.literal("stale-discovery"), z.literal("invalid-arguments")]);

export const OperationPolicyDecisionSchema = z.object({"outcome": OperationPolicyOutcomeSchema, "safety": OperationPolicySafetySchema, "reason": OperationPolicyReasonSchema, "confirmed": z.boolean()}).strict().refine((value: unknown): boolean => checkOperationPolicyDecisionConstraints(value));

export const OperationInitiatorSchema = z.union([z.literal("human"), z.literal("ai"), z.literal("replay")]);

export const OperationRejectionCategorySchema = z.union([z.literal("unavailable"), z.literal("aborted"), z.literal("policy"), z.literal("stale"), z.literal("unsupported"), z.literal("invalid")]);

export const OperationRejectionCodeSchema = z.union([z.literal("aborted"), z.literal("discovery-failed"), z.literal("confirmation-required"), z.literal("dangerous-denied"), z.literal("unclassified-denied"), z.literal("invalid-request"), z.literal("component-not-found"), z.literal("operations-unavailable"), z.literal("operation-not-found"), z.literal("stale-discovery"), z.literal("invalid-arguments"), z.literal("provider-unsupported")]);

export const OperationExecutionErrorCodeSchema = z.union([z.literal("provider-failed"), z.literal("invalid-provider-result"), z.literal("settle-failed"), z.literal("internal-error")]);

export const OperationTerminalSchema = z.union([z.object({"status": z.literal("succeeded"), "value": SerializedValueSchema}).strict(), z.object({"status": z.literal("rejected"), "category": OperationRejectionCategorySchema, "code": OperationRejectionCodeSchema, "message": z.string()}).strict(), z.object({"status": z.literal("error"), "code": OperationExecutionErrorCodeSchema, "message": z.string()}).strict()]).refine((value: unknown): boolean => checkOperationTerminalConstraints(value));

export const OperationEvidenceStateSchema = z.union([z.object({"status": z.literal("captured")}).strict(), z.object({"status": z.literal("missing"), "reason": z.union([z.literal("component-not-found"), z.literal("collector-not-registered")])}).strict(), z.object({"status": z.literal("failed"), "message": z.string()}).strict()]);

export const OperationEvidenceReferenceSchema = z.object({"kind": z.literal("visual-snapshot"), "id": z.string(), "capturedAt": z.number()}).strict();

export const OperationVisualEvidenceSchema = z.object({"status": z.union([z.literal("captured"), z.literal("missing"), z.literal("failed")]), "references": z.array(OperationEvidenceReferenceSchema)}).strict();

export const OperationProviderFailureCodeSchema = z.union([z.literal("provider-failed"), z.literal("invalid-result"), z.literal("aborted")]);

export const OperationEvidenceFailureSchema = z.object({"providerId": z.string(), "phase": z.union([z.literal("before"), z.literal("after")]), "code": OperationProviderFailureCodeSchema, "message": z.string()}).strict();

export const OperationEvidenceSchema = z.object({"state": OperationEvidenceStateSchema, "visual": OperationVisualEvidenceSchema, "errors": z.array(OperationEvidenceFailureSchema), "capturedAt": z.number()}).strict();

export const OperationTraceSchema = z.object({"traceId": z.string(), "componentId": z.string().optional(), "operationId": z.string().optional(), "operationName": z.string().optional(), "providerId": z.string().optional(), "discoveryRevision": z.string().optional(), "initiator": OperationInitiatorSchema, "args": z.array(SerializedValueSchema), "policy": OperationPolicyDecisionSchema, "terminal": OperationTerminalSchema, "before": OperationEvidenceSchema.optional(), "after": OperationEvidenceSchema.optional(), "startedAt": z.number(), "completedAt": z.number(), "durationMs": z.number()}).strict().refine((value: unknown): boolean => checkOperationTraceConstraints(value));

export const InvokeComponentOperationResultSchema = z.union([z.object({"invocationId": z.string(), "traceId": z.string(), "policy": OperationPolicyDecisionSchema, "trace": OperationTraceSchema, "status": z.literal("succeeded"), "value": SerializedValueSchema}).strict(), z.object({"invocationId": z.string(), "traceId": z.string(), "policy": OperationPolicyDecisionSchema, "trace": OperationTraceSchema, "status": z.literal("rejected"), "rejection": z.object({"category": OperationRejectionCategorySchema, "code": OperationRejectionCodeSchema, "message": z.string()}).strict()}).strict(), z.object({"invocationId": z.string(), "traceId": z.string(), "policy": OperationPolicyDecisionSchema, "trace": OperationTraceSchema, "status": z.literal("error"), "error": z.object({"code": OperationExecutionErrorCodeSchema, "message": z.string()}).strict()}).strict()]);

export const GetRecentOperationTracesParamsSchema = z.object({"componentId": z.string().exactOptional(), "limit": z.number().exactOptional()}).strict().refine((value: unknown): boolean => checkGetRecentOperationTracesParamsConstraints(value));

export const RecentOperationTracesStatusSchema = z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]);

export const GetRecentOperationTracesResultSchema = z.object({"status": RecentOperationTracesStatusSchema, "componentId": z.string().optional(), "limit": z.number(), "traces": z.array(OperationTraceSchema), "truncated": z.boolean()}).strict();
