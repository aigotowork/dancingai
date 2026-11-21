import {createFeedbackClient} from './client.mjs';
const bootstrap = JSON.parse(document.querySelector('#inspection-saved-reader')?.textContent || '{}');
const endpoint = new URL(bootstrap.endpoint || location.origin + '/');
const recordsPath = endpoint.pathname + 'records/';
const relativePath = location.pathname.startsWith(recordsPath) ? location.pathname.slice(recordsPath.length) : '';
const parts = relativePath.split('/').filter(Boolean).map(decodeURIComponent);
const [domain, projectId, ...identity] = parts;
const main = document.querySelector('#record'); const status = document.querySelector('#status');
document.querySelector('#title').textContent = domain === 'feedback' ? 'Feedback record' : 'Inspection Issue';
document.querySelector('#identity').textContent = [projectId, ...identity].join(' · ');
let bearer = ''; let generation = 0; let handoff = ''; const objectUrls = [];
const tokenKey = `dancingai:token:${endpoint.href}:${projectId}`;
const form = document.querySelector('#access');
const savedToken = () => {try {return localStorage.getItem(tokenKey) || '';} catch {return '';}};
function forget(token) {try {if (token === undefined || savedToken() === token) localStorage.removeItem(tokenKey);} catch {}}
function clear() {bearer = ''; handoff = ''; generation++; document.querySelector('#copy').disabled = true; document.querySelector('#credential').value = ''; main.replaceChildren(); status.textContent = ''; objectUrls.splice(0).forEach(URL.revokeObjectURL);}
document.querySelector('#copy').onclick = async () => {try {await navigator.clipboard.writeText(handoff); status.textContent = 'Copied original text and Server link. The recipient signs in separately.';} catch {status.textContent = 'Clipboard unavailable. Select the visible text and copy the Server address.';}};
document.querySelector('#clear').onclick = () => {forget(); clear(); form.hidden = false; status.textContent = 'Saved token and content cleared.';};
document.querySelector('#change').onclick = () => {clear(); form.hidden = false; document.querySelector('#credential').focus();};
document.querySelector('#retry').onclick = () => {const token = bearer || savedToken(); if (token) void read(token); else form.hidden = false;};
addEventListener('pagehide', clear);
addEventListener('storage', event => {if (event.key === tokenKey) {clear(); form.hidden = !event.newValue; if (event.newValue) void read(event.newValue); else form.hidden = false;}});
function accessFailure(code, token) {
  if (['unauthenticated', 'expired', 'forbidden'].includes(code)) {
    forget(token); bearer = ''; form.hidden = false;
    return Error('Token invalid, expired or not permitted for this project. Enter a replacement token.');
  }
  return Error('Server or record unavailable. Your saved token is retained; retry when ready.');
}
function text(parent, tag, value) {const node = document.createElement(tag); node.textContent = value; parent.append(node); return node;}
function details(parent, value) {const node = document.createElement('details'); text(node, 'summary', 'Original domain data'); text(node, 'pre', JSON.stringify(value, null, 2)); parent.append(node);}
async function attachment(parent, name, load, current) {
  try {
    const blob = await load(); if (current !== generation) return;
    const url = URL.createObjectURL(blob); objectUrls.push(url);
    if (['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(blob.type)) {const img = document.createElement('img'); img.src = url; img.alt = name; parent.append(img);}
    const link = document.createElement('a'); link.href = url; link.download = name; link.textContent = 'Download ' + name; parent.append(link);
  } catch {if (current === generation) text(parent, 'p', 'Attachment unavailable or access expired.');}
}
form.onsubmit = event => {
  event.preventDefault(); const entered = document.querySelector('#credential').value.trim();
  if (!entered) return;
  try {localStorage.setItem(tokenKey, entered);} catch {status.textContent = 'Browser storage unavailable; token will be used for this page only.';}
  void read(entered);
};
async function read(entered) {
  clear(); bearer = entered; form.hidden = true;
  const current = generation;
  status.textContent = 'Reading…';
  try {
    if (domain === 'feedback') {
      const client = createFeedbackClient({endpoint: endpoint.href, projectId, bearer: () => entered});
      const response = await client.call('discussion', {address: identity[0], limit: 100}, crypto.randomUUID());
      if (current !== generation) return;
      if (response.state !== 'returned') throw accessFailure(response.code, entered);
      const result = response.result;
      const records = [...(result.record.items ?? []), ...(result.responses.items ?? []).map(item => item.read)];
      const copy = ['Feedback', 'Project: ' + projectId, 'Record: ' + identity[0], 'Server: ' + location.origin + location.pathname, 'Read the record and attached resources at this link with separate project authentication.'];
      for (const read of records) {
        const article = document.createElement('article'); main.append(article);
        if (read.state !== 'valid') {text(article, 'p', 'Record unavailable or invalid.'); details(article, read); continue;}
        const record = read.record;
        copy.push('', [record.metadata.author, record.metadata.status].filter(Boolean).join(' · '), record.content);
        text(article, 'h2', record.metadata.description || (record.metadata.schema === 'feedback-response' ? 'Reply' : 'Feedback'));
        text(article, 'small', [record.metadata.author, record.metadata.created_at, record.metadata.status].filter(Boolean).join(' · '));
        text(article, 'pre', record.content); details(article, record);
        const links = await client.call('resources', {address: record.address}, crypto.randomUUID());
        if (current !== generation) return;
        if (links.state === 'returned' && links.result.ok) for (const item of links.result.value.items) {
          if (!item.resource || !item.address) {text(article, 'p', 'Attachment reference unavailable.'); continue;}
          copy.push('Resource: ' + item.address + ' (' + (item.resource.record.metadata.name || 'attachment') + ')');
          if (item.resource.location.kind === 'uri') {text(article, 'p', 'External resource (not fetched): ' + item.resource.location.uri); continue;}
          await attachment(article, item.resource.record.metadata.name || 'resource', () => client.resource(record.address, item.address), current);
          if (current !== generation) return;
        }
      }
      if (current !== generation) return;
      details(main, result);
      handoff = copy.join('\n'); document.querySelector('#copy').disabled = !records.some(item => item.state === 'valid');
      status.textContent = records.length ? 'Current Feedback content. Coverage and missing references remain in original domain data.' : 'Record unavailable.';
    } else if (domain === 'inspection') {
      const path = endpoint.href + 'api/records/inspection/' + [projectId, ...identity].map(encodeURIComponent).join('/');
      const response = await fetch(path, {headers: {authorization: 'Bearer ' + entered}, redirect: 'error', signal: AbortSignal.timeout(15000)});
      if (current !== generation) return;
      if (!response.ok) throw accessFailure(response.status === 401 ? 'unauthenticated' : response.status === 403 ? 'forbidden' : 'unavailable', entered);
      const value = await response.json(); if (current !== generation) return;
      const issue = value.result.trace?.issue;
      if (!issue) {details(main, value); status.textContent = 'Issue unavailable.'; return;}
      text(main, 'h2', issue.component?.displayName || 'Inspection Issue');
      text(main, 'pre', issue.annotation?.text || issue.annotation?.content || '');
      details(main, value);
      handoff = ['Inspection Issue', 'Project: ' + projectId, 'Review: ' + identity[0], 'Runtime: ' + identity[1], 'Issue: ' + identity[2], issue.annotation?.content || '', 'Server: ' + location.origin + location.pathname, 'Original evidence and images require separate project authentication.'].join('\n');
      document.querySelector('#copy').disabled = false;
      const ids = new Set((issue.evidence?.screenshot?.references ?? []).map(image => image.id));
      for (const reference of issue.referenceImages ?? []) text(main, 'p', 'Reference image: ' + (reference.name || reference.id) + ' (original bytes unavailable through this hosted service).');
      for (const referenceId of ids) await attachment(main, referenceId + '.png', async () => {
        const image = await fetch(path + '?' + new URLSearchParams({referenceId}), {headers: {authorization: 'Bearer ' + bearer}, redirect: 'error'});
        if (!image.ok) throw Error(); return image.blob();
      }, current);
      if (current === generation) status.textContent = 'Original Inspection evidence and resolution. This is not a Feedback handling decision.';
    }
  } catch (error) {if (current === generation) status.textContent = error.message.startsWith('Token ') ? error.message : 'Server or record unavailable. Your saved token is retained; retry when ready.';}
}
const initialToken = savedToken();
if (initialToken) void read(initialToken);
