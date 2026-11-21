export { installReact19ComponentIdentity } from "./component/React19ComponentIndexDriver.js";
export {createBrowserReactObserver} from './browser/observer.js';
export type {BrowserReactComponent, BrowserReactSnapshot, BrowserReactDetail} from './browser/observer.js';
export type { ReactAssociationPort } from "./component/ReactAssociationPort.js";
export type {
  React19ComponentIndexDriverOptions,
  React19ComponentIndexSnapshot,
  ReactIdentityProducer,
} from "./component/ReactComponentIndexer.js";
export type { ReactProviderPortLease } from "./component/ReactProviderPortLease.js";
export type { ReactInspectionResult } from "./contracts.js";
export type {
  ReactOperationInvocationValue,
  ReactOperationProviderResult,
} from "./operation/ReactOperationProviderPort.js";
export type { HookSourceMapLookup } from "./state/HookSourceMapResolver.js";

export { registerInspectionShadowRoot, inspectionElementFromPoint, observeInspectionRoots } from "./dom/InspectionRoots.js";
