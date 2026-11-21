/** @aiPurpose Read only the API-owned finite, inert bootstrap at the actual mounted UI location. */
import {SERVICE_PROTOCOL, WORKBENCH_BOOTSTRAP_ID, readWorkbenchBootstrap, workbenchBootstrapSchema, createServiceLayout, type WorkbenchBootstrap} from '@dancingai/api/service';

export type BootstrapState = {state: 'ready'; value: WorkbenchBootstrap} | {state: 'missing'} | {state: 'invalid'; message: string};

/** @aiPurpose Bind this document to its explicitly supplied service location. @aiUsage Call at shell startup; no requests, evaluation, path guessing or credential extraction occurs. */
export function readMountedWorkbenchBootstrap(document: Document, location: Pick<Location, 'origin' | 'pathname'>): BootstrapState {
  try {
    const elements = document.querySelectorAll(`[id="${WORKBENCH_BOOTSTRAP_ID}"]`);
    if (elements.length > 1) throw Error('本页存在多个服务入口，请由宿主提供唯一入口。');
    const element=elements[0];
    if (element && element.tagName !== 'SCRIPT') throw Error('服务入口必须是非执行 JSON。');
    if (element && (element.textContent?.length ?? 0) > 16384) throw Error('服务入口超出大小限制。');
    const value = readWorkbenchBootstrap(document);
    if (!value) {
      // Root dev explicitly supplies the service; production still requires its mounted bootstrap.
      const endpoint = import.meta.env.DEV && import.meta.env.DANCINGAI_ENDPOINT; 
      if (!endpoint) return {state: 'missing'};
      return {state: 'ready', value: workbenchBootstrapSchema.parse({protocol: SERVICE_PROTOCOL, endpoint: new URL(endpoint).href,
        uiBase: createServiceLayout(endpoint).uiPath, server: {id: 'dancingai-development', name: 'DancingAI development'}, profile: 'inspection', access: {mode: 'public'}})};
    }
    const layout = createServiceLayout(value.endpoint);
    if (layout.origin !== location.origin || value.uiBase !== layout.uiPath || value.uiBase !== location.pathname) throw Error('服务入口与当前管理页位置不符。');
    return {state: 'ready', value};
  } catch (error) {
    return {state: 'invalid', message: error instanceof SyntaxError ? '服务入口不是有效 JSON。' : error instanceof Error ? error.message : '服务入口无效。'};
  }
}
