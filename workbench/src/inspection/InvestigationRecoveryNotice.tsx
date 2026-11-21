import {useSyncExternalStore} from 'react';
import {Button} from '@dancingai/ui';
import type {InvestigationRecovery} from './investigation-recovery';

/** Original uncertain effects remain visible outside the selected Runtime, without retry authority. */
export function InvestigationRecoveryNotice({recovery}: {recovery: InvestigationRecovery}) {
  const records=useSyncExternalStore(recovery.subscribe,recovery.getState);
  return records.length ? <section className="service-operation-recovery" aria-label="Uncertain component operations"><h3>操作结果仍未知</h3>
    <p>原操作可能已执行。切换目标不会撤销效果，原输入不会重发。</p>
    {records.map(record=><article key={record.id}><p><strong>{record.componentName}</strong> · {record.operationId}</p><p>项目 {record.projectId} · Runtime {record.sessionId} · component {record.componentId} · attempt {record.attemptId}</p><p>{record.reason}</p>{record.request && <details><summary>原操作输入</summary><pre>{JSON.stringify(record.request,null,2)}</pre></details>}<Button onClick={()=>recovery.dismiss(record.id)}>关闭此未知结果提示</Button></article>)}
  </section> : null;
}
