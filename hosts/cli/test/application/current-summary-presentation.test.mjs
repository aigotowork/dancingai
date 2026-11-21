/** Summary display never manufactures a full body; explicit body responses remain complete. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../../src/current-files/presentation.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}}).outputText;
const {formatFileText} = await import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
const summary = extra => ({kind: 'summary', address: 'notes/one.md', schema: 'feedback-annotation', model: 'supported', fingerprint: 'sha256:original', omittedFields: [], ...extra});
const result = items => ({items, coverage: {complete: false, truncated: false}, diagnostics: [{code: 'original-gap', message: 'Retain query gap'}]});

test('list uses declared summary fields and preserves preview absence, model, omissions and original coverage', () => {
  const value = result([summary({status: 'custom-status', resourceCount: 3}), summary({address: 'invalid.yaml', model: 'invalid', description: 'Declared title', omittedFields: ['status']})]);
  const before = structuredClone(value), text = formatFileText('list', '/workspace', value);
  assert.match(text, /notes\/one.md \(summary; model=supported\)/);
  assert.match(text, /Body not loaded; use file get with this address/);
  assert.match(text, /Declared title/); assert.match(text, /model=invalid/); assert.match(text, /original-gap/);
  assert.match(text, /"resourceCount": 3/); assert.match(text, /"omittedFields": \[\s*"status"/);
  assert.doesNotMatch(text, /attachment-only|empty body/i); assert.deepEqual(value, before);
});

test('summary previews remain labelled partial while get keeps the full explicit body', () => {
  const text = formatFileText('list', '/workspace', result([summary({preview: {text: 'Bounded preview', truncated: true}})]));
  assert.match(text, /Preview \(partial\): Bounded preview/);
  const body = 'Original body. '.repeat(2000);
  const get = formatFileText('get', '/workspace', result([{state: 'valid', record: {address: 'notes/one.md', metadata: {schema: 'feedback-annotation', status: 'open'}, content: body}}]));
  assert.ok(get.includes(body)); assert.doesNotMatch(get, /Body not loaded/);
});
