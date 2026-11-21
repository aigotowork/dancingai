// Verify owned source without changing shared Application build outputs.
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const application = new URL('../', import.meta.url);
registerHooks({resolve(specifier, context, next) {
  if (specifier.startsWith('.') || specifier.startsWith('file:')) {
    const url = new URL(specifier, context.parentURL), dist = new URL('dist/', application).href;
    if (url.href.startsWith(dist)) url.href = url.href.replace(dist, new URL('src/', application).href);
    if (url.href.startsWith(new URL('src/', application).href) && url.pathname.endsWith('.js')) {
      url.pathname = url.pathname.slice(0, -3) + '.ts';
      if (existsSync(fileURLToPath(url))) return next(url.href, context);
    }
  }
  return next(specifier, context);
}});
