/** Scoped source tests leave shared dist and running package consumers untouched. */
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const packages = new URL('../../', import.meta.url).href;
registerHooks({resolve(specifier, context, next) {
  if (specifier.startsWith('.') && context.parentURL?.startsWith(packages)) {
    const candidate = new URL(specifier, context.parentURL);
    candidate.pathname = candidate.pathname.replace(/\.js$/, '.ts');
    if (existsSync(fileURLToPath(candidate))) return next(candidate.href, context);
  }
  const result = next(specifier, context);
  if (!result.url.startsWith(packages)) return result;
  const url = new URL(result.url);
  url.pathname = url.pathname.replace(/\/(api|feedback|inspection-contracts)\/dist\//, '/$1/src/').replace(/\.js$/, '.ts');
  if (url.href !== result.url && existsSync(fileURLToPath(url))) return {...result, url: url.href, format: 'module-typescript'};
  return result;
}});
