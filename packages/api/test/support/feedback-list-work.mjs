/** Finite integration observation over public borrowed ports; no reads, cache, admission or storage ownership of its own. */
import {performance} from 'node:perf_hooks';
import {currentRecordLocation} from '@dancingai/feedback/model';

export function observeFeedbackListWork(owner) {
  let started = performance.now(), events = [], addresses = new Set();
  const pending = new Set();
  function track(phase, target, operation, args) {
    const event = {phase, startMs: performance.now() - started};
    events.push(event);
    const finish = outcome => {event.endMs = performance.now() - started; event.outcome = outcome;};
    let value;
    try {value = Reflect.apply(operation, target, args);} catch (error) {finish('error'); throw error;}
    const task = Promise.resolve(value).then(result => {finish('returned'); return result;}, error => {finish('error'); throw error;});
    pending.add(task);
    void task.then(() => pending.delete(task), () => pending.delete(task));
    return task;
  }
  const feedback = {...owner,
    listDirectory(...args) {return track('listDirectory', owner, owner.listDirectory, args);},
    service: {...owner.service, queries: {...owner.service.queries,
      read(...args) {addresses.add(args[0]); return track('queries.read', owner.service.queries, owner.service.queries.read, args);},
    }},
  };
  return {feedback,
    // Install only at the same original host seam; all arguments, values and errors pass through unchanged.
    actor(original) {return function (...args) {return track('actor', this, original, args);};},
    access(original) {return {...original,
      authenticate(...args) {return track('authenticate', original, original.authenticate, args);},
      authorize(...args) {return track('authorize', original, original.authorize, args);},
    };},
    begin() {
      if (pending.size) throw new Error('Drain the previous observed operation before beginning another');
      started = performance.now(); events = []; addresses = new Set();
    },
    snapshot() {
      const phases = {};
      for (const event of events) {
        const phase = phases[event.phase] ??= {calls: 0, returned: 0, errors: 0, inFlight: 0, totalMs: 0, maximumMs: 0};
        phase.calls++;
        if (event.endMs === undefined) {phase.inFlight++; continue;}
        phase[event.outcome === 'returned' ? 'returned' : 'errors']++;
        const duration = event.endMs - event.startMs;
        phase.totalMs += duration; phase.maximumMs = Math.max(phase.maximumMs, duration);
      }
      // Group only after timing the operation. A carrier key is a structural identity, not an observed parse or physical read count.
      const carriers = new Set(); let unclassifiedAddresses = 0;
      for (const address of addresses) {try {carriers.add(currentRecordLocation(address).file);} catch {unclassifiedAddresses++;}}
      return {elapsedMs: performance.now() - started, phases, distinctReadAddresses: addresses.size,
        distinctReadCarrierKeys: carriers.size, unclassifiedAddresses,
        events: events.map(event => ({...event}))};
    },
    async whenDrained() {while (pending.size) await Promise.allSettled([...pending]);},
  };
}
