/** Real Konva independent PNG alpha, sibling exclusion, subtree semantics and original scene preservation. */
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'});
try{
 const page=await browser.newPage({viewport:{width:1780,height:1100}}),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto(process.env.OBJECT_INSPECTION_ORIGIN??'http://192.168.2.178:5462');
 await page.getByRole('button',{name:'检查 角色 · 探索者',exact:true}).click();const reader=page.getByRole('article',{name:'对象检查'});
 await reader.getByRole('button',{name:'读取截图',exact:true}).click();await reader.getByAltText('对象截图',{exact:true}).waitFor();
 const region=await reader.getByAltText('对象截图',{exact:true}).getAttribute('src');
 await reader.getByRole('button',{name:'导出对象 PNG',exact:true}).click();await reader.getByText(/对象独立 PNG ·/).waitFor();const isolated=await reader.getByAltText('对象截图',{exact:true}).getAttribute('src');assert.notEqual(region,isolated);
 await reader.getByRole('button',{name:'整画布截图',exact:true}).click();await reader.getByText(/整张画布 ·/).waitFor();await reader.getByRole('heading',{name:'已采集材料 · 3',exact:true}).waitFor();
 await reader.getByRole('button',{name:'2 · 对象独立 PNG',exact:true}).click();assert.equal(await reader.getByAltText('对象截图',{exact:true}).getAttribute('src'),isolated);
 const downloading=page.waitForEvent('download');await reader.getByRole('button',{name:'下载材料包',exact:true}).click();const file=await downloading,bundle=JSON.parse(await readFile(await file.path(),'utf8'));
 assert.equal(bundle.materials.length,3);assert.equal(bundle.materials[0].image.dataUrl,region);assert.equal(bundle.materials[1].image.dataUrl,isolated);assert.equal(bundle.materials[1].observation.label,'角色 · 探索者');assert.equal(bundle.materials[1].image.purpose,'object-export');assert.equal(bundle.materials[1].page.url,await page.url());
 const pixels=await page.evaluate(async()=>{
  const d=window.__objectExperiment,id=d.originalId('hero'),ref=d.inspector.query('scene').items.find(item=>item.id===id).ref;
  async function analyse(data){const image=await createImageBitmap(await(await fetch(data)).blob()),canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d');context.drawImage(image,0,0);const rgba=context.getImageData(0,0,image.width,image.height).data;let transparent=0,opaque=0,terrain=0;for(let i=0;i<rgba.length;i+=4){if(rgba[i+3]===0)transparent++;if(rgba[i+3]===255)opaque++;if(rgba[i]===227&&rgba[i+1]===235&&rgba[i+2]===223&&rgba[i+3]===255)terrain++;}const value={width:image.width,height:image.height,transparent,opaque,terrain};image.close();return value;}
  const before=JSON.stringify(d.stage.toObject()),revision=d.inspector.read(ref).revision,exported=await d.inspector.exportObject(ref),after=JSON.stringify(d.stage.toObject());
  const sameRevision=d.inspector.read(ref).revision===revision;const base=await analyse(exported.image.dataUrl);const normal=await analyse((await d.inspector.capture(ref)).image.dataUrl);
  const group=d.hero.getParent();const groupId=d.originalId('game'),groupRef=d.inspector.query('scene').items.find(item=>item.id===groupId).ref,subtree=await analyse((await d.inspector.exportObject(groupRef)).image.dataUrl);
  d.stage.scale({x:1.5,y:1.2});d.stage.position({x:12,y:6});d.stage.draw();const transformed=await analyse((await d.inspector.exportObject(ref)).image.dataUrl);
  d.hero.position({x:-500,y:90});d.stage.draw();const outside=await analyse((await d.inspector.exportObject(ref)).image.dataUrl);
  return {base,normal,subtree,transformed,outside,unchanged:before===after,sameRevision};
 });
 assert.ok(pixels.base.transparent>0&&pixels.base.opaque>0);assert.equal(pixels.base.terrain,0,'siblings must not appear in independent object image');assert.ok(pixels.normal.terrain>0,'region screenshot preserves scene background');assert.ok(pixels.subtree.terrain>0,'group export keeps its own background child');assert.ok(pixels.transformed.opaque>0&&pixels.outside.opaque>0,'independent render supports transforms and objects outside scene viewport');assert.equal(pixels.unchanged,true);assert.equal(pixels.sameRevision,true);
 // Reload restores demo lifetime, then inspect the actual exported UI and structure.
 await page.reload();await page.getByRole('button',{name:'检查 角色 · 探索者',exact:true}).click();await reader.getByRole('button',{name:'导出对象 PNG',exact:true}).click();await reader.getByText(/对象独立 PNG ·/).waitFor();
 await page.getByRole('navigation',{name:'对象目录'}).getByRole('button',{name:'列表',exact:true}).click();assert.ok(await page.locator('.directory-row[data-depth="3"]').count()>0);
 await mkdir('.local/object-inspection',{recursive:true});await page.screenshot({path:'.local/object-inspection/complete-desktop.png',fullPage:true});await page.setViewportSize({width:390,height:844});await page.screenshot({path:'.local/object-inspection/complete-mobile.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.setViewportSize({width:1780,height:1100});
 await reader.getByRole('tab',{name:'方法 · 1',exact:true}).click();await reader.getByLabel('参数 x',{exact:true}).fill('180');await reader.getByLabel('参数 y',{exact:true}).fill('100');
 await page.evaluate(()=>{const d=window.__objectExperiment;d.hero.x(120);d.stage.draw();});
 await reader.getByRole('button',{name:'按当前版本核对参数',exact:true}).waitFor();await reader.getByRole('button',{name:'移动角色',exact:true}).click();await reader.getByRole('status').filter({hasText:'CONFLICT'}).waitFor();assert.equal(await page.evaluate(()=>window.__objectExperiment.hero.x()),120);
 await reader.getByRole('button',{name:'按当前版本核对参数',exact:true}).click();await reader.getByRole('button',{name:'移动角色',exact:true}).click();await reader.getByRole('status').filter({hasText:'方法完成'}).waitFor();assert.equal(await page.evaluate(()=>window.__objectExperiment.hero.x()),180);
 await page.evaluate(()=>{const d=window.__objectExperiment;window.__uncertainCount=0;d.inspector.register({id:'uncertain',label:'异常结果测试',isCurrent:()=>true,list:()=>({items:[{id:'item',label:'不确定操作对象',type:'Test'}],truncated:false}),read:id=>({id,label:'不确定操作对象',type:'Test',revision:'1',data:{},relations:[],gaps:[],capabilities:{operations:[{id:'uncertain',label:'模拟未确认写入',effect:'write',inputSchema:{},execute(){window.__uncertainCount++;throw new Error('transport closed');}}]}})});});
 await page.getByRole('button',{name:'检查 不确定操作对象',exact:true}).click();await reader.getByRole('tab',{name:'方法 · 1',exact:true}).click();await reader.getByRole('button',{name:'模拟未确认写入',exact:true}).click();await reader.getByRole('status').filter({hasText:'方法结果未确认'}).waitFor();assert.equal(await reader.getByRole('button',{name:'模拟未确认写入',exact:true}).isDisabled(),true);assert.equal(await page.evaluate(()=>window.__uncertainCount),1);
 assert.deepEqual(errors,[]);
 const report={independentAlpha:true,siblingExcluded:true,subtreeIncluded:true,sceneUnchanged:true,multipleMaterials:true,exactBundle:true,structureProjection:true,revisionConflictReview:true,unknownWriteLocked:true,pixels,errors};await writeFile('.local/object-inspection/completeness-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}
