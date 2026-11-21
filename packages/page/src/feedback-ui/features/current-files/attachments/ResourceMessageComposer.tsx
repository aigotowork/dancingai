/** @aiPurpose Submit ordinary text or existing-resource messages without a page capture prerequisite. */
import {createCompactId} from '@dancingai/ui/dom';
import type {CurrentFilesClient} from '../client-contract.js';
import {useState} from 'react';
import type {CurrentTarget} from '@dancingai/feedback/model';
import {LOCAL_FEEDBACK_RESOURCE_LIMIT, type LocalFeedbackRoot} from '@dancingai/api/local-feedback';
import {Button, useCurrentFilesRecovery} from '../presentation.js';
import {ResourceReferences} from './ResourceReferences.js';
import {AttachmentJournal} from './AttachmentJournal.js';
import {attachmentAttemptKey, type AttachmentAttempt} from './recovery.js';
import {useAttachmentJournal} from './use-journal.js';
import {AttachmentPicker} from './AttachmentPicker.js';
import {useAttachmentDrafts} from './drafts.js';
import {importDrafts} from './import-drafts.js';
import './attachments.css';

/** @aiPurpose Create one current Annotation or reply with actual Resource content. @aiUsage Key by immutable binding and original message; known existing resources do not trigger a byte copy. */
export function ResourceMessageComposer({client, root, replyTo, attachTo, target, onChanged}: {client: CurrentFilesClient; root: LocalFeedbackRoot; replyTo?: string; attachTo?: string; target?: CurrentTarget; onChanged: (address?: string) => void}) {
  const scope = attachTo ?? replyTo ?? `directory:${client.binding.directory}${target ? `/target:${JSON.stringify(target)}` : ''}`;
  const storage = useCurrentFilesRecovery();
  const draftKey = `${attachmentAttemptKey(root.workspace, scope, attachTo ? 'append' : replyTo ? 'resource-reply' : 'annotation')}/draft`;
  const [draft] = useState(() => {
    try {
      const value = JSON.parse(storage.getItem(draftKey) ?? '{"body":"","resources":[]}');
      if (typeof value.body !== 'string' || !Array.isArray(value.resources) || value.resources.some((item: unknown) => typeof item !== 'string')) throw new Error('invalid draft');
      return {body: value.body as string, resources: value.resources as string[], error: ''};
    } catch {return {body: '', resources: [] as string[], error: '资源消息草稿不可读，请保留原状态并恢复浏览器存储。'};}
  });
  const journal = useAttachmentJournal(attachmentAttemptKey(root.workspace, scope, attachTo ? 'append' : replyTo ? 'resource-reply' : 'annotation'));
  const selection = useAttachmentDrafts({maxBytes: LOCAL_FEEDBACK_RESOURCE_LIMIT});
  const original = journal.attempts.find(value => value.operation === 'reply' || value.operation === 'annotation')?.input;
  const attached = new Set(journal.attempts.flatMap(value => value.operation === 'attach' && value.state === 'saved' && value.resource ? [value.resource] : []));
  const pendingResources = journal.attempts.flatMap(value => value.resource && !attached.has(value.resource) && ((value.operation === 'import' && value.state === 'saved') || (value.operation === 'attach' && value.state === 'refused')) ? [value.resource] : []);
  const [body, setBody] = useState(typeof original?.content === 'string' ? original.content : draft.body), [resources, setResources] = useState<string[]>(Array.isArray(original?.resources) ? original.resources.filter((value): value is string => typeof value === 'string') : [...new Set([...draft.resources, ...pendingResources])]), [error, setError] = useState(''), [draftError, setDraftError] = useState(draft.error);
  const writable = client.binding.writable && root.writable && !draftError && (!!attachTo || !!replyTo || !!client.createAnnotation);
  function remember(nextBody: string, nextResources: string[]) {
    try {storage.setItem(draftKey, JSON.stringify({body: nextBody, resources: nextResources})); if (!draft.error) setDraftError('');}
    catch {setDraftError('无法保留资源消息草稿，已停止新的提交。');}
  }
  function editBody(value: string) {setBody(value); remember(value, resources);}
  function editResources(value: string[]) {setResources(value); remember(body, value);}
  const hasContent = (!attachTo && !!body.trim()) || resources.length > 0 || selection.drafts.length > 0;
  const title = attachTo ? '追加附件' : replyTo ? '附资源回复' : '创建文件意见';
  async function submit() {
    if (!writable || !hasContent || !journal.begin()) return;
    setError('');
    try {
      const selected = [...resources];
      const imported = await importDrafts({client, drafts: selection.drafts, active: () => journal.alive.current, retain: journal.retain, saved: (draft, resource) => {
        selected.push(resource); editResources([...new Set(selected)]); selection.remove(draft.id);
      }});
      if (!imported) return;
      if (attachTo) {
        for (const resource of new Set(selected)) {
          if (!journal.alive.current) return;
          const input = {requestId: createCompactId(), address: attachTo, resource};
          const attempt: AttachmentAttempt = {requestId: input.requestId, operation: 'attach', state: 'unknown', input, resource};
          journal.retain(attempt);
          const result = await client.attachResource(input);
          journal.retain({...attempt, state: result.state, ...(result.state === 'refused' ? {message: result.message} : {})});
          if (result.state !== 'saved') {if (journal.alive.current) onChanged(); return;}
        }
        if (journal.alive.current) onChanged(); return;
      }
      const input = {requestId: createCompactId(), content: body, resources: [...new Set(selected)], ...(!replyTo && target ? {target} : {})};
      const attempt: AttachmentAttempt = {requestId: input.requestId, operation: replyTo ? 'reply' : 'annotation', state: 'unknown', input: {...input, ...(replyTo ? {address: replyTo} : {})}};
      journal.retain(attempt);
      const result = replyTo ? await client.reply({...input, address: replyTo}) : await client.createAnnotation!(input);
      journal.retain({...attempt, state: result.state, ...('address' in result ? {address: result.address} : {}), ...(result.state === 'refused' ? {message: result.message} : {})});
      if (journal.alive.current && result.state === 'saved') onChanged(result.address);
    } catch (cause) {if (journal.alive.current) setError(cause instanceof Error ? cause.message : '消息结果未知，请保留原输入。');}
    finally {journal.finish();}
  }
  function clear() {
    if (journal.attempts.some(value => value.state === 'unknown')) return;
    if (journal.attempts.some(value => (value.operation === 'reply' || value.operation === 'annotation') && value.state === 'saved')) {setBody(''); setResources([]); remember('', []);}
    else {
      const attached = new Set(journal.attempts.flatMap(value => value.operation === 'attach' && value.state === 'saved' && value.resource ? [value.resource] : []));
      editResources([...new Set([...resources, ...journal.attempts.flatMap(value => value.operation === 'import' && value.state === 'saved' && value.resource ? [value.resource] : [])])].filter(resource => !attached.has(resource)));
    }
    selection.clear();
    journal.clear();
  }
  return <section className="resource-message-composer" aria-label={title}><h3>{title}</h3>
    <form onSubmit={event => {event.preventDefault(); void submit();}}>
      {!attachTo && <label>{replyTo ? '回复正文（可选）' : '意见正文（可选）'}<textarea aria-label={replyTo ? '资源回复正文' : '新意见正文'} value={body} onPaste={event => {if (!journal.blocked) selection.paste(event);}} onChange={event => editBody(event.target.value)} disabled={journal.blocked} rows={4}/></label>}
      <AttachmentPicker selection={selection} disabled={journal.blocked}/>
      <ResourceReferences values={resources} onChange={editResources} disabled={journal.blocked}/>
      <p>{attachTo ? '显式提交后先导入文件，再关联到这条消息。已存在的 Resource 只增加引用。' : '有文字或资源即可提交；只有资源时不会补造正文。'}</p>
      {error && <p role="alert">{error}</p>}{journal.error && <p role="alert">{journal.error}</p>}{draftError && <p role="alert">{draftError}</p>}
      <Button type="submit" disabled={!writable || journal.blocked || !hasContent}>{attachTo ? '保存追加附件' : replyTo ? '保存资源回复' : '保存新意见'}</Button>
    </form>
    <AttachmentJournal attempts={journal.attempts} busy={journal.busy} onInspect={() => onChanged()} onClear={clear}/>
  </section>;
}
