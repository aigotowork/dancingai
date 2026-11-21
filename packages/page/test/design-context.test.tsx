// @vitest-environment jsdom
/** @aiPurpose Verify current Page reading consumes native design semantics and withdraws changed element associations. */
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, expect, it} from 'vitest';
import {createDesignReader, type DesignPublication} from '@dancingai/inspection-contracts/design-context';
import {DesignSubjectCatalog, HtmlDesignReading, RuntimeDesignReading} from '../src/design-context/reading.js';
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
const dispose: Array<() => void> = [];
afterEach(async () => {await act(async () => {dispose.splice(0).forEach(fn => fn());});});
const publication: DesignPublication = {manifest: {schemaVersion: 1, projectId: 'project', revision: 'r1', subjects: [{id: 'card', kind: 'component', title: 'Shared design intent'}]}, bindings: {schemaVersion: 1, projectId: 'project', revision: 'r1', bindings: [{id: 'usage', documentId: 'document', target: {kind: 'use-site', id: 'compile-address'}, subjectIds: ['card']}]}};
const source = {reader: createDesignReader(publication), context: {projectId: 'project', revision: 'r1', documentId: 'document'}};
it('reads explicit HTML markers, updates missing associations, and clears detached selections', async () => {
  const host = document.createElement('div'), element = document.createElement('button'); element.setAttribute('data-design-id', 'card'); document.body.append(host, element); const root = createRoot(host);
  dispose.push(() => {root.unmount(); host.remove(); element.remove();});
  await act(async () => root.render(<HtmlDesignReading source={source} element={element}/>));
  expect(host.textContent).toContain('Shared design intent');
  await act(async () => {element.setAttribute('data-design-id', 'absent'); await new Promise(resolve => setTimeout(resolve, 0));});
  expect(host.querySelector('[data-design-read-status]')?.getAttribute('data-design-read-status')).toBe('missing');
  expect(host.textContent).not.toContain('Shared design intent');
  await act(async () => {element.remove(); await new Promise(resolve => setTimeout(resolve, 0));});
  expect(host.textContent).toContain('原 HTML 对象已不可用');
});
it('maps only the existing use-site namespace and preserves stale refusal', async () => {
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host); dispose.push(() => {root.unmount(); host.remove();});
  await act(async () => root.render(<RuntimeDesignReading source={source} useSiteId="compile-address"/>));
  expect(host.textContent).toContain('Shared design intent');
  await act(async () => root.render(<RuntimeDesignReading source={{...source, context: {...source.context, revision: 'r2'}}} useSiteId="compile-address"/>));
  expect(host.querySelector('[data-design-read-status]')?.getAttribute('data-design-read-status')).toBe('stale');
  expect(host.textContent).not.toContain('Shared design intent');
});

it('browses authored subjects with no page binding and resolves resources against admitted publication location', async () => {
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host); dispose.push(() => {root.unmount(); host.remove();});
  const data = {manifest: {...publication.manifest, subjects: [{...publication.manifest.subjects[0]!, resourceIds: ['guide']}], resources: [{id: 'guide', kind: 'document', title: 'Guide', url: './guide.html'}]}};
  const input = {...source, reader: createDesignReader(data), resourceBaseUrl: 'https://design.example/publications/r1/design.json'};
  await act(async () => root.render(<DesignSubjectCatalog source={input}/>));
  await act(async () => {const select = host.querySelector('select')!; select.value = 'card'; select.dispatchEvent(new Event('change', {bubbles: true}));});
  expect(host.textContent).toContain('Shared design intent');
  expect(host.querySelector('a')?.href).toBe('https://design.example/publications/r1/guide.html');
  expect(host.querySelector('[data-design-read-status]')?.getAttribute('data-design-read-status')).toBe('ready');
});
