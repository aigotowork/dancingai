/** @aiPurpose Canonical reading regions for supplied text, code and media; no data or effects. */
import { useId, useRef, useState, type ReactNode } from 'react';
import {Dialog, type DialogProps} from '../primitives/dialog.js';
import { classes } from '../primitives/controls.js';

export interface ReaderSurfaceProps { label: string; toolbar?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string; }
/** @aiPurpose Keep reader controls and return context visible around a scrolling body.
 * @aiUsage Place in a bounded Panel/Tabs; provide actual content and caller-owned actions. */
export function ReaderSurface({ label, toolbar, children, footer, className }: ReaderSurfaceProps) {
  return <section className={classes('hui-reader-surface', className)} aria-label={label}>
    {toolbar !== undefined && <div className="hui-reader-toolbar">{toolbar}</div>}
    <div className="hui-reader-body">{children}</div>
    {footer !== undefined && <footer className="hui-reader-footer">{footer}</footer>}
  </section>;
}
export interface CodeBlockProps { label: string; value: string; meta?: ReactNode; actions?: ReactNode; className?: string; }
/** @aiPurpose Render read-only source bytes as escaped, selectable text.
 * @aiUsage Supply a label/value; fetching, copy/download and large-content policy remain caller-owned. */
export function CodeBlock({ label, value, meta, actions, className }: CodeBlockProps) {
  const id = useId();
  return <section className={classes('hui-code-block', className)} aria-labelledby={id}>
    <header><strong id={id}>{label}</strong>{meta && <span className="hui-muted">{meta}</span>}{actions && <div className="hui-actions">{actions}</div>}</header>
    <pre tabIndex={0}><code>{value}</code></pre>
  </section>;
}
export interface MediaFrameProps { children: ReactNode; caption?: ReactNode; actions?: ReactNode; className?: string; }
/** @aiPurpose Frame actual caller-supplied images/media with local caption and actions.
 * @aiUsage Supply alt text and safe media URL in the child; no placeholder image or implied capture. */
export function MediaFrame({ children, caption, actions, className }: MediaFrameProps) {
  return <figure className={classes('hui-media-frame', className)}><div className="hui-media-content">{children}</div>
    {(caption !== undefined || actions !== undefined) && <figcaption><span>{caption}</span>{actions && <div className="hui-actions">{actions}</div>}</figcaption>}
  </figure>;
}

export interface ImagePreviewProps extends Omit<DialogProps, 'children'> {src?: string; alt: string; empty?: ReactNode;}
/** Original media viewer only; capture, byte conversion, copy and download belong to supplied actions. */
export function ImagePreview({src, alt, empty, ...props}: ImagePreviewProps) {
  return <Dialog {...props}>{src ? <img className="hui-image-preview" src={src} alt={alt}/> : empty}</Dialog>;
}
export interface DetailDisclosureProps {label: string; summary?: ReactNode; children: ReactNode; className?: string; triggerClassName?: string; dialogClassName?: string;}
/** Keep the trigger stable; mount supporting detail only on explicit disclosure. */
export function DetailDisclosure({label, summary, children, className, triggerClassName, dialogClassName}: DetailDisclosureProps) {
  const [open,setOpen] = useState(false), trigger = useRef<HTMLButtonElement>(null);
  return <div className={classes('hui-detail-disclosure', className)}><button ref={trigger} type="button" className={classes('hui-detail-trigger', triggerClassName)} aria-label={`查看${label}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>{summary ?? label}</button>
    {open && <Dialog floating open onOpenChange={setOpen} title={label} returnFocus={trigger.current} className={dialogClassName}>{children}</Dialog>}</div>;
}

export interface MediaReaderProps {toolbar?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string;}
/** Media acquisition/viewing layout; only its supplied media body scrolls, actions stay reachable.
 * The caller owns pending/error state, capture cancellation, original bytes and all actions. */
export function MediaReader({toolbar,children,footer,className}: MediaReaderProps) {
  return <div className={classes('hui-media-reader',className)}>{toolbar && <div className="hui-media-reader-toolbar">{toolbar}</div>}<div className="hui-media-reader-body">{children}</div>{footer && <footer>{footer}</footer>}</div>;
}
