import type {FloatingPanelPosition} from './floating-panel.js';

export interface PanelPreference {
  readonly position?: FloatingPanelPosition;
  readonly open?: boolean;
  readonly compact?: boolean;
}
export interface PanelPreferences {
  read(panel: string): PanelPreference;
  save(panel: string, patch: PanelPreference): void;
}

/** Origin-local visual preferences only; callers own visibility and live-object admission. */
export function createPanelPreferences(document: Document, namespace: string): PanelPreferences {
  const prefix = `harness.panel-layout.v1:${namespace}:${document.location.hostname}:`;
  const read = (panel: string): PanelPreference => {
    try {
      const value: unknown = JSON.parse(document.defaultView?.localStorage.getItem(prefix + panel) ?? 'null');
      if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
      const record = value as Record<string, unknown>, position = record.position as Partial<FloatingPanelPosition> | undefined;
      return {
        ...(typeof record.open === 'boolean' ? {open: record.open} : {}),
        ...(typeof record.compact === 'boolean' ? {compact: record.compact} : {}),
        ...(position && typeof position.x === 'number' && typeof position.y === 'number' && Number.isFinite(position.x) && Number.isFinite(position.y) && Math.abs(position.x) <= 100000 && Math.abs(position.y) <= 100000 ? {position: {x: position.x, y: position.y}} : {}),
      };
    } catch {return {};}
  };
  return {read, save(panel, patch) {
    try {document.defaultView?.localStorage.setItem(prefix + panel, JSON.stringify({...read(panel), ...patch}));}
    catch {/* Blocked or full storage must not prevent using the current layout. */}
  }};
}
