import test from 'node:test';
import assert from 'node:assert/strict';
import {createContextService, validateContextCapture, validateContextSnapshot, validateContextLaneValue, captureStructure, focusContextStructure, formatContextCapture, formatContextStructure, formatComponentContextDetails, elementContextProperties, formatElementAccessibility, formatContextState} from '../../dist/context/index.js';
const snapshot = {kind: 'element', basis: 'dom-derived', page: {url: 'https://example.test/', title: 'HTML only'}, capturedAt: '2026-10-30T12:00:00Z', element: {tag: 'button', text: 'Save'}, children: [], viewport: {width: 100, height: 100, scrollX: 0, scrollY: 0}, locators: [], gaps: ['DOM-derived only']};
function store() {
  const records = new Map(); let calls = 0;
  return {records, get calls() {return calls;}, async importResource(input) {const address = `contexts/resource-${++calls}.yaml`; records.set(address, input.bytes.slice()); return {ok: true, value: {address}, steps: [{kind: 'resource', address, effect: 'saved'}]};}, async readResource(address) {return records.has(address) ? {ok: true, value: {state: 'bytes', bytes: records.get(address).slice()}} : {ok: false, error: {code: 'not_found', message: 'Absent'}};}};
}
test('HTML frozen clone, explicit missing lanes, restart over borrowed bytes', async () => {
  const resources = store(), service = createContextService({resources, directory: 'contexts'}), capture = {snapshot: structuredClone(snapshot)};
  const saving = service.importCapture({capture}); capture.snapshot.element.text = 'changed';
  const result = await saving; assert.equal(result.state, 'saved'); const id = result.reference.resourceAddress;
  service.stopAdmission(); await service.whenDrained();
  const restarted = createContextService({resources, directory: 'contexts'});
  assert.deepEqual((await restarted.read(id, 'snapshot')).value, snapshot);
  for (const lane of ['source', 'state', 'structure', 'visual']) assert.equal((await restarted.read(id, lane)).state, 'unavailable');
  assert.equal((await restarted.read('contexts/missing.yaml')).state, 'not-found');
  await assert.rejects(service.read(id), /draining/);
  await assert.rejects(restarted.read('../escape'), /Invalid/);
});
test('partial and unknown imports preserve original steps and do not replay', async () => {
  for (const effect of ['partial', 'unknown']) {
    const resources = store(), original = resources.importResource.bind(resources); let calls = 0;
    resources.importResource = async input => ++calls === 1 ? original(input) : {ok: false, effect, error: {code: 'io_error', message: 'manifest unavailable'}, steps: [{kind: 'bytes', address: 'contexts/original-bytes', effect: 'saved'}, {kind: 'resource', address: 'contexts/original-manifest', effect: effect === 'unknown' ? 'unknown' : 'none'}]};
    const service = createContextService({resources, directory: 'contexts'});
    const result = await service.importCapture({capture: {snapshot, visual: [{basis: 'dom-derived', capturedAt: snapshot.capturedAt, mediaType: 'image/png', base64: 'AP8='}]}});
    assert.equal(result.state, 'failed'); assert.equal(result.effect, effect); assert.equal(result.steps.length, 3); assert.equal(calls, 2); assert.equal(result.reference, undefined);
  }
});
test('stop admission drains admitted original work before borrowed provider disposal', async () => {
  const resources = store(), original = resources.importResource.bind(resources); let release;
  const held = new Promise(resolve => {release = resolve;});
  resources.importResource = async value => {await held; return original(value);};
  const service = createContextService({resources, directory: 'contexts'}), pending = service.importCapture({capture: {snapshot}});
  service.stopAdmission(); let drained = false; const completion = service.whenDrained().then(() => {drained = true;});
  await assert.rejects(service.read('contexts/test.yaml'), /draining/); await Promise.resolve(); assert.equal(drained, false);
  release(); assert.equal((await pending).state, 'saved'); await completion; assert.equal(drained, true);
});
test('bounded canonical input rejects malformed values, IDs, nodes, images and time', () => {
  for (const capture of [{snapshot: {...snapshot, capturedAt: 'invalid'}}, {snapshot: {...snapshot, viewport: {}}}, {snapshot, visual: Array(5).fill({})}, {snapshot, structure: {basis: 'dom-derived', capturedAt: snapshot.capturedAt, gaps: [], nodes: [{id: 'same', label: ''}, {id: 'same', label: ''}]}}, {snapshot, visual: [{basis: 'dom-derived', capturedAt: snapshot.capturedAt, mediaType: 'image/png', base64: 'AB=='}]}]) assert.throws(() => validateContextCapture(capture));
  assert.throws(() => validateContextSnapshot({...snapshot, element: {...snapshot.element, text: 'x'.repeat(1_000_001)}}));
  const cycle = {}; cycle.self = cycle; assert.throws(() => validateContextCapture({snapshot, cycle}));
});
test('optional DOM accessibility is bounded, excludes value fields and survives retained readback', async () => {
  validateContextSnapshot(snapshot); // Historical snapshots remain valid.
  const accessibility = {description: 'Writes the current draft', attributes: {role: 'button', 'aria-label': 'Save', 'aria-expanded': 'false'}, hidden: false, focusable: true};
  const capture = {snapshot: {...snapshot, element: {...snapshot.element, role: 'button', name: 'Save'}, accessibility}};
  validateContextCapture(capture);
  const resources = store(), service = createContextService({resources, directory: 'contexts'});
  const saved = await service.importCapture({capture});
  assert.equal(saved.state, 'saved');
  accessibility.description = 'changed later';
  const restarted = createContextService({resources, directory: 'contexts'});
  assert.equal((await restarted.read(saved.reference.resourceAddress, 'snapshot')).value.accessibility.description, 'Writes the current draft');
  for (const invalid of [
    {...accessibility, description: 'x'.repeat(513)}, {...accessibility, hidden: 'false'}, {...accessibility, focusable: 1},
    {...accessibility, name: 'duplicate'}, {...accessibility, attributes: {'aria-valuenow': '5'}},
    {...accessibility, attributes: {'aria-valuetext': 'private'}}, {...accessibility, attributes: {value: 'private'}},
    {...accessibility, attributes: {'aria-label': 'x'.repeat(513)}}, {...accessibility, attributes: {'aria-expanded': false}},
  ]) assert.throws(() => validateContextSnapshot({...snapshot, accessibility: invalid}), /Invalid context snapshot/);
});
test('supplied native/semantic properties retain safe values and share a useful alias-free presentation', async () => {
  const attributes = {role: 'button', 'aria-label': 'Save', 'aria-expanded': 'false', title: 'Writes the draft', alt: 'Preview', id: ':r1:', href: 'https://catalog.test/plans', type: 'button', 'data-testid': 'save-plan', 'data-component': 'PricingCard', 'data-section': 'pricing'};
  const selected = {...snapshot, element: {...snapshot.element, role: 'button', name: 'Save'}, accessibility: {description: 'Writes the draft', attributes, hidden: false, focusable: false}};
  validateContextSnapshot(selected);
  const service = createContextService({resources: store(), directory: 'contexts'});
  const saved = await service.importCapture({capture: {snapshot: selected}});
  assert.equal(saved.state, 'saved');
  const retained = (await service.read(saved.reference.resourceAddress, 'snapshot')).value;
  assert.deepEqual(retained.accessibility.attributes, attributes);
  const properties = elementContextProperties(retained), pairs = Object.fromEntries(properties.map(({key, value}) => [key, value]));
  assert.equal(pairs.href, attributes.href); assert.equal(pairs['data-component'], 'PricingCard');
  assert.equal(pairs['aria-expanded'], 'false');
  assert.equal(properties.filter(item => item.key === 'role').length, 1);
  const fallbackRole = {...retained, accessibility: {...retained.accessibility, attributes: {...attributes, role: 'button checkbox'}}};
  assert.equal(elementContextProperties(fallbackRole).filter(item => item.key === 'role').length, 1);
  for (const key of ['hidden', 'focusable', 'aria-label', 'title']) assert.equal(pairs[key], undefined);
  const text = formatElementAccessibility(retained);
  assert.match(text, /href="https:\/\/catalog.test\/plans"/); assert.match(text, /aria-expanded="false"/);
  assert.doesNotMatch(text, /hidden=false|focusable=false|DOM.*tree|supplied.*limit/);
  assert.deepEqual(elementContextProperties({...snapshot, element: {tag: 'div', text: ''}}), []);
  const emptyAlt = {...selected, accessibility: {...selected.accessibility, attributes: {alt: ''}}};
  validateContextSnapshot(emptyAlt); assert.ok(!elementContextProperties(emptyAlt).some(item => item.key === 'alt'));
  for (const [key, value] of [
    ['style', 'color:red'], ['class', 'private'], ['width', '100'], ['height', '100'], ['value', 'private'], ['data-payload', '{}'],
    ['data-component', '{"private":1}'], ['data-section', 'x'.repeat(129)], ['id', 'x'.repeat(257)], ['type', 'a b'],
    ['href', '/relative'], ['href', 'https://user:secret@catalog.test/plans'], ['href', 'https://catalog.test/plans?q=secret'],
    ['href', 'https://catalog.test/plans#fragment'], ['href', 'data:text/plain,private'],
  ]) assert.throws(() => validateContextSnapshot({...selected, accessibility: {...selected.accessibility, attributes: {[key]: value}}}), /Invalid context snapshot/);
  const withTree = formatContextCapture({snapshot: selected, structure: {basis: 'dom-derived', capturedAt: snapshot.capturedAt, nodes: [{id: 'selected', tag: 'button', label: '<button> Save', semantic: true}], gaps: []}});
  assert.match(withTree, /Properties:/); assert.doesNotMatch(withTree, /\nText:|Images.*Unavailable|DOM accessibility:/);
});
test('DOM content tags and bounded child text retain original meaning through capture, formatting and readback', async () => {
  const original = {basis: 'dom-derived', capturedAt: snapshot.capturedAt, truncated: false, gaps: [], nodes: [
    {id: 'body', tag: 'body', label: '<body>', semantic: false, childCount: 1, provenance: 'dom-derived'},
    {id: 'card', parentId: 'body', tag: 'div', label: '<div> Team < $30 & "ready"', semantic: true, childCount: 1, provenance: 'dom-derived'},
    {id: 'buy', parentId: 'card', tag: 'button', label: '<button> Buy Team', semantic: true, childCount: 0, provenance: 'dom-derived'},
  ]};
  const structure = captureStructure(original, 'card');
  assert.equal(structure.nodes.find(node => node.id === 'card').tag, 'div');
  const text = formatContextStructure(structure);
  assert.match(text, /<div label="Team &lt; \$30 &amp; &quot;ready&quot;" selected="true">/);
  assert.match(text, /<button label="Buy Team" \/>/);
  assert.doesNotMatch(text, /<Element|<body/);
  const capture = {snapshot: {...snapshot, element: {...snapshot.element, text: 's'.repeat(4000)}, children: [{tag: 'span', text: 'c'.repeat(256)}]}, structure};
  validateContextCapture(capture);
  const service = createContextService({resources: store(), directory: 'contexts'});
  const saved = await service.importCapture({capture});
  assert.equal(saved.state, 'saved');
  assert.deepEqual((await service.read(saved.reference.resourceAddress, 'structure')).value, structure);
  assert.deepEqual((await service.read(saved.reference.resourceAddress, 'snapshot')).value.children, capture.snapshot.children);
  assert.throws(() => validateContextSnapshot({...capture.snapshot, element: {...snapshot.element, text: 'x'.repeat(4001)}}), /Invalid context snapshot/);
  assert.throws(() => validateContextSnapshot({...snapshot, children: [{tag: 'span', text: 'x'.repeat(257)}]}), /Invalid context snapshot/);
  for (const tag of ['', 'x'.repeat(129), '<div>', 'a b']) assert.throws(() => validateContextCapture({...capture, structure: {...structure, nodes: [{id: 'bad', label: 'bad', tag}]}}), /structure tag/);
});
test('Runtime props and component-owned rendered content survive independently of unavailable Hook state', async () => {
  const capturedAt = new Date(1793405000000).toISOString();
  const component = {kind: 'component', basis: 'runtime', page: snapshot.page, capturedAt, component: {id: 'selected', displayName: 'ToolPanel'}, scope: {sessionId: 'session'},
    state: {status: 'unsupported', componentId: 'selected', reason: 'source-map-incomplete'},
    props: {title: 'Draft', onSave: {$type: 'function', value: 'onSave'}, children: {$type: 'max-depth'}, private: {$type: 'redacted'}},
    rendered: {roots: [{tag: 'section', role: 'region', name: 'Draft editor', description: 'Edit current feedback', text: 'Choose a context and describe the issue'}], truncated: true, gaps: ['Indexed child-component content excluded', 'DOM semantics unavailable for this root; component-owned text remains independent.']},
    gaps: ['Hook state unavailable: source-map-incomplete']};
  validateContextSnapshot(component);
  const original = structuredClone(component);
  const service = createContextService({resources: store(), directory: 'contexts'});
  const saved = await service.importCapture({capture: {snapshot: component}});
  assert.equal(saved.state, 'saved');
  component.props.title = 'changed'; component.rendered.roots[0].text = 'changed';
  const retained = (await service.read(saved.reference.resourceAddress, 'snapshot')).value;
  assert.deepEqual(retained, original);
  const text = formatContextCapture({snapshot: retained});
  assert.match(text, /Props: .*"title":"Draft".*"\$type":"function"/);
  assert.match(text, /Rendered DOM: 1 component-owned roots · truncated/);
  assert.match(text, /role=region.*name="Draft editor".*description="Edit current feedback".*Choose a context/);
  assert.doesNotMatch(text, /Indexed child-component content excluded/);
  assert.match(text, /DOM gap: DOM semantics unavailable for this root/);
  assert.match(text, /source-map-incomplete/);
  const propsOnly = {...original, rendered: undefined, gaps: ['Runtime rendered content unavailable: no-host-roots']};
  assert.match(formatComponentContextDetails(propsOnly), /Props: .*Draft.*\nRendered DOM: unavailable \(no-host-roots\)/);
  const domOnly = {...original, props: undefined, gaps: ['Runtime props unavailable: provider-unavailable']};
  assert.match(formatComponentContextDetails(domOnly), /^Props: unavailable \(provider-unavailable\)\nRendered DOM:/);
  assert.match(formatComponentContextDetails({...original, props: null}), /^Props: null/);
  assert.equal(formatComponentContextDetails({...original, props: undefined, rendered: undefined, gaps: []}), '');
});
test('summary removes only injected top-level props and preserves semantic data, markers and scalar values', () => {
  const component = {kind: 'component', basis: 'runtime', page: snapshot.page, capturedAt: snapshot.capturedAt,
    component: {id: 'selected', displayName: 'ToolPanel'}, scope: {sessionId: 'session'}, gaps: [],
    props: {'data-dancingai-use-site-id': {$type: 'redacted'}, __dancingaiUseSiteId: 'instrumentation-id',
      'data-testid': 'checkout', 'data-active': false, 'data-count': 0, 'data-dancingai-label': 'user fact',
      private: {$type: 'redacted'}, nested: {'data-dancingai-use-site-id': 'domain value'}}};
  const original = structuredClone(component);
  const projected = JSON.parse(formatComponentContextDetails(component).slice('Props: '.length));
  assert.deepEqual(projected, {'data-testid': 'checkout', 'data-active': false, 'data-count': 0,
    'data-dancingai-label': 'user fact', private: {$type: 'redacted'}, nested: {'data-dancingai-use-site-id': 'domain value'}});
  assert.deepEqual(component, original);
  assert.equal(formatComponentContextDetails({...component, props: {'data-dancingai-use-site-id': {$type: 'redacted'}}}), '');
  assert.equal(formatComponentContextDetails({...component, props: {__dancingaiUseSiteId: 'id'}}), '');
  for (const props of [{}, [], false, 0, null, {$type: 'redacted'}])
    assert.equal(formatComponentContextDetails({...component, props}), `Props: ${JSON.stringify(props)}`);
});
test('summary skips known DOM algorithm notes before gap limits and retains original failures through storage', async () => {
  const notes = [
    'DOM-derived semantics; not the native browser accessibility tree.',
    'Text excludes indexed child components, form/editor values and executable content; it does not prove visibility.',
    'DOM accessibility: computed from bounded DOM facts, not the native browser accessibility tree; CSS generated content and control/editor values are omitted.',
  ];
  const failures = ['DOM semantics unavailable for this root; component-owned text remains independent.',
    'Component DOM observation truncated at the root, traversal or text budget.',
    'DOM accessibility: name traversal failed for this root.'];
  const component = {kind: 'component', basis: 'runtime', page: snapshot.page, capturedAt: snapshot.capturedAt,
    component: {id: 'selected', displayName: 'ToolPanel'}, scope: {sessionId: 'session'}, gaps: [],
    props: {'data-dancingai-use-site-id': {$type: 'redacted'}},
    rendered: {roots: [{tag: 'section', text: 'Draft'}], truncated: true, gaps: [...notes, failures[0], failures[0], ...failures.slice(1)]}};
  const original = structuredClone(component), text = formatComponentContextDetails(component);
  for (const note of notes) assert.ok(!text.includes(note));
  for (const failure of failures) assert.ok(text.includes(failure));
  assert.equal(text.match(/DOM gap:/g).length, 3);
  assert.match(text, / · truncated/); assert.doesNotMatch(text, /Props:|Further DOM gaps/);
  assert.doesNotMatch(formatComponentContextDetails({...component, rendered: {...component.rendered, truncated: false, gaps: notes}}), /DOM gap:|Further DOM gaps|truncated/);
  const unknown = notes[0] + ' Capture failed for this root.';
  assert.ok(formatComponentContextDetails({...component, rendered: {...component.rendered, gaps: [unknown]}}).includes(unknown));
  const service = createContextService({resources: store(), directory: 'contexts'});
  const saved = await service.importCapture({capture: {snapshot: component}});
  assert.equal(saved.state, 'saved');
  assert.deepEqual((await service.read(saved.reference.resourceAddress, 'snapshot')).value, original);
  assert.deepEqual(component, original);
});
test('Runtime frozen detail rejects oversized/non-JSON facts and keeps summaries visibly bounded', () => {
  const component = {kind: 'component', basis: 'runtime', page: snapshot.page, capturedAt: snapshot.capturedAt, component: {id: 'selected', displayName: 'ToolPanel'}, scope: {sessionId: 'session'}, gaps: []};
  const root = {tag: 'div', role: 'group', name: 'n'.repeat(512), description: 'd'.repeat(512), text: 't'.repeat(250)};
  const rendered = {roots: Array.from({length: 16}, () => ({...root})), truncated: true, gaps: Array(32).fill('g'.repeat(512))};
  const props = Object.fromEntries(Array.from({length: 15}, (_, i) => [`prop${i}`, 'p'.repeat(2000)]));
  validateContextSnapshot({...component, props, rendered});
  const summary = formatComponentContextDetails({...component, props, rendered});
  assert.ok(summary.length <= 2420); assert.match(summary, /first 4 shown/); assert.match(summary, /…\[omitted\]/);
  let deep = 1; for (let i = 0; i < 9; i++) deep = [deep];
  for (const invalid of [
    {props: 'x'.repeat(2021)}, {props: Object.fromEntries(Array.from({length: 20}, (_, i) => [String(i), 'x'.repeat(2000)]))},
    {props: deep}, {props: Array.from({length: 50}, () => Array(12).fill(1))}, {props: {callback() {}}},
    {rendered: {...rendered, roots: Array(17).fill(root)}}, {rendered: {...rendered, truncated: 'true'}},
    {rendered: {...rendered, roots: [{...root, text: 'x'.repeat(4001)}]}},
    {rendered: {...rendered, roots: [{...root, text: 'x'.repeat(2500)}, {...root, text: 'x'.repeat(1501)}]}},
    {rendered: {...rendered, roots: [{...root, description: 'd'.repeat(513)}]}},
    {rendered: {...rendered, roots: [{...root, tag: ''}]}}, {rendered: {...rendered, gaps: Array(33).fill('gap')}},
    {rendered: {...rendered, roots: [{...root, innerHTML: 'extra'}]}},
  ]) assert.throws(() => validateContextSnapshot({...component, ...invalid}), /Invalid context snapshot/);
});
test('native props key budgets survive capture/lane validation and retention without relaxing other JSON', async () => {
  const component = {kind: 'component', basis: 'runtime', page: snapshot.page, capturedAt: snapshot.capturedAt, component: {id: 'selected', displayName: 'ToolPanel'}, scope: {sessionId: 'session'}, gaps: []};
  const service = createContextService({resources: store(), directory: 'contexts'});
  for (const size of [1024, 1025, 2000]) {
    const key = 'k'.repeat(size), original = {...component, props: {nested: {[key]: {$type: 'redacted'}}}};
    validateContextCapture({snapshot: original});
    validateContextLaneValue('snapshot', original);
    const saved = await service.importCapture({capture: {snapshot: original}});
    assert.equal(saved.state, 'saved');
    const retained = (await service.read(saved.reference.resourceAddress, 'snapshot')).value;
    validateContextLaneValue('snapshot', retained);
    assert.deepEqual(retained.props, original.props);
    assert.equal(Object.keys(retained.props.nested)[0], key);
  }
  const excessive = {...component, props: {['k'.repeat(2001)]: 1}};
  assert.throws(() => validateContextCapture({snapshot: excessive}));
  assert.throws(() => validateContextLaneValue('snapshot', excessive));
  const ordinary = {['k'.repeat(1025)]: 1};
  assert.throws(() => validateContextLaneValue('state', ordinary), /JSON key exceeds budget/);
  assert.throws(() => validateContextCapture({snapshot: {...component, state: ordinary}}), /JSON key exceeds budget/);
  assert.throws(() => validateContextCapture({snapshot: {...component, state: {nested: {...component, props: ordinary}}}}), /JSON key exceeds budget/);
});
test('labelled actual image roles and original bytes survive retention and independent readback', async () => {
  const resources = store(), service = createContextService({resources, directory: 'contexts'});
  const visual = ['selected', 'parent', 'page'].map(role => ({role, basis: 'dom-derived', capturedAt: snapshot.capturedAt, mediaType: 'image/png', base64: 'AP8='}));
  const saved = await service.importCapture({capture: {snapshot, visual}});
  assert.equal(saved.state, 'saved');
  const restarted = createContextService({resources, directory: 'contexts'});
  assert.deepEqual((await restarted.read(saved.reference.resourceAddress, 'visual')).value, visual);
  assert.throws(() => validateContextCapture({snapshot, visual: [{...visual[0], role: 'invented'}]}), /visual role/);
});
test('page-root depth3 projection and nested tags preserve labels, identity and genuine gaps', () => {
  const nodes = ['Root', 'Panel', 'Card', 'Button'].map((label, index) => ({id: String(index), label, provenance: 'runtime', ...(index ? {parentId: String(index-1)} : {})}));
  const structure = captureStructure({basis: 'runtime', capturedAt: snapshot.capturedAt, nodes, truncated: false, gaps: []});
  assert.deepEqual(structure.nodes.map(node=>node.label), ['Root', 'Panel', 'Card']);
  assert.match(structure.gaps.join(' '), /depth 3/);
  assert.match(formatContextStructure(structure), /^<Root>\n  <Panel>\n    <Card \/>\n  <\/Panel>\n<\/Root>/);
  assert.match(formatContextStructure(structure, {includeIds: true}), /<Root id="0">/);
  const unsafe = {...structure, nodes: [{id: 'a"<', label: 'memo(Card<&>)'}]};
  assert.match(formatContextStructure(unsafe, {includeIds: true}), /id="a&quot;&lt;" label="memo\(Card&lt;&amp;&gt;\)"/);
  const output = formatContextCapture({snapshot, structure});
  assert.match(output, /Page structure \(nested tags\):/); assert.doesNotMatch(output, /Images \(attach original material separately\):\nUnavailable/);
  assert.match(formatContextStructure({...structure,nodes:[{id:'a',parentId:'b',label:'A'},{id:'b',parentId:'a',label:'B'}]}), /Unresolved/);
});
test('selected path and subtree3 survive beyond page3; technical wrappers do not consume semantic depth', async () => {
  const specs = [
    ['surface','Surface',undefined,true], ['tech','Wrapper','surface',false], ['workspace','Workspace','tech',true],
    ['layout','TwoPanelLayout','workspace',true], ['selected','ToolPanel','layout',true], ['controls','Controls','selected',true],
    ['buttons','Buttons','controls',true], ['deep','HiddenDepth4','buttons',true], ['other','OtherPanel','layout',true],
  ];
  const nodes = specs.map(([id,label,parentId,semantic]) => ({id,label,semantic,provenance:'runtime', ...(parentId ? {parentId} : {}), childCount: specs.filter(spec=>spec[2]===id).length, source:{file:`src/${label}.tsx`,line:7}}));
  const input = {basis:'runtime', capturedAt:snapshot.capturedAt, nodes, truncated:false, gaps:[]};
  const structure = captureStructure(input,'selected');
  assert.equal(structure.selectedId,'selected');
  assert.deepEqual(structure.nodes.map(node=>node.id), ['surface','tech','workspace','layout','selected','controls','buttons']);
  assert.equal(structure.nodes.find(node=>node.id==='workspace').parentId,'tech');
  const text=formatContextStructure(structure);
  assert.match(text, /<ToolPanel selected="true">/); assert.match(text, /<Buttons>\n\s+<!-- \+1 -->/);
  assert.doesNotMatch(text, /id=|<Wrapper|<HiddenDepth4|<OtherPanel/);
  assert.match(structure.gaps.join(' '), /2 observed nodes omitted/);
  assert.doesNotMatch(text, /Gaps:|observed nodes omitted/);
  assert.match(formatContextStructure(structure,{includeIds:true,includeSource:true,technical:true}), /<Wrapper id="tech" source="src\/Wrapper.tsx:7">/);
  assert.deepEqual(captureStructure(input).nodes.map(node=>node.id), ['surface','tech','workspace','layout']);
  const service=createContextService({resources:store(),directory:'contexts'});
  const saved=await service.importCapture({capture:{snapshot,structure}});
  assert.equal(saved.state,'saved'); assert.deepEqual((await service.read(saved.reference.resourceAddress,'structure')).value,structure);
  assert.throws(()=>validateContextCapture({snapshot,structure:{...structure,selectedId:'absent'}}), /selection/);
  assert.throws(()=>validateContextCapture({snapshot,structure:{...structure,nodes:[{id:'a',label:'A',semantic:'yes'}]}}), /metadata/);
});
test('default handoff uses shared compact state and omits raw RPC metadata and gap boilerplate', () => {
  const context = {kind:'component',basis:'runtime',page:snapshot.page,capturedAt:snapshot.capturedAt,component:{id:'uuid-secret',displayName:'ToolPanel'},scope:{sessionId:'session-secret'},
    state:{status:'found',componentId:'uuid-secret',snapshot:{componentId:'uuid-secret',capturedAt:123,hooks:[{index:0,name:'count',kind:'useState',value:1}]},cacheStatus:'miss',adapterErrors:[]},
    gaps:['DOM-derived semantics are partial.','parent image unavailable: parent-unavailable']};
  const text=formatContextCapture({snapshot:context});
  assert.match(text,/count=1/); assert.match(text,/parent image unavailable/);
  assert.doesNotMatch(text,/uuid-secret|session-secret|cacheStatus|DOM-derived semantics|"snapshot"/);
});
test('state summary prioritizes named values and omits only unnamed React effect chains', () => {
  const effect = index => ({index, kind: 'unknown', value: {deps: [], inst: {}, next: {$type: 'circular'}, tag: 8}});
  const context = {gaps: [], state: {hooks: [
    ...Array.from({length: 10}, (_, index) => effect(index)),
    ...Array.from({length: 8}, (_, index) => ({index: index + 10, name: `reference${index}`, kind: 'useRef', value: null})),
    {index: 18, name: 'expanded', kind: 'useState', value: false},
    {index: 19, name: 'count', kind: 'useReducer', value: 0},
  ], relatedGlobalState: [{adapter: 'theme-store', value: 'dark'}]}};
  const original = structuredClone(context), text = formatContextState(context);
  assert.match(text, /expanded=false；count=0/);
  assert.match(text, /外部状态：theme-store="dark"/);
  assert.match(text, /已省略/);
  assert.doesNotMatch(text, /unknown\[|"deps"|"next"|circular/);
  assert.ok(text.length <= 800);
  assert.deepEqual(context, original);
  assert.match(formatContextState({gaps: [], state: {hooks: [effect(0)]}}), /Hooks：1 个未命名 effect 链已省略/);
});
test('state summary retains named effect-shaped domain values and ordinary unknown observations', () => {
  const text = formatContextState({gaps: [], state: {hooks: [
    {index: 0, name: 'domain', kind: 'unknown', value: {deps: [], inst: {}, next: null, tag: 8}},
    {index: 1, kind: 'unknown', value: {amount: 3}},
    {index: 2, kind: 'unknown', value: false},
  ]}});
  assert.match(text, /domain=\{"deps":\[\],"inst":\{\},"next":null,"tag":8\}/);
  assert.match(text, /unknown\[1\]=\{"amount":3\}/);
  assert.match(text, /unknown\[2\]=false/);
});
test('component focus counts semantic layers, retains original wrapper chains and omits unrelated branches', () => {
  const specs = [
    ['page', undefined, true], ['grandparent', 'page', true], ['upper-wrapper', 'grandparent', false],
    ['parent', 'upper-wrapper', true], ['selected-wrapper', 'parent', false], ['selected', 'selected-wrapper', true],
    ['child-wrapper', 'selected', false], ['child', 'child-wrapper', true], ['leaf-wrapper', 'child', false],
    ['grandchild', 'leaf-wrapper', true], ['deep', 'grandchild', true], ['sibling', 'parent', true],
  ];
  const nodes = specs.map(([id,parentId,semantic]) => ({id,label:id,semantic,...(parentId?{parentId}:{}), childCount:specs.filter(spec=>spec[1]===id).length, source:{file:`src/${id}.tsx`,line:1}}));
  const original = {basis:'runtime',capturedAt:snapshot.capturedAt,nodes,gaps:['Original provider inventory was truncated.']};
  const focused = focusContextStructure(original,'selected');
  assert.deepEqual(focused.nodes.map(node=>node.id), ['grandparent','upper-wrapper','parent','selected-wrapper','selected','child-wrapper','child','leaf-wrapper','grandchild']);
  assert.equal(focused.nodes[0].parentId,'page');
  assert.equal(focused.selectedId,'selected');
  assert.equal(focused.gaps[0],original.gaps[0]);
  assert.match(formatContextStructure(focused), /<selected selected="true">/);
  assert.doesNotMatch(formatContextStructure(focused), /<page|<sibling|<deep|wrapper/);
  assert.match(formatContextStructure(focused), /<!-- \+\d+ -->/);
  focused.nodes[0].source.file='changed';
  assert.equal(original.nodes[1].source.file,'src/grandparent.tsx');
  assert.deepEqual(original.nodes.map(node=>node.id), specs.map(spec=>spec[0]));
  const missing = focusContextStructure(original,'absent');
  assert.deepEqual(missing.nodes,[]); assert.equal(missing.selectedId,undefined);
  assert.match(missing.gaps.join(' '),/Selected object is absent/);
});
