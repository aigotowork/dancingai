/** Guard the maintained shared foundation and migrated consumers against presentation drift. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read = path => readFile(new URL('../'+path,import.meta.url),'utf8');
const tokens=await read('packages/ui/src/styles/tokens.css');
const components=await read('packages/ui/src/styles/components.css');
const product=await read('workbench/src/product/presentation/styles.css');
const geometry=await read('workbench/src/product/presentation/geometry.css');
const page=await read('packages/page/src/v2/styles.ts');
const metrics=await read('packages/page/src/v2/layouts/metrics.ts');
const compatibility=await read('packages/page/src/feedback-ui/design-system/tokens.css');
const definitions=new Set([...tokens.matchAll(/(--hui-[\w-]+)\s*:/g)].map(match=>match[1]));
for(const [name,source] of [['shared controls',components],['Workbench',product],['Page base',page],['Feedback compatibility',compatibility]]){
  assert(!/var\([^)]*\)[\w-]+\s*:/.test(source),`${name}: CSS property names cannot contain token substitutions`);
  assert(!/var\(--(?:wb|hui)-\d+\)/.test(source),`${name}: numeric variable names are not a semantic API`);
  for(const match of source.matchAll(/var\((--hui-[\w-]+)([,)]?)/g)){
    // Runtime measurements are authored only by the canonical anchored-position/tree bindings.
    if(match[1].startsWith('--hui-anchor-')||match[1]==='--hui-tree-level')continue;
    assert(definitions.has(match[1]),`${name}: undefined shared role ${match[1]}`);
  }
  // Media/container query breakpoints are CSS syntax and cannot consume custom properties.
  const rules=source.replace(/@(?:media|container)[^{]+\{/g,'{').replace(/--[\w-]+\s*:[^;]+;/g,'');
  assert(!/(?:font-size|padding(?:-[\w-]+)?|gap|border-radius)\s*:[^;{}]*\b\d+(?:px|rem)\b/.test(rules),`${name}: use semantic presentation roles`);
}
for(const [name,source] of [['UI tokens',tokens],['Workbench geometry',geometry],['Page metrics',metrics]]){
  for(const [,key,value] of source.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g))assert(!new RegExp('var\\('+key+'[,)]').test(value),`${name}: self-reference ${key}`);
}
const ui=await read('workbench/src/product/presentation/ui.tsx');
assert(!/<(?:section|header|input|dl|dt|dd)\b/.test(ui),'Workbench foundation must compose public UI controls');
const feedback=await read('workbench/src/product/presentation/feedback.tsx');
assert(!/from ['"]radix-ui|matchMedia/.test(feedback),'Feedback uses public Preview and responsive disclosure');
for(const file of ['button','badge','alert','empty','textarea','skeleton','spinner','separator','field']){
 const source=await read(`packages/page/src/feedback-ui/design-system/ui/${file}.tsx`);
 assert(!/class-variance-authority|text-\[|px-\d|py-\d|text-sm|rounded-lg/.test(source),`${file}: compatibility adapter must use shared presentation`);
}
console.log('Design system: semantic roles, references, compound token cycles and consumer boundaries passed.');
