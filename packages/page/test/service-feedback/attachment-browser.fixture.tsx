import {createRoot} from 'react-dom/client';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {ConnectedFeedbackComposer} from '../../src/service-feedback/composer.js';
import type {ContextCapture} from '@dancingai/inspection-contracts/context';
import type {ContextComposer} from '../../src/feedback-ui/context-composer/index.js';
import type {PageV2RootOptions} from '../../src/v2/contracts.js';

const client = await openFeedbackClient({endpoint: location.origin + '/'});
const composer: {current: ContextComposer | null} = {current: null};
const host = document.querySelector('main')!;
Reflect.set(window, 'addPageScreenshot', (base64: string) => {
  const capturedAt = new Date().toISOString();
  const capture: ContextCapture = {
    snapshot: {kind: 'element', basis: 'dom-derived', page: {url: location.href, title: 'Fixture'},
      capturedAt, element: {tag: 'html', text: ''}, children: [], viewport: {width: innerWidth, height: innerHeight, scrollX, scrollY}, locators: [], gaps: []},
    visual: [{role: 'page', basis: 'dom-derived', mediaType: 'image/png', capturedAt, base64}],
  };
  return composer.current?.addLocalCapture(capture) ?? false;
});
createRoot(host).render(<ConnectedFeedbackComposer options={{document, role: 'tool'} as PageV2RootOptions}
  service={{client, isCurrent: () => true, subscribe: () => () => {}}}
  composer={composer} open onMounted={() => {}} onBrowse={() => {}} onClose={() => {}} />);
