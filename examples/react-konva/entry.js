import {acquireDocumentObjectInspection} from '@dancingai/inspection/objects/browser';

// Start listening before either renderer is evaluated. The inspection lease
// does not create a second Page, browser UI, or service connection.
const observation = acquireDocumentObjectInspection(document);
window.addEventListener('pagehide', () => observation.dispose(), {once: true});
await import('./app.jsx');
