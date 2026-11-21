/** @aiPurpose Reuse original local React facts UI against the selected frame's native observer. */
import type {FrameTarget} from './target.js';
import type {PageFeedbackSession} from '../feedback-session/adapter.js';
import {LocalReactPanel} from '../local/react-panel.js';
import {addImageResource} from '../context-workspace/image-resource.js';
export function FrameReactPanel({target,document,session,...options}:{target:FrameTarget;document:Document;session:PageFeedbackSession;active:boolean;open:boolean;compact:boolean}) {
  return <LocalReactPanel document={document} remote={target} {...options} addImage={image=>addImageResource(session,image)} add={async detail=>{
    const value=await target.invoke('runtime.local.list') as {scopeId:string};
    const resource=await target.invoke<import('../feedback-ui/context-composer/contracts.js').PromptResourceInput>('runtime.local.capture',{scopeId:value.scopeId,id:detail.component.id});
    const reply=await session.callNotes('addResource',JSON.parse(JSON.stringify({requestId:crypto.randomUUID(),resource})));await session.show();
  }}/>;
}
