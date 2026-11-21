/** Continue an already accepted public observation through the original current-selection path. */
import assert from 'node:assert/strict';
import {isGetComponentSummaryResult} from '@dancingai/inspection-contracts/protocol';

export async function verifyObservationCurrentTarget({expect, runtime, wire, envelope, observationRequest}) {
  assert.equal(envelope.semantics, 'association-before-geometry/v1');
  const visibleRow = runtime.locator('[aria-label="组件结构树"] .exploration-row[data-tree-node-id]').first();
  await expect(visibleRow).toBeVisible();
  const id = await visibleRow.getAttribute('data-tree-node-id');
  const target = envelope.inventory.components.find(component => component.id === id);
  assert(target, 'Visible projection ID must belong to the exact accepted envelope');
  const before = wire.length;
  await visibleRow.getByRole('button', {name: target.displayName, exact: true}).click();
  await expect(runtime.locator('.dv-runtime-selection h3')).toHaveText(target.displayName);
  await expect(visibleRow.locator('button[aria-current="true"]')).toHaveCount(1);
  const request = method => wire.slice(before).find(item => item.direction === 'request' &&
    item.value.method === method && item.value.params?.componentId === target.id)?.value;
  const response = call => call && wire.slice(before).find(item => item.direction === 'server-response' && item.value.id === call.id)?.value;
  await expect.poll(() => !!response(request('get_component_summary'))).toBe(true);
  const summaryCall = request('get_component_summary'), summary = response(summaryCall);
  assert.equal(summaryCall.sessionId, observationRequest.sessionId);
  assert.equal(summary.ok, true);
  assert(isGetComponentSummaryResult(summary.result, {componentId: target.id}));
  await expect.poll(() => !!response(request('overlay.highlight_component'))).toBe(true);
  const highlightCall = request('overlay.highlight_component');
  assert.equal(highlightCall.sessionId, observationRequest.sessionId);
  assert.equal(response(highlightCall).ok, true);
  return {componentId: target.id, displayName: target.displayName, wire: wire.slice(before)};
}

export async function expectObservationCurrentRetained({expect, runtime, target}) {
  await expect(runtime.locator('.dv-runtime-selection h3')).toHaveText(target.displayName);
  const id = target.componentId.replace(/["\\]/g, '\\$&');
  await expect(runtime.locator(`.exploration-row[data-tree-node-id="${id}"] button[aria-current="true"]`)).toHaveCount(1);
}
