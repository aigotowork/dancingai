/** Small runtime probe used before the focused flow verification. */
import {chromium} from '@playwright/test';
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
try{const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',error=>console.error('PAGE',String(error)));await page.goto(process.argv[2]??'http://127.0.0.1:6212/candidate');await page.waitForSelector('[data-ui-block="feedback-subject"] h2');console.log(await page.locator('body').innerText());console.log('SNAPSHOT',await page.evaluate(()=>window.__feedbackPreview?.snapshot()));await page.screenshot({path:'/tmp/feedback-preview-initial.png'});}finally{await browser.close();}
