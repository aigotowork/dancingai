import {elementContextProperties, formatContextStructure} from '@dancingai/inspection-contracts/context';
import {createIconButton, createSurface, createTransientNotice} from '@dancingai/ui/dom';
import {installStyles} from '@dancingai/ui/styles';
import {Copy, Minus, Plus, createElement} from 'lucide';
import type {BrowserHtmlInspectionDetails, BrowserHtmlInspectionDetailsOptions} from './contracts.js';
import {htmlDetailsLayout} from './presentation.js';

/** Supplied-data HTML detail block. Observation and clipboard authority stay with the host. */
export function createBrowserHtmlInspectionDetails(options: BrowserHtmlInspectionDetailsOptions): BrowserHtmlInspectionDetails {
  const {container, context} = options, document = container.ownerDocument, view = document.defaultView;
  if (!view) throw new TypeError('HTML details require a browser Document');
  const root = createSurface(document, {density: 'compact', className: 'html-inspection-details'});
  root.dataset.htmlInspectionDetails = 'true';
  const styleRoot = container.getRootNode();
  const styles = installStyles(styleRoot instanceof view.ShadowRoot ? styleRoot : document);
  const style = document.createElement('style'); style.textContent = htmlDetailsLayout; root.append(style);
  const properties = elementContextProperties(context);
  if (properties.length) {
    const section = document.createElement('section'), heading = document.createElement('h4'), list = document.createElement('dl');
    section.setAttribute('aria-label', 'HTML 属性'); heading.textContent = '属性'; list.className = 'html-properties';
    for (const {key, value} of properties) {
      const term = document.createElement('dt'), description = document.createElement('dd');
      term.textContent = key; description.textContent = value; list.append(term, description);
    }
    section.append(heading, list); root.append(section);
  }
  const section = document.createElement('section'), toolbar = document.createElement('div'), heading = document.createElement('h4');
  const depthLabel = document.createElement('span'), content = document.createElement('pre'), status = document.createElement('p');
  section.setAttribute('aria-label', 'HTML 内容结构'); toolbar.className = 'html-content-toolbar'; heading.textContent = '内容结构';
  depthLabel.className = 'html-content-depth'; status.className = 'html-detail-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  content.setAttribute('aria-label', 'HTML 内容结构文本');
  const icon = (value: typeof Copy) => document.importNode(createElement(value, {width: 16, height: 16, 'stroke-width': 1.75}), true);
  let disposed = false, epoch = 0, depth = 3, displayedText: string | undefined, copying = false;
  const current = () => !disposed && root.isConnected && options.isCurrent();
  const decrease = createIconButton(document, {label: '减少内容深度', icon: icon(Minus), variant: 'quiet', onClick: () => {if (current() && depth > 1) {depth--; void read();}}});
  const increase = createIconButton(document, {label: '增加内容深度', icon: icon(Plus), variant: 'quiet', onClick: () => {if (current() && depth < 6) {depth++; void read();}}});
  const copy = createIconButton(document, {label: '复制属性与内容结构', icon: icon(Copy), variant: 'quiet', disabled: true, onClick: () => {void copyDisplayed();}});
  toolbar.append(heading, decrease, depthLabel, increase, copy); section.append(toolbar, content, status); root.append(section); container.append(root);
  const notice = createTransientNotice(copy);
  function controls() {
    const active = current();
    decrease.disabled = !active || depth === 1; increase.disabled = !active || depth === 6;
    copy.disabled = !active || displayedText === undefined || copying;
    depthLabel.textContent = `深度 ${depth}`;
  }
  function message(text: string, error = false) {
    status.textContent = text; status.hidden = !text; status.setAttribute('role', error ? 'alert' : 'status');
  }
  function withdrawn() {
    displayedText = undefined; content.textContent = ''; content.hidden = true; section.removeAttribute('aria-busy');
    message('当前 HTML 选择已失效。'); controls();
  }
  async function read() {
    const request = ++epoch, requestedDepth = depth;
    displayedText = undefined; content.textContent = ''; content.hidden = true; notice.clear(); controls();
    if (!current()) {if (!disposed) withdrawn(); return;}
    section.setAttribute('aria-busy', 'true'); message('正在读取…');
    try {
      const result = await options.readStructure(requestedDepth);
      if (disposed || request !== epoch) return;
      if (!current()) {withdrawn(); return;}
      if (result.basis !== 'dom-derived' || result.nodes.some(node => node.provenance !== 'dom-derived')) throw new Error('HTML 结构来源不匹配。');
      // The provider already chose the projection; retain every supplied node, including an explicitly picked wrapper.
      const text = formatContextStructure(result, {technical: true});
      const truncated = result.truncated ? '…' : '';
      content.textContent = [text, truncated].filter(Boolean).join('\n'); content.hidden = !content.textContent;
      message(text ? '' : '未读取到内容结构。');
      if (text) displayedText = [
        ...(properties.length ? ['属性', ...properties.map(({key, value}) => `${key}: ${value}`), ''] : []),
        `内容结构 · 深度 ${requestedDepth}`, content.textContent,
      ].join('\n');
    } catch (error) {
      if (disposed || request !== epoch) return;
      if (!current()) {withdrawn(); return;}
      message(error instanceof Error ? error.message : '内容结构读取失败。', true);
    } finally {
      if (!disposed && request === epoch) {section.removeAttribute('aria-busy'); controls();}
    }
  }
  async function copyDisplayed() {
    if (!current()) {if (!disposed) withdrawn(); return;}
    if (displayedText === undefined || copying) return;
    const text = displayedText, request = epoch;
    copying = true; controls();
    try {
      await options.copyText(text);
      if (current() && request === epoch) {message(''); notice.show('已复制属性与内容结构');}
    } catch (error) {
      if (current() && request === epoch) message(error instanceof Error ? error.message : '复制失败，请重试。', true);
    } finally {copying = false; if (!disposed) controls();}
  }
  void read();
  return {dispose() {if (disposed) return; disposed = true; epoch++; notice.dispose(); root.remove(); styles.release();}};
}
