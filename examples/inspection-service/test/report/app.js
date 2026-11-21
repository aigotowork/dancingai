const $=id=>document.getElementById(id);
const labels={passed:'通过',failed:'失败',timedOut:'超时',interrupted:'中断','not-run':'未运行',running:'运行中',skipped:'跳过'};
const catalog=await fetch('/scenarios/catalog.json').then(r=>r.json());
const history=await fetch('/scenarios/history.json').then(r=>r.json());
let run,selected=catalog[0].id,stepIndex=0;
function node(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function link(text,href){const n=node('a',text);n.href=href;return n;}
for(const item of history.runs){const option=node('option',`${labels[item.status]??item.status} · ${item.startedAt} · ${item.baseURL}`);option.value=item.id;$('runs').append(option);}
function render(){
 $('scenarios').replaceChildren();for(const scenario of catalog){const result=run?.scenarios.find(s=>s.id===scenario.id);const b=node('button',`${scenario.title} · ${labels[result?.status??'not-run']??result?.status}`);b.setAttribute('aria-current',String(selected===scenario.id));b.onclick=()=>{selected=scenario.id;stepIndex=0;render();};$('scenarios').append(b);}
 const spec=catalog.find(s=>s.id===selected),result=run?.scenarios.find(s=>s.id===selected),detail=$('detail');detail.replaceChildren();
 const card=node('section',undefined,'card');card.append(node('h2',spec.title),node('p',spec.goal),node('p',spec.preparation,'meta'),node('p',spec.writes,'meta'));
 if(result?.facts?.management){if(run.data?.kind==='isolated')card.append(node('p','本次使用隔离服务，结束后服务已关闭；反馈 ID：'+result.facts.feedbackId,'meta'));else card.append(link('打开本次保存的后台记录 ↗',result.facts.management));}
 if(result?.failures?.length)card.append(node('pre',result.failures.join('\n'),'failed'));detail.append(card);
 const steps=node('div',undefined,'steps');spec.steps.forEach((step,i)=>{const actual=result?.checkpoints?.find(s=>s.id===step.id);const b=node('button',`${i+1}. ${step.title} · ${labels[actual?.status??'not-run']??actual?.status}`);b.setAttribute('aria-current',String(i===stepIndex));b.onclick=()=>{stepIndex=i;render();};steps.append(b);});detail.append(steps);
 const step=spec.steps[stepIndex],actual=result?.checkpoints?.find(s=>s.id===step.id),section=node('section',undefined,'card');section.append(node('h3',step.title));const dl=node('dl');
 for(const [name,value]of [['操作',step.action],['预期',step.expected],['实际',actual?`${labels[actual.status]??actual.status} · ${actual.finishedAt??''}${actual.error?'\n'+actual.error:''}`:'本步骤尚无实际运行记录。']])dl.append(node('dt',name),node('dd',value));section.append(dl);
 if(actual?.screenshot){const src=`/scenarios/runs/${encodeURIComponent(run.id)}/${actual.screenshot.split('/').map(encodeURIComponent).join('/')}`;section.append(link('查看原始截图 ↗',src));const img=node('img');img.src=src;img.alt=step.title+'实际截图';section.append(img);}
 if(actual?.observation){const more=node('details');more.append(node('summary','页面状态与控件观测'),node('pre',JSON.stringify(actual.observation,null,2)));section.append(more);}detail.append(section);
 if(result){const more=node('details',undefined,'card');more.append(node('summary','本场景事实、请求与错误'),node('pre',JSON.stringify({facts:result.facts,errors:result.errors,effects:result.effects},null,2)));detail.append(more);}
}
async function load(id){run=id?await fetch(`/scenarios/runs/${encodeURIComponent(id)}/report.json`).then(r=>{if(!r.ok)throw Error('无法读取运行记录');return r.json();}):undefined;$('summary').replaceChildren();if(run){if(run.runnerError)$('summary').append(node('pre',run.runnerError,'failed'));$('summary').append(node('span',`${labels[run.status]??run.status} · ${run.baseURL} · ${run.startedAt} `,run.status),link('Playwright 完整报告 ↗',`/scenarios/runs/${encodeURIComponent(id)}/playwright/index.html`));}else $('summary').textContent='操作指南展示预期流程；只有真实运行才会显示通过和截图。';render();}
$('runs').onchange=()=>{const url=new URL(location.href);if($('runs').value)url.searchParams.set('run',$('runs').value);else url.searchParams.delete('run');window.history.replaceState?.({},'',url);load($('runs').value).catch(e=>$('summary').textContent=String(e));};
// Browser history and run index are deliberately separate objects.
const requested=new URL(location.href).searchParams.get('run')??history.runs[0]?.id??'';$('runs').value=requested;await load(requested);
