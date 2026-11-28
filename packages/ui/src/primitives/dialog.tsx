import {bindFloatingPanelDrag} from '../dom/floating-panel.js';
import {bindFloatingPanelResize} from '../dom/panel-resize.js';
import {registerModalDialog} from '../dom/modal-surface.js';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, classes } from './controls.js';

export interface DialogProps {
  floating?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  closeLabel?: string;
  /** Optional local portal inside the SAME Surface and Document/ShadowRoot. Never defaults to body. */
  portalTarget?: HTMLElement | null;
  returnFocus?: HTMLElement | null;
  className?: string;
  /** The same reader can be a non-modal region in a wide workspace. */
  mode?: 'modal' | 'inline';
  showClose?: boolean;
  'data-ui-block'?: string;
  id?: string;
  'data-dancingai-id'?: string;
}

/** Native modal top layer, inert background and keyboard containment, including closed ShadowRoot.
 * Escape/close button request a controlled close. No outside-click dismissal or request retry.
 * Keep this component mounted to preserve drafts; an unmounted draft remains the caller's responsibility.
 */
export function Dialog({ open, onOpenChange, title, description, children, footer, closeLabel = '关闭', portalTarget, returnFocus, className, mode = 'modal', showClose = true, floating = false, 'data-ui-block': uiBlock, id, 'data-dancingai-id': semanticId }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLElement>(null), corner = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!floating || mode === 'inline' || !dialog.current || !heading.current || !corner.current) return;
    const drag = bindFloatingPanelDrag(dialog.current, heading.current, {keepFullyVisible:true});
    const resize = bindFloatingPanelResize(dialog.current, corner.current);
    return () => {resize.dispose(); drag.dispose();};
  }, [floating, mode, portalTarget]);
  const titleId = useId();
  const descriptionId = useId();
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !open) return;
    const root = node.getRootNode() as Document | ShadowRoot;
    const active = root.activeElement;
    const opener = returnFocus ?? (active && 'focus' in active ? active as HTMLElement : null);
    let unregisterModal: (() => void) | undefined;
    if (mode === 'inline') node.open = true;
    else {
      node.showModal();
      unregisterModal = registerModalDialog(node);
    }
    return () => {
      if (node.open) node.close();
      unregisterModal?.();
      if (mode === 'modal' && opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, portalTarget, returnFocus, mode]);

  const content = <dialog id={id} data-dancingai-id={semanticId} ref={dialog} data-ui-block={uiBlock} data-mode={mode} data-floating={floating} role={mode === 'inline' ? 'region' : undefined} className={classes('hui-dialog', className)} aria-labelledby={titleId}
    aria-describedby={description !== undefined ? descriptionId : undefined}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onOpenChange(false); }}>
    <header ref={heading} className="hui-dialog-header"><div><h2 id={titleId}>{title}</h2>
      {description !== undefined && <p id={descriptionId}>{description}</p>}</div>
      {showClose && <Button id={id && `${id}-close`} data-dancingai-id={semanticId && `${semanticId}-close`} variant="quiet" onClick={() => onOpenChange(false)}>{closeLabel}</Button>}
    </header>
    <div className="hui-dialog-body">{children}</div>
    {footer !== undefined && <footer className="hui-dialog-footer">{footer}</footer>}
    {floating && mode !== 'inline' && <button id={id && `${id}-resize`} data-dancingai-id={semanticId && `${semanticId}-resize`} ref={corner} type="button" className="hui-panel-resize" aria-label="调整面板大小"/>}
  </dialog>;
  return portalTarget ? createPortal(content, portalTarget) : content;
}
