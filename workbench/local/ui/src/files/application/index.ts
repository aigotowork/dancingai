/** @aiPurpose Expose the UI-free governance application model without domain DTOs or provider ownership. @aiUsage Register module codecs, inject original clients at composition, and retain domain receipts with their original owners. */
export type * from './contracts.ts';
export { createModuleRegistry, objectLocation, moduleLocation } from './location.ts';
export { createNavigation, snapshotScope } from './navigation.ts';
export { createScopeSession } from './scope.ts';
export type { SourceLease, ReleaseFailure } from './scope.ts';
export { createReadFence } from './reads.ts';
