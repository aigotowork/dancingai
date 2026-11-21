#!/usr/bin/env node
/** @aiPurpose Own the explicit current/history focused process; imported entries are inert. */
import {parseWorkbenchLaunch, readWorkbenchConfiguration, WORKBENCH_HELP} from './focused/configuration.js';
import {openFocusedFeedbackWorkbench} from './focused/index.js';
/** @aiPurpose Await one listener through shutdown. @aiUsage No old configuration/provider fallback; signals are removed after disposal. */
export async function main(args: string[] = process.argv.slice(2)): Promise<number> {
  let stop: (() => void) | undefined;
  let host: Awaited<ReturnType<typeof openFocusedFeedbackWorkbench>> | undefined;
  try {
    const launch = parseWorkbenchLaunch(args);
    if ('help' in launch) {process.stdout.write(WORKBENCH_HELP + '\n'); return 0;}
    const configuration = await readWorkbenchConfiguration(launch);
    let interrupted = false;
    const signal = new Promise<void>(resolve => {stop = () => {interrupted = true; resolve();};});
    process.on('SIGINT', stop!); process.on('SIGTERM', stop!);
    host = await openFocusedFeedbackWorkbench(configuration);
    if (!interrupted) process.stdout.write(JSON.stringify({status: 'listening', address: host.address, instanceId: host.instanceId, pid: process.pid}) + '\n');
    await signal;
    await host.close();
    process.stdout.write(JSON.stringify({status: 'closed', drained: true, transportClosed: true}) + '\n');
    return 0;
  } catch (error) {process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n'); return 1;}
  finally {if (stop) {process.off('SIGINT', stop); process.off('SIGTERM', stop);} if (host) await host.close().catch(error => {process.stderr.write(String(error) + '\n');});}
}
if (import.meta.main) process.exitCode = await main();
