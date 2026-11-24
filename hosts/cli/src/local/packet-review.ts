/** @aiPurpose Resolves offline Packet review options without acquiring configuration or providers. */
import { isAbsolute } from "node:path";
import { resolvePacketBundleCommand } from "./packet-bundle.js";
import type { PacketReviewRequest } from "../packet-review/index.js";

/** @aiPurpose Validates the finite review command. @aiUsage Pass actual option tokens; default < ENV < CLI, with no online selectors. */
export function resolvePacketReviewCommand(values: Record<string, unknown>, names: readonly string[], env: NodeJS.ProcessEnv): PacketReviewRequest {
  const seen = new Set<string>();
  for (const name of names) {
    if (!["bundle", "output", "max-bytes"].includes(name)) throw new TypeError("--" + name + " is not applicable to packet review");
    if (seen.has(name)) throw new TypeError("Duplicate --" + name);
    seen.add(name);
  }
  const bundle = resolvePacketBundleCommand("inspect", values, names.filter(name => name !== "output"), env);
  if (bundle.kind !== "inspect") throw new TypeError("Expected offline inspection");
  const outputFile = values.output !== undefined ? values.output : env.ICOMMENT_REVIEW_OUTPUT;
  if (typeof outputFile !== "string" || !outputFile.trim() || /[\u0000-\u001f]/.test(outputFile) || !isAbsolute(outputFile)) throw new TypeError("--output / ICOMMENT_REVIEW_OUTPUT requires an absolute new file");
  return { ...bundle.request, outputFile };
}

/** @aiPurpose Supplies effect-free help. @aiUsage Render before resolving ENV or reading any file. */
export const packetReviewHelp = [
  "dancingai local packet review — Create a local interactive review from a verified fixed Packet bundle.",
  "Usage: dancingai local packet review --bundle ABSOLUTE_DIR --output NEW_HTML_FILE [--max-bytes N] [--help]",
  "  --bundle DIR   Required absolute bundle (or ICOMMENT_PACKET_BUNDLE).",
  "  --output FILE  Required new absolute file (or ICOMMENT_REVIEW_OUTPUT); existing parent, outside bundle.",
  "  --max-bytes N  Input byte bound: 1–67108864, default 67108864 (or ICOMMENT_PACKET_MAX_BYTES).",
  "  --help         No file, configuration or provider acquisition.",
  "Default < ENV < CLI; no config keys. --config/--session inapplicable; online ENV ignored.",
  "Output is at most 128 MiB; existing destinations are never overwritten; browser is not launched.",
  "Exit: 0 complete; 2 verified partial; 1 refused/failure; 130 cancelled before publication.",
  "Examples:",
  "  dancingai local packet review --bundle /tmp/packet-bundle --output /tmp/review.html",
  "  ICOMMENT_PACKET_BUNDLE=/tmp/packet-bundle dancingai local packet review --output /tmp/review.html --max-bytes 1048576",
  "Usage: hosts/cli/docs/packet-review.md", "",
].join("\n");
