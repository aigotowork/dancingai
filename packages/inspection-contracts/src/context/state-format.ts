/** @aiPurpose Project captured state into bounded Agent text without changing observation data. */
import type {ComponentContext} from './snapshot.js';

const STATE_LIMIT = 800, omission = '…[omitted]';
function bounded(text: string, limit: number): string {
  return text.length > limit ? text.slice(0, Math.max(0, limit - omission.length)) + omission : text;
}
const excerpt = (text: string, limit: number) => bounded(text.replace(/\s+/g, ' ').trim(), limit);
const record = <T>(value: T): value is T & Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const json = (value: unknown, limit: number) => bounded(JSON.stringify(value) ?? 'not provided', limit);

/** Human-readable frozen state, bounded to 800 characters; no transport metadata or live reads. */
export function formatContextState(context: Pick<ComponentContext, 'state' | 'gaps'>): string {
  const state = context.state;
  if (state === undefined) {
    const reasons = context.gaps.filter(gap => /状态|state|hook|collector|adapter|provider/i.test(gap));
    return bounded(`State: unavailable (${excerpt(reasons.join('; ') || 'not captured', STATE_LIMIT - 20)})`, STATE_LIMIT);
  }
  const envelope = record(state) && typeof state.status === 'string' && 'componentId' in state;
  if (envelope && state.status !== 'found') {
    const reason = record(state.error) ? [...new Set([state.error.message, state.error.providerReason, state.error.providerDetail, state.error.providerStatus].filter((value): value is string => typeof value === 'string' && !!value))].join('; ') || String(state.status) : String(state.reason ?? state.status);
    return bounded(`State: unavailable (${excerpt(reason, STATE_LIMIT - 20)})`, STATE_LIMIT);
  }
  const snapshot = envelope && record(state.snapshot) ? state.snapshot : state;
  if (!record(snapshot) || !('hooks' in snapshot || 'relatedGlobalState' in snapshot)) return bounded(envelope ? 'State: unavailable (Runtime did not provide hooks or external state)' : `State: ${json(snapshot, STATE_LIMIT)}`, STATE_LIMIT);
  const lines: string[] = [];
  if (Array.isArray(snapshot.hooks)) {
    // Unmapped React effects expose a linked implementation list, not value state.
    // Keep named/ordinary unknown values; only omit the unnamed effect signature.
    const observed = snapshot.hooks.filter(record);
    const candidates = observed.filter(hook => !(hook.kind === 'unknown' && !hook.name && record(hook.value) &&
      'deps' in hook.value && 'next' in hook.value && ('inst' in hook.value || 'tag' in hook.value)));
    const effects = observed.length - candidates.length;
    const priority = (hook: Record<string, unknown>) => {
      const valueState = hook.kind === 'useState' || hook.kind === 'useReducer';
      return typeof hook.name === 'string' && hook.name ? valueState ? 0 : 1 : valueState ? 2 : 3;
    };
    const hooks = candidates.sort((a, b) => priority(a) - priority(b)).slice(0, 8).map(hook => {
      const name = typeof hook.name === 'string' ? hook.name : `${typeof hook.kind === 'string' ? hook.kind : 'Hook'}[${hook.index ?? '?'}]`;
      return `${excerpt(name, 80)}=${json(hook.value, 160)}`;
    });
    const parts = hooks.length ? hooks : effects ? [] : ['none'];
    if (effects) parts.push(`${effects} unnamed effect chains omitted`);
    if (candidates.length > 8) parts.push(omission);
    lines.push(bounded(`Hooks: ${parts.join('; ')}`, 400));
  }
  if (Array.isArray(snapshot.relatedGlobalState)) {
    const stores = snapshot.relatedGlobalState.slice(0, 4).filter(record).map(store => `${excerpt(String(store.adapter ?? 'unnamed'), 80)}=${json(store.value, 200)}`);
    lines.push(bounded(`External state: ${stores.length ? stores.join('; ') : 'none'}${snapshot.relatedGlobalState.length > 4 ? `; ${omission}` : ''}`, 300));
  }
  if (envelope && Array.isArray(state.adapterErrors) && state.adapterErrors.length) lines.push(`State gaps: ${state.adapterErrors.length} external state reads failed`);
  return bounded(lines.join('\n') || 'State: unavailable (not captured)', STATE_LIMIT);
}
