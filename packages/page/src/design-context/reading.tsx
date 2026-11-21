/** @aiPurpose Read authored design beside selected HTML/Runtime facts using one canonical model. */
import {useEffect, useState} from 'react';
import {Disclosure} from '@dancingai/ui';
import {resolveDesignResourceUrl, readDesignMarkers, type DesignMarkerSelection, type DesignReadResult, type DesignTarget} from '@dancingai/inspection-contracts/design-context';
import type {PageDesignContextOptions} from './contracts.js';

type Source = {source: PageDesignContextOptions};

/** @aiPurpose Associate the exact selected element without ancestor or name inference. @aiUsage Mount only for visible details; the scoped observer refreshes markers/removal and is released on unmount. */
export function HtmlDesignReading({source, element}: Source & {element: Element | undefined}) {
  const [, update] = useState(0);
  useEffect(() => {
    if (!element) return;
    let previous = JSON.stringify({connected: element.isConnected, markers: readDesignMarkers(element)});
    const observer = new element.ownerDocument.defaultView!.MutationObserver(() => {
      const current = JSON.stringify({connected: element.isConnected, markers: readDesignMarkers(element)});
      if (current !== previous) {previous = current; update(value => value + 1);}
    });
    observer.observe(element.ownerDocument.documentElement, {subtree: true, attributes: true, childList: true});
    return () => observer.disconnect();
  }, [element]);
  if (!element?.isConnected) return <section aria-label="设计上下文"><p role="status">原 HTML 对象已不可用。</p></section>;
  return <DesignReading source={source} selection={readDesignMarkers(element)}/>;
}

/** @aiPurpose Map the existing compile use-site address to its explicit design target namespace. @aiUsage This neither creates a design ID nor guesses a binding from a component name. */
export function RuntimeDesignReading({source, useSiteId}: Source & {useSiteId: string}) {
  const targets: DesignTarget[] = [{kind: 'use-site', id: useSiteId}];
  return <DesignReading source={source} selection={{subjectIds: [], bindingIds: [], targets}}/>;
}

/** @aiPurpose Browse authored subjects independently of the current live selection. @aiUsage The native manifest supplies the catalog; selecting a subject never invents a DOM/Runtime association. */
export function DesignSubjectCatalog({source}: Source) {
  const [subjectId, select] = useState('');
  const validation = source.reader.validation;
  const subjects = validation.status === 'valid' ? validation.value.manifest.subjects : [];
  const currentId = subjects.some(subject => subject.id === subjectId) ? subjectId : '';
  return <Disclosure variant="plain" summary="设计目录">
    <label>设计主题 <select aria-label="浏览设计主题" value={currentId} onChange={event => select(event.currentTarget.value)}>
      <option value="">选择主题</option>{subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.title}</option>)}
    </select></label>
    {!subjects.length && <p role="status">设计目录不可用。</p>}
    {currentId && <DesignReading catalog source={source} selection={{subjectIds: [currentId], bindingIds: [], targets: []}}/>}
  </Disclosure>;
}

function DesignReading({source, selection, catalog = false}: Source & {selection: DesignMarkerSelection; catalog?: boolean}) {
  const result = catalog ? source.reader.readSubjects({projectId: source.context.projectId, revision: source.context.revision, subjectIds: selection.subjectIds}) : source.reader.read({context: source.context, ...selection});
  return <Disclosure variant="plain" className="dv-design-context" summary="设计上下文" open>
    <section aria-label="设计上下文" data-design-read-status={result.status}>
      <p role="status">{statusLabels[result.status]}</p>
      {result.subjects.map(subject => <article key={subject.id} aria-label={subject.title}>
        <h4>{subject.title}</h4><p><code>{subject.id}</code> · {subject.kind}</p>
        {subject.summary && <p>{subject.summary}</p>}{subject.rationale && <p>{subject.rationale}</p>}
      </article>)}
      {!!result.relationships.length && <Disclosure variant="plain" summary="设计关系"><ul>{result.relationships.map(edge => <li key={edge.id}><code>{edge.from}</code> → {edge.kind} → <code>{edge.to}</code>{edge.explanation && <p>{edge.explanation}</p>}</li>)}</ul></Disclosure>}
      {!!result.scenarios.length && <Disclosure variant="plain" summary="预期场景">{result.scenarios.map(scenario => <article key={scenario.id}><h4>{scenario.title}</h4><p>前提：{scenario.given.join('；')}</p><p>操作：{scenario.when.join('；')}</p><p>预期：{scenario.then.join('；')}</p></article>)}</Disclosure>}
      {!!result.processes.length && <Disclosure variant="plain" summary="设计流程">{result.processes.map(process => <article key={process.id}><h4>{process.title}</h4><p>入口：{process.entryStepIds.join('、')}</p><ol>{process.steps.map(step => <li key={step.id}>{step.title}{step.outcome && <p>{step.outcome}</p>}{!!step.nextStepIds?.length && <p>后续：{step.nextStepIds.join('、')}</p>}</li>)}</ol></article>)}</Disclosure>}
      {!!result.resources.length && <ul aria-label="设计资料">{result.resources.map(resource => <li key={resource.id}>{source.resourceBaseUrl ? <a href={resolveDesignResourceUrl(resource.url, source.resourceBaseUrl)} target="_blank" rel="noopener noreferrer">{resource.title}</a> : resource.title}</li>)}</ul>}
      {!!result.issues.length && <ul aria-label="设计关联缺口">{result.issues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>}
    </section>
  </Disclosure>;
}
const statusLabels: Record<DesignReadResult['status'], string> = {
  ready: '已关联设计意图', partial: '部分设计关联缺失', missing: '此对象没有明确设计关联', ambiguous: '设计关联存在歧义',
  stale: '设计版本与当前页面不一致', mismatch: '设计与当前项目或页面不匹配', invalid: '设计数据无效', unavailable: '设计数据不可用',
};
