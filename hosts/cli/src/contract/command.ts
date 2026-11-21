/** Compatibility service prefix delegates to the unified command implementation. */
export async function runServiceCommand(argv: readonly string[], signal: AbortSignal): Promise<number> {
  const {runCli} = await import('../../src/remote/cli.mjs');
  return runCli([...argv], {signal});
}
