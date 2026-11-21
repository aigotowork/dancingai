/** @aiPurpose Compose explicit original-plan inspection and independent provider receipt observation without any writer acquisition. */
import {inspectProductPlan} from '@dancingai/feedback/intent-history/node';
import {observeHistoryReceipt, observeProductPlan, verifyCaptureReceipt} from '@dancingai/feedback/intent-history';
import type {ActionPlan, IntentHistoryTarget, ProductPlanHistory} from '@dancingai/feedback/intent-history';
import {openFeedbackHistory} from '@dancingai/feedback/history-reading/node';
import {openCaptureHistory} from '@icomment/sources/delivery/history-reading/node';
import {openCliImportHistory} from '@icomment/sources/cli/history-reading';
import {canonicalJson} from '@dancingai/feedback/history-model';
import {checkPlanConfiguration, readLocalConfiguration} from '../configuration.js';
import type {LocalConfiguration} from '../configuration.js';
import type {resolveRecovery} from './recovery-arguments.js';

const limits = (maxBytes: number) => ({maxFileBytes: Math.min(maxBytes, 67108864), maxTotalBytes: maxBytes, maxEntries: 4096});
const failureExit = (reason: string) => ['missing', 'io', 'closed'].includes(reason) ? 2 : 1;

/** @aiPurpose Read an exact original initialization session through the independent plan reader. @aiUsage Configuration binds original identity before any historical provider observation; no sidecars are updated. */
export async function readHistorySession(path: string, config: LocalConfiguration): Promise<ActionPlan<'initializeProject'>> {
  const found = await inspectProductPlan({path, limits: limits(8 * 1024 * 1024)});
  if (found.status !== 'available') throw new TypeError(found.message);
  const plan = found.value.inspection.plan;
  if (plan.operation !== 'initializeProject') throw new TypeError('Session must be the original initializeProject plan');
  checkPlanConfiguration(plan, config);
  // The public reader validated the operation and its corresponding request together.
  return plan as ActionPlan<'initializeProject'>;
}

/** @aiPurpose Return versioned read-only facts with separate provider observations. @aiUsage The executable prints output and exit code; this call owns and closes only its newly opened history readers. */
export async function runRecovery(input: ReturnType<typeof resolveRecovery>, signal: AbortSignal): Promise<{exitCode: number; output: unknown}> {
  const cleanupErrors: string[] = [];
  const close = async (reader: {close(): Promise<void>}) => {
    try { await reader.close(); }
    catch (error) { cleanupErrors.push(error instanceof Error ? error.message : String(error)); }
  };
  try {
    const result = await inspectRecovery(input, signal, close);
    return {...result, exitCode: result.exitCode === 0 && cleanupErrors.length ? 3 : result.exitCode};
  } finally {
    for (const cleanupError of cleanupErrors) process.stderr.write(`${JSON.stringify({cleanupError})}\n`);
  }
}

