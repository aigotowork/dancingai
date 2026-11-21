let fallbackSequence = 0;

export function createId(prefix = "id"): string {
  let value: string | undefined;

  try {
    const cryptoApi = globalThis.crypto;
    if (typeof cryptoApi?.randomUUID === "function") {
      value = cryptoApi.randomUUID().replaceAll("-", "");
    }
  } catch {
    // Some runtimes expose crypto without implementing randomUUID.
  }

  value ??= `${Date.now().toString(36)}${(++fallbackSequence).toString(36)}${Math.random().toString(36).slice(2, 10)}`;

  return `${prefix}_${value}`;
}
