import type {
  AdapterCompatibilityEvidence,
  AdapterLibraryVersions,
  AdapterManifest,
} from "../contracts.js";

export interface AdapterCompatibilityPreflight {
  readonly evidence: readonly AdapterCompatibilityEvidence[];
  readonly requiredIncompatible: boolean;
}

type ParsedVersion = readonly [number, number, number];

function parseVersion(value: string): ParsedVersion | undefined {
  const match = value
    .trim()
    .replace(/^v/, "")
    .match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!match) return undefined;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

function compareVersion(left: ParsedVersion, right: ParsedVersion): number {
  for (let index = 0; index < 3; index += 1) {
    const leftValue = left[index] ?? 0;
    const rightValue = right[index] ?? 0;
    if (leftValue !== rightValue) return leftValue - rightValue;
  }
  return 0;
}

export function satisfiesAdapterVersion(version: string, range: string): boolean | undefined {
  if (range === "*" || range.toLowerCase() === "latest" || range === "living-standard") {
    return true;
  }
  const actual = parseVersion(version);
  if (!actual) return undefined;
  const alternatives = range
    .split("||")
    .map((part) => part.trim())
    .filter(Boolean);
  if (alternatives.length > 1) {
    const results = alternatives.map((part) => satisfiesAdapterVersion(version, part));
    return results.includes(true)
      ? true
      : results.every((result) => result === false)
        ? false
        : undefined;
  }
  const clauses = range.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  if (clauses.length === 0) return undefined;
  let known = false;
  for (const clause of clauses) {
    const operator = clause.match(/^(\^|~|>=|<=|>|<|=)?(\d+(?:\.\d+)?(?:\.\d+)?)$/);
    const wildcard = clause.match(/^(\d+)(?:\.(\d+|x|X|\*))?(?:\.(\d+|x|X|\*))?$/);
    if (operator) {
      known = true;
      const target = parseVersion(operator[2] ?? "");
      if (!target) return undefined;
      const comparison = compareVersion(actual, target);
      switch (operator[1]) {
        case "^":
          if (actual[0] !== target[0] || comparison < 0) return false;
          break;
        case "~":
          if (actual[0] !== target[0] || actual[1] !== target[1] || comparison < 0) return false;
          break;
        case ">=":
          if (comparison < 0) return false;
          break;
        case "<=":
          if (comparison > 0) return false;
          break;
        case ">":
          if (comparison <= 0) return false;
          break;
        case "<":
          if (comparison >= 0) return false;
          break;
        default:
          if (comparison !== 0) return false;
      }
      continue;
    }
    if (wildcard) {
      known = true;
      if (actual[0] !== Number(wildcard[1])) return false;
      if (
        wildcard[2] !== undefined &&
        !["x", "X", "*"].includes(wildcard[2]) &&
        actual[1] !== Number(wildcard[2])
      ) {
        return false;
      }
      if (
        wildcard[3] !== undefined &&
        !["x", "X", "*"].includes(wildcard[3]) &&
        actual[2] !== Number(wildcard[3])
      ) {
        return false;
      }
      continue;
    }
    return undefined;
  }
  return known;
}

export function evaluateAdapterCompatibility(
  manifest: AdapterManifest,
  versions?: AdapterLibraryVersions,
): AdapterCompatibilityPreflight {
  let requiredIncompatible = false;
  const evidence = (manifest.compatibility ?? []).map((entry): AdapterCompatibilityEvidence => {
    const detectedVersion = versions?.[entry.packageName];
    const supported =
      detectedVersion === undefined
        ? undefined
        : satisfiesAdapterVersion(detectedVersion, entry.versionRange);
    const status = supported === undefined ? "unknown" : supported ? "supported" : "incompatible";
    if (entry.required === true && status === "incompatible") requiredIncompatible = true;
    return {
      packageName: entry.packageName,
      declaredRange: entry.versionRange,
      ...(detectedVersion === undefined ? {} : { detectedVersion }),
      status,
    };
  });
  return { evidence, requiredIncompatible };
}
