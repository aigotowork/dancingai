import {createDisclosure} from '@dancingai/ui/dom';
import type {CssWorkspaceRow} from './contracts.js';
import {rowTool, scalar, type ValueTool} from './values.js';
import {createLayoutControl} from './visual/layout.js';
import {createEasingControl} from './visual/easing.js';

export function field(document:Document, label:string, control:HTMLElement): HTMLLabelElement {
  const element = document.createElement('label'); element.className = 'css-editor-field';
  const text = document.createElement('span'); text.textContent = label; control.setAttribute('aria-label',label); element.append(text,control); return element;
}
export function selectControl(document:Document, label:string, values:readonly string[], value:string, change:(value:string)=>void): HTMLSelectElement {
  const select = document.createElement('select'); select.className = 'hui-input hui-select'; select.setAttribute('aria-label',label);
  for (const item of [...new Set([value,...values])]) {const option = document.createElement('option'); option.value = item; const meanings:Record<string,string>={block:'块级',inline:'行内',flex:'弹性布局',grid:'网格布局',none:'无',auto:'自动',static:'静态',relative:'相对定位',absolute:'绝对定位',fixed:'固定定位',sticky:'粘滞定位',row:'横向',column:'纵向',wrap:'换行',nowrap:'不换行',center:'居中',stretch:'拉伸',solid:'实线',dashed:'虚线',dotted:'点线',cover:'覆盖',contain:'完整显示',running:'运行',paused:'暂停'};option.textContent = meanings[item]?`${meanings[item]} · ${item}`:item || '选择'; select.append(option);}
  select.value = value; select.addEventListener('change',()=>change(select.value)); return select;
}
/** Input events change a local draft only. Nothing in this module owns page mutation. */
export function valueControl(document:Document, row:CssWorkspaceRow, value:string, change:(value:string)=>void, tool:ValueTool = rowTool(row), registerCleanup?:(cleanup:()=>void)=>void, context?:()=>readonly CssWorkspaceRow[]): HTMLElement {
  const root = document.createElement('div'); root.className = 'css-value-control';
  if(tool.kind==='easing') root.append(createEasingControl(document,row.name,value,tool.options??[],change,registerCleanup));
  else if (tool.kind === 'enum') root.append(createLayoutControl(document,row.name,tool.options??[],value,change,registerCleanup,context) ?? selectControl(document,row.name,tool.options ?? [],value,change));
  else if (tool.kind === 'number' || tool.kind === 'length') {
    const parsed = scalar(value), keywords = tool.options ?? [];
    if(!tool.replacement&&!parsed&&!keywords.includes(value))return root;
    const number = document.createElement('input'); number.type = 'number'; number.className = 'hui-input'; number.setAttribute('aria-label',`${row.name} 数值`);
    number.step = String(tool.step ?? 'any'); if (tool.min !== undefined) number.min = String(tool.min); if (tool.max !== undefined) number.max = String(tool.max);
    number.value = parsed?.number ?? ''; number.placeholder = parsed ? '' : value;
    const allowedUnits = tool.kind === 'number' ? [''] : tool.units ?? ['px'];
    const unit = selectControl(document,`${row.name} 单位`,allowedUnits,parsed?.unit ?? allowedUnits[0]!,()=>write());
    const valid = () => Number.isFinite(number.valueAsNumber) && !number.validity.rangeUnderflow && !number.validity.rangeOverflow;
    function write() {if (valid()) {change(number.value + unit.value);syncRange(true);}}
    number.addEventListener('input',write); root.append(number); if (tool.kind === 'length') root.append(unit);
    if (keywords.length) root.append(selectControl(document,`${row.name} 关键字`,['',...keywords],'',next=>{if (next) {number.value = '';syncRange(false);change(next);}}));
    const drag = document.createElement('div');drag.className='css-scalar-drag';
    const range = document.createElement('input');range.type='range';range.className='css-scalar-range';range.step=String(tool.step??(tool.kind==='length' ? .1 : 1));range.setAttribute('aria-label',`${row.name} 滑块`);
    const expand = document.createElement('button');expand.type='button';expand.className='css-visual-demo-mode';expand.textContent='↔ ×2';expand.setAttribute('aria-label',`${row.name} 扩大拖动范围`);
    const bounds = document.createElement('div');bounds.className='css-scalar-bounds';const low=document.createElement('span'),high=document.createElement('span');bounds.append(low,high);
    let extent=0;
    function baseExtent() {
      if(unit.value==='%')return 100;
      if(unit.value==='s')return 5;
      if(unit.value==='ms')return 1000;
      if(['em','rem','lh','rlh','in','cm'].includes(unit.value))return 16;
      if(/^border-.*-width$/.test(row.name))return 16;
      if(row.name.endsWith('radius'))return 100;
      if(/^(?:flex-|line-height)/.test(row.name))return 4;
      return tool.kind==='length'?512:100;
    }
    function syncRange(resize:boolean) {
      const current=number.valueAsNumber;
      if(resize||!extent)extent=Math.max(baseExtent(),Number.isFinite(current)?Math.abs(current)*2:0);
      const minimum=tool.min??-extent,maximum=tool.max??extent;
      range.min=String(minimum);range.max=String(maximum);range.disabled=!valid();range.value=String(Number.isFinite(current)?current:minimum);
      range.setAttribute('aria-valuetext',number.value+unit.value);low.textContent=minimum+unit.value;high.textContent=maximum+unit.value;
      expand.hidden=tool.min!==undefined&&tool.max!==undefined;expand.disabled=range.disabled;
    }
    range.addEventListener('input',()=>{number.value=range.value;range.setAttribute('aria-valuetext',range.value+unit.value);change(range.value+unit.value);});
    expand.addEventListener('click',()=>{extent*=2;syncRange(false);});
    number.addEventListener('input',()=>syncRange(true));
    unit.addEventListener('change',()=>syncRange(true));
    syncRange(true);drag.append(range,expand,bounds);root.append(drag);
  }
  return root;
}
export function advancedControl(document:Document, row:CssWorkspaceRow, value:string, change:(value:string)=>void, priority:(value:''|'important')=>void): HTMLElement {
  const disclosure = createDisclosure(document,{summary:'原值 / 表达式',variant:'plain'});
  const input = document.createElement('textarea'); input.className = 'hui-input css-raw-value'; input.rows = 2; input.value = value; input.setAttribute('aria-label',`${row.name} 原值`);
  input.addEventListener('input',()=>change(input.value)); disclosure.content.append(input);
  const candidates = (row.declarations ?? []).filter(item => !item.property || item.property === row.name);
  if (candidates.length) {
    const select = selectControl(document,`${row.name} 声明候选`,['',...candidates.map((item,index)=>String(index))],'',value=>{const item=candidates[Number(value)];if(value!==''&&item){input.value=item.value;change(item.value);}});
    Array.from(select.options).forEach(option=>{option.textContent = option.value === '' ? '选择原声明候选' : `${candidates[Number(option.value)]!.source}: ${candidates[Number(option.value)]!.value}`;}); disclosure.content.append(select);
  }
  if (row.references?.length) {
    const refs = row.references.filter(item=>item.value !== '');
    const select = selectControl(document,`${row.name} 变量引用`,['',...refs.map(item=>item.property)],'',name=>{if(name){input.value=`var(${name})`;change(input.value);}});
    select.options[0]!.textContent = '选择变量引用'; disclosure.content.append(select);
  }
  const important = document.createElement('input'); important.type = 'checkbox'; important.checked = row.priority === 'important'; important.setAttribute('aria-label',`${row.name} !important`); important.addEventListener('change',()=>priority(important.checked?'important':''));
  const label = document.createElement('label');label.append(important,' !important');disclosure.content.append(label);
  if (rowTool(row).kind === 'raw' || /\b(?:var|calc|clamp|min|max)\(/.test(value) || /radius$/.test(row.name)&&!scalar(value)) disclosure.element.open = true;
  return disclosure.element;
}
