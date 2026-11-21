/** Actual installed React, native producer and source Client detail reader; no shared builds or installs. */
import assert from "node:assert/strict";
import {mkdir, mkdtemp, writeFile} from "node:fs/promises";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const repository = fileURLToPath(new URL("../../../../../", import.meta.url));
const require = createRequire(join(repository, ".tools/inspection-development/package.json"));
const reactRequire = createRequire(join(repository, "capabilities/inspection/workspace/package.json"));
const {build} = createRequire(require.resolve("tsup"))("esbuild");
const {chromium} = require("@playwright/test");
const evidenceRoot = join(repository, "capabilities/inspection/client/.local");
await mkdir(evidenceRoot, {recursive:true});
const evidence = await mkdtemp(join(evidenceRoot, "runtime-detail-"));
let fixture = `
import {installReact19ComponentIdentity} from '@dancingai/inspection/react';
import {readComponentDetail} from '${join(repository, "capabilities/inspection/client/src/page/component-detail.ts")}';
import {isComponentExplorationResult} from '@dancingai/inspection-contracts/protocol';
const definitions = ['Subject','Child'].map((displayName,index) => ({useSiteId:'dus_'+String(index+1).padStart(32,'0'),displayName,source:{file:'runtime-detail-fixture.js',line:index===0 ? SUBJECT_SOURCE_LINE : CHILD_SOURCE_LINE,column:0}}));
const producer = installReact19ComponentIdentity({scope:document,definitions:{generation:0,definitions}});
const React = await import('react');
const {createRoot} = await import('react-dom/client');
const {flushSync} = await import('react-dom');
const h = React.createElement;
let calls = 0;
const callback = () => {calls++;};
const cycle = {label:'cycle'}; cycle.self = cycle;
function Subject(props) {
  const [count] = React.useState(7);
  return h('section',{role:'region','aria-label':props.title,'aria-describedby':'description'},
    h('h2',null,'Owned heading'), h('span',null,'Count '+count),
    h(Child, {'data-dancingai-use-site-id':definitions[1].useSiteId}),
    h('input',{defaultValue:'private input'}),h('textarea',{defaultValue:'private textarea'}),
    h('div',{contentEditable:true,suppressContentEditableWarning:true},'private editor'),props.children);
}
function Child() {return h('p',null,'Child-only content');}
const root = createRoot(document.getElementById('root'));
flushSync(() => root.render(h(Subject,{'data-dancingai-use-site-id':definitions[0].useSiteId,title:'Selected subject',callback,cycle,secret:'hidden',children:h('strong',null,'Owned static child')})));
const capture = producer.refresh({generation:1,definitionGeneration:0});
if(capture.status!=='ok') throw new Error('Native capture '+JSON.stringify(capture));
const component = capture.value.records.find(record => record.displayName==='Subject');
const lease = producer.acquireProviderPorts();
const detail = readComponentDetail(component.id,lease.association,document,()=>{});
const hooks = lease.hookState.collect(component.id,{component,signal:new AbortController().signal});
const withoutDocument = readComponentDetail(component.id,lease.association,undefined,()=>{});
const propsFailure = readComponentDetail(component.id,{...lease.association,readComponentProps(){throw new Error('Injected props failure');}},document,()=>{});
const unknown = readComponentDetail('component_missing',lease.association,document,()=>{});
const valid = isComponentExplorationResult(detail,{kind:'detail',componentId:component.id});
window.runtimeDetail = {version:React.version,component,detail,hooks,withoutDocument,propsFailure,unknown,valid,calls};
window.disposeDetail = () => {flushSync(()=>root.unmount());producer.dispose();return lease.association.readComponentProps(component.id);};
`;
fixture = fixture.replace('SUBJECT_SOURCE_LINE', String(fixture.split('\n').findIndex(line => line.startsWith('flushSync(() => root.render')) + 1))
  .replace('CHILD_SOURCE_LINE', String(fixture.split('\n').findIndex(line => line.includes('h(Child,')) + 1));
await writeFile(join(evidence, "runtime-detail-fixture.js"), fixture);
const alias = Object.fromEntries(["shared", "protocol", "runtime-core", "runtime-react"].map(name => [`@dancingai/${name}`,join(repository,`capabilities/inspection/${name}/src/index.ts`)]));
alias["react"] = dirname(reactRequire.resolve("react"));
alias["react-dom"] = dirname(reactRequire.resolve("react-dom"));
alias["@icomment/sources/browser/context"] = join(repository, "capabilities/capture/browser/src/context/index.ts");
alias["@dancingai/inspection-contracts/context"] = join(repository, "capabilities/inspection/context/src/index.ts");
const output = await build({stdin:{contents:fixture,resolveDir:repository,sourcefile:"runtime-detail-fixture.js"},write:false,bundle:true,format:"esm",platform:"browser",target:"es2022",alias,define:{"process.env.NODE_ENV":'"development"'},logLevel:"error"});
const server = createServer((request,response) => {
  if(request.url === "/fixture.js") {response.setHeader("content-type","text/javascript");response.end(output.outputFiles[0].text);}
  else response.end('<!doctype html><title>Runtime detail fixture</title><p id="description">Original component description</p><div id="root"></div><script type="module" src="/fixture.js"></script>');
});
let browser;
const errors = [];
try {
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  browser = await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
  const page = await browser.newPage();
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.runtimeDetail);
  const result = await page.evaluate(()=>window.runtimeDetail);
  await writeFile(join(evidence,"result.json"),JSON.stringify({...result,errors},null,2));
  assert.deepEqual(errors,[]);
  assert.equal(result.valid,true);
  assert.equal(result.detail.componentId,result.component.id);
  assert.equal(result.detail.props.status,"found");
  assert.equal(result.detail.props.value.title,"Selected subject");
  assert.equal(result.detail.props.value.cycle.self.$type,"circular");
  assert.equal(result.detail.props.value.secret.$type,"redacted");
  assert.equal(result.calls,0);
  assert.equal(result.hooks.status,"unsupported");
  assert.equal(result.hooks.reason,"hook-source-map-not-configured");
  assert.equal(result.detail.dom.status,"found");
  assert.equal(result.detail.dom.value.roots[0].role,"region");
  assert.equal(result.detail.dom.value.roots[0].name,"Selected subject");
  assert.equal(result.detail.dom.value.roots[0].description,"Original component description");
  assert.match(result.detail.dom.value.roots[0].text,/Owned heading.*Count 7.*Owned static child/);
  assert.doesNotMatch(result.detail.dom.value.roots[0].text,/Child-only|private/);
  assert.equal(result.withoutDocument.props.status,"found");
  assert.equal(result.withoutDocument.dom.status,"unavailable");
  assert.equal(result.propsFailure.props.status,"unavailable");
  assert.equal(result.propsFailure.dom.status,"found");
  assert.equal(result.unknown.props.status,"unavailable");
  assert.equal(result.unknown.dom.status,"unavailable");
  await page.screenshot({path:join(evidence,"fixture.png")});
  const disposed = await page.evaluate(()=>window.disposeDetail());
  assert.equal(disposed.status,"disposed");
  await writeFile(join(evidence,"acceptance.json"),JSON.stringify({status:"passed",version:result.version,componentId:result.component.id,errors},null,2));
  console.log(JSON.stringify({evidence,version:result.version,componentId:result.component.id,status:"passed",errors}));
} catch(error) {
  await writeFile(join(evidence,"failure.json"),JSON.stringify({error:String(error),errors},null,2));
  console.error(JSON.stringify({evidence,error:String(error),errors}));
  throw error;
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
