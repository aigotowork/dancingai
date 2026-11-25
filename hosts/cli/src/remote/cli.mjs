#!/usr/bin/env node
import {pathToFileURL} from 'node:url';
import {runContractCli} from '@dancingai/cli';
import {connectionOptions} from '@dancingai/cli/connection';
import {apiContract} from '@dancingai/api/contract';
import {projectFeedbackContract} from '@dancingai/api/feedback';
import {describeContract, projectCLI} from '@dancingai/service-contract';
import {currentWatchCommand} from './watch.mjs';
import {receiverCommand} from './receiver-command.mjs';
import {readJSONInput} from '@dancingai/cli';

/** The root and service command forms consume the same contract projection and connection factory. */
export async function runCli(argv = process.argv.slice(2), options = {}) {
  const commands = projectCLI(await describeContract({...apiContract, portable: {...apiContract.portable, feedback: projectFeedbackContract}}));
  const watch = currentWatchCommand(commands);
  if (watch) commands.push(watch);
  commands.push(receiverCommand({openReceiver: options.openReceiver ?? (async options => {
    const {openConfiguredFeedbackReceiver} = await import('./receiver/index.mjs');
    return openConfiguredFeedbackReceiver(options);
  })}));
  return runContractCli(argv, {...options, commands, openConnection: options.openConnection ?? (async (values, env) => {
    const receiverConfig = typeof values['receiver-config'] === 'string' ? await readJSONInput(values['receiver-config']) : undefined;
    const selected = receiverConfig?.endpoint && values.origin === undefined && values.endpoint === undefined ? {...values, endpoint: receiverConfig.endpoint} : values;
    const config = await connectionOptions(selected, env);
    const {openApiClient} = await import('@dancingai/api/sdk/node');
    const opened = await openApiClient({...config, ...(config.mode === 'remote' && options.signal ? {signal: options.signal} : {})});
    return receiverConfig ? {...opened, receiverConfiguration: receiverConfig} : opened;
  })});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stopping = new AbortController();
  const interrupt = () => stopping.abort();
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  runCli(undefined, {signal: stopping.signal}).then(code => {process.exitCode = code;}).catch(error => {
    process.stderr.write(JSON.stringify({error: error instanceof Error ? error.message : String(error), code: error?.code ?? 'CLI_ERROR',
      ...(error?.completed === undefined ? {} : {completed: error.completed}),
      ...(error?.originalRequest === undefined ? {} : {state: 'unknown', originalRequest: error.originalRequest})}) + '\n');
    process.exitCode = stopping.signal.aborted ? 130 : error?.code === 'EPIPE' ? 141 : 1;
  }).finally(() => {process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt);});
}
