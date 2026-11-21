/** Runtime adapter for the Inspection-owned portable provider contract. */
import {isComponentExplorationResult, type ComponentExplorationParams, type ComponentExplorationResult} from '@dancingai/inspection-contracts/protocol';
import {projectExplorationComponents} from '@dancingai/inspection/overlay';
import {captureStructure, CONTEXT_MAX_NODES, type InspectionProvider, type InspectionStructure, type ContextCapture} from '@dancingai/inspection-contracts/context';
import type {PageV2Scope} from '../v2/contracts.js';
import {captureRuntimeContext, captureRuntimeVisuals} from './capture.js';

/** Shared by live explorer and frozen structure reads; authority remains in the Page scope. */
export async function readRuntimeExploration(scope: PageV2Scope, params: ComponentExplorationParams, signal?: AbortSignal): Promise<ComponentExplorationResult> {
  const current = () => {if (signal?.aborted || !scope.isCurrent()) throw new Error('原页面范围已结束。');};
  current();
  const result = await scope.transport.request({method: 'get_component_exploration', sessionId: scope.session.id, params});
  current();
  if (!isComponentExplorationResult(result, params)) throw new Error('组件结构数据无法验证。');
  return scope.frameTarget && result.kind === 'inventory' ? {...result,boxes:[]} : result;
}

export function createRuntimeInspectionProvider(scope: PageV2Scope, document: Document): InspectionProvider {
  if(scope.frameTarget){const target=scope.frameTarget;return {kind:'runtime',scopeId:scope.key,isCurrent:scope.isCurrent,readStructure:input=>target.invoke('runtime.readStructure',input),capture:async(id,signal)=>{signal?.throwIfAborted();const value=await target.invoke<ContextCapture>('runtime.capture',{target:{kind:'component',id,scopeId:scope.key}});signal?.throwIfAborted();return value;}};}

  async function readStructure(input: {rootId?: string; selectedId?: string; depth?: number; technical?: boolean}, signal?: AbortSignal): Promise<InspectionStructure> {
    const depthLimit = input.depth ?? 1;
    if (!Number.isSafeInteger(depthLimit) || depthLimit < 1) throw new Error('结构深度必须是正整数。');
    const result = await readRuntimeExploration(scope, {kind: 'inventory', technical: input.technical || !!input.selectedId}, signal);
    if (result.kind !== 'inventory') throw new Error('组件结构数据无法验证。');
    const capturedAt = new Date().toISOString();
    const semantic = new Set(projectExplorationComponents(result.components, false).map(component => component.id));
    const original = new Map(result.components.map(component => [component.id, component]));
    const projectedIds = new Set(result.components.filter(component => input.technical || semantic.has(component.id) || component.id === input.rootId || component.id === input.selectedId).map(component => component.id));
    const components = result.components.filter(component => projectedIds.has(component.id)).map(component => {
      if (input.technical) return component;
      const seen = new Set([component.id]); let parentId = component.parentId;
      while (parentId && !projectedIds.has(parentId) && !seen.has(parentId)) {seen.add(parentId); parentId = original.get(parentId)?.parentId;}
      const {parentId: _originalParent, ...facts} = component;
      return {...facts, ...(parentId && projectedIds.has(parentId) && !seen.has(parentId) ? {parentId} : {})};
    });
    const byId = new Map(components.map(component => [component.id, component]));
    if (input.rootId && !byId.has(input.rootId)) throw new Error('结构根对象不在当前有界清单中。');
    const gaps: string[] = [];
    let omitted = false;
    const nodes = components.filter(component => {
      let cursor = component, depth = 1;
      const seen = new Set([cursor.id]);
      while (cursor.id !== input.rootId && cursor.parentId && byId.has(cursor.parentId)) {
        if (seen.has(cursor.parentId)) {gaps.push(`组件父链循环：${component.id}`); return false;}
        cursor = byId.get(cursor.parentId)!; seen.add(cursor.id); depth++;
      }
      if (input.rootId && cursor.id !== input.rootId) return false;
      if (depth > depthLimit) {omitted = true; return false;}
      return true;
    }).map(component => {
      const box = result.boxes.find(item => item.componentId === component.id);
      if (component.parentId && !byId.has(component.parentId)) gaps.push(`父节点未包含：${component.id}`);
      if (box?.basis === 'descendant-dom') gaps.push(`边界来自后代 DOM：${component.id}`);
      return {id: component.id, label: component.displayName, provenance: 'runtime' as const,
        semantic: semantic.has(component.id) || component.id === input.selectedId, childCount: component.childCount, ...(component.source ? {source: {...component.source}} : {}),
        ...(component.parentId ? {parentId: component.parentId} : {}), ...(box ? {box: {...box.box}} : {})};
    });
    if (result.truncated) gaps.push('Runtime 组件清单已截断。');
    if (omitted) gaps.push('仅返回指定深度内的组件。');
    if (nodes.some(node => !node.box)) gaps.push('部分组件没有可测量边界。');
    return {basis: 'runtime', capturedAt, nodes, truncated: result.truncated || omitted, gaps};
  }
  return {kind: 'runtime', scopeId: scope.key, isCurrent: scope.isCurrent,
    readStructure: input => readStructure(input),
    async capture(nodeId, signal): Promise<ContextCapture> {
      const originalUrl = document.location.href;
      const current = () => {if (signal?.aborted || !scope.isCurrent() || document.location.href !== originalUrl) throw new Error('原页面范围已结束。');};
      current();
      let snapshot = await captureRuntimeContext(scope, document, nodeId, signal);
      let structure: ContextCapture['structure'];
      try {
        structure = captureStructure(await readStructure({technical: true, depth: CONTEXT_MAX_NODES}, signal), nodeId);
      } catch (error) {
        if (signal?.aborted || !scope.isCurrent()) throw error;
        snapshot = {...snapshot, gaps: [...snapshot.gaps, `结构未收入：${error instanceof Error ? error.message : '读取失败'}`]};
      }
      let visual: ContextCapture['visual'];
      try {const result = await captureRuntimeVisuals(scope, document, {type: 'component', componentId: nodeId}, signal); visual = result.visual; snapshot = {...snapshot, gaps: [...snapshot.gaps, ...result.gaps]};}
      catch (error) {if (signal?.aborted || !scope.isCurrent()) throw error; snapshot = {...snapshot, gaps: [...snapshot.gaps, `Images unavailable: ${error instanceof Error ? error.message : 'capture failed'}`]};}
      current();
      return {snapshot, ...(structure ? {structure} : {}), ...(visual?.length ? {visual} : {})};
    },
  };
}