async function inspectRecovery(input: ReturnType<typeof resolveRecovery>, signal: AbortSignal, close: (reader: {close(): Promise<void>}) => Promise<void>): Promise<{exitCode: number; output: unknown}> {
  const config = await readLocalConfiguration(input.configPath);
  signal.throwIfAborted();
  const base = {reportVersion: 'icomment.intent-inspection/1', mode: 'read-only', effects: 'none'};
  if (input.kind === 'product') {
    const found = await inspectProductPlan({path: input.planPath, limits: limits(input.maxBytes)});
    if (found.status !== 'available') return {exitCode: failureExit(found.reason), output: {...base, kind: 'product', result: found}};
    checkPlanConfiguration(found.value.inspection.plan, config);
    const target = originalTarget(found.value, config);
    if (input.planOnly) return {exitCode: 0, output: {...base, kind: 'product', record: found.value, provider: {state: 'not-requested'}}};
    signal.throwIfAborted();
    const opened = await openProvider(input.historySource ?? config.dataDir, target);
    if (opened.status !== 'available') return {exitCode: 2, output: {...base, kind: 'product', record: found.value, provider: opened}};
    try {
      signal.throwIfAborted();
      const result = await observeProductPlan(found.value, {target, lookup: async key => observeHistoryReceipt(opened.value, target, key)});
      const known = result.status === 'available' && (result.value.provider.state === 'recorded' || result.value.record.inspection.outcome !== undefined);
      return {exitCode: result.status === 'available' ? known ? 0 : 2 : failureExit(result.reason), output: {...base, kind: 'product', result}};
    } finally {await close(opened.value);}
  }
  const session = await readHistorySession(input.sessionPath, config);
  const target: IntentHistoryTarget = {backend: config.storage.backend ?? 'sqlite', dataDir: config.dataDir, ...session.scope};
  if (input.kind === 'import') {
    const opened = await openCliImportHistory({directory: input.journal, target, limits: {maxEntries: 4096, maxBytes: input.maxBytes, maxFileBytes: input.maxBytes}, verifyReceipt: (request, receipt) => verifyCaptureReceipt(session.scope, request, receipt)});
    if (opened.status !== 'available') return {exitCode: failureExit(opened.reason), output: {...base, kind: 'import', result: opened}};
    try {
      signal.throwIfAborted();
      const record = opened.value.inspect(), bytes = opened.value.bytes(input.item);
      if (record.status !== 'available') return {exitCode: failureExit(record.reason), output: {...base, kind: 'import', result: record}};
      if (bytes.status !== 'available') return {exitCode: failureExit(bytes.reason), output: {...base, kind: 'import', result: bytes}};
      const original = session.request.initialization.source;
      if (record.value.plan.sourceBinding.sourceId !== original.sourceId || record.value.plan.descriptor.sourceVersion !== original.sourceVersion || canonicalJson(record.value.plan.descriptor.profile) !== canonicalJson(original.profile)) throw new TypeError('Batch source binding/profile differs from the original initialization session');
      const evidence = bytes.value.map(value => ({evidenceKey: value.evidenceKey, byteLength: value.bytes.byteLength, base64: Buffer.from(value.bytes).toString('base64')}));
      if (input.planOnly) return {exitCode: 0, output: {...base, kind: 'import', record: record.value, item: input.item, evidence, provider: {state: 'not-requested'}}};
      const provider = await openProvider(input.historySource ?? config.dataDir, target);
      if (provider.status !== 'available') return {exitCode: 2, output: {...base, kind: 'import', record: record.value, item: input.item, evidence, provider}};
      try {
        signal.throwIfAborted();
        const result = await opened.value.observe(input.item, {target, lookup: async key => observeHistoryReceipt(provider.value, target, key)});
        const known = result.status === 'available' && (result.value.provider.state === 'recorded' || ['committed', 'rejected'].includes(result.value.record.state.items[input.item]!.phase));
        return {exitCode: result.status === 'available' ? known ? 0 : 2 : failureExit(result.reason), output: {...base, kind: 'import', item: input.item, evidence, result}};
      } finally {await close(provider.value);}
    } finally {await close(opened.value);}
  }
  const opened = await openCaptureHistory({directory: input.journal, target, limits: {maxEntries: 4096, maxBytes: input.maxBytes, maxDatabaseBytes: input.maxBytes}, verifyReceipt: (request, receipt) => verifyCaptureReceipt(session.scope, request, receipt)});
  if (opened.status !== 'available') return {exitCode: failureExit(opened.reason), output: {...base, kind: 'capture', result: opened}};
  try {
    signal.throwIfAborted();
    const record = opened.value.inspect(input.reference);
    if (record.status !== 'available') return {exitCode: failureExit(record.reason), output: {...base, kind: 'capture', result: record}};
    if (input.planOnly) return {exitCode: 0, output: {...base, kind: 'capture', source: opened.value.source, record: record.value, provider: {state: 'not-requested'}}};
    const provider = await openProvider(input.historySource ?? config.dataDir, target);
    if (provider.status !== 'available') return {exitCode: 2, output: {...base, kind: 'capture', source: opened.value.source, record: record.value, provider}};
    try {
      signal.throwIfAborted();
      const result = await opened.value.observe(input.reference, {target, lookup: async key => observeHistoryReceipt(provider.value, target, key)});
      const known = result.status === 'available' && (result.value.provider.state === 'recorded' || ['committed', 'rejected'].includes(result.value.record.delivery.status));
      return {exitCode: result.status === 'available' ? known ? 0 : 2 : failureExit(result.reason), output: {...base, kind: 'capture', source: opened.value.source, result}};
    } finally {await close(provider.value);}
  } finally {await close(opened.value);}
}

function originalTarget(record: ProductPlanHistory, config: LocalConfiguration): IntentHistoryTarget {
  return {backend: config.storage.backend ?? 'sqlite', dataDir: config.dataDir, projectId: record.inspection.plan.scope.projectId, actor: config.actor};
}
function openProvider(dataDirectory: string, target: IntentHistoryTarget) {
  return openFeedbackHistory({sourceId: dataDirectory, backend: target.backend, dataDirectory, projectId: target.projectId});
}
