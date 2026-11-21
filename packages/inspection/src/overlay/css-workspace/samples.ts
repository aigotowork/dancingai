/** Bounded visual meanings rendered only in owned tool nodes, never on the subject. */
import type {CssWorkspaceRow} from './contracts.js';
import {scalar} from './values.js';
import {createVisualSample, type CssSampleKind, type CssValueSample, type CssValueSampleOptions} from './visual/previews.js';
export type {CssValueSample, CssValueSampleOptions} from './visual/previews.js';

function sampleKind(property:string):CssSampleKind|undefined {
  if(['font-family','font-size','font-weight','font-style','line-height','letter-spacing','text-align'].includes(property))return 'font';
  if(/^border-.*-radius$/.test(property)||property==='border-radius')return 'radius';
  if(/^border(?:-|$)/.test(property))return 'border';
  if(/^(margin|padding)(-|$)|^(row|column)-gap$/.test(property))return 'spacing';
  if(property==='display'||/^(flex-|align-|justify-|grid-template-)/.test(property))return 'layout';
  if(/^(transition|animation)-/.test(property))return 'motion';
  return;
}
/** Structured usages determine variable meaning; context is reread on every update. */
export function createValueSample(document:Document,row:CssWorkspaceRow,context:()=>readonly CssWorkspaceRow[]=()=>[row],options:CssValueSampleOptions={}):CssValueSample|undefined {
  const properties=row.name.startsWith('--')?[...new Set(row.usedBy??[])]:[row.name];
  const kinds=[...new Set(properties.map(sampleKind).filter((kind):kind is CssSampleKind=>!!kind))];
  let kind=kinds.length===1?kinds[0]:undefined,property=properties.find(item=>sampleKind(item)===kind)??row.name;
  if(!kind&&scalar(row.value)?.unit){kind='spacing';property='width';}
  return kind?createVisualSample(document,row,kind,property,context,options):undefined;
}
