/** Reproduce the fixed 79-carrier files profile with missing membership and real nested replies. */
import {mkdir, writeFile, chmod} from 'node:fs/promises';
import {join, dirname, isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';

const root = process.argv[2];
if (!root || !isAbsolute(root) || !root.startsWith('/tmp/')) throw Error('Use a new absolute /tmp path');
await mkdir(root);
const data = join(root, 'data');
const spaceId = 'vale-files-profile';
const marker = {serverId: spaceId, spaceId};
const stamp = '2026-01-01T12:00:00.000Z';
const files = {};
async function put(path, doc) {
  const dest = join(data, path);
  await mkdir(dirname(dest), {recursive: true});
  const contents = typeof doc === 'string' ? doc : JSON.stringify(doc, null, 2) + '\n';
  await writeFile(dest, contents, {flag:'wx', mode:0o444});
  files[path] = createHash('sha256').update(contents).digest('hex');
}
const pad = n => String(n).padStart(2,'0');
const annotation = n => n < 8 ? `annotations/anno-${pad(n)}.yaml` :
  `annotations/area-${n%4}/batch-${n%3}/anno-${pad(n)}.yaml`;
const review = n => `annotations/conv-${pad(n)}.yaml`;
const reply = n => `annotations/replies/lane-${n%3}/resp-${pad(n)}.yaml`;
const feedbackId = annotation(0), conversationId = review(0);
const missing = 'annotations/area-0/missing-member.yaml';
const resource = 'annotations/materials/context.yaml';
const statuses = ['open','addressed','resolved','closed','open'];
const memberIds = [];
const common = {feedbackService:marker, created_at:stamp, author:'Synthetic reviewer'};
for (let i=0;i<40;i++) {
  const content = `Synthetic feedback ${pad(i)} — body for Workbench.` + (i===0 ? '\n\nSynthetic body marker: VALE-FILES-SUBJECT-00.' : '');
  await put(annotation(i), {...common, schema:'feedback-annotation', status:statuses[Math.floor(i/8)], title:`Synthetic feedback ${pad(i)}`,
    target:{kind:'file',ref:'source/sample.txt'}, ...(i===0 ? {resources:[resource],next_reply:9} : {}), content});
}
for (let i=0;i<8;i++) {
  const members = Array.from({length:5},(_,k)=>annotation(i+k*8));
  if(i===0) {members.splice(2,0,missing); memberIds.push(...members);}
  await put(review(i), {...common,schema:'feedback-review',conversation:{format:'feedback-conversation/1'},title:`Synthetic conversation ${pad(i)}`,members,content:''});
}
for (let i=0;i<30;i++) {
  const thread = annotation(i<8 ? 0 : 1+(i-8)%7);
  const parent = i>0&&i<8 ? reply(i-1) : thread;
  await put(reply(i), {...common,schema:'feedback-response',sequence:i<8?i+1:1+Math.floor((i-8)/7),thread,reply_to:parent,
    content:`Synthetic reply ${pad(i)}${i>0&&i<8?' to prior reply':''} — VALE-FILES-REPLY-${pad(i)}.`});
}
await put(resource,{...common,schema:'feedback-resource',name:'sample.txt',mediaType:'text/plain',location:{file:'source/sample.txt'},content:''});
await put('source/sample.txt','Synthetic source bytes for the files read profile.\n');
const fragment = extra => '#/feedback?'+new URLSearchParams({space:spaceId,...extra});
const manifest = {spaceId,feedbackId,conversationId,memberIds,missing,resource,replyIds:Array.from({length:8},(_,i)=>reply(i)),
  counts:{carriers:79,sourceFiles:1,ordinaryAnnotations:40,reviews:8,replies:30,resources:1},
  hashes:files, paths:{
    conversations:fragment({}), annotations:fragment({collection:'annotations'}),
    members:fragment({conversation:conversationId}), selected:fragment({conversation:conversationId,feedback:feedbackId}),
    direct:fragment({collection:'annotations',feedback:feedbackId})}};
await writeFile(join(root,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o444});
const dirs = new Set([root,data]);
for(const key of Object.keys(files)) for(let dir=dirname(join(data,key));dir!==root;dir=dirname(dir)) dirs.add(dir);
for(const dir of [...dirs].sort((a,b)=>b.length-a.length)) await chmod(dir,0o555);
console.log(join(root,'manifest.json'));
