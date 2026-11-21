/** @aiPurpose Compose one real feedback's reading, persistent reply, evidence and independent human handling. */
import {createCompactId} from '@dancingai/ui/dom';
import {useEffect, useRef, useState, type ReactNode} from 'react';
import type {FeedbackMutationResult} from '@dancingai/api/feedback';
import {Button, Notice} from '@dancingai/ui';
import {WorkspaceDialog} from '../experience/WorkspaceDialog';
import {useServiceRead} from './use-service-read';
import type {ServiceLocation} from './navigation';
import type {ServiceAdmission} from './admission';
import {createDraftMemory} from './recovery/drafts';
import {recoverMutation} from './recovery/results';
import {rememberRequestLocation} from './recovery/request-location';
import {HandlingPanel, type HandlingActivity} from './handling/HandlingPanel';
import {FeedbackEvidence, feedbackReferences} from './feedback/FeedbackEvidence';
import {FeedbackSubject, FeedbackReading,FeedbackDiscussion} from './feedback/FeedbackSubject';
import {FeedbackLayout} from './layouts/FeedbackLayout';
import {FeedbackComposer, FeedbackMoreActions, type FeedbackAttempt as Attempt, type FeedbackEditorValue as Editor} from './feedback/FeedbackEditor';

export {feedbackEditors,useFeedbackDetailController} from '../product/application/feedback-controller';
import {useFeedbackDetailController} from '../product/application/feedback-controller';

export function FeedbackDetail({admission, location, onChanged, collection, conversation}: {collection:ReactNode; conversation?:ReactNode; admission: ServiceAdmission; location: ServiceLocation; onChanged(): void}) {
  const {identity,editor,update,blocked,value,error,refresh,refreshing,record,capabilities,checking,submit,lookup,changed}=useFeedbackDetailController({admission,location,onChanged});
  const [handlingOpen,setHandlingOpen]=useState(false),[moreOpen,setMoreOpen]=useState(false),[evidenceOpen,setEvidenceOpen]=useState(false);
  const [handlingActivity,setHandlingActivity]=useState<HandlingActivity>();
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus();},[]);
  return <FeedbackLayout location={location} collection={collection} onChanged={onChanged} evidenceOpen={evidenceOpen} onEvidenceOpenChange={setEvidenceOpen}
    header={<>{conversation}<FeedbackSubject record={record} location={location} heading={heading} handling={record ? () => setHandlingOpen(true) : undefined} handlingWritable={capabilities.handling} evidence={() => setEvidenceOpen(true)} evidenceCount={value ? `关联 Context ${record ? feedbackReferences(record).contexts.length : '未确定'} · 已载入附件 ${value.attachments.items.length}` : undefined} incompleteEvidence={value && !value.attachments.complete} more={() => setMoreOpen(true)} refreshing={refreshing} refresh={refresh}/>
      {handlingActivity && <Notice className="feedback-handling-activity" title={handlingActivity === 'pending' ? '处理操作提交中' : handlingActivity === 'unknown' ? '原处理结果未知' : handlingActivity === 'partial' ? '处理操作部分完成或未完成' : handlingActivity === 'refused' ? '原处理未开始' : '处理记录与状态均已保存'} tone={handlingActivity === 'unknown' || handlingActivity === 'partial' ? 'warning' : 'info'}><Button variant="quiet" onClick={() => setHandlingOpen(true)}>查看处理依据与原结果</Button></Notice>}
    </>}
    reading={<FeedbackReading value={value} error={error} refreshing={refreshing} discussion={value&&<FeedbackDiscussion admission={admission} location={location} responses={value.discussion.responses}/>}/>}
    composer={<FeedbackComposer editor={editor} blocked={blocked} writable={capabilities.reply} available={Boolean(record)} checking={checking} update={update} submit={() => void submit('reply')} lookup={attempt => void lookup(attempt)}/>}
    evidence={<>
      {value ? <FeedbackEvidence admission={admission} location={location} value={value}/> : <p role="status">{error ? '原反馈读取失败，尚不能确定其关联材料。' : '正在读取材料引用…'}</p>}
    </>}>
    <WorkspaceDialog data-ui-block="feedback-handling-dialog" open={handlingOpen} onOpenChange={setHandlingOpen} title="处理声明与人的核对" description="报告处理保留处理说明；确认解决或继续处理需要人独立对照依据。" className="feedback-handling-dialog">
      {record && <HandlingPanel writable={capabilities.handling} admission={admission} location={location} record={record} responses={value && !('error' in value.discussion.responses) ? value.discussion.responses.items : []} identity={identity} onChanged={changed} onActivityChange={setHandlingActivity}/>}
    </WorkspaceDialog>
    <WorkspaceDialog data-ui-block="feedback-more-dialog" open={moreOpen} onOpenChange={setMoreOpen} title="当前反馈的更多操作">
      <FeedbackMoreActions admission={admission} location={location} editor={editor} blocked={blocked} writable={Boolean(record) && capabilities.setStatus} checking={checking} update={update} submit={() => void submit('status')} lookup={attempt => void lookup(attempt)} refreshing={refreshing} refresh={refresh}/>
    </WorkspaceDialog>
  </FeedbackLayout>;
}
