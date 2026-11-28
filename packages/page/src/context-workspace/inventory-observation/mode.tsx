import {usePageIds} from '../../automation.js';
/** @aiPurpose Let the user explicitly choose temporal inventory without changing current-object authority. */
import {useEffect, useId, useRef, useState} from 'react';
import {StudioTool} from '../studio-controls.js';
import {Popover} from '@dancingai/ui';
import {SlidersHorizontal} from 'lucide-react';

export type RuntimeInventoryMode = 'fresh' | 'observation';

/** @aiPurpose Disclose optional position sampling under advanced diagnostics. @aiUsage The parent owns mode and capability; closing diagnostics preserves the mode, and losing support never silently selects the fresh entry. */
export function InventoryModeControl({value, available, disabled = false, active = true, onChange}: {
  value: RuntimeInventoryMode;
  available: boolean;
  disabled?: boolean;
  active?: boolean;
  onChange(mode: RuntimeInventoryMode): void;
}) {
  const ids = usePageIds();
  const description = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const observing = value === 'observation';
  const message = observing
    ? available ? '候选位置；当前归属未知，定位请重新读取。' : '本轮位置观察不可用；可明确选择当前位置。'
    : '';
  return <div {...ids('runtime-diagnostics')} className="dv-inventory-mode">
    <style>{modeStyles}</style>
    <StudioTool {...ids('runtime-diagnostics-open')} ref={trigger} className="dv-inventory-mode-trigger" disabled={disabled}
      label="高级诊断" aria-pressed={observing} data-observing={observing}>
      <SlidersHorizontal aria-hidden="true" />
    </StudioTool>
    <Popover {...ids('runtime-diagnostics-popover')} active={active&&!disabled} triggerRef={trigger} label="Runtime 高级诊断" placement="bottom-end" className="dv-inventory-mode-popup">
      <strong>高级诊断</strong>
      <label className="dv-inventory-mode-field">
      <span>组件位置读取</span>
      <select {...ids('runtime-diagnostics-inventory-mode')} className="hui-input dv-inventory-mode-select" aria-label="组件位置模式"
        aria-describedby={message ? description : undefined} value={value} disabled={disabled}
        onChange={event => {
          const next = event.currentTarget.value;
          if (next === 'fresh' || next === 'observation' && available) onChange(next);
        }}>
        <option value="fresh">当前位置</option>
        <option value="observation" disabled={!available}>本轮位置观察{available ? '' : '（不可用）'}</option>
      </select>
      </label>
      <small className="dv-inventory-mode-help">本轮位置观察用于排查组件位置读取问题；日常选取使用当前位置。</small>
      {message && <small id={description} className="dv-inventory-mode-note" role="status">{message}</small>}
    </Popover>
  </div>;
}

const modeStyles = `
.dv-inventory-mode{--dv-inventory-control:var(--hui-studio-dense-tab);--dv-inventory-gap:var(--hui-space-tight);--dv-inventory-inset:var(--hui-space-small);--dv-inventory-caption:var(--hui-font-caption);--dv-inventory-font:var(--hui-font-meta);--dv-inventory-zero:0;--dv-inventory-full:100%;--dv-inventory-popup:var(--hui-studio-navigation-width);--dv-inventory-viewport-gap:var(--hui-space-section);--dv-inventory-line-height:var(--hui-line-input);display:flex;align-items:center;min-width:var(--dv-inventory-zero);max-width:var(--dv-inventory-full)}
.dv-inventory-mode-trigger{gap:var(--dv-inventory-gap)}
.hui-root .dv-inventory-mode-trigger[data-observing="true"][data-variant="quiet"]{color:var(--hui-accent);background:var(--hui-selected)}
.dv-inventory-mode-popup{display:flex;flex-direction:column;gap:var(--dv-inventory-inset);width:var(--dv-inventory-popup);max-width:calc(100vw - var(--dv-inventory-viewport-gap));font-size:var(--dv-inventory-font)}
.dv-inventory-mode-popup:not(:popover-open){display:none}
.dv-inventory-mode-field{display:flex;align-items:center;justify-content:space-between;gap:var(--dv-inventory-inset);min-width:var(--dv-inventory-zero)}
.dv-inventory-mode .dv-inventory-mode-select{min-height:var(--dv-inventory-control);padding:var(--dv-inventory-gap);font-size:var(--dv-inventory-caption);width:auto;max-width:var(--dv-inventory-full)}
.dv-inventory-mode-note,.dv-inventory-mode-help{color:var(--hui-muted);font-size:var(--dv-inventory-caption);line-height:var(--dv-inventory-line-height)}
`;
