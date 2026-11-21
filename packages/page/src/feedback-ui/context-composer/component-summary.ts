/** @aiPurpose Project React selections into source location, component structure and props for feedback. */
import {formatContextStructure, formatContextState, type ComponentContext, type ContextStructure} from '@dancingai/inspection-contracts/context';
import {promptFields, promptRecord} from './prompt-values.js';

export function componentPropsSummary(props: unknown): string {
  if (props === undefined) return 'Props：未提供';
  const values = promptRecord(props) ? Object.fromEntries(Object.entries(props).filter(([key]) => !key.startsWith('data-dancingai-') && !key.startsWith('__dancingai'))) : props;
  const text = promptFields(values);
  return `Props：${text.length > 800 ? text.slice(0, 790) + '…[已省略]' : text}`;
}

export function componentMaterialSummary(snapshot: ComponentContext, structure?: ContextStructure): string {
  const source = snapshot.component.source ?? structure?.nodes.find(node => node.id === snapshot.component.id)?.source;
  const observed = structure ? formatContextStructure(structure) : '';
  const tree = observed.length > 1000 ? observed.slice(0, 990) + '…[已省略]' : observed;
  return [source ? `源码：${source.file}:${source.line}${source.column === undefined ? '' : ':' + source.column}` : '源码：未提供',
    componentPropsSummary(snapshot.props), componentStateSummary(snapshot), tree ? `组件结构：\n${tree}` : '组件结构：未提供'].join('\n');
}

export function componentStateSummary(snapshot: ComponentContext): string {
  if (snapshot.state === undefined) {
    const failures = snapshot.gaps.filter(gap => /状态.*(?:失败|不可用)|(?:state|hooks?).*(?:failed|unavailable)/i.test(gap));
    return failures.length ? `状态：不可用（${failures.join('；').slice(0, 300)}）` : '状态：未提供';
  }
  const state = snapshot.state;
  if (promptRecord(state) && !('status' in state || 'componentId' in state || 'hooks' in state || 'relatedGlobalState' in state)) return `状态：${promptFields(state).slice(0, 800)}`;
  return formatContextState(snapshot);
}
