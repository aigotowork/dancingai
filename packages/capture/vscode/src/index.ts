/** @aiPurpose Exposes the ordinary-text VSCode adapter and consumer-owned desktop host contracts. */
import { randomUUID } from 'node:crypto';
import type * as Vscode from 'vscode';
import { asIsoDateTime } from '@dancingai/feedback/history-model';
import { SOURCE_SDK_CONTRACT_VERSION } from '@icomment/sources';
import type { CaptureFacts, CapturePolicy, FrozenTextInput, SourceAdapter, SourceDescriptor, SourceFailure, SourceResult } from '@icomment/sources';
import { captureFrozenTextNode } from '@icomment/sources/node';
import type { VscodeNavigation } from './navigation.js';
/** @aiPurpose Exposes current selected text without a historical capture envelope. @aiUsage Sample the original selection synchronously; the caller owns workspace authority and persistence. */
export { readEditorTextQuote } from './text-quote.js';
export type { EditorTextQuote } from './text-quote.js';
/** @aiPurpose Exposes proven owned Git comparison acquisition and exact captured history. @aiUsage Explicitly select a side/hunk, retain the original intent and use the existing local/project save workflow. */
export { createVscodeGitComparison } from './git-comparison.js';
export { captureGitSelection } from './git-capture.js';
export { gitHistoryComparison } from './git-history.js';
export type { GitComparisonRequest, GitSideRequest, GitComparison, GitSelection, GitHunk, GitFrozenSide, VscodeGitComparison } from './git-comparison.js';
export type { GitHistoryComparison } from './git-history.js';

/** @aiPurpose Exposes exact readonly history and native observed-candidate lifetime. @aiUsage Bind published readers and explicit current documents; Product acquisition and authoritative capture remain separate. */
export { createVscodeNavigation, readAnnotationHistory } from './navigation.js';
export type { VscodeNavigation, VscodeNavigationBinding, VscodeHistoryReader, VscodeHistory } from './navigation.js';

/** @aiPurpose Exposes the Sources-owned desktop injection contract. @aiUsage Consume these types for Product composition and original-target recovery. */
export type { VscodeProjectTarget, VscodeProjectSession, VscodeProjectAcquisition, VscodeHostDependencies, VscodeHostController, ActivateVscodeHost } from './host-contract.js';
export type { VscodeProjectActions, VscodeActionOutcome, VscodeRegistrationIntent, VscodeRegistrationActions, VscodeReviewIntent, VscodeReviewActions, VscodeNativeActionOperation, VscodeNativeActionInput, VscodeNativeActionIntent, VscodeNativeAction } from './host-contract.js';
export type { VscodeWorkflowOperation, VscodeWorkflowProcessingInput, VscodeWorkflowProcessingPreview, VscodeWorkflowResponse, VscodeWorkflowResponseSelection, VscodeWorkflowDecisionInput, VscodeWorkflowDecisionPreview, VscodeWorkflowIntent, VscodeWorkflowAction, VscodeWorkflowActions } from './workflow-contract.js';
/** @aiPurpose Exposes real native project acquisition, confirmed association and original capture recovery. @aiUsage Inject Product's complete acquire/bindActions dependencies; the preview-only factory remains independent. */
export { activateVscodeHost } from './extension.js';
/** @aiPurpose Exposes native Review commands over a borrowed project session. @aiUsage Close the previous controller before replacing its session binding. */
export { createVscodeNativeReview, VSCODE_NATIVE_REVIEW_COMMANDS } from './native-review.js';
export type { VscodeNativeReviewBinding, VscodeNativeReviewController } from './native-review.js';

export {readEditorSelection, checkOriginalSelection} from "./selection.js";
export type {VscodeSelection} from "./selection.js";
import {checkOriginalSelection, type VscodeSelection} from "./selection.js";
/** @aiPurpose Exposes the ordinary-text SourceAdapter with its local lifetime. @aiUsage Dispose when the extension session ends; no project, registration or persistence is implied. */
export type VscodeSource = SourceAdapter<VscodeSelection> & Vscode.Disposable;

