/** @aiPurpose Define explicit original-intent selection independently of any record decoder or provider. */
import { isAbsolute } from 'node:path';

/** @aiPurpose Extend the standard executable parser. @aiUsage Only recover commands accept these options; max-bytes is shared syntax with bounded offline reads. */
export const recoveryOptions = {
  'history-source': {type: 'string'}, 'plan-only': {type: 'boolean'}, 'no-plan-only': {type: 'boolean'},
  journal: {type: 'string'}, reference: {type: 'string'},
} as const;

const base = ['config', 'history-source', 'plan-only', 'no-plan-only', 'max-bytes'];
/** @aiPurpose Resolve finite recovery input before I/O. @aiUsage ENV selects inputs only when the explicit CLI option is absent; no implicit plan or target discovery. */
export function resolveRecovery(command: 'recover' | 'recover capture' | 'recover import', values: Readonly<Record<string, unknown>>, names: readonly string[], env: Readonly<Record<string, string | undefined>>) {
  const allowed = [...base, ...(command === 'recover' ? ['plan'] : ['session', 'journal', command === 'recover capture' ? 'reference' : 'item'])];
  if (new Set(names).size !== names.length) throw new TypeError('Repeated recovery options are not allowed');
  for (const name of names) if (!allowed.includes(name)) throw new TypeError(`--${name} is not applicable to ${command}`);
  if (values['plan-only'] && values['no-plan-only']) throw new TypeError('Use only --plan-only or --no-plan-only');
  const selected = (name: string, variable: string): unknown => values[name] ?? env[variable];
  const text = (name: string, variable: string, optional = false): string | undefined => {
    const value = selected(name, variable);
    if (optional && value === undefined) return undefined;
    if (typeof value !== 'string' || !value.trim()) throw new TypeError(`--${name} is required (${variable})`);
    return value;
  };
  const path = (name: string, variable: string, optional = false): string | undefined => {
    const value = text(name, variable, optional);
    if (value !== undefined && !isAbsolute(value)) throw new TypeError(`--${name} must be an absolute path`);
    return value;
  };
  const rawOnly = values['plan-only'] === true ? 'true' : values['no-plan-only'] === true ? 'false' : env.ICOMMENT_RECOVERY_PLAN_ONLY ?? 'false';
  if (rawOnly !== 'true' && rawOnly !== 'false') throw new TypeError('ICOMMENT_RECOVERY_PLAN_ONLY must be true or false');
  const planOnly = rawOnly === 'true';
  const historySource = planOnly ? undefined : path('history-source', 'ICOMMENT_RECOVERY_HISTORY_SOURCE', true);
  if (planOnly && names.includes('history-source')) throw new TypeError('--history-source cannot be used with --plan-only');
  const rawBytes = selected('max-bytes', 'ICOMMENT_RECOVERY_MAX_BYTES') ?? '8388608';
  if (typeof rawBytes !== 'string' || !/^[1-9]\d*$/.test(rawBytes) || !Number.isSafeInteger(Number(rawBytes)) || Number(rawBytes) > 134217728) throw new TypeError('--max-bytes must be an integer from 1 through 134217728 bytes');
  const common = {configPath: path('config', 'ICOMMENT_CONFIG')!, historySource, planOnly, maxBytes: Number(rawBytes)};
  const item = command === 'recover import' ? text('item', 'ICOMMENT_RECOVERY_ITEM')! : undefined;
  if (item !== undefined && (!/^(0|[1-9]\d*)$/.test(item) || !Number.isSafeInteger(Number(item)))) throw new TypeError('--item must be a nonnegative safe integer');
  return command === 'recover'
    ? {kind: 'product' as const, ...common, planPath: path('plan', 'ICOMMENT_RECOVERY_PLAN')!}
    : {kind: command === 'recover capture' ? 'capture' as const : 'import' as const, ...common, sessionPath: path('session', 'ICOMMENT_SESSION')!, journal: path('journal', 'ICOMMENT_RECOVERY_JOURNAL')!, reference: command === 'recover capture' ? text('reference', 'ICOMMENT_RECOVERY_REFERENCE')! : '', item: item === undefined ? 0 : Number(item)};
}

/** @aiPurpose Explain record inspection and provider observation without loading configuration. @aiUsage Help is successful even when lower-priority ENV or selected files are invalid. */
export function recoveryHelp(command: 'recover' | 'recover capture' | 'recover import'): string {
  return `dancingai local ${command} — inspect original intent and separate retained receipt facts, read-only
Usage: dancingai local ${command} --config ABS_CONFIG ${command === 'recover' ? '--plan ABS_PLAN' : command === 'recover capture' ? '--session ABS_INIT_PLAN --journal ABS_DIRECTORY --reference ORIGINAL_ID' : '--session ABS_INIT_PLAN --journal ABS_BATCH_DIRECTORY --item INDEX'} [--history-source ABS_DIRECTORY | --plan-only] [--max-bytes N]
--config FILE  Required original local configuration; ICOMMENT_CONFIG; default unset.
${command === 'recover' ? '--plan FILE  Required exact Product plan, arbitrary filename; ICOMMENT_RECOVERY_PLAN.' : '--session FILE  Required original initialization plan; ICOMMENT_SESSION.\n--journal DIR  Required closed original journal directory; ICOMMENT_RECOVERY_JOURNAL.\n' + (command === 'recover capture' ? '--reference ID  Required exact intent ID; ICOMMENT_RECOVERY_REFERENCE.' : '--item INDEX  Required original zero-based batch item; ICOMMENT_RECOVERY_ITEM.')}
--history-source DIR  Closed provider copy to observe; ICOMMENT_RECOVERY_HISTORY_SOURCE; default config.dataDir.
--plan-only / --no-plan-only  Inspect local facts without provider observation; ICOMMENT_RECOVERY_PLAN_ONLY=true|false; default false.
--max-bytes N  Record-read budget in bytes, 1..134217728; ICOMMENT_RECOVERY_MAX_BYTES; default 8388608.
--help  Show help without reading any source. All file/directory inputs are absolute.
Precedence: default < ENV < CLI. No new config keys. Duplicate/inapplicable flags fail.
Original target and copied read paths remain separate. No replay, sidecar update, or current-file conversion.
recover reads Product files; recover capture reads delivery SQLite; recover import reads the separate Sources JSON batch.
Exit: verified inspection/known original result=0; invalid input/record=1; missing/unknown/provider unavailable=2; cleanup failure after success=3; interrupted=130.
Examples:
  dancingai local recover --config /original/config.json --plan /copy/action.json --plan-only
  dancingai local recover --config /original/config.json --plan /copy/action.json --history-source /closed/provider-copy
Usage: hosts/cli/docs/intent-history.md
`;
}
