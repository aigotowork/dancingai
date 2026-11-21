import {chromium} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const result=[];
try{for(const route of ['candidate','reference']){const page=await browser.newPage();await page.goto('http://127.0.0.1:6212/'+route+'?disclosure=create');await page.locator('[data-ui-block="feedback-create-dialog"][open]').waitFor();result.push({route,prepared:true});await page.close();}}finally{await browser.close();await writeFile('workbench/feedback-preview/evidence/create-preparation.json',JSON.stringify(result,null,2));}console.log(result);
