import type {BrowserCssOptions, CssDeclaration, CssPageToken, CssPageTokens} from './contracts.js';
import {boundedCss, CSS_PROPERTY_SHORTHANDS, declaredCssProperties, CssGaps, cssLimits, isCustomProperty} from './profile.js';
import {assertCssScope, isCssTool} from './scope.js';
import {variableNames} from './observation.js';
import {CssThemes} from './themes.js';

/** Bounded page CSSOM/inline enumeration; declaration evidence never implies cascade victory. */
export function readPageCssTokens(options: BrowserCssOptions): CssPageTokens {
  const win = assertCssScope(options), doc = options.document, limits = cssLimits(options.limits), gaps = new CssGaps();
  const themes = new CssThemes(doc);
  const tokens = new Map<string, {name: string; rootValue?: string; declarations: CssDeclaration[]; usedBy: string[]}>();
  const clip = (value: string) => boundedCss(value, limits.valueLength, gaps);
  let declarations = 0, declarationVisits = 0, rules = 0, sheets = 0;
  const seenSheets = new Set<CSSStyleSheet>();
  function readableHref(value: string): string {
    const url = new URL(value, doc.baseURI);
    url.username = ''; url.password = ''; url.search = ''; url.hash = '';
    return clip(url.href);
  }
  function token(name: string) {
    if (!isCustomProperty(name)) return undefined;
    if (name.length > 256) {gaps.add('Custom-property names beyond 256 characters omitted.'); return undefined;}
    let result = tokens.get(name);
    if (!result && tokens.size < limits.tokens) {result = {name, declarations: [], usedBy: []}; tokens.set(name, result);}
    if (!result) gaps.add(`Page custom properties truncated at ${limits.tokens}.`);
    return result;
  }
  function readDeclarations(style: CSSStyleDeclaration, provenance: Omit<CssDeclaration, 'value' | 'priority'>) {
    for (const name of declaredCssProperties(style)) {
      if (++declarationVisits > 16384) {gaps.add('CSS declaration traversal truncated at 16384.'); break;}
      if (!isCustomProperty(name)) {
        for (const reference of variableNames(style.getPropertyValue(name), gaps)) {
          const usage = token(reference);
          for (const property of CSS_PROPERTY_SHORTHANDS[name] ?? [name]) {
            if (usage && !usage.usedBy.includes(property)) {if(usage.usedBy.length<32)usage.usedBy.push(property);else gaps.add('Observed custom-property usages truncated at 32 property names.');}
          }
        }
        continue;
      }
      if (declarations >= limits.declarations) {gaps.add(`Custom-property declarations truncated at ${limits.declarations}.`); break;}
      const target = token(name);
      if (!target) continue;
      target.declarations.push({...provenance, value: clip(style.getPropertyValue(name)), priority: style.getPropertyPriority(name) === 'important' ? 'important' : ''});
      declarations++;
    }
  }
  const root = doc.documentElement;
  if (!root) throw new Error('CSS Document has no documentElement.');
  const computed = win.getComputedStyle(root);
  for (let i = 0; i < Math.min(computed.length, 4096); i++) {
    const name = computed.item(i);
    if (isCustomProperty(name)) {
      const target = token(name);
      if (target) target.rootValue = clip(computed.getPropertyValue(name));
    }
  }
  if (computed.length > 4096) gaps.add('Computed property enumeration truncated at 4096.');
  // Count excluded nodes too; a filtered TreeWalker could scan unlimited rejected siblings.
  function nextElement(current: Element, descend: boolean): Element | null {
    if (descend && current.firstElementChild) return current.firstElementChild;
    for (let node: Element | null = current; node && node !== root; node = node.parentElement) {
      if (node.nextElementSibling) return node.nextElementSibling;
    }
    return null;
  }
  let element: Element | null = root, elements = 0;
  while (element && elements < limits.elements) {
    elements++;
    const excluded = isCssTool(element, options);
    if (!excluded) {
      const style = (element as HTMLElement | SVGElement).style;
      if (style) readDeclarations(style, {source: 'inline', selector: clip(element.localName + (element.id ? `#${win.CSS.escape(element.id)}` : '')), conditions: []});
      if (element.shadowRoot) gaps.add('Page token scan excludes shadow-tree declarations.', 'shadow-excluded');
    }
    element = nextElement(element, !excluded);
  }
  if (element) gaps.add(`Inline element traversal truncated at ${limits.elements}.`);
  function visitSheet(sheet: CSSStyleSheet, conditions: readonly string[], depth: number) {
    if (seenSheets.has(sheet)) return;
    seenSheets.add(sheet);
    if (sheets >= limits.stylesheets) {gaps.add(`Stylesheets truncated at ${limits.stylesheets}.`); return;}
    sheets++;
    if (sheet.ownerNode?.nodeType === 1 && isCssTool(sheet.ownerNode as Element, options)) return;
    const href = sheet.href ? readableHref(sheet.href) : undefined;
    const context = [...conditions];
    if (sheet.disabled) context.push('stylesheet disabled');
    if (sheet.media.mediaText) context.push(`media: ${clip(sheet.media.mediaText)}`);
    try {visitRules(sheet.cssRules, href, [], context, depth);}
    catch {gaps.add('Stylesheet declarations inaccessible.', 'stylesheet-inaccessible', href);}
  }
  function visitRules(list: CSSRuleList, href: string | undefined, path: readonly number[], conditions: readonly string[], depth: number) {
    if (depth > 8) {gaps.add('CSS rule nesting truncated at 8.'); return;}
    for (let i = 0; i < list.length; i++) {
      if (rules >= limits.rules) {gaps.add(`CSS rules truncated at ${limits.rules}.`); return;}
      rules++;
      const rule = list[i]!;
      const rulePath = [...path, i];
      if (rule.type === 3) {
        const imported = rule as CSSImportRule & {supportsText?: string | null; layerName?: string | null};
        const importHref = readableHref(imported.href);
        const context = [...conditions, `import: ${importHref}`];
        if (imported.supportsText) context.push(`supports: ${clip(imported.supportsText)}`);
        if (imported.layerName !== undefined && imported.layerName !== null) context.push(`layer: ${clip(imported.layerName)}`);
        if (imported.styleSheet) visitSheet(imported.styleSheet, context, depth + 1);
        else gaps.add('Imported stylesheet unavailable.', 'stylesheet-inaccessible', importHref);
        continue;
      }
      if (rule.type === 7) continue; // Keyframe selectors are not page declaration selectors.
      if ('selectorText' in rule && 'style' in rule) {
        const styled = rule as CSSStyleRule;
        if (conditions.every(condition => condition.startsWith('CSSLayer'))) themes.add(styled.selectorText);
        readDeclarations(styled.style, {source: 'stylesheet', selector: clip(styled.selectorText), ...(href ? {href} : {}), rulePath, conditions});
      }
      if ('cssRules' in rule) {
        const grouping = rule as CSSGroupingRule & {conditionText?: string; name?: string};
        const condition = `${rule.constructor.name}: ${grouping.conditionText ?? grouping.name ?? '(scope not evaluated)'}`;
        visitRules(grouping.cssRules, href, rulePath, [...conditions, clip(condition)], depth + 1);
      }
    }
  }
  for (let i = 0; i < Math.min(doc.styleSheets.length, limits.stylesheets + 1); i++) visitSheet(doc.styleSheets[i]!, [], 0);
  if (doc.styleSheets.length > limits.stylesheets) gaps.add(`Stylesheets truncated at ${limits.stylesheets}.`);
  const adopted = doc.adoptedStyleSheets;
  for (let i = 0; i < Math.min(adopted.length, limits.stylesheets + 1); i++) visitSheet(adopted[i]!, [], 0);
  if (adopted.length > limits.stylesheets) gaps.add(`Stylesheets truncated at ${limits.stylesheets}.`);
  // A token declared only on a descendant remains unclaimed at the root.
  for (const target of tokens.values()) {
    if (target.rootValue === undefined) {
      const value = computed.getPropertyValue(target.name);
      if (value !== '') target.rootValue = clip(value);
    }
  }
  assertCssScope(options);
  return {kind: 'page-tokens', capturedAt: new Date().toISOString(), resolvedOn: 'document-element', tokens: [...tokens.values()].sort((a: CssPageToken, b: CssPageToken) => a.name.localeCompare(b.name)), themes: themes.values(), gaps: gaps.values()};
}
