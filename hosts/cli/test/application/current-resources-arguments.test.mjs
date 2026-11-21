import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFileInvocation} from '../../dist/current-files/arguments.js';

test('resource group and bodyless attachment syntax remain explicit and side-effect-free', () => {
  for (const args of [[], ['import'], ['get'], ['export'], ['attach'], ['detach']]) {
    assert.match(parseFileInvocation(['file', 'resource', ...args, '--help'], {ICOMMENT_FILE_CONFIG:'/missing', ICOMMENT_FILE_FORMAT:'invalid'}).help, /resource/);
  }
  const imported = parseFileInvocation(['file', 'resource', 'import', '/tmp/a.png', '--name', '图片.png', '--media-type', 'image/png', '--directory', 'admin'], {});
  assert.equal(imported.command, 'resource import'); assert.equal(imported.values.name, '图片.png');
  const reply = parseFileInvocation(['file', 'reply', 'admin/#c100', '--attach', 'a.yaml', '--attach', 'b.yaml'], {});
  assert.equal(reply.values.body, undefined); assert.deepEqual(reply.values.attach, ['a.yaml', 'b.yaml']);
  const output = parseFileInvocation(['file', 'resource', 'export', 'a.yaml', '--output', '/tmp/new.bin'], {});
  assert.equal(output.values.output, '/tmp/new.bin');
  assert.equal(parseFileInvocation(['file', 'resource', 'import', 'a.bin', '--max-bytes', '100'], {}).maxBytes, 100);
});

test('resource grammar rejects implicit byte output and incomplete or conflicting requests', () => {
  for (const args of [
    ['resource', 'import', '-'], ['resource', 'export', 'a.yaml'], ['resource', 'export', 'a.yaml', '--output', '-'],
    ['resource', 'attach', 'c100'], ['resource', 'get', 'a.yaml', '--media-type', 'image/png'], ['resource', 'delete', 'a.yaml'],
    ['reply', 'c100'], ['reply', 'c100', '--body', 'x', '--body-file', 'x'], ['reply', 'c100', '--attach', ' '],
    ['resource', 'import', 'a', '--name', 'a', '--name', 'b'], ['get', 'a.yaml', '--output', '/tmp/hidden'],
    ['resource', 'get', 'a.yaml', '--max-bytes', '0'], ['resource', 'import', 'a.bin', '--max-bytes', 'Infinity'],
  ]) assert.throws(() => parseFileInvocation(['file', ...args], {}), TypeError, args.join(' '));
});
