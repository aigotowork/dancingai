/** @aiPurpose Describe real workspace identity and per-provider readiness across product areas without manufacturing clients or authority. */
import type {FeedbackServiceDiscovery, FeedbackSpace} from '@dancingai/api/feedback';
import type {LocalSession} from '../../../local/ui/src/app/focused/LocalOverview';
import type {HostConfiguration} from '../../../local/ui/src/files/composition/configuration';
export type ProductArea = 'overview'|'feedback'|'contexts'|'files'|'history'|'recovery'|'source-builds'|'resources'|'connections';
export type ViewTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
export type ProviderBoundary = {state: 'available' | 'unconfigured' | 'select-scope' | 'requires-admission' | 'denied' | 'error'; label: string; detail: string};
export type ServiceIdentityView = {
  server: FeedbackServiceDiscovery['server']; actor: FeedbackServiceDiscovery['actor']; spaces: FeedbackSpace[];
  selectedSpaceId: string; selectedSpace?: FeedbackSpace; permissions?: FeedbackSpace['capabilities']; source: FeedbackServiceDiscovery;
};
/** @aiPurpose Keep original identity and separate selected scope from its optional grant. @aiUsage Missing selectedSpace means no usable scope even if a route contains a spaceId; provider still checks each operation. */
export function frameIdentity(source: FeedbackServiceDiscovery, selectedSpaceId: string): ServiceIdentityView {
  const selectedSpace = source.spaces.find(space => space.id === selectedSpaceId);
  return {source, server: source.server, actor: source.actor, spaces: source.spaces, selectedSpaceId, selectedSpace, permissions: selectedSpace?.capabilities};
}
/** @aiPurpose Expose service provider boundaries. Authenticated history owns its independent project admission. */
export function serviceProviderBoundaries(discovery: FeedbackServiceDiscovery, spaceId: string, native?: ProviderBoundary): Record<ProductArea, ProviderBoundary> {
  const space = discovery.spaces.find(item => item.id === spaceId);
  const scoped: ProviderBoundary = space ? {state: 'available', label: '当前范围已准入', detail: space.name}
    : spaceId ? {state: 'denied', label: '原范围未准入', detail: spaceId} : {state: 'select-scope', label: '选择工作范围', detail: '只选择当前身份已准入的Space。'};
  const history: ProviderBoundary = discovery.inspection?.mode === 'authenticated' && discovery.inspection.clientPath
    ? native ?? {state: 'requires-admission', label: '待独立项目准入', detail: 'HTTP身份不替代Native项目凭据。'}
    : {state: 'unconfigured', label: '认证历史未配置', detail: '当前Native模式不提供认证历史；不会生成替代资料。'};
  return {overview: scoped, feedback: scoped, contexts: scoped,
    files: {state: 'unconfigured', label: '本地来源未配置', detail: '选择明确本地Source的工作台；服务profile不推断系统目录。'},
    history: space ? history : scoped,
    'source-builds': scoped,
    recovery: scoped, resources: {state: 'available', label: '当前能力说明', detail: '按实际provider与准入分别说明，导航不授予能力。'},
    connections: {state: 'available', label: '当前服务身份', detail: discovery.server.id}};
}
/** @aiPurpose Project only explicitly configured local providers; local is not a service Space or Native credential. @aiUsage A configured source still needs original binding/selected path/version; writable config alone cannot grant a save. */
export function localProviderBoundaries(session: LocalSession, configuration: HostConfiguration): Record<ProductArea, ProviderBoundary> {
  const ready = (enabled: boolean, label: string): ProviderBoundary => enabled ? {state: 'available', label, detail: session.instanceId} : {state: 'unconfigured', label: '未配置provider', detail: label};
  return {overview: ready(true, configuration.label), feedback: ready(session.current, '本地反馈需原root准入'),
    contexts: ready(false, '本地profile未提供服务Context目录'),
    files: ready(session.sourceFiles && configuration.sources.length > 0, '明确Source内的文件'), history: ready(session.history, '只读原历史副本'), 'source-builds': ready(false, '服务发布版本'),
    recovery: ready(session.recovery || session.sourceFiles, '原操作副本与本窗口Source保存回执分别核对'), resources: ready(true, '当前配置能力'), connections: ready(true, '本地主机与明确Source')};
}
