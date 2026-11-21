export const COMPONENT_USE_SITE_ID_PATTERN = "^dus_[0-9a-f]{32}$";

const COMPONENT_USE_SITE_ID_RE = /^dus_[0-9a-f]{32}$/;

export function isComponentUseSiteId(value: unknown): value is string {
  return typeof value === "string" && COMPONENT_USE_SITE_ID_RE.test(value);
}
