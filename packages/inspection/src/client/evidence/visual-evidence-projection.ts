import type {
  AdapterCompatibilityEvidence,
  AdapterHealthEvidence,
  AdapterManifest,
} from "../../adapters/index.js";
import type {
  AdapterHealthRecord,
  CompareVisualSnapshotsParams,
  CompareVisualSnapshotsResult,
  EvidenceLimitation,
  EvidenceScope,
  EvidenceTarget,
  VisualAnomalyEvidence,
  VisualDiffChange,
} from "@dancingai/inspection-contracts/protocol";
import { DEFAULT_VISUAL_DIFF_CHANGE_LIMIT } from "@dancingai/inspection-contracts/protocol";
import type { VisualContextCollector, VisualSnapshotComparison } from "../../runtime/visual/index.js";
import type { SerializedValue } from "@dancingai/inspection-contracts/values";

const MAX_LIMITATIONS = 16;
const MAX_MEASUREMENTS = 16;

export type CapturedVisualContext = Awaited<ReturnType<VisualContextCollector["captureComponent"]>>;

export function mapAnomaly(
  anomaly: NonNullable<CapturedVisualContext["anomalies"]>[number],
  index: number,
  snapshotId: string,
  target: EvidenceTarget,
  scope: EvidenceScope,
  capturedAt: number,
): VisualAnomalyEvidence {
  const confidence = "confidence" in anomaly ? anomaly.confidence : "low";
  const anomalyLimitations =
    "limitations" in anomaly && Array.isArray(anomaly.limitations) ? anomaly.limitations : [];
  return {
    id: `${snapshotId}-anomaly-${index + 1}`,
    type: anomaly.type,
    severity: anomaly.severity,
    confidence,
    message: boundedMessage(anomaly.message),
    target: copyEvidenceTarget(target),
    elementIds: anomaly.elementIds.filter(isCanonicalIdentifier).slice(0, 16),
    relatedTargets: [],
    measurements: numericMeasurements(anomaly.evidence),
    references: [
      {
        kind: "visual-snapshot",
        id: snapshotId,
        ...scope,
        capturedAt,
        ...(target.type === "component"
          ? { componentId: target.componentId }
          : target.componentId === undefined
            ? {}
            : { componentId: target.componentId }),
      },
    ],
    limitations: mapLimitations(anomalyLimitations),
  };
}

/**
 * @aiPurpose Project copied visual changes without misreporting changes the wire format cannot express.
 * @aiUsage Return the correlated comparison outcome; unsupported box metadata or anomaly content stays incompatible.
 */
export function mapComparison(
  comparison: VisualSnapshotComparison,
  params: CompareVisualSnapshotsParams,
  scope: EvidenceScope,
): CompareVisualSnapshotsResult {
  const unsupported: EvidenceLimitation[] = [];
  if (
    comparison.boxChanges.some(
      ({ before, after }) =>
        before !== undefined &&
        after !== undefined &&
        (before.label !== after.label || before.visible !== after.visible),
    )
  ) {
    unsupported.push({
      code: "box-metadata-diff-unavailable",
      message:
        "Box text or visibility changed. This comparison supports box geometry, but cannot describe text or visibility changes.",
    });
  }
  if (comparison.anomalyChanges.some(({ before, after }) => before.length === after.length)) {
    unsupported.push({
      code: "anomaly-content-diff-unavailable",
      message:
        "Anomaly details changed without a count change. This comparison supports anomaly counts, but cannot describe those detail changes.",
    });
  }
  if (unsupported.length > 0) {
    return {
      status: "incompatible",
      ...scope,
      beforeSnapshotId: comparison.beforeSnapshotId,
      afterSnapshotId: comparison.afterSnapshotId,
      reason: "Changes were detected, but this comparison cannot describe them completely",
      limitations: [...unsupported, ...mapLimitations(comparison.limitations)].slice(
        0,
        MAX_LIMITATIONS,
      ),
    };
  }
  const allChanges: VisualDiffChange[] = [
    ...comparison.boxChanges.map((change) => ({
      kind: "box" as const,
      id: change.id,
      ...(change.before === undefined ? {} : { before: copyRect(change.before) }),
      ...(change.after === undefined ? {} : { after: copyRect(change.after) }),
    })),
    ...comparison.styleChanges.map((change) => ({
      kind: "style" as const,
      property: change.property,
      ...(change.before === undefined ? {} : { before: change.before }),
      ...(change.after === undefined ? {} : { after: change.after }),
    })),
    ...comparison.anomalyChanges.map((change) => ({
      kind: "anomaly" as const,
      type: change.type,
      beforeCount: change.before.length,
      afterCount: change.after.length,
    })),
  ];
  const limit = params.maxChanges ?? DEFAULT_VISUAL_DIFF_CHANGE_LIMIT;
  const truncated = allChanges.length > limit;
  const limitations = mapLimitations([
    ...comparison.limitations,
    ...(truncated ? [`visual diff changes were truncated to ${limit}`] : []),
  ]);
  return {
    status: "compared",
    diff: {
      ...scope,
      beforeSnapshotId: comparison.beforeSnapshotId,
      afterSnapshotId: comparison.afterSnapshotId,
      changed: comparison.changed,
      metrics: {
        ...comparison.metrics,
        addedAnomalyCount: comparison.anomalyChanges.reduce(
          (count, change) => count + Math.max(0, change.after.length - change.before.length),
          0,
        ),
        removedAnomalyCount: comparison.anomalyChanges.reduce(
          (count, change) => count + Math.max(0, change.before.length - change.after.length),
          0,
        ),
      },
      changes: allChanges.slice(0, limit),
      limitations,
      truncated,
    },
  };
}

