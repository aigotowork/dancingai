/** @aiPurpose Publish the same no-build API and auto-mount only the explicitly configured script tag. */
import {mount, inject, connectFrames, connectService, markFeedbackSource, type BrowserDancingAIMount} from './index.js';
const key = Symbol.for('@dancingai/browser-api/v1');
const api = Reflect.get(window, key) ?? {mount, inject, connectFrames, connectService};
api.connectService ??= connectService;
api.markFeedbackSource ??= markFeedbackSource;
Reflect.set(window, key, api);
Reflect.set(window, 'DancingAI', api);
const script = document.currentScript as HTMLScriptElement | null;
if (script?.hasAttribute('data-endpoint') || script?.dataset.service === 'false') {
  const start = () => {
    try {
      const handle: BrowserDancingAIMount = api.mount({endpoint: script.dataset.endpoint,
        ...(script.dataset.projectId || script.dataset.buildId ? {sourceBuild: {projectId: script.dataset.projectId, buildId: script.dataset.buildId}} : {}),
        ...(script.dataset.service === 'false' ? {service: false} : {}),
        frames: script.dataset.frames === 'false' ? false : {
          ...(script.dataset.allowedParentOrigins ? {allowedParentOrigins: JSON.parse(script.dataset.allowedParentOrigins)} : {}),
          ...(script.dataset.allowedChildOrigins ? {allowedChildOrigins: JSON.parse(script.dataset.allowedChildOrigins)} : {})
        },
        mode: script.dataset.mode ?? 'auto', initiallyOpen: script.dataset.open === 'true'});
      Reflect.set(script, 'dancingai', handle);
      void handle.ready.catch((error: unknown) => {handle.dispose();console.error('DancingAI mount failed', error);});
    } catch (error) {console.error('DancingAI mount failed', error);}
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, {once: true});
}
