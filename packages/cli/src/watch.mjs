import {writeOutput} from './command.mjs';

/** Add current-state watch to a contract-derived catalogue; API policy stays in the injected SDK loop. */
export function currentWatchCommand(commands, {loadWatch} = {}) {
  const source = commands.find(command => command.path.join('.') === 'portable.feedback.observeCurrent');
  if (!source || typeof loadWatch !== 'function') return undefined;
  return {...source, command: ['feedback', 'watch'],
    description: 'Repeat current Annotation rounds as JSONL; printing is not durable receipt.',
    options: {'interval-ms': {type: 'string'}, 'backoff-max-ms': {type: 'string'}, jitter: {type: 'string'}},
    help: '    --interval-ms N  Idle interval; default 2000 (DANCINGAI_WATCH_INTERVAL_MS).\n' +
      '    --backoff-max-ms N  Read retry ceiling; default 30000 (DANCINGAI_WATCH_BACKOFF_MAX_MS).\n' +
      '    --jitter N  Retry jitter in [0,1]; default 0.2 (DANCINGAI_WATCH_JITTER).\n' +
      '    SIGINT cancels the actual read and waits for the admitted output/connection to drain. Exit 130; closed pipe 141.\n' +
      '    See README.md for current-state recovery limits and the separate durable receiver.',
    async execute({connection, input, values, env, stdout, stderr, signal}) {
      const {watchCurrentFeedback} = await loadWatch();
      const number = (key, variable, fallback) => {
        const raw = values[key] ?? env[variable];
        if (raw === undefined) return fallback;
        if (typeof raw !== 'string' || !raw.trim() || !Number.isFinite(Number(raw))) throw new TypeError('--' + key + ' must be a finite number');
        return Number(raw);
      };
      const watch = watchCurrentFeedback({client: connection.client, input, signal,
        idleMs: number('interval-ms', 'DANCINGAI_WATCH_INTERVAL_MS', 2000),
        retryMaxMs: number('backoff-max-ms', 'DANCINGAI_WATCH_BACKOFF_MAX_MS', 30000),
        jitter: number('jitter', 'DANCINGAI_WATCH_JITTER', 0.2),
        onPage: page => writeOutput(stdout, JSON.stringify(page) + '\n'),
        onDiagnostic: diagnostic => writeOutput(stderr, JSON.stringify(diagnostic.kind === 'transport-error'
          ? {kind: diagnostic.kind, code: diagnostic.error?.code ?? 'READ_FAILED', message: 'Current read failed; original scope is retained'}
          : diagnostic) + '\n'),
      });
      try {await watch.done; return signal?.aborted ? 130 : 0;}
      catch (error) {if (error?.code === 'EPIPE') return 141; throw error;}
      finally {await watch.close().catch(() => {});}
    },
  };
}
