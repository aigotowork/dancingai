import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
const state=JSON.parse(await readFile(process.env.SOURCE_PREVIEW_STATE??'/tmp/source-preview-state.json','utf8'));
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
try {
 await page.goto(state.url);await page.getByRole('button',{name:'src/',exact:true}).click();
 await page.getByRole('button',{name:'Example.tsx',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('textarea.file-editor')?.value.includes('你好'));
 console.log('source',await page.locator('textarea.file-editor').inputValue());
 await page.screenshot({path:'/tmp/source-files-wide.png',fullPage:true});
 await page.getByRole('button',{name:'反馈此文件',exact:true}).click();
 await page.getByRole('textbox',{name:'评论正文',exact:true}).fill('核对组件的原始源码快照。');
 await page.getByRole('button',{name:'提交全部会话',exact:true}).click();await page.getByRole('link',{name:'打开原评论',exact:true}).waitFor();
 console.log('saved',await page.getByRole('link',{name:'打开原评论',exact:true}).getAttribute('href'));
 await page.getByRole('button',{name:'关闭',exact:true}).last().click();
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/tmp/source-files-narrow.png',fullPage:true});
 const width=await page.evaluate(()=>({viewport:innerWidth,content:document.documentElement.scrollWidth}));assert.equal(width.content,width.viewport);assert.deepEqual(errors,[]);assert.equal(await page.getByText('Runtime connection failed',{exact:true}).count(),0);console.log('390px: no overflow; no page errors or Runtime connection failure');
 await page.getByRole('button',{name:'../ 上级目录',exact:true}).click();await page.getByRole('button',{name:'src/',exact:true}).waitFor();
 assert.equal(await page.locator('textarea.file-editor').inputValue(),'');
 await page.route('**/api/workbench/source-files/**',route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));
 await page.reload();await page.getByText('源码来源不可用',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'反馈此文件',exact:true}).isEnabled(),false);assert.equal(await page.locator('textarea.file-editor').inputValue(),'');
 await page.screenshot({path:'/tmp/source-files-unavailable.png',fullPage:true});console.log('parent navigation and missing-provider state verified');
} finally {await browser.close();}
