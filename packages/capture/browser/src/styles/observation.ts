import type {BrowserCssOptions, CssElementStyles, CssPropertyValue, CssStyleGroup} from './contracts.js';
import {boundedCss, CSS_PROPERTY_GROUPS, CSS_PROPERTY_SHORTHANDS, declaredCssProperties, CssGaps, cssLimits, isCustomProperty} from './profile.js';
import {assertCssScope, isCssTool} from './scope.js';

/** Reads the exact supplied HTML or runtime-associated Element, synchronously. */
export function readElementCss(element: Element, options: BrowserCssOptions): CssElementStyles {
  const win = assertCssScope(options, element), limits = cssLimits(options.limits), gaps = new CssGaps();
  const style = win.getComputedStyle(element);
  const groups = {} as Record<CssStyleGroup, CssPropertyValue[]>;
  for (const group of Object.keys(CSS_PROPERTY_GROUPS) as CssStyleGroup[]) {
    groups[group] = CSS_PROPERTY_GROUPS[group].map(property => ({property, value: boundedCss(style.getPropertyValue(property), limits.valueLength, gaps)}));
  }
  const customProperties: CssPropertyValue[] = [];
  for (let i = 0; i < Math.min(style.length, 4096); i++) {
    const property = style.item(i);
    if (!isCustomProperty(property)) continue;
    if (customProperties.length >= limits.tokens) {gaps.add(`Resolved custom properties truncated at ${limits.tokens}.`); break;}
    if (property.length > 256) {gaps.add('Custom-property names beyond 256 characters omitted.'); continue;}
    customProperties.push({property, value: boundedCss(style.getPropertyValue(property), limits.valueLength, gaps)});
  }
  if (style.length > 4096) gaps.add('Computed property enumeration truncated at 4096.');
  const declarations = readMatchedDeclarations(element, options, style, limits, gaps);
  customProperties.sort((a, b) => a.property.localeCompare(b.property));
  assertCssScope(options, element);
  return {kind: 'element-styles', capturedAt: new Date().toISOString(), tagName: element.localName, groups, customProperties, declarations, gaps: gaps.values()};
}

