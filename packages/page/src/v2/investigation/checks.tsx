/** Explicit audits, readable findings and confirmed canonical promotion keep one native authority. */
import {Button, Input, Select} from '@dancingai/ui';
import {useEffect, useRef, useState} from 'react';
import type {AuditFinding, AuditRunListResult, RunComponentAuditResult, RunPageAuditResult} from '@dancingai/inspection-contracts/protocol';
import type {AuditPromotionSelection} from '../../inspection-ui/workspace/audits/index.js';
import type {PageV2TaskProps} from '../contracts.js';
import {createChecksController, type PromotionReceipt} from './checks-controller.js';
import {Resource, dataOf, errorText} from './shared.js';
import {ObservationStamp, RawValue, RuntimeDisclosure} from './presentation/values.js';

const severities = [['critical', '严重'], ['serious', '较严重'], ['moderate', '中等'], ['minor', '轻微']] as const;
type ChecksController = ReturnType<typeof createChecksController>;
type Confirmation = {runId: string; finding: AuditFinding};
export function PageChecks(props: PageV2TaskProps) {
  if (!props.scope.isCurrent()) return <p className="dv-warning">连接范围已失效，请重新连接。</p>;
  return <SelectedChecks key={`${props.scope.key}:${props.component?.id ?? 'page'}`} {...props}/>;
}
function SelectedChecks(props: PageV2TaskProps) {
  const {scope, component} = props;
  const [controller, setController] = useState<ChecksController | null>(null);
  const [, redraw] = useState(0);
  const [runId, setRunId] = useState(''), [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [issueType, setIssueType] = useState<AuditPromotionSelection['issueType']>('manual_review');
  const [domain, setDomain] = useState<AuditPromotionSelection['domain']>('general');
  useEffect(() => {
    const owned = createChecksController(props);
    const unsubscribe = owned.subscribe(() => redraw(value => value + 1));
    setController(owned);
    return () => {unsubscribe(); owned.dispose();};
  }, [scope]);
  if (!controller) return <p role="status">正在准备检查视图…</p>;
  const state = controller.getState(), source = dataOf(state.insights.audit.resource);
  const loaded = source && 'findings' in source ? source : null;
  const busy = state.execution.status === 'pending' || state.promotionPending || state.insights.audit.resource.status === 'loading';
  const act = async (action: () => Promise<void>) => {
    if (!scope.isCurrent()) return;
    try {setError(''); await action();} catch (cause) {if (scope.isCurrent()) setError(errorText(cause));}
  };
  return <section className="dv-section dv-runtime-checks" aria-label="检查">
    <div className="dv-runtime-section-heading"><h3>检查</h3><small className="dv-muted">{component?.displayName??'当前页面'}</small></div>
    <div className="dv-runtime-check-actions">
      <Button variant="primary" disabled={busy || !component || !scope.capabilities.includes('run_component_audit')} onClick={() => {setConfirmation(null); void act(() => controller.run('component'));}}>检查此组件</Button>
      <Button disabled={busy || !scope.capabilities.includes('run_page_audit')} onClick={() => {setConfirmation(null); void act(() => controller.run('page'));}}>检查整个页面</Button>
    </div>
    {!component && <p className="dv-muted">选择已登记组件后可检查此组件。</p>}
    {!scope.capabilities.includes('run_page_audit') && <p className="dv-muted">当前运行时未提供整页检查。</p>}
    {component && !scope.capabilities.includes('run_component_audit') && <p className="dv-muted">当前运行时未提供组件检查。</p>}
    {error && <p className="dv-error" role="alert">{error}</p>}
    <CheckExecution state={state.execution} canCheckPage={scope.capabilities.includes('run_page_audit')} cancel={() => controller.cancelWait()}/>
    <RuntimeDisclosure className="dv-runtime-lookup" label="读取已有检查">
      <form onSubmit={event => {event.preventDefault(); setConfirmation(null); void act(() => controller.load(runId));}}>
        <label className="dv-field">读取已有检查 ID<Input value={runId} onChange={event => setRunId(event.target.value)} placeholder="检查 ID"/></label>
        <Button type="submit" disabled={busy || !runId.trim() || !scope.capabilities.includes('get_audit_run')}>读取已有结果</Button>
      </form>
      {!scope.capabilities.includes('get_audit_run') && <p className="dv-muted">当前运行时未提供保留结果读取。</p>}
    </RuntimeDisclosure>
    {state.insights.audit.resource.status !== 'idle' && <Resource value={state.insights.audit.resource}>{result => 'findings' in result ?
      <CheckFindings result={result} controller={controller} props={props} busy={busy} confirm={finding => {setIssueType('manual_review'); setDomain(finding.taxonomy?.domain ?? 'general'); setConfirmation({runId: result.run.id, finding});}}/> :
      <p className="dv-warning">{result.status === 'not-found' ? '原检查已过期或不存在，请显式开始新检查。' : `结果不可用：${result.reason}`}</p>
    }</Resource>}
    {state.execution.status === 'idle' && state.insights.audit.resource.status === 'idle' && <div className="dv-runtime-empty"><strong>尚无检查结果</strong><span>选择组件或页面范围，开始一次检查</span></div>}
    {loaded && !scope.capabilities.includes('promote_issue') && <p className="dv-muted">当前运行时未提供发现转化。</p>}
    {confirmation && loaded?.run.id === confirmation.runId && <PromotionConfirmation confirmation={confirmation} issueType={issueType} domain={domain} setIssueType={setIssueType} setDomain={setDomain} pending={state.promotionPending} busy={busy} cancel={() => setConfirmation(null)} submit={() => {
      const original = confirmation; setConfirmation(null);
      void act(() => controller.promote(original.runId, {origin: 'audit', findingId: original.finding.id, issueType, domain}));
    }}/>}
  </section>;
}
function CheckExecution({state, cancel, canCheckPage}: {state: ReturnType<ChecksController['getState']>['execution']; canCheckPage: boolean; cancel(): void}) {
  return <div aria-live="polite" className="dv-runtime-check-status">
    {state.status === 'pending' && <div className="dv-actions"><span>正在检查…</span><Button variant="quiet" onClick={cancel}>取消等待</Button></div>}
    {state.status === 'unknown' && <div className="dv-warning"><p>{state.message}</p><p>原请求：<code>{state.requestId}</code>。再次点击检查将开始一次新的采集。</p></div>}
    {state.status === 'ready' && ('run' in state.result ?
      <p className="dv-muted">采集已返回 · <ObservationStamp at={state.result.run.finishedAt ?? state.result.run.startedAt}/></p> :
      state.result.status === 'unavailable' ? <UnavailableCheck result={state.result} canCheckPage={canCheckPage}/> :
      <p className="dv-warning">{state.result.status === 'expired' || state.result.status === 'not-found' ? '原检查已过期或不存在' : '检查未完成'}：{state.result.status}{'reason' in state.result ? `（${state.result.reason}）` : ''}</p>)}
    {state.status === 'ready' && 'limitations' in state.result && <CheckLimitations items={state.result.limitations}/>}
  </div>;
}
function UnavailableCheck({result, canCheckPage}: {result: Extract<RunComponentAuditResult | RunPageAuditResult, {status: 'unavailable'}>; canCheckPage: boolean}) {
  const componentProjection = result.reason === 'projection-unavailable' && 'componentId' in result;
  return <div className="dv-runtime-unavailable" role="status">
    {componentProjection ? <><p className="dv-warning">组件范围不可用</p><p className="dv-muted">无法把检查结果可靠地归属到此组件。{canCheckPage && '可检查整个页面。'}</p></> : <p className="dv-warning">检查未完成：{result.status}（{result.reason}）</p>}
    <RawValue label="原生检查回执" value={result}/>
  </div>;
}
function CheckLimitations({items}: {items: readonly string[]}) {
  return items.length ? <RuntimeDisclosure className="dv-runtime-limitations" label={`检查限制 · ${items.length}`}><ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul></RuntimeDisclosure> : null;
}
function CheckFindings({result, controller, props, busy, confirm}: {result: AuditRunListResult; controller: ChecksController; props: PageV2TaskProps; busy: boolean; confirm(finding: AuditFinding): void}) {
  return <section className="dv-runtime-findings" aria-label="检查发现">
    <div className="dv-runtime-section-heading"><h3>检查发现 · {result.findings.length}</h3><ObservationStamp at={result.run.finishedAt ?? result.run.startedAt}/></div>
    <div className="dv-runtime-severity-summary" aria-label="发现严重程度">{severities.map(([severity, label]) => {
      const count = result.findings.filter(finding => finding.severity === severity).length;
      return count ? <span key={severity} data-severity={severity}>{label} <strong>{count}</strong></span> : null;
    })}</div>
    {!result.findings.length && <p>{result.truncated ? '本次返回未包含发现，但结果已截断，不能断言没有问题。' : result.run.status === 'completed' ? '检查完成，没有发现问题。' : `检查状态：${result.run.status}，尚无发现。`}</p>}
    {result.truncated && <p className="dv-warning">结果已截断：当前显示 {result.findings.length} / {result.run.findingCount}，不能视为完整检查。</p>}
    <CheckLimitations items={result.limitations}/>
    {severities.map(([severity, label]) => {
      const findings = result.findings.filter(item => item.severity === severity);
      return findings.length ? <section className="dv-runtime-finding-group" key={severity} aria-label={`${label}发现`}>
        <h4 className="dv-runtime-group-label">{label} · {findings.length}</h4>
        {findings.map(finding => <CheckFinding key={finding.id} finding={finding} receipt={controller.receipt(result.run.id, finding.id)} onOpen={props.onOpenIssue} select={props.onSelectComponent} confirm={() => confirm(finding)} disabled={busy || !!controller.receipt(result.run.id, finding.id) || result.run.status !== 'completed' || !['open', 'unreviewed'].includes(finding.status) || !props.scope.capabilities.includes('promote_issue')}/>)}
      </section> : null;
    })}
    <RawValue label="原检查与发现来源" value={result}/>
  </section>;
}
function CheckFinding({finding, receipt, onOpen, select, confirm, disabled}: {finding: AuditFinding; receipt: PromotionReceipt | undefined; onOpen: PageV2TaskProps['onOpenIssue']; select: PageV2TaskProps['onSelectComponent']; confirm(): void; disabled: boolean}) {
  const [selectionError, setSelectionError] = useState('');
  return <article className="dv-runtime-finding" data-severity={finding.severity}>
    <strong>{finding.title}</strong><p>{finding.description}</p>
    <p className="dv-runtime-finding-target">{finding.target?.type === 'component' ? <Button variant="quiet" onClick={() => {setSelectionError(''); void select(finding.target!.type === 'component' ? finding.target!.componentId : '').catch(error => setSelectionError(errorText(error)));}}>选择对象 · {finding.target.componentId}</Button> : finding.target?.type === 'selector' ? <code>{finding.target.selector}</code> : '页面级'}</p>
    {selectionError && <p className="dv-error" role="alert">{selectionError}</p>}
    <div className="dv-runtime-finding-meta"><code>{finding.ruleId}</code><span>{finding.status}</span><ObservationStamp at={finding.observedAt}/></div>
    <PromotionStatus receipt={receipt} onOpen={onOpen}/>
    <div className="dv-runtime-finding-actions"><Button variant="quiet" disabled={disabled} onClick={confirm}>转为反馈单…</Button><RawValue label="原始发现" value={finding}/></div>
  </article>;
}
function PromotionConfirmation({confirmation, issueType, domain, setIssueType, setDomain, pending, busy, cancel, submit}: {confirmation: Confirmation; issueType: AuditPromotionSelection['issueType']; domain: AuditPromotionSelection['domain']; setIssueType(value: AuditPromotionSelection['issueType']): void; setDomain(value: AuditPromotionSelection['domain']): void; pending: boolean; busy: boolean; cancel(): void; submit(): void}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {panel.current?.focus({preventScroll: true}); panel.current?.scrollIntoView?.({block: 'nearest'});}, [confirmation]);
  return <section ref={panel} tabIndex={-1} className="dv-runtime-confirmation" role="alertdialog" aria-label="确认转为反馈单">
    <h3>确认转为反馈单</h3><p><strong>{confirmation.finding.title}</strong></p>
    <p className="dv-note">保留原检查来源，写入反馈记录并打开实际反馈单。</p>
    <label className="dv-field">反馈类型<Select disabled={pending} value={issueType} onChange={event => setIssueType(event.target.value as AuditPromotionSelection['issueType'])}><option value="manual_review">人工复核</option><option value="visual_anomaly">视觉异常</option><option value="state_anomaly">状态异常</option></Select></label>
    {confirmation.finding.taxonomy ? <p>保留原分类：{confirmation.finding.taxonomy.domain}</p> : <label className="dv-field">问题领域<Select disabled={pending} value={domain} onChange={event => setDomain(event.target.value as AuditPromotionSelection['domain'])}>{(['general', 'visual', 'layout', 'interaction', 'content', 'logic', 'accessibility', 'performance', 'reliability', 'discoverability'] as const).map(value => <option key={value} value={value}>{value}</option>)}</Select></label>}
    <RawValue label="原检查来源" value={{runId: confirmation.runId, findingId: confirmation.finding.id, scope: confirmation.finding.scope}}/>
    <div className="dv-actions"><Button variant="primary" disabled={busy} onClick={submit}>确认转为反馈单</Button><Button disabled={pending} onClick={cancel}>取消</Button></div>
  </section>;
}
function PromotionStatus({receipt, onOpen}: {receipt: PromotionReceipt | undefined; onOpen: PageV2TaskProps['onOpenIssue']}) {
  if (!receipt) return null;
  if (receipt.status === 'created') return <p>已保存：<Button variant="quiet" onClick={() => onOpen(receipt.issue)}>{receipt.issue.id}</Button></p>;
  return <p className="dv-warning" role="status">{receipt.status === 'pending' ? '正在转为反馈单…' : receipt.message}</p>;
}
