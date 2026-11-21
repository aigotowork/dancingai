import type {z} from 'zod';
export type ElementContext = z.infer<typeof import('./contract/schema.js').elementContextSchema>;
export type ComponentContext = z.infer<typeof import('./contract/schema.js').componentContextSchema>;
export type ComponentRenderedContent = z.infer<typeof import('./contract/schema.js').componentRenderedContentSchema>;
export type ContextSnapshot = z.infer<typeof import('./contract/schema.js').contextSnapshotSchema>;
export type ElementSummary = z.infer<typeof import('./contract/schema.js').elementSummarySchema>;
export type ElementAccessibility = z.infer<typeof import('./contract/schema.js').elementAccessibilitySchema>;
export type ContextJson = z.infer<typeof import('./contract/schema.js').contextJsonSchema>;
/** Non-value semantic attributes retained by bounded DOM capture. Form/editor values are excluded. */
export const ELEMENT_ACCESSIBILITY_ATTRIBUTES = ['role', 'title', 'alt', 'id', 'href', 'type', 'data-testid', 'data-component', 'data-section', 'aria-label', 'aria-labelledby', 'aria-describedby', 'aria-description', 'aria-details', 'aria-roledescription', 'aria-hidden', 'aria-disabled', 'aria-expanded', 'aria-checked', 'aria-pressed', 'aria-selected', 'aria-required', 'aria-readonly', 'aria-invalid', 'aria-busy', 'aria-live', 'aria-atomic', 'aria-relevant', 'aria-current', 'aria-haspopup', 'aria-controls', 'aria-owns', 'aria-level', 'aria-modal', 'aria-multiline', 'aria-multiselectable', 'aria-orientation', 'aria-autocomplete', 'aria-activedescendant', 'aria-errormessage'] as const;
/** Portable validation shared by acquisition and retention; it never normalizes retained facts. */
export function validElementAccessibilityAttribute(key: string, value: unknown): value is string {
  if (!(ELEMENT_ACCESSIBILITY_ATTRIBUTES as readonly string[]).includes(key) || typeof value !== 'string' || value.length > 512) return false;
  if (key === 'id' || key.startsWith('data-')) return value.length <= (key === 'id' ? 256 : 128) && /^[\p{L}\p{N}_.:/-]+$/u.test(value);
  if (key === 'type') return value.length <= 128 && /^[A-Za-z0-9][A-Za-z0-9+./-]*$/.test(value);
  if (key === 'href') {
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) return false;
      url.username = ''; url.password = ''; url.search = ''; url.hash = '';
      return url.href === value;
    } catch {return false;}
  }
  return true;
}
