/** Summarize paired timings without hiding error rows or dropping the slowest observations. */
import {readFile} from 'node:fs/promises';
const [path] = process.argv.slice(2);
if (!path) throw Error('Usage: node profile-report.mjs REPORT.json');
const {rows} = JSON.parse(await readFile(path,'utf8'));
const groups = new Map();
const errors = rows.filter(row=>row.error);
for (const {scenario,state,round,version,startupMs,startupToNavigationMs,marks,requests} of rows) {
  if (!marks) continue;
  const values = {};
  if (startupMs!==undefined) {
    values.startup = startupMs;
    if (startupToNavigationMs!==undefined && marks.queue!==undefined) values['startup to queue'] = startupToNavigationMs+marks.queue;
    if (startupToNavigationMs!==undefined && marks.subject!==undefined) values['startup to subject'] = startupToNavigationMs+marks.subject;
  }
  for (const [name,value] of Object.entries(marks)) values['visible '+name] = value;
  for (const {operation,elapsed} of requests) values['HTTP '+operation] = (values['HTTP '+operation] ?? 0)+elapsed;
  values['discovery count'] = requests.filter(x=>x.operation==='discovery').length;
  for (const [metric,value] of Object.entries(values)) {
    const key = [scenario,state,metric].join(' / ');
    const group = groups.get(key) ?? new Map();
    const pair = group.get(round) ?? {};
    pair[version] = value;
    group.set(round,pair);
    groups.set(key,group);
  }
}
const quantile = (series,p) => {
  const values = [...series].sort((a,b)=>a-b);
  if (p===.5 && values.length%2===0) return (values[values.length/2-1]+values[values.length/2])/2;
  return values[Math.ceil(values.length*p)-1];
};
const rounded = value => Math.round(value*100)/100;
const summary = {};
for (const [key,group] of groups) {
  const pairs = [...group.values()].filter(x=>x.baseline!==undefined&&x.candidate!==undefined);
  if (!pairs.length) continue;
  const b = pairs.map(x=>x.baseline), c = pairs.map(x=>x.candidate);
  const medB = quantile(b,.5), medC = quantile(c,.5);
  summary[key] = {n:pairs.length,median:[rounded(medB),rounded(medC)],p90:[rounded(quantile(b,.9)),rounded(quantile(c,.9))],
    improvement:medB ? rounded((medB-medC)/medB*100) : null,pairedMedianMs:rounded(quantile(pairs.map(x=>x.baseline-x.candidate),.5))};
}
console.log(JSON.stringify({errors,summary},null,2));
