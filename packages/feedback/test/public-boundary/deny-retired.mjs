/** Reject retired implementation loads during current and retained-reader verification, including child processes. */
import {registerHooks} from 'node:module';
const retired = /\/feedback\/(?:storage\/dist\/(?:local\/|filesystem\/|providers\.)|application\/dist\/(?:application\/|journal\/|node\/|commands\.|contracts\.|workbench\/)|clients\/dist\/bridge\/(?:session|registry|protocol|session-contracts)\.|ui\/dist\/(?:testing\.|features\/(?:annotations|discussion|reviews|packets|resources|verification)\/))/;
registerHooks({load(url, context, next) {
  if (retired.test(url) || /\/feedback\/.*\/\.archive\//.test(url)) throw new Error('Retired Feedback implementation loaded: ' + url);
  return next(url, context);
}});
