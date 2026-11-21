import { resolveDesignResourceUrl } from '@dancingai/inspection-contracts/design-context';
import type { DesignReadResult } from '@dancingai/inspection-contracts/design-context';

const text = (document: Document, tag: string, copy: string, className = 'subject-copy') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = copy;
  return node;
};
function details(document: Document, title: string, lines: string[]) {
  const node = document.createElement('details');
  node.className = 'subject-details';
  node.append(text(document, 'summary', title));
  for (const line of lines) node.append(text(document, 'p', line));
  return node;
}

/** Renders canonical results as inert authored content; never fetches or executes resources. */
export function createReadingBlock(document: Document, result: DesignReadResult | null, resourceBaseUrl: string | null, openResource?: (title: string, url: string, trigger: HTMLElement) => void, diagram?: HTMLElement | null): DocumentFragment {
  const fragment = document.createDocumentFragment();
  if (!result) {
    fragment.append(text(document, 'p', 'Design context is not available.', 'reader-empty'));
    return fragment;
  }
  for (const subject of result.subjects) {
    const article = document.createElement('article');
    article.className = 'design-subject';
    // A single subject's identity is already pinned outside the scrolling reader.
    if (result.subjects.length > 1) article.append(text(document, 'h2', subject.title, 'subject-title'));
    if (subject.summary) article.append(text(document, 'p', subject.summary));
    fragment.append(article);
  }
  if (!result.subjects.length) fragment.append(text(document, 'p', `Design association: ${result.status}`, 'reader-empty'));
  const resources = document.createElement('nav');
  resources.className = 'design-resources'; resources.setAttribute('aria-label', '设计资源');
  for (const resource of result.resources) {
    if (!resourceBaseUrl) {
      resources.append(text(document, 'p', `${resource.title} · Resource location unavailable`));
      continue;
    }
    const link = document.createElement('a');
    link.textContent = `${resource.kind} · ${resource.title}`;
    link.href = resolveDesignResourceUrl(resource.url, resourceBaseUrl);
    link.target = '_blank'; link.rel = 'noopener noreferrer';
    const line = document.createElement('div'); line.className = 'resource-entry'; line.append(link);
    if (openResource) {
      const read = document.createElement('button'); read.type = 'button'; read.className = 'reader-action'; read.textContent = '阅读资源';
      read.addEventListener('click', () => openResource(resource.title, link.href, read)); line.append(read);
    }
    resources.append(line);
  }
  if (resources.childNodes.length) fragment.append(resources);
  if (diagram) fragment.append(diagram);
  for (const subject of result.subjects) {
    if (subject.rationale) fragment.append(details(document, result.subjects.length > 1 ? `Rationale · ${subject.title}` : 'Rationale', [subject.rationale]));
  }
  for (const scenario of result.scenarios) {
    const scenarioDetails = details(document, `Scenario · ${scenario.title}`, [
      ...scenario.given.map(copy => `Given: ${copy}`),
      ...scenario.when.map(copy => `When: ${copy}`),
      ...scenario.then.map(copy => `Then: ${copy}`),
    ]);
    scenarioDetails.setAttribute('data-scenario', scenario.id); fragment.append(scenarioDetails);
  }
  for (const process of result.processes) {
    fragment.append(details(document, `Process · ${process.title}`, [
      `Entry: ${process.entryStepIds.join(', ')}`,
      ...process.steps.map(step => `${step.id} · ${step.title}${step.outcome ? ` — ${step.outcome}` : ''}${step.nextStepIds?.length ? ` → ${step.nextStepIds.join(', ')}` : ''}`),
    ]));
  }
  if (result.relationships.length) {
    fragment.append(details(document, 'Design relationships', result.relationships.map(edge =>
      `${edge.from} → ${edge.kind} → ${edge.to}${edge.explanation ? ` · ${edge.explanation}` : ''}`)));
  }
  if (result.bindings.length) {
    fragment.append(details(document, 'Declared bindings', result.bindings.map(binding =>
      `${binding.id} · ${binding.target.kind}:${binding.target.id} → ${binding.subjectIds.join(', ')}`)));
  }
  for (const issue of result.issues) fragment.append(text(document, 'p', `${issue.code}: ${issue.message}`));
  return fragment;
}
