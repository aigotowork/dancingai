/** @aiPurpose Keep one pane subtree mounted while its native container changes between inline reading and a modal drawer. */
import {useId, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {Button} from '@dancingai/ui';
import {containModalFocus} from '../../experience/WorkspaceDialog';

/** @aiPurpose Read a layout breakpoint without acquiring service state. @aiUsage The query controls geometry and modality only. */
export function useNarrowPane(query: string) {
  const [narrow, setNarrow] = useState(() => matchMedia(query).matches);
  useLayoutEffect(() => {
    const media = matchMedia(query), changed = () => setNarrow(media.matches);
    changed(); media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, [query]);
  return narrow;
}

/** @aiPurpose Present a persistent queue/evidence pane inline or in the modal top layer. @aiUsage The caller owns drawer visibility; resizing never remounts its children. */
export function WorkspacePane({title, narrow, open, onOpenChange, side, children}: {
  title: string; narrow: boolean; open: boolean; onOpenChange(open: boolean): void; side: 'queue' | 'evidence'; children: ReactNode;
}) {
  const node = useRef<HTMLDialogElement>(null), titleId = useId();
  useLayoutEffect(() => {
    const dialog = node.current;
    if (!dialog || narrow && !open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    if (narrow) {
      dialog.showModal();
      (dialog.querySelector<HTMLElement>('[data-pane-initial-focus]') ?? dialog.querySelector<HTMLElement>('button'))?.focus();
    } else {
      dialog.show();
      previous?.focus({preventScroll:true});
    }
    return () => {
      dialog.close();
      if (narrow && previous?.isConnected && previous.getClientRects().length) previous.focus({preventScroll:true});
    };
  }, [narrow, open]);
  return <dialog ref={node} className={`workspace-pane workspace-pane-${side}`} data-drawer={narrow} aria-labelledby={titleId}
    onCancel={event => {event.preventDefault(); onOpenChange(false);}}
    onKeyDown={event => {if (narrow && node.current) containModalFocus(event, node.current);}}>
    <header className="workspace-pane-heading"><h2 id={titleId}>{title}</h2>{narrow && <Button variant="quiet" onClick={() => onOpenChange(false)}>关闭{side === 'queue' ? '队列' : '证据'}</Button>}</header>
    <div className="workspace-pane-content">{children}</div>
  </dialog>;
}
