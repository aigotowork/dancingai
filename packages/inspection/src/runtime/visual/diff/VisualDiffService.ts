import type { VisualAnomaly, VisualBox } from "@dancingai/inspection-contracts/values";
import type {
  VisualAnomalyChange,
  VisualBoxChange,
  VisualSnapshot,
  VisualSnapshotComparison,
  VisualStyleChange,
} from "../contracts.js";

/** Deterministic before/after comparison over two caller-provided snapshots. */
export interface VisualDiffService {
  compare(before: VisualSnapshot, after: VisualSnapshot): VisualSnapshotComparison;
}

export type VisualDiffServicePort = VisualDiffService;

/** Fixed-viewport, evidence-only visual comparison. */
export class DeterministicVisualDiffService implements VisualDiffService {
  compare(before: VisualSnapshot, after: VisualSnapshot): VisualSnapshotComparison {
    const limitations: string[] = [];
    if (!sameTarget(before, after)) limitations.push("incompatible-targets");
    if (!sameViewport(before, after)) limitations.push("incompatible-viewports");
    if (before.truncated === true || isContextTruncated(before.context)) {
      limitations.push("before-snapshot-truncated");
    }
    if (after.truncated === true || isContextTruncated(after.context)) {
      limitations.push("after-snapshot-truncated");
    }
    if (before.context.componentBox === undefined || after.context.componentBox === undefined) {
      limitations.push("missing-component-box-evidence");
    }
    if (before.context.computedStyle === undefined || after.context.computedStyle === undefined) {
      limitations.push("missing-computed-style-evidence");
    }

    const compatible = !limitations.some((item) => item.startsWith("incompatible-"));
    const boxChanges = compatible ? compareBoxes(before.context, after.context) : [];
    const styleChanges = compatible ? compareStyles(before.context, after.context) : [];
    const anomalyChanges = compatible ? compareAnomalies(before.context, after.context) : [];
    const screenshotChanged =
      before.context.screenshot !== undefined &&
      after.context.screenshot !== undefined &&
      before.context.screenshot !== after.context.screenshot;
    if (before.context.screenshot === undefined || after.context.screenshot === undefined) {
      limitations.push("missing-screenshot-evidence");
    }
    if (screenshotChanged) limitations.push("screenshot-content-changed");
    const uniqueLimitations = [...new Set(limitations)].sort();
    return {
      beforeSnapshotId: before.id,
      afterSnapshotId: after.id,
      compatible,
      changed:
        compatible &&
        (boxChanges.length > 0 ||
          styleChanges.length > 0 ||
          anomalyChanges.some((change) => change.before.length > 0 || change.after.length > 0) ||
          screenshotChanged),
      metrics: {
        changedBoxCount: boxChanges.length,
        changedStyleCount: styleChanges.length,
        addedAnomalyCount: anomalyChanges.reduce((count, change) => count + change.after.length, 0),
        removedAnomalyCount: anomalyChanges.reduce(
          (count, change) => count + change.before.length,
          0,
        ),
        screenshotChanged,
      },
      boxChanges,
      styleChanges,
      anomalyChanges,
      limitations: uniqueLimitations,
    };
  }
}

function compareBoxes(
  before: VisualSnapshot["context"],
  after: VisualSnapshot["context"],
): VisualBoxChange[] {
  const beforeBoxes = indexBoxes(before);
  const afterBoxes = indexBoxes(after);
  const ids = [...new Set([...beforeBoxes.keys(), ...afterBoxes.keys()])].sort();
  const changes: VisualBoxChange[] = [];
  for (const id of ids) {
    const previous = beforeBoxes.get(id);
    const next = afterBoxes.get(id);
    if (!sameBox(previous, next)) {
      changes.push({
        id,
        ...(previous === undefined ? {} : { before: previous }),
        ...(next === undefined ? {} : { after: next }),
      });
    }
  }
  return changes;
}

function compareStyles(
  before: VisualSnapshot["context"],
  after: VisualSnapshot["context"],
): VisualStyleChange[] {
  const previous = before.computedStyle ?? {};
  const next = after.computedStyle ?? {};
  const properties = [...new Set([...Object.keys(previous), ...Object.keys(next)])].sort();
  return properties
    .filter((property) => previous[property] !== next[property])
    .map((property) => ({
      property,
      ...(previous[property] === undefined ? {} : { before: previous[property] }),
      ...(next[property] === undefined ? {} : { after: next[property] }),
    }));
}

function compareAnomalies(
  before: VisualSnapshot["context"],
  after: VisualSnapshot["context"],
): VisualAnomalyChange[] {
  const beforeByType = groupAnomalies(before.anomalies ?? []);
  const afterByType = groupAnomalies(after.anomalies ?? []);
  const types = [...new Set([...beforeByType.keys(), ...afterByType.keys()])].sort();
  return types
    .map((type) => {
      const previous = beforeByType.get(type) ?? [];
      const next = afterByType.get(type) ?? [];
      return { type: type as VisualAnomalyChange["type"], before: previous, after: next };
    })
    .filter((change) => !sameAnomalyList(change.before, change.after));
}

function indexBoxes(context: VisualSnapshot["context"]): Map<string, VisualBox> {
  const boxes = [
    ...(context.componentBox === undefined ? [] : [context.componentBox]),
    ...(context.childBoxes ?? []),
    ...(context.domBoxes ?? []),
  ];
  return new Map(boxes.map((box) => [box.id, box]));
}

function groupAnomalies(
  anomalies: readonly VisualAnomaly[],
): Map<string, readonly VisualAnomaly[]> {
  const grouped = new Map<string, VisualAnomaly[]>();
  for (const anomaly of anomalies) {
    const values = grouped.get(anomaly.type) ?? [];
    values.push({ ...anomaly, elementIds: [...anomaly.elementIds] });
    grouped.set(anomaly.type, values);
  }
  for (const values of grouped.values())
    values.sort((a, b) => anomalyKey(a).localeCompare(anomalyKey(b)));
  return grouped;
}

function anomalyKey(anomaly: VisualAnomaly): string {
  return JSON.stringify({
    type: anomaly.type,
    elementIds: [...anomaly.elementIds].sort(),
    message: anomaly.message,
    severity: anomaly.severity,
  });
}

function sameAnomalyList(
  before: readonly VisualAnomaly[],
  after: readonly VisualAnomaly[],
): boolean {
  return (
    before.length === after.length &&
    before.every((item, index) => {
      const candidate = after[index];
      return candidate !== undefined && anomalyKey(item) === anomalyKey(candidate);
    })
  );
}

function sameBox(before: VisualBox | undefined, after: VisualBox | undefined): boolean {
  if (before === undefined || after === undefined) return before === after;
  return (
    before.id === after.id &&
    before.label === after.label &&
    before.visible === after.visible &&
    before.x === after.x &&
    before.y === after.y &&
    before.width === after.width &&
    before.height === after.height
  );
}

function sameTarget(before: VisualSnapshot, after: VisualSnapshot): boolean {
  return JSON.stringify(before.target) === JSON.stringify(after.target);
}

function sameViewport(before: VisualSnapshot, after: VisualSnapshot): boolean {
  return JSON.stringify(before.context.viewport) === JSON.stringify(after.context.viewport);
}

function isContextTruncated(context: VisualSnapshot["context"]): boolean {
  return "truncated" in context && context.truncated === true;
}
