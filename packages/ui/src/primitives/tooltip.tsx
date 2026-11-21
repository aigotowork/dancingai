import * as Primitive from '@radix-ui/react-tooltip';
import {useEffect, useRef, useState, type ComponentProps, type ReactElement, type ReactNode} from 'react';

/** Noninteractive hint surface; typography and geometry come from hui-tooltip tokens. */
export function TooltipSurface({className, ...props}: ComponentProps<'div'>) {
  return <div {...props} className={['hui-tooltip', className].filter(Boolean).join(' ')}/>;
}

export interface TooltipProps {
  /** Short supplementary text. Essential instructions belong in a visible field or disclosure. */
  content: string;
  /** One ref-capable native control; preserves its name, focus and original action. */
  children: ReactElement;
}

/** Shared hint behavior. Portals remain inside the nearest appearance boundary, including dialogs
 * and closed ShadowRoots. Surface is required; data-hui-tooltip-container marks a nested boundary.
 * Hover/focus/Escape use Radix. Touch long press reveals the hint and suppresses that press's action.
 */
export function Tooltip(props: TooltipProps) {return <Hint {...props}/>;}

export interface PreviewProps {content: ReactNode; children: ReactElement; className?: string;}
/** Noninteractive multi-line facts. Full reading and actions remain in the actual reader. */
export function Preview(props: PreviewProps) {return <Hint {...props} rich/>;}

function Hint({content, children, rich = false, className}: PreviewProps & {rich?: boolean}) {
  const [trigger, setTrigger] = useState<HTMLElement|null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const held = useRef(false);
  const cancel = () => {clearTimeout(timer.current); timer.current = undefined;};
  useEffect(() => cancel, []);
  const container = trigger?.closest<HTMLElement>('dialog,[data-hui-tooltip-container],.hui-root');
  const style = trigger?.ownerDocument.defaultView?.getComputedStyle(trigger);
  const offset = tokenNumber(style, '--hui-tooltip-offset');
  const delay = tokenNumber(style, rich ? '--hui-preview-delay' : '--hui-tooltip-delay');
  const longPress = tokenNumber(style, '--hui-tooltip-long-press-delay');
  return <Primitive.Provider delayDuration={delay}><Primitive.Root open={open} onOpenChange={setOpen}>
    <Primitive.Trigger asChild ref={setTrigger} title=""
      onPointerDown={event => {
        cancel(); held.current = false;
        if (!event.defaultPrevented && event.pointerType === 'touch' && longPress !== undefined && content && container) {
          timer.current = setTimeout(() => {held.current = true; setOpen(true);}, longPress);
        }
      }}
      onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel}
      onClickCapture={event => {if (held.current) {event.preventDefault(); event.stopPropagation(); held.current = false;}}}
      onContextMenu={event => {if (held.current) event.preventDefault();}}
    >{children}</Primitive.Trigger>
    {container && content && <Primitive.Portal container={container}><Primitive.Content asChild sideOffset={offset}>
      <TooltipSurface className={rich ? ['hui-preview', className].filter(Boolean).join(' ') : className}>{content}{!rich && <Primitive.Arrow className="hui-tooltip-arrow"/>}</TooltipSurface>
    </Primitive.Content></Primitive.Portal>}
  </Primitive.Root></Primitive.Provider>;
}

/** Geometry tokens use px and timing tokens use ms. Missing tokens keep Radix defaults. */
function tokenNumber(style: CSSStyleDeclaration|undefined, name: string): number|undefined {
  const value = Number.parseFloat(style?.getPropertyValue(name) ?? '');
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}
