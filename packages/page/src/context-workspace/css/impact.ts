/** Page-owned matching evidence and disposable geometry; never writes application styles. */
import type {BrowserCssOptions} from '@icomment/sources/browser';
import type {CssWorkspaceGroup} from '@dancingai/inspection/overlay';

function referencesIn(value: string): string[] {
  const literal = value.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
  return [...literal.matchAll(/\bvar\(\s*(--[\w-]+)\s*(?=[,)])/g)].map(match => match[1]!);
}

type Rule = {selector: string; references: string[]; variables: Array<{name: string; references: string[]}>};
export function cssMatchingRegions(options: BrowserCssOptions) {
  const {document} = options, view = document.defaultView!, rules: Rule[] = [], gaps: string[] = [];
  let visits = 0;
  const seen = new Set<CSSStyleSheet>();
  function sheet(sheet: CSSStyleSheet) {
    if (seen.has(sheet) || seen.size >= 64 || sheet.disabled) return;
    seen.add(sheet);
    if (sheet.ownerNode?.nodeType === 1) {const owner = sheet.ownerNode as Element; if (owner.matches('[data-hui-styles]') || options.isToolUiTarget?.(owner)) return;}
    if (sheet.media?.mediaText && !view.matchMedia(sheet.media.mediaText).matches) return;
    try {walk(sheet.cssRules, 0);} catch {gaps.push('部分样式表不可读，影响匹配不包含其声明。');}
  }
  function walk(list: CSSRuleList, depth: number) {
    if (depth > 8) return;
    for (const rule of Array.from(list)) {
      if (++visits > 4096) {gaps.push('影响匹配最多读取 4096 条规则。'); return;}
      if (rule.type === 3) {const imported = rule as CSSImportRule; if (imported.styleSheet) sheet(imported.styleSheet); continue;}
      if (rule.type === 7) continue;
      if ('selectorText' in rule && 'style' in rule) {
        const styled = rule as CSSStyleRule;
        const references: string[] = [], variables: Array<{name: string; references: string[]}> = [];
        for (let i = 0; i < styled.style.length; i++) {
          const property = styled.style[i]!, value = styled.style.getPropertyValue(property);
          const refs = referencesIn(value);
          if (property.startsWith('--')) variables.push({name: property, references: refs});
          else references.push(...refs);
        }
        rules.push({selector: styled.selectorText, references, variables});
      }
      if ('cssRules' in rule) {
        const group = rule as CSSGroupingRule & {conditionText?: string};
        if (rule.type === 4 && group.conditionText && !view.matchMedia(group.conditionText).matches) continue;
        if (rule.type === 12 && group.conditionText && !view.CSS.supports(group.conditionText)) continue;
        // Container and scope activity cannot be established by selector matching alone.
        if (['CSSContainerRule', 'CSSScopeRule', 'CSSStartingStyleRule'].includes(rule.constructor.name)) {gaps.push('影响匹配省略容器、scope 与 starting-style 条件规则。'); continue;}
        walk(group.cssRules, depth + 1);
      }
    }
  }
  for (const item of [...Array.from(document.styleSheets), ...Array.from(document.adoptedStyleSheets ?? [])]) sheet(item);
  function elements(selectors: readonly string[], token?: string) {
    const found = new Set<Element>();
    for (const selector of selectors) {
      try {for (const element of document.querySelectorAll(selector)) {
        if (!options.isToolUiTarget?.(element)) found.add(element);
        if (found.size >= 200) break;
      }} catch { /* Invalid, nested and pseudo-element selectors have no DOM region. */ }
      if (found.size >= 200) break;
    }
    if (token) for (const element of Array.from(document.querySelectorAll<HTMLElement>('[style]')).slice(0, 1000)) {
      if (!options.isToolUiTarget?.(element) && referencesIn(element.style.cssText).includes(token)) found.add(element);
    }
    return [...found].slice(0, 200);
  }
  function lease(selectors: readonly string[], token?: string) {
    const overlays: Array<{element: Element; overlay: HTMLElement}> = [];
    if (options.isPagePermitted()) for (const element of elements(selectors, token)) {
      const overlay = document.createElement('div'); overlay.dataset.dancingaiOverlayRoot = 'css-impact'; overlay.setAttribute('aria-hidden', 'true');
      overlay.style.cssText = 'position:fixed;pointer-events:none;z-index:2147482999;border:2px solid #b07be3;background:#bd91ec16;box-sizing:border-box';
      document.documentElement.append(overlay); overlays.push({element, overlay});
    }
    function paint() {for (const {element, overlay} of overlays) {
      const rect = element.getBoundingClientRect();
      Object.assign(overlay.style, {display: options.isPagePermitted() && element.isConnected && rect.width > 0 && rect.height > 0 ? 'block' : 'none', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`});
    }}
    paint(); view.addEventListener('scroll', paint, true); view.addEventListener('resize', paint);
    return {dispose() {view.removeEventListener('scroll', paint, true); view.removeEventListener('resize', paint); for (const {overlay} of overlays) overlay.remove();}};
  }
  const selectors = [...new Set(rules.filter(rule => rule.selector.includes('.')).map(rule => rule.selector))];
  const classes: CssWorkspaceGroup = {id: 'classes', label: '样式类', rows: selectors.slice(0, 200).map(selector => ({name: selector, label: `${elements([selector]).length} 个匹配区域`, value: '匹配区域', editable: false, impact: () => lease([selector]), details: ['当前 Document 的真实选择器匹配；不代表级联胜出。']}))};
  return {classes, gaps: [...new Set(gaps)], token(name: string) {
    const references = new Set([name]);
    for (let i = 0; i < 8; i++) {const before = references.size; for (const rule of rules) for (const variable of rule.variables) if (variable.references.some(ref => references.has(ref))) references.add(variable.name); if (references.size === before) break;}
    const selectors = rules.filter(rule => rule.references.some(ref => references.has(ref))).map(rule => rule.selector);
    return () => lease(selectors, name);
  }};
}
