/** @aiPurpose Present project inputs, validation and retained-draft retry with the shared product controls. */
import { useRef, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, RotateCcw, ShieldCheck } from 'lucide-react';
import { Button, Field } from '../ui';
import { createDemoService, scenarios, validateName, type Project, type ScenarioId } from './scenarios';

export interface CreateProjectFormProps {
  /** Named fixture; remount when changing it to reset the interaction. */
  scenario?: ScenarioId;
  /** Simulate a rejected first submission, then a successful retry. */
  failFirst?: boolean;
  onCreated?: (project: Project) => void;
}

/**
 * @aiPurpose Create a local demo project while preserving failed drafts and preventing duplicate requests.
 * @aiUsage Provide a named fixture and optionally observe creation; remount to reset the scene.
 */
export function CreateProjectForm({ scenario = 'default', failFirst = false, onCreated }: CreateProjectFormProps) {
  const fixture = scenarios[scenario];
  const [name, setName] = useState(fixture.name);
  const [state, setState] = useState(fixture.state);
  const [touched, setTouched] = useState(scenario === 'validation');
  const service = useRef(createDemoService(failFirst));
  const error = touched ? validateName(name) : '';
  const busy = state === 'submitting';
  async function submit() {
    setTouched(true);
    if (busy || validateName(name)) return;
    setState('submitting');
    try { const project = await service.current(name); setState('created'); onCreated?.(project); }
    catch { setState('request-error'); }
  }
  return <form className="create-form" onSubmit={event => { event.preventDefault(); void submit(); }} data-review-id="create-form" data-design-id="block.create" data-request-state={state} data-scenario={scenario}>
    <p className="create-form__intro">给下一个值得探索的方向，起个名字。</p>
    <Field id="project-name" name="projectName" label="项目名称" placeholder="比如：下一次产品发布" value={name} disabled={busy} onChange={e => { setName(e.target.value); if (state === 'created') setState('editing'); }} hint="2–60 个字符，之后随时可以调整" error={error} data-review-id="project-name" data-design-id="component.field" />
    <Field id="project-owner" label="负责人" value="我" readOnly />
    {state === 'request-error' && <div role="alert" className="request-feedback request-feedback--error" data-review-id="request-error"><AlertCircle size={17} aria-hidden="true" /><span>暂时无法创建，请重试。输入内容已保留。</span></div>}
    {state === 'created' && <div role="status" className="request-feedback request-feedback--success" data-review-id="created-message"><CheckCircle2 size={17} aria-hidden="true" /><span>项目已创建，可以继续规划工作。</span></div>}
    <div className="create-form__actions" data-review-id="create-actions"><Button tone="primary" type="submit" busy={busy} disabled={state === 'created'} onClick={event => { event.preventDefault(); void submit(); }} data-review-id="create-submit" data-design-id="component.button">{state === 'request-error' && <RotateCcw aria-hidden="true" />}{busy ? '创建中…' : state === 'request-error' ? '重新提交' : state === 'created' ? '创建完成' : '创建项目'}{state === 'editing' && <ArrowRight aria-hidden="true" />}</Button><span className="muted"><ShieldCheck aria-hidden="true" />本地演示，不连接生产服务</span></div>
  </form>;
}
