/** @aiPurpose Read the versioned temporal envelope without transferring candidate geometry into current-object APIs. */
import {
  COMPONENT_INVENTORY_OBSERVATION_CAPABILITY,
  RPC_METHODS,
  isInventoryGeometryObservationV1,
  type InventoryGeometryObservationV1,
} from '@dancingai/inspection-contracts/protocol';
import {pageSessionId} from '../../feedback-session/identity.js';
import type {PageV2Scope} from '../../v2/contracts.js';

/** @aiPurpose Acquire one explicitly requested inventory observation. @aiUsage Return the entire correlated envelope; local cancellation fences publication and never redirects to the fresh method. */
export async function readRuntimeInventoryObservation(
  scope: PageV2Scope,
  document: Document,
  technical: boolean,
  signal?: AbortSignal,
): Promise<InventoryGeometryObservationV1> {
  const url = document.location.href;
  const current = () => {
    if (signal?.aborted || !scope.isCurrent() || document.defaultView?.document !== document || document.location.href !== url)
      throw new Error('原页面范围已结束。');
    if (!scope.capabilities.includes(COMPONENT_INVENTORY_OBSERVATION_CAPABILITY))
      throw new Error('当前 Runtime 未提供本轮位置观察；可明确选择当前位置。');
  };
  current();
  const params = {observationId: pageSessionId(document), technical};
  const result = await scope.transport.request({
    method: RPC_METHODS.getComponentInventoryObservation,
    sessionId: scope.session.id,
    params,
  });
  current();
  if (!isInventoryGeometryObservationV1(result, params))
    throw new Error('本轮位置观察数据无法验证；未改用当前位置。');
  current();
  return result;
}
