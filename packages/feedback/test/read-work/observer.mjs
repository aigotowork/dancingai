/** Integration-only observation of original public reader calls; never owns business I/O or authority. */
import {AsyncLocalStorage} from 'node:async_hooks';
import {performance} from 'node:perf_hooks';

const ancestry = new AsyncLocalStorage();
let capture, ownerSequence = 0;

function invoke(phase, owner, operation, receiver, args) {
  const selected = capture;
  if (!selected) return Reflect.apply(operation, receiver, args);
  const parent = ancestry.getStore();
  const event = {id: ++selected.sequence, phase, ...(owner ? {owner} : {}),
    ...(parent?.capture === selected ? {parentId: parent.event.id} : {}), startMs: performance.now() - selected.started};
  if (selected.events.length < selected.maxEvents) selected.events.push(event); else selected.droppedEvents++;
  const summary = selected.phases[phase] ??= {calls: 0, returned: 0, errors: 0, inFlight: 0, totalMs: 0, maximumMs: 0};
  summary.calls++; summary.inFlight++;
  function finish(outcome, result) {
    event.endMs = performance.now() - selected.started; event.outcome = outcome;
    const duration = event.endMs - event.startMs;
    summary.inFlight--; summary[outcome === 'returned' ? 'returned' : 'errors']++;
    summary.totalMs += duration; summary.maximumMs = Math.max(summary.maximumMs, duration);
    // Result-envelope facts only: no addresses, source text, record bodies or diagnostic messages are retained.
    if (outcome === 'returned' && result && typeof result === 'object') {
      if (typeof result.ok === 'boolean') {
        event.result = result.ok ? 'ok' : 'failure';
        if (!result.ok) summary.failures = (summary.failures ?? 0) + 1;
        if (result.ok && (phase === 'reader.observe' || phase === 'reader.listDirectory')) {
          const count = result.value.records.length;
          event.returnedRecords = count; summary.returnedRecords = (summary.returnedRecords ?? 0) + count;
        }
      } else if (phase === 'policy.check') {
        event.result = result.kind;
        if (result.kind !== 'admitted') summary.refusals = (summary.refusals ?? 0) + 1;
      }
    }
  }
  let value;
  try {value = ancestry.run({capture: selected, event}, () => Reflect.apply(operation, receiver, args));}
  catch (error) {finish('error'); throw error;}
  if (!value || typeof value.then !== 'function') {finish('returned', value); return value;}
  const task = value.then(result => {finish('returned', result); return result;}, error => {finish('error'); throw error;});
  selected.pending.add(task);
  void task.then(() => selected.pending.delete(task), () => selected.pending.delete(task));
  return task;
}

function observeOwner(original, family, owner, methods) {
  const wrappers = new Map();
  return new Proxy(original, {get(target, property) {
    const value = Reflect.get(target, property, target);
    if (!methods.has(property) || typeof value !== 'function') return value;
    let wrapped = wrappers.get(property);
    if (!wrapped || wrapped.original !== value) {
      wrapped = {original: value, value: new Proxy(value, {apply(operation, _receiver, args) {
        return invoke(`${family}.${property}`, owner, operation, target, args);
      }})};
      wrappers.set(property, wrapped);
    }
    return wrapped.value;
  }});
}

/** Keep the real factory and reader lifetime; all original methods run with the original owner receiver. */
export function observeReaderFactory(original) {
  return new Proxy(original, {apply(operation, receiver, args) {
    const owner = `reader-${++ownerSequence}`;
    return observeOwner(invoke('reader.open', owner, operation, receiver, args), 'reader', owner,
      new Set(['observeRecord', 'observe', 'read', 'inspect', 'listDirectory', 'readText', 'readBytes', 'close']));
  }});
}

/** Wrap only public path-access methods; the original callback, scope and policy budgets are unchanged. */
export function observeAccessFactory(original) {
  return new Proxy(original, {apply(operation, receiver, args) {
    const owner = `policy-${++ownerSequence}`;
    return invoke('policy.open', owner, operation, receiver, args).then(value =>
      observeOwner(value, 'policy', owner, new Set(['check', 'close'])));
  }});
}

/** Preserve YAML AST objects and visitor properties; these are AST parse/visit boundaries, not complete codec timings. */
export function observeYamlFunction(original, name) {
  return new Proxy(original, {apply(operation, receiver, args) {return invoke(`yaml.${name}`, undefined, operation, receiver, args);}});
}

export const readWork = {
  begin({maxEvents = 8192} = {}) {
    if (capture && (capture.pending.size || Object.values(capture.phases).some(value => value.inFlight))) throw new Error('Drain original observed work before resetting read observation');
    if (!Number.isSafeInteger(maxEvents) || maxEvents < 1 || maxEvents > 65536) throw new Error('maxEvents must be an integer from 1 to 65536');
    capture = {started: performance.now(), sequence: 0, events: [], phases: {}, pending: new Set(), maxEvents, droppedEvents: 0};
  },
  snapshot() {
    if (!capture) throw new Error('Begin read observation before taking a snapshot');
    return {elapsedMs: performance.now() - capture.started, maxEvents: capture.maxEvents, droppedEvents: capture.droppedEvents,
      phases: Object.fromEntries(Object.entries(capture.phases).map(([name, value]) => [name, {...value}])),
      events: capture.events.map(event => ({...event}))};
  },
  async whenDrained() {
    const selected = capture;
    while (selected?.pending.size) await Promise.allSettled([...selected.pending]);
  },
  end() {
    const snapshot = this.snapshot();
    if (Object.values(snapshot.phases).some(value => value.inFlight)) throw new Error('Drain original observed work before ending read observation');
    capture = undefined; return snapshot;
  },
};
