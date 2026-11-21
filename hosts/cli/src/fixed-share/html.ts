/** @aiPurpose Render independently readable fixed feedback, escaped source text and verified embedded attachments. */
import {createHash} from 'node:crypto';
import {fixedShareBrowser} from './browser.js';
import type {FixedFeedbackShareRead, FixedFeedbackRead} from '@dancingai/feedback/model/sharing';

type Asset = {id: string; ok: true; bytes: Uint8Array} | {id: string; ok: false; error: {message: string}};
const escape = (value: unknown) => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]!));
const detail = (label: string, value: unknown) => `<details><summary>${escape(label)}</summary><pre>${escape(JSON.stringify(value, null, 2))}</pre></details>`;
function record(read: FixedFeedbackRead): string {
  if (read.state === 'unavailable') return `<p class="gap">Unavailable: ${escape(read.address)} — ${escape(read.reason)}</p>`;
  const doc = read.state === 'valid' ? read.record : read.document;
  return `<p>${escape(doc.address)} · ${escape(read.state)}</p><pre class="body">${escape(doc.content)}</pre>${detail('Saved metadata and target references', doc.metadata)}`;
}
/** @aiPurpose Produce script-free offline HTML from verified public reader results. @aiUsage Assets must come from readAsset for this exact manifest digest; source references remain inert text. */
export function renderFixedShare(selected: FixedFeedbackShareRead, assets: Asset[]): string {
  const {share} = selected, {content} = share;
  const hasGap = (address: string | undefined) => content.coverage.gaps.some(gap => gap.address === address);
  const materials = content.resources.map(resource => {
    const state = resource.content;
    const asset = state.state === 'copied' ? assets.find(asset => asset.id === state.asset) : undefined;
    let view;
    if (state.state === 'external') view = `<p class="gap">External reference; bytes were not collected: ${escape(state.uri)}</p>`;
    else if (state.state === 'unavailable') view = `<p class="gap">Unavailable: ${escape(state.reason)}</p>`;
    else if (!asset?.ok) view = `<p class="gap">Fixed attachment unavailable: ${escape(asset && !asset.ok ? asset.error.message : 'No verified bytes')}</p>`;
    else {
      const declaredMime = resource.record?.metadata.mediaType;
      const mime = typeof declaredMime === 'string' ? declaredMime : 'application/octet-stream';
      const name = resource.record?.metadata.name ?? 'attachment';
      const base64 = Buffer.from(asset.bytes).toString('base64');
      view = `<p><a download="${escape(name)}" href="data:application/octet-stream;base64,${base64}">Save ${escape(name)} (${asset.bytes.byteLength} bytes)</a></p>`;
      if (['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(mime)) view += `<img alt="${escape(name)}" src="data:${mime};base64,${base64}">`;
      else if (mime.startsWith('text/')) view += `<pre>${escape(new TextDecoder().decode(asset.bytes))}</pre>`;
    }
    return `<article class="material filter-item" data-kind="materials" data-gap="${state.state !== 'copied' || !asset?.ok}"><h3>${escape(resource.ref)}</h3><p>Attached to ${escape(resource.owner)}</p>${view}${detail('Saved attachment facts', resource)}</article>`;
  }).join('');
  const complete = content.coverage.complete && assets.every(asset => asset.ok);
  const scriptHash = createHash('sha256').update(fixedShareBrowser).digest('base64');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'sha256-${scriptHash}'; base-uri 'none'; form-action 'none'"><title>${escape(share.title)} — Fixed feedback</title><style>
  :root{font:16px/1.6 system-ui,sans-serif;color:#172033;background:#f4f6f8}body{max-width:1000px;margin:auto;padding:32px}header,article,section{background:white;border:1px solid #dce1e8;border-radius:10px;padding:24px;margin:20px 0}h1,h2,h3{line-height:1.3}a{color:#1455a4}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.6 ui-monospace,monospace}.body{font:inherit}.gap{border-left:4px solid #b46d12;padding-left:12px;color:#75460b}summary{cursor:pointer}img{max-width:100%;height:auto}nav{display:flex;gap:18px;flex-wrap:wrap}p{overflow-wrap:anywhere}.filters{display:flex;gap:14px;align-items:end;flex-wrap:wrap}.filters label{display:grid;gap:4px}.filters input,.filters select,.filters button{font:inherit;padding:6px;border:1px solid #aab3c1;border-radius:4px}.filters .check{display:flex;align-items:center}button{cursor:pointer}[hidden]{display:none!important}@media(max-width:600px){body{padding:12px}header,article,section{padding:16px}}
  </style></head><body><header><p>Fixed feedback · independently readable</p><h1>${escape(share.title)}</h1><p>${escape(share.createdAt)}${share.author ? ` · ${escape(share.author)}` : ''}</p><p id="coverage">${complete ? 'Selected coverage complete' : 'Partial coverage — review the gaps and attachment availability'}</p><nav><a href="#members">Feedback (${content.members.length})</a><a href="#discussion">Replies</a><a href="#materials">Materials (${content.resources.length})</a><a href="#provenance">Original scope</a></nav></header>
  <section aria-label="Filter saved content"><div class="filters"><label>Search full saved content<input id="search" type="search" placeholder="Text, target or saved metadata"></label><label>Show<select id="kind"><option value="all">All content</option><option value="feedback">Feedback</option><option value="replies">Replies</option><option value="materials">Resources</option></select></label><label class="check"><input id="gaps" type="checkbox"> Gaps only</label><button id="reset" type="button">Reset</button></div><p id="matches" role="status"></p><p id="empty" hidden>No saved entries match these filters.</p><noscript>Filtering needs JavaScript; all fixed content remains readable below.</noscript></section>
  ${content.review ? `<section><h2>Original round</h2>${record(content.review)}</section>` : ''}
  <section id="members"><h2>Selected feedback</h2>${content.members.map(member => `<article class="filter-item" data-kind="feedback" data-gap="${member.read.state !== 'valid' || hasGap(member.address)}" id="member-${member.position}"><h3>${member.position + 1}. ${escape(member.ref)}</h3>${record(member.read)}</article>`).join('')}</section>
  <section id="discussion"><h2>Saved replies</h2>${content.discussions.map(discussion => `<article class="filter-item" data-kind="replies" data-gap="${!discussion.complete}"><h3>${escape(discussion.owner)}</h3><p>${discussion.complete ? 'Scoped reply coverage complete' : 'Partial reply coverage'}</p>${discussion.responses.map(record).join('') || '<p>No saved replies in this scope.</p>'}${detail('Original reply discovery scope', discussion.evidence)}</article>`).join('')}</section>
  <section id="materials"><h2>Saved materials</h2>${materials || '<p>No attachments selected.</p>'}</section><section id="provenance"><h2>Original scope and gaps</h2><p>Targets and external links are references. This document does not read current source files or establish a current human decision.</p>${detail('Coverage', content.coverage)}${detail('Original selection', content.selection)}${detail('Fixed identity', {digest: selected.digest, version: share.version, source: share.source})}</section><script>${fixedShareBrowser}</script></body></html>`;
}
