/** Browser composition is explicit; the object core never imports React discovery or DOM providers. */
export {createCanvasObjectProvider, connectCanvasObjects} from './canvas.js';
export {createDomObjectProvider} from './dom.js';
export {createReactObjectProvider} from './react.js';
export {acquireDocumentObjectInspection, type DocumentObjectInspectionLease} from './document.js';
export {acquireGlobalObjectInspection, registerObjectInspectionProvider, type ObjectInspectionFacade, type GlobalObjectInspectionLease, type GlobalObjectInspectionOptions, type DancingaiNamespace, type BrowserPageDiscovery, type BrowserAgentDiscovery} from './global.js';
