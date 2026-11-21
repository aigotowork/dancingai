/** @aiPurpose Locate the version-matched bundled browser build without importing the Workbench or API runtime. */
import {lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

/** @aiPurpose Supply the standard service binding with real packaged assets. @aiUsage Pass the returned absolute directory to the API asset reader; packaging must populate assets/bundled from a fresh build. */
export function bundledWorkbenchDirectory() {
  const directory = new URL('./bundled/', import.meta.url);
  try {
    const folder = lstatSync(directory), index = lstatSync(new URL('index.html', directory));
    if (!folder.isDirectory() || folder.isSymbolicLink() || !index.isFile() || index.isSymbolicLink()) throw new TypeError('Invalid bundled Workbench assets');
  } catch (cause) {
    throw new Error('This package has no usable bundled Workbench build. Prepare matching assets/bundled at packaging time.', {cause});
  }
  return fileURLToPath(directory);
}