function fail(code: SourceFailure["code"], message: string): {readonly ok: false; readonly error: SourceFailure} {return {ok: false, error: {code, message}};}
function supportedHost(api: typeof Vscode): boolean {return api.env.uiKind === api.UIKind.Desktop && !api.env.remoteName;}

function descriptor(api: typeof Vscode, sourceVersion: string, disposed: boolean, navigationAvailable = false): SourceDescriptor {
  return {
    sourceVersion, sdkContractVersion: SOURCE_SDK_CONTRACT_VERSION,
    profile: {
      sourceType: 'vscode', version: '1', targetKinds: ['text', 'whole-resource'],
      selectorTypes: ['text-quote', 'text-position', 'line-range'], evidenceKinds: ['inline-text', 'structured', 'blob'],
      canResolve: navigationAvailable && supportedHost(api) && api.workspace.isTrusted && !disposed, canCaptureFullRevision: supportedHost(api) && api.workspace.isTrusted && !disposed,
    },
    operations: {
      capture: { status: disposed || !supportedHost(api) ? 'unsupported' : 'conditional', description: disposed ? '预览会话已释放。' : '本地普通文本；单选区；受限工作区只捕获所选文字。' },
      resolve: { status: navigationAvailable && !disposed ? 'conditional' : 'unsupported', description: '需要已绑定的导航会话、明确资源/文档及当前 generation；只读观察，不写入历史。' },
      open: { status: navigationAvailable && !disposed ? 'conditional' : 'unsupported', description: '历史需要完整 basis 的授权读取；当前资源与保留候选是独立动作。' },
    },
  };
}

function freezeText(api: typeof Vscode, selection: VscodeSelection, policy: CapturePolicy, source: SourceDescriptor, signal?: AbortSignal): SourceResult<{ input: FrozenTextInput; environment: Record<string, string | number | boolean> }> {
  const validity = checkOriginalSelection(selection);
  if (!validity.ok) return validity;
  const { document, anchor, active, mode } = selection;
  if (!supportedHost(api) || !['file', 'untitled'].includes(document.uri.scheme)) return fail('unsupported', '本预览仅支持本地桌面的普通文件和未命名文本。');
  if (!Number.isSafeInteger(policy.maxCaptureBytes) || policy.maxCaptureBytes < 0) return fail('invalid-input', '捕获字节预算必须为非负安全整数。');
  if (!document.validatePosition(anchor).isEqual(anchor) || !document.validatePosition(active).isEqual(active)) return fail('invalid-input', '选区超出原文档范围，请重新选择。');
  if (mode === 'whole' && (!api.workspace.isTrusted || policy.context !== 'full')) return fail('unsupported', '整个文件预览需要受信任工作区及完整上下文策略。');
  const originalAnchor = document.offsetAt(anchor);
  const originalActive = document.offsetAt(active);
  if (mode === 'selection' && originalAnchor === originalActive) return fail('invalid-input', '空选区不会自动扩大为整个文件。');
  if (mode === 'selection' && Math.abs(originalActive - originalAnchor) > policy.maxCaptureBytes) return fail('invalid-input', '选区超过本次捕获预算，请缩小选区；不会自动截断目标。');
  const range = new api.Range(anchor, active);
  const selectionPolicy = !api.workspace.isTrusted || policy.context === 'selection';
  const certainlyOverBudget = !selectionPolicy && document.offsetAt(document.lineAt(document.lineCount - 1).range.end) > policy.maxCaptureBytes;
  if (mode === 'whole' && certainlyOverBudget) return fail('invalid-input', '整个文件超出本次捕获预算，请改为明确选择一段文字。');
  const selectedOnly = mode === 'selection' && (selectionPolicy || certainlyOverBudget);
  const text = selectedOnly ? document.getText(range) : document.getText();
  const folder = api.workspace.getWorkspaceFolder(document.uri);
  const relativePath = folder && document.uri.scheme === 'file' ? api.workspace.asRelativePath(document.uri, false) : undefined;
  const label = relativePath ?? document.uri.path.split('/').at(-1) ?? '未命名文本';
  const effectivePolicy = selectedOnly ? { ...policy, context: 'selection' as const } : policy;
  const current = checkOriginalSelection(selection);
  if (!current.ok) return current;
  return {
    ok: true,
    value: {
      input: {
        descriptor: source, captureId: randomUUID(), capturedAt: asIsoDateTime(new Date().toISOString()), text,
        mediaType: 'text/plain', identity: { kind: 'snapshot', mediaType: 'text/plain' },
        resourceHint: { kind: 'file', label, addresses: relativePath ? [{ kind: 'path', value: relativePath, redactions: [] }] : [] },
        selection: mode === 'whole' ? { kind: 'whole' } : { kind: 'range', anchor: selectedOnly ? 0 : originalAnchor, active: selectedOnly ? text.length : originalActive },
        policy: effectivePolicy, signal,
      },
      environment: {
        documentVersion: selection.version, isDirty: document.isDirty, isUntitled: document.isUntitled,
        originalAnchor, originalActive, originalStartLine: range.start.line + 1, originalStartColumn: range.start.character + 1,
        originalEndLine: range.end.line + 1, originalEndColumn: range.end.character + 1,
        representation: selectedOnly ? 'selected-text-rebased' : 'editor-buffer',
        contextLimitedBy: !api.workspace.isTrusted ? 'workspace-trust' : certainlyOverBudget ? 'capture-budget' : policy.context === 'selection' ? 'selection-policy' : 'none',
        trustedWorkspace: api.workspace.isTrusted, languageId: document.languageId,
      },
    },
  };
}

