/** Capture while admitted; a retained WindowProxy may point at a foreign realm after navigation. */
export function isRetiredWindowAccess(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'name' in error && error.name === 'SecurityError';
}
export function bindWindowListenerRemoval(window: Window): Window['removeEventListener'] {
  const admittedRemove = window.removeEventListener.bind(window);
  return ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
    try { admittedRemove(type, listener, options); }
    catch (error) { if (!isRetiredWindowAccess(error)) throw error; }
  }) as Window['removeEventListener'];
}
