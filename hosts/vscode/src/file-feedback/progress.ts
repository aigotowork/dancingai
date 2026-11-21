/** @aiPurpose Bound owned-child progress transport and validate diagnostic frames independently of business results. */
import {FILE_PROGRESS_LIMITS as limits, type FileProgress} from './protocol.js';

const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const metric = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const keys = (value: Record<string, unknown>, allowed: string[]): boolean => Object.keys(value).every(key => allowed.includes(key));
const identity = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;
const stages = ['maintenance', 'discovery', 'acquisition', 'relations', 'partitions', 'accounting', 'projection', 'query'];
const increment = (value: number): number => Math.min(Number.MAX_SAFE_INTEGER, value + 1);

/** @aiPurpose Validate finite progress before retaining or sending it. @aiUsage Invalid diagnostics are dropped and never fail the corresponding business call. */
export function validProgress(value: unknown): value is FileProgress {
  if (!object(value) || !keys(value, ['kind', 'id', 'seq', 'progress', 'suppressed', 'dropped']) || value.kind !== 'progress'
    || !count(value.id) || value.id === 0 || !count(value.seq) || value.seq === 0 || value.seq > limits.perRequest || !count(value.suppressed) || !count(value.dropped)) return false;
  const mapped = value.progress;
  if (!object(mapped) || !keys(mapped, ['phase', 'view', 'progress']) || !['view', 'maintenance'].includes(String(mapped.phase)) || !identity(mapped.view)) return false;
  const core = mapped.progress;
  if (!object(core) || !keys(core, ['contextId', 'epoch', 'attempt', 'sequence', 'kind', 'stage', 'position', 'elapsedMs', 'counters', 'omittedCounters', 'suppressed'])
    || !identity(core.contextId) || !identity(core.epoch) || !count(core.attempt) || core.attempt === 0 || !count(core.sequence) || core.sequence === 0
    || !['maintenance', 'query'].includes(String(core.kind)) || !stages.includes(String(core.stage)) || !['enter', 'checkpoint'].includes(String(core.position))
    || !metric(core.elapsedMs) || !count(core.omittedCounters) || !count(core.suppressed)) return false;
  if ((core.kind === 'query') !== (core.stage === 'query')) return false;
  if (core.counters !== undefined) {
    if (!object(core.counters)) return false;
    const entries = Object.entries(core.counters);
    if (entries.length > 32 || entries.some(([key, value]) => !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key) || !metric(value))) return false;
  }
  try {return Buffer.byteLength(JSON.stringify(core), 'utf8') <= limits.coreBytes && Buffer.byteLength(JSON.stringify(value), 'utf8') <= limits.messageBytes;}
  catch {return false;}
}

/** @aiPurpose Send one request's bounded latest progress without awaiting the receiver. @aiUsage Stop on settlement/disconnect; one in-flight frame and one latest pending value are retained. Send failures and suppression affect diagnostics only. */
export class FileProgressSender {
  private latest?: FileProgress['progress'];
  private inFlight = false;
  private stopped = false;
  private times: number[] = [];
  private seq = 0;
  private suppressed = 0;
  private dropped = 0;
  private timer?: NodeJS.Timeout;
  constructor(private readonly id: number, private send?: (frame: FileProgress, done: (error?: Error | null) => void) => void) {}
  update(value: FileProgress['progress']): void {
    if (this.stopped) return;
    if (this.seq >= limits.perRequest) {this.dropped = increment(this.dropped); return;}
    if (this.latest) this.suppressed = increment(this.suppressed);
    this.latest = value;
    this.flush();
  }
  stop(): {sent: number; suppressed: number; dropped: number} {
    if (this.latest) this.dropped = increment(this.dropped);
    this.stopped = true; this.latest = undefined; this.send = undefined; clearTimeout(this.timer); this.timer = undefined;
    return {sent: this.seq, suppressed: this.suppressed, dropped: this.dropped};
  }
  private flush(): void {
    if (this.stopped || this.inFlight || !this.latest || !this.send) return;
    const now = performance.now();
    this.times = this.times.filter(time => now - time < limits.windowMs);
    if (this.times.length >= limits.perWindow) {
      this.timer ??= setTimeout(() => {this.timer = undefined; this.flush();}, Math.max(1, limits.windowMs - (now - this.times[0]!)));
      return;
    }
    const frame: FileProgress = {kind: 'progress', id: this.id, seq: this.seq + 1, progress: this.latest, suppressed: this.suppressed, dropped: this.dropped};
    this.latest = undefined;
    if (!validProgress(frame)) {this.dropped = increment(this.dropped); return;}
    this.seq++; this.times.push(now); this.inFlight = true;
    let settled = false;
    const done = (error?: Error | null): void => {
      if (settled) return;
      settled = true; this.inFlight = false;
      if (error && !this.stopped) this.dropped = increment(this.dropped);
      if (!this.stopped) this.flush();
    };
    try {this.send(frame, done);} catch {done(new Error('Progress transport failed.'));}
  }
}
