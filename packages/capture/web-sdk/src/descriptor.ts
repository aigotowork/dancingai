/** @aiPurpose Decodes bounded page identity JSON without DOM access or publication effects. */
import {
  WEB_IDENTITY_PROTOCOL, WEB_IDENTITY_SCHEMA_VERSION,
  type DecodeWebIdentitySnapshot, type WebIdentityReadResult, type WebIdentityWarning,
  type WebNodeDescriptor, type WebRootDescriptor, type WebSourceRef,
} from './contracts.js';

type JsonObject = Record<string, unknown>;
type UnavailableReason = Extract<WebIdentityReadResult, { status: 'unavailable' }>['reason'];

const rootFields = new Set(['protocol', 'schemaVersion', 'registrationKey', 'generation', 'publicationRevision', 'state', 'buildId', 'projectKey']);
const nodeFields = new Set(['registrationKey', 'generation', 'instanceKey', 'stableId', 'component', 'sourceRef']);
const sourceFields = new Set(['buildId', 'path', 'line', 'column']);
const isObject = (value: unknown): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const isPositiveInteger = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

/** @aiPurpose Validates one finite root/node/root observation and projects only accepted fields. @aiUsage Supply all four budgets; incomplete candidates never establish uniqueness, and unavailable identity leaves ordinary capture to the caller. */
export const decodeWebIdentitySnapshot: DecodeWebIdentitySnapshot = (input, policy) => {
  const warnings: WebIdentityWarning[] = [];
  const unavailable = (reason: UnavailableReason): WebIdentityReadResult => ({ status: 'unavailable', reason, warnings });
  if (!isObject(policy) || !isObject(input)) return unavailable('invalid-input');
  const { maxRootBytes, maxNodeBytes, maxCandidates, maxTotalBytes } = policy;
  if (![maxRootBytes, maxNodeBytes, maxCandidates, maxTotalBytes].every(isPositiveInteger)) return unavailable('invalid-input');
  const { rootBefore, rootAfter, nodes, truncated } = input;
  if (!Array.isArray(nodes) || (truncated !== undefined && typeof truncated !== 'boolean')) return unavailable('invalid-input');
  if ((rootBefore !== null && typeof rootBefore !== 'string') || (rootAfter !== null && typeof rootAfter !== 'string')) return unavailable('invalid-input');
  if (rootBefore === null || rootAfter === null || nodes.length === 0) return unavailable('missing-sdk');

  // Charge both root reads and each considered candidate before parsing any JSON.
  let remainingBytes = maxTotalBytes;
  const charge = (text: string, limit: number): boolean => {
    const bytes = boundedUtf8Bytes(text, Math.min(limit, remainingBytes));
    if (bytes === undefined) return false;
    remainingBytes -= bytes;
    return true;
  };
  if (!charge(rootBefore, maxRootBytes) || !charge(rootAfter, maxRootBytes)) return unavailable('budget-exceeded');
  const candidateCount = Math.min(nodes.length, maxCandidates);
  const incomplete = truncated === true || nodes.length > candidateCount;
  if (incomplete) warnings.push({ code: 'truncated', message: 'The candidate set is incomplete; uniqueness cannot be inferred.' });
  const candidateTexts: string[] = [];
  for (let index = 0; index < candidateCount; index++) {
    const text: unknown = nodes[index];
    if (text === null) return unavailable('missing-sdk');
    if (typeof text !== 'string') return unavailable('invalid-input');
    if (!charge(text, maxNodeBytes)) return unavailable('budget-exceeded');
    candidateTexts.push(text);
  }

  const before = readRoot(rootBefore, warnings);
  if (typeof before === 'string') return unavailable(before);
  const after = readRoot(rootAfter, warnings);
  if (typeof after === 'string') return unavailable(after);
  if (before.state !== 'ready' || after.state !== 'ready' ||
      before.registrationKey !== after.registrationKey || before.generation !== after.generation ||
      before.publicationRevision !== after.publicationRevision || before.buildId !== after.buildId ||
      before.projectKey !== after.projectKey) return unavailable('context-changed');

  const decoded: WebNodeDescriptor[] = [];
  const instanceKeys = new Set<string>();
  for (const [index, text] of candidateTexts.entries()) {
    const node = readNode(text, before, warnings, index);
    if (typeof node === 'string') return unavailable(node);
    if (instanceKeys.has(node.instanceKey)) return unavailable('invalid-input');
    instanceKeys.add(node.instanceKey);
    decoded.push(node);
  }
  return { status: 'available', root: before, nodes: decoded, completeness: incomplete ? 'incomplete' : 'complete', warnings };
};