/** @aiPurpose Captures ordinary VSCode text through the shared SourceAdapter and frozen-text helper. @aiUsage Inject the actual VSCode API and extension release version; returned facts remain temporary and unbound to a project. */
export function createVscodeSource(api: typeof Vscode, options: { readonly sourceVersion: string; readonly navigation?: Pick<VscodeNavigation, 'available' | 'resolve' | 'open'> }): VscodeSource {
  let disposed = false;
  return {
    async profile() { return descriptor(api, options.sourceVersion, disposed, options.navigation?.available); },
    async capture(request) {
      if (disposed || request.signal?.aborted) return fail('cancelled', '临时预览已取消。');
      try {
        const frozen = freezeText(api, request.selection, request.policy, descriptor(api, options.sourceVersion, false), request.signal);
        if (!frozen.ok) return frozen;
        const result = await captureFrozenTextNode(frozen.value.input);
        if (disposed || request.signal?.aborted) return fail('cancelled', '临时预览已取消。');
        const validity = checkOriginalSelection(request.selection);
        if (!validity.ok) return validity;
        if (!result.ok) return result;
        const facts: CaptureFacts = {
          ...result.value,
          evidenceFacts: [...result.value.evidenceFacts, {
            evidenceKey: 'vscode-environment', revisionKey: result.value.targetFact.revisionKey,
            capturedAt: result.value.capturedAt, role: 'environment', mediaType: 'application/json',
            state: 'inline', completeness: 'complete', content: { kind: 'structured', value: frozen.value.environment },
          }],
        };
        return { ok: true, value: facts };
      } catch {
        return fail('unavailable', '无法读取原文档或生成预览；原文保持不变，请重试。');
      }
    },
    async resolve(request) { return !disposed && options.navigation?.available ? options.navigation.resolve(request) : fail('unsupported', '请先绑定授权历史读取与明确当前文档。'); },
    async open(request) { return !disposed && options.navigation?.available ? options.navigation.open(request) : { ok: true, value: { status: 'unsupported', description: '尚无活动导航会话。' } }; },
    dispose() { disposed = true; },
  };
}
