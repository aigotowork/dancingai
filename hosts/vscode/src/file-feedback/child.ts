/** @aiPurpose Composes current-file public services in the explicitly selected standalone Node child. */
import { stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import {observeWork, WorkRuntime} from '@icomment/xschema';
import { createFeedback, type FileFeedbackOwner, type FileFeedback, type FileFeedbackInput } from '@dancingai/feedback/node';
import {bindFeedbackContract} from '@dancingai/feedback/provider';
import {createRouterClient} from '@orpc/server';
import { readFileFeedbackConfiguration, previewFileFeedbackConfiguration, updateFileFeedbackConfiguration } from '@dancingai/feedback/storage/files';
import { checkMessage, FILE_LIMITS, type FileRequest } from './protocol.js';
import {boundReadPresentation, presentAnnotations} from './reading-presentation.js';
import {ContractReviewClient} from './review-client.js';
import {reviewOperations, type ReviewCalls} from './review-provider.js';
import {FileProgressSender} from './progress.js';
import {profileTransport} from './work-diagnostics.js';

const selection = process.argv[2];
if (!selection || !process.send || !process.connected) throw new Error('Current-file child requires its owned IPC channel and selected workspace.');
let workspacePath: string;
let mutations = Promise.resolve(), stopped = false;
const active = new Set<Promise<void>>();
const progressSenders = new Map<number, {operation: FileRequest['operation']; sender: FileProgressSender}>();
let feedback: FileFeedbackOwner | undefined, current: FileFeedback | undefined;
let binding: Promise<void> = Promise.resolve(), boundPreferences: string | undefined, configurationChanged = false;
const workMetrics = process.env.ICOMMENT_WORK_PROFILE === '1', detailedTrace = process.env.ICOMMENT_WORK_TRACE === '1', pathTrace = process.env.ICOMMENT_WORK_PATHS === '1';
const workTrace = workMetrics || detailedTrace || pathTrace ? `editor-${randomBytes(12).toString('hex')}` : undefined;
// This host's mixed scope expansion needs more contexts than Context's 256-path default; wire and cell bounds stay unchanged.
const workRuntime = workTrace ? new WorkRuntime({policy: {enabled: true, traces: pathTrace, metrics: workMetrics},
  limits: {trace: {paths: 320}}, timeline: detailedTrace}) : undefined;

/** Forward optional diagnostics without awaiting stderr or changing request settlement.
 * Frames are finite; the consumer must detect missing parts/end or linked operations.
 * A root end describes callbacks received by root settlement, not future shared work. */
function profiledExecute(request: FileRequest, progress: FileProgressSender): Promise<unknown> {
  if (!workTrace) return execute(request, progress);
  const traceId = workTrace, operationId = `request-${request.id}`;
  const onProfile = profileTransport({id: request.id, traceId, operationId}, {write(line) {
    if (process.stderr.destroyed || !process.stderr.writable || process.stderr.writableLength + Buffer.byteLength(line) > 32 * 1024) return false;
    process.stderr.write(line); return true;
  }});
  return observeWork({runtime: workRuntime, traceId, operationId, onProfile}, () => execute(request, progress));
}
function stopProgress(id: number): void {
  const value = progressSenders.get(id); progressSenders.delete(id);
  if (!value) return;
  const summary = value.sender.stop();
  if (summary.sent || summary.suppressed || summary.dropped) console.error('[iComment] query.progress.closed', JSON.stringify({id, operation: value.operation, ...summary}));
}
const queryPolicy: FileFeedbackInput['query'] = {
  sourceCache: 'auto', refresh: {intervalMs: 300000},
  limits: {max_sources: 100_000, max_source_bytes: 256 * 1024 * 1024, max_staging_bytes: 256 * 1024 * 1024,
    max_projection_bytes: 256 * 1024 * 1024, max_queries: 256, max_answer_bytes: 64 * 1024 * 1024},
};
function currentFeedback(request: FileRequest): Promise<FileFeedback> {
  const preferences = JSON.stringify(request.preferences ?? {});
  const next = binding.then(async () => {
    if (current && preferences === boundPreferences && !configurationChanged) return current;
    const input: FileFeedbackInput = {storage: {kind: 'files'}, cwd: workspacePath, workspaceRoot: workspacePath,
      placement: request.preferences?.placement, scan: request.preferences?.scan, query: queryPolicy,
      budgets: {max_total_bytes: 256 * 1024 * 1024, max_cell_bytes: 8 * 1024 * 1024, max_result_bytes: 32 * 1024 * 1024,
        max_response_bytes: 36 * 1024 * 1024, max_diagnostics: 1024}};
    current = feedback ? await feedback.bind(input) : feedback = await createFeedback(input);
    boundPreferences = preferences; configurationChanged = false;
    return current;
  });
  binding = next.then(() => undefined, () => undefined);
  return next;
}
let shutdownTimer: NodeJS.Timeout | undefined, closing: Promise<void> | undefined;
function closeOwner(): Promise<void> {
  stopped = true;
  for (const id of progressSenders.keys()) stopProgress(id);
  return closing ??= (async () => {
    await mutations;
    await binding;
    await feedback?.terminateReads();
    await Promise.allSettled([...active]);
    await feedback?.close();
  })();
}
function disconnected(): void {
  shutdownTimer ??= setTimeout(() => process.exit(1), FILE_LIMITS.closeMs);
  void closeOwner().catch(error => {console.error('[iComment] close.failed', error); process.exitCode = 1;})
    .finally(() => {clearTimeout(shutdownTimer); workRuntime?.close();});
}
process.once('disconnect', disconnected);
async function send(value: unknown): Promise<void> {
  checkMessage(value);
  if (!process.connected) return;
  await new Promise<void>((resolve, reject) => process.send!(value as object, undefined, undefined, (error: Error | null) => error ? reject(error) : resolve()));
}
async function execute(request: FileRequest, progress: FileProgressSender): Promise<unknown> {
  const queryOptions = {onProgress: (value: Parameters<FileProgressSender['update']>[0]) => progress.update(value)};
  if (request.operation === 'close') {await closeOwner(); return null;}
  if (request.operation === 'configurationRead') return readFileFeedbackConfiguration(workspacePath);
  if (request.operation === 'configurationPreview') return previewFileFeedbackConfiguration(workspacePath, request.input!.change, request.input!.sample);
  if (request.operation === 'configurationUpdate') {
    try {return await updateFileFeedbackConfiguration(workspacePath, request.input!.change);}
    finally {configurationChanged = true; await feedback?.invalidate({kind: 'policy_changed'});}
  }
  if (request.operation === 'sourceInputs') return feedback ? feedback.readInputs(request.input!.reference, {cursor: request.input!.cursor, limit: 50, maxBytes: 64 * 1024}) : {error: {code: 'context_unavailable', message: '原查询来源已不可用。'}};
  if (request.operation === 'invalidate' && request.input?.policyChanged) {configurationChanged = true; await feedback?.invalidate({kind: 'policy_changed'}); return null;}
  const current = await currentFeedback(request);
  if (request.operation === 'invalidate') {
    if (request.input?.paths?.some(path => current.paths.relative(path) === '.icomment.yaml' || path === current.workspace.configFile || path === join(workspacePath, '.icomment.yaml'))) configurationChanged = true;
    await feedback!.invalidate(request.input?.paths ? {kind: 'paths', paths: request.input.paths.map(path => current.paths.relative(path))} : {kind: 'unknown'});
    return null;
  }
  if ((request.operation === 'context' || request.operation === 'all') && (request.input!.refresh || request.operation === 'context' && request.input!.changes)) {
    const result = await feedback!.reconcile({selection: {include: current.readingScope.include, exclude: current.readingScope.exclude}, verification: request.input!.refresh ? 'content' : 'changes', onProgress: value => progress.update({phase: 'maintenance', view: 'reconcile', progress: value})});
    console.error('[iComment] query.maintenance', JSON.stringify({id: request.id, operation: request.operation, ...result}));
    if ('error' in result) {
      // A failed refresh has no accepted observation. Keep its bounded domain facts in the original read shape.
      const displayed = presentAnnotations(result);
      return boundReadPresentation(request.operation === 'context' ? {target: current.paths.relative(request.input!.file), result: displayed} : displayed, request.id);
    }
    if (result.kind === 'closed' || result.kind === 'cancelled') throw new Error('当前读取核对已停止，请重新打开评审范围。');
  }
  if (['context', 'responses', 'all', 'project'].includes(request.operation)) console.error('[iComment] read.scope', JSON.stringify({id: request.id, operation: request.operation, mode: 'indexed', sourceCache: 'auto', ...current.readingScope}));
  // Owner/index/configuration remain native capabilities; domain operations share the validated Client.
  const client = createRouterClient(bindFeedbackContract({feedback: current, queryOptions: () => queryOptions}), {context: {}});
  if (request.operation === 'workspace') return current.workspace;
  if (reviewOperations.includes(request.operation as keyof ReviewCalls)) {
    // Reconciliation above has already applied local refresh semantics.
    const input = request.operation === 'context' || request.operation === 'all' ? {...request.input, refresh: false} : request.input;
    return new ContractReviewClient(client, path => current.paths.relative(path)).call(request.operation as keyof ReviewCalls, input as never);
  }
  throw new Error('Unsupported review operation.');
}
try {
  workspacePath = (await stat(selection)).isFile() ? dirname(selection) : selection;
  const configuration = await readFileFeedbackConfiguration(workspacePath);
  await send({ id: 0, ok: true, value: { root: configuration.root, configuration } });
  process.on('message', value => {
    if (stopped) return;
    let request: FileRequest;
    try {
      checkMessage(value);
      if (!Number.isSafeInteger(value.id) || !['importMaterial', 'resources', 'readMaterial', 'workspace', 'configurationRead', 'configurationPreview', 'configurationUpdate', 'relative', 'context', 'project', 'all', 'read', 'responses', 'sourceInputs', 'create', 'status', 'invalidate', 'close'].includes(String(value.operation))) throw new Error('Invalid finite current-file request.');
      request = value as FileRequest;
    } catch (error) {void send({id: 0, ok: false, error: String(error)}); return;}
    const operation = async (): Promise<void> => {
      const progress = new FileProgressSender(request.id, (frame, done) => {
        if (!process.connected || stopped) {done(new Error('Progress channel ended.')); return;}
        process.send!(frame, undefined, undefined, done);
      });
      progressSenders.set(request.id, {operation: request.operation, sender: progress});
      try {
        const result = await profiledExecute(request, progress);
        stopProgress(request.id);
        await send({id: request.id, ok: true, value: result});
      } catch (error) {
        stopProgress(request.id);
        await send({id: request.id, ok: false, error: error instanceof Error ? error.message : String(error)}).catch(() => {if (process.connected) process.disconnect();});
      } finally {stopProgress(request.id);}
    };
    if (request.operation === 'close') {
      stopped = true;
      void operation().finally(() => {if (process.connected) process.disconnect();});
      return;
    }
    const mutates = ['importMaterial', 'create', 'status', 'configurationUpdate'].includes(request.operation);
    const work = mutates ? mutations.then(operation) : operation();
    if (mutates) mutations = work;
    active.add(work);
    void work.finally(() => active.delete(work));
  });
} catch (error) {
  await send({ id: 0, ok: false, error: error instanceof Error ? error.message : String(error) }).catch(() => undefined);
  if (process.connected) process.disconnect();
  process.exitCode = 1;
}
