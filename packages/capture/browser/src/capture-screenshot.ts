/** @aiPurpose Add an independently observed image to frozen Browser text/element facts without changing their target. */
import type {CaptureFacts, CapturePolicy, SourceResult} from '../../src/index.js';
import type {ContextGap} from '@dancingai/feedback/history-model';
import type {ScreenshotFacts} from './screenshots.js';

/** @aiPurpose Freeze a text comment and its optional original screenshot as one capture graph.
 * @aiUsage Host must prove the same live Document before/after both samples; matching web facts are correlation, not permission. */
export function combineBrowserCaptureScreenshot(text: CaptureFacts, screenshot: SourceResult<ScreenshotFacts>, policy: CapturePolicy): SourceResult<CaptureFacts> {
  if (text.source.sourceType !== 'browser' || !['text','element'].includes(text.targetFact.kind) || text.evidenceFacts.some(item => item.role === 'visual') || text.attachments.length) return failure('Expected a Browser text/element capture without an existing image');
  const original = text.revisionFacts.find(item => item.revisionKey === text.targetFact.revisionKey);
  let reason: string | undefined;
  if (!screenshot.ok) reason = screenshot.error.message;
  else {
    const image = screenshot.value.revisionFacts[0];
    if (original?.identity?.kind !== 'web' || image?.identity?.kind !== 'web' || original.identity.url !== image.identity.url || original.identity.loadedAt !== image.identity.loadedAt) return failure('Text and image do not describe the same original page load');
    if (text.revisionFacts.some(item => item.revisionKey === 'feedback-screenshot') || text.evidenceFacts.some(item => item.evidenceKey === 'feedback-screenshot')) return failure('Reserved screenshot key already exists');
  }
  const gap: ContextGap = {code:'screenshot-failed',severity:'warning',canContinue:true,description:reason ?? 'Text and visible pixels are adjacent observations of the original page, not an atomic document revision.'};
  const result: CaptureFacts = screenshot.ok ? {
    ...structuredClone(text),
    revisionFacts: [...structuredClone(text.revisionFacts), ...screenshot.value.revisionFacts.map(item => ({...structuredClone(item),revisionKey:'feedback-screenshot'}))],
    // Same-resource auxiliary context keeps the image's separate observation revision.
    evidenceFacts: [...structuredClone(text.evidenceFacts), ...screenshot.value.evidenceFacts.map(item => ({...structuredClone(item),role:'context' as const,evidenceKey:'feedback-screenshot',revisionKey:'feedback-screenshot'}))],
    attachments: screenshot.value.attachments.map(item => ({...structuredClone(item),evidenceKey:'feedback-screenshot',bytes:new Uint8Array(item.bytes)})),
    gaps: [...structuredClone(text.gaps), ...structuredClone(screenshot.value.gaps)],
  } : {...structuredClone(text), evidenceFacts:[...structuredClone(text.evidenceFacts),{evidenceKey:'feedback-screenshot',revisionKey:text.targetFact.revisionKey,role:'visual',mediaType:'image/png',capturedAt:text.capturedAt,redactions:[],state:'missing',gap}],gaps:[...structuredClone(text.gaps),gap]};
  const size = result.attachments.reduce((sum,item)=>sum+item.bytes.byteLength,0) + new TextEncoder().encode(JSON.stringify({...result,attachments:result.attachments.map(({evidenceKey,manifest})=>({evidenceKey,manifest}))})).byteLength;
  if (!Number.isSafeInteger(policy.maxCaptureBytes) || size > policy.maxCaptureBytes) return failure('Text and screenshot exceed the frozen capture budget');
  freeze(result);return {ok:true,value:result};
}
function failure(message:string): SourceResult<never> {return {ok:false,error:{code:'invalid-input',message}};}
function freeze(value:unknown):void {if(value && typeof value==='object' && !ArrayBuffer.isView(value)){Object.values(value).forEach(freeze);Object.freeze(value);}}
