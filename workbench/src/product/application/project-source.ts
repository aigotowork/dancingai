/** Project Source is an optional same-origin provider. Discovery reads metadata only. */
import {openProjectSourceClient} from '@dancingai/api/local-source';
import {useServiceRead} from '../../service-feedback/use-service-read';
import type {ServiceAdmission} from '../../service-feedback/admission';

export function useProjectSource(admission?: ServiceAdmission) {
  const read = useServiceRead(admission ?? '', async signal => {
    if (!admission || admission.client.discovery.inspection?.mode !== 'local' || new URL(admission.endpoint).origin !== window.location.origin) return {state:'unconfigured' as const};
    let status: number | undefined;
    try {
      const provider = await openProjectSourceClient({endpoint:admission.endpoint, fetch:async (input, init) => {
        const request = new Request(input, init);
        const response = await fetch(request, {signal:AbortSignal.any([signal, admission.signal, request.signal])});
        status = response.status;
        return response;
      }});
      const source = provider.session.sources.find(item => item.id === 'project');
      return source ? {state:'available' as const, source, ...provider} : {state:'unconfigured' as const};
    } catch (error) {
      signal.throwIfAborted();
      admission.signal.throwIfAborted();
      if (status === 401 || status === 403) return {state:'denied' as const};
      if (status === 404) return {state:'unconfigured' as const};
      throw error;
    }
  });
  const state = read.value?.state ?? (read.error ? 'error' as const : 'checking' as const);
  return {...read, state};
}

export type ProjectSource = ReturnType<typeof useProjectSource>;
export const sourceStatus = {
  checking:'正在确认源码来源', available:'项目源码 · 只读', denied:'当前身份不能读取项目源码',
  unconfigured:'当前工作台未提供项目源码', error:'无法确认源码来源',
} satisfies Record<ProjectSource['state'],string>;