function boundedUtf8Bytes(text: string, limit: number): number | undefined {
  if (text.length > limit) return undefined;
  let bytes = 0;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && text.charCodeAt(index + 1) >= 0xdc00 && text.charCodeAt(index + 1) <= 0xdfff) {
      bytes += 4;
      index++;
    } else bytes += 3;
    if (bytes > limit) return undefined;
  }
  return bytes;
}

function parseObject(text: string): JsonObject | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function warnUnknown(value: JsonObject, allowed: ReadonlySet<string>, warnings: WebIdentityWarning[], nodeIndex?: number): void {
  if (Object.keys(value).some(key => !allowed.has(key))) {
    warnings.push({
      code: 'unknown-field-ignored', message: 'Unrecognized descriptor fields were omitted.',
      ...(nodeIndex === undefined ? {} : { nodeIndex }),
    });
  }
}

function readRoot(text: string, warnings: WebIdentityWarning[]): WebRootDescriptor | UnavailableReason {
  const value = parseObject(text);
  if (!value || !isText(value.protocol) || !isPositiveInteger(value.schemaVersion)) return 'invalid-input';
  if (value.protocol !== WEB_IDENTITY_PROTOCOL || value.schemaVersion !== WEB_IDENTITY_SCHEMA_VERSION) return 'unsupported-protocol';
  if (!isText(value.registrationKey) || !isPositiveInteger(value.generation) || !isPositiveInteger(value.publicationRevision) ||
      (value.state !== 'updating' && value.state !== 'ready') || !isText(value.buildId) ||
      (value.projectKey !== undefined && !isText(value.projectKey))) return 'invalid-input';
  warnUnknown(value, rootFields, warnings);
  return {
    protocol: WEB_IDENTITY_PROTOCOL, schemaVersion: WEB_IDENTITY_SCHEMA_VERSION,
    registrationKey: value.registrationKey, generation: value.generation,
    publicationRevision: value.publicationRevision, state: value.state, buildId: value.buildId,
    ...(value.projectKey === undefined ? {} : { projectKey: value.projectKey }),
  };
}

function readNode(text: string, root: WebRootDescriptor, warnings: WebIdentityWarning[], nodeIndex: number): WebNodeDescriptor | UnavailableReason {
  const value = parseObject(text);
  if (!value || !isText(value.registrationKey) || !isPositiveInteger(value.generation) ||
      !isText(value.instanceKey) || !isText(value.stableId) || !isText(value.component)) return 'invalid-input';
  if (value.registrationKey !== root.registrationKey || value.generation !== root.generation) return 'context-changed';
  warnUnknown(value, nodeFields, warnings, nodeIndex);
  const sourceRef = value.sourceRef === undefined ? undefined : readSourceRef(value.sourceRef, root.buildId, warnings, nodeIndex);
  if (value.sourceRef !== undefined && sourceRef === undefined) {
    warnings.push({ code: 'source-ref-omitted', message: 'sourceRef must match the captured build and contain a repository-relative path with positive safe-integer positions.', nodeIndex });
  }
  return {
    registrationKey: value.registrationKey, generation: value.generation,
    instanceKey: value.instanceKey, stableId: value.stableId, component: value.component,
    ...(sourceRef === undefined ? {} : { sourceRef }),
  };
}

function readSourceRef(value: unknown, buildId: string, warnings: WebIdentityWarning[], nodeIndex: number): WebSourceRef | undefined {
  if (!isObject(value) || value.buildId !== buildId || !isText(value.path) || !isRelativePath(value.path) ||
      (value.line !== undefined && !isPositiveInteger(value.line)) ||
      (value.column !== undefined && !isPositiveInteger(value.column))) return undefined;
  warnUnknown(value, sourceFields, warnings, nodeIndex);
  return {
    buildId, path: value.path,
    ...(value.line === undefined ? {} : { line: value.line }),
    ...(value.column === undefined ? {} : { column: value.column }),
  };
}

function isRelativePath(path: string): boolean {
  if (/^[\\/]|^[a-z][a-z\d+.-]*:|[\u0000-\u001f\u007f]/i.test(path)) return false;
  return path.split(/[\\/]/).every(part => part !== '' && part !== '.' && part !== '..');
}
