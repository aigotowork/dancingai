import {CONTEXT_MAX_BYTES, validateContextCapture} from '@dancingai/inspection-contracts/context';
import {validateRetention} from '../context-composer/model.js';
import {notesProcedure} from '../context-composer/native-contract.js';
import {FEEDBACK_SESSION_PROTOCOL, type FeedbackOwner, type FeedbackSessionRequest, type FeedbackSessionScope, type FeedbackSessionWire, type FeedbackSessionReply} from './contracts.js';
export function validId(value: unknown): value is string {return typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,160}$/.test(value);}
export function record(value: unknown): value is Record<string, unknown> {return !!value && typeof value === 'object' && !Array.isArray(value);}
export function validateOwner(value: unknown): asserts value is FeedbackOwner {
  if (!record(value) || !validId(value.ownerId) || !['page', 'extension'].includes(String(value.host))) throw Error('Invalid Feedback owner.');
}
export function validateScope(value: unknown): asserts value is FeedbackSessionScope {
  if (!record(value) || !validId(value.documentGeneration) || !(value.namespace === 'tools' || typeof value.namespace === 'string' && /^isolated:[a-zA-Z0-9_.:-]{1,128}$/.test(value.namespace))) throw Error('Invalid Feedback session scope.');
}
export function validateReply(value: unknown): asserts value is FeedbackSessionReply {
  if (!record(value) || !validId(value.requestId) || (value.state === 'accepted' ? !validId(value.ownerId) : !['rejected', 'unknown'].includes(String(value.state)) || typeof value.message !== 'string' || value.message.length > 4096)) throw Error('Invalid Feedback reply.');
}
function json(value: unknown, depth = 0, budget = {nodes: 200000}): void {
  if (--budget.nodes < 0 || depth > 64) throw Error('Feedback JSON complexity exceeds budget.');
  if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number' && Number.isFinite(value)) return;
  if (Array.isArray(value)) {for (const item of value) json(item, depth + 1, budget); return;}
  if (record(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {for (const item of Object.values(value)) json(item, depth + 1, budget); return;}
  throw Error('Feedback transport accepts JSON values only.');
}
function fields(value: Record<string, unknown>, allowed: string[]) {if (Object.keys(value).some(key => !allowed.includes(key))) throw Error('Unexpected Feedback protocol field.');}
export function validateFeedbackSessionRequest(value: unknown): asserts value is FeedbackSessionRequest {
  json(value);
  if (!record(value) || !validId(value.requestId)) throw Error('Invalid Feedback request ID.');
  if (value.operation === 'show') {if (Object.keys(value).some(key => !['operation', 'requestId'].includes(key))) throw Error('Unexpected Feedback request field.'); return;}
  if (value.operation === 'notes') {
    fields(value, ['operation', 'requestId', 'method', 'input']);
    const procedure = typeof value.method === 'string' ? notesProcedure(value.method) : undefined;
    if (!procedure) throw Error('Unknown Notes method.');
    const parsed = procedure['~orpc'].inputSchema && '~standard' in procedure['~orpc'].inputSchema ? procedure['~orpc'].inputSchema['~standard'].validate(value.input) : undefined;
    if (!parsed || parsed instanceof Promise || 'issues' in parsed && parsed.issues) throw Error('Invalid native Notes input.');
    if (record(value.input) && 'requestId' in value.input && value.input.requestId !== value.requestId) throw Error('Notes request identity mismatch.');
    if (new TextEncoder().encode(JSON.stringify(value)).length > 32 * 1024 * 1024 + 65536) throw Error('Notes request exceeds byte budget.');
    return;
  }
  if (!['add-local', 'add-retained'].includes(String(value.operation)) || Object.keys(value).some(key => !(value.operation === 'add-local' ? ['operation', 'requestId', 'capture'] : ['operation', 'requestId', 'capture', 'retention']).includes(key))) throw Error('Unsupported Feedback operation.');
  validateContextCapture(value.capture);
  if (value.operation === 'add-retained') {
    validateRetention(value.retention as never);
    if (!record(value.retention) || value.retention.state !== 'saved') throw Error('A saved retention is required for add-retained.');
  }
  if (new TextEncoder().encode(JSON.stringify(value)).length > CONTEXT_MAX_BYTES + 65536) throw Error('Feedback request exceeds byte budget.');
}
/** Closed, bounded JSON protocol. Transport still checks source Window and pinned generation. */
export function validateFeedbackSessionWire(value: unknown): asserts value is FeedbackSessionWire {
  json(value);
  if (!record(value) || value.protocol !== FEEDBACK_SESSION_PROTOCOL || new TextEncoder().encode(JSON.stringify(value)).length > 32 * 1024 * 1024 + 131072) throw Error('Invalid Feedback wire envelope.');
  const allowed: Record<string, string[]> = {connect: ['namespace', 'connectionId', 'owner'], connected: ['scope', 'connectionId'], call: ['scope', 'callId', 'call'], reply: ['scope', 'callId', 'value'], invoke: ['scope', 'callId', 'input'], result: ['scope', 'callId', 'accepted', 'value', 'error'], disconnect: ['scope']};
  if (typeof value.type !== 'string' || !allowed[value.type]) throw Error('Unknown Feedback envelope type.');
  fields(value, ['protocol', 'type', ...allowed[value.type]!]);
  if (value.type === 'connect') {
    validateScope({documentGeneration: 'handshake', namespace: value.namespace}); validateOwner(value.owner);
    if (!validId(value.connectionId)) throw Error('Invalid connection ID.'); return;
  }
  validateScope(value.scope);
  if (value.type === 'connected') {if (!validId(value.connectionId)) throw Error('Invalid connection ID.'); return;}
  if (value.type === 'disconnect') return;
  if (!validId(value.callId)) throw Error('Invalid call ID.');
  if (value.type === 'invoke') {validateFeedbackSessionRequest(value.input); return;}
  if (value.type === 'result') {if (!(typeof value.accepted === 'boolean' && value.error === undefined || value.accepted === undefined && typeof value.error === 'string' && value.error.length <= 4096)) throw Error('Invalid handler result.'); return;}
  if (value.type === 'reply') {
    if (value.value === null || typeof value.value === 'boolean') return;
    if (record(value.value) && 'state' in value.value) validateReply(value.value); else validateOwner(value.value);
    return;
  }
  if (value.type !== 'call' || !record(value.call)) throw Error('Unknown Feedback wire operation.');
  const call = value.call;
  fields(call, call.operation === 'request' ? ['operation', 'input'] : call.operation === 'current-owner' ? ['operation'] : ['operation', 'requestId']);
  if (call.operation === 'current-owner') return;
  if (call.operation === 'request') {validateFeedbackSessionRequest(call.input); return;}
  if (!['outcome', 'acknowledge'].includes(String(call.operation)) || !validId(call.requestId)) throw Error('Unknown Feedback call.');
}
