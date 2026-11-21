/** @aiPurpose Preserve original Console errors as a self-contained material with error facts before collection metadata. */
import {getActiveDebugTools, type ClientConsoleContextReader} from '@dancingai/inspection/client';
import type {PromptResourceInput} from '../feedback-ui/context-composer/index.js';

/**
 * @aiPurpose Adapt the admitted Document's existing bounded Console reader to a Feedback resource.
 * @aiUsage Call only for explicit Console acquisition; bytes retain collection limits and gaps identify incomplete coverage.
 */
export async function capturePageConsoleErrors(document: Document, signal: AbortSignal, reader?: ClientConsoleContextReader): Promise<PromptResourceInput> {
  signal.throwIfAborted();
  const tools = getActiveDebugTools();
  if (!reader && !tools) throw new Error('Console error history is unavailable in this host.');
  const result = reader ? reader.read(20) : tools!.readConsoleErrors(document, 20);
  if (result.status === 'unavailable') throw new Error(result.reason);
  signal.throwIfAborted();
  const errors = result.records.flatMap(record => {
    const message = `${record.name ? `${record.name}: ` : ''}${record.message}`;
    // Error.stack commonly repeats precisely the name/message already emitted above.
    const stack = record.stack?.split('\n');
    if (stack?.[0] === message) stack.shift();
    return [`${new Date(record.timestamp).toISOString()} [${record.source}] ${message}`, ...(stack ?? []), ''];
  });
  const lines = ['Console errors', '', ...(errors.length ? errors : ['No errors in the available retained timeline.', '']),
    `Page: ${result.page.url}`, `Title: ${result.page.title}`, `Captured: ${new Date(result.capturedAt).toISOString()}`,
    result.startedAt === undefined ? 'Collection start time is unavailable.' : `Collection started: ${new Date(result.startedAt).toISOString()}`,
    `Records: ${result.records.length}; partial: ${result.partial}; truncated: ${result.truncated}; evicted: ${result.evicted}`,
    ...result.limitations.map(reason => `Limit: ${reason}`),
  ];
  const bytes = new TextEncoder().encode(lines.join('\n'));
  return {source: 'console', name: 'console-errors.txt', mediaType: 'text/plain', base64: document.defaultView!.btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')),
    page: result.page, capturedAt: new Date(result.capturedAt).toISOString(),
    gaps: result.limitations.filter(reason => reason !== 'producer-redacted-and-bounded' && reason !== 'page-url-is-acquisition-page')};
}
