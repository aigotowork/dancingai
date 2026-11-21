/** Actual pointer selection through the original exact-Document extension grant. */
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {startExperience} from '../../../.tools/inspection-development/examples/self-feedback/host.mjs';
import {attachTarget} from './cdp-target.mjs';
const candidate=resolve(process.env.BROWSER_CONTEXT_ARTIFACT ?? '.artifacts/interaction-candidate'), evidence=resolve('.artifacts/interaction-'+Date.now()), temporary=await mkdtemp(join(tmpdir(),'browser-interaction-'));
await mkdir(evidence,{recursive:true});
let context,host,page,settings; const checks=[];
try {
 context=await chromium.launchPersistentContext(join(temporary,'profile'),{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:false,viewport:{width:1440,height:900},args:['--enable-unsafe-extension-debugging'],ignoreDefaultArgs:['--disable-extensions']});
 const cdp=await context.browser().newBrowserCDPSession(),extension=await cdp.send('Extensions.loadUnpacked',{path:candidate});
 const extensionOrigin=`chrome-extension://${extension.id}`;
 host=await startExperience({port:0,live:false,workspace:join(temporary,'workspace'),extensionOrigins:[extensionOrigin]});
 page=await context.newPage(); await page.goto(host.url); await expect(page.locator('#sample button')).toBeVisible({timeout:60000});
 await page.bringToFront(); const targets=await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]});
 await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:targets.targetInfos.find(t=>t.url===page.url()).targetId});
 const launcher=page.locator('[data-harness-tool-launcher]');
 await launcher.getByRole('button',{name:'连接与设置',exact:true}).click();
 let target; await expect.poll(async()=>!!(target=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.url===extensionOrigin+'/sidepanel/index.html'))).toBe(true);
 settings=await attachTarget(cdp,target.targetId);
 const connect=await settings.evaluate(`chrome.runtime.sendMessage(${JSON.stringify({channel:'harness:file-feedback/1',operation:'connect',origin:host.apiOrigin})})`); assert.equal(connect.ok,true,JSON.stringify(connect));
 const inspect=await settings.evaluate(`chrome.runtime.sendMessage({channel:'harness:file-feedback/1',operation:'inspect'})`); assert.equal(inspect.ok,true,JSON.stringify(inspect));
 await page.bringToFront(); await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click();
 const runtime=page.locator('[data-harness-inspection-panel="runtime"]'); await expect(runtime).toBeVisible();
 await expect(runtime.getByRole('button',{name:'选择组件',exact:true})).toBeEnabled();
 await page.screenshot({path:join(evidence,'initial.png')});
 const subjectEditor=page.locator('#subject').getByRole('textbox',{name:'反馈正文',exact:true});
 await runtime.getByRole('button',{name:'选择组件',exact:true}).click(); await expect(runtime.getByRole('button',{name:'取消选择',exact:true})).toBeVisible();
 const subjectBox=await subjectEditor.boundingBox(); assert(subjectBox); await page.mouse.move(subjectBox.x+20,subjectBox.y+35); await page.mouse.click(subjectBox.x+20,subjectBox.y+35);
 await expect(runtime.getByRole('button',{name:'选择组件',exact:true})).toBeVisible();
 await expect(runtime.locator('[aria-label="节点详情"]')).toContainText('ContextComposerPanel');
 await runtime.getByRole('tab',{name:'源码',exact:true}).click();
 await expect(runtime.locator('[data-tree-node-id][data-selected="true"]')).toContainText('ContextComposerPanel');
 await page.screenshot({path:join(evidence,'subject-selected.png')});
 await writeFile(join(evidence,'subject-selection.json'),JSON.stringify({detail:await runtime.locator('[aria-label="节点详情"]').innerText(),body:await subjectEditor.inputValue()},null,2));
 checks.push('actual mouse selects isolated tools subject editor through Runtime point authority');
 const subject=page.locator('#sample button'); await subject.scrollIntoViewIfNeeded();
 await runtime.getByRole('button',{name:'选择组件',exact:true}).click();
 await expect(runtime.getByRole('button',{name:'取消选择',exact:true})).toBeVisible();
 const rect=await subject.boundingBox(); assert(rect); await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
 await page.screenshot({path:join(evidence,'pointer.png')});
 await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
 await writeFile(join(evidence,'picker-after-click.json'),JSON.stringify(await settings.evaluate(`chrome.runtime.sendMessage({channel:'harness:page-picker/1',action:'state'})`),null,2));
 await expect(runtime.getByRole('button',{name:'选择组件',exact:true})).toBeVisible();
 await expect(runtime.locator('[aria-label="节点详情"]')).toContainText('ExampleOrder');
 await expect(subject).toHaveText('处理示例订单 0');
 await runtime.getByRole('tab',{name:'源码',exact:true}).click(); await expect(runtime.locator('[aria-label="节点详情"]')).toContainText('sample.tsx');
 const selected=await runtime.locator('[aria-label="节点详情"]').innerText(); await page.screenshot({path:join(evidence,'selected.png')});
 checks.push('actual mouse selects Runtime ExampleOrder, source matches and business click is suppressed');
 await runtime.getByRole('button',{name:'选择组件',exact:true}).click(); await expect(runtime.getByRole('button',{name:'取消选择',exact:true})).toBeVisible(); await page.keyboard.press('Escape');
 await expect(runtime.getByRole('button',{name:'选择组件',exact:true})).toBeVisible(); await expect.poll(()=>runtime.locator('[aria-label="节点详情"]').innerText()).toBe(selected);
 checks.push('Escape restores previous authoritative selection without capture');
 await launcher.getByRole('button',{name:'HTML Inspection',exact:true}).click(); const html=page.locator('[data-harness-inspection-panel="html"]');
 await html.getByRole('button',{name:'选择元素',exact:true}).click(); const again=await subject.boundingBox(); await page.mouse.click(again.x+again.width/2,again.y+again.height/2);
 await expect(html.locator('[aria-label="节点详情"]')).toContainText('<button>'); await expect(runtime).toBeVisible(); await expect(subject).toHaveText('处理示例订单 0');
 checks.push('HTML actual pointer selection preserves independent Runtime selection and prevents business click');
 await launcher.getByRole('button',{name:'Feedback',exact:true}).click(); const composer=page.locator('html > [data-harness-page-context]');
 await composer.getByRole('textbox',{name:'反馈正文',exact:true}).fill('保留正文，检查选择');
 await runtime.getByRole('button',{name:'添加到反馈',exact:true}).click(); await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue(/保留正文.*\[#1\]/);
 await html.getByRole('button',{name:'添加到反馈',exact:true}).click(); await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue(/\[#2\]/);
 await expect(runtime.locator('[data-tree-node-id][data-selected="true"]')).toContainText('ExampleOrder');
 await expect(html.locator('[data-tree-node-id][data-selected="true"]')).toContainText('<button>');
 await writeFile(join(evidence,'ui-components.json'),JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-harness-inspection-panel], html > [data-harness-page-context]')].map(host => ({
   kind: host.getAttribute('data-harness-inspection-panel') ?? 'feedback',
   surface: !!host.shadowRoot?.querySelector('.hui-root'),
   publicStyles: !!host.shadowRoot?.querySelector('[data-hui-styles]'),
   controls: [...(host.shadowRoot?.querySelectorAll('button') ?? [])].map(button => ({label:button.getAttribute('aria-label') ?? button.textContent,role:button.getAttribute('role'),class:button.className,height:button.getBoundingClientRect().height,font:getComputedStyle(button).fontSize})),
 }))),null,2));
 await expect(composer).toBeVisible();
 assert((await composer.boundingBox()).width >= 380, 'standalone Surface must retain explicit width');
 await page.screenshot({path:join(evidence,'feedback-references.png')});
 await composer.locator('summary').filter({hasText:/^附件$/}).click();
 await expect(composer.getByLabel('反馈附件',{exact:true})).toBeVisible();
 await page.screenshot({path:join(evidence,'attachments-expanded.png')});
 await composer.locator('summary').filter({hasText:/^附件$/}).click();
 checks.push('two pointer-selected sources retain then append to shared composer preserving prose');
 await page.setViewportSize({width:800,height:900});
 await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click(); await expect(runtime.getByRole('tab',{name:'源码',exact:true})).toBeVisible();
 await runtime.getByRole('button',{name:'关闭 Inspection',exact:true}).click(); await expect(html).toBeVisible(); await expect(composer).toBeVisible();
 await launcher.getByRole('button',{name:'HTML Inspection',exact:true}).click(); await html.getByRole('button',{name:'关闭 Inspection',exact:true}).click();
 await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue(/\[#2\]/);
 await page.screenshot({path:join(evidence,'narrow.png')});
 checks.push('800px launcher foreground switching permits independent close while preserving two-reference Feedback');
 await writeFile(join(evidence,'result.json'),JSON.stringify({candidate,url:host.url,basis:'Browser isolated candidate + public Page observer, original instrumented subject',checks,selected},null,2)); console.log(JSON.stringify({evidence,checks}));
} catch(error) {await page?.screenshot({path:join(evidence,'failure.png')}).catch(()=>{});await writeFile(join(evidence,'final-picker.json'),JSON.stringify(await settings?.evaluate(`chrome.runtime.sendMessage({channel:'harness:page-picker/1',action:'state'})`),null,2));await writeFile(join(evidence,'failure.json'),JSON.stringify({error:String(error),checks,launcher:await page?.locator('[data-harness-tool-launcher]').innerText().catch(()=>null),runtime:await page?.locator('[data-harness-inspection-panel="runtime"]').innerText().catch(()=>null)},null,2));throw error;}
finally {await context?.close();await host?.close();await rm(temporary,{recursive:true,force:true});}
