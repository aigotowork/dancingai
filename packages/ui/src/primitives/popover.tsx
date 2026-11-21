/** @aiPurpose React binding for the canonical native anchored popover lifecycle. */
import {useLayoutEffect, useRef, type ComponentProps, type RefObject} from 'react';
import {bindAnchoredPopover, type AnchoredPopoverOptions} from '../dom/anchored-popover.js';
import {classes} from './controls.js';

export interface PopoverProps extends Omit<ComponentProps<'div'>, 'role'> {
  triggerRef: RefObject<HTMLElement | null>;
  label: string; role?: 'dialog' | 'menu';
  placement?: AnchoredPopoverOptions['placement'];
  /** false removes the native binding and hides the panel while retaining its content identity. */
  active?: boolean;
  /** Omit for native uncontrolled toggling; explicit open requests controlled visibility. */
  open?: boolean; onOpenChange?(open: boolean): void;
}
export function Popover({triggerRef, label, role = 'dialog', placement, active = true, open, onOpenChange, className, ...props}: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null), binding = useRef<ReturnType<typeof bindAnchoredPopover> | undefined>(undefined);
  const change = useRef(onOpenChange);change.current = onOpenChange;
  useLayoutEffect(() => {
    const trigger = triggerRef.current, node = panel.current;
    if (!active || !trigger || !node) return;
    let live = true;
    const popup = bindAnchoredPopover(trigger, node, {placement, onOpenChange: value => {if (live) change.current?.(value);}});
    binding.current = popup;
    return () => {live = false;binding.current = undefined;popup.dispose();};
  }, [triggerRef, role, placement, active]);
  useLayoutEffect(() => {if (open === true) binding.current?.open();else if (open === false) binding.current?.close();}, [open, triggerRef, role, placement, active]);
  return <div {...props} hidden ref={panel} role={role} aria-label={label} className={classes('hui-popover', className)}/>;
}
