/** Selected product states and exact served assets after the final composition build. */
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium, expect} from '@playwright/test';

const state = JSON.parse(await readFile(process.env.PREVIEW_STATE ?? '/tmp/workbench-redesign-nime-candidate.json', 'utf8'));
const base = 'workbench/evidence/assembly/coverage-repair';
const browser = await chromium.launch({headless:true, executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--no-proxy-server']});
const page = await browser.newPage({viewport:{width:1440,height:1000}}), errors = [], checks = [], assets = [];
page.setDefaultTimeout(20000);
page.on('pageerror', error => errors.push(error.message));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
async function capture(name) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page overflow: '+name);
  await page.screenshot({path:base+'/'+name+'.png'});
  await writeFile(base+'/'+name+'.json', JSON.stringify({url:page.url(), aria:await page.locator('body').ariaSnapshot(), geometry:await page.evaluate(() => ({width:innerWidth,height:innerHeight,regions:[...document.querySelectorAll('.product-native-toolbar,.product-native-stage,.hui-reader-body,.hui-reader-footer')].map(node => ({class:node.className,box:node.getBoundingClientRect().toJSON(),scrollHeight:node.scrollHeight,clientHeight:node.clientHeight}))}))}, null, 2));
}
async function verifyAssets(origin, directory) {
  const html = await (await page.request.get(origin)).text();
  const names = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(match => match[1]);
  assert(names.length >= 2);
  for (const name of names) {
    const address = new URL(name, origin).href, response = await page.request.get(address);
    assert(response.ok(), address);
    const localPath = directory+'/'+name.replace(/^.*?assets\//,'assets/');
    const servedHash = digest(await response.body());
    assert.equal(servedHash, digest(await readFile(localPath)));
    assets.push({address,localPath,sha256:servedHash});
  }
}
try {
  await verifyAssets(state.service, state.serviceCandidate);
  await verifyAssets(state.local+'/', state.localCandidate);
  checks.push('HTTP JavaScript/CSS bytes equal selected immutable service/local build assets');
  await page.goto(state.service+'#/service-inspection?space=assembly&session=retired');
  await expect(page).toHaveURL(url=>url.hash==='#/feedback?space=assembly');
  checks.push('Retired standalone inspection link returns to scoped feedback');
  const history = JSON.parse(await readFile(base+'/ready-local-history-evidence-wide.json','utf8'));
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(state.local+new URL(history.url).pathname+new URL(history.url).search);
  await page.getByRole('button',{name:/读取原证据/}).click();
  const download = page.getByRole('link',{name:'下载原字节',exact:true});
  await expect(download).toBeVisible();
  const [downloaded] = await Promise.all([page.waitForEvent('download'),download.click()]);
  assert.equal(digest(await readFile(await downloaded.path())), '839815bed7ce9fadf4e69615a0c18372702cf89485b54d3085d65ee3572c12d2');
  await capture('final-history-evidence-wide');
  for (const width of [390,320]) {
    await page.setViewportSize({width,height:844});
    await page.locator('.hui-reader-body').evaluate(node => {node.scrollTop=0;});
    await capture('final-history-summary-'+width);
    await download.scrollIntoViewIfNeeded();
    assert(await download.evaluate(node => {const box=node.getBoundingClientRect();return node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));}));
    await capture('final-history-evidence-scroll-'+width);
  }
  checks.push('History record blocks and separately read original 28-byte attachment, matching original digest, narrow local scroll/download pointer hit');
  assert.deepEqual(errors, []);
  await writeFile(base+'/selected-core-results.json', JSON.stringify({status:'pass',checks,errors,assets,preview:state},null,2));
  console.log(JSON.stringify({checks,errors},null,2));
} catch (error) {
  await capture('selected-core-failure').catch(()=>{});
  await writeFile(base+'/selected-core-partial.json',JSON.stringify({checks,errors,error:String(error)},null,2));
  throw error;
} finally {await browser.close();}
