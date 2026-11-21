import { shellStyles } from '../styles.js';

/** Spatial shell owns ownerDocument; the slotted iframe keeps its independent Document. */
export function createReaderLayout(document: Document, mode: 'panel' | 'workspace' = 'panel') {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, copy?: string) => {
    const node = document.createElement(tag); node.className = className; if (copy) node.textContent = copy; return node;
  };
  const host = document.createElement('div');
  host.setAttribute('data-inspection-design-tool', ''); host.setAttribute('data-mode', mode);
  const shadow = host.attachShadow({ mode: 'open' });
  const style = el('style', ''); style.textContent = shellStyles;
  const workspace = el('div', 'workspace');
  const header = el('header', 'workspace-header');
  const brand = el('span', 'brand-name', 'inspection');
  const project = el('span', 'header-project', 'FIELDNOTES / 设计档案台');
  const actions = el('div', 'reader-actions'); header.append(brand, project, actions);
  const directory = el('aside', 'subject-directory'); directory.setAttribute('aria-label', '设计对象目录');
  directory.append(el('h2', 'eyebrow', 'Design index'));
  const label = el('label', 'catalog-label', 'Read');
  const subject = el('select', 'catalog-selector'); subject.setAttribute('aria-label', 'Choose authored design or current page'); label.append(subject);
  const search = el('input', 'catalog-selector'); search.type = 'search'; search.placeholder = '搜索设计对象'; search.setAttribute('aria-label', '搜索设计对象');
  const directoryList = el('nav', 'directory-list');
  directory.append(label, search, directoryList, el('p', 'directory-folio', 'D. / Read the reason behind.'));
  const canvas = el('main', 'page-preview'); canvas.setAttribute('aria-label', '真实业务 Document');
  const toolbar = el('div', 'preview-toolbar');
  const address = el('span', 'preview-address eyebrow', 'Document'); const canvasActions = el('div', 'reader-actions'); toolbar.append(address, canvasActions);
  const stage = el('div', 'preview-stage'); const slot = el('slot', ''); slot.name = 'document'; stage.append(slot); canvas.append(toolbar, stage);
  const reader = el('aside', 'context-reader'); reader.setAttribute('aria-label', '选中对象的上下文');
  const sources = el('div', 'source-tabs'); sources.setAttribute('role', 'tablist'); sources.setAttribute('aria-label', '信息来源');
  const identity = el('header', 'reader-subject-header'); const title = el('h1', 'reader-title', '设计上下文');
  const subjectId = el('code', 'subject-id');
  const status = el('p', 'reader-status'); status.setAttribute('role', 'status'); identity.append(title, subjectId, status);
  const content = el('section', 'reader-content'); content.setAttribute('role', 'tabpanel'); content.setAttribute('aria-label', 'Selected design');
  reader.append(sources, identity, content);
  const footer = el('footer', 'workspace-status'); const footStatus = el('span', '', 'FIELDNOTES'); const footDetail = el('span', 'status-detail'); footer.append(footStatus, footDetail);
  const dialog = el('dialog', 'resource-dialog'); dialog.setAttribute('aria-label', '设计资源');
  workspace.append(header, directory, canvas, reader, footer); shadow.append(style, workspace, dialog);
  return { host, shadow, workspace, actions, project, directory, directoryList, search, subject, canvasActions, address, sources, title, subjectId, status, content, footStatus, footDetail, dialog, slot };
}
