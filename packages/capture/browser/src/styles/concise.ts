import type {CssPropertyValue} from './contracts.js';

// Property-specific initial values. Meaningful zeros such as size, inset, z-index,
// opacity and flex-shrink are deliberately retained, as is display:none.
const defaults: Readonly<Record<string, string>> = {
  'transition-property':'all','transition-duration':'0s','transition-delay':'0s','transition-timing-function':'ease','animation-name':'none','animation-duration':'0s','animation-delay':'0s','animation-timing-function':'ease','animation-iteration-count':'1','animation-direction':'normal','animation-fill-mode':'none','animation-play-state':'running',
  position: 'static', visibility: 'visible', 'box-sizing': 'content-box',
  width: 'auto', height: 'auto', 'min-width': 'auto', 'min-height': 'auto',
  'max-width': 'none', 'max-height': 'none', top: 'auto', right: 'auto', bottom: 'auto', left: 'auto',
  'overflow-x': 'visible', 'overflow-y': 'visible', 'flex-direction': 'row', 'flex-wrap': 'nowrap',
  'flex-grow': '0', 'flex-shrink': '1', 'flex-basis': 'auto', 'justify-content': 'normal',
  'align-items': 'normal', 'align-content': 'normal', 'grid-template-columns': 'none', 'grid-template-rows': 'none',
  'z-index': 'auto', transform: 'none', 'row-gap': 'normal', 'column-gap': 'normal',
  'font-style': 'normal', 'line-height': 'normal', 'letter-spacing': 'normal', 'text-align': 'start',
  'text-transform': 'none', 'text-decoration-line': 'none', 'white-space': 'normal', opacity: '1',
  'background-image': 'none', 'background-size': 'auto', 'background-position-x': '0%', 'background-position-y': '0%', 'background-repeat': 'repeat', 'background-attachment': 'scroll', 'background-origin': 'padding-box', 'background-clip': 'border-box',
  'background-color': 'rgba(0, 0, 0, 0)', 'box-shadow': 'none', 'text-shadow': 'none',
};
const zeroDefaults = /^(?:(?:margin|padding)-(?:top|right|bottom|left)|border-(?:top-left|top-right|bottom-right|bottom-left)-radius|(?:row|column)-gap)$/;
const zero = (value: string) => /^0(?:px|%|em|rem)?(?:\s+0(?:px|%|em|rem)?)?$/.test(value);

/** Project an existing observation; never recollect or discard its raw values. */
export function compactCssProperties(properties: readonly CssPropertyValue[]): readonly CssPropertyValue[] {
  const values = new Map(properties.map(row => [row.property, row.value.trim().toLowerCase()]));
  return properties.filter(row => {
    const value = row.value.trim().toLowerCase(), name = row.property;
    if (name.startsWith('--')) return true;
    if (!value || defaults[name] === value || (zeroDefaults.test(name) && zero(value))) return false;
    const border = /^border-(top|right|bottom|left)-(width|style|color)$/.exec(name);
    if (border) {
      const style = values.get(`border-${border[1]}-style`), width = values.get(`border-${border[1]}-width`);
      if (style === 'none' || style === 'hidden' || (width !== undefined && zero(width))) return false;
    }
    if ((name === 'text-decoration-color' || name === 'text-decoration-style') && values.get('text-decoration-line') === 'none') return false;
    return true;
  });
}
