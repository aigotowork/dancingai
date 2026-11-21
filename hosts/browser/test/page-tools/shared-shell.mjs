import assert from 'node:assert/strict';

/** Read the original closed shell via DevTools; all actions remain real mouse input. */
export async function observeSharedShell(page, cdp) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  function find(node, attr, value) {
    const attributes = node.attributes ?? [];
    if (attributes.some((item, i) => i % 2 === 0 && item === attr && attributes[i + 1] === value)) return node;
    for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) { const found = find(child, attr, value); if (found) return found; }
  }
  const host = find(root, 'data-dancingai-page-tools', 'extension');
  assert.equal(host.shadowRoots[0].shadowRootType, 'closed');
  const { object } = await cdp.send('DOM.resolveNode', { nodeId: host.shadowRoots[0].nodeId });
  async function query(selector) {
    const reply = await cdp.send('Runtime.callFunctionOn', {
      objectId: object.objectId,
      returnByValue: true,
      functionDeclaration: `function(selector) {const el=this.querySelector(selector);if(!el)return null;const r=el.getBoundingClientRect();return {visible:el.checkVisibility(),x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height,expanded:el.getAttribute('aria-expanded'),pressed:el.getAttribute('aria-pressed'),text:el.textContent,compact:el.getAttribute('data-compact')};}`,
      arguments: [{ value: selector }],
    });
    if (reply.exceptionDetails) throw Error(JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  }
  async function wait(selector, expected = true) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) { const value = await query(selector); if (!!value?.visible === expected) return value; await new Promise((done) => setTimeout(done, 40)); }
    throw Error(`Visibility ${expected} timed out: ${selector}; ${JSON.stringify(await query(selector))}`);
  }
  const button = (name) => `button[aria-label="${name}"]`;
  async function click(name) { const target = await wait(button(name)); await page.mouse.click(target.x, target.y); }
  return { query, wait, button, click };
}
