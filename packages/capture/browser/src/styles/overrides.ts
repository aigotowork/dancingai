import type {BrowserCssOptions, CssOverride, CssOverrideLease, CssOverrideResult} from './contracts.js';
import {CSS_LIMITS, CSS_PROPERTY_GROUPS, isCustomProperty} from './profile.js';
import {assertCssScope} from './scope.js';

interface InlineValue {value: string; priority: string}
interface OwnedOverride {before: InlineValue; applied: InlineValue}
const previewProperties = new Set(Object.values(CSS_PROPERTY_GROUPS).flat());
const same = (a: InlineValue, b: InlineValue) => a.value === b.value && a.priority === b.priority;

/** One explicit lease for one exact Element. Never saves or rewrites the entire style attribute. */
export function createCssOverrideLease(element: Element, options: BrowserCssOptions): CssOverrideLease {
  assertCssScope(options, element);
  const style = (element as HTMLElement | SVGElement).style;
  if (!style) throw new TypeError('CSS preview requires an Element with inline style support.');
  const owned = new Map<string, OwnedOverride>();
  let disposed = false;
  const read = (property: string): InlineValue => ({value: style.getPropertyValue(property), priority: style.getPropertyPriority(property)});
  const write = (property: string, value: InlineValue) => {
    if (value.value === '') style.removeProperty(property);
    else style.setProperty(property, value.value, value.priority);
  };
  function restore(): CssOverrideResult {
    const changed: string[] = [], preserved: string[] = [];
    for (const [property, entry] of owned) {
      if (same(read(property), entry.applied)) {write(property, entry.before); changed.push(property);}
      else preserved.push(property);
    }
    owned.clear();
    return {changed, preserved};
  }
  return {
    get disposed() { return disposed; },
    apply(overrides: readonly CssOverride[]): CssOverrideResult {
      if (disposed) throw new Error('CSS override lease is disposed.');
      assertCssScope(options, element);
      if (!Array.isArray(overrides) || overrides.length > 64) throw new TypeError('CSS preview accepts at most 64 overrides per apply.');
      const scratch = options.document.createElement('span').style;
      const values = new Map<string, InlineValue>();
      for (const override of overrides) {
        if (!override || typeof override.property !== 'string' || typeof override.value !== 'string') throw new TypeError('Invalid CSS override.');
        const property = isCustomProperty(override.property) ? override.property : override.property.toLowerCase();
        const priority = override.priority ?? '';
        if (property.length > 256 || (!isCustomProperty(property) && !previewProperties.has(property)) || values.has(property) || !override.value.trim() || override.value.length > CSS_LIMITS.valueLength || (priority !== '' && priority !== 'important')) throw new TypeError('CSS preview requires unique curated longhands or custom properties with bounded valid values.');
        scratch.cssText = '';
        scratch.setProperty(property, override.value, priority);
        // Reject shorthand expansion and invalid/injected declarations before touching the page.
        if (scratch.length !== 1 || scratch.item(0) !== property || scratch.getPropertyValue(property) === '' || scratch.getPropertyPriority(property) !== priority) throw new TypeError(`Invalid CSS preview value or shorthand: ${property}.`);
        values.set(property, {value: scratch.getPropertyValue(property), priority});
      }
      if (new Set([...owned.keys(), ...values.keys()]).size > 128) throw new TypeError('CSS preview owns at most 128 properties per lease.');
      const currentValues = new Map<string, InlineValue>();
      for (const property of values.keys()) {
        const current = read(property);
        if (current.value.length > CSS_LIMITS.valueLength) throw new TypeError('CSS preview cannot retain an oversized original inline value.');
        currentValues.set(property, current);
      }
      assertCssScope(options, element);
      const changed: string[] = [], preserved: string[] = [];
      for (const [property, value] of values) {
        const current = currentValues.get(property)!, previous = owned.get(property);
        const concurrent = previous && !same(current, previous.applied);
        if (concurrent) preserved.push(property);
        const before = previous && !concurrent ? previous.before : current;
        write(property, value);
        owned.set(property, {before, applied: read(property)});
        changed.push(property);
      }
      return {changed, preserved};
    },
    reset() {
      if (disposed) return {changed: [], preserved: []};
      return restore();
    },
    dispose() {
      if (disposed) return {changed: [], preserved: []};
      disposed = true;
      return restore();
    },
  };
}
