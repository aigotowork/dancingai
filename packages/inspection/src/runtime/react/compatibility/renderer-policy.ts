/** @aiPurpose Admit browser-verified release lines while preserving mandatory layout checks. */
const SUPPORTED_RELEASE_LINES = new Set(["18.2", "18.3", "19.0", "19.1", "19.2", "19.3"]);
// Next 15.5.26 and 16.4.6 embed these exact renderers; other prereleases require their own browser gate.
const SUPPORTED_PRERELEASES = new Set(["19.2.0-canary-0bdb9206-20250818", "19.3.0-canary-278794d7-20261002"]);

/** @aiPurpose Check matching React DOM versions against the browser-tested release policy.
 * @aiUsage Renderer admission precedes the shared Fiber, Hook and operation probes. */
export function isSupportedReactDomVersion(
  version: unknown,
  reconcilerVersion: unknown,
): version is string {
  if (typeof version !== "string" || version !== reconcilerVersion) return false;
  if (SUPPORTED_PRERELEASES.has(version)) return true;
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  return (
    match !== null && match[0] === version && SUPPORTED_RELEASE_LINES.has(`${match[1]}.${match[2]}`)
  );
}
