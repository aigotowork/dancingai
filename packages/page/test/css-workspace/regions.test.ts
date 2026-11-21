// @vitest-environment jsdom
import {afterEach, expect, it} from 'vitest';
import {cssMatchingRegions} from '../../src/context-workspace/css/impact.js';
import {cssObservationResource} from '../../src/context-workspace/css/resource.js';
afterEach(() => {document.head.replaceChildren(); document.body.replaceChildren(); document.querySelectorAll('[data-dancingai-overlay-root]').forEach(node => node.remove());});
it('matches real classes, transitive token consumers and inline uses, omits string literals, and owns every painted node', () => {
  const style = document.createElement('style');
  style.textContent = ':root {--base:#123456;--ink:var(--base)} .article {color:var(--ink)} .literal {content:"var(--base)"}'; document.head.append(style);
  const article = document.createElement('article'); article.className = 'article';
  const literal = document.createElement('div'); literal.className = 'literal';
  const inline = document.createElement('div'); inline.style.setProperty('color', 'var(--base)'); document.body.append(article, literal, inline);
  const toolStyle = document.createElement('style'); toolStyle.dataset.huiStyles = ''; toolStyle.textContent = '.tool {color:var(--base)}'; document.head.append(toolStyle);
  // jsdom CSSOM omits the browser's native ownerNode association.
  Object.defineProperty(toolStyle.sheet, 'ownerNode', {value: toolStyle});
  const matches = cssMatchingRegions({document, isPagePermitted: () => true});
  expect(matches.classes.rows.some(row => row.name === '.tool')).toBe(false);
  const token = matches.token('--base')();
  expect(document.querySelectorAll('[data-dancingai-overlay-root="css-impact"]')).toHaveLength(2);
  token.dispose(); expect(document.querySelector('[data-dancingai-overlay-root="css-impact"]')).toBeNull();
  const classLease = matches.classes.rows.find(row => row.name === '.article')!.impact!();
  expect(document.querySelectorAll('[data-dancingai-overlay-root="css-impact"]')).toHaveLength(1); classLease.dispose();
});
it('preserves displayed Unicode bytes and observation gaps as an existing prompt resource', () => {
  const text = '页面变量\n--ink: coral;';
  const resource = cssObservationResource(document, {label: 'CSS', groups: [], gaps: ['bounded'], text});
  expect(resource.source).toBe('file'); expect(resource.mediaType).toBe('text/plain');
  expect(new TextDecoder().decode(Uint8Array.from(atob(resource.base64), c => c.charCodeAt(0)))).toBe(text);
  expect(resource.gaps).toEqual(['bounded']);
});
