import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatPageContextPrompt, formatPromptConversation, serializeContextBundle, getPromptAttachments} from '../../../dist/feedback-ui/context-composer/index.js';

const capturedAt = '2026-11-15T20:05:28.377Z';
const outer = {url: 'http://example.test/', title: '外壳'};
const framePage = (index = 0) => ({url: 'http://example.test/child.html', title: '业务页面', frame: {complete: true, path: [outer,
  {url: 'http://example.test/child.html', title: '业务页面', frameElement: {index, title: '内部业务'}}]}});
const resource = (value, extra = {}) => ({id: 2, source: 'file', name: 'react-FrameCounter.json', mediaType: 'application/json',
  base64: Buffer.from(JSON.stringify(value)).toString('base64'), page: framePage(), capturedAt, ...extra});
const routine = ['未安装源码插桩：没有源码位置、Hook 变量名和稳定源码定位。', '未取得 renderer 版本证据；当前仅通过 Fiber 结构探测，状态按槽位展示。'];
const detail = () => ({page: framePage(), capturedAt, component: {id: 'browser-react-1', displayName: 'FrameCounter'},
  props: {label: 'iframe React 无插桩'}, slots: [{index: 0, preview: 0}], gaps: routine});
const reference = () => ({id: 1, context: {kind: 'element', basis: 'dom-derived', page: framePage(), capturedAt,
  element: {tag: 'button', role: 'button', name: '内部业务按钮', text: '内部业务按钮'}, locators: [{kind: 'css', value: '[id="target"]', matches: 1}],
  accessibility: {focusable: true, hidden: false, attributes: {id: 'target'}}, gaps: []}});

test('iframe React copy is concise while original exports and attachments retain all captured data', () => {
  const content = {body: '[#1][#2]', references: [reference()], resources: [resource(detail(), {gaps: routine})], nextId: 3};
  const before = structuredClone(content);
  const text = formatPageContextPrompt(content.references, content.body, content.resources, undefined, outer);
  assert.equal(text, 'Page: http://example.test/child.html (iframe: 内部业务)\n\n[#1] HTML element\nTarget: button「内部业务按钮」\nLocator: [id="target"]\n\n[#2] React component FrameCounter\nSource: not provided\nProps: label="iframe React 无插桩"\nState slots: [0]=0');
  assert.doesNotMatch(text, /capturedAt|采集|缺口|browser-react|application\/json|DOM 语义|来源：/);
  assert.deepEqual(content, before);
  const bundle = JSON.parse(serializeContextBundle(content));
  assert.equal(bundle.resources[0].base64, content.resources[0].base64);
  const file = getPromptAttachments(content).find(item => item.name === '[#2] react-FrameCounter.json');
  assert.deepEqual(JSON.parse(Buffer.from(file.bytesBase64, 'base64')), detail());
});

test('typed props, state slots and real failures remain readable without fabricated hook names', () => {
  const value = detail(); value.props = {enabled: false, count: 0, value: null, config: {theme: 'dark'}};
  value.slots = [{index: 0, preview: false}, {index: 1, preview: null}];
  value.gaps = [...routine, '组件在采集过程中卸载'];
  const text = formatPageContextPrompt([], '  请修复 [#2]\n保留这些文字。  ', [resource(value, {gaps: value.gaps})]);
  assert.ok(text.startsWith('  请修复 [#2]\n保留这些文字。  '));
  assert.match(text, /enabled=false; count=0; value=null; config=\{theme="dark"\}/);
  assert.match(text, /State slots: \[0\]=false; \[1\]=null/);
  assert.equal(text.split('The component unmounted during capture').length - 1, 1);
  assert.doesNotMatch(text, /useState|Hook 变量名/);
});

