import {identify, identifyAll, pageIds} from '../../../automation.js';
import {studioTokens} from '@dancingai/ui/styles';
import {bindSurfaceTheme, createSurface, bindFloatingPanelResize, bindFloatingPanelDrag, type FloatingPanelDragOptions} from '@dancingai/ui/dom';
import {createPresentationRoot} from '../../../inspection-ui/presentation/foundation/dom-surface.js';
import {composerStudioStyles} from './studio-styles.js';
interface ComposerSlots {
  header: HTMLElement; editor: HTMLElement; primaryInput: HTMLElement; secondaryActions: HTMLElement[];
  references: HTMLElement; attachments: HTMLElement; actions: HTMLElement; status: readonly HTMLElement[]; preview: HTMLElement;
  settingsTrigger: HTMLButtonElement; settingsClose: HTMLButtonElement; settings: HTMLElement;
}
/** Prototype composition; the original uncontrolled editor and effect ports keep their identities. */
export function createComposerLayout(document: Document, container: HTMLElement | undefined, slots: ComposerSlots, floatingPanel?: FloatingPanelDragOptions, palette: 'default' | 'sage' = 'default', ids = pageIds()) {
  const host = document.createElement('div'); identify(host, ids("feedback-composer-host")); host.dataset.harnessPageContext = ''; if (container) host.dataset.embedded = '';
  (container ?? document.documentElement).append(host);
  const presentation = createPresentationRoot(host), {root, hostSelector} = presentation;
  const surface = createSurface(document, {density: 'compact', palette, variant: 'studio'});
  const theme = bindSurfaceTheme(surface, host);
  const style = document.createElement('style');
  style.textContent = presentation.css(`${hostSelector()}{all:initial;${studioTokens};display:flex;flex-direction:column;min-height:0;min-width:0;position:fixed;right:var(--hui-studio-inset);bottom:var(--hui-studio-inset);z-index:var(--hui-studio-layer);width:var(--hui-studio-width);max-width:calc(100vw - var(--hui-studio-inset));height:var(--hui-studio-height);max-height:calc(100dvh - var(--hui-studio-inset));color-scheme:light}
${hostSelector('[data-embedded]')}{position:static;z-index:auto;width:100%;max-width:100%;height:100%;max-height:100%;flex:1}
${composerStudioStyles}
${hostSelector(':not([data-embedded])')} .composer-actions{padding-right:calc(var(--hui-resize-corner) + var(--hui-studio-xs))}`);
  const panel = document.createElement('section'); panel.className = 'composer-panel feedback-composer hui-tool-column'; panel.dataset.uiBlock = 'feedback-composer';
  slots.header.classList.add('panel-heading');
  slots.actions.classList.add('hui-tool-actions');
  surface.classList.add('hui-tool-column');
  const content = document.createElement('div'); content.className = 'composer-body composer-content';
  // Title, metadata, comments, receipts and recovery live in explicit settings, never in the writing surface.
  slots.primaryInput.classList.add('draft-editor');
  slots.editor.className = 'composer-editor';
  content.append(slots.references, slots.editor);
  slots.settings.append(slots.attachments);
  // Keep the same React-owned parent while placing the explicit return action first.
  const settingsHeading = slots.settings.querySelector('header');
  if (settingsHeading) slots.settings.prepend(settingsHeading);
  panel.append(slots.header, content, ...slots.status, slots.actions, slots.settings, slots.preview);
  let settingsOpener: HTMLElement = slots.settingsTrigger;
  function closeSettings() {if (slots.settings.hidden) return false; slots.settings.hidden = true; slots.settingsTrigger.setAttribute('aria-expanded', 'false'); settingsOpener.focus({preventScroll: true}); return true;}
  slots.settingsTrigger.addEventListener('click', () => {settingsOpener = slots.settingsTrigger; slots.settings.hidden = false; slots.settingsTrigger.setAttribute('aria-expanded', 'true'); slots.settingsClose.focus();});
  slots.settingsClose.addEventListener('click', closeSettings);
  slots.settings.addEventListener('keydown', event => {if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) {event.preventDefault(); event.stopPropagation(); closeSettings();}});
  surface.append(panel); root.append(style, surface);
  const drag = container ? undefined : bindFloatingPanelDrag(host, slots.header, floatingPanel);
  const corner=document.createElement('button');corner.type='button';corner.className='hui-panel-resize';corner.setAttribute('aria-label','调整面板大小');
  identifyAll(ids, {"feedback-composer": panel, "feedback-composer-heading": slots.header, "feedback-composer-editor": content, "feedback-composer-actions": slots.actions, "feedback-composer-attachments": slots.attachments, "feedback-composer-resize": corner});
  if(!container)surface.append(corner);
  const resize=container?undefined:bindFloatingPanelResize(host,corner);
  if (drag) slots.header.dataset.harnessPanelDragHandle = '';
  return {host, panel, setPresentation(value: 'standard' | 'inline') {host.dataset.presentation = value;}, dismissSupporting: closeSettings,
    releaseStyles() {theme.dispose();resize?.dispose();drag?.dispose(); presentation.release();}};
}
