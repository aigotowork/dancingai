/** @aiPurpose Acquire configured file roots and mount them in the common listener lifecycle. */
import {createContextBinding} from '../context/node.js';
import {randomUUID} from 'node:crypto';
import {createApiHost, type ApiHost, type HostInspection} from '../host.js';
import {createLocalFeedbackBinding} from './binding.js';
import type {LocalFeedbackApplicationOptions} from './node.js';
/** @aiPurpose Open native directory Feedback without initializing any Project store. @aiUsage Always close the returned owner; the optional Inspection binding is owned for this host lifetime. */
export async function createLocalFeedbackApplication(options: LocalFeedbackApplicationOptions): Promise<ApiHost> {
  if ('pageRecording' in options) throw new TypeError('Page recording has been retired; remove pageRecording configuration.');
  let host: ApiHost | undefined;
  const instanceId = randomUUID();
  const {inspection: originalInspection, ...input} = options;
  const inspection: HostInspection | undefined = originalInspection && ('inspection' in originalInspection
    ? {...originalInspection, listSessions: () => originalInspection.inspection.listSessions().map(({route, url, ...session}) => ({
      ...session, ...(route === undefined ? {} : {route}), ...(url === undefined ? {} : {url}),
    })), listRuntimePages: () => originalInspection.inspection.listRuntimePages()}
    : originalInspection);
  const optionsWithInspection = {...input, ...(inspection ? {inspection} : {})};
  if (options.context && options.contextBinding) throw new TypeError('Select context options or an explicit context binding');
  let context: ReturnType<typeof createContextBinding> | undefined = options.contextBinding;
  let localFeedback: Awaited<ReturnType<typeof createLocalFeedbackBinding>> | undefined;
  let pageReview: Awaited<ReturnType<NonNullable<LocalFeedbackApplicationOptions['pageReview']>>> | undefined;
  let browserRecovery: Awaited<ReturnType<NonNullable<LocalFeedbackApplicationOptions['browserRecovery']>>> | undefined;
  let currentFeedback: Awaited<ReturnType<NonNullable<LocalFeedbackApplicationOptions['currentFeedback']>>> | undefined;
  try {
    if (options.roots.length) localFeedback = await createLocalFeedbackBinding(optionsWithInspection, () => host?.origin(), instanceId);
    if (options.context) {
      if (!localFeedback) throw new TypeError('Context requires an original configured directory root');
      const resources = await localFeedback.contextResources(options.context);
      context = createContextBinding({...options.context, resources}, () => host?.origin());
    }
    if (options.currentFeedback && !localFeedback) throw new TypeError('Current Feedback composition requires an explicit directory root');
    const scope = {instanceId, origin() {const value = host?.origin(); if (!value) throw new Error('Local listener is not ready'); return value;}};
    pageReview = await options.pageReview?.(scope);
    browserRecovery = await options.browserRecovery?.(scope);
    if (localFeedback) currentFeedback = await options.currentFeedback?.({...scope, directoryFeedback: localFeedback});
    const {context: _context, contextBinding: _contextBinding, pageReview: _pageReview, browserRecovery: _recovery, currentFeedback: _current, ...configuration} = optionsWithInspection;
    host = createApiHost({...configuration, instanceId, ...(context ? {context} : {}), ...(localFeedback ? {localFeedback} : {}), ...(pageReview ? {pageReview} : {}), ...(browserRecovery ? {browser: browserRecovery} : {}), ...(currentFeedback ? {currentFeedback} : {})}); return host;
  } catch (error) {
    const bindings = [options.feedbackService, context, currentFeedback, pageReview, browserRecovery, localFeedback];
    for (const binding of bindings) binding?.stopAdmission();
    for (const binding of bindings) {try {await binding?.whenDrained(); await binding?.dispose();} catch { /* Continue releasing the other original owners. */ }}
    await options.inspection?.close(); throw error;
  }
}
