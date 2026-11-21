#!/usr/bin/env node
/** One executable for contract commands, local files and explicitly selected original history. */
import {realpathSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {runCli as runServiceCli} from './remote/cli.mjs';
const localCommands = new Set(['file', 'packet', 'project', 'review', 'list', 'annotation', 'thread', 'recover', 'import', 'inspect']);
export async function runCli(argv = process.argv.slice(2), options = {}) {
  if (argv[0] === 'local' || localCommands.has(argv[0])) {
    const {main} = await import('../dist/local/cli.js');
    return main(argv[0] === 'local' ? argv.slice(1) : argv);
  }
  const args = argv[0] === 'service' ? argv.slice(1) : argv;
  const result = await runServiceCli(args, options);
  if (!args.length || args.length === 1 && ['--help', '-h'].includes(args[0])) {
    (options.stdout ?? process.stdout).write('\nLocal files: dancingai file --help\nOriginal history: dancingai local --help\nLocal Workbench: pnpm workbench --config /absolute/config.json\nCompatibility: icomment uses the same local implementation.\n');
  }
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const stopping = new AbortController(), stop = () => stopping.abort();
  process.once('SIGINT', stop);
  try {process.exitCode = await runCli(process.argv.slice(2), {signal: stopping.signal});}
  catch (error) {process.stderr.write(String(error instanceof Error ? error.message : error) + '\n'); process.exitCode = 1;}
  finally {process.off('SIGINT', stop);}
}
