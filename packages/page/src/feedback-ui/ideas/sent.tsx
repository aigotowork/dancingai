/** Borrow the shared service reader without mounting a second editor or store. */
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {SentFeedbackReader} from '../context-composer/history.js';
import type {CompositionHistory} from '../context-composer/contracts.js';

export function mountSentFeedback(container: HTMLElement, source?: CompositionHistory) {
  const element = container.ownerDocument.createElement('div'); element.className = 'hui-tool-column'; container.append(element);
  const root = createRoot(element);
  flushSync(() => root.render(<SentFeedbackReader document={container.ownerDocument} {...(source ? {source} : {})}/>));
  return {dispose() {element.remove(); queueMicrotask(() => root.unmount());}};
}
