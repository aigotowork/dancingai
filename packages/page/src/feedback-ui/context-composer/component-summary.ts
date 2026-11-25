/** @aiPurpose Project React selections into source location, component structure and props for feedback. */
import {formatContextStructure, formatContextState, type ComponentContext, type ContextStructure} from '@dancingai/inspection-contracts/context';
import type {SourceEvidence} from '@dancingai/api/feedback';
import {promptGap} from './prompt-gaps.js';
import {promptFields, promptRecord} from './prompt-values.js';

/** Coordinates from a captured component definition. */
type SourceLocation = {file: string; line: number; column?: number};
/** @aiPurpose Read the position from a recognized material payload. @aiUsage Do not infer missing coordinates. */
export function sourceLocation(value: unknown): SourceLocation | undefined {
  if (promptRecord(value) && typeof value.file === 'string' && typeof value.line === 'number') {
    return {file: value.file, line: value.line, ...(typeof value.column === 'number' ? {column: value.column} : {})};
  }
}
const position = (file: string, line: number, column?: number) => `${file}:${line}${column === undefined ? '' : ':' + column}`;

/** @aiPurpose Name the coordinate type without guessing missing or mapped source. @aiUsage Pass only observed evidence. */
export function sourceSummary(source?: SourceLocation, evidence?: SourceEvidence): string {
  const original = source ?? (evidence?.kind === 'original' ? evidence.location : undefined);
  if (original) return `Original source: ${position(original.file, original.line, original.column)}`;
  if (evidence?.kind === 'generated') return `Generated source: ${position(evidence.script, evidence.line, evidence.column)}`;
  return 'Source: not provided';
}

export function componentPropsSummary(props: unknown): string {
  if (props === undefined) return 'Props: not provided';
  const values = promptRecord(props) ? Object.fromEntries(Object.entries(props).filter(([key]) => !key.startsWith('data-dancingai-') && !key.startsWith('__dancingai'))) : props;
  const text = promptFields(values);
  return `Props: ${text.length > 800 ? text.slice(0, 790) + '…[omitted]' : text}`;
}

export function componentMaterialSummary(snapshot: ComponentContext, structure?: ContextStructure, evidence?: SourceEvidence): string {
  const source = snapshot.component.source ?? structure?.nodes.find(node => node.id === snapshot.component.id)?.source;
  const observed = structure ? formatContextStructure(structure) : '';
  const tree = observed.length > 1000 ? observed.slice(0, 990) + '…[omitted]' : observed;
  return [sourceSummary(source, evidence),
    componentPropsSummary(snapshot.props), componentStateSummary(snapshot), tree ? `Component structure:\n${tree}` : 'Component structure: not provided'].join('\n');
}

export function componentStateSummary(snapshot: ComponentContext): string {
  if (snapshot.state === undefined) {
    const failures = snapshot.gaps.filter(gap => /状态.*(?:失败|不可用)|(?:state|hooks?).*(?:failed|unavailable)/i.test(gap));
    return failures.length ? `State: unavailable (${failures.map(promptGap).join('; ').slice(0, 300)})` : 'State: not provided';
  }
  const state = snapshot.state;
  if (promptRecord(state) && !('status' in state || 'componentId' in state || 'hooks' in state || 'relatedGlobalState' in state)) return `State: ${promptFields(state).slice(0, 800)}`;
  return formatContextState({...snapshot, gaps: snapshot.gaps.map(promptGap)});
}
