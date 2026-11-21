/** @aiPurpose Project the accepted prototype records into a deterministic native Context fixture, with explicit corrections and presentation provenance. */
import type {FeedbackContextList, FeedbackContextRead} from '@dancingai/api/feedback';
import {feedbackFixtures} from '../../../prototype/src/model';
import {contextIllustrationBase64} from './context-visual.fixture';
import type {ContextLane} from './context-view.contract';

/** @aiPurpose Identify the comparable corrected pair. @aiUsage Both new reference and candidate import this owner; the preserved 6198 prototype remains the earlier uncorrected reference. */
export const CONTEXT_FIXTURE_BASELINE = 'workbench-context-native-v2';
export const CONTEXT_FIXTURE_SPACE = 'reading-room-prototype';
export const CONTEXT_FIXTURE_INITIAL_RESOURCE = 'contexts/CTX-0086';
export const CONTEXT_FIXTURE_INITIAL_LANE: ContextLane = 'visual';

/** @aiPurpose Retain labels and relations that belong only to the demonstration. @aiUsage Alias/time/feedbackId are fixture presentation provenance, never native service authority or inferred production relationships. */
export type ContextFixtureDisplay = {
  resourceAddress: string; alias: string; target: string; kind: 'component' | 'element';
  feedbackId: string; page: string; time: string; capturedAtLabel: string;
};
export type ContextFixture = {
  baselineId: typeof CONTEXT_FIXTURE_BASELINE;
  spaceId: typeof CONTEXT_FIXTURE_SPACE;
  initialResource: string;
  initialLane: ContextLane;
  catalogue: FeedbackContextList;
  reads: FeedbackContextRead[];
  display: ContextFixtureDisplay[];
};

const state = {search: '', filters: {category: 'all', readingStatus: 'in-progress'}, isFilterOpen: true, viewport: {width: 390, height: 844}};
function captureTime(time: string): string {
  const date = time === '昨天' ? '2026-11-15' : time === '11月14日' ? '2026-11-14' : '2026-11-16';
  return `${date}T${/^\d\d:\d\d$/.test(time) ? time : '10:00'}:00-05:00`;
}

/** @aiPurpose Build independent native read snapshots in original eight-record order. @aiUsage Source is a location, DOM captures omit component state/source, and every visual is the same explicitly simulated prototype illustration. */
export function createContextFixture(): ContextFixture {
  const catalogue: FeedbackContextList = {items: [], complete: true, unavailable: 0};
  const reads: FeedbackContextRead[] = [], display: ContextFixtureDisplay[] = [];
  for (const item of feedbackFixtures) {
    const resourceAddress = `contexts/${item.context}`, capturedAt = captureTime(item.time);
    const basis = item.kind === 'component' ? 'runtime' : 'dom-derived';
    const page = {title: item.page, url: `https://reading-room.example${item.page}`};
    const source = {file: `src/components/${item.target}.tsx`, line: 42};
    const lanes: ContextLane[] = item.kind === 'component' ? ['summary', 'snapshot', 'structure', 'source', 'state', 'visual'] : ['summary', 'snapshot', 'structure', 'visual'];
    const summary: FeedbackContextList['items'][number]['summary'] = {kind: item.kind, basis, page, capturedAt, label: item.target, lanes};
    catalogue.items.push({resourceAddress, summary});
    display.push({resourceAddress, alias: item.context, target: item.target, kind: item.kind, feedbackId: item.id, page: item.page, time: item.time, capturedAtLabel: `11月16日 ${item.time}`});
    reads.push({state: 'available', resourceAddress, lane: 'summary', value: summary});
    const snapshot = item.kind === 'component'
      ? {kind: 'component' as const, basis: 'runtime' as const, page, capturedAt, component: {id: item.context, displayName: item.target, parentId: 'library-page', source}, scope: {sessionId: 'prototype-document-v2'}, state: structuredClone(state), props: {demo: true}, gaps: ['确定性原型样本，非真实采集']}
      : {kind: 'element' as const, basis: 'dom-derived' as const, page, capturedAt, element: {tag: 'section', name: item.target, text: item.target}, children: [], viewport: {width: 390, height: 844, scrollX: 0, scrollY: 0}, locators: [], gaps: ['此 DOM 采集没有可信源码映射', '确定性原型样本，非真实采集']};
    reads.push({state: 'available', resourceAddress, lane: 'snapshot', value: snapshot});
    reads.push({state: 'available', resourceAddress, lane: 'structure', value: {
      basis, capturedAt, selectedId: item.context, gaps: ['原型示意结构；非在线树'], nodes: [
        {id: 'reading-room', label: 'ReadingRoom'}, {id: 'library-page', parentId: 'reading-room', label: 'LibraryPage'},
        {id: 'library-header', parentId: 'library-page', label: 'LibraryHeader'},
        {id: item.context, parentId: 'library-page', label: item.target, ...(item.kind === 'component' ? {source} : {})},
        {id: 'search-field', parentId: item.context, label: 'SearchField', tag: 'input'},
        {id: 'filter-menu', parentId: item.context, label: 'FilterMenu', tag: 'button'},
        {id: 'book-grid', parentId: 'library-page', label: 'BookGrid', childCount: 12},
        {id: 'book-card', parentId: 'book-grid', label: 'BookCard × 12'},
      ],
    }});
    if (item.kind === 'component') {
      reads.push({state: 'available', resourceAddress, lane: 'source', value: source});
      reads.push({state: 'available', resourceAddress, lane: 'state', value: structuredClone(state)});
    } else {
      reads.push({state: 'unavailable', resourceAddress, lane: 'source', message: '此 DOM 采集没有可信源码映射。其他材料仍可阅读。'});
      reads.push({state: 'unavailable', resourceAddress, lane: 'state', message: 'DOM 采集没有组件状态；未以演示组件状态替代。'});
    }
    reads.push({state: 'available', resourceAddress, lane: 'visual', value: [{role: 'selected', basis, capturedAt, mediaType: 'image/png', base64: contextIllustrationBase64, description: '重建示意 · 采集样本 390 × 844；非真实截图'}]});
  }
  return {baselineId: CONTEXT_FIXTURE_BASELINE, spaceId: CONTEXT_FIXTURE_SPACE, initialResource: CONTEXT_FIXTURE_INITIAL_RESOURCE, initialLane: CONTEXT_FIXTURE_INITIAL_LANE, catalogue, reads, display};
}
