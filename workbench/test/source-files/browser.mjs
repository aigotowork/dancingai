/** Read and save one observed Source snapshot through the packaged service Workbench. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {chromium, expect} from '@playwright/test';
import {mkdtemp, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {openProjectSourceClient} from '@dancingai/api/local-source';

const state = JSON.parse(await readFile(process.env.SOURCE_PREVIEW_STATE ?? '/tmp/source-preview-state.json','utf8'));
const out = await mkdtemp(join(tmpdir(),'workbench-source-browser-'));
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome',args:['--no-sandbox']});
const page = await browser.newPage({viewport:{width:1440,height:1000}});
const errors = [];
page.on('pageerror',error=>errors.push(error.message));
const spaceId = 'source-preview';
const path = 'src/Example.tsx';
try {
  const {session,client:source} = await openProjectSourceClient({endpoint:state.endpoint});
  const observed = await source.read({sourceId:'project',path});
  assert.equal(observed.state,'available');
  const originalBytes = await readFile(join(state.source,path));
  await page.goto(state.url);
  await page.getByRole('button',{name:'src/',exact:true}).click();
  await page.getByRole('button',{name:'Example.tsx',exact:true}).click();
  await expect(page.getByLabel('文件内容',{exact:true})).toHaveText(observed.content.trim());
  await expect(page.getByText('只读 · 当前磁盘版本')).toBeVisible();
  await page.screenshot({path:join(out,'source-wide.png')});
  await page.getByRole('button',{name:'反馈此文件',exact:true}).click();
  await page.getByRole('textbox',{name:'评论正文'}).fill('核对组件的原始源码快照。');
  await expect(page.getByText('source-snapshot.json',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'提交全部会话',exact:true}).click();
  const saved = page.getByRole('link',{name:'打开已保存评论',exact:true});
  await expect(saved).toBeVisible();
  const feedbackId = new URLSearchParams((await saved.getAttribute('href')).split('?')[1]).get('feedback');
  assert.ok(feedbackId);
  const feedback = await openFeedbackClient({endpoint:state.endpoint,serverId:spaceId});
  const selected = await feedback.readFeedbackSubject({spaceId,feedbackId});
  const resourceId = selected.attachments.items.find(item=>item.name==='source-snapshot.json')?.resourceId;
  assert.ok(resourceId);
  const material = await feedback.readAttachment({spaceId,feedbackId,resourceId});
  const snapshot = JSON.parse(Buffer.from(material.bytesBase64,'base64').toString('utf8'));
  const copied = snapshot.files[0];
  assert.deepEqual({instanceId:copied.instanceId,sourceId:copied.sourceId,path:copied.path,version:copied.version,digest:copied.digest,content:copied.content},
    {instanceId:session.instanceId,sourceId:'project',path,version:observed.version,digest:observed.digest,content:observed.content});
  assert.equal('sha256:' + createHash('sha256').update(copied.content).digest('hex'),observed.digest);
  assert.deepEqual(await readFile(join(state.source,path)),originalBytes);
  await saved.click();
  await expect(page.locator('[data-ui-block="feedback-subject"] h2')).toBeVisible();
  assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('feedback'),feedbackId);

  await page.setViewportSize({width:390,height:844});
  await page.goto(state.url.replace(/#.*/, '#/files?'+new URLSearchParams({space:spaceId,sourceDirectory:'src'})));
  await page.getByRole('button',{name:'Example.tsx',exact:true}).click();
  await expect(page.getByLabel('文件内容',{exact:true})).toBeVisible();
  await page.screenshot({path:join(out,'source-narrow.png')});
  await page.getByRole('button',{name:'返回文件目录'}).click();
  await expect(page.getByRole('button',{name:'Example.tsx',exact:true})).toBeFocused();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await page.route('**/api/workbench/source-files/**',route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));
  await page.reload();
  await expect(page.getByRole('button',{name:'重新发现',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'反馈此文件'})).toHaveCount(0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({out,feedbackId,resourceId,version:copied.version,digest:copied.digest}));
} finally {await browser.close();}
