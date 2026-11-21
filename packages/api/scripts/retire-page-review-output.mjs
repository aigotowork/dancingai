/** Remove only generated development leaves whose old write adapters are no longer selected. */
import {rm} from 'node:fs/promises';
for (const name of ['cli', 'application', 'application-core', 'application-resources', 'configuration', 'client', 'remote/index', 'feedback-service/authenticated', 'page-review/binding', 'page-review/client', 'page-review/cli', 'browser/binding', 'browser/comments']) {
  for (const extension of ['js', 'd.ts']) await rm(new URL(`../dist/${name}.${extension}`, import.meta.url), {force: true});
}

// Inspection Page recording no longer has a current source or public entry.
for (const name of ['browser', 'remote', 'generated', 'projects', 'journey', 'journeyx', 'work-continuity', 'local-workspace', 'design-materials', 'material-feedback']) await rm(new URL('../dist/' + name + '/', import.meta.url), {recursive: true, force: true});
for (const name of ['context-node', 'context-services']) for (const extension of ['js', 'd.ts']) await rm(new URL('../dist/local-feedback/' + name + '.' + extension, import.meta.url), {force: true});
for (const extension of ['js', 'd.ts']) await rm(new URL(`../dist/route-paths.${extension}`, import.meta.url), {force: true});
