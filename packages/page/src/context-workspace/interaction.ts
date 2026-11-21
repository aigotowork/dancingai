/** React bridge to the shared short-lived success bubble; failures remain in the host. */
import {useCallback, useEffect, useRef, type RefObject} from 'react';
import {bindPanelShortcut, createTransientNotice} from '@dancingai/ui/dom';
export interface InspectionPickCallbacks {onSelect(id: string): void; onFinish(): void}
export interface InspectionPickHandle {startPick(callbacks?: InspectionPickCallbacks): void; cancelPick(): void; select?(id: string): void}

export function useCopyNotice() {
  const notice = useRef<ReturnType<typeof createTransientNotice> | undefined>(undefined);
  useEffect(() => () => notice.current?.dispose(), []);
  return useCallback((anchor: HTMLElement, message: string) => {
    notice.current?.dispose();
    notice.current = createTransientNotice(anchor);
    notice.current.show(message);
  }, []);
}

export function useInspectionShortcut(surface: RefObject<HTMLElement | null>, active: boolean, pick: () => void) {
  const latest = useRef({active, pick}); latest.current = {active, pick};
  const shortcut = useRef<ReturnType<typeof bindPanelShortcut> | undefined>(undefined);
  useEffect(() => {
    const panel = surface.current?.closest<HTMLElement>('.dv-tool-panel') ?? surface.current;
    if (!panel) return;
    const binding = bindPanelShortcut(panel, {isActive: () => latest.current.active, onTrigger: () => latest.current.pick()});
    shortcut.current = binding;
    return () => {binding.dispose(); if (shortcut.current === binding) shortcut.current = undefined;};
  }, [surface]);
  useEffect(() => {shortcut.current?.refresh();}, [active]);
}
