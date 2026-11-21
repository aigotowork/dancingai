export type ServiceFailureKind = 'connection-identity' | 'operation-denied' | 'object-unavailable' | 'basis-conflict' | 'unavailable';

const identityCodes = new Set([
  'actor-identity-changed', 'original-authority-withdrawn', 'project-identity-changed',
  'server-identity-changed', 'service-identity-changed', 'service-endpoint-changed',
  'service-profile-changed', 'space-not-admitted', 'unsupported-service-protocol',
]);

export class ServiceConnectionError extends Error {
  readonly kind: ServiceFailureKind;
  constructor(readonly status: number, readonly code: string) {
    super(`Service request failed (${status}: ${code})`);
    this.name = 'ServiceConnectionError';
    this.kind = status === 401 || identityCodes.has(code) ? 'connection-identity'
      : code === 'basis-conflict' || code === 'observation-authority-changed' ? 'basis-conflict'
      : status === 404 || code === 'object-unavailable' ? 'object-unavailable'
      : status === 403 ? 'operation-denied' : 'unavailable';
  }
}
export type ServiceRequestOptions = {fetch?: typeof globalThis.fetch; headers?: NonNullable<ConstructorParameters<typeof Headers>[0]>; credentials?: Request['credentials']; signal?: AbortSignal;
  /** Only failures that invalidate the admitted connection trigger this callback. */
  onAccessError?: (error: ServiceConnectionError) => void};
export function serviceAccessError(options: ServiceRequestOptions, status: number, code: string): ServiceConnectionError {
  const error = new ServiceConnectionError(status, code);
  if (error.kind === 'connection-identity') {try {options.onAccessError?.(error);} catch { /* The caller's notification does not change the result. */ }}
  return error;
}
export async function serviceRefusalCode(response: Response, fallback: string): Promise<string> {
  try {
    const value: unknown = await response.json();
    return typeof value === 'object' && value !== null && 'error' in value && typeof value.error === 'string' ? value.error : fallback;
  } catch {return fallback;}
}
/** @aiPurpose Combine the caller lifetime with the finite HTTP deadline. @aiUsage Aborts actual fetch/body work, not only a race around the returned Promise. */
export function serviceRequestSignal(signal?: AbortSignal): AbortSignal {
  return signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000);
}
