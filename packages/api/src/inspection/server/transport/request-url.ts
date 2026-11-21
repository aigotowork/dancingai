/** Preserve the supplied path spelling when matching native claims; queries stay separate. */
export function readCanonicalRequestUrl(value: string | undefined): URL | undefined {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("#")) return undefined;
  try {
    const url = new URL(value, "http://localhost");
    const path = value.split("?", 1)[0];
    return path === url.pathname ? url : undefined;
  } catch {
    return undefined;
  }
}
