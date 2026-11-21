/** @aiPurpose Keep local Workbench dialogs inside the canonical Surface, including explicit keyboard boundaries. */
import type {ComponentProps, KeyboardEvent} from 'react';
import {Dialog} from '@dancingai/ui';

/** @aiPurpose Contain keyboard navigation in an active modal without changing its action semantics. @aiUsage Call only for a modal dialog's bubbling key event. */
export function containModalFocus(event: KeyboardEvent<HTMLElement>, dialog: HTMLDialogElement) {
  if (event.key !== 'Tab') return;
  const controls = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])')]
    .filter(node => node.tabIndex >= 0 && node.getClientRects().length > 0 && !node.closest('[hidden], [inert]'));
  const first = controls[0], last = controls[controls.length - 1];
  if (!first || !last) {event.preventDefault(); dialog.focus(); return;}
  if (event.shiftKey && (dialog.ownerDocument.activeElement === first || dialog.ownerDocument.activeElement === dialog)) {event.preventDefault(); last.focus();}
  else if (!event.shiftKey && (dialog.ownerDocument.activeElement === last || dialog.ownerDocument.activeElement === dialog)) {event.preventDefault(); first.focus();}
}

/** @aiPurpose Add bounded keyboard handling to a canonical dialog. @aiUsage Keep mounted when closing so literal drafts and pending operations survive. */
export function WorkspaceDialog(props: ComponentProps<typeof Dialog>) {
  return <div className="workspace-dialog-boundary" onKeyDown={event => {
    const dialog = (event.target as HTMLElement).closest('dialog');
    if (props.open && dialog) containModalFocus(event, dialog);
  }}><Dialog {...props} className={`workspace-dialog ${props.className ?? ''}`}/></div>;
}
