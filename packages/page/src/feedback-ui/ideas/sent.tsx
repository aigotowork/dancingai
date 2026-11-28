import {PageIds, type pageIds} from '../../automation.js';
/** Borrow the shared service reader without mounting a second editor or store. */
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {SentFeedbackReader} from '../context-composer/history.js';
import type {CompositionHistory} from '../context-composer/contracts.js';

export function mountSentFeedback(container: HTMLElement, source: CompositionHistory | undefined, ids: ReturnType<typeof pageIds>) {
  const element = container.ownerDocument.createElement('div'); element.className = 'hui-tool-column'; container.append(element);
  const root = createRoot(element);
  flushSync(() => root.render(<PageIds.Provider value={ids}><SentFeedbackReader document={container.ownerDocument} {...(source ? {source} : {})}/></PageIds.Provider>));
  return {dispose() {element.remove(); queueMicrotask(() => root.unmount());}};
}
