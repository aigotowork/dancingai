/** @aiPurpose Enforce the implemented Workbench public entries and dependency direction without a bundler or backend. */
import assert from 'node:assert/strict';
import { test } from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from 'typescript';

const root = dirname(fileURLToPath(import.meta.url));
const configuration = ts.readConfigFile(join(root, '../tsconfig.json'), ts.sys.readFile);
assert.equal(configuration.error, undefined);
const parsed = ts.parseJsonConfigFileContent(configuration.config, ts.sys, resolve(root, '..'));
assert.deepEqual(parsed.errors, []);
const files = parsed.fileNames;
const sharedPresentation = file => /^\.\.\/\.\.\/\.\.\/src\/experience\/(WorkbenchFrame\.tsx|WorkspaceDialog\.tsx|ProductPage\.tsx|Overview\.tsx|ResourceCatalogue\.tsx|draft-memory\.ts)$/.test(relative(root,file));
const sharedProduct = file => /^\.\.\/\.\.\/\.\.\/src\/(?:experience\/SelfInspection\.tsx|product\/presentation\/(?:frame|pages|ui|frame-regions)\.tsx)$/.test(relative(root,file));
const selected = file => sharedPresentation(file) || /^(app\/main\.tsx|app\/focused\/|files\/|current-preview\/)/.test(relative(root, file));
for (const file of files) assert.ok(selected(file), `unexpected current compilation input: ${relative(root, file)}`);
const graph = new Map(files.map(file => [file, []]));
for (const file of files) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  function inspect(node) {
    const reference = ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier)
      || (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0]);
    if (reference && ts.isStringLiteral(reference)) {
      const specifier = reference.text;
      assert.equal(/(?:^|\/)\.archive(?:\/|$)|capabilities\/.*\/src\//.test(specifier), false, `${file}: private or archived dependency ${specifier}`);
      if (specifier.startsWith('.')) {
        const base = resolve(dirname(file), specifier).replace(/\.(?:js|tsx?)$/, '');
        const target = [base, base + '.ts', base + '.tsx', join(base, 'index.ts')].find(path => graph.has(path));
        if (target) graph.get(file).push(target);
        else assert.ok(existsSync(base) && /\.css$/.test(base) || sharedProduct(base + '.tsx') && existsSync(base + '.tsx'), `${relative(root, file)} imports outside the current compilation: ${specifier}`);
      }
    }
    ts.forEachChild(node, inspect);
  }
  inspect(source);
}

test('current source selection retains both host and previews without retired consumers', () => {
  assert.ok(files.some(file => file.endsWith('/app/focused/ProductLocalApp.tsx')));
  assert.ok(files.some(file => file.endsWith('/current-preview/CurrentFeedbackPreview.tsx')));
  for (const [file, targets] of graph) for (const target of targets) {
    if (relative(root, file).startsWith('current-preview/')) assert.ok(relative(root, target).startsWith('current-preview/'), 'preview borrows public capabilities, never host internals');
    if (relative(root, file).startsWith('app/focused/')) assert.ok(!relative(root, target).startsWith('current-preview/'), 'focused host must not depend on demonstration data');
  }
});

test('relative source imports and type dependencies contain no file cycle', () => {
  const visited = new Set(), active = new Set();
  function visit(file, path) {
    assert.equal(active.has(file), false, `Dependency cycle: ${[...path, file].map(value => relative(root, value)).join(' -> ')}`);
    if (visited.has(file)) return;
    active.add(file);
    for (const target of graph.get(file)) visit(target, [...path, file]);
    active.delete(file);
    visited.add(file);
  }
  for (const file of files) visit(file, []);
});
