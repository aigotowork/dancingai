import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatPageContextPrompt, formatElementContext, formatRetainedContextLocation} from '../../../dist/feedback-ui/context-composer/index.js';
import {formatFeedbackBody} from '../../../dist/feedback-ui/context-composer/format.js';
import {formatContextState, formatContextCapture, formatElementAccessibility, elementContextProperties} from '@dancingai/inspection-contracts/context';

const page = {url: 'https://example.test/', title: 'Example'};
const component = () => ({kind: 'component', basis: 'runtime', page, capturedAt: '2026-10-30', component: {id: 'selected-uuid', displayName: 'ToolPanel', source: {file: 'ToolPanel.tsx', line: 12, column: 4}}, scope: {sessionId: 'session-uuid'}, state: {expanded: true}, gaps: []});
const pageSnapshot = () => ({kind: 'element', basis: 'dom-derived', page, capturedAt: '2026-10-30', element: {tag: 'html', text: ''}, locators: [], gaps: []});
const structure = (nodes, extra = {}) => ({basis: 'runtime', capturedAt: '2026-10-30', nodes, gaps: [], ...extra});
const saved = (readUrl, service) => ({state: 'saved', steps: [], reference: {resourceAddress: 'original-context', readUrl, ...(service ? {service} : {}), summary: {label: 'ToolPanel', page}}});

test('selected DOM semantics are shared by direct and composed copy without duplicating names', () => {
  const context = {...pageSnapshot(), element: {tag: 'button', role: 'button', name: 'Save', text: 'Save'},
    accessibility: {description: 'Saves this draft', hidden: false, focusable: true,
      attributes: {'aria-label': 'Save', 'aria-expanded': 'false', 'aria-controls': 'details'}}};
  const facts = formatElementAccessibility(context);
  assert.match(facts, /role=button; name="Save"; description="Saves this draft"; focusable=true/);
  assert.doesNotMatch(facts, /hidden=false/);
  assert.match(facts, /aria-expanded="false"; aria-controls="details"/);
  assert.doesNotMatch(facts, /aria-label/);
  assert.ok(formatContextCapture({snapshot: context}).includes(facts));
  const copy = formatPageContextPrompt([{id: 1, context}], 'Fix [#1]');
  assert.match(copy, /Target: button「Save」/);
  assert.match(copy, /description="Saves this draft"; aria-expanded="false"; aria-controls="details"/);
  assert.doesNotMatch(copy, /role=button|name="Save"|focusable/);
  const originalDescription = 'Long '.repeat(1000);
  context.accessibility.description = originalDescription;
  const description = elementContextProperties(context).find(property => property.key === 'description').value;
  assert.equal(description, originalDescription.trim().slice(0, 512));
  assert.equal(description.length, 512);
  assert.ok(formatElementAccessibility(context).includes(`description=${JSON.stringify(description)}`));
  assert.equal(context.accessibility.description, originalDescription);
});