export function mapAdapterHealth(
  health: AdapterHealthEvidence,
  manifest: AdapterManifest | undefined,
  compatibility?: readonly AdapterCompatibilityEvidence[],
): AdapterHealthRecord {
  const lastFailure =
    health.lastStage === undefined ||
    health.lastCode === undefined ||
    health.lastMessage === undefined
      ? undefined
      : {
          stage: health.lastStage,
          code: health.lastCode,
          message: boundedMessage(health.lastMessage),
          ...(health.lastDurationMs === undefined ? {} : { durationMs: health.lastDurationMs }),
          ...(health.lastCheckedAt === undefined ? {} : { occurredAt: health.lastCheckedAt }),
        };
  return {
    adapterId: health.adapterId,
    name: manifest?.name ?? health.adapterId,
    kind: health.kind,
    status: health.status,
    compatibility:
      compatibility?.map((item) => ({ ...item })) ??
      (manifest?.compatibility ?? []).map((item) => ({
        packageName: item.packageName,
        declaredRange: item.versionRange,
        status: "unknown" as const,
      })),
    limitations: mapLimitations(manifest?.limitations ?? []),
    calls: health.calls,
    successes: health.successes,
    failures: health.failures,
    consecutiveFailures: health.consecutiveFailures,
    ...(lastFailure === undefined ? {} : { lastFailure }),
    ...(health.lastDurationMs === undefined ? {} : { lastDurationMs: health.lastDurationMs }),
    ...(health.lastCheckedAt === undefined ? {} : { lastCheckedAt: health.lastCheckedAt }),
  };
}

export function mapLimitations(values: readonly string[]): EvidenceLimitation[] {
  const result: EvidenceLimitation[] = [];
  const codes = new Set<string>();
  for (const [index, value] of values.entries()) {
    const message = boundedMessage(value);
    let code = limitationCode(value, index);
    while (codes.has(code)) code = `${code}-${index + 1}`.slice(0, 128);
    codes.add(code);
    result.push({ code, message });
    if (result.length >= MAX_LIMITATIONS) break;
  }
  return result;
}

export function numericMeasurements(
  value: SerializedValue | undefined,
): Array<{ name: string; value: number }> {
  const measurements: Array<{ name: string; value: number }> = [];
  visit(value, "evidence");
  return measurements;

  function visit(candidate: SerializedValue | undefined, path: string): void {
    if (measurements.length >= MAX_MEASUREMENTS || candidate === undefined) return;
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      measurements.push({ name: path.slice(0, 256), value: candidate });
      return;
    }
    if (Array.isArray(candidate)) {
      candidate.forEach((item, index) => {
        visit(item, `${path}.${index}`);
      });
      return;
    }
    if (typeof candidate === "object" && candidate !== null) {
      for (const [name, item] of Object.entries(candidate)) visit(item, `${path}.${name}`);
    }
  }
}

export function copyEvidenceTarget(target: EvidenceTarget): EvidenceTarget {
  return target.type === "component"
    ? { type: "component", componentId: target.componentId }
    : {
        type: "region",
        rect: { ...target.rect },
        ...(target.componentId === undefined ? {} : { componentId: target.componentId }),
      };
}

export function copyRect(value: { x: number; y: number; width: number; height: number }) {
  return { x: value.x, y: value.y, width: value.width, height: value.height };
}

export function boundedMessage(value: string): string {
  const message = value.trim().replaceAll("\0", "").slice(0, 1_024);
  return message.length > 0 ? message : "Runtime evidence is unavailable";
}

export function isCanonicalIdentifier(value: string): boolean {
  return value.length > 0 && value.length <= 256 && value.trim() === value && !value.includes("\0");
}

function limitationCode(value: string, index: number): string {
  const code = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 128);
  return /^[a-z]/.test(code) ? code : `phase8-limitation-${index + 1}`;
}
