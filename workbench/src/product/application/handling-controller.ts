/** @aiPurpose Retain native handling input, observed basis and independently confirmed intent. */
import {createCompactId} from '@dancingai/ui/dom';
import {useEffect,useRef,useState} from 'react';
import {currentDecisionActions,readCurrentHandling} from '@dancingai/feedback/model/decisions';
import type {CurrentRecord} from '@dancingai/feedback/model';
import type {ResponseMatch} from '@dancingai/feedback/service';
import type {FeedbackDecisionCompareResult,FeedbackHandlingInput,FeedbackHandlingResult,FeedbackDecisionInput} from '@dancingai/api/feedback';
import type {ServiceAdmission} from '../../service-feedback/admission';
import type {ServiceLocation} from '../../service-feedback/navigation';
import {createDraftMemory} from '../../service-feedback/recovery/drafts';
import {recoverHandling} from '../../service-feedback/recovery/results';
import {rememberRequestLocation} from '../../service-feedback/recovery/request-location';
type Action = 'report' | 'confirm' | 'reopen';
type Attempt = ({action: 'report'; input: FeedbackHandlingInput} | {action: 'confirm' | 'reopen'; input: FeedbackDecisionInput}) & {result?: FeedbackHandlingResult};
type Draft = {author: string; explanation: string; processing: string; attempt?: Attempt};
export const handlingDrafts = createDraftMemory<Draft>();
const drafts = handlingDrafts;
/** @aiPurpose Expose only local operation visibility to the surrounding subject. @aiUsage Full facts, step effects and recovery remain in HandlingPanel. */
export type HandlingActivity = 'pending' | 'unknown' | 'partial' | 'refused' | 'saved' | undefined;

/** @aiPurpose Observe and compare basis separately from explicit processing and human decisions. @aiUsage Mount by the original subject identity; writable authorizes effects and never changes read authority. */
export function useHandlingController({admission,location,record,responses,identity,onChanged,onActivityChange,writable=true}:{admission:ServiceAdmission;location:ServiceLocation;record:CurrentRecord;responses:ResponseMatch[];identity:string;onChanged():void;onActivityChange?(value:HandlingActivity):void;writable?:boolean}){
  const draft = drafts.use(identity, () => ({author:admission.client.discovery.actor.displayName ?? admission.client.discovery.actor.id, explanation:'', processing:''}));
  const [basis, setBasis] = useState<FeedbackHandlingInput['basis']>(), [comparison, setComparison] = useState<FeedbackDecisionCompareResult>();
  const [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState(false), [error, setError] = useState('');
  const alive = useRef(true), inFlight = useRef(false);
  useEffect(() => {alive.current = true; return () => {alive.current = false;};}, []);
  const actions = currentDecisionActions(typeof record.metadata.status === 'string' ? record.metadata.status : '');
  const facts = responses.flatMap(item => item.read.state === 'valid' ? [{address:item.address, value:readCurrentHandling(item.read.record)}] : []);
  const processing = facts.filter(item => item.value.kind === 'handling' && item.value.record.metadata.handling.kind === 'processing');
  function edit(change: Partial<Draft>) {drafts.set(identity,{...drafts.get(identity),...change}); setConfirmed(false);}
  async function observe() {
    if (!admission.isCurrent() || inFlight.current || draft.attempt) return; inFlight.current=true;setBusy(true); setBasis(undefined); setConfirmed(false); setComparison(undefined); setError('');
    try {const result = await admission.client.observeDecision({spaceId:location.spaceId,feedback:record.address,...(draft.processing ? {processing:draft.processing} : {})}); if (alive.current&&admission.isCurrent()) {if (result.ok) setBasis(result.value); else setError(result.error.message);}}
    catch(error) {if (alive.current) setError(String(error));} finally {inFlight.current=false;if (alive.current) setBusy(false);}
  }
  async function compare() {
    if (!admission.isCurrent() || !basis || inFlight.current) return; inFlight.current=true;setBusy(true); setError('');
    try {const result = await admission.client.compareDecision({spaceId:location.spaceId,basis}); if (alive.current&&admission.isCurrent()) setComparison(result);}
    catch(error) {if (alive.current) setError(String(error));} finally {inFlight.current=false;if (alive.current) setBusy(false);}
  }
  async function submit(action: Action) {
    if (!writable || !admission.isCurrent() || inFlight.current || drafts.get(identity).attempt || !basis || busy || !actions.includes(action) || !draft.author.trim() || !draft.explanation.trim() || action !== 'report' && !confirmed || action === 'confirm' && !basis.processing) return;
    inFlight.current = true; setBusy(true); setError('');
    const input = {spaceId:location.spaceId,requestId:createCompactId(),basis,author:draft.author,explanation:draft.explanation};
    rememberRequestLocation(admission.namespace,input.requestId,location);
    const attempt: Attempt = action === 'report' ? {action,input} : {action,input:{...input,choice:action}}; drafts.set(identity,{...draft,attempt});
    try {attempt.result = attempt.action === 'report' ? await admission.client.reportHandling(attempt.input) : await admission.client.decideHandling(attempt.input);}
    catch {attempt.result = {state:'unknown',serverId:admission.client.discovery.server.id,spaceId:location.spaceId,originalRequest:attempt.input};}
    finally {drafts.set(identity,{...drafts.get(identity),attempt}); inFlight.current = false; if (alive.current) {setBusy(false); if(admission.isCurrent()&&attempt.result?.state==='returned')onChanged();}}
  }
  async function lookup() {
    const attempt = drafts.get(identity).attempt; if (!admission.isCurrent() || !attempt?.result || inFlight.current) return; inFlight.current=true;setBusy(true); setError('');
    try {
      const value = await admission.client.lookupRequest({spaceId:location.spaceId,requestId:attempt.input.requestId});
      const result = value.state === 'found' ? recoverHandling(attempt.input, value.result, admission.client.discovery.server.id) : undefined;
      if (result) {attempt.result = result; drafts.set(identity,{...drafts.get(identity),attempt}); if (alive.current&&admission.isCurrent()&&result.state==='returned') onChanged();}
      else if (alive.current) setError(value.state === 'unknown' ? value.message : '未找到原处理回执，原输入保持冻结；不会重发。');
    } catch(error) {if (alive.current) setError(String(error));} finally {inFlight.current=false;if (alive.current) setBusy(false);}
  }
  const result = draft.attempt?.result;
  const activity: HandlingActivity = !draft.attempt ? undefined : !result ? 'pending' : result.state === 'unknown' ? 'unknown' : result.state === 'refused' ? 'refused' : result.result.ok ? 'saved' : 'partial';
  useEffect(() => {onActivityChange?.(activity);}, [activity, onActivityChange]);
  const clearable = result?.state === 'refused' || result?.state === 'returned' && (result.result.ok || result.result.steps.every(step => ['none','not_attempted'].includes(step.effect)));
  return {draft,basis,comparison,busy,confirmed,setConfirmed,error,actions,facts,processing,edit,observe,compare,submit,lookup,result,activity,clearable,setBasis,setComparison};
}
