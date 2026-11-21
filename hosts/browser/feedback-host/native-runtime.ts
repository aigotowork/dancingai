/** @aiPurpose Adapt Chrome native runtime without extending the unrelated browser Worker ambient declarations. */
import type {BrowserNativeRuntime, BrowserNativePort} from '@dancingai/feedback-native';
/** @aiPurpose Snapshot the genuine extension native callable. @aiUsage Called only in trusted extension pages; no test or HTTP fallback is installed here. */
export function nativeRuntime(): BrowserNativeRuntime {
  const connect = Reflect.get(chrome.runtime, 'connectNative') as ((name: string) => BrowserNativePort) | undefined;
  if (typeof connect !== 'function') throw new Error('Chrome native messaging is unavailable');
  return {id: chrome.runtime.id, connectNative: connect.bind(chrome.runtime)};
}
