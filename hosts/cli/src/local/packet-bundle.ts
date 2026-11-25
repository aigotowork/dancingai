/** @aiPurpose Resolves the two Packet bundle routes at the Product process boundary without loading online state. */
import { isAbsolute } from "node:path";
import * as C from "@dancingai/feedback/history-model";
import type { ExportPacketBundleRequest, InspectPacketBundleRequest } from "@icomment/sources/cli";

/** @aiPurpose Declares the finite bundle options for the existing standard-library parser. @aiUsage Merge into Product options; validate route applicability and duplicate presence before effects. */
export const packetBundleOptions = {
  output: { type: "string" }, bundle: { type: "string" }, "max-bytes": { type: "string" },
  "allow-partial": { type: "boolean" }, "no-allow-partial": { type: "boolean" },
} as const;

/** @aiPurpose Keeps offline requests independent from online selectors. @aiUsage Only the export variant may load configuration and acquire a scoped Client. */
export type PacketBundleCommand =
  | { readonly kind: "inspect"; readonly request: InspectPacketBundleRequest }
  | { readonly kind: "export"; readonly request: ExportPacketBundleRequest; readonly configPath: string; readonly sessionPath: string; readonly historySource?: string };

/** @aiPurpose Validates explicit option presence and resolves default < ENV < CLI without IO. @aiUsage Supply actual parser option names so duplicates and inapplicable online selectors fail before any file operation. */
export function resolvePacketBundleCommand(kind: "export" | "inspect", values: Record<string, unknown>, names: readonly string[], env: NodeJS.ProcessEnv): PacketBundleCommand {
  const allowed = kind === "export" ? ["config", "session", "history-source", "packet", "output", "page-size", "max-bytes", "allow-partial", "no-allow-partial"] : ["bundle", "max-bytes"];
  const seen = new Set<string>();
  for (const name of names) {
    if (!allowed.includes(name)) throw new TypeError(`--${name} is not applicable to packet ${kind}`);
    if (seen.has(name)) throw new TypeError(`Duplicate --${name}`);
    seen.add(name);
  }
  const selected = (name: string, variable: string, fallback?: string): unknown => values[name] !== undefined ? values[name] : env[variable] !== undefined ? env[variable] : fallback;
  const maxBytes = integer(selected("max-bytes", "ICOMMENT_PACKET_MAX_BYTES", "67108864"), "--max-bytes / ICOMMENT_PACKET_MAX_BYTES", 67108864);
  if (kind === "inspect") return { kind, request: { bundleDirectory: absolute(selected("bundle", "ICOMMENT_PACKET_BUNDLE"), "--bundle / ICOMMENT_PACKET_BUNDLE"), maxBytes } };
  if (seen.has("allow-partial") && seen.has("no-allow-partial")) throw new TypeError("--allow-partial and --no-allow-partial are mutually exclusive");
  const allowPartial = seen.has("allow-partial") ? true : seen.has("no-allow-partial") ? false : boolean(env.ICOMMENT_EXPORT_ALLOW_PARTIAL ?? "false");
  const packet = text(selected("packet", "ICOMMENT_PACKET"), "--packet / ICOMMENT_PACKET");
  const source = selected('history-source', 'ICOMMENT_RECOVERY_HISTORY_SOURCE');
  return { kind, ...(source === undefined ? {} : {historySource: absolute(source, '--history-source / ICOMMENT_RECOVERY_HISTORY_SOURCE')}), configPath: absolute(selected("config", "ICOMMENT_CONFIG"), "--config / ICOMMENT_CONFIG"), sessionPath: absolute(selected("session", "ICOMMENT_SESSION"), "--session / ICOMMENT_SESSION"), request: {
    packetId: C.asPacketId(packet), outputDirectory: absolute(selected("output", "ICOMMENT_EXPORT_OUTPUT"), "--output / ICOMMENT_EXPORT_OUTPUT"), allowPartial,
    pageSize: integer(selected("page-size", "ICOMMENT_EXPORT_PAGE_SIZE", "50"), "--page-size / ICOMMENT_EXPORT_PAGE_SIZE", 500), maxBytes,
  } };
}

/** @aiPurpose Provides effect-free help for the two new routes. @aiUsage Render before resolving ENV, configuration, sessions or providers. */
export function packetBundleHelp(kind: "export" | "inspect"): string {
  const common = `  --max-bytes N  Total bundle bytes; default 67108864 (64 MiB), integer 1–67108864.\n  --help         Show help without reading files or opening providers.\nNew route settings: default < ENV < explicit CLI; no new config keys.\nUsage and ENV reference: hosts/cli/docs/local-cli.md\n`;
  if (kind === "inspect") return `dancingai local packet inspect — Verify and read a local fixed Packet bundle.\nUsage: dancingai local packet inspect --bundle ABSOLUTE_DIR [--max-bytes N] [--help]\n  --bundle DIR   Absolute bundle directory; required (or ICOMMENT_PACKET_BUNDLE).\n${common}Online --config/--session are inapplicable; online ENV selectors are ignored.\nExamples:\n  dancingai local packet inspect --bundle /tmp/packet-bundle\n  ICOMMENT_PACKET_BUNDLE=/tmp/packet-bundle dancingai local packet inspect --max-bytes 1048576\n`;
  return `dancingai local packet export — Export an existing fixed Packet without domain writes.\nUsage: dancingai local packet export --packet ID --output ABSOLUTE_DIR --config FILE --session INIT_PLAN [options]\n  --packet ID    Existing fixed Packet; required (or ICOMMENT_PACKET).\n  --output DIR   New absolute directory; required (or ICOMMENT_EXPORT_OUTPUT).\n  --allow-partial / --no-allow-partial  Preserve gaps / require complete; default false.\n  --page-size N  Slots per page; default 50, integer 1–500.\nInherited selectors (before or after command):\n  --config FILE  Absolute icomment.local/1 file; required (or ICOMMENT_CONFIG).\n  --session FILE Absolute original initialization plan; required (or ICOMMENT_SESSION).\n  --history-source DIR Closed provider copy; ICOMMENT_RECOVERY_HISTORY_SOURCE; default config.dataDir.\n${common}Examples:\n  dancingai local packet export --config /tmp/config.json --session /tmp/init.json --packet PACKET_ID --output /tmp/packet-complete\n  ICOMMENT_CONFIG=/tmp/config.json ICOMMENT_SESSION=/tmp/init.json dancingai local packet export --packet PACKET_ID --output /tmp/packet-partial --allow-partial\n`;
}

function text(value: unknown, label: string): string { if (typeof value !== "string" || !value.trim() || /[\u0000-\u001f]/.test(value)) throw new TypeError(`${label} requires nonempty text`); return value; }
function absolute(value: unknown, label: string): string { const path = text(value, label); if (!isAbsolute(path)) throw new TypeError(`${label} requires an absolute path`); return path; }
function integer(value: unknown, label: string, maximum: number): number { if (typeof value !== "string" || !/^[0-9]+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > maximum) throw new TypeError(`${label} must be an integer from 1 to ${maximum}`); return Number(value); }
function boolean(value: string): boolean { if (value !== "true" && value !== "false") throw new TypeError("ICOMMENT_EXPORT_ALLOW_PARTIAL must be true or false"); return value === "true"; }
