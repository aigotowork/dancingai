import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, writeFile, lstat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [artifactArg, outputArg] = process.argv.slice(2);
assert(artifactArg && outputArg, "Usage: verify-ui.mjs ARTIFACT_ROOT NEW_UI_EVIDENCE_ROOT");
const artifacts = resolve(artifactArg), output = resolve(outputArg);
assert.match(output, /^\/(?:private\/)?tmp\/icomment-offline-packet-review-toto-[^/]+\//);
await mkdir(output, { mode: 0o700 }); assert.equal((await lstat(output)).uid, process.getuid());
const profile = join(output, "chrome-profile");
const executable = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const args = ["--headless=new", "--remote-debugging-pipe", "--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync",
  "--disable-background-networking", "--disable-default-apps", "--disable-component-update", "--disable-breakpad", "--disable-crash-reporter", "--metrics-recording-only",
  "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND", "--password-store=basic", "--use-mock-keychain", "about:blank"];
const browser = spawn(executable, args, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"], detached: true });
const exited = new Promise(resolveExit => browser.once("exit", (code, signal) => resolveExit({ code, signal })));
const pending = new Map(), events = [], requests = [], exceptions = [], checks = [];
let nextId = 0, buffer = Buffer.alloc(0), stderr = "", session;
browser.stderr.on("data", chunk => { stderr += chunk; });
browser.stdio[4].on("data", chunk => {
  buffer = Buffer.concat([buffer, chunk]);
  let end;
  while ((end = buffer.indexOf(0)) >= 0) {
    const message = JSON.parse(buffer.subarray(0,end).toString()); buffer = buffer.subarray(end+1);
    if (message.id) { const request = pending.get(message.id); if (request) { pending.delete(message.id); clearTimeout(request.timer); message.error ? request.reject(new Error(JSON.stringify(message.error))) : request.resolve(message.result); } }
    else {
      if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
      if (message.method === "Runtime.exceptionThrown") exceptions.push(message.params.exceptionDetails);
      for (const event of [...events]) if (event.method === message.method && event.session === message.sessionId) { events.splice(events.indexOf(event),1); clearTimeout(event.timer); event.resolve(message.params); }
    }
  }
});
function send(method, params = {}, target = session) {
  const id = ++nextId;
  return new Promise((resolveSend,reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error("CDP timeout: " + method)); }, 10000);
    pending.set(id,{resolve:resolveSend,reject,timer});
    browser.stdio[3].write(JSON.stringify({ id, method, params, ...(target ? {sessionId:target}: {}) }) + String.fromCharCode(0));
  });
}
function event(method) { return new Promise((resolveEvent,reject) => { const entry = { method, session, resolve:resolveEvent, timer:setTimeout(() => reject(new Error("Missing event: " + method)),10000) }; events.push(entry); }); }
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue:true, awaitPromise:true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function open(name) { const loaded = event("Page.loadEventFired"); await send("Page.navigate",{url:pathToFileURL(join(artifacts,name+".html")).href}); await loaded; }
async function click(selector) {
  const position = await evaluate("(()=>{const r=document.querySelector(" + JSON.stringify(selector) + ").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  for (const type of ["mousePressed","mouseReleased"]) await send("Input.dispatchMouseEvent",{type,...position,button:"left",clickCount:1});
}
async function key(key,code=key) { for (const type of ["keyDown","keyUp"]) await send("Input.dispatchKeyEvent",{type,key,code,windowsVirtualKeyCode:({Tab:9,Enter:13,ArrowDown:40,Escape:27})[key], ...(type === "keyDown" && key === "Enter" ? {text:"\r",unmodifiedText:"\r"} : {})}); }
const text = selector => evaluate("document.querySelector(" + JSON.stringify(selector) + ").innerText");
const count = () => evaluate("document.querySelectorAll('#items button').length");
let failure, version, native, close;
try {
  version = await send("Browser.getVersion",{},undefined);
  native = spawnSync("ps",["-ww","-p",String(browser.pid),"-o","pid=,ppid=,pgid=,command="],{encoding:"utf8"}).stdout.trim();
  const target = await send("Target.createTarget",{url:"about:blank"},undefined);
  session = (await send("Target.attachToTarget",{targetId:target.targetId,flatten:true},undefined)).sessionId;
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride",{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await open("normal"); assert.equal(await count(),2); assert.match(await text("#detail"),/Alpha historical body/);
  assert.match(await text("#detail"),/body-1-v1/); assert.match(await text("#detail"),/evidence-revision-1-0/);
  assert.equal(await evaluate("globalThis.packetAttack === undefined && document.querySelectorAll('img').length === 0"),true);
  await click('#items button[data-index="1"]'); assert.match(await text("#detail"),/Beta second resource/); checks.push("mouse item navigation and frozen identities");
  await click("#search"); await send("Input.insertText",{text:"no-such-result"}); assert.equal(await count(),0); assert.match(await text("#detail"),/没有匹配条目/);
  await click("#reset"); assert.equal(await count(),2); assert.equal(await evaluate("document.activeElement.id"),"search");
  await send("Input.insertText",{text:"evidence-revision-2-0"}); assert.equal(await count(),1); assert.match(await text("#detail"),/Beta/); checks.push("search evidence identity, empty result, reset focus");
  await click("#reset"); await key("Tab"); assert.equal(await evaluate("document.activeElement.id"),"resource");
  await evaluate("document.querySelector('#resource').value='resource-1';document.querySelector('#resource').dispatchEvent(new Event('change',{bubbles:true}))");
  assert.equal(await count(),1); checks.push("keyboard Tab focus and native resource select change event");
  await click("#reset"); await evaluate("document.querySelectorAll('#items button')[1].focus()");
  await key("Enter"); assert.match(await text("#detail"),/Beta/); checks.push("keyboard activation");
  const wide = await send("Page.captureScreenshot",{format:"png"}); await writeFile(join(output,"wide.png"),Buffer.from(wide.data,"base64"));
  await open("partial"); assert.equal(await count(),3);
  for (const gap of ["captured-missing","unavailable","forbidden","read-failed","external-unarchived"]) assert.match(await text("#detail"),new RegExp(gap));
  await click('#items button[data-index="1"]'); assert.match(await text("#detail"),/packet-expired/); assert.match(await text("#detail"),/annotation-unavailable/);
  assert.match(await text("#detail"),/offline-gap-revision/); checks.push("partial evidence distinctions and original gap slot identity");
  await evaluate("document.querySelector('#state').value='gaps';document.querySelector('#state').dispatchEvent(new Event('change',{bubbles:true}))"); assert.equal(await count(),2);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#items button')).map(b=>b.dataset.index)"),["0","1"]); checks.push("gap filter preserves original slot order");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"),true);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.workspace')).gridTemplateColumns.split(' ').length"),1);
  await evaluate("document.querySelector('#detail').scrollIntoView()");
  const narrow = await send("Page.captureScreenshot",{format:"png"}); await writeFile(join(output,"narrow.png"),Buffer.from(narrow.data,"base64"));
  checks.push("390px narrow single-column layout and no horizontal overflow");
  await open("empty"); assert.equal(await count(),0); assert.match(await text("#detail"),/没有条目/); checks.push("verified empty Packet");
  assert.equal(exceptions.length,0,JSON.stringify(exceptions));
  assert(requests.every(url=>url.startsWith("file:")),JSON.stringify(requests)); checks.push("no page network request or executable bundle text");
} catch(error) { failure = error.stack; }
finally {
  for (const entry of events) clearTimeout(entry.timer);
  try { await send("Browser.close",{},undefined); } catch {}
  const kill = setTimeout(()=>{ try { process.kill(-browser.pid,"SIGTERM"); } catch {} },5000);
  close = await exited; clearTimeout(kill);
  for(const request of pending.values()) clearTimeout(request.timer);
  await writeFile(join(output,"ui-evidence.json"),JSON.stringify({layer:"installed Chrome headless real DOM/CSS/Input events over anonymous CDP pipe; no HTTP listener/server/extension",version,native,pid:browser.pid,args,profile,checks,requests,exceptions,close,failure,stderr},null,2));
}
if(failure) throw new Error(failure);
console.log(JSON.stringify({ok:true,checks:checks.length,output,pid:browser.pid,closed:close}));
