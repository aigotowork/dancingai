/** @aiPurpose Scope shared controls to document and shadow surfaces.
 * @aiUsage Install through existing surface style leases; semantic values come from design-system-styles. */
export const DAI_REACT_FOUNDATION_STYLES = `
[data-dai-surface], [data-dai-surface] * { box-sizing: border-box; }
[data-dai-surface] {
  color: var(--dai-color-text);
  font-family: ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.4;
}
[data-dai-surface] .dai-react-foundation { background: var(--dai-color-background); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); padding: var(--dai-space-3); }
[data-dai-surface] .dai-react-foundation__header { display: flex; align-items: center; gap: var(--dai-space-2); }
[data-dai-surface] .dai-react-foundation__title { font-size: 14px; font-weight: 650; margin: 0; }
[data-dai-surface] .dai-react-foundation__detail { color: var(--dai-color-muted); font-size: 13px; margin: var(--dai-space-1) 0 0; }
[data-dai-surface] .dai-button { align-items: center; background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); color: var(--dai-color-text); cursor: pointer; display: inline-flex; gap: var(--dai-space-1); justify-content: center; min-height: 32px; padding: 6px 10px; }
[data-dai-surface] .dai-button:disabled { cursor: not-allowed; opacity: 0.56; }
[data-dai-surface] .dai-button:focus-visible { outline: 2px solid var(--dai-color-focus); outline-offset: 2px; }
[data-dai-surface] .dai-icon-button { min-width: 32px; padding: 5px; }
[data-dai-surface] .dai-status { align-items: center; display: inline-flex; font-size: 12px; gap: var(--dai-space-1); }
[data-dai-surface] .dai-status--positive { color: var(--dai-color-positive); }
[data-dai-surface] .dai-status--warning { color: var(--dai-color-warning); }
[data-dai-surface] .dai-status--negative { color: var(--dai-color-negative); }
[data-dai-surface] .dai-spinner { animation: dai-spin 900ms linear infinite; flex: 0 0 auto; }
@keyframes dai-spin { to { transform: rotate(360deg); } }
[data-dai-surface="page-control"] { background: transparent; inset: 0; pointer-events: none; position: absolute; }
[data-dai-surface] .dai-page-control { inset: 0; letter-spacing: 0; pointer-events: none; position: absolute; }
[data-dai-surface] .dai-page-control__chrome { background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); box-shadow: 0 12px 32px rgba(23, 32, 51, 0.2); pointer-events: auto; }
[data-dai-surface] .dai-page-control__dock, [data-dai-surface] .dai-page-control__panel { bottom: max(16px, env(safe-area-inset-bottom)); max-width: calc(100vw - 32px); position: absolute; right: max(16px, env(safe-area-inset-right)); width: min(360px, calc(100vw - 32px)); }
[data-dai-surface] .dai-page-control__dock { display: grid; gap: var(--dai-space-2); padding: var(--dai-space-3); }
[data-dai-surface] .dai-page-control__panel { display: flex; flex-direction: column; max-height: min(680px, calc(100dvh - 32px)); min-height: 220px; overflow: hidden; }
[data-dai-surface] .dai-page-control__header { align-items: flex-start; display: flex; gap: var(--dai-space-2); justify-content: space-between; padding: var(--dai-space-3); }
[data-dai-surface] .dai-page-control__dock > .dai-page-control__header { padding: 0; }
[data-dai-surface] .dai-page-control__title { font-size: 14px; font-weight: 700; margin: 0; }
[data-dai-surface] .dai-page-control__subtitle, [data-dai-surface] .dai-page-control__status { color: var(--dai-color-muted); font-size: 12px; margin: 2px 0 0; overflow-wrap: anywhere; }
[data-dai-surface] .dai-page-control__dock-actions { display: grid; gap: var(--dai-space-2); grid-template-columns: 1fr 1fr; }
[data-dai-surface] .dai-page-control__dock-actions .dai-button:last-child { grid-column: 1 / -1; }
[data-dai-surface] .dai-page-control__expand { justify-self: stretch; }
[data-dai-surface] .dai-page-control__body { display: grid; gap: var(--dai-space-3); min-height: 0; overflow: auto; padding: 0 var(--dai-space-3) var(--dai-space-3); }
[data-dai-surface] .dai-page-control__target { border: 1px solid var(--dai-color-border); display: grid; gap: 3px; padding: var(--dai-space-2); }
[data-dai-surface] .dai-page-control__target span, [data-dai-surface] .dai-page-control__annotation span { color: var(--dai-color-muted); font-size: 11px; }
[data-dai-surface] .dai-page-control__target strong { overflow-wrap: anywhere; }
[data-dai-surface] .dai-page-control__fields, [data-dai-surface] .dai-page-control__annotation { display: grid; gap: var(--dai-space-2); }
[data-dai-surface] .dai-page-control__ready-actions { display: grid; gap: var(--dai-space-2); grid-template-columns: 1fr 1fr; }
[data-dai-surface] .dai-page-control__fields fieldset { border: 0; margin: 0; padding: 0; }
[data-dai-surface] .dai-page-control__fields legend { font-size: 12px; font-weight: 650; margin-bottom: var(--dai-space-1); }
[data-dai-surface] .dai-page-control__severity { display: grid; gap: var(--dai-space-1); grid-template-columns: repeat(3, minmax(0, 1fr)); }
[data-dai-surface] .dai-page-control__severity label { align-items: center; border: 1px solid var(--dai-color-border); border-radius: 4px; display: flex; font-size: 12px; gap: var(--dai-space-1); min-height: 34px; padding: 5px; }
[data-dai-surface] .dai-page-control__annotation textarea { background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); border-radius: 4px; color: var(--dai-color-text); font: inherit; min-height: 88px; padding: var(--dai-space-2); resize: vertical; width: 100%; }
[data-dai-surface] .dai-page-control__annotation textarea:focus-visible, [data-dai-surface] .dai-page-control__severity input:focus-visible { outline: 2px solid var(--dai-color-focus); outline-offset: 2px; }
[data-dai-surface] .dai-page-control__evidence-copy, [data-dai-surface] .dai-page-control__instruction, [data-dai-surface] .dai-page-control__result, [data-dai-surface] .dai-page-control__recovery { color: var(--dai-color-muted); font-size: 12px; margin: 0; }
[data-dai-surface] .dai-page-control__recovery { border-left: 3px solid var(--dai-color-warning); color: var(--dai-color-warning-text); padding: var(--dai-space-2); }
[data-dai-surface] .dai-page-control__actions { border-top: 1px solid var(--dai-color-border); display: flex; flex-wrap: wrap; gap: var(--dai-space-2); justify-content: flex-end; padding: var(--dai-space-3); }
[data-dai-surface] .dai-page-control__secondary { margin-left: auto; }
[data-dai-surface] .dai-page-control__remove { color: var(--dai-color-negative); flex-basis: 100%; }
[data-dai-surface] .dai-page-control__strip { align-items: center; bottom: max(16px, env(safe-area-inset-bottom)); display: grid; gap: var(--dai-space-2); grid-template-columns: auto minmax(0, 1fr) auto; max-width: calc(100vw - 32px); padding: var(--dai-space-2); position: absolute; right: max(16px, env(safe-area-inset-right)); width: min(520px, calc(100vw - 32px)); }
[data-dai-surface] .dai-page-control__strip span { font-size: 12px; overflow-wrap: anywhere; }
[data-dai-surface] .dai-page-control__portal-status { height: 1px; margin: -1px; overflow: hidden; padding: 0; position: absolute; width: 1px; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 480px) {
  [data-dai-surface] .dai-page-control__dock, [data-dai-surface] .dai-page-control__panel, [data-dai-surface] .dai-page-control__strip { bottom: max(8px, env(safe-area-inset-bottom)); max-width: none; right: max(8px, env(safe-area-inset-right)); width: calc(100vw - max(16px, env(safe-area-inset-left) + env(safe-area-inset-right))); }
  [data-dai-surface] .dai-page-control__panel { max-height: 70dvh; }
  [data-dai-surface] .dai-page-control__dock-actions { grid-template-columns: 1fr; }
  [data-dai-surface] .dai-page-control__dock-actions .dai-button:last-child { grid-column: auto; }
  [data-dai-surface] .dai-page-control .dai-button { min-height: 44px; }
  [data-dai-surface] .dai-page-control__strip { grid-template-columns: auto minmax(0, 1fr); }
  [data-dai-surface] .dai-page-control__strip .dai-button { grid-column: 1 / -1; }
}
[data-dai-surface] .dai-tabs { display: flex; flex-direction: column; gap: var(--dai-space-3); min-width: 0; }
[data-dai-surface] .dai-tabs-list { align-items: center; background: var(--dai-color-surface-muted); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius-sm); display: flex; flex-wrap: wrap; gap: 2px; padding: 3px; width: fit-content; }
[data-dai-surface] .dai-tabs-list[data-orientation="vertical"] { align-items: stretch; flex-direction: column; }
[data-dai-surface] .dai-tabs-trigger { background: transparent; border: 1px solid transparent; border-radius: var(--dai-radius-sm); color: var(--dai-color-muted); cursor: pointer; font: inherit; font-size: 12px; font-weight: 600; min-height: 34px; padding: 6px 10px; }
[data-dai-surface] .dai-tabs-trigger[data-state="active"] { background: var(--dai-color-surface); border-color: var(--dai-color-border); color: var(--dai-color-accent); }
[data-dai-surface] .dai-tabs-trigger:disabled { cursor: not-allowed; opacity: 0.56; }
[data-dai-surface] .dai-tabs-trigger:focus-visible, [data-dai-surface] .dai-tabs-content:focus-visible { outline: 2px solid var(--dai-color-focus); outline-offset: 2px; }
[data-dai-surface] .dai-tabs-content { min-width: 0; }
[data-dai-surface] .dai-tabs-content[data-state="inactive"] { display: none; }
[data-dai-surface] .dai-modal { background: var(--dai-color-surface); border: 1px solid var(--dai-color-border-strong); border-radius: var(--dai-radius-overlay); box-shadow: var(--dai-shadow-panel); color: var(--dai-color-text); font: inherit; inset: 0; margin: auto; max-height: calc(100dvh - 32px); max-width: calc(100vw - 32px); overflow: hidden; padding: 0; pointer-events: auto; position: fixed; width: 560px; }
[data-dai-surface] .dai-modal[open] { animation: dai-modal-enter 160ms ease-out; display: flex; flex-direction: column; }
[data-dai-surface] .dai-modal:not([open]) { display: none; }
[data-dai-surface] .dai-modal::backdrop { background: rgba(48, 55, 47, 0.28); }
[data-dai-surface] .dai-modal--sheet { bottom: 0; height: 100dvh; left: auto; margin: 0; max-height: 100dvh; max-width: 100vw; right: 0; top: 0; width: 480px; border-radius: var(--dai-radius-overlay) 0 0 var(--dai-radius-overlay); }
[data-dai-surface] .dai-modal__header { align-items: flex-start; border-bottom: 1px solid var(--dai-color-border); display: flex; flex-shrink: 0; gap: var(--dai-space-3); justify-content: space-between; padding: var(--dai-space-4); }
[data-dai-surface] .dai-modal__header > div { min-width: 0; }
[data-dai-surface] .dai-modal__title { font-size: 15px; font-weight: 650; margin: 0; overflow-wrap: anywhere; }
[data-dai-surface] .dai-modal__description { color: var(--dai-color-muted); font-size: 12px; margin: 4px 0 0; overflow-wrap: anywhere; }
[data-dai-surface] .dai-modal__body { min-height: 0; overflow: auto; overscroll-behavior: contain; padding: var(--dai-space-4); }
[data-dai-surface] .dai-modal__footer { border-top: 1px solid var(--dai-color-border); display: flex; flex-shrink: 0; flex-wrap: wrap; gap: var(--dai-space-2); justify-content: flex-end; padding: var(--dai-space-4); }
@keyframes dai-modal-enter { from { opacity: 0.7; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
@media (max-width: 480px) { [data-dai-surface] .dai-modal { max-width: calc(100vw - 16px); max-height: calc(100dvh - 16px); } [data-dai-surface] .dai-modal--sheet { border-radius: 0; max-height: 100dvh; max-width: 100vw; width: 100vw; } [data-dai-surface] .dai-modal .dai-button, [data-dai-surface] .dai-tabs-trigger { min-height: 44px; } }
@media (prefers-reduced-motion: reduce) { [data-dai-surface] *, [data-dai-surface] *::before, [data-dai-surface] *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto; transition-duration: 0.01ms; } }
`;
