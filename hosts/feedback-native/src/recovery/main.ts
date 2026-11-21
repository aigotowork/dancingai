/** @aiPurpose Run read-only recovery native stdio with explicit deployment authority and finite cleanup. */
import { readRecoveryConfiguration } from "./configuration.js";
import { createStdioChannel } from "../native/framing.js";
import { serveNativeRecovery } from "./host.js";
/** @aiPurpose Own one invocation without import-time effects. @aiUsage Chrome supplies origin; stdout carries frames only; SIGTERM stops admission and drains original work. */
export async function main(args = process.argv.slice(2)): Promise<void> {
  try {
    const [flag, path, origin, ...extra] = args;
    if (flag !== "--config" || !path || !origin || extra.length)
      throw new TypeError("Usage: recovery/main.js --config ABSOLUTE_CONFIG CHROME_EXTENSION_ORIGIN");
    const config = await readRecoveryConfiguration(path, origin);
    const channel = createStdioChannel(
      process.stdin,
      process.stdout,
      config.transport.maxPacketBytes,
      config.transport.partialTimeoutMs,
    );
    let deadline: ReturnType<typeof setTimeout> | undefined,
      cleaned = false;
    const stop = () => channel.close();
    channel.onClose(() => {
      deadline ??= setTimeout(() => process.exit(1), config.limits.closeTimeoutMs + 100);
    });
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    try {
      const result = await serveNativeRecovery(channel, config, origin);
      cleaned = result.ok;
      if (!result.ok) {
        process.stderr.write(result.error.message + "\n");
        process.exitCode = 1;
      }
    } finally {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      channel.close();
      if (deadline && cleaned) clearTimeout(deadline);
      process.stdin.destroy();
    }
  } catch (error) {
    process.stderr.write(`Native recovery host refused: ${String(error)}\n`);
    process.exitCode = 1;
    process.stdin.destroy();
  }
}
if (import.meta.main) await main();
