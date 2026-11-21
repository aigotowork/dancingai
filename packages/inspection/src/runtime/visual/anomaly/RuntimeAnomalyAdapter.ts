import type {
  EvidenceVisualAnomaly,
  VisualAnomalyDetectionResult,
  VisualAnomalyOptions,
} from "../contracts.js";
import { VISUAL_LIMITS } from "../contracts.js";
import {
  EvidenceVisualAnomalyDetector,
  type VisualAnomalyDetector,
} from "./VisualAnomalyDetector.js";

const MAX_LIMITATIONS = 16;

/**
 * @aiPurpose Adapt request-time anomaly detection over copied visual evidence.
 * @aiUsage Pass copied context to detect; dispose makes later requests unavailable.
 */
export class RuntimeAnomalyAdapter {
  readonly #detector: VisualAnomalyDetector;
  #disposed = false;

  constructor(detector: VisualAnomalyDetector = new EvidenceVisualAnomalyDetector()) {
    this.#detector = detector;
  }

  detect(
    context: Parameters<VisualAnomalyDetector["detectEvidence"]>[0],
    options: VisualAnomalyOptions = {},
  ): RuntimeVisualAnomalyResult {
    if (this.#disposed) {
      return {
        status: "unavailable",
        anomalies: [],
        limitations: ["anomaly-adapter-disposed"],
        truncated: false,
      };
    }
    try {
      const result = this.#detector.detectEvidence(context, options);
      return normalizeVisualAnomalyResult(result, options.maxAnomalies);
    } catch {
      return {
        status: "unavailable",
        anomalies: [],
        limitations: ["anomaly-detector-failed"],
        truncated: false,
      };
    }
  }

  dispose(): void {
    this.#disposed = true;
  }
}

/**
 * @aiPurpose Describe bounded detector evidence with explicit availability and truncation.
 * @aiUsage Check status and limitations before consuming anomalies.
 */
export interface RuntimeVisualAnomalyResult {
  readonly status: "unavailable" | "empty" | "found" | "truncated";
  readonly anomalies: readonly EvidenceVisualAnomaly[];
  readonly limitations: readonly string[];
  readonly truncated: boolean;
}

/**
 * @aiPurpose Construct a request-time visual anomaly adapter.
 * @aiUsage Optionally supply a detector and dispose the adapter with its owning lifecycle.
 */
export function createRuntimeAnomalyAdapter(
  detector?: VisualAnomalyDetector,
): RuntimeAnomalyAdapter {
  return new RuntimeAnomalyAdapter(detector);
}

/**
 * @aiPurpose Bound copied detector findings and classify empty, found or truncated evidence.
 * @aiUsage Pass valid detector output and an optional lower anomaly limit.
 */
export function normalizeVisualAnomalyResult(
  value: VisualAnomalyDetectionResult,
  requestedMaximum?: number,
): RuntimeVisualAnomalyResult {
  const maximum = normalizeVisualMaximum(requestedMaximum);
  const anomalies = [...value.anomalies].slice(0, maximum);
  const limitations = uniqueStrings(value.limitations);
  const truncated =
    value.anomalies.length > anomalies.length ||
    limitations.some((item) => item.startsWith("anomalies-truncated:"));
  if (truncated && limitations.length === 0) limitations.push("anomaly-findings-truncated");
  return {
    status: truncated ? "truncated" : anomalies.length === 0 ? "empty" : "found",
    anomalies,
    limitations,
    truncated,
  };
}

function normalizeVisualMaximum(value: number | undefined): number {
  if (value === undefined) return VISUAL_LIMITS.maxAnomalies;
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(VISUAL_LIMITS.maxAnomalies, Math.floor(value)));
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)].slice(0, MAX_LIMITATIONS);
}
