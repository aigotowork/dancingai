/** Exercise navigation and reading against an explicitly supplied, isolated assembly preview. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium,expect as playwrightExpect} from '@playwright/test';

const expect=playwrightExpect.configure({timeout:20000});
const statePath=process.env.PREVIEW_STATE;
assert(statePath,'Set PREVIEW_STATE to an isolated workbench/test/assembly/preview.mjs receipt.');
const state=JSON.parse(await readFile(statePath,'utf8'));
const evidence=process.env.EVIDENCE_DIR;
if(evidence)await mkdir(evidence,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
const feedbackPath='#/feedback?space=assembly&collection=annotations',title='为页面图片补充可读名称';
const contextPath='#/contexts?space=assembly';
const detailPath=feedbackPath+'&feedback='+encodeURIComponent(state.feedbackIds[0]);
const observations=[],errors=[];
const viewports=[[1440,960],[768,1024],[390,844],[320,640]];
async function capture(page,name,width){
 if(evidence)await page.screenshot({path:join(evidence,`after-${name}-${width}.png`),animations:'disabled'});
 const geometry=await page.locator('#main-content').evaluate(main=>({
  pageOverflow:document.documentElement.scrollWidth-innerWidth,
  contentOverflow:main.scrollWidth-main.clientWidth,
  heading:main.querySelector('h1')?.textContent,
  headingHeight:main.querySelector('.hui-page-heading')?.getBoundingClientRect().height,
  readingHeight:main.querySelector('.discussion-scroll')?.clientHeight,
 }));
 assert(geometry.pageOverflow<=1&&geometry.contentOverflow<=1,JSON.stringify({name,width,...geometry}));
 observations.push({name,width,...geometry});
}
try{
 for(const [width,height] of viewports){
  const page=await browser.newPage({viewport:{width,height}});
  page.on('pageerror',error=>errors.push(error.message));
  const main=page.locator('#main-content');
  const queue=main.getByRole('region',{name:'反馈队列'});
  const row=queue.locator('.feedback-row').filter({hasText:title});
  const draft=main.getByRole('textbox',{name:'回复内容'});
  const command=page.getByRole('dialog',{name:'搜索与快捷导航'});
  const search=command.getByRole('searchbox',{name:'搜索工作区'});
  const menu=page.getByRole('button',{name:'打开主导航',exact:true});
  const drawer=page.getByRole('dialog',{name:'主导航',exact:true});
  await page.goto(state.service+feedbackPath);
  await expect(row).toBeVisible();
  if(width===1440){
   await row.hover();
   await assert.rejects(page.locator('.hui-preview').waitFor({state:'visible',timeout:1000}),{name:'TimeoutError'});
   await expect(row.locator('.feedback-row-title')).toHaveText(title);
   await expect(row.locator('[title]')).toHaveCount(0);
   await expect(page.getByRole('navigation',{name:'工作区'}).getByRole('link',{name:/开发工具|在线检查/})).toHaveCount(0);
  }
  await capture(page,'queue',width);
  await row.click();
  await expect(main.getByRole('heading',{name:title})).toBeVisible();
  await expect(draft).toBeEditable();
  await expect(main.getByText('正在读取回复…')).toBeHidden();
  if(width<=580){
   const back=main.getByRole('button',{name:'返回队列'});
   await expect(back).toBeFocused();
   await expect(main.getByLabel('反馈状态筛选')).toBeHidden();
   await back.click();
   await expect(row).toBeFocused();
   await row.click();
  }
  await draft.fill('这里只保留本窗口草稿，不提交。');
  const send=main.getByRole('button',{name:'发送回复'});
  await expect(send).toBeEnabled();
  await send.click({trial:true});
  await capture(page,'detail',width);
  const evidenceButton=main.getByRole('button',{name:'现场与关联',exact:true});
  await evidenceButton.click();
  if(width<=1270){
   const pane=page.getByRole('dialog',{name:'现场与关联'});
   await expect(pane).toBeVisible();
   await page.keyboard.press('Escape');
   await expect(evidenceButton).toBeFocused();
  }else{
   await expect(evidenceButton).toHaveAttribute('aria-expanded','true');
   await evidenceButton.click();
   await expect(evidenceButton).toHaveAttribute('aria-expanded','false');
  }
  if(width<=760){
   await menu.click();
   await expect(drawer).toBeVisible();
   await expect(drawer.getByRole('link',{name:'反馈处理'})).toHaveAttribute('aria-current','page');
   await expect(drawer.getByRole('link',{name:/开发工具|在线检查/})).toHaveCount(0);
   assert(await send.evaluate(node=>{node.focus();return document.activeElement!==node;}),'The drawer must make the work area inert.');
   await page.keyboard.press('Escape');
   await expect(drawer).toBeHidden();
   await expect(menu).toBeFocused();
  }

  const trigger=width<=760?page.locator('.mobile-command'):page.locator('.command-trigger');
  await trigger.click();
  await expect(search).toBeFocused();
  if(width===1440){
   await search.fill('开发工具');
   await expect(command.getByText('没有匹配的工作区入口。试试其他关键词。')).toBeVisible();
  }
  await search.fill('无匹配 test');
  await expect(command.getByText('没有匹配的工作区入口。试试其他关键词。')).toBeVisible();
  await search.fill('  CONTEXTS  ');
  await page.keyboard.press('ArrowDown');
  await expect(command.getByRole('link',{name:'现场材料'})).toBeFocused();
  await capture(page,'command',width);
  await page.keyboard.press('Enter');
  await expect(main.getByRole('heading',{name:'现场材料',exact:true})).toBeVisible();
  await expect(command).toBeHidden();
  await expect(main).toBeFocused();
  const material=main.locator('.material-row').first();
  const materialFilter=main.getByRole('searchbox',{name:'搜索材料'});
  await expect(material).toBeVisible();
  await materialFilter.fill('does not exist');
  await expect(main.getByText('没有匹配的材料')).toBeVisible();
  await main.getByRole('button',{name:'清除搜索'}).click();
  await materialFilter.fill('main');
  await material.click();
  const mobileBack=main.getByRole('button',{name:'材料目录',exact:true});
  await expect(main.locator('[data-ui-block="context-reader"]')).toBeVisible();
  if(width<=760){
   await expect(mobileBack).toBeFocused();
   await expect(materialFilter).toBeHidden();
  }else{
   await expect(materialFilter).toBeVisible();
  }
  await main.getByRole('radio',{name:'摘要',exact:true}).click();
  await expect(main.getByText('采集依据',{exact:true})).toBeVisible();
  await capture(page,'context-reader',width);
  if(width<=760){
   await mobileBack.click();
   await expect(material).toBeFocused();
   await expect(materialFilter).toHaveValue('main');
  }
  await page.keyboard.press('Control+k');
  await expect(search).toBeFocused();
  await search.fill('反馈处理');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(url=>url.hash.includes(encodeURIComponent(state.feedbackIds[0])));
  await expect(command).toBeHidden();
  await expect(draft).toHaveValue('这里只保留本窗口草稿，不提交。');

  if(width===390){
   await page.emulateMedia({reducedMotion:'reduce'});
   await menu.click();
   await expect(drawer).toBeVisible();
   assert.equal(await drawer.evaluate(node=>getComputedStyle(node).animationName),'none');
   assert.equal(await drawer.evaluate(node=>getComputedStyle(node,'::backdrop').animationName),'none');
   await capture(page,'drawer',width);
   await page.setViewportSize({width:1024,height});
   await expect(drawer).toBeHidden();
   await expect(main).toBeFocused();
   await page.setViewportSize({width,height});
  }
  const settings=page.getByRole('button',{name:/^连接设置/});
  await settings.click();
  await expect(page.getByRole('dialog',{name:'连接设置'})).toBeVisible();
  await expect(page.getByLabel('工作范围',{exact:true})).toHaveCount(0); // the only admitted space needs no selector
  await capture(page,'settings',width);
  await page.keyboard.press('Escape');
  await expect(settings).toBeFocused();
  await page.close();
 }

 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.on('pageerror',error=>errors.push(error.message));
 for(const [name,hash,heading] of [
  ['source-builds','#/source-builds?space=assembly','源码版本'],
  ['source','#/files?space=assembly','项目源码'],
  ['retired-inspection','#/service-inspection?space=assembly&session=retired&feedback=unrelated','反馈处理'],
  ['history','#/history?space=assembly','历史记录'],
  ['recovery','#/recovery?space=assembly','操作恢复'],
  ['resources','#/resources?space=assembly','资源与能力'],
 ]){
  await page.goto(state.service+hash);
  await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible();
  if(name==='retired-inspection')await expect(page).toHaveURL(url=>url.hash==='#/feedback?space=assembly');
  await capture(page,name,390);
 }
 await page.goto(state.service+'#/service-inspection?space=assembly&session=retired&view=history');
 await expect(page).toHaveURL(url=>url.hash==='#/history?space=assembly');
 await expect(page.getByRole('heading',{name:'历史记录',exact:true})).toBeVisible();
 await page.goto(state.service+contextPath);
 await expect(page.locator('.material-row').first()).toBeVisible();
 await capture(page,'context-directory',390);
 const readonly=new URL(state.readonly);
 readonly.searchParams.set('endpoint',new URL('../',readonly).href);
 readonly.hash=detailPath;
 await page.goto(readonly.href);
 await expect(page.getByRole('heading',{name:title})).toBeVisible();
 await expect(page.getByRole('button',{name:'新建反馈'})).toBeDisabled();
 await expect(page.getByText(/当前身份只读/)).toBeVisible();
 await capture(page,'readonly',390);

 if(state.local){
  await page.goto(state.local+'/#/files?source=review&path=review.md');
  const editor=page.getByRole('textbox',{name:'文件内容',exact:true});
  await expect(editor).toBeEditable();
  await expect(editor).toHaveValue(/Workbench review/);
  await capture(page,'local-file',390);
  for(const [query,heading] of [['历史记录','历史记录'],['项目文件','文件评审']]){
   await page.keyboard.press('Control+k');
   const search=page.getByRole('searchbox',{name:'搜索工作区'});
   await expect(search).toBeFocused();await search.fill(query);await search.press('Enter');
   await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible();
  }
  await expect(editor).toHaveValue(/Workbench review/);
 }
 assert.deepEqual(errors,[]);
 if(evidence)await writeFile(join(evidence,'after.json'),JSON.stringify({observations,errors},null,2));
 console.log(JSON.stringify({viewports,observations:observations.length,errors}));
}finally{await browser.close();}
