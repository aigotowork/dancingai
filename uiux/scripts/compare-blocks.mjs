/** Experimental project-local capture/comparison runner, not an installed UIUX command. */
import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {chromium} from '@playwright/test';

const args = process.argv.slice(2);
if (args.includes('--help') || !args.length) {
  console.log('node uiux/scripts/compare-blocks.mjs CONFIG --out NEW_DIRECTORY [--candidate URL]');
  process.exit(0);
}
const [configPath,...options] = args, flags = {};
for (let i=0;i<options.length;i+=2) {
  if (!['--out','--candidate'].includes(options[i]) || !options[i+1]) throw Error('Unknown or incomplete option: '+options[i]);
  flags[options[i]] = options[i+1];
}
if (!flags['--out']) throw Error('--out NEW_DIRECTORY is required');
const config = JSON.parse(await readFile(resolve(configPath),'utf8'));
if (flags['--candidate']) config.candidate.url = flags['--candidate'];
if (!Array.isArray(config.regions) || !config.regions.length) throw Error('regions are required');
const ids = new Set();
for (const region of config.regions) {
  if (!/^[a-z][a-z0-9-]*$/.test(region.id) || ids.has(region.id) || !['layout','block'].includes(region.kind)) throw Error('Invalid/duplicate region: '+region.id);
  ids.add(region.id);
  for (const side of ['reference','candidate']) if (!region[side]?.selector || !region[side]?.component) throw Error('Each region needs a selector and source component on both sides');
}
for (const region of config.regions) if (region.parent && !ids.has(region.parent)) throw Error('Unknown parent: '+region.parent);
for (const side of ['reference','candidate']) {
  const target = config[side];
  if (!target?.ready || !/^https?:\/\//.test(target.url)) throw Error('Each target needs an HTTP URL and ready selector');
}
const out = resolve(flags['--out']);
try { await access(out); throw Error('Output already exists: '+out); } catch (error) { if (error.code !== 'ENOENT') throw error; }
await mkdir(dirname(out),{recursive:true}); await mkdir(out);
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH ?? '/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server']});
const report = {status:'captured',config, browser:browser.version(), captures:{}, comparisons:[],limits:['Experimental pixel evidence, no automatic design acceptance.','Raw and aligned ratios include non-overlap; no resizing or masks.','Different fixtures/text/images remain content differences.','Component paths/symbols are declared mappings, not verified import/runtime provenance.']};

async function capture(side) {
  const target=config[side], page=await browser.newPage({viewport:config.viewport,deviceScaleFactor:1}), errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const result={url:target.url,errors,regions:{}};
  try {
    await page.goto(target.url,{waitUntil:'domcontentloaded'});
    await page.locator(target.ready).waitFor({state:'visible',timeout:45000});
    await page.evaluate(async()=>{await document.fonts.ready;});
    // Sample all rectangles before locator screenshots can scroll a page or local container.
    const positions=await page.evaluate(regions=>Object.fromEntries(regions.map(({id,selector})=>{
      const node=document.querySelector(selector);if(!node)return [id,null];
      return [id,{rect:node.getBoundingClientRect().toJSON(),scroll:{width:node.scrollWidth,height:node.scrollHeight},font:getComputedStyle(node).fontSize}];
    })),config.regions.map(region=>({id:region.id,selector:region[side].selector})));
    for (const region of config.regions) {
      const locator=page.locator(region[side].selector);
      try {
        if (await locator.count() !== 1) throw Error('Expected exactly one matching region');
        await locator.waitFor({state:'visible',timeout:5000});
        await locator.evaluate(async node=>{await Promise.all([...node.querySelectorAll('img')].map(img=>img.decode()));});
        const geometry=positions[region.id];
        const filename=`${side}-${region.id}.png`;
        const png=await locator.screenshot({path:join(out,filename),animations:'disabled',caret:'hide',timeout:15000});
        result.regions[region.id]={status:'captured',...geometry,file:filename,png:png.toString('base64')};
      } catch(error) { result.regions[region.id]={status:'missing-evidence',error:String(error)}; }
    }
    await page.screenshot({path:join(out,side+'-page.png'),animations:'disabled',caret:'hide'});
  } catch(error) { result.error=String(error); }
  finally {await page.close();}
  return result;
}

