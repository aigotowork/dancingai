/** @aiPurpose Preserve one mounted reader while switching between a region and a modal. */
import {useRef, type ReactNode} from 'react';
import {Dialog, type DialogProps} from '../primitives/dialog.js';
import {useCompact} from './use-compact.js';
import {classes} from '../primitives/controls.js';

export interface ResponsiveDisclosureProps extends Omit<DialogProps, 'mode' | 'showClose' | 'className'> {
  /** CSS px token measured at the owning layout, or viewport for a viewport-owned shell. */
  breakpoint?: string;
  measure?: 'container' | 'viewport';
  className?: string; dialogClassName?: string;
  /** Wide region stays visible by default. Explicit false allows a caller-owned collapsed rail. */
  expanded?: boolean;
  children: ReactNode;
}
export function ResponsiveDisclosure({breakpoint = '--hui-evidence-breakpoint', measure = 'container', expanded = true, className, dialogClassName, open, children, ...props}: ResponsiveDisclosureProps) {
  const root = useRef<HTMLDivElement>(null);
  const compact = useCompact(root, breakpoint, 'inline', measure);
  return <div ref={root} className={classes('hui-responsive-disclosure', className)} data-compact={compact} data-expanded={expanded}>
    <Dialog {...props} className={dialogClassName} mode={compact ? 'modal' : 'inline'} open={compact ? open : expanded} showClose={compact}>{children}</Dialog>
  </div>;
}
