/** @aiPurpose Keep document inspection and explicit iframe-element selection together in the outer navigation. */
import {createButton, createSurface} from '@dancingai/ui/dom';
import {installStyles} from '@dancingai/ui/styles';
import type {FrameDescription} from './target.js';

interface NavigationState {
  targets: readonly FrameDescription[];
  selected: string;
  hidden: boolean;
  pending: boolean;
  message: string;
}

/** @aiPurpose Present target navigation without owning selection or frame admission. @aiUsage The workspace supplies current generations and handles all actions; dispose releases only this UI. */
export function createFrameNavigation(document: Document, actions: {choose(id: string): void; selectContainer(id: string): void}) {
  const host = document.createElement('div');
  host.setAttribute('data-dancingai-overlay-root', 'frame-navigation');
  const shadow = host.attachShadow({mode: 'closed'}), theme = installStyles(shadow);
  const style = document.createElement('style');
  style.textContent = `
    :host{--frame-nav-offset:12px;--frame-nav-width:520px;--frame-nav-select-width:340px;--frame-nav-menu-height:320px;all:initial;position:fixed;inline-size:min(var(--frame-nav-width),calc(100vw - 2 * var(--frame-nav-offset)));bottom:var(--frame-nav-offset);left:var(--frame-nav-offset);z-index:2147483010}
    :host([hidden]){display:none!important}
    [hidden]{display:none!important}
    .frame-navigation{position:relative;box-sizing:border-box;padding:var(--hui-space-small);background:var(--hui-surface);border:var(--hui-hairline) solid var(--hui-border);border-radius:var(--hui-radius);color:var(--hui-text);font:var(--hui-font-control)/1.5 var(--hui-font)}
    .frame-navigation-controls{display:flex;align-items:center;flex-wrap:wrap;gap:var(--hui-space-small)}
    .frame-navigation-select{flex:1;max-inline-size:var(--frame-nav-select-width);min-inline-size:0}
    .frame-navigation-controls>button,.frame-container-menu{flex:none}
    .frame-container-menu>summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center}
    .frame-container-menu>summary::-webkit-details-marker{display:none}
    .frame-container-options{position:absolute;bottom:calc(100% + var(--hui-space-small));left:0;box-sizing:border-box;min-inline-size:100%;inline-size:max-content;max-inline-size:calc(100vw - 2 * var(--frame-nav-offset));max-block-size:min(50vh,var(--frame-nav-menu-height));overflow:auto;padding:var(--hui-space-small);background:var(--hui-surface);border:var(--hui-hairline) solid var(--hui-border);border-radius:var(--hui-radius)}
    .frame-container-option{display:flex;inline-size:100%;justify-content:flex-start;white-space:normal;text-align:start;overflow-wrap:anywhere}
    .frame-navigation-message{margin:var(--hui-space-small) 0 0;overflow-wrap:anywhere}
  `;
  const surface = createSurface(document, {density: 'compact', palette: 'sage'});
  const nav = document.createElement('nav'), controls = document.createElement('div'), select = document.createElement('select');
  nav.className = 'frame-navigation';nav.setAttribute('aria-label', 'iframe 页面导航');
  controls.className = 'frame-navigation-controls';select.className = 'hui-input frame-navigation-select';select.setAttribute('aria-label', '检查页面');
  let state: NavigationState = {targets: [], selected: 'local', hidden: true, pending: false, message: ''};
  const container = createButton(document, {label: '选中 iframe 容器', onClick: () => actions.selectContainer(state.selected)});
  const menu = document.createElement('details'), summary = document.createElement('summary'), choices = document.createElement('div');
  menu.className = 'frame-container-menu';summary.className = 'hui-button';summary.dataset.variant = 'secondary';summary.textContent = 'iframe 容器';summary.setAttribute('aria-label', '选择 iframe 容器');
  choices.className = 'frame-container-options';menu.append(summary, choices);
  const notice = document.createElement('p');notice.className = 'frame-navigation-message';notice.setAttribute('role', 'status');
  controls.append(select, container, menu);nav.append(controls, notice);surface.append(nav);shadow.append(style, surface);document.documentElement.append(host);
  select.addEventListener('change', () => {menu.open = false;actions.choose(select.value);});
  let catalogSignature = '';
  function render(next: NavigationState) {
    state = next;host.hidden = next.hidden;
    const signature = JSON.stringify([next.targets, next.selected]);
    if (catalogSignature !== signature) {
      catalogSignature = signature;
      select.replaceChildren(new document.defaultView!.Option('当前页面', 'local'));choices.replaceChildren();
      for (const item of next.targets.filter(item => item.path.length)) {
        const option = new document.defaultView!.Option(`${item.label}${item.reason ? ` · ${item.reason}` : ''}`, item.id);
        option.disabled = !!item.reason;select.append(option);
        const button = createButton(document, {label: item.label, variant: 'quiet', onClick: () => {if (state.pending) return;menu.open = false;actions.selectContainer(item.id);}});
        button.classList.add('frame-container-option');button.setAttribute('aria-label', `选中 ${item.label} 的 iframe 容器`);choices.append(button);
      }
      select.value = next.selected;
      if (select.value !== next.selected && next.selected !== 'local') {
        const option = new document.defaultView!.Option('原页面已结束，请选择检查页面', next.selected);option.disabled = true;select.append(option);select.value = next.selected;
      }
    }
    const current = next.targets.find(item => item.id === next.selected && item.path.length);
    container.hidden = !current;container.disabled = next.pending;container.title = current ? `选中 ${current.label} 的 iframe 容器` : '';
    menu.hidden = !!current;menu.setAttribute('aria-busy', String(next.pending));
    for (const button of choices.querySelectorAll('button')) button.disabled = next.pending;
    notice.textContent = next.message;notice.hidden = !next.message;
  }
  return {element: host, render, dispose() {theme.release();host.remove();}};
}