try {
  for (const side of ['reference','candidate']) report.captures[side]=await capture(side);
  const canvas=await browser.newPage();
  for (const region of config.regions) {
    const reference=report.captures.reference.regions[region.id], candidate=report.captures.candidate.regions[region.id];
    if (!reference?.png || !candidate?.png) {report.comparisons.push({id:region.id,status:'missing-evidence'});continue;}
    const result=await canvas.evaluate(async({reference,candidate,source,options})=>{
      async function decode(base64) {
        const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode();
        const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
        const context=canvas.getContext('2d');context.drawImage(img,0,0);
        return {width:canvas.width,height:canvas.height,data:context.getImageData(0,0,canvas.width,canvas.height).data};
      }
      // This imports only our local pure comparison source, never target page code.
      const module=await import(URL.createObjectURL(new Blob([source],{type:'text/javascript'})));
      const result=module.comparePixels(await decode(reference),await decode(candidate),options);
      const canvas=document.createElement('canvas');canvas.width=result.aligned.width;canvas.height=result.aligned.height;
      canvas.getContext('2d').putImageData(new ImageData(result.diff,canvas.width,canvas.height),0,0);
      const {diff,...metrics}=result;
      return {...metrics,png:canvas.toDataURL('image/png').split(',')[1]};
    },{reference:reference.png,candidate:candidate.png,source:await readFile(new URL('./block-pixels.mjs',import.meta.url),'utf8'),options:config.pixels??{}});
    await writeFile(join(out,region.id+'-diff.png'),Buffer.from(result.png,'base64'));delete result.png;
    const delta=Object.fromEntries(['x','y','width','height'].map(key=>[key,candidate.rect[key]-reference.rect[key]]));
    let parentRelative;
    if(region.parent){const a=report.captures.reference.regions[region.parent]?.rect,b=report.captures.candidate.regions[region.parent]?.rect;if(a&&b)parentRelative={x:(candidate.rect.x-b.x)-(reference.rect.x-a.x),y:(candidate.rect.y-b.y)-(reference.rect.y-a.y)};}
    report.comparisons.push({id:region.id,status:'measured',geometryDelta:delta,parentRelativeDelta:parentRelative,...result});
  }
  await canvas.close();
} catch(error) {report.error=String(error);}
finally {await browser.close();}
for(const capture of Object.values(report.captures)) for(const region of Object.values(capture.regions)) delete region.png;
if(report.error || Object.values(report.captures).some(c=>c.error||c.errors.length) || report.comparisons.some(c=>c.status==='missing-evidence')) report.status='incomplete';
await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const rows=report.comparisons.map(item=>`<section><h2>${escape(item.id)}</h2><p>${escape(JSON.stringify(item))}</p><table><tr>${['reference','candidate','diff'].map(side=>`<td><a href="${side==='diff'?item.id+'-diff.png':side+'-'+item.id+'.png'}">${escape(side)}</a></td>`).join('')}</tr><tr>${['reference-'+item.id,'candidate-'+item.id,item.id+'-diff'].map(file=>`<td><img width="400" src="${file}.png" alt="${escape(file)}"></td>`).join('')}</tr></table></section>`).join('');
await writeFile(join(out,'index.html'),`<!doctype html><html lang="zh"><meta charset="utf-8"><title>Layout / UI Block comparison</title><h1>Layout / UI Block 对比</h1><p>状态：${escape(report.status)}。仅为差异证据，不是设计通过。</p><a href="report.json">完整报告与环境</a>${rows}</html>`);
console.log(JSON.stringify({status:report.status,report:join(out,'index.html'),regions:report.comparisons.map(r=>({id:r.id,status:r.status,geometry:r.geometryDelta,raw:r.raw?.ratio,aligned:r.aligned?.ratio,offset:r.offset}))},null,2));
if(report.status==='incomplete')process.exitCode=1;
