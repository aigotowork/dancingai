/** @aiPurpose Test original source injection, alias binding and untouched production defaults. */
import {expect, it} from 'vitest';
import MagicString from 'magic-string';
import {objectSources} from '../src/object-sources.js';
import {transformObjectSources} from '../src/object-source-transform.js';
it('injects original locations for imported aliases and preserves render metadata', () => {
 const source=`import {defineObjectSource as mark} from '@dancingai/inspection/objects';\nconst mesh = mark(new Mesh());\nmark(mesh, {kind:'render'});\nfunction other(mark: Function) { mark({}); }`;
 const result=transformObjectSources(source,'/app/src/scene.ts','/app')!;
 expect(result.code).toContain('"file":"src/scene.ts","line":2,"column":13');
 expect(result.code).toContain('...(PLACEHOLDER)'.replace('PLACEHOLDER',"{kind:'render'}"));
 expect(result.code).toContain('function other(mark: Function) { mark({}); }');
 expect(JSON.parse(result.map.toString()).sourcesContent).toEqual([source]);
 expect(transformObjectSources(source,'/elsewhere/scene.ts','/app')).toBeNull();
});
it('is opt-in for inspectable builds and does not instrument arbitrary matching names', () => {
 expect(transformObjectSources('function defineObjectSource(x) {return x;} defineObjectSource({});','/app/a.js','/app')).toBeNull();
 const plugin=objectSources(); expect(plugin.name).toBe('dancingai:object-sources');
 (plugin.configResolved as Function)({root:'/app',command:'build'});
 expect((plugin.transform as {handler:Function}).handler('defineObjectSource({})','/app/a.ts')).toBeNull();
});

it('optionally records named React definitions before minification without injecting UI', () => {
 const source=`export function Card(){return <div/>;}
import React, {memo as remember} from 'react';
import * as R from 'react';
export const MemoCard = remember(() => <Card/>);
export const Forwarded = R.forwardRef(() => <Card/>);
export const Deferred = React.lazy(() => import('./next'));
const Context = React.createContext(null);
const Amount = Math.round(1.2);
declare class Ambient {}
const lower = () => 1;`;
 const result=transformObjectSources(source,'/app/src/Card.tsx','/app',true)!;
 expect(result.code).toContain("from 'virtual:dancingai-object-source-runtime'");
 expect(result.code).toContain('"file":"src/Card.tsx","line":1,"column":7,"kind":"definition","name":"Card"');
 expect(result.code).toContain('__dancingaiSourceDefinition(MemoCard,');
 expect(result.code).toContain('__dancingaiSourceDefinition(Forwarded,');
 expect(result.code).toContain('__dancingaiSourceDefinition(Deferred,');
 expect(result.code).not.toMatch(/__dancingaiSourceDefinition\((Context|Amount|Ambient|lower),/);
});

it('keeps original JSX line and column after a preceding Vite transform', () => {
 const id='/app/src/Card.tsx', source='export function Card() {\n  return <button>Feedback</button>;\n}';
 const previous=new MagicString(source).prepend('const runtime = true;\n').appendLeft(source.indexOf('  return'), '    ');
 const plugin=objectSources({htmlElements:true, reactComponents:true, includeInBuild:true, sourceRoot:'..'});
 (plugin.configResolved as Function)({root:'/app',command:'build'});
 const {handler}=plugin.transform as {handler:Function};
 const result=handler.call({getCombinedSourcemap:()=>previous.generateMap({source:id,hires:true})}, previous.toString(), id);
 expect(result.code).toContain(JSON.stringify(JSON.stringify({file:'app/src/Card.tsx',line:2,column:9})));
 expect(result.code).toContain('"file":"app/src/Card.tsx","line":1,"column":7,"kind":"definition","name":"Card"');
 expect(handler(source,'/sibling/Card.tsx')).toBeNull();
});

it('can isolate component instrumentation from downstream virtual or rewritten route modules', () => {
 const plugin=objectSources({reactComponents:true,htmlElements:true,include:file=>file.startsWith('src/components/')});
 (plugin.configResolved as Function)({root:'/app',command:'serve'});
 const {handler}=plugin.transform as {handler:Function};
 const source='export function View(){return <main/>;}';
 expect(handler(source,'/app/src/routes/index.tsx')).toBeNull();
 expect(handler(source,'/app/src/components/View.tsx?split')).toBeNull();
 const code=handler.call({getCombinedSourcemap:()=>new MagicString(source).generateMap({source:'/app/src/components/View.tsx',hires:true})},
   source,'/app/src/components/View.tsx').code;
 expect(code).toContain('__dancingaiSourceDefinition(View,');
 expect(code).toContain('data-dancingai-source');
});

it('instruments TanStack split modules after the route transform and traces their authored positions', () => {
 const file='/app/src/routes/account.tsx';
 const transformed='function Account() { return <main/>; }';
 const previous=new MagicString('\n\n' + transformed).remove(0,2);
 const plugin=objectSources({reactComponents:true,htmlElements:true});
 (plugin.configResolved as Function)({root:'/app',command:'serve'});
 const {handler}=plugin.transform as {handler:Function; order?: string};
 const code=handler.call({getCombinedSourcemap:()=>previous.generateMap({source:file,hires:true})},
   transformed,file+'?tsr-split=component').code;
 expect(code).toContain('"file":"src/routes/account.tsx","line":3,"column":0,"kind":"definition","name":"Account"');
 expect(code).toContain('data-dancingai-source');
});

it('marks authored shared UI definitions only when explicitly included', () => {
 const id = '/repo/packages/ui/src/Heading.tsx';
 const source = 'export function Heading() {return <h1>Feedback</h1>;}';
 const plugin = objectSources({sourceRoot:'..', reactComponents:true, htmlElements:true, includeInBuild:true,
  reactDefinitionRoots:['packages/ui/src']});
 (plugin.configResolved as Function)({root:'/repo/workbench', command:'build'});
 const {handler} = plugin.transform as {handler:Function};
 const context = {getCombinedSourcemap:()=>new MagicString(source).generateMap({source:id,hires:true})};
 const result = handler.call(context, source, id);
 expect(result.code).toContain('"file":"packages/ui/src/Heading.tsx","line":1,"column":7,"kind":"definition","name":"Heading"');
 expect(result.code).not.toContain('data-dancingai-source');
 for (const excluded of ['/repo/packages/ui/src-neighbor/Heading.tsx', '/repo/packages/other/src/Heading.tsx',
   '/repo/packages/ui/src/node_modules/dependency/Heading.tsx'])
  expect(handler(source, excluded)).toBeNull();
});
