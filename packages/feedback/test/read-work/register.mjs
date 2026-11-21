/** Explicit preload for one isolated consumer process. Interpose only on resolved public package exports. */
import {registerHooks} from 'node:module';
import {readWork} from './observer.mjs';

const observer = new URL('./observer.mjs', import.meta.url).href;
const declarations = new Map([
  ['@dancingai/feedback/storage/files', "export const openFileFeedbackReader = observeReaderFactory(original.openFileFeedbackReader);"],
  ['@icomment/xschema/access', "export const openPathAccess = observeAccessFactory(original.openPathAccess);"],
  ['yaml', "export const parseDocument = observeYamlFunction(original.parseDocument, 'parseDocument'); export const visit = observeYamlFunction(original.visit, 'visit');"],
]);
const wrappers = new Map();
registerHooks({resolve(specifier, context, next) {
  const declaration = declarations.get(specifier);
  if (!declaration || context.conditions.includes('require')) return next(specifier, context);
  // Resolve from the actual importing package first: retain that exact dependency graph, including multiple versions.
  const original = next(specifier, context);
  const key = JSON.stringify([specifier, original.url]);
  let url = wrappers.get(key);
  if (!url) {
    const target = JSON.stringify(original.url);
    const source = `export * from ${target}; import * as original from ${target};
      import {observeReaderFactory, observeAccessFactory, observeYamlFunction} from ${JSON.stringify(observer)};
      ${declaration}
      ${specifier === 'yaml' ? 'export default original.default;' : ''}`;
    url = `data:text/javascript,${encodeURIComponent(source)}`;
    wrappers.set(key, url);
  }
  return {url, shortCircuit: true};
}});
// Explicit preload is opt-in. The consumer resets after setup, with no native calls in flight.
readWork.begin();
