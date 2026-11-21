/** Native preferences borrow shared placement semantics and do not rewrite project rules. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {reviewPreferences} from '../../dist/file-feedback/settings/preferences.js';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';
import {currentRecordLocation} from '@dancingai/feedback/model';
test('explicit native overrides affect the next real child request, while omitted defaults preserve project YAML',async()=>{
 const root=await mkdtemp('/tmp/review-preferences-');let child;
 const values={};const api={Uri:{file:path=>path},workspace:{getConfiguration:()=>({inspect:key=>values[key]??{defaultValue:key==='format'?'markdown':undefined}})}};
 const config='schema: icomment-workspace\nplacement:\n  base: scope-directory\n  directory: notes\n  filename_prefix: project-\n  format: yaml\n';
 try{
  await mkdir(join(root,'docs'));await writeFile(join(root,'docs/source.md'),'source');await writeFile(join(root,'.icomment.yaml'),config);
  assert.deepEqual(reviewPreferences(api,root),{});
  child=await FileFeedbackSession.open(process.execPath,root,()=>reviewPreferences(api,root));
  const create=()=>child.call('create',{directory:'docs',draft:{metadata:{schema:'feedback-annotation',status:'open',target:{kind:'file',ref:'docs/source.md'}},content:'Native preference record'}});
  const project=await create();assert.equal(project.ok,true,JSON.stringify(project));assert.equal(project.value.address,'notes/project-comments.yaml#comments/c100');
  values.saveLocation={globalValue:'central',workspaceValue:'nearby'};
  values.format={globalValue:'yaml',workspaceFolderValue:'markdown'};
  const markdown=await create();assert.equal(markdown.ok,true,JSON.stringify(markdown));assert.match(markdown.value.address,/^docs\/\.icomments\/[^/]+\.md$/);
  values.saveLocation={globalValue:'hidden'};values.filenamePrefix={globalValue:''};values.format={globalValue:'yaml'};
  const write=await create();assert.equal(write.ok,true,JSON.stringify(write));assert.equal(write.value.address,'docs/.icomment-comments.yaml#comments/c100');
  assert.match(await readFile(join(root,currentRecordLocation(write.value.address).file),'utf8'),/Native preference record/);
  assert.equal(await readFile(join(root,'.icomment.yaml'),'utf8'),config);
 }finally{await child?.close();await rm(root,{recursive:true,force:true})}
});
