/** @aiPurpose Exposes optional page-identity contracts separately from portable Sources and desktop SDK behavior. */

/** @aiPurpose Publishes the finite descriptor version and attribute names. @aiUsage These constants do not imply a delivered registry or DOM publisher. */
export {
  WEB_IDENTITY_PROTOCOL,
  WEB_IDENTITY_SCHEMA_VERSION,
  WEB_IDENTITY_ROOT_ATTRIBUTE,
  WEB_IDENTITY_NODE_ATTRIBUTE
} from './contracts.js';

/** @aiPurpose Validates bounded page-identity JSON without a DOM or registry dependency. @aiUsage Supply explicit finite budgets and preserve unavailable or incomplete results. */
export { decodeWebIdentitySnapshot } from './descriptor.js';

/** @aiPurpose Creates document-local identity handles with explicit lifetime ownership. @aiUsage Dispose before changing registration or node identity, and check current handles before publication. */
export { register } from './identity.js';

/** @aiPurpose Publishes bounded root and node descriptors using current registration handles. @aiUsage Dispose the publisher to release only its owned attributes and lifecycle hooks. */
export { createWebIdentityPublisher } from './page-bridge.js';

/** @aiPurpose Provides one shared boundary for independent identity and codec implementations. @aiUsage Consume local handles only inside the page; serialize only descriptor values. */
export type {
  WebSourceRef,
  WebRegistrationInput,
  WebElementIdentityInput,
  WebRootDescriptor,
  WebNodeDescriptor,
  WebRegistrationHandle,
  WebElementIdentityHandle,
  RegisterWebIdentity,
  WebDescriptorPolicy,
  WebDescriptorSnapshotInput,
  WebIdentityWarning,
  WebIdentityReadResult,
  DecodeWebIdentitySnapshot,
  WebIdentityPublisher,
  CreateWebIdentityPublisher
} from './contracts.js';
