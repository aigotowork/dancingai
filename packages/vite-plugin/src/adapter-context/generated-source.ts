import {
  isApplicationEntryModule,
  type ResolvedApplicationEntry,
  resolveApplicationEntry,
  validateApplicationEntryOption,
} from "../application-entry/root-relative-entry.js";

export const VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID =
  "virtual:dancingai-adapter-context-entry-lifecycle";
export const RESOLVED_VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID = `\0${VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID}`;

export type ResolvedAdapterContextEntry = ResolvedApplicationEntry;

export function validateAdapterContextEntryOption(value: unknown): void {
  validateApplicationEntryOption("adapterContextEntry", value);
}

export function resolveAdapterContextEntry(
  root: string,
  value: string,
): ResolvedAdapterContextEntry {
  return resolveApplicationEntry(root, "adapterContextEntry", value);
}

export function isAdapterContextEntryModule(
  entry: ResolvedAdapterContextEntry | undefined,
  id: string,
): boolean {
  return isApplicationEntryModule(entry, id);
}

export function createAdapterContextEntryLifecycleVirtualModule(): string {
  return [
    "let pruneHandler;",
    "export function setAdapterContextEntryPruneHandler(handler) {",
    "  if (typeof handler !== 'function') throw new TypeError('adapter context prune handler must be callable');",
    "  if (pruneHandler !== undefined) throw new Error('adapter context prune handler is already installed');",
    "  pruneHandler = handler;",
    "  let active = true;",
    "  return () => { if (!active) return; active = false; if (pruneHandler === handler) pruneHandler = undefined; };",
    "}",
    "export function notifyAdapterContextEntryPruned() { pruneHandler?.(); }",
    "",
  ].join("\n");
}
