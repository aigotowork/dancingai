import {requireArtifact} from '../../../../.tools/common-development/artifacts/input.mjs';
/** Read the retained actual Editor workspace through the real Workbench/API without changing the capture. */
import assert from 'node:assert/strict';
import {mkdtemp,realpath,cp,rm,mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
const require=createRequire(new URL('../../../workbench/package.json',import.meta.url));
const {chromium,expect}=require('@playwright/test');
const apiRoot=resolve(import.meta.dirname,'../../../api'),apiManifest=JSON.parse(await readFile(join(apiRoot,'package.json'),'utf8'));
const publicApi=entry=>import(pathToFileURL(join(apiRoot,apiManifest.exports[entry].import)));
const {createLocalFeedbackApplication}=await publicApi('./local-feedback/node');
const {readWorkbenchAssets}=await publicApi('.');
const input=resolve(process.argv[2]),original=JSON.parse(await readFile(join(input,'editor-adoption-result.json'),'utf8'));
const evidence=join(input,'workbench-'+Date.now());await mkdir(evidence,{recursive:true});
const root=await realpath(await mkdtemp('/tmp/editor-workbench-')); await cp(join(input,'workspace-copy'),root,{recursive:true});
let host,browser,page,result;const errors=[],checks=[],requests=[];
try{
 const assets=requireArtifact('WORKBENCH_CANDIDATE', ['index.html']);
 host=await createLocalFeedbackApplication({roots:[{directory:root,label:'Editor 原反馈'}],assets:await readWorkbenchAssets(assets)});const origin=await host.start();
 browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/rpc'))requests.push(r.postDataJSON())});
 for(const [name,address,materials] of [['dirty',original.dirtyAddress,original.dirtyMaterials],['untitled',original.untitledAddress,original.untitledMaterials],['git',original.gitAddress,original.git]]){
  const query=new URLSearchParams({workspace:root,directory:'.',mode:'direct',address});await page.goto(origin+'/#/files?'+query);
  await expect(page.getByRole('heading',{name:'阅读与处理'})).toBeVisible();
  for(const material of materials){
   const card=page.locator(`[data-resource="${material.address}"]`);await expect(card).toBeVisible();
   await card.getByRole('button',{name:/读取附件/}).click();await page.screenshot({path:join(evidence,name+'-'+checks.length+'-material.png')});const download=page.waitForEvent('download');await card.getByRole('link',{name:/下载附件/}).click();const file=await download;const actual=await readFile(await file.path(),'utf8');assert.equal(actual,material.text);checks.push({name,address,resource:material.address,byteLength:Buffer.byteLength(actual),digest:material.digest});
  }
  await page.screenshot({path:join(evidence,name+'.png')});await writeFile(join(evidence,name+'.json'),JSON.stringify({aria:await page.locator('body').ariaSnapshot(),checks:checks.filter(x=>x.name===name),url:page.url()},null,2));
 }
 assert.deepEqual(errors,[]);result={status:'passed',checks,errors,assets,requests};
}catch(error){result={status:'failed',error:error.stack,checks,errors,requests};await page?.screenshot({path:join(evidence,'failure.png')}).catch(()=>{});if(page)await writeFile(join(evidence,'failure.txt'),await page.locator('body').innerText());throw error}
finally{await browser?.close();if(host){await host.close();await host.whenClosed()}await rm(root,{recursive:true,force:true});await writeFile(join(evidence,'result.json'),JSON.stringify({...result,cleanup:true},null,2));console.log(JSON.stringify({evidence,...result}));}
