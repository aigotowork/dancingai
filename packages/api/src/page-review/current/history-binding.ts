/** @aiPurpose Read original page-review journal references through the same-origin migration adapter. */
import type {PageReviewHistory} from '../../page-review-workflow/current/index.js';
import {finiteReadingBinding} from '../reading-http.js';
import {validatePageReviewHistoryRequest} from '../reading-validators.js';

/** @aiPurpose Expose original journal inspection and independent receipt observation. @aiUsage The host must supply a closed reader/copy and original target; extension grants never admit this same-origin route. */
export function createPageReviewHistoryBinding(options: {history: PageReviewHistory; instanceId: string; origin(): string}) {
  return finiteReadingBinding({prefix: '/api/v1/page-review-history/', actions: ['session', 'list', 'inspect', 'observe'], origin: options.origin,
    async handle(action, input) {
      if (action === 'session') return {protocol: 'page-review-history/1', instanceId: options.instanceId, source: options.history.source};
      if (!validatePageReviewHistoryRequest({action, input}) || input.instanceId !== options.instanceId) throw new Error('Original journal reader generation or input differs.');
      if (action === 'list') return options.history.list();
      if (typeof input.reference !== 'string' || !input.reference.trim() || input.reference.length > 1024) throw new Error('Supply only an original journal reference.');
      return action === 'inspect' ? options.history.inspect(input.reference) : options.history.observe(input.reference);
    },
  });
}
