/** @aiPurpose Bound user-supplied reference images independently from sampled runtime evidence. */
export const REFERENCE_IMAGE_LIMITS = Object.freeze({ count: 4, bytesPerImage: 2 * 1024 * 1024, totalBytes: 6 * 1024 * 1024, dimension: 8192, pixels: 16 * 1024 * 1024 });

/** @aiPurpose Describe original user bytes without claiming capture facts. @aiUsage Lists and Issue records retain metadata only. */
export interface ReferenceImage {
  readonly id: string;
  readonly role: "user-reference";
  readonly name: string;
  readonly mediaType: "image/png" | "image/jpeg" | "image/webp";
  readonly byteLength: number;
  readonly width: number;
  readonly height: number;
}
/** @aiPurpose Freeze selected original bytes for one comment mutation. @aiUsage Never include drafts in default lists or Agent summaries. */
export interface ReferenceImageDraft extends ReferenceImage { readonly base64: string; }

const keys = ["id", "role", "name", "mediaType", "byteLength", "width", "height"];
const text = (value: unknown, max: number): value is string => typeof value === "string" && value.length > 0 && value.length <= max && value.trim() === value && !/[\u0000-\u001f]/.test(value);
const positive = (value: unknown, max: number): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= max;
function fields(value: unknown, draft: boolean): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false;
  const allowed = draft ? [...keys, "base64"] : keys;
  return Reflect.ownKeys(value).length === allowed.length && allowed.every(key => {
    const field = Object.getOwnPropertyDescriptor(value, key);
    return field?.enumerable && "value" in field && field.value !== undefined;
  });
}
/** @aiPurpose Validate bounded metadata or original base64 at an authority boundary. @aiUsage This checks encoding; the browser also decodes image pixels before draft admission. */
export function isReferenceImage(value: unknown, draft = false): value is ReferenceImage {
  try {
    if (!fields(value, draft) || !text(value.id, 128) || !text(value.name, 256) || value.role !== "user-reference" || !["image/png", "image/jpeg", "image/webp"].includes(value.mediaType as string) || !positive(value.byteLength, REFERENCE_IMAGE_LIMITS.bytesPerImage) || !positive(value.width, REFERENCE_IMAGE_LIMITS.dimension) || !positive(value.height, REFERENCE_IMAGE_LIMITS.dimension) || value.width * value.height > REFERENCE_IMAGE_LIMITS.pixels) return false;
    if (!draft) return true;
    if (typeof value.base64 !== "string" || value.base64.length !== 4 * Math.ceil(value.byteLength / 3) || !/^[A-Za-z0-9+/]*={0,2}$/.test(value.base64)) return false;
    const decoded = atob(value.base64);
    return decoded.length === value.byteLength && btoa(decoded) === value.base64;
  } catch { return false; }
}
/** @aiPurpose Validate finite unique image collections. @aiUsage An absent optional collection is represented by omission, never undefined at a wire boundary. */
export function isReferenceImages(value: unknown, drafts = false): value is readonly ReferenceImage[] {
  return Array.isArray(value) && value.length <= REFERENCE_IMAGE_LIMITS.count && value.every(item => isReferenceImage(item, drafts)) && new Set(value.map(item => item.id)).size === value.length && value.reduce((sum, item) => sum + item.byteLength, 0) <= REFERENCE_IMAGE_LIMITS.totalBytes;
}
/** @aiPurpose Validate original submission bytes. @aiUsage Apply before copying a frozen mutation. */
export function isReferenceImageDrafts(value: unknown): value is readonly ReferenceImageDraft[] { return isReferenceImages(value, true); }
/** @aiPurpose Remove byte payloads from retained public records. @aiUsage Preserve input order and exact metadata. */
export function referenceImageMetadata(value: ReferenceImage): ReferenceImage {
  const {id, role, name, mediaType, byteLength, width, height} = value;
  return {id, role, name, mediaType, byteLength, width, height};
}
