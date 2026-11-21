/** @aiPurpose Give browser and Node implementations the same deterministic JSON digest input. */
import type {FixedFeedbackContent} from './contracts.js';
/** @aiPurpose Serialize JSON values with sorted object keys and original array order. @aiUsage Reject non-JSON values; callers normalize optional absent fields before calling. No digest or authorization is inferred here. */
export function feedbackShareJson(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(feedbackShareJson).join(',')}]`;
  if (typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${feedbackShareJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  throw new Error('Fixed feedback values must contain only JSON.');
}

/** @aiPurpose Derive the stable content-version input independently of query attempt identities. @aiUsage All query evidence remains in the bundle digest; preview comparison includes bodies, members, bytes, gaps and query coverage/diagnostics/relations, excluding operational receipts. */
export function feedbackShareContentJson(content: FixedFeedbackContent): string {
  return feedbackShareJson({...content, discussions: content.discussions.map(({evidence, ...discussion}) => ({...discussion,
    evidence: Object.fromEntries(['coverage', 'diagnostics', 'relations'].filter(key => evidence[key] !== undefined).map(key => [key, evidence[key]])),
  }))});
}
