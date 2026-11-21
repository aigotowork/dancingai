import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFileInvocation } from '../../dist/current-files/arguments.js';

test('file grammar resolves explicit input and preserves bodies, empty overrides and literal paths', () => {
  const value = parseFileInvocation(['--workspace', './selected', 'file', 'reply', '--body', '  长回复\nline 2  ', '--directory', '.', '--filename-prefix=', '--', '-note.md'], { ICOMMENT_FILE_WORKSPACE: './ignored', ICOMMENT_FILE_FORMAT: 'text' });
  assert.equal(value.format, 'text'); assert.equal(value.values.workspace, './selected');
  assert.equal(value.values['filename-prefix'], ''); assert.equal(value.values.body, '  长回复\nline 2  ');
  assert.deepEqual(value.operands, ['-note.md']);
  assert.match(parseFileInvocation(['file', 'create', '--help'], { ICOMMENT_FILE_FORMAT: 'invalid' }).help, /create --input/);
});

test('ambiguous or inapplicable syntax fails before input I/O', () => {
  for (const args of [
    ['get', 'note.md', '--body', 'ignored'], ['get', 'note.md', '--workspace', '.', '--workspace', '.'],
    ['reply', 'note.md', '--body', 'a', '--body-file', 'b'], ['create', '--input', '-', '--body-file', '-'],
    ['create', '--input', 'a', '--path', 'b.md', '--directory', '.'], ['list', '--limit', '0'], ['list', '--limit', 'Infinity'],
    ['reply', 'note.md', '--body', 'a', '--placement-directory', '.'], ['create', '--input', 'a', '--path', 'b.md', '--filename-prefix', 'x'],
    ['status', 'note.md', '  '], ['init'], ['query', 'unsupported'], ['get', 'a', 'b'],
    ['materials', 'a.md', '--max-chars', '0'], ['materials', 'a.md', '--max-chars', 'Infinity'],
  ]) assert.throws(() => parseFileInvocation(['file', ...args], {}), TypeError, args.join(' '));
  const scoped = parseFileInvocation(['file', 'list', '--scan', 'a', '--scan', 'b', '--limit', '7'], {});
  assert.deepEqual(scoped.values.scan, ['a', 'b']); assert.equal(scoped.limit, 7);
  const directory = parseFileInvocation(['file', 'list', '--directory', 'admin', '--recursive'], {});
  assert.equal(directory.values.directory, 'admin'); assert.equal(directory.values.recursive, true);
  for (const command of ['get', 'materials', 'discussion', 'handoff']) {
    assert.deepEqual(parseFileInvocation(['file', command, 'admin/#c100'], {}).operands, ['admin/#c100']);
    assert.throws(() => parseFileInvocation(['file', command, 'c100', '--recursive'], {}), TypeError);
  }
  assert.equal(parseFileInvocation(['file', 'materials', 'a.md', '--max-chars', '25000'], {}).maxChars, 25000);
});

test('storage selection is explicit, validates before I/O and keeps file-only placement separate', () => {
  const env = {ICOMMENT_FILE_STORAGE: 'sqlite', ICOMMENT_FILE_DATABASE: './original.db'};
  const selected = parseFileInvocation(['file', 'get', 'notes/one'], env);
  assert.equal(selected.values.storage, 'sqlite'); assert.equal(selected.values.database, './original.db');
  assert.equal(parseFileInvocation(['file', 'get', 'notes/one', '--database', './other.db'], env).values.database, './other.db');
  assert.match(parseFileInvocation(['file', 'get', '--help', '--storage', 'sqlite'], {}).help, /--database/);
  for (const args of [
    ['get', 'one', '--storage', 'sqlite'], ['get', 'one', '--database', './db'], ['get', 'one', '--storage', 'unknown'],
    ['get', 'one', '--storage', 'sqlite', '--database', './db', '--config', './config'],
    ['list', '--storage', 'sqlite', '--database', './db', '--scan', '.'],
    ['create', '--storage', 'sqlite', '--database', './db', '--input', '-', '--record-format', 'yaml'],
  ]) assert.throws(() => parseFileInvocation(['file', ...args], {}), TypeError);
  const files = parseFileInvocation(['file', 'get', 'one', '--storage', 'files'], env);
  assert.equal(files.values.storage, 'files'); assert.equal(files.values.database, undefined);
  const sql = parseFileInvocation(['file', 'get', 'one', '--storage', 'sqlite', '--database', './db'], {ICOMMENT_FILE_CONFIG: './files-only.yaml'});
  assert.equal(sql.values.config, undefined);
  assert.equal(parseFileInvocation(['file', 'handoff', 'notes/one'], env).command, 'handoff');
  assert.equal(parseFileInvocation(['file', 'share', 'inspect', './fixed.json'], env).values.database, undefined);
});
