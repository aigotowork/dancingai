/** Real Chromium checks for the public imperative presentation adapter. */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const output = await build({stdin: {contents: "import * as dom from './dist/dom/index.js'; import {installStyles} from './dist/styles/install.js'; window.testUi={...dom,installStyles};",resolveDir: new URL('../',import.meta.url).pathname},bundle:true,write:false,format:'iife'});
assert.doesNotMatch(output.outputFiles[0].text, /react\/|react-dom|createRoot/);
const browser = await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try {
  const page = await browser.newPage(); await page.setContent('<main id="outside"><button>Outside</button></main>');
  await page.addScriptTag({content:output.outputFiles[0].text});
  await page.evaluate(()=>{
    const ui=window.testUi;const host=document.createElement('div');document.body.append(host);const root=host.attachShadow({mode:'open'});ui.installStyles(root);
    const surface=ui.createSurface(document,{density:'compact'});root.append(surface);
    window.clicked=0;const button=ui.createButton(document,{label:'Save',pending:true,onClick:()=>window.clicked++});surface.append(button);
    const textarea=ui.createTextarea(document,{label:'Body'});surface.append(textarea);
    const disclosure=ui.createDisclosure(document,{summary:'Details'});disclosure.content.textContent='Original details';surface.append(disclosure.element);
    const plain=ui.createDisclosure(document,{summary:'Plain details',variant:'plain'});plain.content.textContent='Plain content';surface.append(plain.element);
    surface.append(ui.createBadge(document,{text:'Runtime'}));
    const a=document.createElement('input');a.value='preserved';a.setAttribute('aria-label','Panel A input');
    const b=document.createElement('div');b.textContent='Panel B';
    const tabs=ui.createTabs(document,{label:'Details tabs',value:'a',items:[{value:'a',label:'Overview',content:a},{value:'disabled',label:'Disabled',content:document.createTextNode('hidden'),disabled:true},{value:'b',label:'Source',content:b}],onValueChange:value=>window.selected=value});surface.append(tabs.element);
    window.button=button;window.tabs=tabs;
  });
  await page.getByRole('button',{name:'Save'}).focus(); await page.keyboard.press('Enter'); assert.equal(await page.evaluate(()=>window.clicked),0);
  await page.evaluate(()=>window.testUi.setButtonState(window.button,{pending:false}));await page.getByRole('button',{name:'Save'}).click();assert.equal(await page.evaluate(()=>window.clicked),1);
  await page.getByRole('tab',{name:'Overview'}).focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByRole('tab',{name:'Source'}).evaluate(node=>node===node.getRootNode().activeElement),true);
  assert.equal(await page.getByRole('tab',{name:'Overview'}).getAttribute('aria-selected'),'true');
  await page.keyboard.press('Enter');assert.equal(await page.getByRole('tab',{name:'Source'}).getAttribute('aria-selected'),'true');
  assert.equal(await page.getByLabel('Panel A input').isVisible(),false);
  await page.keyboard.press('Home');await page.keyboard.press('Enter');assert.equal(await page.getByLabel('Panel A input').inputValue(),'preserved');
  await page.getByText('Details',{exact:true}).click();assert.equal(await page.getByText('Original details').isVisible(),true);
  const styles=await page.getByRole('button',{name:'Save'}).evaluate(node=>({height:node.getBoundingClientRect().height,font:getComputedStyle(node).fontSize,border:getComputedStyle(node).borderRadius}));
  assert.ok(styles.height>=28);assert.equal(styles.font,'14px');assert.notEqual(styles.border,'0px');
  const borders=await page.getByText('Plain details',{exact:true}).evaluate(summary=>({plain:getComputedStyle(summary.parentElement).borderTopWidth,regular:getComputedStyle(summary.parentElement.previousElementSibling).borderTopWidth}));
  assert.equal(borders.plain,'0px');assert.equal(borders.regular,'1px');
  console.log(JSON.stringify({passed:true,pendingKeyboard:true,manualTabs:true,disabledSkip:true,preservedPanel:true,publicStyles:styles,noReact:true}));
} finally {await browser.close();}
