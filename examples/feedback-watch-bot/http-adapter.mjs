/** Replace these two functions with your rules and your own Agent dispatcher. */
export function route({detail}) {
  const annotation = detail.record.record;
  const backend = /\[backend\]/i.test(annotation.content);
  return {ruleId: 'annotation-body-v1', target: backend ? 'my-backend-agent' : 'my-triage-agent', inputVersion: detail.record.fingerprint};
}

/** One HTTP effect. The caller's endpoint owns durable key admission and lookup. */
export async function dispatch(delivery, {signal} = {}) {
  const endpoint = process.env.FEEDBACK_BOT_DISPATCH_ENDPOINT;
  if (!endpoint) throw new TypeError('FEEDBACK_BOT_DISPATCH_ENDPOINT must select your dispatcher');
  const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000);
  const response = await fetch(endpoint, {method: 'POST', redirect: 'error', signal: requestSignal,
    headers: {'content-type': 'application/json', ...(process.env.FEEDBACK_BOT_DISPATCH_TOKEN ? {authorization: 'Bearer ' + process.env.FEEDBACK_BOT_DISPATCH_TOKEN} : {})},
    body: JSON.stringify(delivery)});
  if (!response.ok) return {state: 'unknown'};
  const reader = response.body?.getReader();
  if (!reader) return {state: 'unknown'};
  const chunks = []; let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 65536) {await reader.cancel(); return {state: 'unknown'};}
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  const receipt = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return ['accepted', 'refused', 'unknown'].includes(receipt?.state) ? receipt : {state: 'unknown'};
}
