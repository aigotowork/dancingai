/** Same static Workbench + real portable File provider. No domain response mocks. */
import assert from 'node:assert/strict';
import {uploadFixture} from './upload-fixture.mjs';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {chromium, expect as baseExpect} from '@playwright/test';
const expect = baseExpect.configure({timeout:20000});
import {createFeedback} from '@dancingai/feedback/node';
import {createContextBinding} from '@dancingai/api/context/node';
import {createContextClient} from '@dancingai/api/context';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {readWorkbenchAssets} from '@dancingai/api';
import {requireArtifact} from '../../../../.tools/common-development/artifacts/input.mjs';

const candidate = requireArtifact('WORKBENCH_CANDIDATE', ['index.html']);
const evidence = process.env.WORKBENCH_SERVICE_EVIDENCE;
if (!evidence || !evidence.startsWith('/')) throw Error('WORKBENCH_SERVICE_EVIDENCE must be an absolute fresh evidence directory');
await mkdir(evidence, {recursive:true});
const root = await mkdtemp(join(tmpdir(), 'unified-workbench-'));
const errors = [], checks = []; let owner, host, browser, page, contexts;
async function capture(name, state) {
  await page.screenshot({path:join(evidence, name + '.png')});
  await writeFile(join(evidence, name + '.json'), JSON.stringify({state, aria:await page.locator('body').ariaSnapshot(), geometry:await page.evaluate(() => ({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,active:document.activeElement?.getAttribute('aria-label'),url:location.href,regions:[...document.querySelectorAll('main,section[aria-label]')].map(node => ({label:node.getAttribute('aria-label'),box:node.getBoundingClientRect().toJSON()}))}))}, null, 2));
}
try {
  await mkdir(join(root, 'contexts'));
  owner = await createFeedback({storage:{kind:'files'},cwd:root,workspaceRoot:root,configFile:false});
  const contextBinding = createContextBinding({resources:owner,directory:'contexts'}, () => host?.origin());
  const feedbackService = createFeedbackServiceBinding({server:{id:'workbench-test-server',name:'统一验收服务'},actor:async request => request.headers.authorization === 'Bearer task-only-token' ? {id:'task-actor'} : undefined,spaces:[{id:'product',name:'产品原范围',feedback:owner,directory:'.'}]});
  host = await createLocalFeedbackApplication({roots:[],feedbackService,contextBinding,assets:await readWorkbenchAssets(candidate)}); const origin = await host.start();
  const retained = (await createContextClient({origin,headers:{origin}}).importCapture({capture:{snapshot:{kind:'component',basis:'runtime',page:{url:'https://subject.example/settings',title:'设置'},capturedAt:'2026-11-04T04:00:00.000Z',component:{id:'save',displayName:'保存按钮'},scope:{sessionId:'original-runtime'},state:{saving:false},gaps:['source-not-retained']}}})).result;
  assert.equal(retained.state,'saved',JSON.stringify(retained));
  const client = await openFeedbackClient({origin,serverId:'workbench-test-server',headers:{authorization:'Bearer task-only-token'}});
  const file=await uploadFixture(client,{spaceId:'product',requestId:'seed-attachment',name:'proof.txt',mediaType:'text/plain',bytes:Buffer.from('original evidence')});
  const created = [];
  for (let index=1;index<=28;index++) {
    const saved = await client.createFeedback({spaceId:'product',requestId:'seed-'+index,title:`反馈 ${String(index).padStart(2,'0')}：保存后应显示结果`,body:`原问题 ${index}：中文与很长的路径应在窄屏内可读。`,target:{kind:'url',ref:'https://subject.example/settings'},contextRefs:[{markerId:1,reference:retained.reference}],attachmentRefs:index===1?[file]:[]});
    assert.equal(saved.state,'saved', JSON.stringify(saved)); created.push(saved.feedbackId);
  }
  browser = await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
  page = await browser.newPage({viewport:{width:1440,height:1000}}); page.setDefaultTimeout(15000); page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin); await expect(page.getByRole('heading',{name:'反馈',exact:true})).toHaveCount(0);
  await page.getByLabel('Feedback 访问令牌').fill('task-only-token'); await page.getByRole('button',{name:'连接',exact:true}).click();
  await expect(page.locator('.service-feedback-rows > li')).toHaveCount(25); await capture('collection-wide',{server:'workbench-test-server',actor:'task-actor',space:'product',loaded:28,visible:25});
  await page.getByRole('button',{name:'下一页',exact:true}).click(); await expect(page.locator('.service-feedback-rows > li')).toHaveCount(3);
  const row = page.locator('.service-feedback-rows a').first(), href = await row.getAttribute('href'); await row.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'阅读与处理'})).toBeFocused();
  const feedbackId = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('feedback');
  await page.getByLabel('回复原意见').fill('保留原范围的回复草稿');
  await page.getByRole('link',{name:'← 返回反馈列表'}).click(); await expect(page.locator(`.service-feedback-rows a[href="${href}"]`)).toBeFocused(); await expect(page.getByRole('navigation',{name:'已载入反馈分页'})).toContainText('2 / 2');
  await page.keyboard.press('Enter'); await expect(page.getByLabel('回复原意见')).toHaveValue('保留原范围的回复草稿');
  await page.getByRole('button',{name:'保存回复',exact:true}).click(); await expect(page.getByRole('region',{name:'原操作结果'})).toContainText('回复已保存'); await expect(page.getByRole('region',{name:'当前回复',exact:true})).toContainText('保留原范围的回复草稿');
  const reread = await client.readFeedback({spaceId:'product',feedbackId}); assert(!('error' in reread.discussion.responses)); assert(reread.discussion.responses.items.some(item => item.read.state==='valid' && item.read.record.content.includes('保留原范围的回复草稿')));
  await page.getByLabel('反馈处理状态').selectOption('addressed'); await page.getByRole('button',{name:'保存状态',exact:true}).click(); await expect(page.getByRole('region',{name:'原操作结果'})).toContainText('状态已保存');
  assert.equal((await client.readFeedback({spaceId:'product',feedbackId})).record.record.metadata.status,'addressed');
  checks.push('Real discovery/admission, 28-record local paging, exact return focus/draft, real reply and independent status reread');
  await page.setViewportSize({width:390,height:844}); await capture('detail-narrow',{feedbackId,reply:'saved',status:'addressed'}); assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('link',{name:'← 返回反馈列表'}).click(); await expect(page.getByRole('navigation',{name:'已载入反馈分页'})).toContainText('2 / 2'); await capture('collection-narrow',{page:2});
  await page.getByLabel('搜索已载入摘要').fill('反馈 01'); await expect(page.locator('.service-feedback-rows > li')).toHaveCount(1); await page.locator('.service-feedback-rows a').click();
  await page.getByRole('button',{name:'读取材料',exact:true}).click(); await expect(page.getByRole('link',{name:'下载原材料'})).toBeVisible();
  checks.push('390px collection/detail within viewport; original text attachment bytes can be explicitly read');
  const exact = new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('feedback');
  await page.getByLabel('回复原意见').fill('结果未知时不可重发'); let writes=0;
  await page.route('**/api/v1/feedback-service/reply', async route => {writes++; await route.fetch(); await route.abort();});
  await page.getByRole('button',{name:'保存回复',exact:true}).click(); await expect(page.getByRole('region',{name:'原操作结果'})).toContainText('回复结果未知'); await expect(page.getByRole('button',{name:'保存回复',exact:true})).toBeDisabled();
  await page.getByRole('link',{name:'← 返回反馈列表'}).click(); await page.locator('.service-feedback-rows a').click(); await expect(page.getByLabel('回复原意见')).toHaveValue('结果未知时不可重发');
  await page.getByRole('button',{name:'核对原请求回执'}).click(); await expect(page.getByRole('region',{name:'原操作结果'})).toContainText('回复已保存'); assert.equal(writes,1);
  const independent = await client.readFeedback({spaceId:'product',feedbackId:exact}); assert.equal(independent.discussion.responses.items.filter(item=>item.read.state==='valid' && item.read.record.content.includes('结果未知时不可重发')).length,1);
  await page.unroute('**/api/v1/feedback-service/reply'); checks.push('Lost reply after actual saved effect: original lookup only, no second write, retained literal input');
  await page.locator('.service-handling-disclosure > summary').click();
  const handling=page.getByRole('region',{name:'处理声明与人的核对',exact:true});
  await handling.getByRole('button',{name:'读取核对依据',exact:true}).click();await expect(handling.getByRole('region',{name:'本次核对依据'})).toContainText('原问题 1');
  await handling.getByLabel('处理或核对说明').fill('处理声明：补充了保存后的明确结果');
  let handlingWrites=0;await page.route('**/api/v1/feedback-service/report-handling',async route=>{handlingWrites++;await route.fetch();await route.abort();});
  await handling.getByRole('button',{name:'报告已处理',exact:true}).click();await expect(handling).toContainText('原处理结果未知');await handling.getByRole('button',{name:'核对原处理回执',exact:true}).click();await expect(handling).toContainText('处理记录与状态均已保存');assert.equal(handlingWrites,1);await page.unroute('**/api/v1/feedback-service/report-handling');
  await handling.getByRole('button',{name:'开始新的处理操作',exact:true}).click();await handling.getByLabel('处理说明依据').selectOption({label:'处理声明：补充了保存后的明确结果'});await handling.getByRole('button',{name:'读取核对依据',exact:true}).click();await expect(handling.getByRole('region',{name:'本次核对依据'})).toContainText('所选处理说明');
  await handling.getByLabel('处理或核对说明').fill('人工核对：要求与材料均已对照');await expect(handling.getByRole('button',{name:'确认解决',exact:true})).toBeDisabled();await handling.getByRole('checkbox').check();await handling.getByRole('button',{name:'确认解决',exact:true}).click();await expect(handling).toContainText('处理记录与状态均已保存');assert.equal((await client.readFeedback({spaceId:'product',feedbackId:exact})).record.record.metadata.status,'resolved');
  await handling.getByRole('button',{name:'开始新的处理操作',exact:true}).click();await handling.getByRole('button',{name:'读取核对依据',exact:true}).click();await expect(handling.getByRole('region',{name:'本次核对依据'})).toBeVisible();await handling.getByLabel('处理或核对说明').fill('人工核对：继续处理遗漏要求');await handling.getByRole('checkbox').check();await handling.getByRole('button',{name:'继续处理',exact:true}).click();await expect(handling).toContainText('处理记录与状态均已保存');assert.equal((await client.readFeedback({spaceId:'product',feedbackId:exact})).record.record.metadata.status,'open');await capture('human-handling-narrow',{reportUnknownLookup:true,confirm:'resolved',reopen:'open'});
  checks.push('Canonical processing report + separate human confirm/reopen, reviewed original basis, independent native record/status steps; lost handling receipt recovered without resend');
  await page.getByRole('navigation',{name:'主要工作'}).getByRole('link',{name:'材料',exact:true}).click(); await expect(page.getByRole('heading',{name:'保存的 Context'})).toBeVisible(); await page.locator('.service-feedback-rows a').click();
  await expect(page.getByLabel('原材料内容')).toBeVisible(); await page.getByLabel('原材料内容').selectOption('state'); await expect(page.locator('.service-resource-detail')).toContainText('saving'); await page.getByLabel('原材料内容').selectOption('source'); await expect(page.locator('.service-resource-detail')).toContainText('unavailable'); await capture('context-narrow',{resource:retained.reference.resourceAddress,lane:'source',missing:true}); checks.push('Real Context catalogue/state and explicit missing source; retained references confer no live permission');
  await page.getByRole('navigation',{name:'主要工作'}).getByRole('link',{name:'检查',exact:true}).click(); await page.getByRole('button',{name:'连接检查',exact:true}).click(); await expect(page.getByRole('alert')).toContainText('服务没有公布原生检查连接');
  assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).length+Object.keys(localStorage).length),0); assert.deepEqual(errors,[]);
  await page.goto(origin+'/#/files');await expect(page.getByRole('heading',{name:'工作区地址无效'})).toBeVisible();await expect(page.getByText('专用入口',{exact:true})).toHaveCount(0);checks.push('Old file/registry/history hosts are not fallback management routes');
  await writeFile(join(evidence,'result.json'),JSON.stringify({status:'pass',candidate,browser:browser.version(),checks,limits:['Native authenticated/live workspace requires separate native fixture','File provider evidence; SQLite hosted acceptance belongs integration candidate'],cleanup:'Task listener/browser/provider/temp data are closed in finally'},null,2));
  console.log(JSON.stringify({evidence,checks},null,2));
} catch(error) {if(page) {await page.screenshot({path:join(evidence,'failure.png')}).catch(()=>{}); await writeFile(join(evidence,'failure.txt'),String(error)+'\n'+errors.join('\n')+'\n'+await page.locator('body').innerText().catch(()=>''));} throw error;}
finally {contexts?.stopAdmission(); await contexts?.whenDrained(); await browser?.close(); await host?.close(); await owner?.close(); await rm(root,{recursive:true,force:true});}
