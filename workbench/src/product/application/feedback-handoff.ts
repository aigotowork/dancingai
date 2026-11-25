/** @aiPurpose Format the saved feedback observation using the shared Agent envelope. */
import {formatAgentHandoff} from '@dancingai/inspection-page/feedback-ui/agent-handoff';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref,type ServiceLocation} from '../../service-feedback/navigation';
import {type FeedbackSubjectView,type FeedbackResponses,feedbackDiscussionView} from '../model/feedback';
import type {FeedbackSourcePositions} from '@dancingai/api/feedback';
import {FEEDBACK_API_SUFFIX, serviceUrl} from '@dancingai/api/service';
import {describeSourcePosition} from './feedback-source-positions';
export function feedbackLink(location:ServiceLocation,base=window.location.href){const url=new URL(base);url.hash=serviceHref(location,{area:'feedback'});return url.href;}
export function feedbackHandoff(admission:ServiceAdmission,location:ServiceLocation,item:FeedbackSubjectView,responses?:FeedbackResponses,positions?:FeedbackSourcePositions['positions']):string{
 const readUrl=(method:string,input:Record<string,string>)=>{const url=new URL(serviceUrl(admission.endpoint,FEEDBACK_API_SUFFIX+method));url.search=new URLSearchParams(input).toString();return url.href;};
 const scope: Record<string, string> = admission.client.discovery.project ? {} : {spaceId:location.spaceId};
 const input={...scope,feedbackId:location.feedbackId};
 const materials=[{label:'Feedback, discussion, and material list',readUrl:readUrl('feedback',input)},...item.attachments.items.filter(a=>a.resourceId).map(a=>({label:a.name??a.ref,readUrl:readUrl('attachments',{...input,resourceId:a.resourceId!})}))];
 const discussion=responses&&feedbackDiscussionView(responses);
 const contexts=(item.materials?.contexts??[]).map(ref=>`[#${ref.markerId}] ${ref.reference.summary.label}\n${JSON.stringify(ref.reference,null,2)}\nRead inspection context: POST ${serviceUrl(admission.endpoint,FEEDBACK_API_SUFFIX+'context')}\nContent-Type: application/json\nx-feedback-server-id: ${admission.client.discovery.server.id}\n${JSON.stringify({...scope,resourceAddress:ref.reference.resourceAddress,lane:'snapshot'})}`);
 const source=positions?.length?['Source locations',...positions.map(position => describeSourcePosition(position, 'agent'))].join('\n'):undefined;
 const metadata = item.read.state === 'valid' ? item.read.record.metadata : undefined;
 const title = [metadata?.title, metadata?.description].find(value => typeof value === 'string' && value.trim());
 const text=[`Feedback: ${title ?? (item.body?.trim() ? item.title : item.address)}`,`ID: ${item.address}`,`Status: ${item.status.value ?? 'not provided'}`,item.body??JSON.stringify(item.read),source,...contexts,...(discussion?.items??[]).map(r=>['Reply',r.author,r.createdAt,r.body??JSON.stringify(r.read),r.materials?.contexts.length?JSON.stringify(r.materials.contexts,null,2):undefined,`Original reply and materials: ${readUrl('feedback',{...input,feedbackId:r.address})}`].filter(Boolean).join('\n')),(!discussion||discussion.incomplete)?'Discussion was not fully loaded':undefined,!item.attachments.complete?'Attachment list was not fully loaded':undefined].filter(Boolean).join('\n\n');
 const target=item.materials?.target;
 return formatAgentHandoff({source:target?.kind==='url'?{url:target.ref,title:''}:undefined,feedbackUrl:feedbackLink(location),text,materials});
}
