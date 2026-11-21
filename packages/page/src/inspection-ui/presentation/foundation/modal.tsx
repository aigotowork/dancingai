import { X } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** @aiPurpose Define a controlled overlay without taking ownership of the scene's state.
 * @aiUsage Supply title/open/onOpenChange; pass the existing portalTarget or mount inside a data-dai-surface to resolve it. */
export interface DialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly portalTarget?: HTMLElement;
  readonly returnFocus?: HTMLElement | null;
  readonly closeLabel?: string;
  readonly className?: string;
}

/** @aiPurpose Present a scoped accessible modal with native focus containment and inert background.
 * @aiUsage Control open and retain the opener in returnFocus when navigation can move focus before opening.
 * @aiBehavior Escape/backdrop/close request onOpenChange(false); closing preserves children and restores the local-root opener. */
export function Dialog(props: DialogProps) {
  return <SurfaceDialog {...props} presentation="dialog" />;
}

/** @aiPurpose Show source or option details beside the retained parent task.
 * @aiUsage Use the Dialog contract; the Sheet variant fills the viewport edge without changing modal behavior. */
export function Sheet(props: DialogProps) {
  return <SurfaceDialog {...props} presentation="sheet" />;
}

function SurfaceDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  portalTarget,
  returnFocus,
  closeLabel = "Close",
  className,
  presentation,
}: DialogProps & { presentation: "dialog" | "sheet" }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropPressed = useRef(false);
  const [localPortal, setLocalPortal] = useState<HTMLElement | null>(null);
  const target = portalTarget ?? localPortal;
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    if (portalTarget) return;
    setLocalPortal(
      anchor.current
        ?.closest("[data-dai-surface]")
        ?.querySelector<HTMLElement>("[data-dai-portal-root]") ?? null,
    );
  }, [portalTarget]);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!open || !node || !target) return;
    const root = target.getRootNode() as Document | ShadowRoot;
    const active = root.activeElement;
    const opener = returnFocus ?? (active && "focus" in active ? (active as HTMLElement) : null);
    node.showModal();
    return () => {
      if (node.open) node.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, target, returnFocus]);

  return (
    <>
      <span hidden ref={anchor} />
      {target &&
        createPortal(
          <dialog
            ref={dialog}
            aria-labelledby={titleId}
            aria-describedby={description === undefined ? undefined : descriptionId}
            className={["dai-modal", `dai-modal--${presentation}`, className]
              .filter(Boolean)
              .join(" ")}
            onCancel={(event) => {
              event.preventDefault();
              onOpenChange(false);
            }}
            onPointerDown={(event) => {
              backdropPressed.current = outsideDialog(event);
            }}
            onPointerUp={(event) => {
              if (backdropPressed.current && outsideDialog(event)) onOpenChange(false);
              backdropPressed.current = false;
            }}
          >
            <header className="dai-modal__header">
              <div>
                <h2 id={titleId} className="dai-modal__title">
                  {title}
                </h2>
                {description !== undefined && (
                  <p id={descriptionId} className="dai-modal__description">
                    {description}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="dai-button dai-button--quiet dai-icon-button"
                aria-label={closeLabel}
                onClick={() => onOpenChange(false)}
              >
                <X aria-hidden="true" size={16} />
              </button>
            </header>
            <div className="dai-modal__body">{children}</div>
            {footer !== undefined && <footer className="dai-modal__footer">{footer}</footer>}
          </dialog>,
          target,
        )}
    </>
  );
}

function outsideDialog(event: {
  currentTarget: HTMLDialogElement;
  target: EventTarget;
  clientX: number;
  clientY: number;
}) {
  if (event.target !== event.currentTarget) return false;
  const bounds = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < bounds.left ||
    event.clientX > bounds.right ||
    event.clientY < bounds.top ||
    event.clientY > bounds.bottom
  );
}
