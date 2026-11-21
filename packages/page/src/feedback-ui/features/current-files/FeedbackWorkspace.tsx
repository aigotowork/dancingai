/** @aiPurpose Compose feedback meaning, target, original materials and independent actions behind an identity-fenced public workspace. */
import {useRef} from 'react';
import {Badge} from '@dancingai/ui';
import {FeedbackIdentity, FeedbackPresentation, feedbackStatusTone} from './experience-presentation.js';
import type {CurrentRecord} from '@dancingai/feedback/model';
import type {FeedbackTargetSelection, FeedbackWorkspaceProps} from './experience-contracts.js';
import {FeedbackDecisionPanel} from './FeedbackDecisionPanel.js';
import {FileDiscussion} from './FileDiscussion.js';
import {feedbackStatusLabel, feedbackTitle} from './experience-model.js';
import {Button} from './presentation.js';
import './experience.css';

/** @aiPurpose Open one feedback with source material beside its body and discussion. @aiUsage Borrow the original client/root; this boundary remounts by original scope and address, preventing old drafts or in-flight replies from appearing on a new object. */
export function FeedbackWorkspace(props: FeedbackWorkspaceProps) {
  const {client, root, address, originalScene, onOpenTarget, handling, ...discussion} = props;
  const workspace = useRef<HTMLDivElement>(null);
  function goTo(selector: string) {
    const target = workspace.current?.querySelector<HTMLElement>(selector);
    const element = target?.matches(':disabled') ? target.closest('form') : target;
    if (!element) return;
    if (!element.matches('input,textarea,button')) element.tabIndex = -1;
    element.focus({preventScroll: true}); element.scrollIntoView({block: 'start', behavior: 'instant'});
  }
  const identity = JSON.stringify([client.binding.instanceId, client.binding.bindingId, root.workspace, address]);
  return <FeedbackPresentation><div ref={workspace} className="current-files feedback-workspace"><FileDiscussion {...discussion} key={identity} client={client} root={root} address={address} layout="workspace"
    renderHeader={({record}) => <FeedbackHeading address={address} record={record} onOpenTarget={onOpenTarget} goTo={goTo}/>}
    renderOriginalScene={originalScene} renderHandling={handling ? ({record, responses, writable}) => <FeedbackDecisionPanel handling={handling} root={root} record={record} responses={responses} writable={writable} onChanged={props.onChanged}/> : undefined}/></div></FeedbackPresentation>;
}

function FeedbackHeading({address, record, onOpenTarget, goTo}: {goTo(selector: string): void; address: string; record?: CurrentRecord; onOpenTarget?: FeedbackWorkspaceProps['onOpenTarget']}) {
  const annotation = record?.metadata.schema === 'feedback-annotation' ? record.metadata : undefined;
  const target = annotation?.target;
  const selection: FeedbackTargetSelection | undefined = target ? {address, target} : undefined;
  const quotes = target && target.kind !== 'directory' ? target.selectors ?? [] : [];
  return <header className="feedback-heading"><div className="feedback-title"><h2>{record ? feedbackTitle({address, title: annotation?.title, description: record.metadata.description, content: record.content}) : '反馈详情'}</h2>{annotation && <Badge tone={feedbackStatusTone(annotation.status)}>{feedbackStatusLabel(annotation.status)}</Badge>}</div>
    {target && <section className="feedback-target" aria-label="反馈目标"><div className="feedback-target-summary"><span className="feedback-reading-note">针对的对象</span><strong>{target.ref}</strong><span className="feedback-reading-note">{target.kind === 'directory' ? '目录' : target.kind === 'resource' ? '资源' : '文件'} · {target.ref.startsWith('./') || target.ref.startsWith('../') ? '引用相对于反馈所在文件' : '引用相对于工作范围'}</span></div>
      {quotes.map((quote, index) => <blockquote key={index}><p>{quote.exact}</p>{(quote.prefix || quote.suffix) && <details><summary>原选区上下文</summary><p>{quote.prefix}<mark>{quote.exact}</mark>{quote.suffix}</p></details>}</blockquote>)}
      {onOpenTarget && selection && <Button variant="outline" onClick={() => onOpenTarget(selection)}>查看当前对象</Button>}
    </section>}
    {record && <nav className="feedback-section-nav" aria-label="本条反馈的阅读与处理"><Button variant="outline" onClick={() => goTo('.feedback-question')}>问题与材料</Button><Button variant="outline" onClick={() => goTo('.feedback-actions textarea')}>回复原意见</Button>{annotation && <Button variant="outline" onClick={() => goTo('.feedback-decision, .feedback-actions > form:has(select)')}>处理与核对</Button>}</nav>}
    <details className="feedback-identity"><summary>来源与保存位置</summary><FeedbackIdentity address={address} author={record?.metadata.author} createdAt={record?.metadata.created_at}/><p>目标引用描述原对象，当前可定位性由打开它的宿主核对。</p></details>
  </header>;
}
