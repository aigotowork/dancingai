/** Property semantics and lossless drafts. Projection never becomes an edit by itself. */
import type {CssWorkspaceObservation, CssWorkspaceRow} from './contracts.js';
export type ValueKind = 'length' | 'number' | 'enum' | 'color' | 'image' | 'easing' | 'raw';
export interface ValueTool {kind: ValueKind; options?: readonly string[]; min?: number; max?: number; step?: number; units?: readonly string[]; replacement?: boolean}
const enums: Record<string, readonly string[]> = {
  display: ['block','inline','inline-block','flex','inline-flex','grid','inline-grid','contents','none','table','list-item'],
  'animation-direction':['normal','reverse','alternate','alternate-reverse'],'animation-fill-mode':['none','forwards','backwards','both'],'animation-play-state':['running','paused'],
  position: ['static','relative','absolute','fixed','sticky'], visibility: ['visible','hidden','collapse'], 'box-sizing': ['content-box','border-box'],
  'overflow-x': ['visible','hidden','clip','scroll','auto'], 'overflow-y': ['visible','hidden','clip','scroll','auto'],
  'flex-direction': ['row','row-reverse','column','column-reverse'], 'flex-wrap': ['nowrap','wrap','wrap-reverse'],
  'justify-content': ['normal','start','end','center','space-between','space-around','space-evenly','flex-start','flex-end'],
  'align-items': ['normal','stretch','start','end','center','baseline','flex-start','flex-end'],
  'align-content': ['normal','stretch','start','end','center','space-between','space-around','space-evenly'],
  'font-style': ['normal','italic','oblique'], 'text-align': ['start','end','left','right','center','justify'],
  'text-transform': ['none','capitalize','uppercase','lowercase','full-width'], 'text-decoration-line': ['none','underline','overline','line-through'],
  'text-decoration-style': ['solid','double','dotted','dashed','wavy'], 'white-space': ['normal','nowrap','pre','pre-wrap','pre-line','break-spaces'],
  'background-repeat': ['repeat','no-repeat','repeat-x','repeat-y','space','round'], 'background-attachment': ['scroll','fixed','local'],
  'background-origin': ['padding-box','border-box','content-box'], 'background-clip': ['border-box','padding-box','content-box','text'],
};
export const borderStyles = ['none','hidden','solid','dashed','dotted','double','groove','ridge','inset','outset'] as const;
const units = ['px','%','em','rem','vw','vh','dvw','dvh','vmin','vmax','ch','ex','lh','rlh','cm','mm','in','pt','pc'];
export function propertyTool(property: string): ValueTool {
  if(property==='background-image')return {kind:'image'};
  if(property==='background-size')return {kind:'enum',options:['auto','cover','contain']};
  if(/^(?:animation|transition)-(?:duration|delay)$/.test(property))return {kind:'length',units:['s','ms'],step:.1,...property.endsWith('-duration')?{min:0}:{}};
  if(property==='animation-iteration-count')return {kind:'number',min:0,step:1,options:['infinite']};
  if(property.endsWith('-timing-function'))return {kind:'easing',options:['ease','linear','ease-in','ease-out','ease-in-out','step-start','step-end']};
  if(['margin','padding','gap','border-radius'].includes(property))return {kind:'length',units:['px','%','em','rem'],...property==='margin'?{}:{min:0}};
  if (property === 'color' || property.endsWith('-color')) return {kind:'color'};
  if (enums[property]) return {kind:'enum',options:enums[property]};
  if (/^border-(top|right|bottom|left)-style$/.test(property)) return {kind:'enum',options:borderStyles};
  if (property === 'opacity') return {kind:'number', min:0,max:1,step:.01};
  if (property === 'font-weight') return {kind:'number',min:1,max:1000,step:1,options:['normal','bold','bolder','lighter']};
  if (property === 'z-index') return {kind:'number',step:1,options:['auto']};
  if (/^flex-(grow|shrink)$/.test(property)) return {kind:'number',min:0,step:.1};
  if (/^(?:(?:min-|max-)?(?:width|height)|top|right|bottom|left|(?:margin|padding)-(?:top|right|bottom|left)|(?:row|column)-gap|font-size|line-height|letter-spacing|flex-basis|border-(?:top|right|bottom|left)-width|border-(?:top-left|top-right|bottom-right|bottom-left)-radius|background-position-[xy])$/.test(property)) {
    const negative = /^(?:margin-|top$|right$|bottom$|left$|letter-spacing$|background-position-)/.test(property);
    const keywords = /^(?:margin-|top$|right$|bottom$|left$)/.test(property) ? ['auto'] : /width|height|flex-basis/.test(property) ? property.startsWith('max-') ? ['none','min-content','max-content','fit-content','stretch'] : ['auto','min-content','max-content','fit-content','stretch',...property==='flex-basis'?['content']:[]] : /line-height|letter-spacing|gap$/.test(property) ? ['normal'] : /border-.*-width/.test(property) ? ['thin','medium','thick'] : [];
    return {kind:'length',units: property.endsWith('-radius') ? ['px','%'] : property === 'line-height' ? ['',...units] : /border-.*-width|letter-spacing/.test(property) ? units.filter(unit=>unit!=='%') : units,step:.1, ...(negative ? {} : {min:0}), options:keywords};
  }
  return {kind:'raw'};
}
export function rowTool(row: CssWorkspaceRow): ValueTool {
  if (!row.name.startsWith('--')) return propertyTool(row.name);
  const kinds = [...new Set((row.usedBy ?? []).map(name => propertyTool(name).kind))];
  return kinds.length === 1 && kinds[0] !== 'raw' ? propertyTool(row.usedBy![0]!) : {kind:'raw'};
}
/** Only one literal scalar is projected. Expressions and two-axis radii stay exact. */
export function scalar(value: string): {number: string; unit: string} | undefined {
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))([a-z%]*)$/i.exec(value.trim());
  return match ? {number:match[1]!,unit:match[2]!} : undefined;
}
export type EditValue = {property:string; value:string; priority:''|'important'};
export class CssDraft {
  readonly values = new Map<string, EditValue>();
  constructor(readonly rows: readonly CssWorkspaceRow[]) {}
  get(property: string): string {return this.values.get(property)?.value ?? this.rows.find(row => row.name === property)?.value ?? '';}
  set(property:string, value:string, priority?: ''|'important'): void {
    const original = this.rows.find(row => row.name === property);
    const next = {property,value,priority:priority ?? this.values.get(property)?.priority ?? original?.priority ?? ''};
    if (value === original?.value && next.priority === (original.priority ?? '')) this.values.delete(property);
    else this.values.set(property,next);
  }
  changes(): EditValue[] {return [...this.values.values()];}
}
export function editorRows(row: CssWorkspaceRow, observation: CssWorkspaceObservation): {kind:string; rows:readonly CssWorkspaceRow[]} {
  const all = observation.groups.flatMap(group => group.rows), name = row.name;
  const family = name.startsWith('margin-') ? 'margin' : name.startsWith('padding-') ? 'padding' : /^border-.*-radius$/.test(name) ? 'radius' : /^border-(top|right|bottom|left)-(width|style|color)$/.test(name) ? 'border' : name.startsWith('background-') && name !== 'background-color' ? 'background' : 'value';
  const rows = family === 'value' ? [row] : all.filter(item => family === 'border' ? /^border-(top|right|bottom|left)-(width|style|color)$/.test(item.name) : family === 'radius' ? /^border-.*-radius$/.test(item.name) : item.name.startsWith(`${family}-`) && item.name !== 'background-color');
  return {kind:family,rows};
}
