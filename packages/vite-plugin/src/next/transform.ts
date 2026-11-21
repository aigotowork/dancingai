/** @aiPurpose Adapt existing instrumentation to Webpack without creating a second JSX/Hook model. */
import {analyzeJsx} from '../transform/analyze-jsx.js';
import {analyzeHooks} from '../hooks/analyze-hooks.js';
import {analyzeStyleHints} from '../styles/analyze-style-hints.js';
import {emitTransform} from '../transform/emit-transform.js';
import {createModuleRevision, normalizeSourceFile} from '../identity/use-site-id.js';

export async function transformNext(source: string, filename: string, root: string, registry: string) {
  const file = normalizeSourceFile(root, filename);
  if (!file) return {code: source};
  const analysis = analyzeJsx({file, source, includeMeta: true, isEligibleComponent: () => true, isExcludedComponent: () => false});
  const hooks = await analyzeHooks({file, source});
  const styles = analyzeStyleHints({file, source, useSites: analysis.useSites});
  const moduleRevision = createModuleRevision(file, analysis.useSites.map(site => site.definition));
  const result = emitTransform({source, moduleId: file, useSites: analysis.useSites, preambleEnd: analysis.preambleEnd,
    development: true, registerImport: registry, moduleRevision, hookRegistrations: hooks.registrations, hookRegisterImport: registry,
    styleHints: {moduleId: file, moduleRevision, useSites: styles.useSites, diagnostics: styles.diagnostics}, styleHintRegisterImport: registry});
  return {...result, code: result.code.replace(/import\.meta\.hot\?\.prune/g, 'import.meta.webpackHot?.dispose')};
}
