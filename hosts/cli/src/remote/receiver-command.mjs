import {readJSONInput, writeOutput} from '@dancingai/cli';

/**
 * Register the explicit durable receiver mode. The selected adapter config is
 * consumed by the receiver composer; no Agent, workspace or state dir is inferred.
 */
export function receiverCommand({openReceiver} = {}) {
  return {
    operationId: 'receiver.run', path: ['receiver', 'run'], command: ['feedback', 'receive'],
    description: 'Persist current Feedback pages and dispatch through an explicitly configured Agent adapter.',
    inputSchema: {type: 'object', properties: {}, additionalProperties: false}, arguments: [],
    effect: 'write', permissions: ['feedback:read', 'agent:dispatch'],
    options: {'receiver-config': {type: 'string'}, once: {type: 'boolean'}, process: {type: 'boolean'}, 'interval-ms': {type: 'string'}},
    help: '    --receiver-config @FILE  Required explicit endpoint, space, target, workspace and state directory.\n' +
      '    --once  Read at most one finite page.\n' +
      '    --process  Process persisted work before pulling, then process the accepted page.\n' +
      '    --interval-ms N  Poll interval; default 2000 (DANCINGAI_RECEIVER_INTERVAL_MS).\n' +
      '    config.agent selects an explicit adapter and endpoint; target/workspace are required.\n' +
      '    Credentials come from the adapter tokenEnv; config and task text contain no token.',
    async execute({connection, values, stdin, signal, stdout, stderr, env}) {
      if (typeof openReceiver !== 'function') throw new TypeError('Durable receiver requires an explicit Agent adapter injection');
      if (typeof values['receiver-config'] !== 'string') throw new TypeError('--receiver-config @FILE is required');
      const config = connection.receiverConfiguration ?? await readJSONInput(values['receiver-config'], stdin);
      const interval = Number(values['interval-ms'] ?? env.DANCINGAI_RECEIVER_INTERVAL_MS ?? 2000);
      if (!Number.isSafeInteger(interval) || interval < 1 || interval > 2147483647) throw new TypeError('--interval-ms must be in 1..2147483647');
      signal?.throwIfAborted();
      const receiver = await openReceiver({client: connection.client, config, signal, env});
      const abort = () => {void receiver.close().catch(() => {});};
      signal?.addEventListener('abort', abort, {once: true});
      try {
        do {
          if (signal?.aborted) break;
          if (values.process) await receiver.processOnce();
          if (signal?.aborted) break;
          let full = false, result;
          try {
            result = await receiver.scanOnce();
          } catch (error) {
            if (error?.code !== 'RECEIVER_FULL') throw error;
            full = true;
            await writeOutput(stderr, JSON.stringify({code: 'RECEIVER_FULL', error: error.message}) + '\n');
          }
          if (!full) {
            if (values.process && !signal?.aborted) await receiver.processOnce();
            await writeOutput(stdout, JSON.stringify(result) + '\n');
          }
          if (values.once && full) return signal?.aborted ? 130 : 1;
          if (values.once || signal?.aborted) break;
          await new Promise(resolve => {
            const finish = () => {clearTimeout(timer); signal?.removeEventListener('abort', finish); resolve();};
            const timer = setTimeout(finish, interval);
            signal?.addEventListener('abort', finish, {once: true});
            if (signal?.aborted) finish();
          });
        } while (!signal?.aborted);
        return signal?.aborted ? 130 : 0;
      } finally {signal?.removeEventListener('abort', abort); await receiver.close();}
    },
  };
}
