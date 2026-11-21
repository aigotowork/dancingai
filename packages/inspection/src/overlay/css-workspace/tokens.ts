import {createIconButton} from '@dancingai/ui/dom';
import {Columns2, Rows3, Check, createElement} from 'lucide';
/** Prototype TokenControl composition supplied exclusively by observed values and native property semantics. */
import type {CssWorkspaceRow} from './contracts.js';
import {rowTool, scalar} from './values.js';
export function createTokenSelector(document: Document, row: CssWorkspaceRow, apply: (value: string) => Promise<void>, context: readonly CssWorkspaceRow[] = []): HTMLElement | undefined {
  const tool = rowTool(row), parsed = scalar(row.value), label = row.label ?? row.name;
  const root = document.createElement('div'); root.className = 'css-token-selector';
  const output = document.createElement('output'); output.textContent = row.value;
  function commit(value: string) {output.textContent = value; void apply(value);}
  function select(values: readonly string[], current: string, suffix: string) {
    const input = document.createElement('select'); input.className = 'hui-input hui-select'; input.setAttribute('aria-label', `${label}${suffix}`);
    for (const value of [...new Set([current,...values])]) {const option = document.createElement('option'); option.value = option.textContent = value; input.append(option);}
    input.value = current; input.addEventListener('change', () => commit(input.value)); return input;
  }
  const color = /^#[\da-f]{6}$/i.test(row.value);
  if (color) {
    root.classList.add('token-color-control');
    const native = document.createElement('label'); native.className = 'token-native-color';
    const input = document.createElement('input'); input.type = 'color'; input.value = row.value; input.setAttribute('aria-label', `选择 ${row.name}`);
    input.addEventListener('input', () => {output.textContent = input.value;}); input.addEventListener('change', () => commit(input.value)); native.append(input);
    const swatches = document.createElement('div'); swatches.className = 'token-swatches';
    // The palette comes from actual observed page colors, not the prototype's sample palette.
    for (const value of [...new Set(context.map(item => item.value).filter(value => /^#[\da-f]{6}$/i.test(value)))].slice(0,5)) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'token-swatch'; button.style.backgroundColor = value; button.setAttribute('aria-label', `${label}预设 ${value}`); button.setAttribute('aria-pressed', String(value.toLowerCase() === row.value.toLowerCase())); if(value.toLowerCase()===row.value.toLowerCase())button.append(document.importNode(createElement(Check,{width:11,height:11}),true)); button.addEventListener('click', () => commit(value)); swatches.append(button);
    }
    root.append(native,output,swatches);
  } else if (parsed && ['length','number'].includes(tool.kind)) {
    root.classList.add('token-range-control');
    const amount = Number(parsed.number), extent = Math.max(64,Math.abs(amount)*2), minimum = tool.min ?? (/size|padding|gap|radius/.test((row.usedBy ?? []).join(' ')) ? 0 : -extent), maximum = tool.max ?? extent;
    const glyph = document.createElement('span'); glyph.className = row.usedBy?.some(property => /font|line-height/.test(property)) ? 'font-size-glyph' : 'spacing-glyph';
    if (glyph.className === 'font-size-glyph') glyph.textContent = 'Aa'; else {const child = document.createElement('i'); glyph.append(child); glyph.style.setProperty('--spacing-preview', `${Math.min(12,Math.abs(amount)/4)}px`);}
    const input = document.createElement('input'); input.type = 'range'; input.min = String(minimum); input.max = String(maximum); input.step = String(tool.step ?? 1); input.value = parsed.number; input.setAttribute('aria-label', `选择 ${row.name}`);
    input.addEventListener('input', () => {input.setAttribute('aria-valuetext',input.value+parsed.unit);}); input.addEventListener('change', () => commit(input.value+parsed.unit));
    const values = [minimum,maximum,amount,...[4,8,12,14,16,18,20,24,28,32,40,48,56,64].filter(value => value>=minimum && value<=maximum)].sort((a,b)=>a-b).map(value => `${value}${parsed.unit}`);
    root.append(glyph,input,select(values,row.value,'预设'));
  } else if (row.usedBy?.includes('font-family')) {
    root.classList.add('token-font-control');
    root.append(select(['Georgia, serif','Arial, sans-serif','system-ui, sans-serif',...(row.declarations?.map(item=>item.value) ?? [])],row.value,'选择字体'));
  } else if (row.usedBy?.includes('grid-template-columns')) {
    root.classList.add('token-layout-control');
    const choices=[...new Set([row.value,...(row.declarations?.map(item=>item.value)??[]),'minmax(0, 1fr)'])];
    for(const value of choices.slice(0,4)) {const button=createIconButton(document,{label:`${label} · ${value}`,variant:'quiet',icon:document.importNode(createElement(value==='minmax(0, 1fr)'?Rows3:Columns2,{width:15,height:15}),true),onClick:()=>commit(value)});button.setAttribute('aria-pressed',String(row.value===value));root.append(button);}
  } else if (tool.kind === 'enum') {
    root.classList.add('token-layout-control'); root.append(select(tool.options ?? [],row.value,'选择布局'));
  } else {
    // Expressions and compound values remain lossless; the heading opens the native advanced editor.
    root.classList.add('token-expression-control'); root.append(output);
  }
  return root;
}
