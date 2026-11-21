import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {writeDesignPublication, DesignPublicationError} from '@dancingai/inspection-contracts/design-context/node';
import {validateDesignPublication, attachDesignSourceMapReference, createDesignSourceMapReference, createDesignReader} from '@dancingai/inspection-contracts/design-context';
import {context, fixture} from './fixture.mjs';

test('Node writer publishes a readable derived bundle; invalid replacement leaves original file and no temporary files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'inspection-design-publication-'));
  try {
    const file = join(directory, 'public', 'design-context.json');
    const input = fixture();
    const receipt = await writeDesignPublication({publication:input, outFile:file});
    assert.deepEqual(receipt, {file, projectId:context.projectId, revision:context.revision});
    const bytes = await readFile(file, 'utf8');
    const publication = JSON.parse(bytes);
    assert.equal(validateDesignPublication(publication).status, 'valid');
    const result = createDesignReader(publication).read({context, targets:[{kind:'use-site', id:'confirm-footer'}]});
    assert.equal(result.status, 'ready');
    assert.equal(result.subjects[0].id, 'component.confirm');
    input.bindings.revision = 'wrong';
    await assert.rejects(writeDesignPublication({publication:input, outFile:file}), error => error instanceof DesignPublicationError && error.issues.length > 0);
    assert.equal(await readFile(file, 'utf8'), bytes);
    assert.deepEqual(await readdir(join(directory, 'public')), ['design-context.json']);
  } finally { await rm(directory, {recursive:true, force:true}); }
});
test('Source Map reference preserves native fields and needs neither source text nor map-based design reading', () => {
  const map = {version:3, sources:['app.ts'], names:['confirm'], mappings:'AAAA', x_vendor:{trace:true}};
  const reference = createDesignSourceMapReference({schemaVersion:1, projectId:context.projectId, revision:context.revision, publicationUrl:'./design-context.json'});
  const output = attachDesignSourceMapReference(map, reference);
  assert.deepEqual(output, {...map, x_inspection_design:reference});
  assert.equal(map.x_inspection_design, undefined);
  assert.equal(output.sourcesContent, undefined);
  assert.throws(() => attachDesignSourceMapReference({...map, version:2}, reference), TypeError);
  assert.throws(() => createDesignSourceMapReference({...reference, publicationUrl:'data:text/javascript,alert(1)'}));
  assert.equal(createDesignReader(fixture()).read({context, subjectIds:['component.confirm']}).status, 'ready');
});

test('publication-relative resource resolution is stable across host paths and supports explicit inline/offline bases', async () => {
  const {resolveDesignResourceUrl} = await import('@dancingai/inspection-contracts/design-context');
  const publication = 'https://cdn.example.test/design/releases/design-context.json';
  // Both /a/page and /b/page hosts pass the admitted final publication URL, not their own URL.
  for (const host of ['https://shop.test/a/page', 'https://shop.test/b/page']) {
    void host;
    assert.equal(resolveDesignResourceUrl('./notes/confirm.html', publication), 'https://cdn.example.test/design/releases/notes/confirm.html');
  }
  assert.equal(resolveDesignResourceUrl('../shared/diagram.svg', publication), 'https://cdn.example.test/design/shared/diagram.svg');
  assert.equal(resolveDesignResourceUrl('https://docs.test/confirm', publication), 'https://docs.test/confirm');
  assert.equal(resolveDesignResourceUrl('./notes.html', 'https://design.test/inline/'), 'https://design.test/inline/notes.html');
  assert.equal(resolveDesignResourceUrl('./notes.html', 'file:///bundle/index.html'), 'file:///bundle/notes.html');
  assert.throws(() => resolveDesignResourceUrl('./notes.html', '/not-an-absolute-base'), TypeError);
  assert.throws(() => resolveDesignResourceUrl('./notes.html', 'javascript:alert(1)'), TypeError);
  assert.throws(() => resolveDesignResourceUrl('file:///private/notes', publication));
});
