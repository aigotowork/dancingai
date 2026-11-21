// Isolated source verification leaves shared Application build outputs untouched.
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const application = new URL('../', import.meta.url);
registerHooks({resolve(specifier, context, next) {
  if (['node:sqlite', 'sqlite', '@icomment/xschema', '@icomment/xschema/contexts'].includes(specifier)) {
    throw new Error(`Direct reading loaded forbidden query dependency: ${specifier}`);
  }
  if (specifier.startsWith('.') || specifier.startsWith('file:')) {
    const url = new URL(specifier, context.parentURL), prefix = new URL('dist/bindings/files/', application).href;
    if (url.href.startsWith(prefix)) url.href = url.href.replace(prefix, new URL('src/bindings/files/', application).href);
    if (url.href.startsWith(new URL('src/', application).href) && url.pathname.endsWith('.js')) {
      url.pathname = url.pathname.slice(0, -3) + '.ts';
      if (existsSync(fileURLToPath(url))) return next(url.href, context);
    }
  }
  return next(specifier, context);
}});
