/** Node test preload: reject old executable producers before module evaluation. No service setup occurs here. */
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier, context, next) {
  const result = next(specifier, context);
  if (/\/\.archive\//.test(result.url) ||
      /\/(?:feedback\/application|@harness\/feedback)\/dist\/(?:application\/|journal\/|node\/|index\.js$|commands\.js$)/.test(result.url) ||
      /\/(?:page-review|@harness\/page-review)\/dist\/(?:index|workflow)\.js$/.test(result.url) ||
      /\/(?:capture|@icomment\/sources)\/dist\/delivery\/(?:node|coordinator)\.js$/.test(result.url) ||
      /\/(?:feedback\/storage|@icomment\/storage)\/dist\/(?:index|providers)\.js$/.test(result.url)) throw Error('Legacy producer denied: '+result.url);
  return result;
}});
