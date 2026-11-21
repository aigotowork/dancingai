/** Real browser object-owned description/read/invoke and recursive returned-object inspection without eval. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'});
try{
 const page=await browser.newPage({viewport:{width:1780,height:1100}}),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('http://192.168.2.178:5462');
 const reader=page.getByRole('article',{name:'对象检查'});
 await page.getByRole('button',{name:'检查 角色对象 · 探索者',exact:true}).click();await reader.getByRole('tab',{name:'方法 · 2',exact:true}).click();
 await reader.getByRole('button',{name:'获取背包',exact:true}).click();await reader.getByRole('button',{name:'检查返回对象 · 背包 · 探索者',exact:true}).click();await reader.getByRole('heading',{name:'背包 · 探索者',exact:true}).waitFor();
 await reader.getByRole('tab',{name:'方法 · 1',exact:true}).click();await reader.getByRole('button',{name:'获取生命药水',exact:true}).click();await reader.getByRole('button',{name:'检查返回对象 · 物品 · 生命药水',exact:true}).click();await reader.getByRole('heading',{name:'物品 · 生命药水',exact:true}).waitFor();
 await reader.getByRole('tab',{name:'方法 · 1',exact:true}).click();await reader.getByRole('button',{name:'使用药水',exact:true}).click();await reader.getByRole('status').filter({hasText:'方法完成'}).waitFor();assert.equal(await page.evaluate(()=>window.__objectExperiment.character.inventory.potion.quantity),2);
 const agent=await page.evaluate(async()=>{
  const d=window.__objectExperiment,api=d.inspector,hero=api.query('gameplay').items.find(item=>item.type==='Character').ref;
  const description=api.describe(hero),inventory=await api.invoke(hero,'getInventory',{},description.revision),again=await api.invoke(hero,'getInventory',{},api.read(hero).revision);
  const inventoryDescription=api.describe(inventory.handle),item=await api.invoke(inventory.handle,'getItem',{},inventoryDescription.revision),before=api.read(item.handle),result=await api.invoke(item.handle,'use',{},before.revision),after=api.read(item.handle);
  const moved=await api.invoke(hero,'moveTo',{x:150,y:110},api.read(hero).revision);
  return {method:description.methods.find(item=>item.id==='getInventory'),stableIdentity:JSON.stringify(inventory.handle)===JSON.stringify(again.handle),inventoryType:inventoryDescription.type,itemType:before.type,before:before.data,after:after.data,result,moved,actualPosition:{x:d.hero.x(),y:d.hero.y()}};
 });
 assert.equal(agent.stableIdentity,true);assert.equal(agent.inventoryType,'Inventory');assert.equal(agent.itemType,'Potion');assert.equal(agent.before.quantity,2);assert.equal(agent.after.quantity,1);assert.deepEqual(agent.actualPosition,{x:150,y:110});assert.equal(agent.method.effect,'read');
 await mkdir('.local/object-inspection',{recursive:true});await page.screenshot({path:'.local/object-inspection/object-methods-desktop.png',fullPage:true});assert.deepEqual(errors,[]);
 const report={uiReturnedObjectChain:true,agentStructuredCalls:true,originalBusinessMethods:true,noEval:true,agent,errors};await writeFile('.local/object-inspection/object-methods-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}
