/** @aiPurpose Validate transport inputs by the operation route declared in the canonical contract. */
import {feedbackServiceContract} from './schema.js';
const operationsByMethod = new Map(Object.entries(feedbackServiceContract).map(entry => [entry[1]['~orpc'].route.path!.split('/').at(-1)!, entry]));
/** @aiPurpose Resolve a retained HTTP path from contract route metadata. @aiUsage No host-owned operation table is maintained. */
export function feedbackOperation(method: string) {
  const canonical = method === 'read' ? 'feedback' : method === 'attachment' ? 'attachments' : method;
  return operationsByMethod.get(canonical);
}
/** @aiPurpose Preserve strict native validation for every retained HTTP input. @aiUsage Throws before dispatch; callers keep original immutable request identity. */
export function validateFeedbackInput(method: string, input: unknown): void {
  const found = feedbackOperation(method);
  if (!found || !found[1]['~orpc'].inputSchema!.safeParse(input).success) throw new TypeError('Invalid Feedback request');
}
