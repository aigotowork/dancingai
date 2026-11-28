import {usePageIds} from '../../../automation.js';
import {navigateInspectionTabs} from '../../../context-workspace/tab-keyboard.js';
/** One selected subject, three tasks; switching tasks never replays effects or discards a pending result. */
import {useState, type ReactNode} from 'react';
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
  const pageId = usePageIds();
  const ids = (name: string) => pageId(`runtime-task-${name}`);
  const [task, setTask] = useState<Task>(facts ? 'facts' : 'checks');
  const [visited, setVisited] = useState<ReadonlySet<Task>>(() => new Set([task]));
  return <div {...ids("workspace")} className="dv-runtime-workspace">
    <nav {...ids("tabs")} className="dv-runtime-task-switch" role="tablist" aria-label="选中组件任务">
      {tasks.filter(([id]) => id !== 'facts' || facts).map(([id, label]) => <Button variant="quiet" role="tab" aria-selected={task===id} {...ids(`tab-${id}`)} tabIndex={task === id ? 0 : -1} onKeyDown={navigateInspectionTabs} key={id} disabled={id==='checks'&&!checks||id==='operations'&&!operations} title={id==='checks'&&!checks||id==='operations'&&!operations?'当前数据源未提供此能力':undefined} aria-pressed={task === id} aria-controls={ids(`panel-${id}`).id} onClick={() => {setTask(id); setVisited(previous => new Set([...previous, id]));}}>{id==='facts'?<FileStack/>:id==='checks'?<ShieldCheck/>:<Play/>}{label}</Button>)}
    </nav>
    <div className="dv-runtime-task-body">
      {facts && <div {...ids("panel-facts")} hidden={task !== 'facts'} role="tabpanel" aria-labelledby={ids("tab-facts").id} aria-label="组件资料">
        {facts}
      </div>}
      <div {...ids("panel-checks")} hidden={task !== 'checks'} role="tabpanel" aria-labelledby={ids("tab-checks").id}>{visited.has('checks') && checks}</div>
      <div {...ids("panel-operations")} hidden={task !== 'operations'} role="tabpanel" aria-labelledby={ids("tab-operations").id}>{visited.has('operations') && operations}</div>
    </div>
  </div>;
}
