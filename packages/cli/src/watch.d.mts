import type {CLICommandDescriptor} from '@dancingai/service-contract';
import type {CLICommandBinding} from './command.mjs';

/** The API SDK loop is injected; this package does not acquire domain resources. */
export function currentWatchCommand(commands: readonly CLICommandDescriptor[], options: {
  loadWatch(): Promise<{watchCurrentFeedback(options: any): {done: Promise<void>; close(): Promise<void>}}>;
}): CLICommandBinding | undefined;
