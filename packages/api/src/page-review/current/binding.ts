/** @aiPurpose Expose finite same-origin archive preparation using an explicitly admitted Inspection reader. */
import type {RetainedInspectionReader, RetainedInspectionCatalog} from '../../inspection/server/index.js';
import {prepareRetainedFeedback} from '../../page-review-workflow/current/prepare.js';
import type {HostBinding} from '../../host.js';
import type {RetainedFeedbackSession} from './client.js';
import {finiteReadingBinding} from '../reading-http.js';
import {validateRetainedReadingRequest, validateRetainedCatalogueRequest} from '../reading-validators.js';
import type {RetainedCatalogueRequest} from './catalogue-contract.js';
import {requireRetainedSelection, validateRetainedCatalogue} from './catalogue-validation.js';

/** @aiPurpose Compose a pure retained read route into the existing listener. @aiUsage The host supplies the original scope; disposal does not close the borrowed Inspection provider. */
export function createRetainedFeedbackBinding(options: {
  reader: RetainedInspectionReader; catalog?: RetainedInspectionCatalog; authorityId: string; projectId: string; instanceId: string; origin(): string;
}): HostBinding {
  const session: RetainedFeedbackSession = {protocol: 'retained-feedback/1', instanceId: options.instanceId, authorityId: options.authorityId, projectId: options.projectId,
    ...(options.catalog ? {catalog: true} : {}), ...(options.reader.readScreenshot ? {screenshots: true} : {}), ...(options.reader.readReferenceImage ? {referenceImages: true} : {})};
  const missing = {status: 'not-configured' as const, authorityId: options.authorityId, projectId: options.projectId};
  return finiteReadingBinding({prefix: '/api/v1/retained-feedback/', actions: ['session', 'prepare', 'sessions', 'issues', 'trace', 'screenshot', 'reference-image'], origin: options.origin,
    async handle(action, input) {
      if (action === 'session') return session;
      if (input.instanceId !== session.instanceId) throw new Error('Reopen the original retained session; no write has occurred.');
      if (action === 'prepare') {
        if (!validateRetainedReadingRequest(input)) throw new Error('Select the exact original retained revision.');
        return prepareRetainedFeedback(options, input.selection);
      }
      const request = {action, input} as RetainedCatalogueRequest;
      if (!validateRetainedCatalogueRequest(request)) throw new Error('Invalid retained Inspection reading request.');
      requireRetainedSelection(request);
      let result: unknown;
      switch (request.action) {
        case 'sessions': result = options.catalog ? await options.catalog.sessions(request.input.selection) : missing; break;
        case 'issues': result = options.catalog ? await options.catalog.issues(request.input.selection) : missing; break;
        case 'trace': result = await options.reader.read(request.input.selection); break;
        case 'screenshot': result = options.reader.readScreenshot ? await options.reader.readScreenshot(request.input.selection) : missing; break;
        case 'reference-image': result = options.reader.readReferenceImage ? await options.reader.readReferenceImage(request.input.selection) : missing; break;
      }
      return validateRetainedCatalogue(request, session, result);
    },
  });
}
