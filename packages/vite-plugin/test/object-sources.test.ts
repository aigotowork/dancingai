/** @aiPurpose Test original source injection, alias binding and untouched production defaults. */
import {expect, it} from 'vitest';
import MagicString from 'magic-string';
import {transformObjectSources, objectSources} from '../src/object-sources.js';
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
 const source=`export function Card(){return <div/>;}\nexport const MemoCard = memo(()=> <Card/>);\nconst lower = () => 1;`;
 const result=transformObjectSources(source,'/app/src/Card.tsx','/app',true)!;
 expect(result.code).toContain("from 'virtual:dancingai-object-source-runtime'");
 expect(result.code).toContain('"file":"src/Card.tsx","line":1,"column":7,"kind":"definition","name":"Card"');
 expect(result.code).toContain('__dancingaiSourceDefinition(MemoCard,');
 expect(result.code).not.toContain('__dancingaiSourceDefinition(lower,');
});

it('keeps original JSX line and column after a preceding Vite transform', () => {
 const id='/app/src/Card.tsx', source='export function Card() {\n  return <button>Feedback</button>;\n}';
 const previous=new MagicString(source).prepend('const runtime = true;\n').appendLeft(source.indexOf('  return'), '    ');
 const plugin=objectSources({htmlElements:true, includeInBuild:true});
 (plugin.configResolved as Function)({root:'/app',command:'build'});
 const {handler}=plugin.transform as {handler:Function};
 const result=handler.call({getCombinedSourcemap:()=>previous.generateMap({source:id,hires:true})}, previous.toString(), id);
 expect(result.code).toContain(JSON.stringify(JSON.stringify({file:'src/Card.tsx',line:2,column:9})));
});
