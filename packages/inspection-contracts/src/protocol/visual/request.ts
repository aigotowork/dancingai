import { isCanonicalBoundedString, MAX_IDENTIFIER_LENGTH } from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import {
  type DetectVisualAnomaliesParams,
  isDetectVisualAnomaliesParams,
  normalizeAnomalyParams,
} from "./anomaly.js";
import {
  type CompareVisualSnapshotsParams,
  isCompareVisualSnapshotsParams,
  normalizeCompareParams,
} from "./diff.js";
import { type CreateVisualSnapshotParams, isCreateVisualSnapshotParams } from "./snapshot.js";

export type VisualEvidenceMethod =
  | "detect_visual_anomalies"
  | "create_visual_snapshot"
  | "compare_visual_snapshot";

export type ValidatedVisualEvidenceRequest =
  | { ok: true; method: "detect_visual_anomalies"; params: DetectVisualAnomaliesParams }
  | { ok: true; method: "create_visual_snapshot"; params: CreateVisualSnapshotParams }
  | { ok: true; method: "compare_visual_snapshot"; params: CompareVisualSnapshotsParams };

const VISUAL_EVIDENCE_METHOD_SET: ReadonlySet<string> = new Set([
  RPC_METHODS.detectVisualAnomalies,
  RPC_METHODS.createVisualSnapshot,
  RPC_METHODS.compareVisualSnapshot,
]);

export function isVisualEvidenceMethod(value: unknown): value is VisualEvidenceMethod {
  return typeof value === "string" && VISUAL_EVIDENCE_METHOD_SET.has(value);
}

export function validateVisualEvidenceRequest(
  request: RpcRequest,
): ValidatedVisualEvidenceRequest | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isVisualEvidenceMethod(request.method)) {
      return {
        ok: false,
        error: { code: RPC_ERROR_CODES.methodNotFound, message: "Method is not visual evidence" },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Visual evidence RPC requires a canonical sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    switch (request.method) {
      case RPC_METHODS.detectVisualAnomalies:
        if (!isDetectVisualAnomaliesParams(input)) {
          return invalidParamsResult("Invalid anomaly detection params");
        }
        return { ok: true, method: request.method, params: normalizeAnomalyParams(input) };
      case RPC_METHODS.createVisualSnapshot:
        if (!isCreateVisualSnapshotParams(input)) {
          return invalidParamsResult("Invalid visual snapshot params");
        }
        return { ok: true, method: request.method, params: input };
      case RPC_METHODS.compareVisualSnapshot:
        if (!isCompareVisualSnapshotsParams(input)) {
          return invalidParamsResult("Invalid visual comparison params");
        }
        return { ok: true, method: request.method, params: normalizeCompareParams(input) };
    }
  } catch {
    return invalidParamsResult("Invalid visual evidence RPC request");
  }
}
