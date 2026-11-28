/** One selected subject, three tasks; switching tasks never replays effects or discards a pending result. */
import {useId, useState, type ReactNode} from 'react';
import {Button} from '@dancingai/ui';
import {FileStack,ShieldCheck,Play} from 'lucide-react';
import type {PageV2TaskProps} from '../../contracts.js';
import type {PageDesignContextOptions} from '../../../design-context/contracts.js';
import {RuntimeDesignReading} from '../../../design-context/reading.js';
import {StateDetails} from '../state.js';
import {PageChecks} from '../checks.js';
import {OperationDetails} from '../operations.js';
import {RuntimeDetails} from './runtime-details.js';

type Task = 'facts' | 'checks' | 'operations';
const tasks: readonly [Task, string][] = [['facts', '资料'], ['checks', '检查'], ['operations', '操作']];
export function RuntimeWorkspace({designContext, includeValues = true, ...props}: PageV2TaskProps & {designContext?: PageDesignContextOptions; includeValues?: boolean}) {
  const facts = <>{includeValues && <><RuntimeDetails scope={props.scope} componentId={props.component!.id}/><StateDetails {...props}/></>}{designContext&&<RuntimeDesignReading source={designContext} useSiteId={props.component!.useSiteId}/>}</>;
  return <RuntimeTaskWorkspace {...(includeValues || designContext ? {facts} : {})} checks={<PageChecks {...props}/>} operations={<OperationDetails {...props}/>}/>;
}
/** The same selected-object layout serves remote and browser-local providers. */
export function RuntimeTaskWorkspace({facts,checks,operations}: {facts?: ReactNode;checks?: ReactNode;operations?: ReactNode}) {
  const workspaceId = useId();
  const [task, setTask] = useState<Task>(facts ? 'facts' : 'checks');
  const [visited, setVisited] = useState<ReadonlySet<Task>>(() => new Set([task]));
  return <div className="dv-runtime-workspace">
    <nav className="dv-runtime-task-switch" role="tablist" aria-label="选中组件任务">
      {tasks.filter(([id]) => id !== 'facts' || facts).map(([id, label]) => <Button variant="quiet" role="tab" aria-selected={task===id} id={`${workspaceId}-tab-${id}`} key={id} disabled={id==='checks'&&!checks||id==='operations'&&!operations} title={id==='checks'&&!checks||id==='operations'&&!operations?'当前数据源未提供此能力':undefined} aria-pressed={task === id} aria-controls={`${workspaceId}-${id}`} onClick={() => {setTask(id); setVisited(previous => new Set([...previous, id]));}}>{id==='facts'?<FileStack/>:id==='checks'?<ShieldCheck/>:<Play/>}{label}</Button>)}
    </nav>
    <div className="dv-runtime-task-body">
      {facts && <div id={`${workspaceId}-facts`} hidden={task !== 'facts'} role="tabpanel" aria-labelledby={`${workspaceId}-tab-facts`} aria-label="组件资料">
        {facts}
      </div>}
      <div id={`${workspaceId}-checks`} hidden={task !== 'checks'} role="tabpanel" aria-labelledby={`${workspaceId}-tab-checks`}>{visited.has('checks') && checks}</div>
      <div id={`${workspaceId}-operations`} hidden={task !== 'operations'} role="tabpanel" aria-labelledby={`${workspaceId}-tab-operations`}>{visited.has('operations') && operations}</div>
    </div>
  </div>;
}
