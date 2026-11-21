/** @aiPurpose Keep the subject, editor and evidence in one canonical responsive workspace. */
import type {ReactNode} from 'react';
import {FeedbackFilters} from '../FeedbackList';
import type {ServiceLocation} from '../navigation';
import {WorkspaceLayout, SubjectLayout} from '@dancingai/ui';
/** @aiPurpose Arrange the selected comment and optional conversation context. @aiUsage Supply named slots; the caller owns drafts, reads and mutations. */
export function FeedbackLayout({location,collection,onChanged,header,reading,composer,evidence,evidenceOpen,onEvidenceOpenChange,children}:{location:ServiceLocation;onChanged?():void;collection:ReactNode;header:ReactNode;reading:ReactNode;composer:ReactNode;evidence:ReactNode;evidenceOpen:boolean;onEvidenceOpenChange(open:boolean):void;children?:ReactNode}) {
  return <><WorkspaceLayout data-ui-layout="feedback-workspace" className="product-feedback" toolbar={<FeedbackFilters location={location} onChanged={onChanged}/>} queue={collection} queueLabel="反馈队列" detailLabel="反馈正文与讨论" evidence={evidence} evidenceLabel="原现场与材料" evidenceTriggerLabel="材料" evidenceOpen={evidenceOpen} onEvidenceOpenChange={onEvidenceOpenChange}>
    <SubjectLayout className="product-feedback-subject" header={header} editor={composer}>{reading}</SubjectLayout>
  </WorkspaceLayout>{children}</>;
}
