/** Public semantic controls: native Chrome behaviors and state retention across appearance/layout changes. */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const fixture = await build({stdin:{resolveDir:new URL('../',import.meta.url).pathname,loader:'tsx',contents:`
import React,{useState,useRef} from 'react';import {createRoot} from 'react-dom/client';
import {Surface,Button,IconLink,ChoiceGroup,NumberStepper,TreeRow,Popover,Preview,ResponsiveDisclosure,DetailDisclosure,MediaReader,CodeBlock,FieldGroup,FieldFrame,FieldLabel,Input,QueueItem,ObjectHeader,StatusIndicator} from './dist/index.js';
import {installStyles} from './dist/styles/install.js';
window.state={mounts:0,unmounts:0};
function Evidence(){React.useEffect(()=>{window.state.mounts++;return()=>window.state.unmounts++},[]);return <><input aria-label="Evidence draft" defaultValue="original"/><div className="scroll-reader" style={{height:80,overflow:'auto'}}><div style={{height:500}}>Original evidence</div></div></>}
function App(){const [theme,setTheme]=useState('light'),[density,setDensity]=useState('compact'),[choice,setChoice]=useState('image'),[count,setCount]=useState(2),[open,setOpen]=useState(false);const menu=useRef(null);return <Surface theme={theme} density={density} variant="workbench">
<Button onClick={()=>setTheme(v=>v==='light'?'dark':'light')}>Theme</Button><Button onClick={()=>setDensity(v=>v==='compact'?'standard':'compact')}>Density</Button>
<ChoiceGroup label="Material side" value={choice} onValueChange={setChoice} choices={[{value:'image',label:'Image'},{value:'disabled',label:'Unavailable',disabled:true},{value:'source',label:'Source'}]}/>
<ChoiceGroup variant="filters" label="Feedback filters" value={choice} onValueChange={setChoice} choices={[{value:'image',label:'All',count:8},{value:'source',label:'Open',count:0}]}/>
<QueueItem selected title="A long queue subject" meta={<><span>FB-0248</span><time>Now</time></>} description="Target component" footer={<span>Author · tag · 2 replies</span>} />
<ObjectHeader variant="subject" title="A long feedback subject" eyebrow="FB-0248" menu={<Button>More</Button>} status={<StatusIndicator label="Open" tone="info"/>} metadata="Author · time · tag" actions={<Button>Report handling</Button>} />
<FieldGroup><FieldFrame orientation="responsive"><FieldLabel htmlFor="name">Name</FieldLabel><Input id="name" defaultValue="original name"/></FieldFrame></FieldGroup>
<output aria-label="Chosen side">{choice}</output><NumberStepper label="Depth" min={0} max={3} value={count} onValueChange={setCount}/>
<TreeRow label="Long component name" level={3} selected/><IconLink label="Download original" href="data:text/plain,original" download="original.txt">↓</IconLink>
<Button ref={menu}>Menu</Button><Popover triggerRef={menu} label="Actions" role="menu"><Button role="menuitem">First</Button><Button role="menuitem">Second</Button></Popover>
<Preview content={<><strong>Material facts</strong><span>Original identity</span></>}><button>Preview facts</button></Preview>
<Button onClick={()=>setOpen(true)} aria-haspopup="dialog">Open evidence</Button><div className="evidence-stage" style={{width:'100%',height:200}}><ResponsiveDisclosure title="Evidence" breakpoint="--hui-list-detail-breakpoint" measure="viewport" open={open} onOpenChange={setOpen}><Evidence/></ResponsiveDisclosure></div>
<DetailDisclosure label="Original value"><CodeBlock label="Original" value={'long value '.repeat(300)}/></DetailDisclosure>
<MediaReader toolbar={<Button>Capture scope</Button>} footer={<Button>Use original</Button>}><img alt="Original image" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='3000' height='2000'%3E%3C/svg%3E"/></MediaReader>
</Surface>}
const host=document.createElement('div');document.body.append(host);const shadow=host.attachShadow({mode:'closed'});window.shadow=shadow;installStyles(shadow);const mount=document.createElement('div');shadow.append(mount);createRoot(mount).render(<App/>);
`},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
const page=await browser.newPage({viewport:{width:1000,height:900}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
const find=async selector=>{await page.waitForFunction(selector=>!!window.shadow?.querySelector(selector),selector);return page.evaluateHandle(selector=>window.shadow.querySelector(selector),selector)};
const click=async selector=>{const node=await find(selector);await node.asElement().click()};
try{
 await page.setContent('<button id="outside">Outside host</button>');await page.addScriptTag({content:fixture.outputFiles[0].text});
 assert.equal(await (await find('.hui-field')).evaluate(n=>getComputedStyle(n).display),'flex');
 const first=await find('[role="radio"][aria-checked="true"]');await first.evaluate(n=>n.focus());await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>window.shadow.querySelector('output').textContent),'source');await page.keyboard.press('Home');assert.equal(await page.evaluate(()=>window.shadow.querySelector('output').textContent),'image');
 const filters=await find('[role="radiogroup"][data-variant="filters"]');assert.equal(await filters.evaluate(n=>n.querySelectorAll('.hui-choice-count').length),2);assert.equal(await filters.evaluate(n=>n.querySelectorAll('.hui-choice-count')[1].textContent),'0');
 const queue=await find('.hui-queue-item');assert.equal(await queue.evaluate(n=>n.querySelectorAll(':scope > .hui-queue-item-footer').length),1);assert.equal(await queue.evaluate(n=>n.getAttribute('aria-pressed')),'true');
 const subject=await find('.hui-object-header[data-variant="subject"]');assert.equal(await subject.evaluate(n=>n.querySelectorAll('.hui-object-metadata').length),1);assert.equal(await subject.evaluate(n=>n.querySelector('.hui-object-identity .hui-button').textContent),'More');
 await click('[aria-label="增加"]');assert.equal(await page.evaluate(()=>window.shadow.querySelector('input[aria-label="Depth"]').value),'3');assert(await page.evaluate(()=>window.shadow.querySelector('[aria-label="增加"]').disabled));await click('[aria-label="减少"]');
 const tree=await find('.hui-tree-row');assert.equal(await tree.evaluate(n=>n.getAttribute('aria-pressed')),'true');assert.equal(await tree.evaluate(n=>n.getAttribute('role')),null);assert.equal(await tree.evaluate(n=>getComputedStyle(n).paddingInlineStart),'56px');
 const evidence=await find('input[aria-label="Evidence draft"]');await evidence.evaluate(n=>{window.evidence=n;n.value='retained draft';window.shadow.querySelector('.scroll-reader').scrollTop=170});
 await click('.hui-root > .hui-button:first-child');await click('.hui-root > .hui-button:nth-child(2)');assert.equal(await evidence.evaluate(n=>n.value),'retained draft');
 await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>window.shadow.querySelector('.hui-responsive-disclosure').dataset.compact==='true');assert.equal(await (await find('.hui-field')).evaluate(n=>getComputedStyle(n).display),'grid');await click('[aria-haspopup="dialog"]:not([aria-controls])');
 await page.waitForFunction(()=>window.shadow.querySelector('.hui-responsive-disclosure dialog').matches(':modal'));assert.equal(await page.evaluate(()=>window.evidence===window.shadow.querySelector('input[aria-label="Evidence draft"]')),true);assert.equal(await evidence.evaluate(n=>n.value),'retained draft');
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!window.shadow.querySelector('.hui-responsive-disclosure dialog').open);assert.equal(await page.evaluate(()=>window.shadow.activeElement.textContent),'Open evidence');
 await page.setViewportSize({width:1000,height:900});await page.waitForFunction(()=>window.shadow.querySelector('.hui-responsive-disclosure dialog').dataset.mode==='inline');assert.deepEqual(await page.evaluate(()=>({mounts:window.state.mounts,unmounts:window.state.unmounts,same:window.evidence===window.shadow.querySelector('input[aria-label="Evidence draft"]'),scroll:window.shadow.querySelector('.scroll-reader').scrollTop})),{mounts:1,unmounts:0,same:true,scroll:170});
 await (await find('[aria-haspopup="menu"]')).evaluate(n=>n.focus());await page.keyboard.press('ArrowDown');await page.waitForFunction(()=>window.shadow.querySelector('.hui-popover').matches(':popover-open'));assert.equal(await page.evaluate(()=>window.shadow.activeElement.textContent),'First');await page.keyboard.press('End');assert.equal(await page.evaluate(()=>window.shadow.activeElement.textContent),'Second');await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>window.shadow.activeElement.textContent),'Menu');
 await (await find('button[title=""]:not([class])')).evaluate(n=>n.focus());await page.waitForFunction(()=>window.shadow.querySelector('.hui-preview'));const preview=await page.evaluate(()=>{const n=window.shadow.querySelector('.hui-preview'),s=getComputedStyle(n);return{font:s.fontSize,bg:s.backgroundColor,color:s.color,local:!!n.closest('.hui-root'),text:n.textContent}});assert.equal(preview.font,'12px');assert(preview.local);assert.notEqual(preview.bg,'rgba(0, 0, 0, 0)');assert(preview.text.includes('Original identity'));await page.keyboard.press('Escape');
 await click('.hui-detail-trigger');await page.waitForFunction(()=>window.shadow.querySelector('.hui-detail-disclosure dialog').matches(':modal'));await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>window.shadow.activeElement.className),'hui-detail-trigger');
 assert.equal(await (await find('a[download]')).evaluate(n=>n.title),'');assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks:['radio keyboard skips disabled','bounded stepper','tree selection and indentation','theme-density draft continuity','wide-narrow-wide same reader and scroll','native popover in closed root','rich preview semantics','detail focus return','native download link','responsive field container'],preview}));
}finally{await browser.close()}