test('mixed DOM and Runtime references remain concise and retain source provenance', () => {
  const element = {kind: 'element', basis: 'dom-derived', page, element: {tag: 'button', role: 'button', text: 'Save'}, locators: [{kind: 'css', value: '#save', matches: 1}]};
  const snapshot = component(); snapshot.gaps = ['private gap'];
  const text = formatPageContextPrompt([{id: 3, context: element}, {id: 9, context: snapshot}], 'Change [#3] and [#9]');
  assert.match(text, /Locator: #save/); assert.match(text, /Original source: ToolPanel.tsx:12:4/);
  assert.match(text, /State: expanded=true/); assert.doesNotMatch(text, /private gap/);
  assert.ok(text.length < 400);
});

test('React handoff prioritizes source, component tree, props and actual state', () => {
  const snapshot = component();
  snapshot.state = {status: 'unavailable', reason: 'collector-not-registered'};
  snapshot.props = {title: 'Navigation', compact: false};
  snapshot.rendered = {roots: [{tag: 'aside', text: 'low-value rendered dump'}], truncated: false, gaps: []};
  snapshot.gaps = ['组件摘要、props、渲染内容、状态与结构分别采样，不是原子快照。', 'Runtime props unavailable: missing adapter'];
  const graph = structure([
    {id: 'app', label: 'Workbench'},
    {id: 'selected-uuid', parentId: 'app', label: 'ToolPanel'},
    {id: 'button-uuid', parentId: 'selected-uuid', label: 'NavigationItem'},
  ], {selectedId: 'selected-uuid'});
  const text = formatPageContextPrompt([{id: 1, context: snapshot, structure: graph}], 'Fix [#1]');
  assert.match(text, /Original source: ToolPanel\.tsx:12:4/);
  assert.match(text, /Component path: Workbench > ToolPanel/);
  assert.match(text, /<ToolPanel>\n  <NavigationItem \/>\n<\/ToolPanel>/);
  assert.match(text, /Props: title="Navigation"; compact=false/);
  assert.doesNotMatch(text, /Gaps: |Rendered DOM:|low-value|分别采样/);

  delete snapshot.props;
  const missing = formatPageContextPrompt([{id: 1, context: snapshot, structure: graph}], '');
  assert.match(missing, /Props: not provided/);
});

test('portable copies retain enriched HTML tags and independent Runtime props and rendered content', () => {
  const snapshot = component();
  snapshot.state = {status: 'error', componentId: 'selected-uuid', error: {code: 'collector-failed', message: 'Hook mapping unavailable'}};
  snapshot.props = {title: 'Pricing', compact: true};
  snapshot.rendered = {roots: [{tag: 'section', role: 'region', name: 'Pricing', text: 'Choose a plan'}], truncated: false, gaps: []};
  const graph = {basis: 'dom-derived', capturedAt: '2026-10-30', gaps: [], nodes: [
    {id: 'pricing', tag: 'section', label: 'region Pricing & plans', semantic: true},
    {id: 'buy', parentId: 'pricing', tag: 'button', label: 'button Buy Pro', semantic: true},
  ]};
  const text = formatPageContextPrompt([{id: 1, context: snapshot}, {id: 2, context: pageSnapshot(), structure: graph}], 'Compare [#1] and [#2]');
  assert.match(text, /Props: title="Pricing"; compact=true/);
  assert.match(text, /Hook mapping unavailable/);
  assert.match(text, /Props: .*Pricing/);
  assert.doesNotMatch(text, /Rendered DOM:|Choose a plan/);
  assert.match(text, /<section label="region Pricing &amp; plans">\n  <button label="button Buy Pro" \/>\n<\/section>/);
  assert.doesNotMatch(text, /<Element|selected-uuid/);
});

test('HTML nested tags do not repeat their tag name inside the semantic label', () => {
  const graph = {basis: 'dom-derived', capturedAt: '2026-10-30', gaps: [], nodes: [
    {id: 'main', tag: 'main', label: '<main>', childCount: 1},
    {id: 'save', parentId: 'main', tag: 'button', label: '<button> "Save & continue"', childCount: 0},
  ]};
  const original = structuredClone(graph);
  const text = formatPageContextPrompt([{id: 1, context: pageSnapshot(), structure: graph}], '');
  assert.match(text, /<main>\n  <button label="&quot;Save &amp; continue&quot;" \/>\n<\/main>/);
  assert.doesNotMatch(text, /&lt;main&gt;|&lt;button&gt;/);
  assert.deepEqual(graph, original);
});

test('Console summaries omit acquisition metadata and retain real diagnostics', () => {
  const capturedAt = '2026-10-30T12:00:00.000Z';
  const text = `Console errors\n\nError: Synthetic summary test; count=0 enabled=false\n    at fixture.js:2:3\n\nPage: ${page.url}\nCaptured: ${capturedAt}`;
  const resource = {id: 1, source: 'console', name: 'console.txt', mediaType: 'text/plain', base64: btoa(text), page, capturedAt, gaps: ['timeline-truncated']};
  const original = structuredClone(resource);
  const copy = formatPageContextPrompt([], 'Review [#1]', [resource]);
  assert.equal(copy.split(page.url).length - 1, 1);
  assert.doesNotMatch(copy, /Captured:|采集：|2026-10-30T12:00:00/);
  assert.match(copy, /count=0 enabled=false/); assert.match(copy, /fixture.js:2:3/);
  assert.match(copy, /timeline-truncated/); assert.deepEqual(resource, original);
  const partial = formatPageContextPrompt([], '', [{...resource, base64: btoa('Error: ' + 'x'.repeat(2500) + '\nPage: ' + page.url + '\nCaptured: ' + capturedAt)}]);
  assert.match(partial, /Page: https:\/\/example.test\//); assert.match(partial, /omitted/); assert.doesNotMatch(partial, /Captured:|采集：/);
  const fileCopy = formatPageContextPrompt([], '', [{...resource, source: 'file'}]);
  assert.match(fileCopy, /Page: https:\/\/example.test\//);
});

test('copied local text is self-contained and reports available image roles without claiming file delivery', () => {
  const snapshot = component();
  const reference = {id: 1, context: snapshot, visual: ['selected', 'parent', 'page'].map(role => ({role, mediaType: 'image/png', base64: 'PRIVATE_PIXELS'}))};
  const image = {id: 2, source: 'clipboard', name: 'pasted.png', mediaType: 'image/png', base64: 'OTHER_PRIVATE_PIXELS'};
  const text = formatPageContextPrompt([reference], 'Describe [#1] with [#2]', [image]);
  assert.match(text, /\[#1\] Component context/); assert.match(text, /Selected object, Parent, Visible page/); assert.match(text, /Images are not included in the copied text/);
  assert.match(text, /\[#2\] Pasted image: pasted.png/);
  assert.doesNotMatch(text, /context-1|附件：|Read: |PRIVATE_PIXELS|见 JSON|session-uuid|selected-uuid/);
});

test('ToolPanel below global level3 retains semantic ancestry and its own subtree3 without wrapper names or UUID attributes', () => {
  const snapshot = component();
  const graph = structure([
    {id: 'root-uuid', label: 'App', semantic: true},
    {id: 'provider-uuid', parentId: 'root-uuid', label: 'Context.Provider', semantic: false},
    {id: 'shell-uuid', parentId: 'provider-uuid', label: 'Shell', semantic: true},
    {id: 'work-uuid', parentId: 'shell-uuid', label: 'Workspace', semantic: true},
    {id: 'unrelated-uuid', parentId: 'shell-uuid', label: 'UnrelatedSidebar', semantic: true},
    {id: 'selected-uuid', parentId: 'work-uuid', label: 'ToolPanel', semantic: true},
    {id: 'memo-uuid', parentId: 'selected-uuid', label: 'Memo', semantic: false},
    {id: 'form-uuid', parentId: 'memo-uuid', label: 'Form', semantic: true},
    {id: 'button-uuid', parentId: 'form-uuid', label: 'SaveButton', semantic: true, childCount: 1},
    {id: 'deeper-uuid', parentId: 'button-uuid', label: 'ButtonLabel', semantic: true},
  ], {selectedId: 'selected-uuid'});
  const original = structuredClone({snapshot, graph});
  const text = formatPageContextPrompt([{id: 5, context: snapshot, structure: graph}], 'Fix [#5]');
  assert.match(text, /Component path: App > Shell > Workspace > ToolPanel/);
  assert.match(text, /Selected subtree \(3 levels\):\n<ToolPanel>\n  <Form>\n    <SaveButton>…\[children not expanded\]<\/SaveButton>/);
  assert.doesNotMatch(text, /Context.Provider|Memo|UnrelatedSidebar|ButtonLabel|uuid| id=/);
  assert.deepEqual({snapshot, graph}, original);
});

test('actual selected technical component remains visible and native graph source can fill an absent summary source', () => {
  const snapshot = component(); snapshot.component.displayName = 'Context.Provider'; delete snapshot.component.source;
  const graph = structure([{id: 'app', label: 'App'}, {id: 'selected-uuid', parentId: 'app', label: 'Context.Provider', semantic: false, source: {file: 'Provider.tsx', line: 30}}]);
  const text = formatPageContextPrompt([{id: 1, context: snapshot, structure: graph}], '');
  assert.match(text, /Original source: Provider.tsx:30/); assert.match(text, /Component path: App > Context.Provider/); assert.match(text, /<Context.Provider \/>/);
});

test('Runtime and HTML whole-page quick envelopes have page structure labels and no generic html target or locator', () => {
  for (const basis of ['runtime', 'dom-derived']) {
    const snapshot = pageSnapshot(); snapshot.element.text = 'Full page text'; snapshot.locators = [{kind: 'css', value: 'html', matches: 1}];
    const text = formatPageContextPrompt([{id: 4, context: snapshot, structure: structure([{id: 'root', label: basis === 'runtime' ? 'App' : '<body>'}], {basis})}], '');
    assert.match(text, /\[#4\] Page structure/); assert.match(text, basis === 'runtime' ? /Page structure \(Runtime components, 3 levels\)/ : /Page structure \(HTML, 3 levels\)/);
    assert.doesNotMatch(text, /HTML element|Target: html|Locator: |需结合页面内容确认/);
    assert.equal(formatElementContext(snapshot), 'Page: https://example.test/');
  }
});

test('state projection shows named Hooks and external state rather than RPC metadata, while exposing partial failure', () => {
  const snapshot = component();
  snapshot.state = {status: 'found', componentId: 'selected-uuid', cacheStatus: 'hit', snapshot: {componentId: 'selected-uuid', capturedAt: 1900000000000, hooks: [{index: 0, name: 'collapsed', kind: 'useState', value: false}, {index: 1, kind: 'useRef', value: null}], relatedGlobalState: [{adapter: 'app-store', capturedAt: 1900000000000, value: {theme: 'dark'}}]}, adapterErrors: [{adapterId: 'failed-store', code: 'collector-failed', message: 'timeout'}]};
  const text = formatContextState(snapshot);
  assert.match(text, /Hooks: collapsed=false; useRef\[1\]=null/); assert.match(text, /External state: app-store=\{"theme":"dark"\}/); assert.match(text, /1 external state reads failed/);
  assert.doesNotMatch(text, /cacheStatus|capturedAt|componentId|adapterErrors|selected-uuid|collector-failed/);
  assert.ok(text.includes(formatContextState(snapshot)));
  const large = formatContextState({...snapshot, state: {large: 'x'.repeat(8000)}});
  assert.ok(large.length <= 800); assert.match(large, /omitted/);
});

test('missing state gives the actual captured reason and missing selected graph remains an explicit gap', () => {
  const snapshot = component(); delete snapshot.state; snapshot.gaps = ['Runtime 未提供源码位置。', '状态读取失败：collector unavailable'];
  const text = formatPageContextPrompt([{id: 1, context: snapshot, structure: structure([{id: 'only-page', label: 'App'}])}], '');
  assert.match(text, /collector unavailable/); assert.match(text, /selected component is missing from the captured structure/); assert.match(text, /Selected subtree: not captured/);
  assert.doesNotMatch(text, /Selected subtree \(3 levels\):\n<App/);
});

test('provided HTTP read location wins over service identity without inventing local or remote links', () => {
  const readUrl = 'https://feedback.example.test/context/read?ref=original-context';
  const retention = saved(readUrl, {serverId: 'server', spaceId: 'space'});
  assert.equal(formatRetainedContextLocation(retention.reference), readUrl);
  const text = formatPageContextPrompt([{id: 1, context: component(), retention}], '');
  assert.ok(text.includes(`Read: ${readUrl}`)); assert.doesNotMatch(text, /server \/ space|context-1.json/);
  delete retention.reference.readUrl;
  assert.equal(formatRetainedContextLocation(retention.reference), 'server / space / original-context');
});

test('actual ToolPanel collector failure preserves provider reason and incomplete-map detail', () => {
  const snapshot = component(); snapshot.state = {status: 'error', componentId: 'selected-uuid', error: {code: 'collector-failed', message: 'Hooks could not be read', providerStatus: 'unsupported', providerReason: 'source-map-incomplete', providerDetail: 'map-marked-incomplete'}};
  const text = formatPageContextPrompt([{id: 1, context: snapshot}], '');
  assert.match(formatContextState(snapshot), /Hooks could not be read; source-map-incomplete; map-marked-incomplete; unsupported/); assert.match(text, /Hooks could not be read/);
  assert.doesNotMatch(text, /State: not captured|Hooks: none|componentId|collector-failed/);
});

test('canonical saved links expose only available detail lanes and actual screenshot roles in original order', () => {
  const readUrl = 'https://feedback.example.test/api/v1/context/read?resourceAddress=original-context';
  const retention = saved(readUrl, {serverId: 'server', spaceId: 'space'});
  retention.reference.summary.lanes = ['summary', 'snapshot', 'structure', 'visual'];
  const visual = [{role: 'page'}, {role: 'selected'}, {role: 'parent'}];
  const text = formatPageContextPrompt([{id: 1, context: component(), retention, visual}], '');
  assert.ok(text.includes(`Snapshot details: ${readUrl}&lane=snapshot`)); assert.ok(text.includes(`Structure details: ${readUrl}&lane=structure`));
  assert.ok(text.includes('Visible page image: https://feedback.example.test/api/v1/context/image?resourceAddress=original-context&index=0'));
  assert.ok(text.includes('Selected object image: https://feedback.example.test/api/v1/context/image?resourceAddress=original-context&index=1'));
  assert.ok(text.includes('Parent image: https://feedback.example.test/api/v1/context/image?resourceAddress=original-context&index=2'));
  assert.doesNotMatch(text, /State details: |Source details: |index=3|localhost|context-1.png/);
  retention.reference.summary.lanes.push('state');
  assert.ok(formatPageContextPrompt([{id: 1, context: component(), retention}], '').includes(`State details: ${readUrl}&lane=state`));
});

test('legacy retained readers and service-only locators never acquire guessed detail or image links', () => {
  for (const retention of [saved('https://reader.example.test/context/original'), saved(undefined, {serverId: 'server', spaceId: 'space'})]) {
    retention.reference.summary.lanes = ['snapshot', 'state', 'structure', 'visual'];
    const text = formatPageContextPrompt([{id: 1, context: component(), retention, visual: [{role: 'selected'}]}], '');
    assert.match(text, /Read: /); assert.doesNotMatch(text, /Snapshot details: |\/api\/v1\/context\/image|index=0/);
  }
});

test('local copy retains the admitted mount and resource spelling through the public link leaf', () => {
  const base = 'https://feedback.example.test/team/tools/inspection/';
  const readUrl = `${base}api/v1/context/read?resourceAddress=contexts%2Fa.json`;
  const retention = saved(readUrl); retention.reference.resourceAddress = 'contexts/a.json';
  retention.reference.summary.lanes = ['snapshot', 'visual'];
  const text = formatPageContextPrompt([{id: 1, context: component(), retention, visual: [{role: 'selected'}]}], 'Keep the original link');
  assert.ok(text.includes(`Read: ${readUrl}`));
  assert.ok(text.includes(`Snapshot details: ${readUrl}&lane=snapshot`));
  assert.ok(text.includes(`Selected object image: ${base}api/v1/context/image?resourceAddress=contexts%2Fa.json&index=0`));
  assert.doesNotMatch(text, /State details: |Source details: |index=1|https:\/\/feedback\.example\.test\/api\//);
  // An aliased mount is not canonical. Keep the supplied location without deriving new routes.
  retention.reference.readUrl = `${base}%2e%2e/api/v1/context/read?resourceAddress=contexts%2Fa.json`;
  const aliased = formatPageContextPrompt([{id: 1, context: component(), retention, visual: [{role: 'selected'}]}], '');
  assert.ok(aliased.includes(`Read: ${retention.reference.readUrl}`));
  assert.doesNotMatch(aliased, /Snapshot details: |图片：https:|index=0/);
});

test('lazy retained visuals stay discoverable through the real visual list lane without inventing image indices', () => {
  const readUrl = 'https://feedback.example.test/api/v1/context/read?resourceAddress=original-context';
  const retention = saved(readUrl); retention.reference.summary.lanes = ['summary', 'snapshot', 'visual'];
  const reference = {id: 1, context: component(), retention};
  const lazyText = formatPageContextPrompt([reference], '');
  assert.ok(lazyText.includes(`Screenshot list: ${readUrl}&lane=visual`)); assert.doesNotMatch(lazyText, /\/context\/image|index=/);
  const loadedText = formatPageContextPrompt([{...reference, visual: [{role: 'page'}]}], '');
  assert.match(loadedText, /Visible page image: https:\/\/feedback.example.test\/api\/v1\/context\/image\?resourceAddress=original-context&index=0/);
  assert.doesNotMatch(loadedText, /Screenshot list: /);
  assert.doesNotMatch(formatPageContextPrompt([{...reference, visual: []}], ''), /Screenshot list: |\/context\/image/);
  retention.reference.summary.lanes = ['snapshot'];
  assert.doesNotMatch(formatPageContextPrompt([reference], ''), /Screenshot list: |lane=visual/);
});

test('summary budgets preserve verbatim long user prose and every marker/source/retained locator', () => {
  const body = '  User prose [#1] \n'.repeat(2000);
  const refs = Array.from({length: 12}, (_, index) => {
    const snapshot = component(); snapshot.state = {large: 'x'.repeat(8000)};
    const nodes = [{id: 'selected-uuid', label: 'ToolPanel'}, ...Array.from({length: 100}, (_, child) => ({id: `child-${child}`, parentId: 'selected-uuid', label: `Child${child}_${'x'.repeat(90)}`}))];
    return {id: index + 1, context: snapshot, structure: structure(nodes), retention: saved(`https://feedback.example.test/${index + 1}`)};
  });
  const text = formatPageContextPrompt(refs, body);
  assert.equal(text.slice(0, body.length), body);
  for (const reference of refs) {assert.ok(text.includes(`[#${reference.id}] Component context`)); assert.ok(text.includes(reference.retention.reference.readUrl));}
  assert.equal(text.match(/Original source: ToolPanel.tsx:12:4/g).length, refs.length);
  assert.match(text, /omitted/); assert.ok(text.length - body.length < 20_000);
});

test('large hook lists keep both categories compact and retained child counts do not become fake leaf tags', () => {
  const snapshot = component();
  snapshot.state = {hooks: Array.from({length: 30}, (_, index) => ({index, name: `value${index}`, value: 'x'.repeat(300)})), relatedGlobalState: [{adapter: 'app-store', value: {theme: 'dark'}}]};
  const graph = structure([{id: 'selected-uuid', label: 'ToolPanel', childCount: 4}]);
  const text = formatPageContextPrompt([{id: 1, context: snapshot, structure: graph}], '');
  assert.match(text, /Hooks: /); assert.match(text, /External state: app-store/); assert.match(text, /<ToolPanel>…\[children not expanded\]<\/ToolPanel>/); assert.doesNotMatch(text, /<ToolPanel \/>/);
});

test('partially captured children and omissions below filtered wrappers remain explicit', () => {
  for (const nodes of [
    [{id: 'selected-uuid', label: 'ToolPanel', childCount: 3}, {id: 'visible', parentId: 'selected-uuid', label: 'VisibleChild'}],
    [{id: 'selected-uuid', label: 'ToolPanel'}, {id: 'memo', parentId: 'selected-uuid', label: 'Memo', semantic: false, childCount: 2}, {id: 'visible', parentId: 'memo', label: 'VisibleChild'}],
    [{id: 'selected-uuid', label: 'ToolPanel'}, {id: 'memo', parentId: 'selected-uuid', label: 'Memo', semantic: false, childCount: 2}],
  ]) {
    const text = formatPageContextPrompt([{id: 1, context: component(), structure: structure(nodes)}], '');
    assert.match(text, /children not expanded/);
    assert.doesNotMatch(text, /<ToolPanel \/>|<Memo/);
    if (nodes.some(node => node.id === 'visible')) assert.match(text, /<VisibleChild \/>/);
  }
});

test('fully captured children below filtered wrappers are not falsely marked incomplete', () => {
  const graph = structure([{id: 'selected-uuid', label: 'ToolPanel', childCount: 1},
    {id: 'memo', parentId: 'selected-uuid', label: 'Memo', semantic: false, childCount: 1},
    {id: 'visible', parentId: 'memo', label: 'VisibleChild', childCount: 0}]);
  const text = formatPageContextPrompt([{id: 1, context: component(), structure: graph}], '');
  assert.match(text, /<ToolPanel>\n  <VisibleChild \/>\n<\/ToolPanel>/);
  assert.doesNotMatch(text, /children not expanded|omitted/);
});

test('inspection panel attachments summarize source, tree and props without expanding transport or gaps', () => {
  const snapshot = {...component(), capturedAt: '2026-11-17T12:00:00.000Z', props: {label: 'Save', count: 0, enabled: false, value: null}, gaps: ['not an atomic snapshot']};
  const graph = {...structure([{id: 'selected-uuid', label: 'ToolPanel'}, {id: 'save', parentId: 'selected-uuid', label: 'SaveButton'}]), capturedAt: snapshot.capturedAt};
  const value = {kind: 'inspection-panel', version: 1, origin: {kind: 'runtime', scopeId: 'private-scope', nodeId: 'selected-uuid', view: 'overview'}, capture: {snapshot, structure: graph}};
  const resource = {id: 1, source: 'file', name: 'inspection-runtime-overview.json', mediaType: 'application/json', base64: Buffer.from(JSON.stringify(value)).toString('base64')};
  const original = structuredClone(resource);
  const text = formatPageContextPrompt([], 'Fix [#1]', [resource]);
  assert.match(text, /React component ToolPanel/);
  assert.match(text, /Original source: ToolPanel.tsx:12:4/);
  assert.match(text, /Component structure:\n<ToolPanel(?: selected="true")?>\n  <SaveButton \/>\n<\/ToolPanel>/);
  assert.match(text, /Props: label="Save"; count=0; enabled=false; value=null/);
  assert.doesNotMatch(text, /scopeId|nodeId|capturedAt|gaps|not an atomic|kind=|version=/);
  assert.deepEqual(resource, original);
  assert.equal(formatFeedbackBody([], 'Fix [#1]', [resource]), text);
  delete value.capture.snapshot.props;
  delete value.capture.structure;
  const old = formatPageContextPrompt([], '', [{...resource, base64: Buffer.from(JSON.stringify(value)).toString('base64')}]);
  assert.match(old, /Props: not provided/); assert.match(old, /Component structure: not provided/);
});

test('HTML panel material supplies locator, accessibility state, geometry and tree instead of its JSON envelope', () => {
 const snapshot={...pageSnapshot(),capturedAt:'2026-11-17T12:00:00Z',element:{tag:'button',name:'Save',text:'Save'},rect:{x:10,y:20,width:80,height:32},locators:[{kind:'css',value:'#save',matches:1}],children:[],viewport:{width:1440,height:900,scrollX:0,scrollY:0},accessibility:{hidden:false,focusable:true,attributes:{'aria-disabled':'true','id':'save'}}};
 const graph={...structure([{id:'save',label:'<button>',tag:'button'}]),basis:'dom-derived',capturedAt:snapshot.capturedAt};
 const payload={kind:'inspection-panel',version:1,capture:{snapshot,structure:graph}};
 const resource={id:1,source:'file',name:'inspection-html-overview.json',mediaType:'application/json',base64:Buffer.from(JSON.stringify(payload)).toString('base64')};
 const text=formatPageContextPrompt([],'',[resource]);
 assert.match(text,/HTML <button>「Save」/);assert.match(text,/Locator: #save/);assert.match(text,/80 × 32/);assert.match(text,/aria-disabled="true"/);assert.match(text,/Element structure:/);assert.doesNotMatch(text,/kind=|capturedAt|snapshot=|basis=/);
});

test('object and Canvas materials prioritize original data and relationships in all views', () => {
 const object={id:'shape-1',type:'Rect',label:'Blue shape',handle:{id:'shape-1',generation:8},data:{visible:false,x:0,fill:'blue'},relations:[{type:'contains',target:{source:'canvas',id:'shape-child'}}],capabilities:{capture:true},gaps:['routine sampling gap']};
 const payload={kind:'object-inspection',capturedAt:'2026-11-17T12:00:00Z',source:{id:'canvas',label:'Konva scene'},object,view:'overview',structure:structure([{id:'shape-1',label:'Rect'},{id:'shape-child',parentId:'shape-1',label:'Text'}])};
 const resource={id:1,source:'file',name:'inspection-object-overview.json',mediaType:'application/json',base64:Buffer.from(JSON.stringify(payload)).toString('base64')};
 const text=formatPageContextPrompt([],'',[resource]);
 assert.match(text,/Rect Blue shape/);assert.match(text,/Source: Konva scene/);assert.match(text,/visible: false/);assert.match(text,/x: 0/);assert.match(text,/contains → shape-child/);assert.match(text,/<Rect>/);assert.doesNotMatch(text,/generation|capabilities|gaps|kind=|capturedAt|handle/);
});

test('CSS prompts retain current values and declaration locations while showing real read failures once', () => {
 const resource={id:1,source:'file',name:'inspection-css.txt',mediaType:'text/plain',base64:Buffer.from('HTML · <button>\n[布局]\ndisplay: flex;\n.button · buttons.css:12\n! routine sampling\n! stylesheet failed').toString('base64'),gaps:['routine sampling','stylesheet failed']};
 const text=formatPageContextPrompt([],'',[resource]);assert.match(text,/display: flex/);assert.match(text,/buttons.css:12/);assert.doesNotMatch(text,/routine sampling/);assert.equal(text.match(/stylesheet failed/g).length,1);
});

test('local React overview and structure files expose props and slots without pretending they have source names', () => {
 const payload={kind:'react-local-panel',view:'overview',component:{id:'counter',displayName:'Counter'},props:{enabled:false,onClick:{$type:'function',value:'increment'},children:{$type:'react-element'}},slots:[{index:0,preview:0}],structure:structure([{id:'counter',label:'Counter'},{id:'button',parentId:'counter',label:'Button'}]),gaps:['No source instrumentation']};
 const resource={id:1,source:'file',name:'react-overview.json',mediaType:'application/json',base64:Buffer.from(JSON.stringify(payload)).toString('base64')};
 const text=formatPageContextPrompt([],'',[resource]);assert.match(text,/React component Counter/);assert.match(text,/enabled=false/);assert.match(text,/\[function increment\]/);assert.match(text,/\[React element\]/);assert.match(text,/State slots: \[0\]=0/);assert.match(text,/<Button \/>/);assert.doesNotMatch(text,/No source instrumentation|kind=|view=|\$type|useState/);
});
