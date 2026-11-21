import type {CssGap, CssLimits, CssStyleGroup} from './contracts.js';

/** Hard work/payload ceilings; callers may only reduce these. */
export const CSS_LIMITS: Readonly<CssLimits> = Object.freeze({tokens: 128, declarations: 512, elements: 512, stylesheets: 64, rules: 2048, valueLength: 2048});

/** Fixed longhand profile shared by observation and explicit preview validation. */
export const CSS_PROPERTY_GROUPS: Readonly<Record<CssStyleGroup, readonly string[]>> = Object.freeze({
  layout: Object.freeze(['display', 'position', 'visibility', 'box-sizing', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'top', 'right', 'bottom', 'left', 'overflow-x', 'overflow-y', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'justify-content', 'align-items', 'align-content', 'grid-template-columns', 'grid-template-rows', 'z-index', 'transform']),
  spacing: Object.freeze(['margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'row-gap', 'column-gap']),
  typography: Object.freeze(['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-decoration-line', 'text-decoration-color', 'text-decoration-style', 'white-space']),
  colors: Object.freeze(['color', 'background-color', 'opacity']),
  background: Object.freeze(['background-image', 'background-size', 'background-position-x', 'background-position-y', 'background-repeat', 'background-attachment', 'background-origin', 'background-clip']),
  borders: Object.freeze(['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color']),
  radius: Object.freeze(['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius']),
  shadow: Object.freeze(['box-shadow', 'text-shadow']),
  motion: Object.freeze(['transition-property','transition-duration','transition-delay','transition-timing-function','animation-name','animation-duration','animation-delay','animation-timing-function','animation-iteration-count','animation-direction','animation-fill-mode','animation-play-state']),
});


/** Curated shorthand membership shared by declaration and variable-usage observation. */
export const CSS_PROPERTY_SHORTHANDS: Readonly<Record<string, readonly string[]>> = (() => {
  const shorthands: Record<string, readonly string[]> = {
    margin: CSS_PROPERTY_GROUPS.spacing.filter(name => name.startsWith('margin-')),
    padding: CSS_PROPERTY_GROUPS.spacing.filter(name => name.startsWith('padding-')),
    gap: ['row-gap', 'column-gap'],
    border: CSS_PROPERTY_GROUPS.borders,
    'border-width': CSS_PROPERTY_GROUPS.borders.filter(name => name.endsWith('-width')),
    'border-style': CSS_PROPERTY_GROUPS.borders.filter(name => name.endsWith('-style')),
    'border-color': CSS_PROPERTY_GROUPS.borders.filter(name => name.endsWith('-color')),
    'border-radius': CSS_PROPERTY_GROUPS.radius,
    background: ['background-color', ...CSS_PROPERTY_GROUPS.background],
    font: ['font-family', 'font-size', 'font-style', 'font-weight', 'line-height'],
    'text-decoration': ['text-decoration-line', 'text-decoration-style', 'text-decoration-color'],
    flex: ['flex-grow', 'flex-shrink', 'flex-basis'],
    overflow: ['overflow-x', 'overflow-y'],
    transition: CSS_PROPERTY_GROUPS.motion.filter(name=>name.startsWith('transition-')),
    animation: CSS_PROPERTY_GROUPS.motion.filter(name=>name.startsWith('animation-')),
  };
  for (const side of ['top', 'right', 'bottom', 'left']) shorthands[`border-${side}`] = CSS_PROPERTY_GROUPS.borders.filter(name => name.startsWith(`border-${side}-`));
  return Object.freeze(shorthands);
})();

/** CSSOM keeps pending var() values on their shorthand while enumerated longhands are empty. */
export function declaredCssProperties(style: CSSStyleDeclaration): string[] {
  const declared = Array.from({length: Math.min(style.length, 4096)}, (_, index) => style.item(index));
  const names = new Set(declared);
  for (const [shorthand, members] of Object.entries(CSS_PROPERTY_SHORTHANDS)) {
    if (!names.has(shorthand) && style.getPropertyValue(shorthand) && members.some(property => names.has(property) && !style.getPropertyValue(property))) declared.push(shorthand);
  }
  return declared;
}

export function cssLimits(options: Partial<CssLimits> = {}): CssLimits {
  const result = {...CSS_LIMITS};
  for (const key of Object.keys(result) as (keyof CssLimits)[]) {
    const value = options[key] ?? CSS_LIMITS[key];
    if (!Number.isInteger(value) || value < 0) throw new TypeError(`Invalid CSS ${key} limit.`);
    result[key] = Math.min(value, CSS_LIMITS[key]);
  }
  return result;
}

export class CssGaps {
  readonly #items = new Map<string, CssGap>();
  add(message: string, code: CssGap['code'] = 'limit', href?: string): void {
    // Distinct inaccessible sheets are already bounded by CSS_LIMITS.stylesheets.
    this.#items.set(`${code}:${message}:${href ?? ''}`, {code, message, ...(href ? {href} : {})});
  }
  values(): CssGap[] { return [...this.#items.values()]; }
}

export function boundedCss(value: string, limit: number, gaps: CssGaps): string {
  if (value.length <= limit) return value;
  gaps.add(`CSS strings truncated at ${limit} characters.`);
  return value.slice(0, limit);
}

/** Keep CSS identifier case and escapes exactly as exposed by the browser. */
export function isCustomProperty(property: string): boolean { return property.startsWith('--') && property.length > 2; }
