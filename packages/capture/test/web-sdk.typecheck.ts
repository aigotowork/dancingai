/** @aiPurpose Checks the real public Web SDK contract without pretending its implementation or host evidence exists. */
import {
  WEB_IDENTITY_PROTOCOL,
  WEB_IDENTITY_SCHEMA_VERSION,
  decodeWebIdentitySnapshot,
  register as registerWebIdentity,
  createWebIdentityPublisher,
  type WebRootDescriptor,
  type WebNodeDescriptor,
  type WebDescriptorPolicy,
  type WebIdentityReadResult,
  type RegisterWebIdentity,
  type DecodeWebIdentitySnapshot,
  type CreateWebIdentityPublisher
} from '@icomment/sources/web-sdk';

const root: WebRootDescriptor = {
  protocol: WEB_IDENTITY_PROTOCOL, schemaVersion: WEB_IDENTITY_SCHEMA_VERSION,
  registrationKey: 'registration', generation: 1, publicationRevision: 1,
  state: 'ready', buildId: 'build'
};
const node: WebNodeDescriptor = {
  registrationKey: root.registrationKey, generation: root.generation,
  instanceKey: 'instance', stableId: 'pro', component: 'Button',
  sourceRef: { buildId: root.buildId, path: 'src/button.ts', line: 1 }
};
const policy: WebDescriptorPolicy = { maxRootBytes: 1024, maxNodeBytes: 1024, maxCandidates: 2, maxTotalBytes: 4096 };
const available: WebIdentityReadResult = { status: 'available', root, nodes: [node], completeness: 'incomplete', warnings: [] };
const missing: WebIdentityReadResult = { status: 'unavailable', reason: 'missing-sdk', warnings: [] };
const register: RegisterWebIdentity = registerWebIdentity;
const decode: DecodeWebIdentitySnapshot = decodeWebIdentitySnapshot;
const createPublisher: CreateWebIdentityPublisher = createWebIdentityPublisher;
declare const document: Document;
declare const element: Element;
const result = register(document, { buildId: 'build' });
if (result.ok) {
  const identified = result.value.identifyElement(element, { stableId: 'pro', component: 'Button' });
  const publisher = createPublisher(result.value, policy);
  if (identified.ok && publisher.ok) publisher.value.publish([identified.value]);
}
decode({ rootBefore: JSON.stringify(root), nodes: [JSON.stringify(node)], rootAfter: JSON.stringify(root) }, policy);
// @ts-expect-error A descriptor cannot silently opt into an unsupported major version.
const unsupported: WebRootDescriptor = { ...root, schemaVersion: 2 };
// @ts-expect-error All finite budget dimensions are mandatory.
const unbounded: WebDescriptorPolicy = { maxRootBytes: 1024 };
// @ts-expect-error Unavailable enhancement cannot claim decoded nodes.
const invented: WebIdentityReadResult = { status: 'unavailable', reason: 'missing-sdk', nodes: [node], warnings: [] };
void [available, missing, unsupported, unbounded, invented];
