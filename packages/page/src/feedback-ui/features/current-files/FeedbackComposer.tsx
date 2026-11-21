/** @aiPurpose Preserve original target and recoverable user expression when creating feedback in a separately selected save directory. */
import {FeedbackPresentation} from './experience-presentation.js';
import type {FeedbackComposerProps} from './experience-contracts.js';
import {ResourceMessageComposer} from './attachments/ResourceMessageComposer.js';
import './experience.css';

/** @aiPurpose Create text or material feedback against an explicit file/resource/directory target. @aiUsage Target/binding changes park the old draft and unmount temporary bytes; the canonical client owns effects and admission. */
export function FeedbackComposer({client, root, target, onChanged}: FeedbackComposerProps) {
  const identity = JSON.stringify([client.binding.instanceId, client.binding.bindingId, root.workspace, target]);
  return <FeedbackPresentation><section className="current-files feedback-workspace" aria-label="提出反馈">
    <header className="feedback-target"><h2>提出反馈</h2><p>针对：{target.ref}</p><p className="feedback-reading-note">保存范围：{client.binding.directory} · 目标与保存位置分别保留。</p>
      {target.kind !== 'directory' && target.selectors?.map((quote, index) => <blockquote key={index}>{quote.exact}</blockquote>)}
    </header>
    <ResourceMessageComposer key={identity} client={client} root={root} target={target} onChanged={onChanged}/>
  </section></FeedbackPresentation>;
}
