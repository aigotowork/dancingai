import {expect, it} from 'vitest';
import {localReactPanelPayload, localReactStructure, type LocalReactInventory} from '../src/local/react-studio.js';
import {projectStudioStructure} from '../src/context-workspace/studio-panel.js';
import type {BrowserReactDetail} from '@dancingai/inspection/react';

const inventory: LocalReactInventory = {status: 'ready', verification: 'layout', components: Array.from({length: 7}, (_, index) => ({id: String(index), displayName: `Node${index}`, ...(index ? {parentId: String(index - 1)} : {})})), boxes: [{componentId: '2', basis: 'descendant-dom', box: {x: 10, y: 20, width: 100, height: 30}}]};
const detail: BrowserReactDetail = {component: inventory.components[2]!, props: {title: 'Actual'}, slots: [{index: 0, preview: 7}], gaps: ['No source identity']};
it('projects the same native identities, parents and measured boxes without inventing source or session', () => {
  const structure = localReactStructure(inventory);
  expect(structure.nodes[2]).toMatchObject({id: '2', label: 'Node2', parentId: '1', childCount: 1, box: inventory.boxes[0]!.box});
  expect(structure.nodes[2]).not.toHaveProperty('source'); expect(structure).not.toHaveProperty('scope');
});
it.each([0, 1, 2, 4, null])('keeps explicit depth %s identical for the tree, outline and retained payload', depth => {
  const structure = localReactStructure(inventory), range = {rootId: '2', depth};
  const rendered = projectStudioStructure(structure, '2', depth);
  const material = localReactPanelPayload(detail, structure, 'structure', range);
  expect(material.structure?.nodes.map(node => node.id)).toEqual(rendered.nodes.map(node => node.id));
  expect(material.structure?.selectedId).toBe('2');
  expect(material.range).toEqual(range);
});
it('keeps page and selected ranges separate and does not fall back to the page when a selection disappears', () => {
  const structure = localReactStructure(inventory);
  expect(localReactPanelPayload(undefined, structure, 'structure', {depth: 1}).structure?.nodes.map(node => node.id)).toEqual(['0', '1']);
  expect(() => localReactPanelPayload(undefined, structure, 'structure', {rootId: '2', depth: 1})).toThrow('不能扩大为整页');
});
it('keeps props and state slots in overview without inventing source hook names', () => {
  const overview = localReactPanelPayload(detail, undefined, 'overview', {rootId: '2', depth: 2});
  expect(overview.component).toEqual(detail.component); expect(overview.props).toEqual(detail.props); expect(overview.slots).toEqual(detail.slots);
  const state = localReactPanelPayload(detail, undefined, 'state', {rootId: '2', depth: 2});
  expect(state.props).toEqual(detail.props); expect(state.slots).toEqual(detail.slots); expect(state).not.toHaveProperty('state');
  expect(() => localReactPanelPayload(undefined, undefined, 'state', {rootId: '2', depth: 2})).toThrow();
});
it('fails closed for unsupported/disposed observation instead of exposing a partial tree', () => {
  expect(() => localReactStructure({...inventory, status: 'unsupported', reason: 'incompatible-fiber'})).toThrow('incompatible-fiber');
  expect(() => localReactStructure({...inventory, status: 'disposed'})).toThrow();
});
