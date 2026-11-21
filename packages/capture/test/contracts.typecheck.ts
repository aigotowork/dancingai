import type { SourceAdapter, SourceDescriptor, CaptureFacts, SourceBinding } from '@icomment/sources';
import { bindCaptureFacts } from '@icomment/sources';
import type { EvidenceFact } from '@dancingai/feedback/clients';

declare const source: SourceAdapter<{ readonly text: string }>;
declare const descriptor: SourceDescriptor;
declare const facts: CaptureFacts;
declare const binding: SourceBinding;
declare const missing: Extract<EvidenceFact, { state: 'missing' }>;
source.profile().then(value => value.sourceVersion);
source.capture({ selection: { text: 'text' }, policy: { context: 'selection', maxInlineBytes: 10, maxCaptureBytes: 10 } });
bindCaptureFacts(facts, binding);
// @ts-expect-error Runtime version is required independently of the Core capability profile.
const incomplete: SourceDescriptor = { profile: descriptor.profile, sdkContractVersion: '1', operations: descriptor.operations };
// @ts-expect-error Pure facts have no implicit application source registration.
bindCaptureFacts(facts, {});
// @ts-expect-error Missing evidence must never acquire content.
const forged: EvidenceFact = { ...missing, content: { kind: 'inline-text', text: 'invented' } };
void incomplete; void forged;