/** Matching is evidence only: conditional activity, specificity and inheritance are not inferred. */
function readMatchedDeclarations(element: Element, options: BrowserCssOptions, computed: CSSStyleDeclaration, limits: ReturnType<typeof cssLimits>, gaps: CssGaps): CssElementStyles['declarations'] {
  const declarations: Array<CssElementStyles['declarations'][number]> = [];
  const profile = new Set(Object.values(CSS_PROPERTY_GROUPS).flat());
  const clip = (value: string) => boundedCss(value, limits.valueLength, gaps);
  let visitedDeclarations = 0;
  function add(style: CSSStyleDeclaration, source: 'inline' | 'stylesheet', selector?: string, href?: string, conditions: readonly string[] = [], rulePath?: readonly number[]) {
    const declared = declaredCssProperties(style);
    for (const property of declared) {
      if (++visitedDeclarations > 16384) {gaps.add('Matched CSS declaration traversal truncated at 16384.'); return;}
      const properties = profile.has(property) || isCustomProperty(property) ? [property] : CSS_PROPERTY_SHORTHANDS[property];
      if (!properties || property.length > 256) continue;
      if (declarations.length >= limits.declarations) {gaps.add(`Matched CSS declarations truncated at ${limits.declarations}.`); return;}
      const value = clip(style.getPropertyValue(property));
      if (!value && !isCustomProperty(property)) continue;
      const references = variableNames(value, gaps).slice(0, limits.tokens)
        .map(name => ({property: name, value: clip(computed.getPropertyValue(name))}));
      declarations.push({property, properties, value, references, priority: style.getPropertyPriority(property) === 'important' ? 'important' : '', source,
        ...(selector ? {selector: clip(selector)} : {}), ...(href ? {href} : {}), ...(rulePath ? {rulePath} : {}), conditions});
    }
  }
  const inline = (element as HTMLElement | SVGElement).style;
  if (inline) add(inline, 'inline');
  let rules = 0, sheets = 0;
  const seen = new Set<CSSStyleSheet>();
  function sheet(sheet: CSSStyleSheet, inherited: readonly string[] = [], depth = 0) {
    if (seen.has(sheet)) return;
    seen.add(sheet);
    if (sheets++ >= limits.stylesheets) {gaps.add(`Matched stylesheets truncated at ${limits.stylesheets}.`); return;}
    if (sheet.ownerNode?.nodeType === 1 && isCssTool(sheet.ownerNode as Element, options)) return;
    let href: string | undefined;
    if (sheet.href) {const url = new URL(sheet.href, element.ownerDocument.baseURI); url.username = ''; url.password = ''; url.search = ''; url.hash = ''; href = clip(url.href);}
    const conditions = [...inherited, ...(sheet.disabled ? ['stylesheet disabled'] : []), ...(sheet.media.mediaText ? [`media: ${clip(sheet.media.mediaText)}`] : [])];
    try {visit(sheet.cssRules, conditions, href, [], depth);}
    catch {gaps.add('Matched stylesheet declarations inaccessible.', 'stylesheet-inaccessible', href);}
  }
  function visit(list: CSSRuleList, conditions: readonly string[], href: string | undefined, path: readonly number[], depth: number) {
    if (depth > 8) {gaps.add('Matched CSS rule nesting truncated at 8.'); return;}
    for (let i = 0; i < list.length; i++) {
      if (rules++ >= limits.rules) {gaps.add(`Matched CSS rules truncated at ${limits.rules}.`); return;}
      const rule = list[i]!, rulePath = [...path, i];
      if (rule.type === 7) continue;
      if (rule.type === 3) {
        const imported = rule as CSSImportRule;
        if (imported.styleSheet) sheet(imported.styleSheet, [...conditions, `import: ${clip(imported.cssText)}`], depth + 1);
        continue;
      }
      if ('selectorText' in rule && 'style' in rule) {
        const styled = rule as CSSStyleRule;
        try {if (element.matches(styled.selectorText)) add(styled.style, 'stylesheet', styled.selectorText, href, conditions, rulePath);}
        catch {gaps.add('A CSS selector could not be matched; its declarations were omitted.');}
      }
      if ('cssRules' in rule) {
        const group = rule as CSSGroupingRule & {conditionText?: string; name?: string};
        visit(group.cssRules, [...conditions, `${rule.constructor.name}: ${clip(group.conditionText ?? group.name ?? 'scope not evaluated')}`], href, rulePath, depth + 1);
      }
    }
  }
  const root = element.getRootNode() as Document | ShadowRoot;
  const ownedSheets = root.nodeType === 9 ? (root as Document).styleSheets : (root as ShadowRoot).styleSheets;
  for (const item of Array.from(ownedSheets ?? []).slice(0, limits.stylesheets + 1)) sheet(item);
  for (const item of Array.from(root.adoptedStyleSheets ?? []).slice(0, limits.stylesheets + 1)) sheet(item);
  return declarations;
}

/** Skip quoted strings/comments; only literal CSS var() references establish a relationship. */
export function variableNames(value: string, gaps: CssGaps): string[] {
  const names = new Set<string>();
  let quote = '';
  for (let index = 0; index < value.length; index++) {
    const character = value[index]!;
    if (character === '\\') {index++; continue;}
    if (quote) {if (character === quote) quote = ''; continue;}
    if (character === '"' || character === "'") {quote = character; continue;}
    if (character === '/' && value[index + 1] === '*') {const end = value.indexOf('*/', index + 2); index = end < 0 ? value.length : end + 1; continue;}
    if (value.slice(index, index + 4) !== 'var(' || (index > 0 && /[\w-]/.test(value[index - 1]!))) continue;
    const match = /^var\(\s*(--[\w\u0080-\uffff-]+)\s*(?=[,)])/.exec(value.slice(index));
    if (match) names.add(match[1]!);
    else gaps.add('An escaped or unsupported CSS variable reference could not be linked.');
  }
  return [...names];
}
