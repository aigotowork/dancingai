import {useSubmissionController} from '../product/application/submission-controller';
/** @aiPurpose Compose independent comment drafts into one public new/append/batch submission, retaining literal recovery. */
import {Button, Field, Input, Textarea, Select} from '@dancingai/ui';
import {Plus, Trash2} from 'lucide-react';
import {WorkspaceDialog} from '../experience/WorkspaceDialog';
import {useService, type ServiceAdmission} from './admission';
import type {ServiceLocation} from './navigation';
import {CommentMaterials} from './conversations/CommentMaterials';
import {SubmissionResult} from './conversations/SubmissionResult';
import {feedbackSubmissions, newSubmission, validSubmission} from './conversations/drafts';

// Retained input only, shared with the original-request recovery screen.
export const feedbackCreates = feedbackSubmissions;
type Props = {location: ServiceLocation; conversationId?: string; onChanged?(): void};

/** @aiPurpose Open the same editor for new conversations or explicit append. @aiUsage Supply conversationId only for the authoritative selected conversation; navigation remains a host concern. */
export function FeedbackCreate(props: Props) {
  const admission = useService();
  return admission ? <AdmittedCreate key={`${admission.namespace}:${props.location.spaceId}:${props.conversationId ?? ''}`} {...props} admission={admission}/> : null;
}

function AdmittedCreate({admission, location, conversationId, onChanged}: Props & {admission: ServiceAdmission}) {
  const {key,draft,open,setOpen,busy,message,setMessage,setSelected,setSelectedComment,allowed,blocked,conversation,comment,count,state,uploading,editable,canSubmit,canUpload,uploadUnknown,lookupUploads,change,editConversation,editComment,addConversation,addComment,submit,lookup}=useSubmissionController({admission,location,conversationId,onChanged});
  if (!allowed) return null;
  return <><Button variant="quiet" aria-haspopup="dialog" onClick={() => setOpen(true)}><Plus size={15} aria-hidden="true"/>{conversationId ? '追加评论' : '新建会话'}</Button>
    <WorkspaceDialog data-ui-block="feedback-create-dialog" open={open} onOpenChange={setOpen} title={conversationId ? '向此会话追加评论' : '新建反馈会话'}>
      <form className="product-create-feedback" onSubmit={event => {event.preventDefault(); void submit();}}>
        <div className="conversation-compose-heading"><span>{draft.conversations.length} 个会话 · {count} 条独立评论</span>{!conversationId && <Button disabled={!editable || draft.conversations.length >= 100 || count >= 100} onClick={addConversation}><Plus size={14} aria-hidden="true"/>添加会话</Button>}</div>
        {draft.conversations.length > 1 && <Field label="编辑会话">{props => <Select {...props} value={conversation.id} onChange={event => {setSelected(event.target.value); setSelectedComment('');}}>{draft.conversations.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.title || '未命名会话'} · {item.comments.length} 条评论</option>)}</Select>}</Field>}
        {!conversationId && <div className="conversation-compose-fields"><Field label="会话标题（可选）">{props => <Input {...props} value={conversation.title} readOnly={!editable} maxLength={200} onChange={event => editConversation(conversation.id, {title:event.target.value})}/>}</Field><Field label="会话页面地址（可选）">{props => <Input {...props} type="url" value={conversation.target} readOnly={!editable} onChange={event => editConversation(conversation.id, {target:event.target.value})}/>}</Field></div>}
        {draft.conversations.length > 1 && <Button variant="quiet" disabled={!editable} onClick={() => {change(current => ({...current, conversations:current.conversations.filter(item => item.id !== conversation.id)})); setSelected('');}}><Trash2 size={14} aria-hidden="true"/>移除此会话草稿</Button>}
        <section className="conversation-comment-editor" aria-label="独立评论编辑">
          <div className="conversation-compose-heading"><Field label="编辑评论">{props => <Select {...props} value={comment.id} onChange={event => setSelectedComment(event.target.value)}>{conversation.comments.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.body.trim().slice(0, 36) || '未填写正文'} · {item.attachments.length + item.contextRefs.length} 项材料</option>)}</Select>}</Field><Button disabled={!editable || count >= 100} onClick={addComment}><Plus size={14} aria-hidden="true"/>添加评论</Button></div>
          <Field label="评论正文">{props => <Textarea {...props} rows={5} value={comment.body} readOnly={!editable} maxLength={262144} onChange={event => editComment(conversation.id, comment.id, {body:event.target.value})}/>}</Field>
          <CommentMaterials key={`${conversation.id}:${comment.id}`} admission={admission} spaceId={location.spaceId} comment={comment} blocked={blocked || uploading} canUpload={canUpload} update={update => editComment(conversation.id, comment.id, update)}/>
          {conversation.comments.length > 1 && <Button variant="quiet" disabled={!editable} onClick={() => {editConversation(conversation.id, {comments:conversation.comments.filter(item => item.id !== comment.id)}); setSelectedComment('');}}><Trash2 size={14} aria-hidden="true"/>移除此评论草稿</Button>}
        </section>
        {draft.attempt && <SubmissionResult attempt={draft.attempt} location={location} checking={busy} message={message} lookup={() => void lookup()} opened={() => setOpen(false)}/>}
        {!draft.attempt&&message&&<p role="alert">{message}</p>}{uploadUnknown&&!uploading&&<Button type="button" onClick={()=>void lookupUploads()}>核对原上传</Button>}
        <div className="product-actions"><Button type="button" onClick={() => setOpen(false)}>关闭</Button>{draft.attempt && ['complete','refused','rejected'].includes(state) && <Button disabled={busy} onClick={() => {feedbackSubmissions.set(key, newSubmission(conversationId)); setSelected(''); setSelectedComment(''); setMessage('');}}>开始另一项提交</Button>}<Button type="submit" variant="primary" disabled={!canSubmit || !validSubmission(draft, location.spaceId)} pending={uploading || busy && !draft.attempt?.result}>{conversationId ? '追加全部评论' : '提交全部会话'}</Button></div>
      </form>
    </WorkspaceDialog>
  </>;
}
