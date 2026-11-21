// Design probe only; these direct installed-dependency paths are not public imports.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fromMarkdown} from '../../../capabilities/xschema/node_modules/mdast-util-from-markdown/index.js';
import {frontmatter} from '../../../capabilities/xschema/node_modules/micromark-extension-frontmatter/index.js';
import {frontmatterFromMarkdown} from '../../../capabilities/xschema/node_modules/mdast-util-frontmatter/index.js';

const entities = {'&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#45;': '-', '&#10;': '\n', '&#13;': '\r', '&#9;': '\t'};
const decode = value => value.replace(/&(?:amp|lt|gt|quot|#45|#10|#13|#9);/g, token => entities[token]);
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('--', '&#45;&#45;');
const attribute = value => /^[A-Za-z0-9_.:-]+$/.test(value) && !value.includes('--') ? value
  : `"${escape(value).replaceAll('"', '&quot;').replaceAll('\n', '&#10;').replaceAll('\r', '&#13;').replaceAll('\t', '&#9;')}"`;
function emit(attrs, body) {
  const header = Object.entries(attrs).map(([key, value]) => `${key}=${attribute(value)}`).join(' ');
  const separator = /[\r\n]/.test(body) ? '\n' : ' ';
  return `<!-- icomment:v1 ${header} |${separator}${escape(body)}${separator}-->`;
}
function read(block) {
  const start = /^<!-- icomment:v1(?=[ \t])/.exec(block);
  assert.ok(start, 'Known marker');
  assert.ok(block.endsWith('-->'), 'Closed comment');
  let rest = block.slice(start[0].length, -3);
  const attrs = {};
  while (!/^[ \t]*\|/.test(rest)) {
    const field = /^[ \t]+([a-z][a-z0-9_-]*)=("[^"\r\n]*"|[A-Za-z0-9_.:-]+)(?=[ \t]|\|)/.exec(rest);
    assert.ok(field, 'Complete attribute');
    assert.ok(!Object.hasOwn(attrs, field[1]), 'No duplicate attribute');
    attrs[field[1]] = decode(field[2].startsWith('"') ? field[2].slice(1, -1) : field[2]);
    rest = rest.slice(field[0].length);
  }
  assert.ok(attrs.id, 'Record id');
  assert.equal(Object.hasOwn(attrs, 'head'), Object.hasOwn(attrs, 'tail'), 'Paired edges');
  assert.ok(!(attrs.quote !== undefined && attrs.head !== undefined), 'One selector representation');
  if (attrs.reply !== undefined) for (const key of ['quote', 'head', 'tail', 'prefix', 'suffix', 'status']) assert.ok(!Object.hasOwn(attrs, key));
  rest = rest.replace(/^[ \t]*\|/, '');
  const boundary = rest.startsWith('\r\n') ? '\r\n' : rest.startsWith('\n') ? '\n' : ' ';
  assert.ok(rest.startsWith(boundary) && rest.endsWith(boundary), 'Explicit body boundaries');
  assert.ok(rest.length >= boundary.length * 2, 'Both boundaries present');
  const body = decode(rest.slice(boundary.length, -boundary.length));
  if (!attrs.reply) assert.ok(body.trim(), 'An annotation cannot be empty');
  return {attrs, body, placeholder: Boolean(attrs.reply) && !body.trim()};
}
const parse = source => fromMarkdown(source, {
  extensions: [frontmatter(['yaml'])], mdastExtensions: [frontmatterFromMarkdown(['yaml'])],
});
function markers(source) {
  const result = [];
  for (const node of parse(source).children) {
    if (node.type !== 'html' || !node.value.startsWith('<!-- icomment:v1 ')) continue;
    for (const match of node.value.matchAll(/<!--[^]*?-->/g)) {
      if (!match[0].startsWith('<!-- icomment:v1 ')) continue;
      const start = node.position.start.offset + match.index;
      result.push({...read(match[0]), start, end: start + match[0].length});
    }
  }
  return result;
}
const select = text => { const chars = Array.from(text); return chars.length <= 80 ? {quote: text} : {head: chars.slice(0, 24).join(''), tail: chars.slice(-24).join('')}; };
function edges(text, {head, tail}) {
  const candidates = [];
  for (let start = text.indexOf(head); start >= 0; start = text.indexOf(head, start + 1)) {
    for (let end = text.indexOf(tail, start + head.length); end >= 0; end = text.indexOf(tail, end + 1)) {
      candidates.push({start, end: end + tail.length});
      if (candidates.length > 1) return 'ambiguous';
    }
  }
  return candidates.length ? 'located-by-edges' : 'missing';
}

const block = emit({id: 'c1', quote: '同一结论'}, '请补充依据。');
const template = emit({id: 'r1', reply: 'c1', by: ''}, '');
assert.equal(block.split('\n').length, 1);
assert.equal(`${block}\n${template}`.split('\n').length, 2);
assert.ok(!block.includes('status='));
assert.deepEqual(read(template), {attrs: {id: 'r1', reply: 'c1', by: ''}, body: '', placeholder: true});
const filled = emit(read(template).attrs, '已补充依据。');
assert.equal(read(filled).placeholder, false);
assert.equal(read(filled).attrs.id, 'r1');
assert.equal(read(filled).attrs.reply, 'c1');
const discussion = markers(`${block}\n${template}\n${emit({id: 'r2', reply: 'c1'}, '第二条回复。')}`);
assert.equal(discussion.length, 3, 'Adjacent comments can share a Markdown HTML node');
assert.equal(discussion.filter(item => item.attrs.reply && !item.placeholder).length, 1);

const source = `---\nexample: |\n  ${block}\n---\n\n同一结论\n\n${block}\n\n\`\`\`markdown\n${block}\n\`\`\`\n\n    ${block}\n\n\`${block}\`\n`;
assert.equal(markers(source).length, 1, 'Examples in front matter or code are not comments');
const materialSource = `同一结论\n\n${block}\n`;
assert.equal(materialSource.split('同一结论').length - 1, 2);
const marker = markers(materialSource)[0];
const material = materialSource.slice(0, marker.start) + materialSource.slice(marker.end);
assert.equal(material.split('同一结论').length - 1, 1);

const body = '  正文包含 <!--、-->、--!>、&lt;、"引号"、| 和 @by=example\n\n缩进与结尾  ';
const escaped = emit({id: 'c1', quote: 'a|b\r\n"c"'}, body);
assert.deepEqual(read(escaped), {attrs: {id: 'c1', quote: 'a|b\r\n"c"'}, body, placeholder: false});
assert.equal((escaped.match(/-->/g) ?? []).length, 1);
assert.equal(markers(escaped).length, 1);
assert.equal(read(emit({id: 'c1'}, body)).body, body);
assert.throws(() => read('<!-- icomment:v1 id=c1 id=c2 | 正文 -->'));
assert.throws(() => read('<!-- icomment:v1 id=c1 head="首" | 正文 -->'));
assert.throws(() => read('<!-- icomment:v1 id=r1 reply=c1 status=open | 回复 -->'));
assert.throws(() => read('<!-- icomment:v1 id=c1 |  -->'));

const original = '\uFEFF# 标题\r\n\r\n原文 😀\r\n\r\n' + emit({id: 'c1', status: 'open'}, '第一行\r\n第二行').replace(/(?<!\r)\n/g, '\r\n') + '\r\n尾部\r\n';
const local = markers(original)[0];
const replacement = original.slice(local.start, local.end).replace('status=open', 'status=addressed');
const patched = original.slice(0, local.start) + replacement + original.slice(local.end);
assert.equal(patched.slice(0, local.start), original.slice(0, local.start));
assert.equal(patched.slice(local.start + replacement.length), original.slice(local.end));

const selected = '开始😀' + '中间材料'.repeat(1000) + '结束🚀';
const anchor = select(selected);
assert.equal(Array.from(anchor.head).length, 24);
assert.equal(Array.from(anchor.tail).length, 24);
assert.equal(select('真的…原文').quote, '真的…原文');
assert.equal(edges(selected, anchor), 'located-by-edges');
assert.equal(edges(anchor.head + '中间已改变' + anchor.tail, anchor), 'located-by-edges');
assert.equal(edges(selected + selected, anchor), 'ambiguous');
assert.equal(edges(anchor.tail + anchor.head, anchor), 'missing');
assert.equal(edges('已删除', anchor), 'missing');
assert.equal(emit({id: 'c1', ...anchor}, '说明边界。').split('\n').length, 1);
assert.match(`<<<<<<< ours\n${block}\n=======\n${block}\n>>>>>>> theirs`, /^(?:<{7}|={7}|>{7})/m);

const design = readFileSync(new URL('../../../products/.docs/inline-feedback.md', import.meta.url), 'utf8');
let exampleCount = 0;
for (const node of parse(design).children) {
  if (node.type === 'code' && ['html', 'markdown'].includes(node.lang)) exampleCount += markers(node.value).length;
}
assert.ok(exampleCount >= 10, 'Compact design examples are exercised');
console.log(JSON.stringify({result: 'passed', designExamples: exampleCount, checks: [
  'compact-lines-and-defaults', 'adjacent-replies-and-empty-template', 'markdown-context',
  'literal-body-and-escaping', 'invalid-fields', 'quote-self-exclusion',
  'local-edit-BOM-CRLF', 'bounded-unicode-anchors', 'edge-match-limits', 'conflict-detection',
], limits: 'Design fixtures only; no production parser, TS adapter, VSCode host, rendering, synchronization or performance proof.'}, null, 2));
