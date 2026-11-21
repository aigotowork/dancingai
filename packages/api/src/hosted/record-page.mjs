/** @aiPurpose Render the credential-gated saved-record shell with an endpoint-specific reader asset. */
export function renderRecordPage({endpoint, readerPath = '/hosted-assets/reader.mjs'} = {}) {
  const bootstrap = JSON.stringify({endpoint}).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Saved record · Feedback & Inspection</title>
<style>body{font:16px/1.6 system-ui;max-width:850px;margin:40px auto;padding:0 20px;color:#18252b}input,button{font:inherit;padding:8px;margin:4px}input{width:min(90%,480px)}article{border-top:1px solid #ccd5d9;padding:16px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere}img{display:block;max-width:100%;height:auto}small{color:#50606b}a{color:#1657a6}</style>
<h1 id="title">Saved record</h1><p id="identity"></p><p>This Server keeps Feedback and Inspection records in their original domains. Sign in with a project credential to read this record and its attached images.</p>
<p>Enter your project token once. This browser saves it for this Server and project and reads automatically on reload. Use Clear to remove it.</p>
<form id="access"><label>Project token <input id="credential" type="password" autocomplete="off" required></label><button>Save token and read</button></form><button id="change" type="button">Change token</button><button id="retry" type="button">Retry</button><button id="clear" type="button">Clear access and content</button>
<button id="copy" type="button" disabled>Copy saved record</button><p id="status" role="status"></p><main id="record"></main><script type="application/json" id="inspection-saved-reader">${bootstrap}</script><script type="module" src="${readerPath}"></script></html>`;
}

/** @aiPurpose Preserve the root hosted reader contract for the existing central profile. */
export const recordPage = renderRecordPage();
