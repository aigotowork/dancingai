/** @aiPurpose Explain independently observed transport and file effects without offering replay of an unresolved intent. */
import {Notice} from '@dancingai/ui';
import type {SharingAttempt} from './journal.js';
import {noEffect, saved} from './journal.js';
/** @aiPurpose Present the original command and each known step. @aiUsage Read-only; parents may offer new explicit work only when noEffect or saved proves its boundary. */
export function AttemptResult({attempt,busy}: {attempt?: SharingAttempt;busy:boolean}) {
  if(!attempt)return null;
  const result=attempt.result, success=saved(result), none=noEffect(result), unknown=!result || result.state==='unknown' || result.state==='returned'&&!result.result.ok&&result.result.effect==='unknown';
  const message=result?.state==='refused'?result.message:result?.state==='returned'&&!result.result.ok?result.result.error.message:undefined;
  const destination='destination' in attempt.input?attempt.input.destination:attempt.input.address;
  return <section aria-label="原操作结果"><Notice title={busy?'正在提交原操作':success?'本次操作已保存':none?'本次没有写入':unknown?'原操作结果未知':'本次部分完成'} tone={success?'success':'warning'} role="status">
    {message&&<p>{message}</p>}
    {result?.state==='returned'&&'steps' in result.result&&<ol>{result.result.steps.map((step,i)=><li key={i}>{step.kind==='asset'?'资料副本':'固定清单'}：{({saved:'已保存',none:'没有写入',unknown:'结果未知'})[step.effect]}<code>{step.address}</code>{step.error&&<span>{step.error.message}</span>}</li>)}</ol>}
    <p>{success?'原输入和结果已保留。':none?'可明确重新读取内容，核对后再发起新提交。':'原内容、目的位置和已知步骤已保留。不会重新分配目的或再次提交本次意图。'}</p>
    <details><summary>原操作位置与标识</summary><code>{destination}</code><code>{attempt.input.requestId}</code><p>原绑定 {attempt.scope.bindingId}</p></details>
  </Notice></section>;
}
