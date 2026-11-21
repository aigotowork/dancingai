/** @aiPurpose Mount the ordinary Reading Room React application without domain/runtime globals. */
import {createRoot} from 'react-dom/client';
import {DancingAI} from '@dancingai/inspection-page/react';
import {mount, markFeedbackSource, type BrowserDancingAIOptions} from '@dancingai/inspection-page/browser';
import {ReadingRoom} from './reading-room';
import './styles.css';

declare const __DANCINGAI_RELEASE__: BrowserDancingAIOptions | null;
const enabled = new URLSearchParams(location.search).get('dancingai') !== 'false';
const release = enabled ? __DANCINGAI_RELEASE__ : null;
if (release) {
  const tools = mount({...release, mode: 'html'});
  void tools.ready.catch(() => {/* The Page shows connection errors in its own panel. */});
}
createRoot(document.getElementById('root')!).render(<>
  <ReadingRoom markSource={release ? markFeedbackSource : undefined}/>
  {enabled && !release && <DancingAI />}
</>);
