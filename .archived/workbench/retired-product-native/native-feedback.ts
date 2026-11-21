/** Freeze only explicitly selected and disclosed Native fields into an ordinary Feedback attachment. */
import type {FeedbackAttachment, FeedbackLocalInspectionDiscovery} from '@dancingai/api/feedback';
import type {ComponentWorkspaceReader} from '@dancingai/inspection-page/inspection-ui/workspace/components';
import type {RuntimeSession} from '@dancingai/inspection-contracts/protocol';
import type {ServiceAdmission} from '../../service-feedback/admission';
import type {InspectionPeer} from '../../inspection/AdmittedInvestigation';
import {feedbackSubmissions, newConversation, newSubmission} from '../../service-feedback/conversations/drafts';
import {nativeSessionKey} from './native-session';

type NativeFeedbackPolicy = NonNullable<FeedbackLocalInspectionDiscovery['feedbackExport']>;
export type NativeFeedbackField = NativeFeedbackPolicy['fields'][number];

/** The host must explicitly supply this policy. Local addresses and matching names provide no authority. */
export function nativeFeedbackPolicy(admission: ServiceAdmission, spaceId: string, session: RuntimeSession): NativeFeedbackPolicy | undefined {
  const inspection = admission.client.discovery.inspection;
  if (!admission.isCurrent() || inspection?.mode !== 'local' ||
      !admission.client.discovery.spaces.find(space => space.id === spaceId)?.capabilities.create) return;
  // Kept on the native discovery union; no authenticated fallback.
  const policy = inspection.feedbackExport;
  if (policy?.spaceId !== spaceId || policy.projectId !== session.projectId) return;
  return policy;
}

type NativeDraftOptions = {
  admission: ServiceAdmission;
  spaceId: string;
  session: RuntimeSession;
  peer: InspectionPeer;
  reader: ComponentWorkspaceReader;
  fields: readonly NativeFeedbackField[];
  isSelected(): boolean;
};

/** Verify original admission and document, then freeze already-read values without issuing new component reads. */
export async function prepareNativeFeedbackDraft({admission, spaceId, session, peer, reader, fields, isSelected}: NativeDraftOptions) {
  const state = reader.getState(), component = reader.getView().selectedComponent;
  const policy = nativeFeedbackPolicy(admission, spaceId, session);
  if (!component || !isSelected() || !policy || !fields.length ||
      new Set(fields).size !== fields.length || fields.some(field => !policy.fields.includes(field))) {
    throw new Error('当前组件材料未获准带入此反馈范围。');
  }
  if (fields.includes('state') && (state.componentState.status !== 'ready' || state.componentState.data.status !== 'found')) {
    throw new Error('请先读取当前组件状态。');
  }
  if (fields.includes('source') && (state.componentSource.status !== 'ready' || !state.componentSource.data)) {
    throw new Error('当前组件没有可携带的源码位置。');
  }
  const key = JSON.stringify([admission.namespace, spaceId, '']);
  const editable = () => {
    const draft = feedbackSubmissions.get(key);
    return !draft?.attempt && !draft?.pendingUploads;
  };
  if (!editable()) throw new Error('请先核对原提交或完成附件处理。');
  const connection = peer.transport.getConnectionSnapshot();
  if (connection.status !== 'connected') throw new Error('原在线检查已断开。');
  const sessions = await peer.listSessions();
  if (!isSelected() || !admission.isCurrent() || reader.getState() !== state ||
      peer.transport.getConnectionSnapshot().status !== 'connected' ||
      peer.transport.getConnectionSnapshot().authentication?.generation !== connection.authentication?.generation ||
      sessions.filter(value => value.id === session.id).length !== 1 ||
      !sessions.some(value => nativeSessionKey(value) === nativeSessionKey(session)) ||
      JSON.stringify(nativeFeedbackPolicy(admission, spaceId, session)) !== JSON.stringify(policy) || !editable()) {
    throw new Error('原组件、文档或发布许可已变化，请重新选择材料。');
  }
  const capturedAt = new Date().toISOString();
  const observedState = state.componentState.status === 'ready' && state.componentState.data.status === 'found'
    ? state.componentState.data : undefined;
  const snapshot = observedState && {...observedState.snapshot, ...(observedState.snapshot.hooks ? {
    hooks: observedState.snapshot.hooks.map(hook => {
      const {source, ...value} = hook;
      return fields.includes('source') ? hook : value;
    }),
  } : {})};
  const material = {
    kind: 'native-component-observation',
    version: 1,
    origin: {serverId: peer.instanceId, projectId: session.projectId, sessionId: session.id, connectedAt: session.connectedAt,
      componentId: component.id, spaceId, admissionGeneration: admission.generation},
    capturedAt,
    fields: [...fields],
    ...(fields.includes('identity') ? {identity: {id: component.id, displayName: component.displayName, useSiteId: component.useSiteId}} : {}),
    ...(fields.includes('state') && observedState ? {state: snapshot, adapterErrors: observedState.adapterErrors} : {}),
    ...(fields.includes('source') && state.componentSource.status === 'ready' ? {source: state.componentSource.data} : {}),
    limitations: ['所选组件的已读材料；不是完整页面或保存的 Context。',
      fields.includes('source') ? '源码仅含运行时位置元数据，未采集文件正文或核对构建版本。' : '未携带源码位置。',
      ...(!fields.includes('state') ? ['未携带状态。'] : [])],
  };
  const bytes = new TextEncoder().encode(JSON.stringify(material, null, 2));
  if (bytes.length > 1024 * 1024) throw new Error('组件材料超过 1 MiB，请减少携带字段。');
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const attachment: FeedbackAttachment = {name: 'native-component.json', mediaType: 'application/json', bytesBase64: btoa(binary)};
  const conversation = newConversation();
  conversation.title = fields.includes('identity') ? component.displayName : '组件材料';
  conversation.comments[0].attachments = [attachment];
  const draft = feedbackSubmissions.get(key) ?? newSubmission();
  const empty = draft.conversations.length === 1 && !draft.conversations[0].conversationId &&
    !draft.conversations[0].title && !draft.conversations[0].target &&
    !draft.conversations[0].comments.some(comment => comment.body || comment.target || comment.attachments.length || comment.contextRefs.length);
  if (!empty && draft.conversations.reduce((count, value) => count + value.comments.length, 0) >= 100) {
    throw new Error('当前草稿已达到 100 条评论上限，请先处理原草稿。');
  }
  feedbackSubmissions.set(key, {...draft, conversations: empty ? [conversation] : [...draft.conversations, conversation]});
  return conversation.id;
}
