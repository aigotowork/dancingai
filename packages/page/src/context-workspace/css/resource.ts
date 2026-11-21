/** Freeze the displayed CSS as bytes in the existing feedback resource chain. */
import type {CssWorkspaceObservation} from '@dancingai/inspection/overlay';
import type {PromptResourceInput} from '../../feedback-ui/context-composer/contracts.js';
export function cssObservationResource(document: Document, observation: CssWorkspaceObservation): PromptResourceInput {
  const bytes = new TextEncoder().encode(observation.text);
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  return {source: 'file', name: 'inspection-css.txt', mediaType: 'text/plain', base64: document.defaultView!.btoa(binary), page: {url: document.location.href, title: document.title}, capturedAt: new Date().toISOString(), gaps: [...observation.gaps]};
}