test('multiple pages and identical URLs in different frames keep unambiguous numbered associations', () => {
  const first = reference(), second = reference(); second.id = 3; second.context.page = framePage(1);
  second.context.page.frame.path[1].frameElement.title = '另一个业务';
  const text = formatPageContextPrompt([first, second], '修改 [#1] 和 [#3]', [resource(detail())], undefined, outer);
  assert.match(text, /Page 1: .*\(iframe: 内部业务\)\nPage 2: .*\(iframe: 另一个业务\)/);
  assert.match(text, /\[#1\] HTML element · Page 1/); assert.match(text, /\[#3\] HTML element · Page 2/);
  assert.match(text, /\[#2\] React component FrameCounter · Page 1/);
  assert.doesNotMatch(text, /来源：/);
  assert.equal(formatPageContextPrompt([], '纯文字', [], undefined, outer), '纯文字\n\nPage: http://example.test/');
});

test('Canvas screenshots stay out of text and one notice covers all images', () => {
  const value = {kind: 'canvas-object', scene: {library: 'konva', label: '设计稿'}, node: {label: '确认按钮'},
    properties: {x: 0, visible: false}, screenshot: 'data:image/png;base64,PRIVATE_PIXELS', gaps: ['本次未请求画布图片。']};
  const file = resource(value, {name: 'canvas.json'});
  const image = {id: 3, source: 'clipboard', name: '截图.png', mediaType: 'image/png', base64: 'PRIVATE_PIXELS'};
  const text = formatPageContextPrompt([], '[#2][#3]', [file, image]);
  assert.match(text, /konva object 确认按钮/); assert.match(text, /x=0; visible=false/);
  assert.equal(text.split('are not included in the copied text').length - 1, 1);
  assert.doesNotMatch(text, /PRIVATE_PIXELS|data:image|本次未请求/);
  assert.equal(JSON.parse(Buffer.from(file.base64, 'base64')).screenshot, value.screenshot);
});

test('generic and invalid JSON keep bounded useful content with explicit omissions', () => {
  const text = formatPageContextPrompt([], '', [resource({rows: Array.from({length: 20}, (_, index) => ({index, enabled: false})), payload: 'data:image/png;base64,PRIVATE_PIXELS'}, {name: 'data.json'})]);
  assert.match(text, /rows=\[\{index=0; enabled=false\}/); assert.match(text, /omitted/);
  assert.doesNotMatch(text, /PRIVATE_PIXELS/);
  const invalid = resource(null, {base64: Buffer.from('{bad JSON ' + 'x'.repeat(3000)).toString('base64')});
  const copy = formatPageContextPrompt([], '', [invalid]);
  assert.match(copy, /bad JSON/); assert.match(copy, /omitted/); assert.ok(copy.length < 2300);
});

test('reformatted conversations keep each comment, generated coordinates and original materials', () => {
  const original = detail();
  original.component.displayName = '计数Counter';
  const generated = {kind: 'generated', script: new URL('https://example.test/业务.js').href, line: 4, column: 0, build: {projectId: 'project', buildId: 'build-a'}};
  const attachment = resource(original, {name: '原始组件.json', sourceEvidence: generated});
  const dom = reference();
  dom.context.feedbackSource = generated;
  const title = '组件 · Feedback';
  const comment = '  Fix [#1]：请保留第一行 \n原样.  ';
  const draft = {title, body: 'Then check [#2] again.', references: [], resources: [attachment], nextId: 3,
    comments: [{body: comment, references: [dom], nextId: 2}]};
  const before = structuredClone(draft);
  const text = formatPromptConversation(draft);
  assert.ok(text.startsWith(title + '\n\nComment 1\n' + comment));
  assert.match(text, /Comment 2\nThen check \[#2\] again/);
  assert.match(text, /\[#1\] HTML element\nTarget: button「内部业务按钮」/);
  assert.match(text, /\[#2\] React component 计数Counter/);
  assert.equal(text.split(`Generated source: ${generated.script}:4:0`).length - 1, 2);
  assert.doesNotMatch(text, /Original source:|Source: not provided/);
  assert.deepEqual(draft, before);
  assert.deepEqual(JSON.parse(serializeContextBundle(draft)).resources, [attachment]);
});
