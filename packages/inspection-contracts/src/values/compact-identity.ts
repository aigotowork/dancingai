/** @aiPurpose Provide lossless, versioned-reference ID tokens without shortening identity entropy. */
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const prefixes = {
  i: "issue_",
  s: "session_",
  c: "component_",
  u: "dus_",
  p: "project_",
  a: "annotation_",
} as const;

/** @aiPurpose Compact a complete 128-bit opaque ID. @aiUsage Use inside a new versioned reference grammar; arbitrary IDs round-trip unchanged. */
export function compactOpaqueId(id: string): string {
  for (const [kind, prefix] of Object.entries(prefixes)) {
    if (id.startsWith(prefix) && /^[0-9a-f]{32}$/.test(id.slice(prefix.length))) {
      return `~${kind}${encodeHex(id.slice(prefix.length))}`;
    }
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) {
    return `~h${encodeHex(id.replaceAll("-", ""))}`;
  }
  return id.startsWith("~") ? `~${id}` : id;
}

/** @aiPurpose Resolve a whole compact token, never an ambiguous prefix. @aiUsage Apply only to the versioned compact grammar; undefined means malformed or incomplete. */
export function expandOpaqueId(reference: string): string | undefined {
  if (!reference.startsWith("~")) return reference;
  if (reference.startsWith("~~")) return reference.slice(1);
  const kind = reference[1];
  if (kind === undefined) return undefined;
  if (kind !== "h" && !Object.hasOwn(prefixes, kind)) return undefined;
  const encoded = reference.slice(2);
  if (!/^[A-Za-z0-9_-]{21}[AQgw]$/.test(encoded)) return undefined;
  let value = 0n;
  for (const character of encoded) value = (value << 6n) | BigInt(alphabet.indexOf(character));
  const hex = (value >> 4n).toString(16).padStart(32, "0");
  if (kind === "h")
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return `${prefixes[kind as keyof typeof prefixes]}${hex}`;
}

function encodeHex(hex: string): string {
  let value = BigInt(`0x${hex}`) << 4n;
  let encoded = "";
  for (let index = 0; index < 22; index++) {
    encoded = alphabet[Number(value & 63n)] + encoded;
    value >>= 6n;
  }
  return encoded;
}
