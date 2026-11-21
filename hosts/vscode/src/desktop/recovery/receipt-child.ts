/** @aiPurpose Observe original Product receipts in standalone Node using only read-only public readers. */
import {dirname} from 'node:path';
import {inspectProductPlan, openProductIntentHistory} from '@dancingai/feedback/intent-history/node';
import {observeHistoryReceipt} from '@dancingai/feedback/intent-history';
import {openFeedbackHistory} from '@dancingai/feedback/history-reading/node';
import {readQueue} from './queue.js';
import {PRODUCT_LIMITS} from './product.js';

if (!process.send || !process.connected) throw new Error('Recovery child requires an owned IPC channel.');
function compact<T extends {status: string; value?: {provider: unknown}}>(result: T): unknown {
  return result.status === 'available' ? {status: result.status, value: {provider: result.value!.provider}} : result;
}
const timer = setTimeout(() => process.exit(1), 20_000);
process.once('disconnect', () => process.exit(0));
process.once('message', async (input: unknown) => {
  let output: unknown;
  try {
    if (!input || typeof input !== 'object' || !('copy' in input) || typeof input.copy !== 'string' || !('digest' in input) || typeof input.digest !== 'string') throw new Error('Explicit original plan, digest and closed provider copy required.');
    if ('queue' in input && typeof input.queue === 'string' && 'reference' in input && typeof input.reference === 'string') {
      const queue = await readQueue(input.queue);
      if (queue.status !== 'available') throw new Error(queue.message);
      try {
        const record = queue.value.inspect(input.reference);
        if (record.status !== 'available') throw new Error(record.message);
        const target = record.value.delivery?.ready.connection.target;
        if (!target || record.value.digest !== input.digest) throw new Error('Original confirmed delivery target missing or changed.');
        const provider = await openFeedbackHistory({sourceId: input.copy, backend: target.backend, dataDirectory: input.copy, projectId: target.projectId});
        if (provider.status !== 'available') output = {state: 'unavailable', reason: provider.description};
        else try {output = compact(await queue.value.observe(input.reference, {target, lookup: async key => observeHistoryReceipt(provider.value, target, key)}));} finally {await provider.value.close();}
      } finally {await queue.value.close();}
    } else {
      if (!('plan' in input) || typeof input.plan !== 'string') throw new Error('Original plan path required.');
      const read = await inspectProductPlan({path: input.plan, limits: PRODUCT_LIMITS});
      if (read.status !== 'available') throw new Error(read.message);
      const record = read.value, target = record.target;
      if (!target || record.source.digest !== input.digest) throw new Error('Original plan changed or full original target missing.');
      const opened = await openFeedbackHistory({sourceId: input.copy, backend: target.backend, dataDirectory: input.copy, projectId: target.projectId});
      if (opened.status !== 'available') output = {state: 'unavailable', reason: opened.description};
      else {
        try {
          const extension = (['.review.json', '.registration.json', '.native.json'] as const).find(suffix => record.source.path.endsWith(suffix));
          if (!extension) throw new Error('Unrecognized original Editor plan family.');
          const intents = await openProductIntentHistory({directory: dirname(record.source.path), extension, target, limits: PRODUCT_LIMITS});
          if (intents.status !== 'available') throw new Error(intents.message);
          try {
            output = compact(await intents.value.observe(record.key.clientMutationId, {target, lookup: async key => observeHistoryReceipt(opened.value, target, key)}));
          } finally {await intents.value.close();}
        } finally {await opened.value.close();}
      }
    }
  } catch (error) {output = {state: 'unavailable', reason: error instanceof Error ? error.message : String(error)};}
  process.send?.(output, undefined, undefined, () => {clearTimeout(timer); process.disconnect();});
});
