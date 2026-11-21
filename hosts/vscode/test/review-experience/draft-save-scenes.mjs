/** Reproduce ordinary Save on an expanded comment using Code's real simple file dialog. */
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {run, bridge, connect, delay} from './driver.mjs';
const c = await connect(), source = join(run.workspace, 'docs/report.md'), exported = join(run.workspace, 'saved-comment.md');
const body = '保留这份长评论。\n\n另存和取消都不能丢失正文。';
async function until(check, label) {for (let i = 0; i < 100; i++) {const value = await check(); if (value) return value; await delay(100);} throw new Error('Timed out: ' + label);}
const dialogVisible = () => c.evaluate("[...document.querySelectorAll('.quick-input-widget input')].some(e => e.getBoundingClientRect().width > 0)");
try {
  const original = await readFile(source, 'utf8');
  await bridge('source', {path: source, exact: 'Original disk text.'});
  await bridge('command', {id: 'icomment.inline.create'});
  await c.click('[aria-label="展开编辑"]');
  const draft = await until(async () => {const facts = await bridge('facts'); return facts.active?.startsWith('untitled:') && facts.active;}, 'unassociated draft');
  assert.match(draft, /^untitled:Untitled-\d+$/);
  await c.click('.editor-group-container.active .editor-instance .monaco-editor');
  await c.call('Input.insertText', {text: body});
  await until(async () => (await bridge('document', {uri: draft})).text === body, 'draft typing reached document');
  await bridge('startCommand', {id: 'workbench.action.files.save'});
  await until(dialogVisible, 'Save asks for a destination');
  await c.screenshot('draft-save-choose-location');
  await c.key('Escape');
  await until(async () => (await bridge('facts')).pending.every(value => value.settled), 'cancelled Save settled');
  assert.equal((await bridge('document', {uri: draft})).text, body);
  assert.equal(await readFile(source, 'utf8'), original);
  await bridge('startCommand', {id: 'workbench.action.files.save'});
  await until(dialogVisible, 'second Save dialog');
  await c.click('.quick-input-widget input');
  await c.key('a', 'KeyA', 4);
  await c.call('Input.insertText', {text: exported});
  await c.click('.quick-input-widget .monaco-button', 'OK');
  await until(async () => {try {return await readFile(exported, 'utf8') === body;} catch {return false;}}, 'draft exported to selected path');
  await c.screenshot('draft-saved-copy');
  assert.equal(await readFile(source, 'utf8'), original);
  await bridge('source', {path: source});
  await bridge('threadCommand', {id: 'icomment.inline.expand', index: 0});
  const reopened = await until(async () => {const f = await bridge('facts'); return f.active?.startsWith('untitled:') && f.active;}, 'reopened retained draft');
  assert.equal((await bridge('document', {uri: reopened})).text, body);
  await c.click('.codelens-decoration a', '写入原文');
  await until(async () => (await bridge('document', {path: source})).text.includes(body), 'retained draft submitted');
  assert.equal(await readFile(source, 'utf8'), original);
  await bridge('source', {path: source}); await bridge('command', {id: 'workbench.action.files.save'});
  assert.ok((await readFile(source, 'utf8')).includes(body));
  const facts = await bridge('facts'); assert.deepEqual(facts.messages, []); assert.equal(facts.children.length, 0);
  await c.screenshot('draft-retained-and-submitted');
  await writeFile(join(run.evidence, 'draft-save-result.json'), JSON.stringify({draft, reopened, body, exported, facts,
    cancelPreservedBody: true, exportPreservedSource: true, reopenedPreservedBody: true, submittedAndSaved: true,
    limits: 'Real Code simple Save dialog selected only in this disposable profile. Source/selection and Save commands use explicit bridge seams; dialog typing, cancellation and confirmation use renderer input. Native OS dialog is not claimed.'}, null, 2));
  console.log(JSON.stringify({draftSave: 'passed'}));
} catch (error) {await c.screenshot('draft-save-failure'); await writeFile(join(run.evidence, 'draft-save-failure.json'), JSON.stringify({error: error.stack, facts: await bridge('facts')}, null, 2)); throw error;}
finally {c.close();}
