import type {CLICommandDescriptor} from '@dancingai/service-contract';
export function writeOutput(stream: {write(value: string): unknown}, value: string): Promise<void>;
export type CLIConnection = {client: unknown; close(): Promise<void>; prepareInput?(path: readonly string[], input: unknown): Promise<unknown>};
export type CLICommandBinding = CLICommandDescriptor & {
  options?: Record<string, {type: 'string' | 'boolean'}>;
  help?: string;
  execute?(context: {connection: CLIConnection; input: unknown; values: Record<string, string | boolean | undefined>; env: NodeJS.ProcessEnv;
    stdout: {write(value: string): unknown}; stderr: {write(value: string): unknown}; stdin?: AsyncIterable<string | Uint8Array>; signal?: AbortSignal}): Promise<number>;
};
export function readJSONInput(spec?: string, stdin?: AsyncIterable<string | Uint8Array>): Promise<Record<string, unknown>>;
export function commandHelp(commands: readonly CLICommandDescriptor[], executable?: string, prefix?: readonly string[], profile?: 'project'): string;
export function runContractCli(argv: readonly string[], options: {
  commands: readonly CLICommandBinding[];
  openConnection(values: Record<string, string | boolean | undefined>, env: NodeJS.ProcessEnv): Promise<{
    client: unknown; close(): Promise<void>; prepareInput?(path: readonly string[], input: unknown): Promise<unknown>;
  }>;
  env?: NodeJS.ProcessEnv; stdin?: AsyncIterable<string | Uint8Array>;
  stdout?: {write(value: string): unknown}; stderr?: {write(value: string): unknown};
  executable?: string; signal?: AbortSignal; profile?: 'project';
}): Promise<number>;
