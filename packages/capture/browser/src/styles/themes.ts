import type {BrowserCssOptions, CssOverrideResult, CssThemeLease, CssThemeSetting} from './contracts.js';
import {assertCssScope} from './scope.js';

const themeAttribute = /^(?:data-theme|data-color-mode|data-color-scheme|data-bs-theme)$/;
const themeClass = /^(?:dark|light|theme-[\w-]+)$/;
const targetElement = (target: CssThemeSetting['target'], document: Document) => target === 'root' ? document.documentElement : document.body;

/** Conservative choices from simple selectors visited by the original bounded CSSOM scan. */
export class CssThemes {
  readonly #settings = new Map<string, {target: CssThemeSetting['target']; attribute: string; values: Set<string>}>();
  constructor(private readonly document: Document) {}
  add(selector: string): void {
    if (selector.length > 2048) return;
    for (const part of selector.split(',').slice(0, 32)) {
      const match = /^(html|:root|body)?(?:\.([\w-]+)|\[(data-[\w-]+)\s*=\s*["']?([\w-]+)["']?\])$/.exec(part.trim());
      if (!match) continue;
      const attribute = match[2] ? 'class' : match[3]!, value = match[2] ?? match[4]!;
      if ((attribute === 'class' ? !themeClass.test(value) : !themeAttribute.test(attribute)) || value.length > 128) continue;
      let target: CssThemeSetting['target'] = match[1] === 'body' ? 'body' : 'root';
      if (!match[1]) {
        const has = (element: Element | null) => attribute === 'class' ? Array.from(element?.classList ?? []).some(token => themeClass.test(token)) : element?.hasAttribute(attribute);
        if (!has(this.document.documentElement) && has(this.document.body)) target = 'body';
      }
      const id = `${target}:${attribute}`;
      let setting = this.#settings.get(id);
      if (!setting && this.#settings.size < 16) {setting = {target, attribute, values: new Set()}; this.#settings.set(id, setting);}
      if (setting && setting.values.size < 14) setting.values.add(value);
    }
  }
  values(): CssThemeSetting[] {
    return [...this.#settings].flatMap(([id, setting]) => {
      const element = targetElement(setting.target, this.document); if (!element) return [];
      const candidates = [...setting.values].sort();
      const value = setting.attribute === 'class' ? candidates.filter(token => element.classList.contains(token)).join(' ') : element.getAttribute(setting.attribute) ?? '';
      if (value.length > 128) return [];
      return [{id, target: setting.target, attribute: setting.attribute, value, values: [...new Set(['', ...candidates, value])]}];
    });
  }
}

/** Exact root/body preview; owns only observed theme attributes or class tokens. */
export function createCssThemeLease(settings: readonly CssThemeSetting[], options: BrowserCssOptions): CssThemeLease {
  assertCssScope(options);
  if (settings.length > 16) throw new TypeError('Theme preview accepts at most 16 settings.');
  const slots = new Map(settings.map(setting => {
    if (!['root', 'body'].includes(setting.target) || setting.id !== `${setting.target}:${setting.attribute}` ||
      (setting.attribute !== 'class' && !themeAttribute.test(setting.attribute)) || setting.values.length > 16 ||
      setting.values.some(value => typeof value !== 'string' || value.length > 128 || (setting.attribute === 'class' && value.split(' ').some(token => token && !themeClass.test(token))))) throw new TypeError('Invalid observed theme setting.');
    const element = targetElement(setting.target, options.document); if (!element) throw new Error('Original theme Element unavailable.');
    assertCssScope(options, element);
    const tokens = [...new Set(setting.values.flatMap(value => value.split(' ').filter(Boolean)))].sort();
    return [setting.id, {...setting, values: [...setting.values], element, tokens}] as const;
  }));
  type Slot = NonNullable<ReturnType<typeof slots.get>>;
  const read = (slot: Slot) => slot.attribute === 'class' ? slot.tokens.filter(token => slot.element.classList.contains(token)).join(' ') : slot.element.getAttribute(slot.attribute);
  const write = (slot: Slot, value: string | null, hadClass: boolean) => {
    if (slot.attribute === 'class') {
      const active = new Set(value?.split(' ').filter(Boolean));
      for (const token of slot.tokens) slot.element.classList.toggle(token, active.has(token));
      if (!hadClass && slot.element.classList.length === 0) slot.element.removeAttribute('class');
    } else if (value === null) slot.element.removeAttribute(slot.attribute);
    else slot.element.setAttribute(slot.attribute, value);
  };
  const owned = new Map<string, {slot: Slot; before: string | null; applied: string | null; hadClass: boolean}>();
  let disposed = false;
  function restore(): CssOverrideResult {
    const changed: string[] = [], preserved: string[] = [];
    for (const [id, entry] of owned) {
      if (read(entry.slot) === entry.applied) {write(entry.slot, entry.before, entry.hadClass); changed.push(id);}
      else preserved.push(id);
    }
    owned.clear(); return {changed, preserved};
  }
  return {
    apply(id, value) {
      if (disposed) throw new Error('Theme preview lease is disposed.');
      const slot = slots.get(id);
      if (!slot || !slot.values.includes(value)) throw new TypeError('Theme choice was not observed on this page.');
      assertCssScope(options, slot.element);
      if (targetElement(slot.target, options.document) !== slot.element) throw new Error('Original theme Element replaced.');
      const current = read(slot), previous = owned.get(id), concurrent = previous && current !== previous.applied;
      if (current !== null && current.length > 128) throw new Error('Original theme value exceeds preview bounds.');
      const before = previous && !concurrent ? previous.before : current;
      const hadClass = previous && !concurrent ? previous.hadClass : slot.element.hasAttribute('class');
      write(slot, value || (slot.attribute === 'class' ? '' : null), hadClass);
      owned.set(id, {slot, before, applied: read(slot), hadClass});
      return {changed: [id], preserved: concurrent ? [id] : []};
    },
    reset() {return disposed ? {changed: [], preserved: []} : restore();},
    dispose() {if (disposed) return {changed: [], preserved: []}; disposed = true; return restore();},
  };
}
