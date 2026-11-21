/** Remove only deleted CLI modules from this package's development output after compilation. */
import {rm} from 'node:fs/promises';

for (const module of ['current-files/index', 'local/retired-writes']) {
  for (const extension of ['js', 'd.ts', 'map', 'js.map', 'd.ts.map']) {
    await rm(new URL(`../dist/${module}.${extension}`, import.meta.url), {force: true});
  }
}
